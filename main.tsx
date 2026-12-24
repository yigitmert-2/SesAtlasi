import { Listen, Reference, Credit } from './listen'
import { Admin, Lists, Profile, Report, WriteStory, type Extras } from './panels'
import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Mic,
  Users,
  AudioLines,
  House,
  Compass,
  BookOpen,
  Library,
  Star,
  Search,
  X,
  ArrowRight,
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Music2,
  LogOut,
  Check,
  PenLine,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import { Art } from './art'
import './style.css'
export type Work = {
  reference: boolean
  audio_source?: string
  hidden: boolean
  release_id?: string
  album?: string
  year?: string
  mbid?: string
  id: number
  title: string
  artist: string
  composer?: string | null
  lyricist?: string | null
  credits_checked?: string | null
  kind: string
  genre: string
  rating: number
  average: string
  review: string
  saved: boolean
  changed: string
  reviews: { member: number; name: string; body: string; rating: number }[]
}
export type Story = {
  version: number
  id: number
  title: string
  work: number
  status: string
  author: number
  reason: string
  claims: { id: number; body: string; source: string }[]
}
export type Catalog = Extras & {
  user: { verified: boolean; bio: string; id: number; name: string; role: string } | null
  works: Work[]
  stories: Story[]
}
const nav = [
  ['Ana sayfa', House],
  ['Keşfet', Compass],
  ['Hikâyeler', BookOpen],
  ['Kitaplığım', Library],
  ['Günlüğüm', Star],
  ['Editör', PenLine],
] as const
const normalize = (v: string) =>
  v.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').trim()
