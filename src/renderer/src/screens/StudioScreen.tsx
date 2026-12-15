import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';
import { ClaudeStepView } from '../studio/ClaudeStepView';
import { ClipsStep } from '../studio/ClipsStep';
import { RenderStep } from '../studio/RenderStep';

const STEPS = ['plan', 'clips', 'edit', 'render'] as const;
type Step = (typeof STEPS)[number];

function currentStep(project: Project): Step {
  if (!project.plan) return 'plan';
  if (project.plan.shots.some((shot) => !project.clips[shot.id])) return 'clips';
  return project.edit ? 'render' : 'edit';
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
  /** Whether the current step needs an assistant beside the app. */
  onDock: (docked: boolean) => void;
  onEditBrief: () => void;
}

export function StudioScreen({ project, onChange, onDock, onEditBrief }: Props) {
  const { t } = useTranslation();
  const current = currentStep(project);
  /** A finished step the user reopened. Any progress returns to the current step. */
  const [reopened, setReopened] = useState<Step | null>(null);
  const shown = reopened ?? current;

  const change = (next: Project) => {
    setReopened(null);
    onChange(next);
  };

  // A downloaded clip was added to the project.
  useEffect(
    () =>
      window.api.onProjectChanged((next) => {
        if (next.id === project.id) onChange(next);
      }),
    [project.id, onChange],
  );

  useEffect(() => {
    onDock(shown !== 'render');
    return () => onDock(false);
  }, [shown, onDock]);

  return (
    <>
      <h1>{project.name}</h1>
      <button type="button" className="quiet edit-brief" onClick={onEditBrief}>
        {t('studio.editBrief')}
      </button>
      <ol className="steps">
        {STEPS.map((step, index) => {
          const done = index < STEPS.indexOf(current);
          const isShown = step === shown;
          return (
            <li key={step} data-done={done} data-shown={isShown}>
              <button
                type="button"
                className="step-title"
                aria-expanded={isShown}
                disabled={!done && step !== current}
                onClick={() => setReopened(step)}
              >
                <span className="step-number">{done ? '✓' : index + 1}</span>
                {t(`studio.steps.${step}`)}
              </button>
              {isShown && (
                <div className="step-body">
                  {(step === 'plan' || step === 'edit') && (
                    <ClaudeStepView key={step} step={step} project={project} onChange={change} />
                  )}
                  {step === 'clips' && <ClipsStep project={project} onChange={onChange} />}
                  {step === 'render' && <RenderStep project={project} onChange={onChange} />}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
