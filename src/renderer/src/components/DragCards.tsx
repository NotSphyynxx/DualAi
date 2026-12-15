import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MediaItem, Project } from '../../../shared/ipc';
import { useMediaUrl } from '../studio/media';

/** Text that can be dragged into an AI pane, or copied. */
export function MessageCard({ label, text }: { label: string; text: string | null }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div
      className="drag-card"
      draggable={text !== null}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', text ?? '');
        event.dataTransfer.effectAllowed = 'copy';
      }}
    >
      <span className="grip" aria-hidden="true" />
      <span className="drag-label">{label}</span>
      <button
        type="button"
        disabled={text === null}
        onClick={() =>
          void navigator.clipboard.writeText(text ?? '').then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
        }
      >
        {copied ? t('studio.copied') : t('studio.copy')}
      </button>
    </div>
  );
}

function Thumbnail({ project, media }: { project: Project; media: MediaItem }) {
  const url = useMediaUrl(project, media.id);
  return url ? <img src={url} alt="" draggable={false} /> : <span className="thumbnail-loading" />;
}

/** Image files that can be dragged, together, into an AI pane. */
export function FilesCard(props: { label: string; project: Project; files: MediaItem[] }) {
  const { label, project, files } = props;
  return (
    <div
      className="drag-card"
      draggable
      onDragStart={(event) => {
        // The main process starts a drag of the real files instead.
        event.preventDefault();
        void window.api.startDrag({ projectId: project.id, mediaIds: files.map(({ id }) => id) });
      }}
    >
      <span className="grip" aria-hidden="true" />
      <span className="thumbnails">
        {files.slice(0, 4).map((media) => (
          <Thumbnail key={media.id} project={project} media={media} />
        ))}
      </span>
      <span className="drag-label">{label}</span>
    </div>
  );
}
