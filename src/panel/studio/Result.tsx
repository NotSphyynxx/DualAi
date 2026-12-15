import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MediaItem, Project } from '../../core/types';
import { autopilot, studio } from '../services';
import { useMediaUrl } from './media';
import { SoundOptions } from './SoundOptions';

function FinalVideo({ name, id }: MediaItem) {
  const { t } = useTranslation();
  const url = useMediaUrl(id);
  if (!url) return null;
  return (
    <div className="final">
      <video src={url} controls aria-label={t('studio.result')} />
      <a className="button primary" href={url} download={name}>
        {t('studio.save')}
      </a>
    </div>
  );
}

interface Props {
  project: Project;
  final: MediaItem;
  onChange: (project: Project) => void;
}

/** The finished video, and the ways to have Claude improve it. */
export function Result({ project, final, onChange }: Props) {
  const { t } = useTranslation();
  const [request, setRequest] = useState('');
  /** The sound Claude edited this video for. */
  const [heard] = useState(project.sound);
  const soundChanged = heard.music !== project.sound.music || heard.voice !== project.sound.voice;

  const change = async () => {
    const parts = [soundChanged ? t('studio.soundChanged') : '', request.trim()];
    await studio.askChange(project.id, parts.filter(Boolean).join('\n'));
    await autopilot.start(project.id);
  };

  return (
    <>
      <FinalVideo key={final.id} {...final} />
      <form
        className="change"
        onSubmit={(event) => {
          event.preventDefault();
          void change().catch(console.error);
        }}
      >
        <label>
          {t('studio.change')}
          <textarea
            rows={3}
            maxLength={1800}
            placeholder={t('studio.changePlaceholder')}
            value={request}
            onChange={(event) => setRequest(event.target.value)}
          />
        </label>
        <SoundOptions project={project} onChange={onChange} />
        <button
          type="submit"
          className={soundChanged ? 'primary glow' : 'primary'}
          disabled={!request.trim() && !soundChanged}
        >
          {t('studio.askClaude')}
        </button>
      </form>
    </>
  );
}
