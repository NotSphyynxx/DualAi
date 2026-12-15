import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';
import { DropZone } from '../components/DropZone';
import { fileBytes } from '../studio/media';

interface Props {
  onCreated: (project: Project) => void;
  onCancel: () => void;
}

export function BriefScreen({ onCreated, onCancel }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!photo) return;
    setStatus('saving');
    try {
      const bytes = await fileBytes(photo.file);
      const { id } = await window.api.createProject({ name, description });
      onCreated(
        await window.api.addMedia({
          projectId: id,
          name: photo.file.name,
          bytes,
          still: false,
          shotId: null,
        }),
      );
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  };

  return (
    <form className="brief" onSubmit={(event) => void submit(event)}>
      <h1>{t('brief.title')}</h1>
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
        <DropZone
          accept="image"
          onFile={(file) => setPhoto({ file, url: URL.createObjectURL(file) })}
        >
          {photo ? <img src={photo.url} alt={photo.file.name} /> : t('brief.photoDrop')}
        </DropZone>
      </div>
      {status === 'error' && <p role="alert">{t('brief.error')}</p>}
      <div className="actions">
        <button
          type="submit"
          className="primary"
          disabled={!name.trim() || !description.trim() || !photo || status === 'saving'}
        >
          {t('brief.create')}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          {t('brief.cancel')}
        </button>
      </div>
    </form>
  );
}
