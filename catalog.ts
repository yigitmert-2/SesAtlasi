import type { Express } from 'express'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { request, credits, uuid, headers, credited, writers } from './brainz.ts'
export type Query = (sql: string, args?: unknown[]) => Promise<any[]>
type Item = {
  mbid: string
  title: string
  artist: string
  album: string
  year: string
  release: string
  genre: string
  kind: string
}

export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .replace(/[^\p{L}\p{N}]/gu, '')
const identity = (w: Item) => [fold(w.artist), fold(w.title), w.kind].join('/')
async function insert(query: Query, items: Item[]) {
  return query(
    `insert into works(title,artist,genre,kind,mbid,release_id,album,year)
 select title,artist,genre,kind,mbid,release,album,year from
 jsonb_to_recordset($1::jsonb) as i(title text,artist text,genre text,kind text,mbid uuid,release uuid,album text,year text)
 on conflict do nothing returning id`,
    [JSON.stringify(items)],
  )
}
export async function pilot(query: Query) {
  const seed: Item[] = JSON.parse(readFileSync('pilot.json', 'utf8'))
  const works = await query('select * from works')
  const existing = new Map(works.map((w) => [identity(w), w]))
  const used = new Set(works.map((w) => w.mbid))
  const add: Item[] = []
  for (const item of seed) {
    if (used.has(item.mbid)) continue
    const old = existing.get(identity(item))
    if (old) {
      if (old.id && !old.mbid)
        await query(
          'update works set mbid=$1,release_id=$2,album=$3,year=$4 where id=$5 and mbid is null',
          [item.mbid, item.release, item.album, item.year, old.id],
        )
      else continue
    } else add.push(item)
    used.add(item.mbid)
    existing.set(identity(item), item)
  }
  if (add.length) await insert(query, add)
  const drafts = JSON.parse(readFileSync('stories.json', 'utf8'))
  // Import the sourced story suggestions once. Every seeded note goes through
  // the editor queue. Older seeds that no editor has touched are replaced;
  // anything an editor edited, decided on or published is kept.
  await query(
    `with marker as (
   insert into app_seeds values ('pilot-notes-3') on conflict do nothing returning name
 ), stale as (
   delete from stories s using marker where s.author is null and s.status='pending'
   and s.editor is null and not exists(select from decisions d where d.story=s.id) returning s.id
 ), notes as (
   select distinct on (w.id) w.id as work,n.title,n.claims from marker cross join
   jsonb_to_recordset($1::jsonb) as n(work text,artist text,title text,claims jsonb)
   join works w on w.title=n.work and w.artist=n.artist and w.kind='Şarkı'
   order by w.id
 ), added as (
   insert into stories(work,title,status) select work,title,'pending' from notes n
   where not exists(select from stories s where s.work=n.work and s.author is null and s.title=n.title
     and s.id not in (select id from stale))
   returning id,title,work
 )
 insert into claims(story,body,source)
 select a.id,c.body,c.source from added a join notes n using(work,title)
 cross join lateral jsonb_to_recordset(n.claims) as c(body text,source text)`,
    [JSON.stringify(drafts)],
  )
}
export function results(data: any): Item[] {
  const found: Item[] = []
  for (const row of data.recordings ?? data['release-groups'] ?? []) {
    const album = !!row['primary-type']
    if (album && row['primary-type'] !== 'Album') continue
    const releases = (row.releases ?? []).filter(
      (r: any) => uuid.test(r.id) && (!r.status || r.status === 'Official'),
    )
    const r =
      releases.find(
        (r: any) =>
          r['release-group']?.['primary-type'] === 'Album' &&
          !r['release-group']['secondary-types']?.length,
      ) ?? releases[0]
    const artist = credits(row)
    if (!artist || !row.title || !uuid.test(row.id) || !r) continue
    const item = {
      artist,
      title: row.title,
      kind: album ? 'Albüm' : 'Şarkı',
      genre: 'Etiketsiz',
      album: r.title,
      year: (row['first-release-date'] || r.date || '').slice(0, 4),
      release: r.id,
      mbid: row.id,
    }
    if (!found.some((f) => identity(f) === identity(item))) found.push(item)
  }
  return found
}
export function online(app: Express, query: Query) {
  const pending = new Map<string, Promise<Buffer | null>>()
  async function thumbnail(id: string) {
    const [hit] = await query('select image from art_cache where release_id=$1 and expires>now()', [id])
    if (hit) return hit.image
    if (!(await query('select 1 from works where release_id=$1 limit 1', [id])).length) return null
    let r = await fetch('https://coverartarchive.org/release/' + id + '/front-250', {
      headers,
      signal: AbortSignal.timeout(16000),
    })
    if (r.status === 404) {
      const [group] = await query(
        "select mbid from works where release_id=$1 and kind='Albüm' and mbid is not null",
        [id],
      )
      if (group)
        r = await fetch('https://coverartarchive.org/release-group/' + group.mbid + '/front-250', {
          headers,
          signal: AbortSignal.timeout(12000),
        })
    }
    if (r.status !== 404 && (!r.ok || !r.headers.get('content-type')?.startsWith('image/jpeg')))
      throw Error('Kapak yok')
    const image = r.ok ? Buffer.from(await r.arrayBuffer()) : null
    if (image && image.length > 2_000_000) throw Error('Kapak boyutu')
    await query(
      'insert into art_cache(release_id,image) values($1,$2) on conflict(release_id) do update set image=excluded.image,expires=excluded.expires',
      [id, image],
    )
    return image
  }
  app.get('/api/cover/:id', async (req, res) => {
    const id = req.params.id
    if (!uuid.test(id)) return res.sendStatus(404)
    try {
      if (!pending.has(id))
        pending.set(
          id,
          thumbnail(id).finally(() => pending.delete(id)),
        )
      const image = await pending.get(id)
      if (!image) return res.sendStatus(404)
      res.set('Cache-Control', 'private, max-age=86400').type('image/jpeg').send(image)
    } catch {
      res.sendStatus(503)
    }
  })
  // Looked up once per song when its page opens. An empty answer is retried after 30 days.
  const stale = `(credits_checked is null or (composer is null and lyricist is null and
   credits_checked<=now()-interval '30 days'))`
  const saved = async (id: number) =>
    (await query('select composer,lyricist from works where id=$1', [id]))[0]
  app.get('/api/credits/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isSafeInteger(id)) return res.sendStatus(404)
    const [work] = await query(
      `select mbid,${stale} as stale from works where id=$1 and kind='Şarkı'`,
      [id],
    )
    if (!work) return res.status(404).json('Eser bulunamadı.')
    if (!work.stale || !work.mbid) return res.json(await saved(id))
    try {
      const found = writers(await credited(work.mbid))
      // If an editor saved the song while the request waited, keep the editor's values.
      const [row] = await query(
        `update works set composer=$2,lyricist=$3,credits_checked=now()
     where id=$1 and ${stale} returning composer,lyricist`,
        [id, found.composer, found.lyricist],
      )
      res.json(row ?? (await saved(id)))
    } catch (e) {
      console.warn('Söz ve müzik araması başarısız:', (e as Error).message)
      res.status(503).json('Söz ve müzik bilgisi şu an alınamadı.')
    }
  })
  app.post('/api/music', async (req, res) => {
    const term = String(req.body.term ?? '')
      .normalize('NFC')
      .trim()
    const album = req.body.kind === 'Albüm'
    const artist =
      !album && typeof req.body.artist === 'string' ? req.body.artist.trim().slice(0, 100) : ''
    const key = createHash('sha256')
      .update(JSON.stringify(artist ? [album, term, artist] : [album, term]))
      .digest('hex')
    if (term.length < 2 || term.length > 100 || !fold(term))
      return res.status(400).json('En az iki karakterle bir arama yapın.')
    let [entry] = await query('select items from music_cache where key=$1 and expires>now()', [key])
    if (!entry) {
      if (req.body.mbid) return res.status(409).json('Sonuç eskidi. Yeniden arayın.')
      const type = album ? 'release-group' : 'recording'
      const title = album ? 'releasegroup' : 'recording'
      const clean = term.replace(/[^\p{L}\p{N} ]/gu, ' ').trim()
      const search = artist
        ? 'recording:"' + clean + '" AND artist:"' + artist.replace(/[^\p{L}\p{N} ]/gu, ' ').trim() + '"'
        : '(' + title + ':"' + clean + '" OR artist:"' + clean + '")'
      try {
        const data = await request(
          type + '?' + new URLSearchParams({ query: search, limit: '24', fmt: 'json' }),
        )
        entry = { items: results(data) }
        await query('delete from music_cache where expires<=now()')
        await query(
          'insert into music_cache(key,items) values($1,$2) on conflict(key) do update set items=excluded.items,expires=excluded.expires',
          [key, JSON.stringify(entry.items)],
        )
      } catch {
        return res
          .status(503)
          .json('MusicBrainz şu an yanıt vermiyor. Kayıtlı eserlerde aramaya devam edebilirsin.')
      }
    }
    if (!req.body.mbid) return res.json(entry.items)
    const item = entry.items.find((x: Item) => x.mbid === req.body.mbid)
    if (!item) return res.status(404).json('Kayıt bulunamadı.')
    const [match] = await query(
      'select id from works where mbid=$1 or (title=$2 and artist=$3 and kind=$4)',
      [item.mbid, item.title, item.artist, item.kind],
    )
    if (match) return res.json(match)
    const [added] = await insert(query, [item])
    if (!added) return res.status(409).json('Katalog güncellendi. Yeniden arayın.')
    res.json(added)
  })
}
