import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PANE_LAYOUTS, type PaneLayout } from '../../../shared/ipc';

export function TopBar() {
  const { t } = useTranslation();
  const [active, setActive] = useState<PaneLayout | null>(null);

  useEffect(() => {
    void window.api.getLayout().then(setActive);
  }, []);

  return (
    <header className="top-bar">
      <div className="switcher" role="group" aria-label={t('topBar.label')}>
        {PANE_LAYOUTS.map((layout) => (
          <button
            key={layout}
            type="button"
            aria-pressed={layout === active}
            onClick={() => void window.api.setLayout(layout).then(setActive)}
          >
            {t(`topBar.${layout}`)}
          </button>
        ))}
      </div>
    </header>
  );
}
