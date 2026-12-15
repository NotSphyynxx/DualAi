import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MediaItem, Project } from '../../../shared/ipc';
import { DropZone } from '../components/DropZone';
import { fileBytes, useMediaUrl } from '../studio/media';

interface NewPhoto {
  file: File;
  url: string;
}

function Photo({ url, name, onRemove }: { url: string; name: string; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <li>
      <img src={url} alt={name} />
      <button type="button" aria-label={t('brief.photoRemove', { name })} onClick={onRemove}>
        ×
      </button>
    </li>
  );
}

function SavedPhoto(props: { project: Project; media: MediaItem; onRemove: () => void }) {
  const url = useMediaUrl(props.project, props.media.id);
  return url && <Photo url={url} name={props.media.name} onRemove={props.onRemove} />;
}

interface Props {
  /** null to create a project. */
  project: Project | null;
  onSaved: (project: Project) => void;
  onCancel: () => void;
}

export function BriefScreen({ project, onSaved, onCancel }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const saved = project?.media.filter(({ kind }) => kind === 'image') ?? [];
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [added, setAdded] = useState<readonly NewPhoto[]>([]);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  /** What is already saved, so a retry after an error doesn't create or add things twice. */
  const progress = useRef<{ project: Project | null; files: Set<File> }>({
    project,
    files: new Set(),
  });

  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const kept = saved.filter(({ id }) => !removed.includes(id));
  const photoCount = kept.length + added.length;

  const addPhoto = (file: File) => {
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    setAdded((photos) => [...photos, { file, url }]);
  };

  const save = async (): Promise<Project> => {
    const done = progress.current;
    const { id: projectId } = (done.project ??= await window.api.createProject({
      name,
      description,
    }));
    let latest = await window.api.updateBrief({ projectId, name, description });
    for (const { file } of added) {
      if (done.files.has(file)) continue;
      const bytes = await fileBytes(file);
      latest = await window.api.addMedia({
        projectId,
        name: file.name,
        bytes,
        role: 'photo',
        shotId: null,
      });
      done.files.add(file);
    }
    for (const mediaId of removed) latest = await window.api.removeMedia({ projectId, mediaId });
    return latest;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setStatus('saving');
    save().then(onSaved, (error: unknown) => {
      console.error(error);
      setStatus('error');
    });
  };

  return (
    <form className="brief" onSubmit={submit}>
      <h1>{t(project ? 'brief.editTitle' : 'brief.title')}</h1>
      <label>
        {t('brief.name')}
        <input
          value={name}
          maxLength={120}
          placeholder={t('brief.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        {t('brief.description')}
        <textarea
          rows={5}
          value={description}
          maxLength={5000}
          placeholder={t('brief.descriptionPlaceholder')}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <div className="field">
        {t('brief.photo')}
        {kept.length > 0 && project && (
          <ul className="photos">
            {kept.map((media) => (
              <SavedPhoto
                key={media.id}
                project={project}
                media={media}
                onRemove={() => setRemoved((ids) => [...ids, media.id])}
              />
            ))}
          </ul>
        )}
        {added.length > 0 && (
          <ul className="photos">
            {added.map((photo) => (
              <Photo
                key={photo.url}
                url={photo.url}
                name={photo.file.name}
                onRemove={() => setAdded((photos) => photos.filter((item) => item !== photo))}
              />
            ))}
          </ul>
        )}
        <DropZone accept="image" onFile={addPhoto}>
          {t(photoCount > 0 ? 'brief.photoMore' : 'brief.photoDrop')}
        </DropZone>
      </div>
      {project?.plan && <p className="hint">{t('brief.planHint')}</p>}
      {status === 'error' && <p role="alert">{t('brief.error')}</p>}
      <div className="actions">
        <button
          type="submit"
          className="primary"
          disabled={!name.trim() || !description.trim() || photoCount === 0 || status === 'saving'}
        >
          {t(project ? 'brief.save' : 'brief.create')}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          {t('brief.cancel')}
        </button>
      </div>
    </form>
  );
}
