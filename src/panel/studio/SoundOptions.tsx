import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../core/types';
import { DropZone } from '../components/DropZone';
import { studio } from '../services';
import { useMediaUrl } from './media';

interface Props {
  project: Project;
  onChange: (project: Project) => void;
}

function Track({ project, mediaId, onChange }: Props & { mediaId: string }) {
  const { t } = useTranslation();
  const url = useMediaUrl(mediaId);
  return (
    <div className="track">
      {url && <audio src={url} controls />}
      <button
        type="button"
        className="quiet"
        onClick={() => void studio.removeMedia(project.id, mediaId).then(onChange, console.error)}
      >
        {t('studio.removeSound')}
      </button>
    </div>
  );
}

/** Optional voice-over and music. Claude fits the edit to them and sets their level. */
export function SoundOptions({ project, onChange }: Props) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  const add = (role: 'music' | 'voice', file: File) => {
    setFailed(false);
    studio
      .addMedia(project.id, { name: file.name, blob: file }, role)
      .then(onChange, (error: unknown) => {
        console.error(error);
        setFailed(true);
      });
  };

  return (
    <section className="sound" aria-label={t('studio.sound')}>
      {(['voice', 'music'] as const).map((role) => {
        const mediaId = project.sound[role];
        return (
          <div key={role}>
            <h2>{t(`studio.${role}`)}</h2>
            {mediaId ? (
              <Track key={mediaId} project={project} mediaId={mediaId} onChange={onChange} />
            ) : (
              <>
                <p className="hint">{t(`studio.${role}Hint`)}</p>
                {role === 'voice' && <blockquote dir="auto">{project.plan?.script}</blockquote>}
                <DropZone accept="audio" onFile={(file) => add(role, file)}>
                  {t(`studio.${role}File`)}
                </DropZone>
              </>
            )}
          </div>
        );
      })}
      {failed && <p role="alert">{t('studio.error')}</p>}
    </section>
  );
}
