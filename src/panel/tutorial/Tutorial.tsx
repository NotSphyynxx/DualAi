import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Scene, type SceneId } from './Scene';

const SLIDES: readonly SceneId[] = [
  'welcome',
  'connect',
  'brief',
  'toClaude',
  'toGemini',
  'fromGemini',
  'fromClaude',
  'final',
];

/** Full-screen guide shown on first launch, and again from the help button. */
export function Tutorial({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const slide = SLIDES[index] ?? 'welcome';
  const isLast = index === SLIDES.length - 1;
  const next = () => (isLast ? onClose() : setIndex(index + 1));
  const previous = () => setIndex(Math.max(0, index - 1));

  useEffect(() => dialog.current?.focus(), []);

  return (
    <div
      ref={dialog}
      className="tutorial"
      role="dialog"
      aria-modal="true"
      aria-label={t('tutorial.label')}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
        if (event.key === 'ArrowRight') next();
        if (event.key === 'ArrowLeft') previous();
      }}
    >
      {/* The key restarts the animation on every slide. */}
      <Scene key={slide} id={slide} />
      <div className="tutorial-text" aria-live="polite">
        <h1>{t(`tutorial.slides.${slide}.title`)}</h1>
        <p>{t(`tutorial.slides.${slide}.text`)}</p>
      </div>
      <div
        className="tutorial-progress"
        role="img"
        aria-label={t('tutorial.progress', { current: index + 1, total: SLIDES.length })}
      >
        {SLIDES.map((id, position) => (
          <span key={id} data-active={position <= index} />
        ))}
      </div>
      <div className="actions">
        {index > 0 && (
          <button type="button" className="quiet" onClick={previous}>
            {t('tutorial.previous')}
          </button>
        )}
        <button type="button" className="primary" onClick={next}>
          {t(isLast ? 'tutorial.start' : 'tutorial.next')}
        </button>
      </div>
      {!isLast && (
        <button type="button" className="quiet tutorial-skip" onClick={onClose}>
          {t('tutorial.skip')}
        </button>
      )}
    </div>
  );
}
