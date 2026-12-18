// Run only on demand. Read partial MP3s, keep mono excerpts outside the web root.
import { MPEGDecoder } from 'mpg123-decoder'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
const collection = 'KevinMacLeod_2019-04_Discography'
const base = 'https://archive.org/download/' + collection + '/'
const headers = { 'User-Agent': 'SesAtlasi/0.2.0' }
const dir = '.audio-cache/'
await mkdir(dir, { recursive: true })
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const tracks = JSON.parse(await readFile('audio-lab/sources.json', 'utf8'))
const cached = new Set(await readdir(dir))
if (tracks.length !== 120 || new Set(tracks.map((t) => t.id)).size !== 120)
  throw Error('Kaynak listesi eksik')
if (tracks.some((t) => !cached.has(t.id + '.pcm'))) {
  const r = await fetch('https://archive.org/metadata/' + collection, {
    headers,
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw Error('Katalog ' + r.status)
  const { metadata, files } = await r.json()
  if (
    metadata.creator !== 'Kevin MacLeod' ||
    metadata.licenseurl?.replace('http:', 'https:') !== 'https://creativecommons.org/licenses/by/4.0/'
  )
    throw Error('Lisans doğrulanamadı')
  const verified = new Set(
    files
      .filter((f) => f.source === 'original' && f.artist === 'Kevin MacLeod' && f.name.endsWith('.mp3'))
      .map((f) => f.sha1 + ':' + base + f.name.split('/').map(encodeURIComponent).join('/')),
  )
  if (tracks.some((t) => !verified.has(t.id + ':' + t.url))) throw Error('Arşiv kaydı değişmiş')
}
async function download(t) {
  const { seconds } = t
  if (![8, 16].includes(seconds) || !/^[0-9a-f]{64}$/.test(t.hash)) throw Error('Kesit bilgisi')

  if (!/^[0-9a-f]{40}$/.test(t.id)) throw Error('Kaynak kimliği')
  const path = dir + t.id + '.pcm'
  try {
    const data = await readFile(path)
    if (data.length === seconds * 16000 && t.hash === hash(data)) return
    throw Error('Yerel kesit bozuk. Yalnızca bu dosyayı önbellekten çıkarıp tekrar deneyin. ' + path)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  const url = t.url
  if (!url.startsWith(base)) throw Error('Kaynak adresi')
  const response = await fetch(url, {
    headers: { ...headers, Range: 'bytes=0-' + (seconds * 40000 + 319999) },
    signal: AbortSignal.timeout(65000),
  })
  if (response.status !== 206) {
    await response.body?.cancel()
    throw Error('HTTP ' + response.status)
  }
  const decoder = new MPEGDecoder()
  await decoder.ready
  try {
    const { channelData, sampleRate, samplesDecoded } = decoder.decode(
      new Uint8Array(await response.arrayBuffer()),
    )
    const stride = sampleRate / 8000
    if (!stride || samplesDecoded < seconds * sampleRate)
      throw Error('Kısa örnek ' + samplesDecoded / sampleRate)
    const pcm = Buffer.alloc(seconds * 16000)
    const left = channelData[0],
      right = channelData[1] ?? left
    for (let i = 0; i < seconds * 8000; i++) {
      const start = Math.floor(i * stride),
        end = Math.floor((i + 1) * stride)
      let sum = 0
      for (let j = start; j < end; j++) sum += left[j] + right[j]
      pcm.writeInt16LE(
        Math.max(-32768, Math.min(32767, Math.round((16384 * sum) / (end - start)))),
        2 * i,
      )
    }
    const digest = hash(pcm)
    if (digest !== t.hash) throw Error('Kaynak değişmiş')
    await writeFile(path, pcm)
    return digest
  } finally {
    decoder.free()
  }
}
for (let i = 0; i < tracks.length; i += 4) {
  const batch = tracks.slice(i, i + 4)
  await Promise.all(
    batch.map(async (t, j) => {
      if (!cached.has(t.id + '.pcm')) await sleep(250 * j)
      await download(t)
    }),
  )
  if (batch.some((t) => !cached.has(t.id + '.pcm'))) {
    console.log(i + batch.length, '/', tracks.length)
    await sleep(350)
  }
}
console.log('120 ses kesiti doğrulandı.')
