import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { rate, fingerprint, queryPrint } from '../fingerprint.ts'

const tracks = JSON.parse(await readFile('audio-lab/sources.json', 'utf8'))
assert.equal(tracks.length, 120)
assert.equal(new Set(tracks.map((t) => t.id)).size, 120)
assert.equal(new Set(tracks.map((t) => t.hash)).size, 120)
assert.ok(tracks.every((t, i) => t.included === i < 60 && /^[a-f0-9]{40}$/.test(t.id)))
const refs = [],
  cases = []
const license = 'https://creativecommons.org/licenses/by/4.0/'
const credits = [
  '# SesAtlası · Kısa ses örnekleri',
  '',
  'Kevin MacLeod (incompetech.com) · [CC BY 4.0](' +
    license +
    ') · [Sanatçının kullanım koşulları](https://incompetech.com/music/royalty-free/faq.html)',
  '',
  'Eserlerin yalnızca başlangıç kesitleri alındı. Tek kanallı 8 kHz sese dönüştürüldü. Ses parmak izleri ve altı saniyelik temiz, gürültülü ve yankılı test örnekleri üretildi. Bağlantılar özgün kayıtlara gider.',
  '',
]
const dir = 'audio-lab/examples'
await mkdir(dir, { recursive: true })
function wav(pcm) {
  const head = Buffer.alloc(44)
  head.write('RIFF')
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}
for (const [i, t] of tracks.entries()) {
  const raw = await readFile('.audio-cache/' + t.id + '.pcm')
  assert.equal(createHash('sha256').update(raw).digest('hex'), t.hash)
  const clip = Float32Array.from(
    new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2),
    (v) => v / 32768,
  )
  if (t.included)
    refs.push({
      title: t.title,
      artist: 'Kevin MacLeod',
      url: t.url,
      genre: t.genre,
      id: t.id,
      frames: fingerprint(clip),
    })
  // Control excerpts with a long silent run-in use a later window of the same recording.
  const skip = !t.included && t.seconds > 8 ? 6 : 0
  const offset =
    Math.floor((t.included ? 3 + ((i * 7.97) % 6) : skip + 0.65 + (i % 13) / 10) * rate) + 127
  const clean = clip.slice(offset, offset + 6 * rate)
  assert.equal(clean.length, 6 * rate)
  const rms = Math.sqrt(clean.reduce((a, b) => a + b * b, 0) / clean.length)
  let seed = (i + 1) * 771
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647 - 0.5) * Math.sqrt(12)
  }
  const noisy = clean.map(
    (x, j) =>
      0.57 *
      (x +
        0.26 * (clean[j - 359] || 0) +
        0.12 * (clean[j - 729] || 0) +
        noise() * rms * 10 ** (-15 / 20)),
  )
  // Additional stress check at a different offset with a limited frequency response.
  const alternateOffset = (skip + 0.25) * rate
  const alternate = clip.slice(alternateOffset, alternateOffset + 6 * rate)
  assert.equal(alternate.length, 6 * rate)
  let low = 0,
    high = 0
  const filtered = alternate.map((x) => {
    low += (1 - Math.exp((-2 * Math.PI * 180) / rate)) * (x - low)
    high += (1 - Math.exp((-2 * Math.PI * 2500) / rate)) * (x - low - high)
    return high
  })
  const power = Math.sqrt(filtered.reduce((a, b) => a + b * b, 0) / filtered.length)
  const stress = filtered.map(
    (v, j) => v + 0.25 * (filtered[j - 563] || 0) + noise() * power * 10 ** (-12 / 20),
  )
  cases.push({
    id: t.id,
    included: t.included,
    offset,
    alternateOffset,
    filtered: queryPrint(stress),
    clean: queryPrint(clean),
    noisy: queryPrint(noisy),
  })
  if (i === 0 || i === 60)
    credits.push(i === 0 ? '## Tanıma kataloğu' : '\n## Katalog dışı kontrol grubu', '')
  credits.push('- [' + t.title + '](' + t.url + ') · Kevin MacLeod, CC BY 4.0')
  if (i < 4 || i === 60) {
    const name = i === 60 ? 'outside' : 'sample-' + (i + 1)
    await writeFile(
      dir + '/' + name + '.wav',
      wav(i === 60 ? raw : raw.subarray(rate * 4, rate * 2 * 14)),
    )
    credits.push('  - ' + name + '.wav · ' + (i === 60 ? '0–8' : '2–14') + '. saniyeler, mono WAV')
  }
}
assert.equal(refs.length, 60)
await writeFile('audio-lab/CREDITS.md', credits.join('\n') + '\n')
await writeFile('audio-lab/library.json', JSON.stringify(refs))
await writeFile('audio-lab/queries.json', JSON.stringify(cases))
console.log(refs.length, 'referans,', cases.length, 'test kesiti')
await mkdir('public', { recursive: true })
await writeFile('public/recognition-demo.json', JSON.stringify(cases.slice(0, 4).map((q) => q.noisy)))
