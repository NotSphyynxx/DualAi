import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../core/types';
import { studio } from '../services';
import { useMediaUrl } from './media';
import { SoundOptions } from './SoundOptions';

function FinalVideo({ name, mediaId }: { name: string; mediaId: string }) {
  const { t } = useTranslation();
  const url = useMediaUrl(mediaId);
  if (!url) return null;
  return (
    <div className="final">
      <video src={url} controls aria-label={t('studio.steps.render')} />
      <a className="button primary" href={url} download={name}>
        {t('studio.save')}
      </a>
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
  const [percent, setPercent] = useState(0);
  const final = project.media.findLast(({ kind }) => kind === 'final');

  const render = async () => {
    setStatus('rendering');
    setPercent(0);
    try {
      onChange(await studio.render(project.id, (done) => setPercent(Math.floor(done * 100))));
      setStatus('idle');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  };

  if (status === 'rendering') {
    return (
      <div className="working">
        <p>{t('studio.rendering')}</p>
        <progress max={100} value={percent} aria-label={t('studio.rendering')} />
      </div>
    );
  }
  return (
    <>
      {final ? (
        <FinalVideo key={final.id} name={final.name} mediaId={final.id} />
      ) : (
        <p>{t('studio.editReady', { count: project.edit?.length ?? 0 })}</p>
      )}
      <SoundOptions project={project} onChange={onChange} />
      {status === 'error' && <p role="alert">{t('studio.renderError')}</p>}
      <button
        type="button"
        className={final ? 'quiet' : 'primary glow'}
        onClick={() => void render()}
      >
        {t(final ? 'studio.renderAgain' : 'studio.render')}
      </button>
    </>
  );
}
