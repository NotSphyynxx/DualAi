import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { prepareMessage, showAssistant } from '../../browser/assistants';
import type { PrepareResult } from '../../browser/composer';
import type { AssistantId } from '../../core/types';

const LAST_PREPARED = 'last-prepared';
const RETRY_MS = 3000;

export interface Message {
  text: string;
  files: { name: string; blob: Blob }[];
}

interface Props {
  assistant: AssistantId;
  /** Names this message. One that was already prepared is not prepared again by itself. */
  id: string;
  /** Start a new conversation. */
  fresh: boolean;
  build: () => Promise<Message>;
}

/** Lets the message be prepared again, e.g. to film a clip a second time. */
export const forgetPrepared = () => localStorage.removeItem(LAST_PREPARED);

/** Opens the assistant and puts the message in its box. The user only has to press send. */
export function PreparedMessage({ assistant, id, fresh, build }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<PrepareResult | 'preparing' | 'error'>('preparing');
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const message = useRef<Message | null>(null);
  /** Only the latest attempt may change the screen or try again. */
  const attempt = useRef(0);
  const name = t(`assistants.${assistant}`);

  const prepare = useCallback(
    async (edited: string | null) => {
      const current = ++attempt.current;
      const isCurrent = () => current === attempt.current;
      setStatus('preparing');
      try {
        const tabId = await showAssistant(assistant, { fresh });
        message.current ??= await build();
        const toSend = edited ?? message.current.text;
        if (!isCurrent()) return;
        setText(toSend);
        for (;;) {
          const result = await prepareMessage(tabId, toSend, message.current.files);
          if (!isCurrent()) return;
          setStatus(result);
          if (result !== 'signin') break;
          // Continues by itself once the user has signed in.
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          if (!isCurrent()) return;
        }
        localStorage.setItem(LAST_PREPARED, id);
      } catch (error) {
        console.error(error);
        if (isCurrent()) setStatus('error');
      }
    },
    [assistant, build, fresh, id],
  );

  useEffect(() => {
    const start = async () => {
      if (localStorage.getItem(LAST_PREPARED) !== id) return prepare(null);
      await showAssistant(assistant);
      message.current = await build();
      setText(message.current.text);
      setStatus('ready');
    };
    start().catch((error: unknown) => {
      console.error(error);
      setStatus('error');
    });
    return () => void (attempt.current += 1);
    // Once each time this message appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <li className={status === 'ready' || status === 'signin' ? 'glow' : ''}>
      <p role={status === 'error' || status === 'noFiles' ? 'alert' : 'status'}>
        {t(`studio.prepare.${status}`, { assistant: name })}
      </p>
      {status !== 'preparing' && (
        <div className="actions">
          <button type="button" className="secondary" onClick={() => void showAssistant(assistant)}>
            {t('studio.open', { assistant: name })}
          </button>
          <button type="button" className="quiet" onClick={() => void prepare(text)}>
            {t('studio.prepareAgain')}
          </button>
        </div>
      )}
      {text !== null && (
        <details>
          <summary>{t('studio.editMessageText')}</summary>
          <textarea
            rows={8}
            dir="auto"
            aria-label={t('studio.messageFor', { assistant: name })}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="button"
            className="quiet"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }, console.error)
            }
          >
            {copied ? t('studio.copied') : t('studio.copy')}
          </button>
        </details>
      )}
    </li>
  );
}
