import { seedRecognition } from './audio-seed.ts'
import { registerAudD } from './audd.ts'
import { change, extra } from './community.ts'
import { mkdir, writeFile, readdir, unlink, stat } from 'node:fs/promises'
import { online, pilot } from './catalog.ts'
import express from 'express'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const secret = () => randomBytes(32).toString('hex')
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const derive = promisify(scrypt)
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL gerekli')
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const query = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows
await query('begin;' + readFileSync('schema.sql', 'utf8') + 'commit;')
async function issue(id: number, email: string, purpose: 'verify' | 'recover') {
  const code = secret()
  await query(
    `insert into mail_tokens(member,purpose,token) values($1,$2,$3)
 on conflict(member,purpose) do update set token=excluded.token,expires=excluded.expires`,
    [id, purpose, digest(code)],
  )
  if (process.env.TEST_MAIL === 'off') return
  await mkdir('.mail', { recursive: true, mode: 0o700 })
  const subject = purpose === 'verify' ? 'Hesap doğrulama' : 'Parola yenileme'
  await writeFile(
    '.mail/' + digest(code) + '.eml',
    'To: ' +
      email +
      '\r\nSubject: SesAtlası ' +
      subject +
      '\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n30 dakika geçerli tek kullanımlık kodunuz\r\n' +
      code,
    { mode: 0o600 },
  )
}
async function clean() {
  await query('delete from mail_tokens where expires<=now()')
  await query('delete from sessions where expires<=now()')
  await query('delete from music_cache where expires<=now()')
  await query('delete from art_cache where expires<=now()')
  if (process.env.TEST_MAIL === 'off') return
  for (const file of await readdir('.mail').catch(() => [])) {
    if (!/^[0-9a-f]{64}\.eml$/.test(file)) continue
    const path = '.mail/' + file
    if (Date.now() - (await stat(path)).mtimeMs >= 1800000) await unlink(path)
  }
}
const tidy = () => clean().catch(() => console.warn('Geçici kayıtlar temizlenemedi.'))
tidy()
setInterval(tidy, 600000).unref()
async function matches(password: string, encoded?: string) {
  const [salt, hash] = encoded?.split(':') ?? [secret(), '']
  const key = (await derive(password, salt, 64)) as Buffer
  return !!hash && timingSafeEqual(key, Buffer.from(hash, 'hex'))
}
async function protect(password: string) {
  const salt = secret()
  return salt + ':' + ((await derive(password, salt, 64)) as Buffer).toString('hex')
}
await pilot(query)
await seedRecognition(query)
const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? '')) return res.sendStatus(403)
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
  })
  next()
})
app.use(express.json({ limit: '80kb' }))
app.use('/api', async (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (
    req.method !== 'GET' &&
    ((req.path === '/audd' ? !req.is('application/octet-stream') : !req.is('json')) ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host))
  )
    return res.sendStatus(403)
  const token = digest(req.headers.cookie?.match(/(?:^|; )atlas=([a-f0-9]{64})/)?.[1] ?? '')
  res.locals.token = token
  res.locals.user =
    (
      await query(
        'select id,name,role,bio,verified from members join sessions on member=id where token=$1 and expires>now() and not suspended',
        [token],
      )
    )[0] ?? null
  next()
})
online(app, query)
registerAudD(app, query)
const attempts = new Map<string, number[]>()
app.post('/api/auth', async (req, res) => {
  const { action, password, name } = req.body
  const email = String(req.body.email ?? '')
    .trim()
    .toLowerCase()
  if (action === 'logout') {
    await query('delete from sessions where token=$1', [res.locals.token])
    return res.clearCookie('atlas').json({})
  }
  if (['login', 'recover', 'register', 'resend', 'reset'].includes(action)) {
    const now = Date.now()
    for (const [key, list] of attempts) if (list.at(-1)! < now - 60000) attempts.delete(key)
    const key = action + ':' + digest(email || res.locals.token)
    const list = (attempts.get(key) || []).filter((t) => t > now - 60000)
    if (list.length >= 8) return res.status(429).json('Bir dakika sonra tekrar dene.')
    attempts.set(key, [...list, now])
  }
  const me = res.locals.user
  if (action === 'delete') {
    if (
      !me ||
      req.body.confirm !== me.name ||
      typeof password !== 'string' ||
      !(await matches(password, (await query('select hash from members where id=$1', [me.id]))[0]?.hash))
    )
      return res.status(400).json('Parola veya hesap adı hatalı.')
    await query('delete from members where id=$1', [me.id])
    return res.clearCookie('atlas').json({})
  }
  const code = digest(String(req.body.code ?? '').trim())
  if (action === 'verify' && me) {
    const rows = await query(
      `with used as (delete from mail_tokens where token=$1 and purpose='verify' and member=$2 and expires>now() returning member)
  update members set verified=true from used where id=member returning id`,
      [code, me.id],
    )
    if (!rows.length) return res.status(400).json('Kod geçersiz veya süresi doldu.')
    return res.json({})
  }
  if (action === 'resend' && me) {
    await issue(
      me.id,
      (await query('select email from members where id=$1', [me.id]))[0].email,
      'verify',
    )
    return res.json({})
  }
  if (action === 'recover') {
    const [who] = await query('select id from members where email=$1 and not suspended', [email])
    if (who) await issue(who.id, email, 'recover')
    return res.json({})
  }
  if (
    action === 'reset' &&
    typeof password === 'string' &&
    password.length >= 8 &&
    password.length <= 128
  ) {
    const rows = await query(
      `with used as (delete from mail_tokens where token=$1 and purpose='recover' and expires>now() returning member),
   revoked as (delete from sessions where member in (select member from used))
   update members set hash=$2 from used where id=member returning id`,
      [code, await protect(password)],
    )
    if (!rows.length) return res.status(400).json('Kod geçersiz veya süresi doldu.')
    return res.clearCookie('atlas').json({})
  }
  if (
    !['login', 'register'].includes(action) ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    email.length > 254 ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  )
    return res.status(400).json('E-posta veya parola geçersiz. En az 8 karakter kullanın.')
  let user
  if (action === 'register') {
    if (typeof name !== 'string' || !/^[-\p{L}\d_]{3,25}$/u.test(name))
      return res.status(400).json('Kullanıcı adı 3–25 karakter olmalı ve boşluk içermemeli.')
    const hash = await protect(password)
    user = (
      await query(
        'insert into members(name,email,hash) values($1,$2,$3) on conflict do nothing returning id',
        [name, email, hash],
      )
    )[0]
    if (!user) return res.status(409).json('Kullanıcı adı veya e-posta kullanımda.')
    await issue(user.id, email, 'verify')
  } else {
    user = (await query('select id,hash from members where email=$1 and not suspended', [email]))[0]
    if (!(await matches(password, user?.hash)))
      return res.status(401).json('E-posta veya parola hatalı.')
  }
  const token = secret()
  await query('insert into sessions(token,member) values($1,$2)', [digest(token), user.id])
  res.cookie('atlas', token, { httpOnly: true, sameSite: 'strict', maxAge: 604800000 }).json({})
})
app.get('/api/references', async (_, res) => {
  res.json(await query('select work,frames from fingerprints'))
})
app.get('/api/catalog', async (_, res) => {
  const user = res.locals.user
  const works = await query(
    `select w.*,exists(select from fingerprints where work=w.id) as reference,f.hidden,f.rating,f.review,f.saved,f.changed,
 (select round(avg(rating),1) from feedback where work=w.id) as average,
 (select json_agg(json_build_object('member',m.id,'name',m.name,'body',r.review,'rating',r.rating) order by r.changed desc)
 from feedback r join members m on m.id=r.member where work=w.id and r.review is not null and not r.hidden) as reviews
 from works w left join feedback f on f.work=w.id and f.member=$1 order by w.id`,
    [user?.id],
  )
  const stories = await query(
    `select s.*,(select json_agg(c order by c.id) from claims c where story=s.id) as claims
 from stories s where status='published' or author=$1 or ($2='editor' and status='pending') order by id`,
    [user?.id, user?.role],
  )
  res.json({ user, works, stories, ...(await extra(query, user)) })
})
app.post('/api/update', async (req, res) => {
  const u = res.locals.user
  if (!u) return res.status(401).json('Önce giriş yapın.')
  const { action, id, value } = req.body
  const fail = () => res.status(400).json('Bilgileri kontrol edin.')
  if (!Number.isSafeInteger(id)) return fail()
  const valid = (s: unknown, max: number) => typeof s === 'string' && s.trim() && s.length <= max
  if (!['rating', 'review', 'saved'].includes(action)) {
    if (
      (['publish', 'hide', 'reject', 'draft', 'reference', 'credits'].includes(action) && u.role !== 'editor') ||
      (['resolve', 'suspend', 'removeMember'].includes(action) && u.role !== 'admin')
    )
      return res.status(403).json('Yetkiniz yok.')
    const client = await db.connect()
    try {
      await client.query('begin')
      const ok = await change(async (sql, args) => (await client.query(sql, args)).rows, u, req.body)
      if (!ok) {
        await client.query('rollback')
        return fail()
      }
      await client.query('commit')
    } catch (e) {
      await client.query('rollback')
      throw e
    } finally {
      client.release()
    }
  } else {
    const field =
      action === 'rating'
        ? 'rating'
        : action === 'review'
          ? 'review'
          : action === 'saved'
            ? 'saved'
            : null
    if (
      !field ||
      (field === 'rating' && (!Number.isInteger(value) || value < 1 || value > 5)) ||
      (field === 'review' && value !== null && !valid(value, 2000)) ||
      (field === 'saved' && typeof value !== 'boolean')
    )
      return fail()
    await query(
      `insert into feedback(member,work,${field}) values($1,$2,$3)
   on conflict(member,work) do update set ${field}=excluded.${field},changed=case when $4='saved' then feedback.changed else now() end`,
      [u.id, id, value, field],
    )
  }
  res.json({})
})
app.use(express.static('dist'))
app.use((err: any, _: express.Request, res: express.Response, __: express.NextFunction) => {
  console.error(err.code ?? err.name)
  res.status(400).json('İşlem tamamlanamadı.')
})
app.listen(Number(process.env.PORT ?? 5173), '127.0.0.1', () => console.log('SesAtlası hazır'))
