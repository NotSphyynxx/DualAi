import type { Cut, Motion } from '../../shared/ipc';

/** Builds the ffmpeg command for the final video. Pure, so it can be unit tested. */

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const ZOOM = 0.12;

export interface Clip {
  path: string;
  durationSeconds: number;
  hasAudio: boolean;
}

export interface Segment {
  clip: Clip;
  cut: Cut;
  captionPath: string | null;
}

export interface Soundtrack {
  musicPath: string | null;
  voicePath: string | null;
}

/** Fits a cut inside its clip: Claude may plan slightly past the real end. */
export function fitCut(cut: Cut, clipSeconds: number): { start: number; duration: number } {
  const start = cut.start < clipSeconds - 0.2 ? cut.start : 0;
  return { start, duration: Math.min(cut.end, start + (cut.end - cut.start), clipSeconds) - start };
}

function motionFilter(motion: Motion, duration: number): string | null {
  const progress = `min(on/${Math.max(1, Math.round(duration * FPS))},1)`;
  const center = `x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2'`;
  const pan = (position: string) => `z=${1 + ZOOM}:x='(iw-iw/zoom)*${position}':y='(ih-ih/zoom)/2'`;
  const expressions: Record<Exclude<Motion, 'none'>, string> = {
    'zoom-in': `z='1+${ZOOM}*${progress}':${center}`,
    'zoom-out': `z='${1 + ZOOM}-${ZOOM}*${progress}':${center}`,
    'pan-left': pan(`(1-${progress})`),
    'pan-right': pan(progress),
  };
  if (motion === 'none') return null;
  // zoompan moves by whole pixels; working at double size keeps the motion smooth.
  return `scale=${WIDTH * 2}:${HEIGHT * 2},zoompan=${expressions[motion]}:d=1:s=${WIDTH}x${HEIGHT}:fps=${FPS}`;
}

const STEREO = 'aresample=48000,aformat=channel_layouts=stereo';

/** Loudness of each track. The voice leads; without one, the clips' own sound stays in front. */
function volumes({ musicPath, voicePath }: Soundtrack): { clips: number; music: number } {
  if (voicePath) return { clips: 0.25, music: 0.18 };
  return { clips: musicPath ? 0.7 : 1, music: 0.35 };
}

export function buildRenderArgs(
  segments: readonly Segment[],
  soundtrack: Soundtrack,
  output: string,
): string[] {
  const inputs: string[] = [];
  const filters: string[] = [];
  let inputCount = 0;
  let total = 0;

  segments.forEach(({ clip, cut, captionPath }, index) => {
    const { start, duration } = fitCut(cut, clip.durationSeconds);
    total += duration;
    const seconds = duration.toFixed(3);
    const clipInput = inputCount++;
    inputs.push('-ss', start.toFixed(3), '-t', seconds, '-i', clip.path);

    const video = [
      `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase`,
      `crop=${WIDTH}:${HEIGHT}`,
      `fps=${FPS}`,
      motionFilter(cut.motion, duration),
      'setsar=1',
    ].filter((filter) => filter !== null);
    const finish = [
      ...(cut.transition === 'fade' ? ['fade=t=in:st=0:d=0.3'] : []),
      'format=yuv420p',
      'setpts=PTS-STARTPTS',
    ].join(',');

    if (captionPath) {
      const captionInput = inputCount++;
      inputs.push('-i', captionPath);
      filters.push(
        `[${clipInput}:v]${video.join(',')}[base${index}]`,
        `[base${index}][${captionInput}:v]overlay=0:0,${finish}[v${index}]`,
      );
    } else {
      filters.push(`[${clipInput}:v]${video.join(',')},${finish}[v${index}]`);
    }

    const audio = clip.hasAudio ? `[${clipInput}:a:0]${STEREO},apad` : 'anullsrc=r=48000:cl=stereo';
    filters.push(`${audio},atrim=0:${seconds},asetpts=PTS-STARTPTS[a${index}]`);
  });

  const streams = segments.map((_segment, index) => `[v${index}][a${index}]`).join('');
  filters.push(`${streams}concat=n=${segments.length}:v=1:a=1[video][clips]`);

  const { musicPath, voicePath } = soundtrack;
  const volume = volumes(soundtrack);
  const tracks = ['[clipsLevel]'];
  filters.push(`[clips]volume=${volume.clips}[clipsLevel]`);
  if (musicPath) {
    inputs.push('-i', musicPath);
    const length = total.toFixed(3);
    const fadeStart = Math.max(0, total - 1).toFixed(3);
    filters.push(
      // Looped here, not with -stream_loop, which makes ffmpeg 6 hang instead of exiting.
      `[${inputCount++}:a:0]${STEREO},atrim=0:${length},aloop=loop=-1:size=2147483647,atrim=0:${length},volume=${volume.music},afade=t=out:st=${fadeStart}:d=1[music]`,
    );
    tracks.push('[music]');
  }
  if (voicePath) {
    inputs.push('-i', voicePath);
    filters.push(`[${inputCount++}:a:0]${STEREO},apad,atrim=0:${total.toFixed(3)}[voice]`);
    tracks.push('[voice]');
  }
  filters.push(
    `${tracks.join('')}amix=inputs=${tracks.length}:duration=first:normalize=0,alimiter=limit=0.95[audio]`,
  );

  return [
    ...['-hide_banner', '-nostdin', '-y'],
    ...inputs,
    ...['-filter_complex', filters.join(';')],
    ...['-map', '[video]', '-map', '[audio]'],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k'],
    ...['-movflags', '+faststart', output],
  ];
}

/** Reads what `ffmpeg -i` prints about a file. */
export function parseProbe(log: string): Omit<Clip, 'path'> {
  const match = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
  if (!match || !/Stream #.*Video:/.test(log)) throw new Error('Not a readable video');
  const [, hours, minutes, seconds] = match.map(Number) as [number, number, number, number];
  return {
    durationSeconds: hours * 3600 + minutes * 60 + seconds,
    hasAudio: /Stream #.*Audio:/.test(log),
  };
}
