import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from 'mediabunny';
import { volumes } from './timeline';

const SAMPLE_RATE = 48_000;

export interface SoundSegment {
  clip: Blob;
  /** Seconds inside the clip, then seconds in the final video. */
  start: number;
  duration: number;
  at: number;
}

async function playClip(
  context: OfflineAudioContext,
  output: AudioNode,
  { clip, start, duration, at }: SoundSegment,
): Promise<void> {
  using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  // A clip Chrome can't hear is still worth showing.
  if (!track || !(await track.canDecode())) return;
  const end = start + duration;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
    const skipped = Math.max(0, start - timestamp);
    const length = Math.min(buffer.duration, end - timestamp) - skipped;
    if (length <= 0) continue;
    const node = new AudioBufferSourceNode(context, { buffer });
    node.connect(output);
    node.start(at + timestamp + skipped - start, skipped, length);
  }
}

/** Mixes the clips' own sound with the optional music and voice-over. */
export async function mixSoundtrack(
  segments: readonly SoundSegment[],
  { music, voice }: { music: Blob | null; voice: Blob | null },
  seconds: number,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  const volume = volumes({ music: music !== null, voice: voice !== null });

  const clips = new GainNode(context, { gain: volume.clips });
  clips.connect(context.destination);
  for (const segment of segments) await playClip(context, clips, segment);

  if (music) {
    const buffer = await context.decodeAudioData(await music.arrayBuffer());
    const gain = new GainNode(context, { gain: volume.music });
    gain.gain.setValueAtTime(volume.music, Math.max(0, seconds - 1));
    gain.gain.linearRampToValueAtTime(0, seconds);
    const node = new AudioBufferSourceNode(context, { buffer, loop: true });
    node.connect(gain).connect(context.destination);
    node.start();
  }
  if (voice) {
    const buffer = await context.decodeAudioData(await voice.arrayBuffer());
    const node = new AudioBufferSourceNode(context, { buffer });
    node.connect(context.destination);
    node.start();
  }
  return limitPeak(await context.startRendering());
}

/** Lowers the whole mix if its loudest moment would distort. */
function limitPeak(mix: AudioBuffer): AudioBuffer {
  const channels = [mix.getChannelData(0), mix.getChannelData(1)];
  let peak = 0;
  for (const channel of channels)
    for (const value of channel) peak = Math.max(peak, Math.abs(value));
  if (peak > 0.95) {
    const gain = 0.95 / peak;
    for (const channel of channels) channel.forEach((value, i) => (channel[i] = value * gain));
  }
  return mix;
}
