import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TemplateSettings } from '../../../shared/ipc';
import {
  MAX_TEMPLATE_LENGTH,
  TEMPLATE_IDS,
  TEMPLATE_VARIABLES,
  checkTemplate,
  type TemplateId,
} from '../../../shared/templates';

const braces = (names: readonly string[]) => names.map((name) => `{{${name}}}`).join(', ');

interface EditorProps {
  id: TemplateId;
  value: string;
  original: string;
  onChange: (value: string) => void;
}

function TemplateEditor({ id, value, original, onChange }: EditorProps) {
  const { t } = useTranslation();
  const { required, optional } = TEMPLATE_VARIABLES[id];
  const { missing, unknown } = checkTemplate(id, value);
  return (
    <section className="template">
      <label>
        <h2>{t(`settings.${id}`)}</h2>
        <textarea
          dir="auto"
          rows={id === 'clip' ? 4 : 12}
          maxLength={MAX_TEMPLATE_LENGTH}
          value={value}
          aria-invalid={missing.length + unknown.length > 0}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {missing.length > 0 && (
        <p role="alert">{t('settings.missing', { names: braces(missing) })}</p>
      )}
      {unknown.length > 0 && (
        <p role="alert">{t('settings.unknown', { names: braces(unknown) })}</p>
      )}
      <p className="hint">{t('settings.variables')}</p>
      <ul className="variables">
        {[...required, ...optional].map((name) => (
          <li key={name}>
            <code>{braces([name])}</code> {t(`settings.vars.${name}`)}
          </li>
        ))}
      </ul>
      {id !== 'clip' && <p className="hint">{t('settings.formatNote')}</p>}
      {value !== original && (
        <button type="button" className="quiet" onClick={() => onChange(original)}>
          {t('settings.reset')}
        </button>
      )}
    </section>
  );
}

/** Lets the user rewrite the messages the app prepares for Claude and Gemini. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<TemplateSettings | null>(null);
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  useEffect(() => {
    window.api.getTemplates().then(setSettings, console.error);
  }, []);
  if (!settings) return null;

  const { templates, defaults } = settings;
  const valid = TEMPLATE_IDS.every((id) => {
    const { missing, unknown } = checkTemplate(id, templates[id]);
    return missing.length + unknown.length === 0;
  });

  return (
    <form
      className="settings"
      onSubmit={(event) => {
        event.preventDefault();
        window.api.saveTemplates(templates).then(
          (saved) => {
            setSettings(saved);
            setStatus('saved');
          },
          (error: unknown) => {
            console.error(error);
            setStatus('error');
          },
        );
      }}
    >
      <h1>{t('settings.title')}</h1>
      <p>{t('settings.intro')}</p>
      {TEMPLATE_IDS.map((id) => (
        <TemplateEditor
          key={id}
          id={id}
          value={templates[id]}
          original={defaults[id]}
          onChange={(value) => {
            setStatus('idle');
            setSettings({ defaults, templates: { ...templates, [id]: value } });
          }}
        />
      ))}
      <div className="actions save-bar">
        <button type="submit" className="primary" disabled={!valid}>
          {t('settings.save')}
        </button>
        {status === 'saved' && <p role="status">{t('settings.saved')}</p>}
        {status === 'error' && <p role="alert">{t('settings.error')}</p>}
      </div>
    </form>
  );
}
