import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';
import { FilesCard, MessageCard } from '../components/DragCards';
import { DropZone } from '../components/DropZone';
import { fileBytes, useMediaUrl } from './media';

function ClipPreview({ project, mediaId }: { project: Project; mediaId: string }) {
  const url = useMediaUrl(project, mediaId);
  return url && <video src={url} controls />;
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
}

export function ClipsStep({ project, onChange }: Props) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const shots = project.plan?.shots ?? [];
  const photos = project.media.filter(({ kind }) => kind === 'image');
  const active = shots.find((shot) => !project.clips[shot.id]);

  const run = (request: Promise<Project>) => {
    setFailed(false);
    request.then(onChange, (error: unknown) => {
      console.error(error);
      setFailed(true);
    });
  };
  const addClip = async (shotId: string, file: File) =>
    window.api.addMedia({
      projectId: project.id,
      name: file.name,
      bytes: await fileBytes(file),
      still: false,
      shotId,
    });

  return (
    <>
      {failed && <p role="alert">{t('studio.error')}</p>}
      <ol className="shots">
        {shots.map((shot, index) => {
          const clip = project.clips[shot.id];
          return (
            <li key={shot.id} data-done={clip !== undefined}>
              <strong>{t('studio.shot', { number: index + 1, total: shots.length })}</strong>
              <p>{shot.description}</p>
              {clip && (
                <>
                  <ClipPreview project={project} mediaId={clip} />
                  <button
                    type="button"
                    className="quiet"
                    onClick={() =>
                      run(window.api.clearClip({ projectId: project.id, shotId: shot.id }))
                    }
                  >
                    {t('studio.redo')}
                  </button>
                </>
              )}
              {shot === active && (
                <ol className="todo">
                  {photos.length > 0 && (
                    <li className="glow">
                      <p>{t('studio.dragPhotoGemini')}</p>
                      <FilesCard label={t('studio.photoChip')} project={project} files={photos} />
                    </li>
                  )}
                  <li className="glow">
                    <p>{t('studio.dragMessageGemini')}</p>
                    <MessageCard label={t('studio.clipMessage')} text={shot.geminiPrompt} />
                  </li>
                  <li>
                    <p>{t('studio.downloadClip')}</p>
                    <DropZone accept="video" onFile={(file) => run(addClip(shot.id, file))}>
                      {t('studio.dropClip')}
                    </DropZone>
                  </li>
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
