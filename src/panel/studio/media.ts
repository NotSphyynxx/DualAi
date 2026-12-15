import { useEffect, useState } from 'react';
import type { Project } from '../../core/types';
import { projects, studio } from '../services';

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

/** Product photos, made small enough to upload quickly. */
export async function photoFiles(project: Project): Promise<{ name: string; blob: Blob }[]> {
  const photos = project.media.filter(({ kind }) => kind === 'image');
  return Promise.all(
    photos.map(async ({ id }, index) => {
      const bitmap = await createImageBitmap(await projects.readMedia(id));
      const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const canvas = new OffscreenCanvas(
        Math.round(bitmap.width * scale),
        Math.round(bitmap.height * scale),
      );
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas');
      context.fillStyle = '#fff'; // JPEG has no transparency
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      return { name: `photo-${index + 1}.jpg`, blob };
    }),
  );
}

function once(target: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    target.addEventListener(event, () => resolve(), { once: true });
    target.addEventListener('error', () => reject(new Error('Unreadable video')), { once: true });
  });
}

async function middleFrame(mediaId: string): Promise<Blob> {
  const url = URL.createObjectURL(await projects.readMedia(mediaId));
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    const loaded = once(video, 'loadeddata');
    video.src = url;
    await loaded;
    const seeked = once(video, 'seeked');
    video.currentTime = video.duration / 2;
    await seeked;
    const scale = Math.min(1, 960 / video.videoHeight);
    const canvas = new OffscreenCanvas(
      Math.round(video.videoWidth * scale),
      Math.round(video.videoHeight * scale),
    );
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The middle frame of every clip, so Claude can see what Gemini filmed. */
export async function stillFiles(project: Project): Promise<{ name: string; blob: Blob }[]> {
  const files: { name: string; blob: Blob }[] = [];
  for (const shot of project.plan?.shots ?? []) {
    const clip = project.clips[shot.id];
    if (clip) files.push({ name: `${shot.id}.jpg`, blob: await middleFrame(clip) });
  }
  return files;
}

export const addSound = (projectId: string, role: 'music' | 'voice', file: File) =>
  studio.addMedia(projectId, { name: file.name, blob: file }, role);
