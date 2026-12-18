// One local, isolated schema. 20 simultaneous reads per round, no external requests.
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
process.loadEnvFile('.env.local')
const url = new URL(process.env.DATABASE_URL)
if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw Error('Yalnızca yerel test')
const id = 'load_' + randomUUID().replaceAll('-', '')
const db = new pg.Client({ connectionString: url.href })
await db.connect()
await db.query('create schema ' + id)
url.searchParams.set('options', '-c search_path=' + id)
const app = spawn(process.execPath, ['server.ts'], {
  env: { ...process.env, DATABASE_URL: url.href, PORT: '53199', TEST_MAIL: 'off' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const attempt = async () => {
  const start = performance.now()
  const r = await fetch('http://127.0.0.1:53199/api/catalog', { signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw Error('HTTP ' + r.status)
  await r.arrayBuffer()
  return performance.now() - start
}
try {
  await Promise.race([
    once(app.stdout, 'data'),
    once(app, 'exit').then(() => {
      throw Error('Sunucu başlatılamadı')
    }),
  ])
  await db.query('set search_path to ' + id)
  await db.query(`insert into members(name,email,hash) select 'test'||i,'test'||i||'@example.org','x' from generate_series(1,100) i;
 insert into feedback(member,work,rating,review) select m.id,w.id,1+((m.id+w.id)%5),'Örnek inceleme '||m.id||'-'||w.id from members m cross join (select id from works order by id limit 100) w;
 analyze feedback`)
  console.log(
    'Sentetik inceleme sayısı',
    (await db.query('select count(*) from feedback')).rows[0].count,
  )
  await attempt()
  const times = []
  let failed = 0
  const start = performance.now()
  while (performance.now() - start < 300000) {
    const round = performance.now()
    const batch = await Promise.allSettled(Array.from({ length: 20 }, attempt))
    for (const result of batch)
      if (result.status === 'fulfilled') times.push(result.value)
      else failed++
    await sleep(Math.max(0, 3000 - (performance.now() - round)))
  }
  times.sort((a, b) => a - b)
  const p95 = times[Math.ceil(times.length * 0.95) - 1]
  console.log({ seconds: (performance.now() - start) / 1000, success: times.length, failed, p95ms: p95 })
  if (!p95 || p95 >= 2000 || failed) process.exitCode = 1
} finally {
  app.kill()
  await db.query('drop schema ' + id + ' cascade')
  await db.end()
}
