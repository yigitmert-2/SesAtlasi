import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rate, fingerprint, queryPrint, match } from './fingerprint.ts'
import { makeQueue, writers } from './brainz.ts'
import { results } from './catalog.ts'
import { identify } from './audd.ts'
test('AudD eşleşme yok, kota ve servis hatalarını ayırt eder, tekrar denemez', async () => {
  let calls = 0
  const run = (data) =>
    identify(Buffer.alloc(96000), async () => {
      calls++
      return Response.json(data)
    })
  assert.equal(await run({ status: 'success', result: null }), null)
  await assert.rejects(run({ status: 'error', error: { error_code: 901 } }), /sınırına/)
  await assert.rejects(run({ status: 'error', error: { error_code: 900 } }), /kullanılamıyor/)
  assert.equal(calls, 3)
})
test('Kısa ses parmak izi, zaman kayması, sessiz ve katalog dışı giriş', () => {
  const signal = (k) =>
    Float32Array.from({ length: rate * 13 }, (_, n) => {
      const t = n / rate,
        j = Math.floor(t * 4)
      return [150, 360, 840, 1640].reduce(
        (v, f, i) => v + 0.14 * Math.sin(2 * Math.PI * t * (f + ((j * k * (i + 1)) % 120))),
        0,
      )
    })
  const a = signal(17)
  const library = [
    { work: 1, frames: fingerprint(a) },
    { work: 2, frames: fingerprint(signal(37)) },
  ]
  const excerpt = a.slice(24980, 24980 + rate * 6).map((v, i) => 0.5 * v + 0.01 * Math.sin(i))
  assert.equal(match(fingerprint(excerpt), library), 1)
  assert.equal(match(fingerprint(signal(61).slice(0, rate * 6)), library), null)
  assert.throws(() => match(fingerprint(new Float32Array(3 * rate)), library), /ses alınamadı/)
})
test('Tek bir sabit bas tonu ya da çok düşük düzeyde dip sesi yeterli değildir', () => {
  const bass = Array.from({ length: 147 }, () => [30, 50, 0, 0])
  const library = [{ work: 1, frames: Array.from({ length: 397 }, () => [30, 60, 100, 233]) }]
  assert.equal(match(bass, library), null)
  const quiet = Float32Array.from({ length: 6 * rate }, (_, i) => Math.sin(i) * 0.0001)
  assert.throws(() => match(queryPrint(quiet), library), /ses alınamadı/)
})
test('MusicBrainz kuyruğu tekrarları birleştirir ve saniyede bir isteği aşmaz', async () => {
  const times = []
  const request = makeQueue(async (url, options) => {
    assert.ok(url.startsWith('https://musicbrainz.org/ws/2/'))
    assert.equal(options.headers['User-Agent'], 'SesAtlasi/0.2.0')
    times.push(Date.now())
    return Response.json({})
  })
  await Promise.all([request('a'), request('a'), request('b')])
  assert.equal(times.length, 2)
  assert.ok(times[1] - times[0] >= 1000)
})
test('MusicBrainz besteci ve söz yazarı eserden okunur', () => {
  const person = (type, name) => ({ type, 'target-type': 'artist', artist: { name } })
  const recording = {
    relations: [
      person('arranger', 'Düzenleyen'),
      {
        type: 'performance',
        work: {
          relations: [
            person('composer', 'Onno Tunç'),
            person('lyricist', 'Aysel Gürel'),
            person('lyricist', 'Aysel Gürel'),
            person('writer', 'Ortak Yazar'),
            person('arranger', 'Başka Biri'),
          ],
        },
      },
    ],
  }
  assert.deepEqual(writers(recording), {
    composer: 'Onno Tunç, Ortak Yazar',
    lyricist: 'Aysel Gürel, Ortak Yazar',
  })
  assert.deepEqual(writers({}), { composer: null, lyricist: null })
})
test('MusicBrainz sanatçı ve albüm ayrımı', () => {
  const id = '12345678-1234-1234-1234-123456789abc'
  const row = {
    id,
    title: 'Deneme',
    'artist-credit': [{ name: 'Ses' }],
    releases: [{ id, title: 'Albüm' }],
  }
  assert.equal(results({ recordings: [row, row] })[0].kind, 'Şarkı')
  assert.equal(results({ 'release-groups': [{ ...row, 'primary-type': 'Album' }] })[0].kind, 'Albüm')
  assert.deepEqual(results({ recordings: [{ ...row, releases: [] }] }), [])
})

