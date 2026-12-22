import express from 'express'
import type { Query } from './catalog.ts'

const quota = 'Ücretsiz AudD deneme sınırına ulaşıldı. Yerel tanıma açık.'
const unavailable = 'AudD denemesi şu anda kullanılamıyor. Yerel tanıma açık.'
const length = '3–6 saniyelik ses gerekli.'
const raw = express.raw({ type: 'application/octet-stream', limit: 96000, inflate: false })

// No account, configuration override, retry or alternate endpoint.
export async function identify(pcm: Buffer, send = fetch) {
  const wav = Buffer.alloc(44 + pcm.length)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(pcm.length, 40)
  pcm.copy(wav, 44)
  const body = new FormData()
  body.set('api_token', 'test')
  body.set('file', new Blob([wav], { type: 'audio/wav' }), 'sample.wav')
  const response = await send('https://api.audd.io/', {
    method: 'POST',
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 429) throw Error(quota)
  const data = await response.json()
  if (Number(data?.error?.error_code) === 901) throw Error(quota)
  if (!response.ok || data?.status !== 'success') throw Error(unavailable)
  if (data.result === null) return null
  const { artist, title, album } = data.result
  if (![artist, title].every((v) => typeof v === 'string' && v.trim())) throw Error(unavailable)
  return {
    artist: artist.trim().slice(0, 200),
    title: title.trim().slice(0, 200),
    album: typeof album === 'string' ? album.slice(0, 200) : '',
  }
}

export function registerAudD(app: express.Express, query: Query, send = fetch) {
  app.get('/api/audd', async (_, res) => {
    const [row] =
      await query(`select count(*) filter(where used_at <= now() - interval '24 hours')::int as remaining,
      min(used_at) filter(where used_at > now() - interval '24 hours') + interval '24 hours' as available
      from audd_slots`)
    res.json(row)
  })
  app.post(
    '/api/audd',
    // An oversized body fails inside the parser; answer with the same length message.
    (req, res, next) =>
      raw(req, res, (err?: { type?: string }) =>
        err?.type === 'entity.too.large' ? res.status(400).json(length) : next(err),
      ),
    async (req, res) => {
      if (req.get('X-AudD-Consent') !== 'send-once')
        return res.status(403).json('Gönderim onayı gerekli.')
      const pcm = req.body
      if (!Buffer.isBuffer(pcm) || pcm.length < 48000 || pcm.length > 96000 || pcm.length % 2)
        return res.status(400).json(length)
      // Lock a slot before transmission. Even failures count, including across restarts.
      const slots = await query(`update audd_slots set used_at=now() where slot=(
       select slot from audd_slots where used_at <= now() - interval '24 hours'
       order by used_at,slot limit 1 for update skip locked
    ) returning slot`)
      if (!slots.length) return res.status(429).json(quota)
      try {
        res.json({ result: await identify(pcm, send) })
      } catch (e) {
        if (e instanceof Error && e.message === quota) return res.status(429).json(quota)
        res.status(503).json(unavailable)
      }
    },
  )
}
