import { useTranslation } from 'react-i18next';

interface Props {
  onHome: () => void;
  onSettings: () => void;
  onHelp: () => void;
}

export function TopBar({ onHome, onSettings, onHelp }: Props) {
  const { t } = useTranslation();
  return (
    <header className="top-bar">
      <button type="button" className="quiet" onClick={onHome}>
        {t('topBar.home')}
      </button>
      <span className="spacer" />
      <button type="button" className="quiet" onClick={onSettings}>
        {t('topBar.settings')}
      </button>
      <button type="button" className="quiet" onClick={onHelp}>
        {t('topBar.help')}
      </button>
    </header>
  );
}
