import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';

const CELL = 360;
const LABEL = 36;

/**
 * One picture holding several moments of a video, each with its time. Claude can't watch a video,
 * but it can follow one from these.
 */
export async function contactSheet(video: Blob, count: number, columns: number): Promise<Blob> {
  using input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('Not a readable video');
  const first = await track.getFirstTimestamp();
  const seconds = (await track.computeDuration()) - first;
  const times = Array.from({ length: count }, (_, index) => ((index + 0.5) / count) * seconds);
  const height = Math.round(
    (CELL * (await track.getDisplayHeight())) / (await track.getDisplayWidth()),
  );
  const canvas = new OffscreenCanvas(CELL * columns, (height + LABEL) * Math.ceil(count / columns));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.font = '600 24px system-ui, sans-serif';
  context.textBaseline = 'middle';
  let index = 0;
  const frames = new VideoSampleSink(track).samplesAtTimestamps(times.map((time) => first + time));
  for await (const sample of frames) {
    const x = (index % columns) * CELL;
    const y = Math.floor(index / columns) * (height + LABEL);
    if (sample) {
      using picture = sample;
      picture.draw(context, x, y + LABEL, CELL, height);
    }
    context.fillStyle = '#fff';
    context.fillText(`${(times[index] ?? 0).toFixed(1)} s`, x + 8, y + LABEL / 2);
    index += 1;
  }
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}
