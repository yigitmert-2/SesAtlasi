import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { match } from './fingerprint.ts'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import pg from 'pg'
import express from 'express'
import { registerAudD } from './audd.ts'
import { randomUUID } from 'node:crypto'
process.loadEnvFile('.env.local')
test('SesAtlası API ve yetki kontrolü', { timeout: 20000 }, async (t) => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  await client.query('create schema ' + schema)
  const url = new URL(process.env.DATABASE_URL)
  url.searchParams.set('options', '-c search_path=' + schema)
  const child = spawn(process.execPath, ['server.ts'], {
    env: { ...process.env, TEST_MAIL: 'off', PORT: '53197', DATABASE_URL: url.href },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    child.kill()
    await client.query('drop schema ' + schema + ' cascade')
    await client.end()
  })
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Başlatılamadı')
    }),
  ])
  let cookie = ''
  async function request(path, body, status = 200) {
    const r = await fetch(
      'http://127.0.0.1:53197/api/' + path,
      body
        ? {
            method: 'POST',
            headers: { cookie, 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
        : { headers: { cookie } },
    )
    assert.equal(r.status, status)
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  const catalog = () => request('catalog')
  await t.test('AudD izin, 6 saniye sınırı, kota ve eş zamanlı gönderimler', async () => {
    const endpoint = 'http://127.0.0.1:53197/api/audd'
    const headers = { 'content-type': 'application/octet-stream' }
    const body = Buffer.alloc(96000, 1)
    assert.equal((await fetch(endpoint, { method: 'POST', headers, body })).status, 403)
    headers['X-AudD-Consent'] = 'send-once'
    assert.equal(
      (
        await fetch(endpoint, {
          method: 'POST',
          headers: { ...headers, origin: 'https://example.org' },
          body,
        })
      ).status,
      403,
    )
    const long = await fetch(endpoint, { method: 'POST', headers, body: Buffer.alloc(96002) })
    assert.equal(long.status, 400)
    assert.equal(await long.json(), '3–6 saniyelik ses gerekli.')
    assert.equal(
      (await fetch(endpoint, { method: 'POST', headers, body: Buffer.alloc(47998) })).status,
      400,
    )
    assert.equal((await request('audd')).remaining, 10)
    const mock = express()
    const pool = new pg.Pool({ connectionString: url.href })
    let calls = 0
    registerAudD(
      mock,
      async (sql, args) => (await pool.query(sql, args)).rows,
      async (u, options) => {
        calls++
        assert.equal(u, 'https://api.audd.io/')
        assert.equal(options.redirect, 'error')
        assert.equal(options.body.get('api_token'), 'test')
        const file = options.body.get('file')
        const wav = Buffer.from(await file.arrayBuffer())
        assert.equal(wav.length, 96044)
        assert.equal(wav.readUInt32LE(24), 8000)
        assert.deepEqual(wav.subarray(44), body)
        return Response.json({
          status: 'success',
          result: { title: 'Gülpembe', artist: 'Barış Manço', album: 'Test' },
        })
      },
    )
    const server = mock.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const answers = await Promise.all(
        Array.from({ length: 12 }, () =>
          fetch('http://127.0.0.1:' + server.address().port + '/api/audd', {
            method: 'POST',
            headers,
            body,
          }),
        ),
      )
      assert.equal(answers.filter((x) => x.status === 429).length, 2)
      assert.equal(answers.filter((x) => x.ok).length, 10)
      assert.equal(calls, 10)
      const status = await request('audd')
      assert.equal(status.remaining, 0)
      assert.ok(Date.parse(status.available) > Date.now())
      await pool.query("update audd_slots set used_at=now()-interval '25 hours' where slot=1")
      assert.equal((await request('audd')).remaining, 1)
    } finally {
      server.close()
      await pool.end()
    }
  })
  const update = (action, value, status = 200, id = 1) =>
    request('update', { action, id, value, version: 1 }, status)
  assert.equal((await catalog()).stories[0].claims.length, 4)
  const prints = await request('references')
  const tracks = (await catalog()).works.filter((w) => w.reference && w.audio_source)
  const fixtures = JSON.parse(await readFile('audio-lab/library.json', 'utf8'))
  assert.equal(prints.length, 60)
  for (const fixture of fixtures) {
    const record = tracks.find((w) => w.audio_source === fixture.url)
    assert.equal(record.title, fixture.title)
    assert.deepEqual(prints.find((p) => p.work === record.id).frames, fixture.frames)
  }
  const examples = JSON.parse(await readFile('public/recognition-demo.json', 'utf8'))
  assert.equal(examples.length, 4)
  for (const [index, sample] of examples.entries()) {
    const id = match(sample, prints)
    assert.equal(tracks.find((w) => w.id === id)?.audio_source, fixtures[index].url)
  }
  await update('rating', 5, 401)
  for (const action of [
    'suggest',
    'profile',
    'list',
    'follow',
    'review',
    'report',
    'reference',
    'resolve',
    'publish',
    'suspend',
    'removeMember',
    'saved',
  ])
    await update(action, 'x', 401)
  const term = 'Test album'
  const item = {
    title: 'Bağımsız',
    artist: 'Örnek',
    kind: 'Albüm',
    genre: 'Etiketsiz',
    release: randomUUID(),
    mbid: randomUUID(),
    year: '2026',
    album: 'Bağımsız',
  }
  const { createHash } = await import('node:crypto')
  await client.query('insert into ' + schema + '.music_cache(key,items) values($1,$2)', [
    createHash('sha256')
      .update(JSON.stringify([true, term]))
      .digest('hex'),
    JSON.stringify([item]),
  ])
  const search = { term, kind: 'Albüm' }
  assert.equal((await request('music', search))[0].mbid, item.mbid)
  await request('music', { ...search, mbid: randomUUID() }, 404)
  const imported = await request('music', { ...search, mbid: item.mbid })
  assert.equal((await request('music', { ...search, mbid: item.mbid })).id, imported.id)
  assert.equal((await catalog()).works.find((w) => w.id === imported.id).release_id, item.release)
  const fields = { action: 'register', email: 'user@example.org', name: 'user', password: randomUUID() }
  await request('auth', fields)
  for (const action of [
    'publish',
    'reject',
    'hide',
    'reference',
    'draft',
    'resolve',
    'suspend',
    'removeMember',
  ])
    await update(action, null, 403)
  await request('update', { action: 'profile', id: 2, title: 'Bad', value: 'data' }, 400)
  await request('update', { action: 'report', type: 'story', id: 1, value: '   ' }, 400)
  await request(
    'update',
    { action: 'suggest', id: 1, title: 'X', source: 'javascript:bad', value: 'X' },
    400,
  )
  await update('list', 'Yaz')
  await request('update', { action: 'entry', id: 1, work: 1, value: true })
  assert.deepEqual((await catalog()).lists[0].works, [1])
  await update('follow', true, 400)
  await update('suspend', true, 403)
  await update('rating', 6, 400)
  await update('rating', 3)
  await update('rating', 5)
  await update('saved', true)
  await update('review', 'Deneme')
  const w = (await catalog()).works[0]
  assert.equal(w.average, '5.0')
  assert.equal(w.review, 'Deneme')
  assert.equal(w.saved, true)
  await update('review', null)
  assert.equal((await catalog()).works[0].review, null)
  await request('update', {
    action: 'suggest',
    id: 1,
    title: 'Test',
    value: 'İddia',
    source: 'https://example.org',
  })
  const suggestion = (await catalog()).stories.find((s) => s.title === 'Test').id
  await update('publish', 'Onay', 403, suggestion)
  await request('update', { action: 'credits', id: 1, composer: 'Üye', lyricist: '' }, 403)
  await request('auth', { action: 'logout' })
  assert.equal((await catalog()).stories.length, 1)
  await request('auth', { ...fields, name: 'editor', email: 'editor@example.org' })
  await client.query('update ' + schema + ".members set role='editor' where name='editor'")
  await request('update', { action: 'credits', id: 1, composer: ' Barış Manço ', lyricist: '' })
  const song = (await catalog()).works.find((w) => w.id === 1)
  assert.equal(song.composer, 'Barış Manço')
  assert.equal(song.lyricist, null)
  // A saved value is served from the database without asking MusicBrainz.
  assert.deepEqual(await request('credits/1'), { composer: 'Barış Manço', lyricist: null })
  const album = (await catalog()).works.find((w) => w.kind === 'Albüm').id
  await request('update', { action: 'credits', id: album, composer: 'A', lyricist: 'B' }, 400)
  await request('update', { action: 'credits', id: 1, composer: 'x'.repeat(201), lyricist: '' }, 400)
  await request('update', { action: 'credits', id: 1, composer: 5, lyricist: '' }, 400)
  await request('credits/' + album, undefined, 404)
  await update('rename', 'Benim', 400)
  await update('dropList', null, 400)
  await request('update', { action: 'entry', id: 1, work: 1, value: false }, 400)
  await update('withdraw', null, 400, suggestion)
  await update('follow', true)
  await update(
    'reference',
    Array.from({ length: 250 }, () => [25, 55, 100, 200]),
  )
  assert.equal((await request('references')).length, 61)
  await update('reference', null)
  assert.equal((await request('references')).length, 60)
  assert.equal((await catalog()).works.filter((w) => w.reference && w.audio_source).length, 60)
  assert.ok((await catalog()).people[0].following)
  assert.equal((await catalog()).stories.length, 13)
  await update('publish', 'Onay', 200, suggestion)
  await request('update', {
    action: 'editStory',
    id: suggestion,
    title: 'Kaynak kaldırıldı',
    version: 2,
    claims: [{ body: 'İddia', source: '' }],
  })
  assert.equal((await catalog()).stories.find((s) => s.id === suggestion).claims[0].source, null)
  await request('auth', { action: 'logout' })
  assert.equal((await catalog()).stories.length, 2)
  await request('auth', { ...fields, action: 'login' })
  assert.equal((await catalog()).works[0].rating, 5)
  await request('update', { action: 'report', type: 'story', id: suggestion, value: 'Kaynak hatası' })
  await request('auth', { ...fields, email: 'admin@example.org', name: 'admin' })
  await client.query('update ' + schema + ".members set role='admin' where name='admin'")
  assert.equal((await catalog()).reports.length, 1)
  await request('update', { action: 'resolve', id: 1, value: 'Kaldırıldı', hide: true })
  assert.equal((await catalog()).stories.length, 1)
  await update('suspend', true)
  await request('auth', { ...fields, action: 'login' }, 401)
  await update('suspend', false)
  await request('auth', { ...fields, action: 'login' })
  await request('auth', { action: 'recover', email: fields.email })
  const code = randomUUID()
  await client.query(
    'update ' + schema + ".mail_tokens set token=$1 where member=1 and purpose='recover'",
    [createHash('sha256').update(code).digest('hex')],
  )
  fields.password = randomUUID()
  await request('auth', { action: 'reset', password: fields.password, code })
  await request('auth', { action: 'reset', password: fields.password, code }, 400)
  await request('auth', { ...fields, action: 'login' })
  await request('auth', { action: 'delete', password: fields.password, confirm: 'user' })
  assert.equal((await catalog()).user, null)
  await request('auth', { ...fields, action: 'login' }, 401)
})
