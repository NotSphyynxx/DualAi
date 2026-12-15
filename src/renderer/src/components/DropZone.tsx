import { useState, type ReactNode } from 'react';

interface Props {
  accept: 'image' | 'video';
  onFile: (file: File) => void;
  children: ReactNode;
}

/** Accepts a dropped file (from the computer or from a pane) or a click to choose one. */
export function DropZone({ accept, onFile, children }: Props) {
  const [over, setOver] = useState(false);
  const take = (files: FileList | null) => {
    const file = [...(files ?? [])].find((item) => item.type.startsWith(`${accept}/`));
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
        accept={
          accept === 'image'
            ? 'image/jpeg,image/png,image/webp'
            : 'video/mp4,video/quicktime,video/webm'
        }
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      {children}
    </label>
  );
}
