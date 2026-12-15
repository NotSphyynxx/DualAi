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
  type VideoSample,
} from 'mediabunny';
import { sceneSeconds, type Edit, type Scene } from '../edit';
import { drawLayers } from './layers';
import { mixSoundtrack } from './soundtrack';
import { FPS, HEIGHT, WIDTH, cameraView, eased, frameCount } from './timeline';

type Context = OffscreenCanvasRenderingContext2D;

export interface RenderFiles {
  /** Shot number -> clip. */
  clips: ReadonlyMap<number, Blob>;
  photos: readonly Blob[];
  music: Blob | null;
  voice: Blob | null;
}

interface Part {
  scene: Scene;
  clip: Blob;
  /** First frame in the final video. */
  first: number;
  frames: number;
}

/** How long a clip is. Throws if Chrome can't play it. */
export async function probe(clip: Blob): Promise<number> {
  using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('Not a readable video');
  return (await track.computeDuration()) - (await track.getFirstTimestamp());
}

function newCanvas(): { canvas: OffscreenCanvas; context: Context } {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('No canvas');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

function drawPicture(context: Context, picture: VideoSample, scene: Scene, t: number): void {
  const cover = Math.max(WIDTH / picture.displayWidth, HEIGHT / picture.displayHeight);
  const size = { width: picture.displayWidth * cover, height: picture.displayHeight * cover };
  const { zoom, x, y, radians } = cameraView(scene.camera, t, size);
  const { brightness, contrast, saturation } = scene.color;
  context.save();
  context.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`;
  context.translate(WIDTH / 2, HEIGHT / 2);
  context.rotate(radians);
  context.translate(x, y);
  context.scale(zoom, zoom);
  picture.draw(context, -size.width / 2, -size.height / 2, size.width, size.height);
  context.restore();
}

/** Puts the new scene on screen over `before`, the last picture of the one it replaces. */
function drawTransition(
  context: Context,
  type: Scene['transition']['type'],
  progress: number,
  before: OffscreenCanvas | null,
  after: OffscreenCanvas,
): void {
  const p = eased('in-out', progress);
  context.globalAlpha = 1;
  if (before) context.drawImage(before, 0, 0);
  else {
    context.fillStyle = '#000';
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }
  context.save();
  switch (type) {
    case 'fade':
      context.globalAlpha = p;
      context.drawImage(after, 0, 0);
      break;
    case 'flash':
      if (progress > 0.3) context.drawImage(after, 0, 0);
      context.globalAlpha = progress > 0.3 ? (1 - progress) / 0.7 : progress / 0.3;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, WIDTH, HEIGHT);
      break;
    case 'slide-left':
    case 'slide-right': {
      const side = type === 'slide-left' ? 1 : -1;
      if (before) context.drawImage(before, -side * p * WIDTH, 0);
      context.drawImage(after, side * (1 - p) * WIDTH, 0);
      break;
    }
    case 'slide-up':
      if (before) context.drawImage(before, 0, -p * HEIGHT);
      context.drawImage(after, 0, (1 - p) * HEIGHT);
      break;
    case 'zoom':
      context.globalAlpha = p;
      context.translate(WIDTH / 2, HEIGHT / 2);
      context.scale(1.6 - 0.6 * p, 1.6 - 0.6 * p);
      context.drawImage(after, -WIDTH / 2, -HEIGHT / 2);
      break;
    case 'wipe':
      context.beginPath();
      context.rect(0, 0, p * WIDTH, HEIGHT);
      context.clip();
      context.drawImage(after, 0, 0);
      break;
    case 'cut':
      context.drawImage(after, 0, 0);
  }
  context.restore();
}

/** Makes the final 9:16 MP4 on the user's computer, with Chrome's own encoders. */
export async function renderVideo(
  edit: Edit,
  files: RenderFiles,
  onProgress: (done: number) => void,
): Promise<Blob> {
  const parts: Part[] = [];
  let total = 0;
  for (const scene of edit.scenes) {
    const clip = files.clips.get(scene.shot);
    if (!clip) throw new Error(`No clip for shot ${scene.shot}`);
    const frames = frameCount(sceneSeconds(scene));
    parts.push({ scene, clip, frames, first: total });
    total += frames;
  }

  const size = { width: WIDTH, height: HEIGHT, frameRate: FPS, quality: QUALITY_HIGH };
  // The second choices are for systems without H.264 or AAC encoders, such as some Linux ones.
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9'], size);
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus']);
  if (!videoCodec || !audioCodec) throw new Error('This browser cannot create videos');

  const photos = await Promise.all(files.photos.map((photo) => createImageBitmap(photo)));
  const screen = newCanvas();
  /** The scene alone, before its transition and the layers. */
  const stage = newCanvas();
  const previous = newCanvas();

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(screen.canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  const audio = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);

  const draw = async () => {
    for (const { scene, clip, first, frames } of parts) {
      using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('Not a readable video');
      const offset = (await track.getFirstTimestamp()) + scene.start;
      const times = Array.from({ length: frames }, (_, i) => offset + (i / FPS) * scene.speed);
      let frame = 0;
      for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(times)) {
        const t = frame / FPS;
        if (sample) {
          using picture = sample;
          // Without a new picture, the previous one stays on the stage.
          drawPicture(stage.context, picture, scene, t);
        }
        const { type, seconds } = scene.transition;
        const progress = type === 'cut' ? 1 : t / seconds;
        if (progress < 1) {
          const before = first > 0 ? previous.canvas : null;
          drawTransition(screen.context, type, progress, before, stage.canvas);
        } else screen.context.drawImage(stage.canvas, 0, 0);
        drawLayers(screen.context, edit.layers, (first + frame) / FPS, photos);
        await video.add((first + frame) / FPS, 1 / FPS);
        frame += 1;
        onProgress((first + frame) / total);
      }
      previous.context.drawImage(stage.canvas, 0, 0);
    }
    video.close();
  };

  try {
    await output.start();
    const mix = await mixSoundtrack(
      parts.map(({ clip, scene, first }) => ({ ...scene, clip, at: first / FPS })),
      {
        music: files.music && { blob: files.music, volume: edit.sound.music },
        voice: files.voice && { blob: files.voice, volume: edit.sound.voice },
      },
      total / FPS,
    );
    await Promise.all([draw(), audio.add(mix).then(() => audio.close())]);
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  } finally {
    for (const photo of photos) photo.close();
  }
  if (!target.buffer) throw new Error('The video is empty');
  return new Blob([target.buffer], { type: 'video/mp4' });
}
