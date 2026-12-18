import type { Query } from './catalog.ts'
import { readFileSync } from 'node:fs'
import type { Print } from './fingerprint.ts'
type Track = Pick<Print, 'frames'> & { title: string; artist: string; url: string; id: string }
export async function seedRecognition(query: Query) {
  const key = 'cc-by-pilot-v1'
  if ((await query('select 1 from app_seeds where name=$1', [key])).length) return
  const tracks: Track[] = JSON.parse(readFileSync('audio-lab/library.json', 'utf8'))
  if (
    tracks.length !== 60 ||
    new Set(tracks.map((x) => x.id)).size !== 60 ||
    tracks.some(
      (t) =>
        t.artist !== 'Kevin MacLeod' ||
        !t.url.startsWith('https://archive.org/download/KevinMacLeod_2019-04_Discography/') ||
        t.frames.length < 246 ||
        t.frames.length > 2247,
    )
  )
    throw Error('Tanıma katalog dosyasını kontrol edin.')
  // One atomic seed. Never relink an unrelated recording or recreate a deleted fingerprint.
  await query(
    `with once as (
 insert into app_seeds(name) values($1) on conflict do nothing returning name
 ), library as (
 select t.* from once cross join jsonb_to_recordset($2::jsonb) as t(title text, artist text,url text,frames jsonb)
 ), added as (
 insert into works(title,artist,kind,genre,audio_source)
 select title,artist,'Şarkı','Enstrümantal',url from library
 on conflict do nothing returning id,audio_source
 )
 insert into fingerprints(work,frames) select id,frames from added join library on audio_source=url`,
    [key, JSON.stringify(tracks)],
  )
}
