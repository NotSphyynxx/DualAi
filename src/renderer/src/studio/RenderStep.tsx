import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';
import { captionImages } from './captions';
import { useMediaUrl } from './media';
import { SoundOptions } from './SoundOptions';

function FinalVideo({ project, mediaId }: { project: Project; mediaId: string }) {
  const { t } = useTranslation();
  const url = useMediaUrl(project, mediaId);
  return (
    <div className="final">
      {url && <video src={url} controls aria-label={t('studio.steps.render')} />}
      <button
        type="button"
        className="primary"
        onClick={() => void window.api.showInFolder({ projectId: project.id, mediaId })}
      >
        {t('studio.show')}
      </button>
    </div>
  );
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
}

export function RenderStep({ project, onChange }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'rendering' | 'error'>('idle');
  const cuts = project.edit ?? [];
  const final = project.media.findLast(({ kind }) => kind === 'final');

  const render = async () => {
    setStatus('rendering');
    try {
      const captions = await captionImages(cuts);
      onChange(await window.api.renderVideo({ projectId: project.id, captions }));
      setStatus('idle');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  };

  return (
    <>
      {final && <FinalVideo key={final.id} project={project} mediaId={final.id} />}
      {!final && <p>{t('studio.editReady', { count: cuts.length })}</p>}
      <SoundOptions project={project} onChange={onChange} />
      {status === 'error' && <p role="alert">{t('studio.renderError')}</p>}
      {status === 'rendering' ? (
        <p role="status" className="working">
          {t('studio.rendering')}
        </p>
      ) : (
        <button
          type="button"
          className={final ? 'quiet' : 'primary glow'}
          onClick={() => void render()}
        >
          {t(final ? 'studio.renderAgain' : 'studio.render')}
        </button>
      )}
    </>
  );
}
