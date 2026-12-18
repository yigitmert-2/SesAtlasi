import { useEffect, useRef, useState } from 'react'
import { recordSample, captureError } from './capture'
import {
  Mic,
  Music2,
  AudioLines,
  FileAudio,
  ExternalLink,
  ArrowRight,
  Square,
  Search,
} from 'lucide-react'
import { decode } from './decode'
import { match, type Print } from './fingerprint'
import type { Work } from './main'
export function Reference({
  work,
  save,
}: {
  work: Work
  save: (action: string, id: number, value: unknown) => Promise<boolean>
}) {
  const [info, set] = useState('')
  return (
    <details>
      <summary>Tanıma kataloğu · {work.reference ? 'Eklendi' : 'Referans ekle'}</summary>
      <p>
        Yalnızca izinli bir 10–90 saniyelik örnek seç. Sunucuya sesin kendisi gönderilmez. Eşleştirme
        için ses parmak izi diğer ziyaretçilere de açılır.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const file = new FormData(e.currentTarget).get('file') as File
          try {
            if (file.size > 18000000) throw Error('Dosya boyutu 18 MB sınırını aşıyor.')
            const rows = await decode(file)
            if (
              rows.length < 246 ||
              rows.length > 2247 ||
              rows.filter((x) => x.some(Boolean)).length < 150
            )
              throw Error('10–90 saniyelik kullanılabilir bir ses seç.')
            if (await save('reference', work.id, rows)) set('Referans kaydedildi.')
          } catch (err) {
            set((err as Error).message)
          }
        }}
      >
        <input type="file" name="file" accept="audio/*" required />
        <label>
          <input required type="checkbox" /> Bu sesin kullanım hakkına sahibim.
        </label>
        <button>Parmak izi oluştur</button>
        {work.reference && (
          <button
            type="button"
            onClick={async () => {
              if (await save('reference', work.id, null)) set('Referans kaldırıldı.')
            }}
          >
            Referansı kaldır
          </button>
        )}
        <small role="status">{info}</small>
      </form>
    </details>
  )
}
export function Credit({ work }: { work: Work }) {
  return (
    <div className="credit">
      <a href={work.audio_source} target="_blank" rel="noreferrer">
        {work.title} · Kevin MacLeod (incompetech.com) <ExternalLink size={15} />
      </a>
      <small>
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>{' '}
        · İlk 16 saniyeden tek kanallı 8 kHz parmak izi üretildi.
      </small>
    </div>
  )
}

