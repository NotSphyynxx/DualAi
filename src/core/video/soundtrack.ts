import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from 'mediabunny';

const SAMPLE_RATE = 48_000;

export interface SoundSegment {
  clip: Blob;
  /** Seconds inside the clip. */
  start: number;
  end: number;
  speed: number;
  volume: number;
  /** Seconds in the final video. */
  at: number;
}

export interface Track {
  blob: Blob;
  volume: number;
}

async function playClip(context: OfflineAudioContext, segment: SoundSegment): Promise<void> {
  const { clip, start, end, speed, volume, at } = segment;
  if (volume === 0) return;
  using input = new Input({ source: new BlobSource(clip), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  // A clip Chrome can't hear is still worth showing.
  if (!track || !(await track.canDecode())) return;
  const output = new GainNode(context, { gain: volume });
  output.connect(context.destination);
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
    const skipped = Math.max(0, start - timestamp);
    const length = Math.min(buffer.duration, end - timestamp) - skipped;
    if (length <= 0) continue;
    const node = new AudioBufferSourceNode(context, { buffer, playbackRate: speed });
    node.connect(output);
    node.start(at + (timestamp + skipped - start) / speed, skipped, length);
  }
}

/** Mixes the clips' own sound with the optional music and voice-over, at the levels Claude chose. */
export async function mixSoundtrack(
  segments: readonly SoundSegment[],
  { music, voice }: { music: Track | null; voice: Track | null },
  seconds: number,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  for (const segment of segments) await playClip(context, segment);

  for (const track of [music, voice]) {
    if (!track) continue;
    const buffer = await context.decodeAudioData(await track.blob.arrayBuffer());
    const gain = new GainNode(context, { gain: track.volume });
    const node = new AudioBufferSourceNode(context, { buffer, loop: track === music });
    if (track === music) {
      // Avoids stopping the music dead on the last frame.
      gain.gain.setValueAtTime(track.volume, Math.max(0, seconds - 1));
      gain.gain.linearRampToValueAtTime(0, seconds);
    }
    node.connect(gain).connect(context.destination);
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
