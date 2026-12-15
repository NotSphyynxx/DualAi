import { useTranslation } from 'react-i18next';
import { PANE_LAYOUTS, type PaneLayout } from '../../../shared/ipc';

interface Props {
  layout: PaneLayout | null;
  onLayout: (layout: PaneLayout) => void;
  onHelp: () => void;
}

export function TopBar({ layout: active, onLayout, onHelp }: Props) {
  const { t } = useTranslation();
  return (
    <header className="top-bar">
      <div className="switcher" role="group" aria-label={t('topBar.label')}>
        {PANE_LAYOUTS.map((layout) => (
          <button
            key={layout}
            type="button"
            aria-pressed={layout === active}
            onClick={() => onLayout(layout)}
          >
            {t(`topBar.${layout}`)}
          </button>
        ))}
      </div>
      <button type="button" className="quiet help" onClick={onHelp}>
        {t('topBar.help')}
      </button>
    </header>
  );
}
