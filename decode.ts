import { rate, fingerprint, queryPrint } from './fingerprint'
export async function decode(clip: Blob, query = false, onClip?: (clip: Float32Array) => void) {
  const context = new OfflineAudioContext(1, rate, rate)
  const buffer = await context.decodeAudioData(await clip.arrayBuffer())
  if (buffer.duration > 90 || buffer.duration < 2) throw Error('Sesin uzunluğu uygun değil.')
  const mono = new Float32Array(buffer.length)
  for (let i = 0; i < buffer.numberOfChannels; i++) {
    const channel = buffer.getChannelData(i)
    for (let j = 0; j < mono.length; j++) mono[j] += channel[j] / buffer.numberOfChannels
  }
  if (!query) return fingerprint(mono)
  if (mono.length < rate * 3) throw Error('En az 3 saniyelik bir örnek seç.')
  const sample = mono.slice(0, 6 * rate)
  onClip?.(sample)
  return queryPrint(sample)
}

// Re-encode only the analysed section, with no original filename, tags or trailing audio.
export function pcm16(sample: Float32Array) {
  const bytes = new DataView(new ArrayBuffer(Math.min(sample.length, 6 * rate) * 2))
  for (let i = 0; i < bytes.byteLength / 2; i++)
    bytes.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(sample[i] * 32768))), true)
  return bytes.buffer
}
