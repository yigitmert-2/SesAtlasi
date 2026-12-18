// Small local pilot. Never write a plaintext dump or restore over an existing database.
import { spawnSync } from 'node:child_process'
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import pg from 'pg'
import assert from 'node:assert/strict'
process.loadEnvFile('.env.local')
const url = new URL(process.env.DATABASE_URL)
if (!['localhost', '127.0.0.1'].includes(url.hostname))
  throw Error('Yalnızca yerel yedekleme destekleniyor.')
const mode = process.argv[2]
const test = mode === 'test'
const password = test ? randomBytes(32).toString('hex') : process.env.ATLAS_BACKUP_KEY
if (!password || password.length < 20)
  throw Error('ATLAS_BACKUP_KEY için en az 20 karakterlik ayrı bir yedek parolası gerekli.')
const client = new pg.Client({ connectionString: url.href })
const bin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin'
const schema = test ? 'check_' + randomBytes(10).toString('hex') : 'public'
function run(exe, db, args, input) {
  const { status, stdout, stderr, error } = spawnSync(
    join(bin, exe),
    ['--no-password', '--dbname', db, ...args],
    {
      windowsHide: true,
      maxBuffer: 128 * 1024 * 1024,
      input,
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port,
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
      },
    },
  )
  if (error) throw error
  if (status) throw Error(stderr.toString())
  return stdout
}
function dump() {
  const buf = run('pg_dump', url.pathname.slice(1), [
    '--format=custom',
    '--schema=' + schema,
    ...['sessions', 'mail_tokens', 'music_cache', 'art_cache'].map(
      (t) => '--exclude-table-data=' + schema + '.' + t,
    ),
  ])
  const iv = randomBytes(12),
    salt = randomBytes(16)
  const aes = createCipheriv('aes-256-gcm', scryptSync(password, salt, 32), iv)
  const encoded = Buffer.concat([aes.update(buf), aes.final()])
  return Buffer.concat([salt, iv, aes.getAuthTag(), encoded])
}
function decrypt(buf) {
  const aes = createDecipheriv(
    'aes-256-gcm',
    scryptSync(password, buf.subarray(0, 16), 32),
    buf.subarray(16, 28),
  )
  aes.setAuthTag(buf.subarray(28, 44))
  return Buffer.concat([aes.update(buf.subarray(44)), aes.final()])
}
async function restore(data) {
  const buf = decrypt(data)
  const name = 'atlas_restore_' + randomBytes(10).toString('hex')
  await client.query('create database ' + name + ' template template0')
  try {
    run('pg_restore', name, ['--no-owner', '--no-acl', '--single-transaction'], buf)
    if (test) {
      const target = new URL(url)
      target.pathname = '/' + name
      const check = new pg.Client({ connectionString: target.href })
      await check.connect()
      try {
        assert.equal(
          (await check.query('select title from ' + schema + '.demo')).rows[0].title,
          'İçerik',
        )
      } finally {
        await check.end()
      }
    } else console.log('Yeni veritabanı', name)
  } finally {
    if (test) await client.query('drop database ' + name)
  }
}
await client.connect()
try {
  if (test) {
    await client.query('create schema ' + schema)
    try {
      await client.query(
        'create table ' +
          schema +
          '.demo(title text); insert into ' +
          schema +
          ".demo values ('İçerik')",
      )
      const data = dump()
      await restore(data)
      data[data.length - 1] ^= 1
      assert.throws(() => decrypt(data))
      console.log('Şifreli yedek, geri yükleme ve değişiklik tespiti başarılı.')
    } finally {
      await client.query('drop schema ' + schema + ' cascade')
    }
  } else if (mode === 'save') {
    await mkdir('.backups', { recursive: true })
    const path = '.backups/' + Date.now() + '.atlas'
    await writeFile(path, dump(), { flag: 'wx', mode: 0o600 })
    console.log(path)
  } else if (mode === 'restore' && process.argv[3]) await restore(await readFile(process.argv[3]))
  else throw Error('node backup.mjs save | restore <dosya> | test')
} finally {
  await client.end()
}
