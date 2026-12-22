// Explicit, opt-in live check. No audio files are written to disk.
import { MPEGDecoder } from 'mpg123-decoder'
import { writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { match, queryPrint } from '../fingerprint.ts'
const tracks = [
  ['İnkârın Şarkısı', '01-inkarin-sarkisi'],
  ['Her Günün Şarkısı', '01-HerGununSarkisi', 'la'],
  ['Hoşçakal', '02-hoscakal'],
  ['Mesele A', '03-mesele-a'],
  ['Selam Size', '05-selam-size'],
  ['Kara Kızıl ve Sair', '06-kara-kizil-ve-sair'],
  ['Filistin Oleyi', '02-FilistinOleyi', 'la'],
  ['Rasta Semahı', '07-rasta-semahi'],
  ['Her Yerin Şarkısı', '08-her-yerin-sarkisi'],
  ['Biber Oleyi', '04-BiberOleyi', 'la'],
]
const live = process.argv.includes('--send-free')
const api = 'http://127.0.0.1:' + Number(process.env.PORT ?? 5173) + '/api/'
const library = await (await fetch(api + 'references')).json()
const results = []
const slug = (s) =>
  s
    .toLowerCase()
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')
async function excerpt(url) {
  const res = await fetch(url, {
    headers: { Range: 'bytes=680000-1099999' },
    signal: AbortSignal.timeout(24000),
  })
  if (
    res.status !== 200 &&
    (res.status !== 206 || !res.headers.get('content-range')?.startsWith('bytes 680000-'))
  ) {
    await res.body?.cancel()
    throw Error('Kesit alınamadı ' + res.status)
  }
  const start = res.status === 200 ? 680000 : 0
  const bytes = Buffer.alloc(420000)
  let read = 0
  for await (const chunk of res.body) {
    if (read + chunk.length > start)
      bytes.set(
        chunk.subarray(Math.max(0, start - read), start + bytes.length - read),
        Math.max(0, read - start),
      )
    read += chunk.length
    if (read >= start + bytes.length) break
  }
  const decoder = new MPEGDecoder()
  await decoder.ready
  try {
    const { sampleRate, channelData, samplesDecoded } = decoder.decode(bytes)
    if (!sampleRate || samplesDecoded < 7 * sampleRate) throw Error('Kısa kesit')
    const pcm = Buffer.alloc(96000)
    for (let i = 0; i < 48000; i++) {
      const a = sampleRate + Math.floor((i * sampleRate) / 8000),
        b = sampleRate + Math.floor(((i + 1) * sampleRate) / 8000)
      let sum = 0
      for (const channel of channelData) for (let j = a; j < b; j++) sum += channel[j]
      pcm.writeInt16LE(
        Math.max(-32768, Math.min(32767, Math.round((32768 * sum) / (b - a) / channelData.length))),
        i * 2,
      )
    }
    return pcm
  } finally {
    decoder.free()
  }
}
for (const [title, path, album = 'daima'] of tracks) {
  const url =
    'https://bandista.org/wp-content/uploads/' +
    (album === 'la' ? '2022/08/bANDiSTA-LA-' : '2019/01/bANDiSTA-daima-') +
    path +
    '.mp3'
  const row = { artist: 'Bandista', title, url }
  results.push(row)
  try {
    const pcm = await excerpt(url)
    const frames = queryPrint(
      Float32Array.from(new Int16Array(pcm.buffer, pcm.byteOffset, 48000), (x) => x / 32768),
    )
    row.local = match(frames, library)
    console.log(title, 'yerel', row.local)
    if (!live || row.local) continue
    const response = await fetch(api + 'audd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-AudD-Consent': 'send-once' },
      body: pcm,
    })
    const data = await response.json()
    if (!response.ok) {
      row.error = data
      console.log(response.status, data)
      break
    }
    row.result = data.result
    row.correct =
      !!data.result && slug(data.result.artist) === 'bandista' && slug(data.result.title) === slug(title)
    console.log(data.result, row.correct)
  } catch (e) {
    row.error = e.message
    console.log(title, e.message, e.cause?.code)
  } finally {
    if (live) await writeFile('audio-lab/turkish-results.json', JSON.stringify(results, null, 2) + '\n')
    await wait(600)
  }
}
