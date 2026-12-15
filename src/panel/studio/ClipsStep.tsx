import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { watchClips } from '../../browser/downloads';
import type { Project, Shot } from '../../core/types';
import { DropZone } from '../components/DropZone';
import { studio } from '../services';
import { photoFiles, useMediaUrl } from './media';
import { PreparedMessage, forgetPrepared } from './PreparedMessage';

function ClipPreview({ mediaId }: { mediaId: string }) {
  const url = useMediaUrl(mediaId);
  return url && <video src={url} controls />;
}

function ShotToFilm(props: { project: Project; shot: Shot; onFile: (file: File) => void }) {
  const { project, shot, onFile } = props;
  const { t } = useTranslation();
  const build = useCallback(
    async () => ({
      text: studio.getClipPrompt(project, shot.id),
      files: await photoFiles(project),
    }),
    [project, shot.id],
  );
  return (
    <ol className="todo">
      <PreparedMessage
        assistant="gemini"
        id={`${project.id}:${shot.id}`}
        fresh={shot === project.plan?.shots[0]}
        build={build}
      />
      <li>
        <p>{t('studio.downloadClip')}</p>
        <DropZone accept="video" onFile={onFile}>
          {t('studio.dropClip')}
        </DropZone>
      </li>
    </ol>
  );
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
}

export function ClipsStep({ project, onChange }: Props) {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<'error' | 'missedClip' | null>(null);
  const shots = project.plan?.shots ?? [];
  const active = shots.find((shot) => !project.clips[shot.id]);

  const run = useCallback(
    (request: Promise<Project>) => {
      setProblem(null);
      request.then(onChange, (error: unknown) => {
        console.error(error);
        setProblem('error');
      });
    },
    [onChange],
  );

  // Two quick downloads must not land on the same shot: the second waits for the first.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const addToNextShot = useCallback(
    (file: { name: string; blob: Blob }) => {
      const added = queue.current
        .catch(() => undefined)
        .then(() => studio.addClipToNextShot(project.id, file));
      queue.current = added;
      run(added);
    },
    [project.id, run],
  );

  // Gemini's videos are picked up only while this step is open.
  useEffect(
    () => watchClips({ onClip: addToNextShot, onMissed: () => setProblem('missedClip') }),
    [addToNextShot],
  );

  return (
    <>
      {problem && <p role="alert">{t(`studio.${problem}`)}</p>}
      <ol className="shots">
        {shots.map((shot, index) => {
          const clip = project.clips[shot.id];
          return (
            <li key={shot.id} data-done={clip !== undefined}>
              <strong>{t('studio.shot', { number: index + 1, total: shots.length })}</strong>
              <p>{shot.description}</p>
              {clip && (
                <>
                  <ClipPreview mediaId={clip} />
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => {
                      forgetPrepared();
                      run(studio.clearClip(project.id, shot.id));
                    }}
                  >
                    {t('studio.redo')}
                  </button>
                </>
              )}
              {shot === active && (
                <ShotToFilm
                  key={shot.id}
                  project={project}
                  shot={shot}
                  onFile={(file) => addToNextShot({ name: file.name, blob: file })}
                />
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
