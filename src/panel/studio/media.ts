import { useEffect, useState } from 'react';
import { projects } from '../services';

/** A blob: URL for a project file, or null while it loads. */
export function useMediaUrl(mediaId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let created: string | null = null;
    let cancelled = false;
    projects.readMedia(mediaId).then(
      (blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      },
      (error: unknown) => console.error('Could not load media', error),
    );
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [mediaId]);
  return url;
}