import { recordSample, captureError, monitorInput, inputLevel } from './capture.ts'
test('Sessizlik, düşük sinyal ve tam ölçekli ses farklı seviyelerde gösterilir', () => {
  assert.equal(inputLevel(new Float32Array(128)), 0)
  assert.equal(inputLevel(new Float32Array([0.1, -0.1])), 67)
  assert.equal(inputLevel(new Float32Array([1, -1])), 100)
  assert.ok(inputLevel(new Float32Array([0.002])) < 15)
})
test('Ses analiz desteği olmadan geri sayım çalışır ve kayıt sonunda sayaç durur', async () => {
  const { devices, Recorder } = fakeMic()
  const readings = []
  let stopped = false
  await recordSample(
    new AbortController().signal,
    (stream) => {
      const stop = monitorInput(stream, (m) => readings.push(m))
      return () => {
        stop()
        stopped = true
      }
    },
    devices,
    Recorder,
    5,
  )
  assert.equal(stopped, true)
  assert.deepEqual(readings, [{ seconds: 6, level: null, quiet: false }])
})
function fakeMic() {
  let stops = 0
  const stream = { getTracks: () => [{ stop: () => stops++ }] }
  const devices = { getUserMedia: async () => stream }
  class Recorder {
    state = 'inactive'
    mimeType = 'audio/webm'
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(['test']) })
        this.onstop?.()
      })
    }
  }
  return { devices, Recorder, stops: () => stops }
}
test('Mikrofon izni reddedilince kayıt başlamaz', async () => {
  let started = false
  const devices = {
    getUserMedia: async () => {
      throw new DOMException('denied', 'NotAllowedError')
    },
  }
  await assert.rejects(
    recordSample(
      new AbortController().signal,
      () => {
        started = true
      },
      devices,
      fakeMic().Recorder,
      1,
    ),
    (e) => captureError(e).includes('Mikrofon izni verilmedi'),
  )
  assert.equal(started, false)
})
test('Kayıt biterken medya akışı serbest bırakılır', async () => {
  const { devices, Recorder, stops } = fakeMic()
  const data = await recordSample(new AbortController().signal, () => {}, devices, Recorder, 3)
  assert.equal(data.type, 'audio/webm')
  assert.equal(data.size, 4)
  assert.equal(stops(), 1)
})
test('İptal hem izin beklerken hem kayıt sırasında mikrofonu kapatır', async () => {
  for (const early of [true, false]) {
    const ctrl = new AbortController()
    const { devices, Recorder, stops } = fakeMic()
    let started = false,
      cleaned = false
    const p = recordSample(
      ctrl.signal,
      () => {
        started = true
        queueMicrotask(() => ctrl.abort())
        return () => {
          cleaned = true
        }
      },
      devices,
      Recorder,
      50,
    )
    if (early) ctrl.abort()
    await assert.rejects(p, { name: 'AbortError' })
    assert.equal(started, !early)
    assert.equal(cleaned, !early)
    assert.equal(stops(), 1)
  }
})
test('Ses alınmadığında veya kaydedici başlatılamadığında mikrofon açık kalmaz', async () => {
  const { devices, Recorder, stops } = fakeMic()
  class Empty extends Recorder {
    stop() {
      queueMicrotask(() => this.onstop())
    }
  }
  class Broken extends Recorder {
    start() {
      throw Error('Hata')
    }
  }
  for (const Constructor of [Empty, Broken]) {
    await assert.rejects(recordSample(new AbortController().signal, () => {}, devices, Constructor, 1))
  }
  assert.equal(stops(), 2)
})
test('Yakın adaylar ayırt edilemezse veya sinyal yetersizse yanlış eser gösterilmez', () => {
  const frames = Array.from({ length: 160 }, (_, i) => [
    20 + (i % 11),
    43 + (i % 29),
    120 + (i % 20),
    201 + (i % 51),
  ])
  assert.equal(
    match(frames, [
      { work: 1, frames },
      { work: 2, frames },
    ]),
    null,
  )
  const before = Array.from({ length: 35 }, () => [0, 0, 0, 0])
  assert.equal(match([...before, ...frames.slice(0, 100)], [{ work: 1, frames }]), 1)
  assert.equal(match(frames, []), null)
})
