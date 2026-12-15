import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PaneLayout, Project } from '../../../shared/ipc';
import { ClaudeStepView } from '../studio/ClaudeStepView';
import { ClipsStep } from '../studio/ClipsStep';
import { RenderStep } from '../studio/RenderStep';

const STEPS = ['plan', 'clips', 'edit', 'render'] as const;
type Step = (typeof STEPS)[number];

const STEP_LAYOUT: Record<Step, PaneLayout> = {
  plan: 'claude',
  clips: 'gemini',
  edit: 'claude',
  render: 'hidden',
};

function currentStep(project: Project): Step {
  if (!project.plan) return 'plan';
  if (project.plan.shots.some((shot) => !project.clips[shot.id])) return 'clips';
  return project.edit ? 'render' : 'edit';
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
  onLayout: (layout: PaneLayout) => void;
  onBack: () => void;
}

export function StudioScreen({ project, onChange, onLayout, onBack }: Props) {
  const { t } = useTranslation();
  const current = currentStep(project);
  /** A finished step the user reopened. Any progress returns to the current step. */
  const [reopened, setReopened] = useState<Step | null>(null);
  const shown = reopened ?? current;

  const change = (next: Project) => {
    setReopened(null);
    onChange(next);
  };

  // Downloads made in the panes land in this project while it is open.
  useEffect(() => {
    void window.api.setCapture(project.id);
    return () => void window.api.setCapture(null);
  }, [project.id]);
  useEffect(
    () =>
      window.api.onProjectChanged((next) => {
        if (next.id === project.id) onChange(next);
      }),
    [project.id, onChange],
  );

  useEffect(() => onLayout(STEP_LAYOUT[shown]), [shown, onLayout]);

  return (
    <>
      <button type="button" className="quiet back" onClick={onBack}>
        {t('projects.back')}
      </button>
      <h1>{project.name}</h1>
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
