import { spawn } from 'node:child_process'
import { once } from 'node:events'
process.loadEnvFile('.env.local')
const port = '53198'
const child = spawn(process.execPath, ['server.ts'], {
  env: { ...process.env, PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Başlatılamadı')
    }),
  ])
  const get = (path, body) =>
    fetch(
      'http://127.0.0.1:' + port + '/api/' + path,
      body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {},
    )
  const { works } = await (await get('catalog')).json()
  console.log('Eserler', works.length, 'MBID', works.filter((w) => w.mbid).length)
  const covers = new Map(works.filter((w) => w.release_id).map((w) => [w.release_id, w.album]))
  for (const [id, name] of covers) {
    const r = await get('cover/' + id)
    console.log(name, r.status, (await r.arrayBuffer()).byteLength)
  }
  for (const kind of ['Şarkı', 'Albüm']) {
    const result = await get('music', { kind, term: 'Sezen Aksu' })
    const data = await result.json()
    console.log(kind, result.status, data.length, data[0])
  }
} finally {
  child.kill()
}
