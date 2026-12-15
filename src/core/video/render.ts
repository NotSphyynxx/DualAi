import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  VideoSampleSink,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import type { Cut } from '../types';
import { captionLayer } from './captions';
import { mixSoundtrack } from './soundtrack';
import { FADE_SECONDS, FPS, HEIGHT, WIDTH, fitCut, frameCount, visibleArea } from './timeline';

export interface Segment {
  clip: Blob;
  cut: Cut;
}

/** How long a clip is. Throws if Chrome can't play it. */
export async function probe(clip: Blob): Promise<number> {
  using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('Not a readable video');
  return track.computeDuration();
}

/** Draws one cut, frame by frame, starting at frame `first` of the final video. */
async function drawSegment(
  { clip, cut }: Segment,
  { start, frames, first }: { start: number; frames: number; first: number },
  context: OffscreenCanvasRenderingContext2D,
  video: CanvasSource,
  onFrame: () => void,
): Promise<void> {
  using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('Not a readable video');
  const caption = cut.caption ? captionLayer(cut.caption) : null;
  const offset = await track.getFirstTimestamp();
  const times = Array.from({ length: frames }, (_, frame) => offset + start + frame / FPS);

  let frame = 0;
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(times)) {
    // Without a new picture, the previous one stays on the canvas.
    if (sample) {
      using picture = sample;
      const size = { width: picture.displayWidth, height: picture.displayHeight };
      const { x, y, width, height } = visibleArea(size, cut.motion, frame / frames);
      context.globalAlpha = 1;
      picture.draw(context, x, y, width, height, 0, 0, WIDTH, HEIGHT);
      if (caption) context.drawImage(caption, 0, 0);
      const shown = cut.transition === 'fade' ? frame / FPS / FADE_SECONDS : 1;
      if (shown < 1) {
        context.globalAlpha = 1 - shown;
        context.fillStyle = '#000';
        context.fillRect(0, 0, WIDTH, HEIGHT);
      }
    }
    await video.add((first + frame) / FPS, 1 / FPS);
    frame += 1;
    onFrame();
  }
}

/** Makes the final 9:16 MP4 on the user's computer, with Chrome's own encoders. */
export async function renderVideo(
  segments: readonly Segment[],
  sound: { music: Blob | null; voice: Blob | null },
  onProgress: (done: number) => void,
): Promise<Blob> {
  const parts: (Segment & { start: number; frames: number; first: number })[] = [];
  let total = 0;
  for (const segment of segments) {
    const { start, duration } = fitCut(segment.cut, await probe(segment.clip));
    const frames = frameCount(duration);
    parts.push({ ...segment, start, frames, first: total });
    total += frames;
  }

  const size = { width: WIDTH, height: HEIGHT, frameRate: FPS, quality: QUALITY_HIGH };
  // The second choices are for systems without H.264 or AAC encoders, such as some Linux ones.
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9'], size);
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus']);
  if (!videoCodec || !audioCodec) throw new Error('This browser cannot create videos');

  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('No canvas');
  context.imageSmoothingQuality = 'high';

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  const audio = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  try {
    await output.start();
    const mix = await mixSoundtrack(
      parts.map(({ clip, start, frames, first }) => ({
        clip,
        start,
        duration: frames / FPS,
        at: first / FPS,
      })),
      sound,
      total / FPS,
    );
    let drawn = 0;
    const draw = async () => {
      for (const part of parts) {
        await drawSegment(part, part, context, video, () => onProgress(++drawn / total));
      }
      video.close();
    };
    await Promise.all([draw(), audio.add(mix).then(() => audio.close())]);
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  }
  if (!target.buffer) throw new Error('The video is empty');
  return new Blob([target.buffer], { type: 'video/mp4' });
}
