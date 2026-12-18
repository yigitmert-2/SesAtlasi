import { rate, fingerprint, queryPrint } from './fingerprint'
export async function decode(clip: Blob, query = false) {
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
  return queryPrint(mono.subarray(0, 6 * rate))
}
