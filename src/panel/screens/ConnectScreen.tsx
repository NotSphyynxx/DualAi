import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isSignedIn, showAssistant } from '../../browser/assistants';
import { ASSISTANT_IDS, type AssistantId } from '../../core/types';

/** Shown once, before the first video: sign in to both, and agree to what the autopilot does. */
export function ConnectScreen({ onAgree }: { onAgree: () => void }) {
  const { t } = useTranslation();
  const [connected, setConnected] = useState<Record<AssistantId, boolean>>({
    claude: false,
    gemini: false,
  });

  useEffect(() => {
    const check = async () => {
      const [claude, gemini] = await Promise.all([isSignedIn('claude'), isSignedIn('gemini')]);
      setConnected((before) => ({
        claude: claude || before.claude,
        gemini: gemini || before.gemini,
      }));
    };
    const timer = setInterval(() => void check().catch(console.error), 1500);
    return () => clearInterval(timer);
  }, []);

  const next = ASSISTANT_IDS.find((id) => !connected[id]);
  return (
    <>
      <h1>{t('connect.title')}</h1>
      <p>{t('connect.text')}</p>
      <ul className="connect">
        {ASSISTANT_IDS.map((id) => (
          <li key={id}>
            <b>{t(`assistants.${id}`)}</b>
            {connected[id] ? (
              <span role="status">{t('connect.done')}</span>
            ) : (
              <button
                type="button"
                className={id === next ? 'secondary glow' : 'secondary'}
                onClick={() => void showAssistant(id).catch(console.error)}
              >
                {t('connect.open', { assistant: t(`assistants.${id}`) })}
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="notice">{t('connect.notice')}</p>
      <button type="button" className={next ? 'primary' : 'primary glow'} onClick={onAgree}>
        {t('connect.agree')}
      </button>
    </>
  );
}
