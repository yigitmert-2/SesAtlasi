import { useState } from 'react'
import { Bookmark, Check, Flag, Plus, Trash2, UserRound, Users } from 'lucide-react'
import type { Catalog, Story, Work } from './main'
type Save = (action: string, id: number, value: unknown, extra?: object) => Promise<boolean>
type Props = { data: Catalog; save: Save }
type Person = { id: number; name: string; bio: string; following: boolean; suspended?: boolean }
export type Extras = {
  lists?: { id: number; title: string; works: number[] }[]
  people?: Person[]
  reports?: { id: number; title: string; body: string; reason: string; created: string }[]
}
export function Lists({ data, save, work, show }: { work?: Work; show: (id: number) => void } & Props) {
  const { lists, works } = data
  return (
    <details open={!work}>
      <summary>
        {work ? 'Listelerime ekle' : 'Listelerim'} · {lists?.length ?? 0}
      </summary>
      <form
        className="line"
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (await save('list', 0, new FormData(form).get('title'))) form.reset()
        }}
      >
        <input name="title" required maxLength={60} placeholder="Yeni liste adı" />
        <button className="pill">
          <Plus size={16} />
          Oluştur
        </button>
      </form>
      {lists?.map((l) =>
        work ? (
          <button
            key={l.id}
            className="remote"
            onClick={() => save('entry', l.id, !l.works.includes(work.id), { work: work.id })}
          >
            {l.title}
            {l.works.includes(work.id) ? <Check /> : <Plus />}
          </button>
        ) : (
          <details key={l.id} className="nested">
            <summary>
              {l.title} · {l.works.length} eser
            </summary>
            <form
              className="line"
              onSubmit={(e) => {
                e.preventDefault()
                save('rename', l.id, new FormData(e.currentTarget).get('title'))
              }}
            >
              <input
                aria-label="Liste adı"
                name="title"
                defaultValue={l.title}
                required
                maxLength={60}
              />
              <button>Adı değiştir</button>
              <button
                type="button"
                aria-label="Listeyi sil"
                onClick={() => confirm('Listeyi silmek istiyor musun?') && save('dropList', l.id, null)}
              >
                <Trash2 size={18} />
              </button>
            </form>
            {works
              .filter((w) => l.works.includes(w.id))
              .map((w) => (
                <div className="remote row" key={w.id}>
                  <button onClick={() => show(w.id)}>
                    <Bookmark size={16} />
                    {w.title} · {w.artist}
                  </button>
                  <button onClick={() => save('entry', l.id, false, { work: w.id })}>Çıkar</button>
                </div>
              ))}
          </details>
        ),
      )}
    </details>
  )
}
export function Taste({ works }: { works: Work[] }) {
  const rated = works.filter((x) => x.rating && x.genre !== 'Etiketsiz')
  const genres = [...new Set(rated.map((w) => w.genre))]
    .map((genre) => {
      const all = rated.filter((w) => w.genre === genre)
      return { genre, count: all.length, avg: all.reduce((s, w) => s + w.rating, 0) / all.length }
    })
    .sort((a, b) => b.avg - a.avg)
  return (
    <article>
      <h3>Müzik zevkim</h3>
      {!rated.length ? (
        <p>Analiz için türü belirtilen bir eseri puanla.</p>
      ) : (
        genres.map((g) => (
          <div className="meter" key={g.genre}>
            <b>{g.genre}</b>
            <progress max="5" value={g.avg} />
            <span>
              {g.avg.toFixed(1)} / 5 · {g.count} eser
            </span>
          </div>
        ))
      )}
    </article>
  )
}
export function Members({ data, save, admin = false }: Props & { admin?: boolean }) {
  const [name, setName] = useState('')
  const [only, toggle] = useState(false)
  const people = data.people?.filter(
    (p) =>
      (!only || p.following) && p.name.toLocaleLowerCase('tr').includes(name.toLocaleLowerCase('tr')),
  )
  return (
    <article>
      <h3>{admin ? 'Üye yönetimi' : 'Topluluk'}</h3>
      <div className="tags">
        <input placeholder="Kullanıcı ara" value={name} onChange={(e) => setName(e.target.value)} />
        {!admin && (
          <button className={only ? 'active' : ''} onClick={() => toggle(!only)}>
            <Users size={16} />
            Takip ettiklerim
          </button>
        )}
      </div>
      {people?.map((p) => (
        <div key={p.id} className="remote row">
          <UserRound />
          <div>
            <strong>{p.name}</strong>
            <small>{p.bio}</small>
          </div>
          {admin ? (
            <>
              <button onClick={() => save('suspend', p.id, !p.suspended)}>
                {p.suspended ? 'Etkinleştir' : 'Askıya al'}
              </button>
              <button
                onClick={() => {
                  if (
                    prompt(
                      'Hesap ve içerikleri kalıcı olarak silinir. Onaylamak için kullanıcı adını yazın.',
                    ) === p.name
                  )
                    save('removeMember', p.id, p.name)
                }}
              >
                Sil
              </button>
            </>
          ) : (
            <button className="pill" onClick={() => save('follow', p.id, !p.following)}>
              {p.following ? 'Takibi bırak' : 'Takip et'}
            </button>
          )}
        </div>
      ))}
      {!people?.length && <p>Gösterilecek kullanıcı yok.</p>}
    </article>
  )
}
export function Profile({
  data,
  save,
  account,
}: Props & { account: (a: string, f?: object) => Promise<void> }) {
  const u = data.user!
  return (
    <section>
      <h2>Profilim</h2>
      <article>
        <h3>{u.name}</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            save('profile', u.id, f.get('bio'), { title: f.get('title') })
          }}
        >
          <input name="title" aria-label="Kullanıcı adı" required defaultValue={u.name} maxLength={25} />
          <textarea
            name="bio"
            aria-label="Hakkımda"
            maxLength={220}
            placeholder="Kendini ve sevdiğin müzikleri anlat"
            defaultValue={u.bio}
          />
          <button className="pill">Profili kaydet</button>
        </form>
        {u.verified ? (
          <p>E-posta doğrulandı.</p>
        ) : (
          <details className="nested">
            <summary>E-posta doğrulama</summary>
            <p>Yerel test iletileri .mail klasöründe tutulur.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                account('verify', Object.fromEntries(new FormData(e.currentTarget)))
              }}
            >
              <input name="code" placeholder="Doğrulama kodu" required />
              <button>Doğrula</button>
              <button type="button" onClick={() => account('resend')}>
                Yeni kod oluştur
              </button>
            </form>
          </details>
        )}
      </article>
      <Taste works={data.works} />
      <Members data={data} save={save} />
      <details>
        <summary>Hesabımı sil</summary>
        <p>
          Profilin, puanların, incelemelerin, listelerin ve yazdığın hikâyeler kalıcı olarak silinir.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (confirm('Hesabını kalıcı olarak silmek istiyor musun?'))
              account('delete', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <input name="confirm" required placeholder="Kullanıcı adını yaz" />
          <input name="password" required type="password" placeholder="Parola" />
          <button>Kalıcı olarak sil</button>
        </form>
      </details>
    </section>
  )
}
export function Report({ id, work, save }: { id: number; work?: number; save: Save }) {
  const [sent, done] = useState(false)
  if (sent) return <small>Şikâyetin yöneticiye iletildi.</small>
  return (
    <details className="nested">
      <summary>
        <Flag size={14} /> Şikâyet et
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            await save('report', id, new FormData(e.currentTarget).get('reason'), {
              type: work ? 'review' : 'story',
              work,
            })
          )
            done(true)
        }}
      >
        <textarea placeholder="Gerekçeni yaz" name="reason" required maxLength={600} />
        <button>Yöneticiye gönder</button>
      </form>
    </details>
  )
}
export function Admin({ data, save }: Props) {
  return (
    <section>
      <h2>Şikâyetler</h2>
      {!data.reports?.length && <p>Bekleyen şikâyet yok.</p>}
      {data.reports?.map((r) => (
        <article key={r.id}>
          <small>{new Date(r.created).toLocaleString('tr')}</small>
          <h3>{r.title}</h3>
          <p>{r.body}</p>
          <b>Şikâyet gerekçesi</b>
          <p>{r.reason}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              save('resolve', r.id, f.get('decision'), { hide: f.has('hide') })
            }}
          >
            <textarea name="decision" required maxLength={500} placeholder="Karar gerekçesi" />
            <label>
              <input name="hide" type="checkbox" /> İçeriği yayından kaldır
            </label>
            <button className="pill">Sonuçlandır</button>
          </form>
        </article>
      ))}
      <Members data={data} save={save} admin />
    </section>
  )
}
export function WriteStory({
  work,
  s,
  editor,
  save,
}: {
  work: number
  s?: Story
  editor: boolean
  save: Save
}) {
  const [rows, set] = useState(
    s?.claims.map((c) => ({ body: c.body, source: c.source ?? '' })) ?? [{ body: '', source: '' }],
  )
  return (
    <details className={s ? 'nested' : ''}>
      <summary>
        {s ? 'İçeriği ve kaynakları düzenle' : editor ? 'Hikâye taslağı oluştur' : 'Hikâye öner'}
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (
            await save(s ? 'editStory' : editor ? 'draft' : 'suggest', s?.id ?? work, null, {
              title: new FormData(form).get('title'),
              claims: rows,
              version: s?.version,
            })
          ) {
            form.closest('details')?.removeAttribute('open')
            if (!s) {
              set([{ body: '', source: '' }])
              form.reset()
            }
          }
        }}
      >
        <input
          name="title"
          required
          maxLength={100}
          defaultValue={s?.title}
          placeholder="Hikâye başlığı"
        />
        {rows.map((c, i) => (
          <div className="claim" key={i}>
            <b>İddia {i + 1}</b>
            <textarea
              required
              value={c.body}
              onChange={(e) => set(rows.map((r, j) => (i === j ? { ...r, body: e.target.value } : r)))}
              placeholder="Kaynağın desteklediği bilgi"
              maxLength={3000}
            />
            <input
              type="url"
              required={!editor}
              maxLength={500}
              value={c.source}
              onChange={(e) => set(rows.map((r, j) => (i === j ? { ...r, source: e.target.value } : r)))}
              placeholder="https://…"
            />
            {editor && (
              <small>
                {c.source
                  ? 'Kaynağı kaldırmak için bağlantıyı sil.'
                  : 'Bu iddia doğrulanmamış olarak görünecek.'}
              </small>
            )}
            {rows.length > 1 && (
              <button type="button" onClick={() => set(rows.filter((_, j) => j !== i))}>
                İddiayı sil
              </button>
            )}
          </div>
        ))}
        {rows.length < 10 && (
          <button type="button" onClick={() => set([...rows, { body: '', source: '' }])}>
            + İddia ekle
          </button>
        )}
        <button className="pill">
          {s ? 'Kaydet' : editor ? 'Taslak olarak kaydet' : 'Editöre gönder'}
        </button>
      </form>
    </details>
  )
}
