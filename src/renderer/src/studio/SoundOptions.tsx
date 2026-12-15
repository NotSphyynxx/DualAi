import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';
import { DropZone } from '../components/DropZone';
import { fileBytes, loadBlob, useMediaUrl } from './media';

interface Props {
  project: Project;
  onChange: (project: Project) => void;
}

function Track({ project, mediaId, onChange }: Props & { mediaId: string }) {
  const { t } = useTranslation();
  const url = useMediaUrl(project, mediaId);
  return (
    <div className="track">
      {url && <audio src={url} controls />}
      <button
        type="button"
        className="quiet"
        onClick={() =>
          void window.api
            .removeMedia({ projectId: project.id, mediaId })
            .then(onChange, console.error)
        }
      >
        {t('studio.removeSound')}
      </button>
    </div>
  );
}

/** Warns when the voice-over is longer than the video, since its end would be lost. */
function VoiceLength({ project, mediaId }: { project: Project; mediaId: string }) {
  const { t } = useTranslation();
  const [voice, setVoice] = useState(0);
  useEffect(() => {
    const measure = async () => {
      const context = new AudioContext();
      try {
        const data = await (await loadBlob(project, mediaId)).arrayBuffer();
        setVoice((await context.decodeAudioData(data)).duration);
      } finally {
        await context.close();
      }
    };
    measure().catch(console.error);
    // A media file never changes once written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, mediaId]);

  const video = (project.edit ?? []).reduce((sum, cut) => sum + cut.end - cut.start, 0);
  if (voice <= video + 0.5) return null;
  return (
    <p role="alert">
      {t('studio.voiceLong', { voice: Math.ceil(voice), video: Math.round(video) })}
    </p>
  );
}

/** Optional voice-over and music, mixed in by the render. */
export function SoundOptions({ project, onChange }: Props) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const { music, voice } = project.sound;

  const add = async (role: 'music' | 'voice', file: File) => {
    setFailed(false);
    try {
      const bytes = await fileBytes(file);
      onChange(
        await window.api.addMedia({
          projectId: project.id,
          name: file.name,
          bytes,
          role,
          shotId: null,
        }),
      );
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };

  return (
    <section className="sound" aria-label={t('studio.sound')}>
      <div>
        <h2>{t('studio.voice')}</h2>
        {voice ? (
          <>
            <Track key={voice} project={project} mediaId={voice} onChange={onChange} />
            <VoiceLength key={`length-${voice}`} project={project} mediaId={voice} />
          </>
        ) : (
          <>
            <p className="hint">{t('studio.voiceHint')}</p>
            <blockquote dir="auto">{project.plan?.script}</blockquote>
            <DropZone accept="audio" onFile={(file) => void add('voice', file)}>
              {t('studio.voiceFile')}
            </DropZone>
          </>
        )}
      </div>
      <div>
        <h2>{t('studio.music')}</h2>
        {music ? (
          <Track key={music} project={project} mediaId={music} onChange={onChange} />
        ) : (
          <>
            <DropZone accept="audio" onFile={(file) => void add('music', file)}>
              {t('studio.musicFile')}
            </DropZone>
            <p className="hint">{t('studio.musicHint')}</p>
          </>
        )}
      </div>
      {failed && <p role="alert">{t('studio.error')}</p>}
    </section>
  );
}
