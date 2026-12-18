// Mono, 8 kHz. Each frame records the strongest bin in four bands, never the waveform.
export const rate = 8000
const size = 1024,
  hop = 320
const bands = [14, 40, 88, 172, 360]
const windowFn = Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)),
)
const reverse = windowFn.map((_, i) =>
  parseInt(i.toString(2).padStart(10, '0').split('').reverse().join(''), 2),
)
// Boost quiet queries by at most 20 dB. Preserve the silence gate for near-zero inputs.
export function queryPrint(input: Float32Array) {
  const rms = Math.sqrt(input.reduce((acc, x) => acc + x * x, 0) / input.length)
  if (rms >= 0.02 || rms < 0.0003) return fingerprint(input)
  const gain = Math.min(10, 0.02 / rms)
  return fingerprint(input.map((x) => x * gain))
}
export function fingerprint(input: Float32Array) {
  const frames: number[][] = []
  const re = new Float64Array(size),
    im = new Float64Array(size)
  for (let start = 0; start + size <= input.length; start += hop) {
    let power = 0
    im.fill(0)
    for (let i = 0; i < size; i++) {
      const v = input[start + i]
      re[reverse[i]] = v * windowFn[i]
      power += v * v
    }
    if (power / size < 0.000001) {
      frames.push([0, 0, 0, 0])
      continue
    }
    for (let n = 2; n <= size; n *= 2) {
      const angle = (-2 * Math.PI) / n
      for (let j = 0; j < n / 2; j++) {
        const cos = Math.cos(angle * j),
          sin = Math.sin(angle * j)
        for (let i = j; i < size; i += n) {
          const k = i + n / 2
          const a = re[k] * cos - im[k] * sin,
            b = re[k] * sin + im[k] * cos
          re[k] = re[i] - a
          im[k] = im[i] - b
          re[i] += a
          im[i] += b
        }
      }
    }
    const peaks = []
    for (let band = 0; band < 4; band++) {
      let best = 0,
        bin = 0
      for (let j = bands[band]; j < bands[band + 1]; j++) {
        const energy = re[j] ** 2 + im[j] ** 2
        if (energy > best) {
          best = energy
          bin = j
        }
      }
      peaks.push(best > 0.0001 ? bin : 0)
    }
    frames.push(peaks)
  }
  return frames
}
export type Print = { work: number; frames: number[][] }
// Require at least 60% temporal overlap, including when listening starts before playback.
// Both an absolute threshold and separation from the next song guard against false positives.
export function match(input: number[][], library: Print[]) {
  const voiced = input.filter((row) => row.some(Boolean)).length
  if (voiced < 50) throw Error('Kullanılabilir ses alınamadı. Yeniden dene.')
  const minFrames = Math.max(50, Math.ceil(input.length * 0.6))
  const minEvidence = Math.max(150, Math.ceil(voiced * 1.9))
  let best = 0,
    next = 0,
    id = 0
  const hits = new Float64Array(4)
  for (const { frames, work } of library) {
    let score = 0
    for (let shift = minFrames - input.length; shift <= frames.length - minFrames; shift++) {
      const start = Math.max(0, -shift),
        end = Math.min(input.length, frames.length - shift)
      let total = 0,
        shared = 0
      hits.fill(0)
      for (let i = start; i < end; i++) {
        const a = input[i],
          b = frames[i + shift]
        for (let band = 0; band < 4; band++) {
          if (!a[band]) continue
          total++
          if (!b[band]) continue
          shared++
          // Sharing a nearby pitch is weak evidence, especially for low sustained notes.
          const distance = Math.abs(a[band] - b[band])
          if (distance === 0) hits[band]++
          else if (distance === 1) hits[band] += 0.2
        }
      }
      if (total >= minEvidence && shared >= 120) {
        const good = hits[0] + hits[1] + hits[2] + hits[3]
        // A single sustained note must not explain most of the match.
        if (3 * Math.max(hits[0], hits[1], hits[2], hits[3]) > 2 * good) continue
        const coverage = (end - start) / input.length
        // Give partial credit for quiet references, with a penalty for missing peaks.
        score = Math.max(score, (good / Math.sqrt(total * shared)) * (0.8 + 0.2 * coverage))
      }
    }
    if (score > best) {
      next = best
      best = score
      id = work
    } else next = Math.max(next, score)
  }
  return best >= 0.38 && best - next >= 0.075 ? id : null
}
