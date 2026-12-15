import { useEffect, useState } from 'react';
import type { Project } from '../../../shared/ipc';

const MIME: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/mp4', // Chromium plays most .mov files when told they are MP4
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
};

export async function loadBlob(project: Project, mediaId: string): Promise<Blob> {
  const media = project.media.find((item) => item.id === mediaId);
  const bytes = await window.api.readMedia({ projectId: project.id, mediaId });
  const type = MIME[media?.file.split('.').pop() ?? ''] ?? '';
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
}

/** A blob: URL for a project file, or null while it loads. */
export function useMediaUrl(project: Project, mediaId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let created: string | null = null;
    let cancelled = false;
    loadBlob(project, mediaId).then(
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
    // Files never change once written, so the ids are enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, mediaId]);
  return url;
}

export async function fileBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

function once(target: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    target.addEventListener(event, () => resolve(), { once: true });
    target.addEventListener('error', () => reject(new Error('Unreadable video')), { once: true });
  });
}

export async function canvasBytes(canvas: HTMLCanvasElement, type: string): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  if (!blob) throw new Error('Could not export the image');
  return new Uint8Array(await blob.arrayBuffer());
}

async function middleFrame(project: Project, mediaId: string): Promise<Uint8Array> {
  const url = URL.createObjectURL(await loadBlob(project, mediaId));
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
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / video.videoHeight);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await canvasBytes(canvas, 'image/jpeg');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves the middle frame of every clip, so Claude can see what Gemini filmed. */
export async function addStills(project: Project): Promise<Project> {
  let latest = project;
  for (const shot of project.plan?.shots ?? []) {
    const clip = project.clips[shot.id];
    if (!clip) continue;
    latest = await window.api.addMedia({
      projectId: project.id,
      name: `${shot.id}.jpg`,
      bytes: await middleFrame(project, clip),
      role: 'still',
      shotId: null,
    });
  }
  return latest;
}
