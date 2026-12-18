import { readFile, writeFile } from 'node:fs/promises'
import { match } from '../fingerprint.ts'
import assert from 'node:assert/strict'
const read = async (name) => JSON.parse(await readFile('audio-lab/' + name + '.json', 'utf8'))
const library = (await read('library')).map((x, i) => ({ ...x, work: i + 1 }))
const queries = await read('queries')
const sources = await read('sources')
assert.equal(new Set(library.map((s) => s.id)).size, 60)
assert.equal(new Set(queries.map((s) => s.id)).size, 120)
assert.equal(queries.filter((q) => q.included).length, 60)
const summary = {}
const details = []
for (const test of ['clean', 'noisy', 'filtered']) {
  let correct = 0,
    wrong = 0,
    missed = 0,
    falseAccept = 0,
    unusable = 0
  const times = []
  for (const q of queries) {
    const expected = library.find((s) => s.id === q.id)?.work ?? null
    assert.equal(q.included, expected !== null)
    const start = performance.now()
    let result = null
    let silent = false
    try {
      result = match(q[test], library)
    } catch (err) {
      if (!/Kullanılabilir ses/.test(err.message)) throw err
      silent = true
      unusable++
    }
    times.push(performance.now() - start)
    if (expected) {
      if (expected === result) correct++
      else if (result === null) missed++
      else wrong++
    } else if (result !== null) falseAccept++
    const source = sources.find((s) => s.id === q.id)
    details.push({
      test,
      title: source.title,
      offsetSeconds: (test === 'filtered' ? q.alternateOffset : q.offset) / 8000,
      included: q.included,
      unusable: silent,
      match: library.find((s) => s.work === result)?.title ?? null,
    })
  }
  const p95ms = Math.round(times.sort((a, b) => a - b)[113])
  summary[test] = { correct, wrong, missed, falseAccept, unusable, p95ms }
  console.log(test, summary[test])
  if (correct < 51 || falseAccept > 3 || unusable > 0) process.exitCode = 1
}
await writeFile('audio-lab/results.json', JSON.stringify({ summary, details }, null, 2) + '\n')
