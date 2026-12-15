import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ClaudeStep, Project } from '../../../shared/ipc';
import { FilesCard, MessageCard } from '../components/DragCards';
import { AssistantButton } from './AssistantButton';
import { addStills } from './media';

interface Props {
  step: ClaudeStep;
  project: Project;
  onChange: (project: Project) => void;
}

/** Send files and a message to Claude, then bring the answer back. Used for the plan and the edit. */
export function ClaudeStepView({ step, project, onChange }: Props) {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState<string | null>(null);
  const [files, setFiles] = useState(() => project.media.filter(({ kind }) => kind === 'image'));
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState<'badAnswer' | 'error' | null>(null);

  useEffect(() => {
    let cancelled = false;
    const prepare = async () => {
      const stills = step === 'edit' ? (await addStills(project)).media : null;
      const text = await window.api.getPrompt({ projectId: project.id, step });
      if (cancelled) return;
      if (stills) setFiles(stills.filter(({ kind }) => kind === 'still'));
      setPrompt(text);
    };
    prepare().catch((error: unknown) => {
      console.error(error);
      if (!cancelled) setProblem('error');
    });
    return () => {
      cancelled = true;
    };
    // Prepared once each time the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    setProblem(null);
    try {
      const result = await window.api.submitAnswer({ projectId: project.id, step, answer });
      if (result.ok) onChange(result.project);
      else setProblem('badAnswer');
    } catch (error) {
      console.error(error);
      setProblem('error');
    }
  };

  const isEdit = step === 'edit';
  return (
    <>
      <AssistantButton provider="claude" />
      <ol className="todo">
        {(prompt !== null || !isEdit) && files.length > 0 && (
          <li className={answer ? '' : 'glow'}>
            <p>{t(isEdit ? 'studio.dragStills' : 'studio.dragPhoto')}</p>
            <FilesCard
              label={t(isEdit ? 'studio.stillsChip' : 'studio.photoChip')}
              project={project}
              files={files}
            />
          </li>
        )}
        <li className={answer ? '' : 'glow'}>
          <p>{prompt === null ? t('studio.preparing') : t('studio.dragMessage')}</p>
          <MessageCard
            label={t(isEdit ? 'studio.editMessage' : 'studio.planMessage')}
            text={prompt}
          />
        </li>
        <li>
          <label>
            <p>{t('studio.pasteAnswer')}</p>
            <textarea
              rows={4}
              value={answer}
              placeholder={t('studio.pastePlaceholder')}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </label>
        </li>
      </ol>
      {problem && <p role="alert">{t(`studio.${problem}`)}</p>}
      <button
        type="button"
        className={answer.trim() ? 'primary glow' : 'primary'}
        disabled={!answer.trim()}
        onClick={() => void submit()}
      >
        {t('studio.submit')}
      </button>
    </>
  );
}
