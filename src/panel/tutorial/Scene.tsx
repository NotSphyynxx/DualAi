import { useTranslation } from 'react-i18next';
import './scene.css';

export type SceneId =
  'welcome' | 'connect' | 'brief' | 'toClaude' | 'fromClaude' | 'toGemini' | 'fromGemini' | 'final';

/** What the animated hand carries, and between which parts of the small app drawing. */
const MOVES: Partial<
  Record<SceneId, { path: string; token: 'brief' | 'message' | 'answer' | 'clip' | 'scenes' }>
> = {
  brief: { path: 'into-app', token: 'brief' },
  toClaude: { path: 'app-claude', token: 'message' },
  fromClaude: { path: 'claude-app', token: 'answer' },
  toGemini: { path: 'claude-gemini', token: 'scenes' },
  fromGemini: { path: 'gemini-claude', token: 'clip' },
};

function Hand() {
  return (
    <svg className="hand" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
      <path d="M5 2 L5 19 L9.5 15 L12.5 22 L15.5 20.7 L12.6 14 L19 14 Z" />
    </svg>
  );
}

function Pane({ name, connect }: { name: 'claude' | 'gemini'; connect: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={`mock-pane ${name}`}>
      <b>{t(`assistants.${name}`)}</b>
      {connect ? (
        <span className="mock-connect">{t('tutorial.connect')}</span>
      ) : (
        <span className="mock-input" />
      )}
    </div>
  );
}

/** A small animated drawing of the app. Decorative: the slide's text says the same thing. */
export function Scene({ id }: { id: SceneId }) {
  const { t } = useTranslation();

  if (id === 'welcome') {
    return (
      <div className="scene team" aria-hidden="true">
        <span className="actor you">{t('tutorial.you')}</span>
        <span className="actor claude">{t('assistants.claude')}</span>
        <span className="actor gemini">{t('assistants.gemini')}</span>
        <span className="actor video">{t('tutorial.video')}</span>
      </div>
    );
  }
  if (id === 'final') {
    return (
      <div className="scene phone-scene" aria-hidden="true">
        <div className="phone">
          <span className="play" />
        </div>
      </div>
    );
  }
  const move = MOVES[id];
  return (
    <div className="scene app-scene" aria-hidden="true">
      <div className="mock-app">
        <b>{t('tutorial.app')}</b>
        <span className="mock-step" />
        <span className="mock-step" />
        <span className="mock-step" />
      </div>
      <Pane name="claude" connect={id === 'connect'} />
      <Pane name="gemini" connect={id === 'connect'} />
      {move && (
        <div className={`carried ${move.path}`}>
          <span className="token">{t(`tutorial.tokens.${move.token}`)}</span>
          <Hand />
        </div>
      )}
    </div>
  );
}
