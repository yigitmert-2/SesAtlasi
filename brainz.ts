import { setTimeout as sleep } from 'node:timers/promises'
export const headers = { 'User-Agent': 'SesAtlasi/0.2.0' }
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
export function makeQueue(fetcher = fetch) {
  let next = 0,
    size = 0
  let tail = Promise.resolve()
  const pending = new Map<string, Promise<any>>()
  return function request(path: string): Promise<any> {
    const old = pending.get(path)
    if (old) return old
    if (size >= 8) return Promise.reject(Error('queue'))
    size++
    const task = tail
      .then(async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          await sleep(Math.max(0, next - Date.now()))
          next = Date.now() + 1150
          const r = await fetcher('https://musicbrainz.org/ws/2/' + path, {
            headers,
            signal: AbortSignal.timeout(9000),
          })
          if (r.ok) return r.json()
          await r.body?.cancel()
          if (![503, 429].includes(r.status)) throw Error('MusicBrainz ' + r.status)
          const retry = Number(r.headers.get('Retry-After')) || 1
          next = Date.now() + Math.max(retry * 1000, 1800 * 2 ** attempt)
          if (retry > 10) break
        }
        throw Error('MusicBrainz yoğun')
      })
      .finally(() => {
        size--
        pending.delete(path)
      })
    pending.set(path, task)
    tail = task.then(
      () => {},
      () => {},
    )
    return task
  }
}
export const request = makeQueue()
export function credits(item: any): string {
  return (item['artist-credit'] ?? []).map((c: any) => c.name + (c.joinphrase ?? '')).join('')
}
export const release = (id: string) =>
  request('release/' + id + '?inc=recordings+release-groups+artist-credits&fmt=json')
export function simplify(r: any, genre: string) {
  const album = r.title,
    artist = credits(r),
    group = r['release-group']
  const base = {
    album,
    release: r.id,
    genre,
    year: group['first-release-date']?.slice(0, 4) || r.date?.slice(0, 4) || null,
  }
  const tracks = r.media.flatMap((m: any) =>
    m.tracks.map((t: any) => ({
      ...base,
      title: t.title,
      artist: credits(t) || credits(t.recording) || artist,
      kind: 'Şarkı',
      mbid: t.recording.id,
    })),
  )
  if (group['primary-type'] === 'Album')
    tracks.unshift({ ...base, title: album, artist, kind: 'Albüm', mbid: group.id })
  return tracks
}
