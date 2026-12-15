import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ClaudeStep, Project } from '../../core/types';
import { studio } from '../services';
import { photoFiles, stillFiles } from './media';
import { PreparedMessage } from './PreparedMessage';

interface Props {
  step: ClaudeStep;
  project: Project;
  onChange: (project: Project) => void;
}

/** Prepares a message for Claude, then brings its answer back. Used for the plan and the edit. */
export function ClaudeStepView({ step, project, onChange }: Props) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<'badAnswer' | 'error' | null>(null);

  const build = useCallback(
    async () => ({
      text: await studio.getPrompt(project, step),
      files: step === 'edit' ? await stillFiles(project) : await photoFiles(project),
    }),
    [project, step],
  );

  const submit = async (read: () => Promise<string>) => {
    setProblem(null);
    try {
      const result = await studio.submitAnswer(project.id, step, await read());
      if (result.ok) onChange(result.project);
      else setProblem('badAnswer');
    } catch (error) {
      console.error(error);
      setProblem('error');
    }
  };

  // New clips need a new edit message; an unchanged one is not prepared twice.
  const version = step === 'edit' ? Object.values(project.clips).join() : project.updatedAt;
  return (
    <ol className="todo">
      <PreparedMessage
        assistant="claude"
        id={`${project.id}:${step}:${version}`}
        fresh={step === 'plan'}
        build={build}
      />
      <li>
        <p>{t('studio.copyAnswer')}</p>
        <button
          type="button"
          className="primary"
          onClick={() => void submit(() => navigator.clipboard.readText())}
        >
          {t('studio.takeAnswer')}
        </button>
        {problem && <p role="alert">{t(`studio.${problem}`)}</p>}
        <details>
          <summary>{t('studio.pasteInstead')}</summary>
          <textarea
            rows={4}
            aria-label={t('studio.pastePlaceholder')}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button
            type="button"
            className="secondary"
            disabled={!typed.trim()}
            onClick={() => void submit(() => Promise.resolve(typed))}
          >
            {t('studio.submit')}
          </button>
        </details>
      </li>
    </ol>
  );
}
