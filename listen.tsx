import { useEffect, useRef, useState } from 'react'
import { recordSample, captureError, monitorInput, type Meter } from './capture'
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
import { decode, pcm16 } from './decode'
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
type Song = Pick<Work, 'title' | 'artist' | 'album'>
const key = (v: string) =>
  v
    .toLowerCase()
    .normalize('NFD')
    .replaceAll('ı', 'i')
    .replace(/[^\p{L}\p{N}]/gu, '')
export function Listen({
  works,
  show,
  lookup,
  cover,
}: {
  works: Work[]
  show: (id: number) => void
  lookup: (song: Song) => React.ReactNode
  cover: (w: Work) => React.ReactNode
}) {
  const [pending, offer] = useState<Float32Array>()
  const [remote, identified] = useState<Song>()
  const [remaining, quota] = useState<number>()
  const [available, nextSlot] = useState<string>()
  useEffect(() => {
    if (!pending) return
    const timeout = setTimeout(() => {
      offer(undefined)
      set('Ses kesiti silindi. Tekrar deneyebilirsin.')
    }, 60000)
    return () => clearTimeout(timeout)
  }, [pending])
  const task = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<'idle' | 'permission' | 'listening' | 'matching' | 'sending'>(
    'idle',
  )
  useEffect(() => {
    if (stage !== 'idle') return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      try {
        const r = await fetch('/api/audd', { signal: controller.signal })
        if (!r.ok) throw Error()
        const data = await r.json()
        if (controller.signal.aborted) return
        quota(data.remaining)
        if (data.remaining === 0 && data.available) {
          const date = new Date(data.available)
          nextSlot(
            date.toLocaleString('tr-TR', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          )
          timer = setTimeout(refresh, Math.max(30000, date.getTime() - Date.now() + 1000))
          offer(undefined)
        }
      } catch {
        if (!controller.signal.aborted) quota(undefined)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [stage])
  const [message, set] = useState(''),
    [result, found] = useState<Work>()
  const [term, filter] = useState('')
  const [meter, setMeter] = useState<Meter>()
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
  async function sendOnce() {
    if (!pending || !remaining || busy) return
    const ctrl = new AbortController()
    task.current = ctrl
    setStage('sending')
    offer(undefined)
    try {
      const response = await fetch('/api/audd', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/octet-stream', 'X-AudD-Consent': 'send-once' },
        body: pcm16(pending),
      })
      const data = await response.json()
      ctrl.signal.throwIfAborted()
      if (!response.ok) throw Error(typeof data === 'string' ? data : 'AudD yanıt vermedi.')
      const song: Song | null = data.result
      if (!song) {
        set('AudD eşleşme bulamadı. Farklı bir bölüm dene.')
        return
      }
      const hit = works.find(
        (w) =>
          w.kind === 'Şarkı' && key(w.artist) === key(song.artist) && key(w.title) === key(song.title),
      )
      if (hit) found(hit)
      else identified(song)
      set('AudD ile bulundu')
    } catch (err) {
      if (!ctrl.signal.aborted)
        set(
          err instanceof TypeError ? 'Bağlantı kurulamadı. Yerel tanıma açık.' : (err as Error).message,
        )
    } finally {
      if (!ctrl.signal.aborted) setStage('idle')
    }
  }
  function cancel() {
    offer(undefined)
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
    identified(undefined)
    offer(undefined)
    let sample: Float32Array | undefined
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
        const blob =
          file ??
          (await recordSample(signal, (stream) => {
            setStage('listening')
            return monitorInput(stream, setMeter)
          }))
        signal.throwIfAborted()
        setStage('matching')
        rows = await decode(blob, true, (x) => {
          sample = x
        })
      }
      signal.throwIfAborted()
      const response = await fetch('/api/references', { signal })
      if (!response.ok) throw Error('Tanıma kataloğu açılamadı. Yeniden dene.')
      const library: Print[] = await response.json()
      signal.throwIfAborted()
      const id = match(rows, library)
      const hit = references.find((w) => w.id === id)
      found(hit)
      if (!hit && sample && remaining !== 0) offer(sample)
      set(
        (method === 'demo' ? 'Hazır test örneği · ' : method === 'file' ? 'Dosya · ' : 'Mikrofon · ') +
          (hit ? 'Eşleşen eser' : 'Yerel katalogda eşleşme yok.'),
      )
    } catch (err) {
      if (!signal.aborted) set(captureError(err))
    } finally {
      if (!signal.aborted) setStage('idle')
    }
  }
  const status = {
    permission: 'Mikrofon izni bekleniyor…',
    listening: meter?.quiet ? 'Ses çok düşük. Mikrofonu müziğe yaklaştır.' : 'Müziği çalmaya devam et.',
    sending: 'AudD’de aranıyor…',
    matching: 'Ses parmak izi karşılaştırılıyor…',
    idle: message,
  }
  return (
    <section className="recognition">
      <div className="heading">
        <h2>Şarkıyı tanı</h2>
      </div>
      <article className="listen">
        <button
          type="button"
          className={'orb ' + stage}
          aria-label="Mikrofonla tanı"
          disabled={busy || !!pending}
          onClick={() => start('mic')}
        >
          {stage === 'listening' ? <AudioLines size={48} /> : <Mic size={48} />}
        </button>
        <h3>
          {stage === 'listening'
            ? meter?.seconds
              ? meter.seconds + ' saniye kaldı'
              : 'Kayıt tamamlanıyor…'
            : pending
              ? 'AudD ile aransın mı?'
              : busy
                ? 'Şarkıyı tanı'
                : 'Tanımak için dokun'}
        </h3>
        {!busy && !pending && <p>6 saniye dinler. Sesin, sen onaylamadıkça cihazında kalır.</p>}
        {busy ? (
          <>
            {stage === 'listening' && meter && meter.level !== null && (
              <div className="mic-level">
                <small>Mikrofon seviyesi</small>
                <div
                  role="meter"
                  aria-label="Mikrofon seviyesi"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={meter.level}
                >
                  <div style={{ width: meter.level + '%' }} />
                </div>
              </div>
            )}
            <div className="timeline">{stage === 'listening' && <div />}</div>
            {stage !== 'sending' && (
              <button className="pill" onClick={cancel}>
                <Square size={14} />
                İptal et
              </button>
            )}
          </>
        ) : pending ? (
          <div className="confirm-audio">
            {remaining ? (
              <>
                <p>
                  Yalnızca bu arama için {Math.ceil(pending.length / 8000)} saniyelik ses, yerel sunucu
                  üzerinden AudD’ye gönderilir. Ortamdaki konuşmalar da duyulabilir.
                </p>
                <small>Ücretsiz deneme · Bu kurulumda {remaining}/10 hak kaldı</small>
                <div className="sound-actions">
                  <button className="pill" onClick={sendOnce}>
                    Bir kez gönder
                  </button>
                  <button
                    className="pill secondary"
                    onClick={() => {
                      offer(undefined)
                      set('Ses gönderilmedi.')
                    }}
                  >
                    Gönderme
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>AudD deneme hakkı doğrulanamadı. Ses gönderilmedi.</p>
                <button className="pill secondary" onClick={cancel}>
                  Geri dön
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="sound-actions">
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
            <small>3–90 sn · En fazla 18 MB · İlk 6 saniye kullanılır</small>
          </>
        )}
        <div className="match-result" role="status" aria-live="polite">
          <span>{status[stage]}</span>
          {result && (
            <button onClick={() => show(result.id)}>
              <div className="mini">{cover(result)}</div>
              <span>
                <strong>{result.title}</strong>
                <small>{result.artist}</small>
              </span>
              <ArrowRight />
            </button>
          )}
          {remote && (
            <div className="song-answer">
              <Music2 />
              <div>
                <strong>{remote.title}</strong>
                <small>
                  {remote.artist}
                  {remote.album ? ' · ' + remote.album : ''}
                </small>
              </div>
            </div>
          )}
        </div>
      </article>
      {remote && lookup(remote)}
      <div className="quota-note">
        {remaining === 0
          ? 'AudD deneme hakkı doldu · Yerel tanıma açık' +
            (available ? ' · Sonraki hak ' + available : '')
          : remaining
            ? 'AudD · ' + remaining + '/10 ücretsiz deneme kaldı'
            : 'Yerel tanıma açık'}
      </div>
      {references.length > 0 && (
        <details className="test-catalog">
          <summary>
            Test kataloğu <span>{references.length} kayıt</span>
          </summary>
          {references.some((w) => w.audio_source) && (
            <button className="demo" disabled={busy || !!pending} onClick={() => start('demo')}>
              <AudioLines size={18} />
              Hazır parmak iziyle dene
            </button>
          )}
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
        </details>
      )}
    </section>
  )
}