type Method = 'mic' | 'file' | 'demo'
export function Listen({ works, show }: { works: Work[]; show: (id: number) => void }) {
  const task = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<'idle' | 'permission' | 'listening' | 'matching'>('idle')
  const [message, set] = useState(''),
    [result, found] = useState<Work>()
  const [term, filter] = useState('')
  const references = works.filter((w) => w.reference)
  const busy = stage !== 'idle'
  const visible = references.filter((w) =>
    (w.artist + ' ' + w.title).toLowerCase().includes(term.trim().toLowerCase()),
  )
  useEffect(
    () => () => {
      task.current?.abort()
    },
    [],
  )
  function cancel() {
    task.current?.abort()
    setStage('idle')
    set('İşlem iptal edildi.')
  }
  async function start(method: Method, file?: File) {
    task.current?.abort()
    const ctrl = new AbortController()
    task.current = ctrl
    const { signal } = ctrl
    set('')
    found(undefined)
    try {
      let rows: number[][]
      if (method === 'demo') {
        setStage('matching')
        const data = await fetch('/recognition-demo.json', { signal })
        if (!data.ok) throw Error('Deneme örneği yüklenemedi.')
        const samples = await data.json()
        rows = samples[Math.floor(Math.random() * samples.length)]
      } else {
        if (file && file.size > 18000000) throw Error('En fazla 18 MB büyüklüğünde bir dosya seç.')
        if (method === 'mic') setStage('permission')
        const blob = file ?? (await recordSample(signal, () => setStage('listening')))
        signal.throwIfAborted()
        setStage('matching')
        rows = await decode(blob, true)
      }
      signal.throwIfAborted()
      const response = await fetch('/api/references', { signal })
      if (!response.ok) throw Error('Tanıma kataloğu açılamadı. Yeniden dene.')
      const library: Print[] = await response.json()
      signal.throwIfAborted()
      const id = match(rows, library)
      const hit = references.find((w) => w.id === id)
      found(hit)
      set(
        (method === 'demo' ? 'Hazır test örneği · ' : method === 'file' ? 'Dosya · ' : 'Mikrofon · ') +
          (hit ? 'Eşleşen eser' : 'Eser bulunamadı. Kayıtlı bölümden yeniden dene.'),
      )
    } catch (err) {
      if (!signal.aborted) set(captureError(err))
    } finally {
      if (!signal.aborted) setStage('idle')
    }
  }
  const status = {
    permission: 'Mikrofon izni bekleniyor…',
    listening: 'Dinleniyor… Müziği 6 saniye boyunca çal.',
    matching: 'Ses parmak izi karşılaştırılıyor…',
    idle: message,
  }
  return (
    <section className="recognition">
      <div className="heading">
        <h2>Şarkıyı tanı</h2>
        <small>{references.length} kayıt</small>
      </div>
      <article className="listen">
        <div className={'orb ' + stage}>
          {stage === 'listening' ? <AudioLines size={40} /> : <Mic size={38} />}
        </div>
        <h3>{stage === 'listening' ? 'Dinliyorum…' : '6 saniye dinle'}</h3>
        <p>
          Tanıma kataloğundaki bir kaydın başlangıcını çal. Sesin tarayıcıda işlenir ve sunucuya
          gönderilmez.
        </p>
        {!references.length ? (
          <p>Henüz izinli referans eklenmedi. Şimdilik metinle ara.</p>
        ) : busy ? (
          <>
            <div className="timeline">{stage === 'listening' && <div />}</div>
            <button className="pill" onClick={cancel}>
              <Square size={14} />
              İptal et
            </button>
          </>
        ) : (
          <>
            <div className="sound-actions">
              <button className="pill" onClick={() => start('mic')}>
                <Mic size={18} />
                Mikrofonla tanı
              </button>
              <button className="pill secondary" onClick={() => input.current?.click()}>
                <FileAudio size={18} />
                Dosyadan tanı
              </button>
              <input
                hidden
                type="file"
                accept="audio/*"
                aria-label="Ses dosyası seç"
                ref={input}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.currentTarget.value = ''
                  if (f) start('file', f)
                }}
              />
            </div>
            <small>Dosyanın ilk 6 saniyesi kullanılır · 3–90 sn · En fazla 18 MB</small>
            {references.some((w) => w.audio_source) && (
              <button className="demo" onClick={() => start('demo')}>
                <AudioLines size={18} />
                Hazır parmak iziyle dene
              </button>
            )}
          </>
        )}
        <div className="match-result" role="status" aria-live="polite">
          <span>{status[stage]}</span>
          {result && (
            <button onClick={() => show(result.id)}>
              <Music2 />
              <span>
                <strong>{result.title}</strong>
                <small>{result.artist}</small>
              </span>
              <ArrowRight />
            </button>
          )}
        </div>
      </article>
      {references.length > 0 && (
        <>
          <div className="heading">
            <h2>Tanıma kataloğu</h2>
          </div>
          <p>
            Kevin MacLeod kayıtlarının ilk 16 saniyesi tanınır. Hazır denemede gürültü ve yankı eklenmiş
            6 saniyelik bir kesitin parmak izi kullanılır.
          </p>
          <div className="credit">
            <a
              href="https://incompetech.com/music/royalty-free/faq.html"
              target="_blank"
              rel="noreferrer"
            >
              Kevin MacLeod · incompetech.com
            </a>{' '}
            ·{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>{' '}
            · Kısaltıldı ve mono sese dönüştürüldü.
          </div>
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Tanıma kataloğunda ara"
              value={term}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          {!visible.length && <p>Bu katalogda eşleşen eser yok.</p>}
          {visible.map((w, i) => (
            <div className="track" key={w.id}>
              <button onClick={() => show(w.id)}>
                <small>{String(i + 1).padStart(2, '0')}</small>
                <span>
                  {w.title}
                  <small>{w.artist}</small>
                </span>
              </button>
              {w.audio_source && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={w.audio_source}
                  aria-label={w.title + ' kaynak kaydı'}
                >
                  Kaynak <ExternalLink size={14} />
                </a>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  )
}
