import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProviderId } from '../../../shared/ipc';

/** Opens the assistant this step needs beside the app, and again on demand. */
export function AssistantButton({ provider }: { provider: ProviderId }) {
  const { t } = useTranslation();
  /** undefined until opened; null when the system's default browser is used. */
  const [browser, setBrowser] = useState<string | null>();
  const assistant = t(`assistants.${provider}`);

  useEffect(() => {
    window.api.openAssistant({ provider, auto: true }).then(setBrowser, console.error);
  }, [provider]);

  return (
    <div className="assistant">
      <p>
        {browser === undefined
          ? null
          : browser
            ? t('studio.openedIn', { assistant, browser })
            : t('studio.openedDefault', { assistant })}
      </p>
      <button
        type="button"
        className="secondary"
        onClick={() =>
          void window.api.openAssistant({ provider, auto: false }).then(setBrowser, console.error)
        }
      >
        {t('studio.open', { assistant })}
      </button>
    </div>
  );
}