async function api(path: string, body?: object) {
  const response = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(data)
  return data
}
function Cover({ work }: { work: Work }) {
  const [failed, fail] = useState(false)
  if (work.audio_source)
    return (
      <div
        className="record-art"
        style={{ '--tint': ((work.id * 41) % 360) + 'deg' } as React.CSSProperties}
        aria-hidden="true"
      >
        <AudioLines />
      </div>
    )
  return work.release_id && !failed ? (
    <img
      className="sleeve"
      loading="lazy"
      src={'/api/cover/' + work.release_id}
      alt={(work.album || work.title) + ' kapağı'}
      onError={() => fail(true)}
    />
  ) : (
    <Art id={work.id} />
  )
}
function Online({
  term,
  artist,
  select,
  works,
}: {
  term: string
  artist?: string
  select: (id: number) => Promise<void>
  works: Work[]
}) {
  const [rows, setRows] = useState<(Work & { release: string })[]>([])
  const known = new Map(works.map((w) => [w.mbid, w]))
  const [loading, busy] = useState(false),
    [info, note] = useState(''),
    [kind, mode] = useState('Şarkı')
  async function lookup(kind: string, mbid?: string) {
    busy(true)
    note('')
    mode(kind)
    try {
      const data = await api('music', { term, kind, mbid, artist })
      if (mbid) await select(data.id)
      else {
        setRows(data)
        if (!data.length) note('MusicBrainz’de sonuç bulunamadı.')
      }
    } catch (e) {
      note((e as Error).message)
      setRows([])
    } finally {
      busy(false)
    }
  }
  return (
    <section className="online">
      <div className="tags">
        {!artist && <b>MusicBrainz’de ara</b>}
        {(artist ? ['Şarkı'] : ['Şarkı', 'Albüm']).map((k) => (
          <button key={k} disabled={loading} onClick={() => lookup(k)}>
            <Search size={15} />
            {artist ? 'MusicBrainz’de ara' : k}
          </button>
        ))}
      </div>
      <small role="status">
        {loading
          ? 'MusicBrainz bekleniyor…'
          : info ||
            (!rows.length
              ? artist
                ? 'Aradığında yalnızca eser adı ve sanatçı MusicBrainz’e gönderilir.'
                : 'Yalnızca yukarıdaki seçeneklerden birine bastığında arama metnin MusicBrainz’e gönderilir.'
              : 'Eseri kataloğa ekleyip incelemek için bir sonuç seç.')}
      </small>
      {!loading &&
        rows.map((x) => (
          <button className="remote" key={x.mbid} onClick={() => lookup(kind, x.mbid)}>
            {known.has(x.mbid) ? (
              <div className="mini">
                <Cover work={known.get(x.mbid)!} />
              </div>
            ) : (
              <Music2 size={20} />
            )}
            <span>
              {x.title}
              <small>
                {[
                  x.artist,
                  x.album === x.title ? '' : x.album,
                  x.year,
                  known.has(x.mbid) ? 'Katalogda' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
            <ArrowRight />
          </button>
        ))}
    </section>
  )
}
function App() {
  const [data, set] = useState<Catalog>({ works: [], stories: [], user: null })
  const { works, stories, user } = data
  const [page, go] = useState(0),
    [search, find] = useState(''),
    [filter, choose] = useState('Tümü')
  const [selected, open] = useState(0),
    [auth, login] = useState(''),
    [error, warn] = useState('')
  const [message, notify] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const details = useRef<HTMLElement>(null)
  useEffect(() => {
    if (selected) details.current?.focus({ preventScroll: true })
  }, [selected])
  const w = works.find((x) => x.id === selected)
  const [creditFail, failCredits] = useState(0)
  const [creditRetry, retryCredits] = useState(0)
  const lookup = w?.kind === 'Şarkı' && w.mbid && !w.credits_checked ? w.id : 0
  useEffect(() => {
    if (!lookup) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    failCredits(0)
    // MusicBrainz often answers "busy" for a short while. Retry after 4, 12 and 36 seconds
    // while the page stays open; leaving the page cancels the pending retry.
    const attempt = (n: number) =>
      api('credits/' + lookup)
        .then((found) => {
          if (live)
            set((d) => ({
              ...d,
              works: d.works.map((x) =>
                x.id === lookup ? { ...x, ...found, credits_checked: new Date().toISOString() } : x,
              ),
            }))
        })
        .catch(() => {
          if (!live) return
          if (n < 3) timer = setTimeout(() => attempt(n + 1), 4000 * 3 ** n)
          else failCredits(lookup)
        })
    attempt(0)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [lookup, creditRetry])
  const published = stories.filter((s) => s.status === 'published')
  const visible =
    user?.role === 'admin'
      ? [...nav.slice(0, 5), ['Yönetim', Users] as const]
      : nav.slice(0, user?.role === 'editor' ? 6 : 5)
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => notify(''), 3300)
    return () => clearTimeout(t)
  }, [message])
  async function refresh() {
    set(await api('catalog'))
  }
  useEffect(() => {
    refresh().catch(() => warn('Kataloğa ulaşılamadı. Sayfayı yenileyin.'))
  }, [])
  useEffect(() => {
    if (auth) dialog.current?.showModal()
    else dialog.current?.close()
  }, [auth])
  function move(i: number) {
    go(i)
    find('')
    open(0)
    choose('Tümü')
    warn('')
    window.scrollTo(0, 0)
  }
  function show(id: number) {
    open(id)
    warn('')
    window.scrollTo(0, 0)
  }
  async function save(action: string, id: number, value: unknown, extra = {}) {
    if (!user) {
      login('login')
      return false
    }
    try {
      warn('')
      await api('update', { action, id, value, ...extra })
      await refresh()
      notify(
        (
          {
            suggest: 'Öneri editöre gönderildi.',
            draft: 'Taslak editör paneline eklendi.',
            report: 'Şikâyet iletildi.',
          } as Record<string, string>
        )[action] || 'Değişiklik kaydedildi.',
      )
      return true
    } catch (e) {
      warn((e as Error).message)
      return false
    }
  }
  async function account(action: string, fields = {}) {
    try {
      warn('')
      await api('auth', { action, ...fields })
      await refresh()
      login(action === 'recover' ? 'reset' : action === 'reset' ? 'login' : '')
      if (['logout', 'delete', 'reset'].includes(action)) move(0)
      if (['register', 'resend'].includes(action)) notify('Doğrulama iletisi yerel .mail klasöründe.')
      if (action === 'reset') notify('Parolan yenilendi.')
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const taste = (genre: string) =>
    works.reduce((sum, x) => sum + (x.genre === genre && x.rating ? x.rating - 3 : 0), 0)
  const genres = [...new Set(works.map((x) => x.genre))]
  const scores = new Map(genres.map((g) => [g, g === 'Etiketsiz' ? 0 : taste(g)]))
  const recommendations = works
    .filter((x) => !x.rating && (scores.get(x.genre) ?? 0) > 0)
    .sort((a, b) => scores.get(b.genre)! - scores.get(a.genre)!)
    .slice(0, 6)
  const items = search
    ? works.filter(
        (x) =>
          normalize(search) &&
          normalize([x.title, x.artist, x.composer, x.lyricist].join(' ')).includes(normalize(search)),
      )
    : page === 3
      ? works.filter((x) => x.saved)
      : page === 4
        ? works.filter((x) => x.review || x.rating).sort((a, b) => b.changed.localeCompare(a.changed))
        : page === 1
          ? works
              .filter((x) => filter === 'Tümü' || x.genre === filter)
              .sort((a, b) => scores.get(b.genre)! - scores.get(a.genre)!)
          : works.filter((x) => [2, 3, 4, 5, 7, 11].includes(x.id))
  const card = (x: Work) => (
    <button key={x.id} className="card" onClick={() => show(x.id)}>
      <div className="cover">
        <Cover work={x} />
        {x.saved && <Bookmark fill="currentColor" />}
      </div>
      <strong>{x.title}</strong>
      <small>
        {x.artist}
        {(page === 1 || search) && ' · ' + x.kind}
        {x.reference && <span className="badge"> · Tanınabilir</span>}
      </small>
      {page === 4 && (
        <small>
          {new Date(x.changed).toLocaleDateString('tr')} {x.rating && '★ ' + x.rating}
        </small>
      )}
    </button>
  )
  const story = (s: Story) => (
    <article key={s.id}>
      <h3>{s.title}</h3>
      {s.claims.map((c) => (
        <div key={c.id}>
          <p>{c.body}</p>
          {c.source ? (
            <a href={c.source} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} /> Kaynak · {new URL(c.source).hostname}
            </a>
          ) : (
            <small>Doğrulanmamış</small>
          )}
        </div>
      ))}
      <small>{s.reason}</small>
      {user && s.status === 'published' && <Report id={s.id} save={save} />}
    </article>
  )
  return (
    <>
      <aside>
        <button className="brand" onClick={() => move(0)} aria-label="SesAtlası ana sayfası">
          <img src="/sesatlasi-logo.png" alt="SesAtlası" />
        </button>
        <nav>
          {visible.map(([name, Icon], i) => (
            <button key={i} className={!search && i === page ? 'active' : ''} onClick={() => move(i)}>
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        {user && (
          <button className="logout" onClick={() => account('logout')}>
            <LogOut />
            Çıkış yap
          </button>
        )}
      </aside>
      <main>
        <header>
          <label className="search">
            <Search />
            <input
              aria-label="Eser veya sanatçı ara"
              placeholder="Eser veya sanatçı ara"
              value={search}
              onChange={(e) => {
                find(e.target.value)
                open(0)
                warn('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !search.trim()) warn('Arama terimi girin.')
              }}
            />
            {search && (
              <button aria-label="Temizle" onClick={() => find('')}>
                <X />
              </button>
            )}
          </label>
          <button className="mic" title="Şarkıyı tanı" aria-label="Şarkıyı tanı" onClick={() => move(7)}>
            <Mic size={21} />
          </button>
          {user ? (
            <button className="profile" onClick={() => move(6)}>
              <Users size={17} />
              {user.name}
            </button>
          ) : (
            <>
              <button className="signup" onClick={() => login('register')}>
                Kayıt ol
              </button>
              <button className="pill" onClick={() => login('login')}>
                Giriş yap
              </button>
            </>
          )}
        </header>
        {!auth && error && (
          <button className="toast" role="alert" onClick={() => warn('')}>
            {error}
            <X />
          </button>
        )}
        {!auth && !error && message && (
          <div className="toast" role="status">
            {message}
          </div>
        )}
        {w ? (
          <section key={w.id} ref={details} tabIndex={-1} aria-label={w.title}>
            <button onClick={() => show(0)}>
              <ArrowLeft /> Geri dön
            </button>
            <div className="detail">
              <Cover work={w} />
              <div>
                <small>
                  {w.kind} · {w.genre}
                </small>
                <h1>{w.title}</h1>
                <h3>{w.artist}</h3>
                {w.kind === 'Şarkı' && (
                  <p className="writers">
                    {w.composer || w.lyricist ? (
                      <>
                        {w.composer && <span>Müzik: {w.composer}</span>}
                        {w.lyricist && <span>Söz: {w.lyricist}</span>}
                      </>
                    ) : creditFail === w.id ? (
                      <small>
                        Söz ve müzik bilgisi şu an alınamadı.{' '}
                        <button onClick={() => retryCredits((n) => n + 1)}>Tekrar dene</button>
                      </small>
                    ) : (
                      <small role="status">
                        {lookup ? 'Söz ve müzik bilgisi aranıyor…' : 'Söz ve müzik bilgisi yok.'}
                      </small>
                    )}
                  </p>
                )}
                {w.audio_source && <Credit work={w} />}
                {w.release_id && (
                  <small>
                    <a
                      href={'https://musicbrainz.org/release/' + w.release_id}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {[w.album, w.year].filter(Boolean).join(' · ')} <ExternalLink size={14} />
                    </a>
                  </small>
                )}
                <div className="row">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} aria-label={n + ' yıldız'} onClick={() => save('rating', w.id, n)}>
                      <Star color="#e0b6ff" fill={n <= w.rating ? '#e0b6ff' : 'none'} />
                    </button>
                  ))}
                  <small>{w.average ? 'Ort. ' + w.average + '/5' : 'İlk puanı ver'}</small>
                </div>
                <button className="pill" onClick={() => save('saved', w.id, !w.saved)}>
                  {w.saved ? <Check /> : <Bookmark />}
                  {w.saved ? 'Kitaplıktan çıkar' : 'Kitaplığa ekle'}
                </button>
              </div>
            </div>
            {user?.role === 'editor' && w.kind === 'Şarkı' && <Reference work={w} save={save} />}
            {user?.role === 'editor' && w.kind === 'Şarkı' && (
              <details className="nested">
                <summary>Söz ve müzik bilgisini düzenle</summary>
                <form
                  key={(w.composer ?? '') + '|' + (w.lyricist ?? '')}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    save('credits', w.id, null, {
                      composer: f.get('composer'),
                      lyricist: f.get('lyricist'),
                    })
                  }}
                >
                  <input
                    name="composer"
                    aria-label="Besteci"
                    placeholder="Besteci"
                    maxLength={200}
                    defaultValue={w.composer ?? ''}
                  />
                  <input
                    name="lyricist"
                    aria-label="Söz yazarı"
                    placeholder="Söz yazarı"
                    maxLength={200}
                    defaultValue={w.lyricist ?? ''}
                  />
                  <small>Boş bırakılan alan silinir. Kaydedilen bilgi MusicBrainz ile değiştirilmez.</small>
                  <button className="pill">Kaydet</button>
                </form>
              </details>
            )}
            {user && <Lists data={data} save={save} work={w} show={show} />}
            {w.release_id && (
              <details>
                <summary>Albümdeki diğer eserler</summary>
                {works
                  .filter((x) => x.release_id === w.release_id && x.id !== w.id)
                  .map((x) => (
                    <button key={x.id} className="remote" onClick={() => show(x.id)}>
                      {x.title} · {x.kind}
                      <ArrowRight />
                    </button>
                  ))}
                <small>Üstveri MusicBrainz · Kapak mevcutsa Cover Art Archive</small>
              </details>
            )}
            <h2>Hikâyeler</h2>
            {published.filter((s) => s.work === w.id).map(story)}
            {!published.some((s) => s.work === w.id) && <p>Henüz yayımlanmış hikâye yok.</p>}
            {stories
              .filter((s) => s.work === w.id && s.author === user?.id && s.status !== 'published')
              .map((s) => (
                <article key={s.id}>
                  <b>
                    {s.title} ·{' '}
                    {s.status === 'pending' ? 'İncelemede' : s.status === 'draft' ? 'Taslak' : s.reason}
                  </b>
                  {['pending', 'draft'].includes(s.status) && (
                    <>
                      <WriteStory
                        key={s.version}
                        work={w.id}
                        editor={user?.role === 'editor'}
                        s={s}
                        save={save}
                      />
                      <button
                        onClick={() => confirm('İçerik silinsin mi?') && save('withdraw', s.id, null)}
                      >
                        Sil
                      </button>
                    </>
                  )}
                </article>
              ))}
            {user ? (
              <WriteStory work={w.id} editor={user.role === 'editor'} save={save} />
            ) : (
              <button onClick={() => login('login')}>Hikâye önermek için giriş yap</button>
            )}
            <h2>İncelemeler</h2>
            {w.hidden && <p>İncelemen yönetici tarafından yayından kaldırıldı.</p>}
            <form
              key={w.review ?? 'new'}
              onSubmit={(e) => {
                e.preventDefault()
                save('review', w.id, new FormData(e.currentTarget).get('body'))
              }}
            >
              <textarea
                name="body"
                required
                maxLength={2000}
                placeholder="Bu eser hakkında ne düşünüyorsun?"
                defaultValue={w.review ?? ''}
              />
              <div className="row">
                <button className="pill">{w.review ? 'Güncelle' : 'İnceleme yaz'}</button>
                {w.review && (
                  <button type="button" onClick={() => save('review', w.id, null)}>
                    Sil
                  </button>
                )}
              </div>
            </form>
            {w.reviews?.map((r) => (
              <article key={r.name}>
                <b>
                  {r.name} {r.rating && ' · ★ ' + r.rating}
                </b>
                <p>{r.body}</p>
                {user && <Report id={r.member} work={w.id} save={save} />}
              </article>
            ))}
          </section>
        ) : !search && page === 7 ? (
          <Listen
            works={works}
            show={show}
            cover={(w) => <Cover work={w} />}
            lookup={(song) => (
              <Online
                key={song.artist + song.title}
                term={song.title}
                artist={song.artist}
                works={works}
                select={async (id) => {
                  await refresh()
                  show(id)
                }}
              />
            )}
          />
        ) : !search && page === 6 && user ? (
          <Profile data={data} save={save} account={account} />
        ) : !search && page === 5 && user?.role === 'admin' ? (
          <Admin data={data} save={save} />
        ) : !search && page === 5 && user?.role === 'editor' ? (
          <>
            <h2>Editör kuyruğu</h2>
            {['pending', 'draft', 'published'].map((status) => (
              <details key={status} open={status === 'pending'}>
                <summary>
                  {
                    {
                      pending: 'Bekleyen öneriler',
                      draft: 'Taslaklarım',
                      published: 'Yayımlanmış hikâyeler',
                    }[status]
                  }
                </summary>
                {stories
                  .filter((s) => s.status === status && (status !== 'pending' || s.author !== user.id))
                  .map((s) => (
                    <section key={s.id + '-' + s.version}>
                      <h3>{works.find((x) => x.id === s.work)?.title}</h3>
                      {story(s)}
                      <WriteStory work={s.work} editor s={s} save={save} />
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          save(
                            ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value,
                            s.id,
                            new FormData(e.currentTarget).get('reason'),
                            { version: s.version },
                          )
                        }}
                      >
                        <textarea
                          name="reason"
                          required
                          maxLength={500}
                          placeholder="Kaynak ve telif kontrolü sonrası karar gerekçesi"
                        />
                        {s.status === 'published' ? (
                          <button value="hide">Yayından kaldır</button>
                        ) : (
                          <>
                            <label>
                              <input type="checkbox" required /> Kaynak ve telif kontrolünü yaptım
                            </label>
                            <button value="publish">Onayla ve yayımla</button>
                            {s.status === 'pending' ? (
                              <button value="reject" formNoValidate>
                                Reddet
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  confirm('Taslak silinsin mi?') && save('withdraw', s.id, null)
                                }
                              >
                                Taslağı sil
                              </button>
                            )}
                          </>
                        )}
                      </form>
                    </section>
                  ))}
              </details>
            ))}
          </>
        ) : !search && page === 2 ? (
          <>
            <h2>Hikâyeler</h2>
            {published.map((s) => (
              <section key={s.id}>
                {story(s)}
                <button onClick={() => show(s.work)}>
                  Esere git <ArrowRight />
                </button>
              </section>
            ))}
          </>
        ) : (
          <>
            {!search && !page && published[0] && (
              <div className="hero">
                <Art hero id={published[0].work} />
                <div>
                  <b>
                    <BookOpen size={17} /> ÖNE ÇIKAN HİKÂYE
                  </b>
                  <h1>{published[0].title}</h1>
                  <p>{works.find((x) => x.id === published[0].work)?.artist}</p>
                  <button className="pill" onClick={() => show(published[0].work)}>
                    Hikâyeyi oku <ArrowRight size={18} />
                  </button>
                </div>
              </div>
            )}
            {!search && !page && recommendations.length > 0 && (
              <>
                <h2>Senin için</h2>
                <div className="grid">{recommendations.map(card)}</div>
              </>
            )}
            <div className="heading">
              <h2>{search ? 'Arama sonuçları' : page ? nav[page][0] : 'Editörün seçtikleri'}</h2>
              {!search && !page && (
                <button onClick={() => move(1)}>
                  Tümünü gör <ArrowRight size={16} />
                </button>
              )}
            </div>
            {!search && page === 3 && user && <Lists data={data} save={save} show={show} />}
            {!search && page === 1 && (
              <>
                <p>
                  {recommendations.length
                    ? 'Puanlarına göre sevdiğin türler önce gösteriliyor.'
                    : 'Yeni öneriler için sevdiğin türlerdeki eserlere 4 veya 5 yıldız ver.'}
                </p>
                <div className="tags">
                  {['Tümü', ...new Set(works.map((x) => x.genre))].map((g) => (
                    <button key={g} className={filter === g ? 'active' : ''} onClick={() => choose(g)}>
                      {g}
                    </button>
                  ))}
                </div>
              </>
            )}
            {search.trim().length > 1 && (
              <Online
                key={search}
                term={search}
                works={works}
                select={async (id) => {
                  await refresh()
                  show(id)
                }}
              />
            )}
            {!items.length && (
              <p>
                {search
                  ? search.trim()
                    ? 'Kayıtlı eserlerde eşleşme bulunamadı.'
                    : 'Arama terimi girin.'
                  : user
                    ? 'Henüz eser yok.'
                    : 'Kişisel koleksiyonuna erişmek için giriş yap.'}
              </p>
            )}
            <div className="grid">{items.map(card)}</div>
            {!page && !search && (
              <>
                <h2>Türlere göz at</h2>
                <div className="genres">
                  {genres
                    .filter((g) => g !== 'Etiketsiz')
                    .map((g) => (
                      <button
                        key={g}
                        onClick={() => {
                          move(1)
                          choose(g)
                        }}
                      >
                        <Music2 />
                        {g}
                      </button>
                    ))}
                </div>
              </>
            )}
          </>
        )}
        <footer>
          <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">
            MusicBrainz
          </a>{' '}
          ·{' '}
          <a href="https://coverartarchive.org" target="_blank" rel="noreferrer">
            Cover Art Archive
          </a>{' '}
          · Kapakların hakları sahiplerine aittir.
        </footer>
      </main>
      <dialog
        ref={dialog}
        onCancel={() => {
          login('')
          warn('')
        }}
      >
        <button
          aria-label="Kapat"
          onClick={() => {
            login('')
            warn('')
          }}
        >
          <X />
        </button>
        <h2>
          {
            {
              register: 'Kayıt ol',
              recover: 'Parolamı unuttum',
              reset: 'Parola yenile',
              login: 'Giriş yap',
            }[auth]
          }
        </h2>
        {auth === 'register' && (
          <small>
            Yerel deneme sürümü. Bir test e-postası ve farklı bir parola kullan. Doğrulama iletisi
            bilgisayarındaki .mail klasörüne yazılır.
          </small>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            account(auth, Object.fromEntries(new FormData(e.currentTarget)))
          }}
          key={auth}
        >
          {auth === 'register' && <input required name="name" placeholder="Kullanıcı adı" />}
          {auth !== 'reset' ? (
            <input required type="email" name="email" placeholder="E-posta" />
          ) : (
            <>
              <p>Kayıtlı adresin için yerel .mail klasöründe oluşturulan kodu kullan.</p>
              <input required name="code" placeholder="Kurtarma kodu" />
            </>
          )}
          {auth !== 'recover' && (
            <input
              required
              type="password"
              minLength={8}
              name="password"
              placeholder="Parola (en az 8 karakter)"
            />
          )}
          {error && <p role="alert">{error}</p>}
          <button className="pill">
            {
              {
                register: 'Hesap oluştur',
                recover: 'Kurtarma kodu oluştur',
                reset: 'Parolayı yenile',
                login: 'Giriş yap',
              }[auth]
            }
          </button>
          {auth === 'login' && (
            <button
              type="button"
              onClick={() => {
                warn('')
                login('recover')
              }}
            >
              Parolamı unuttum
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              warn('')
              login(auth === 'login' ? 'register' : 'login')
            }}
          >
            {auth === 'login' ? 'Yeni hesap oluştur' : 'Giriş yapmaya dön'}
          </button>
        </form>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
