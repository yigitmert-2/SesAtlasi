import type { Query } from './catalog.ts'
export type Member = { id: number; name: string; role: string }
export const valid = (s: unknown, max: number) =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= max
const url = (s: string) =>
  valid(s, 500) &&
  /^https?:\/\//i.test(s) &&
  URL.canParse(s) &&
  !new URL(s).username &&
  !new URL(s).password
export async function extra(query: Query, user?: Member) {
  if (!user) return {}
  const lists = await query(
    `select l.*,array(select work from entries where list=l.id) as works from lists l where owner=$1 order by id`,
    [user.id],
  )
  const people = await query(
    `select id,name,bio,case when $2 then suspended end as suspended,
 exists(select from follows where follower=$1 and person=m.id) as following from members m
 where id<>$1 and (not suspended or $2) order by name`,
    [user.id, user.role === 'admin'],
  )
  const reports =
    user.role === 'admin'
      ? await query(`select r.*,coalesce(s.title,w.title) as title,
 coalesce((select string_agg(body,' ') from claims where story=r.story),f.review,'İçerik silinmiş') as body
 from reports r left join stories s on s.id=r.story left join feedback f on f.work=r.work and f.member=r.reviewer
 left join works w on w.id=r.work where r.closed is null order by r.created`)
      : []
  return { lists, people, reports }
}
export async function change(q: Query, u: Member, input: any) {
  const { action, id, value, title, source, work, version } = input
  const mine = u.id
  const target = Number.isSafeInteger(work)
  const updated = async (sql: string, params: unknown[]) =>
    !!(await q(sql + ' returning 1', params)).length
  switch (action) {
    case 'reference':
      if (u.role !== 'editor') return false
      if (value === null) return updated('delete from fingerprints where work=$1', [id])
      if (
        !Array.isArray(value) ||
        value.length < 246 ||
        value.length > 2247 ||
        value.some(
          (r) =>
            !Array.isArray(r) ||
            r.length !== 4 ||
            r.some((n) => !Number.isInteger(n) || n < 0 || n > 359),
        )
      )
        return false
      return updated(
        "insert into fingerprints(work,frames) select id,$2 from works where id=$1 and kind='Şarkı' on conflict(work) do update set frames=excluded.frames",
        [id, JSON.stringify(value)],
      )
    case 'credits': {
      // An empty field clears the value. Saving also stops the MusicBrainz lookup from overwriting it.
      const clean = (s: unknown) =>
        typeof s === 'string' && s.length <= 200 ? s.trim() || null : undefined
      const composer = clean(input.composer),
        lyricist = clean(input.lyricist)
      if (u.role !== 'editor' || composer === undefined || lyricist === undefined) return false
      return updated(
        "update works set composer=$2,lyricist=$3,credits_checked=now() where id=$1 and kind='Şarkı'",
        [id, composer, lyricist],
      )
    }
    case 'profile':
      return (
        typeof title === 'string' &&
        /^[-\p{L}\d_]{3,25}$/u.test(title) &&
        typeof value === 'string' &&
        value.length <= 220 &&
        id === mine &&
        updated('update members set name=$1,bio=$2 where id=$3', [title, value, mine])
      )
    case 'list':
      return (
        valid(value, 60) &&
        updated('insert into lists(owner,title) values($1,$2) on conflict do nothing', [
          mine,
          value.trim(),
        ])
      )
    case 'rename':
      return (
        valid(value, 60) &&
        updated('update lists set title=$1 where id=$2 and owner=$3', [value.trim(), id, mine])
      )
    case 'dropList':
      return updated('delete from lists where id=$1 and owner=$2', [id, mine])
    case 'entry':
      return (
        target &&
        typeof value === 'boolean' &&
        updated(
          value
            ? 'insert into entries(list,work) select id,$3 from lists where id=$1 and owner=$2 on conflict do nothing'
            : 'delete from entries e using lists l where l.id=$1 and l.owner=$2 and e.list=l.id and e.work=$3',
          [id, mine, work],
        )
      )
    case 'follow':
      return (
        mine !== id &&
        typeof value === 'boolean' &&
        updated(
          value
            ? 'insert into follows(follower,person) select $1,id from members where id=$2 and not suspended on conflict do nothing'
            : 'delete from follows where follower=$1 and person=$2',
          [mine, id],
        )
      )
    case 'report':
      if (!valid(value, 600)) return false
      return input.type === 'story'
        ? updated(
            "insert into reports(author,story,reason) select $1,id,$3 from stories where id=$2 and status='published'",
            [mine, id, value],
          )
        : target &&
            updated(
              'insert into reports(author,reviewer,work,reason) select $1,member,work,$4 from feedback where member=$2 and work=$3 and review is not null and not hidden',
              [mine, id, work, value],
            )
    case 'suspend':
      if (u.role !== 'admin' || mine === id || typeof value !== 'boolean') return false
      if (value) await q('delete from sessions where member=$1', [id])
      return updated('update members set suspended=$2 where id=$1', [id, value])
    case 'removeMember':
      return (
        u.role === 'admin' &&
        mine !== id &&
        updated("delete from members where id=$1 and name=$2 and role<>'admin'", [id, value])
      )
    case 'resolve': {
      if (u.role !== 'admin' || !valid(value, 500)) return false
      const [r] = await q(
        'update reports set decision=$1,admin=$2,closed=now() where id=$3 and closed is null returning *',
        [value, mine, id],
      )
      if (!r) return false
      if (input.hide === true) {
        if (r.story)
          await q("update stories set status='hidden',version=version+1 where id=$1", [r.story])
        else await q('update feedback set hidden=true where member=$1 and work=$2', [r.reviewer, r.work])
      }
      return true
    }
    case 'withdraw':
      return updated("delete from stories where author=$1 and id=$2 and status in ('pending','draft')", [
        mine,
        id,
      ])
    case 'suggest':
    case 'draft':
    case 'editStory': {
      if (!valid(title, 100) || (action === 'draft' && u.role !== 'editor')) return false
      const claims = input.claims ?? [{ body: value, source }]
      if (
        !Array.isArray(claims) ||
        !claims.length ||
        claims.length > 10 ||
        claims.some(
          (c) => !valid(c.body, 3000) || !(url(c.source) || (u.role === 'editor' && !c.source)),
        )
      )
        return false
      let story
      if (action === 'editStory') {
        const [s] = await q(
          `update stories set title=$1,version=version+1 where id=$2 and version=$3 and
     ((author=$4 and status in ('draft','pending')) or ($5='editor' and status in ('pending','published'))) returning id`,
          [title, id, version, mine, u.role],
        )
        if (!s) return false
        story = s.id
        await q('delete from claims where story=$1', [story])
      } else {
        const [s] = await q(
          'insert into stories(work,author,title,status) values($1,$2,$3,$4) returning id',
          [id, mine, title, action === 'draft' ? 'draft' : 'pending'],
        )
        story = s.id
      }
      for (const c of claims)
        await q('insert into claims(story,body,source) values($1,$2,$3)', [
          story,
          c.body.trim(),
          c.source || null,
        ])
      if (action === 'editStory' && u.role === 'editor')
        await q('insert into decisions(story,editor,action,reason) values($1,$2,$3,$4)', [
          story,
          mine,
          action,
          'Editör içerik veya kaynak düzenlemesi',
        ])
      return true
    }
    case 'publish':
    case 'reject':
    case 'hide': {
      if (u.role !== 'editor' || !valid(value, 500)) return false
      const status = action === 'publish' ? 'published' : action === 'hide' ? 'hidden' : 'rejected'
      const ok = await updated(
        `update stories set status=$1,editor=$2,reason=$3,version=version+1
    where id=$4 and version=$5 and ((status='pending' and author is distinct from $2 and $1 in ('published','rejected'))
    or (status='draft' and author=$2 and $1='published') or (status='published' and $1='hidden'))`,
        [status, mine, value, id, version],
      )
      if (ok)
        await q('insert into decisions(story,editor,action,reason) values($1,$2,$3,$4)', [
          id,
          mine,
          action,
          value,
        ])
      return ok
    }
  }
  return false
}
