import { useState, type ReactNode } from 'react';

const ACCEPTED = {
  image: 'image/jpeg,image/png,image/webp',
  video: 'video/mp4,video/quicktime,video/webm',
  audio: '.mp3,.m4a,.aac,.wav,.ogg,.opus',
} as const;

interface Props {
  accept: keyof typeof ACCEPTED;
  onFile: (file: File) => void;
  children: ReactNode;
}

/** Accepts a dropped file (from the computer or from the browser) or a click to choose one. */
export function DropZone({ accept, onFile, children }: Props) {
  const [over, setOver] = useState(false);
  const take = (files: FileList | null) => {
    const file = [...(files ?? [])].find(
      ({ name, type }) =>
        type.startsWith(`${accept}/`) ||
        // Some systems don't know the type of WhatsApp voice notes.
        (accept === 'audio' && name.toLowerCase().endsWith('.opus')),
    );
    if (file) onFile(file);
  };
  return (
    <label
      className="drop-zone"
      data-over={over}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files);
      }}
    >
      <input
        type="file"
        accept={ACCEPTED[accept]}
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      {children}
    </label>
  );
}
