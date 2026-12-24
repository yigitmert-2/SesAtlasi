create table if not exists members(
 id serial primary key, name text unique not null, email text unique not null, hash text not null,
 role text default 'member' check(role in ('member','editor','admin'))
);
create table if not exists sessions(
 token text primary key, member int references members on delete cascade, expires timestamptz default now()+interval '7 days'
);
create table if not exists works(
 id serial primary key, title text not null, artist text not null, genre text, kind text default 'Şarkı', mbid uuid unique,
 unique(title,artist,kind)
);
create table if not exists feedback(
 member int references members, work int references works, rating int check(rating between 1 and 5),
 review text, saved boolean default false, changed timestamptz default now(), primary key(member,work)
);
create table if not exists stories(
 id serial primary key, work int references works, author int references members, title text not null,
 status text default 'pending' check(status in ('pending','published','rejected','hidden')),
 editor int references members, reason text
);
create table if not exists claims(
 id serial primary key, story int references stories on delete cascade, body text not null, source text, unique(story,body)
);
insert into works(title,artist,genre,kind) values
('Dağlar Dağlar','Barış Manço','Anadolu rock','Şarkı'),
('Gülpembe','Barış Manço','Anadolu rock','Şarkı'),
('Gülümse','Sezen Aksu','Pop','Albüm'),
('Bir Derdim Var','mor ve ötesi','Rock','Şarkı'),
('Yolcu','Neşet Ertaş','Halk','Şarkı'),
('Dönence','Barış Manço','Anadolu rock','Şarkı'),
('Deli Kızın Türküsü','Sezen Aksu','Pop','Albüm'),
('Islak Islak','Cem Karaca','Anadolu rock','Şarkı'),
('Dünya Yalan Söylüyor','mor ve ötesi','Rock','Albüm'),
('Yıldızların Altında','Kargo','Rock','Şarkı'),
('Beni Benimle Bırak','maNga','Rock','Şarkı'),
('Fikrimin İnce Gülü','Müzeyyen Senar','Sanat müziği','Şarkı'),
('Sarı Çizmeli Mehmet Ağa','Barış Manço','Anadolu rock','Şarkı') on conflict do nothing;
create table if not exists app_seeds(name text primary key);
insert into stories(work,title,status,reason)
select id,'Dağlar Dağlar','published','Örnek içerik • Anadolu Ajansı sanatçı portresi'
from works where title='Dağlar Dağlar' and artist='Barış Manço' and kind='Şarkı' and not exists(select from stories where author is null) and not exists(select from app_seeds where name='intro');
insert into claims(story,body,source)
select id,b,'https://www.aa.com.tr/tr/kultur/anadolu-rock-muziginin-onde-gelen-ismi-baris-manco/3816228'
from stories cross join (values ('Barış Manço, Dağlar Dağlar’ı 1970 yılında besteledi.'),('Eserin yer aldığı plak, Manço’ya Platin Plak Ödülü kazandırdı.')) as facts(b)
where author is null and title='Dağlar Dağlar' and not exists(select from app_seeds where name='intro') on conflict do nothing;
insert into app_seeds values('intro') on conflict do nothing;
-- Replace the short intro notes once, unless an editor changed them.
with marker as (insert into app_seeds values('intro-2') on conflict do nothing returning name),
target as (select s.id from marker cross join stories s where s.author is null and s.title='Dağlar Dağlar'
 and not exists(select from claims c where c.story=s.id and c.body not in ('Barış Manço, Dağlar Dağlar’ı 1970 yılında besteledi.','Eserin yer aldığı plak, Manço’ya Platin Plak Ödülü kazandırdı.','Dağlar Dağlar, Barış Manço’nun 1970’te bestelediği bir şarkı. Anadolu Ajansı’nın Anadolu rock müziğinin önde gelen ismi olarak andığı Manço, bu şarkıyla geniş bir dinleyici kitlesine ulaştı.','Dağlar Dağlar plağı kısa sürede 700 bin sattı. Bu satış başarısı, Manço’ya Platin Plak Ödülü’nü kazandırdı.'))),
cleared as (delete from claims c using target t where c.story=t.id returning c.id)
insert into claims(story,body,source) select t.id,v.b,v.s from target t cross join (values
 ('Dağlar Dağlar, Barış Manço’nun 1970’te bestelediği bir şarkı. Anadolu Ajansı’nın Anadolu rock müziğinin önde gelen ismi olarak andığı Manço’nun bu plağı kısa sürede 700 bin sattı ve sanatçıya Platin Plak Ödülü’nü kazandırdı.','https://www.aa.com.tr/tr/kultur/anadolu-rock-muziginin-onde-gelen-ismi-baris-manco/3816228'),
 ('Şarkının başarısı Türkiye ile sınırlı kalmadı; Dağlar Dağlar Belçika’da da sevildi ve toplamda 700 binden fazla sattı. İngilizce Vikipedi, Manço’nun belki de en popüler şarkısı olarak Gülpembe’yi anıyor ve ona gerçek bir rakip olarak yalnızca Dağlar Dağlar’ı gösteriyor.','https://en.wikipedia.org/wiki/Bar%C4%B1%C5%9F_Man%C3%A7o'),
 ('Habertürk’ün deyişiyle “Dağlar Dağlar’ın ortalığı yakıp yıktığı günler”, Manço’nun özel hayatında da hareketli bir döneme denk geliyordu. Manço 1970’te Belçikalı Marie Claude ile evlendi; ancak bu evlilik yalnızca kırk gün sürdü.','https://www.haberturk.com/baris-manco-turkiye-de-baris-adi-ilk-ona-verildi-2338810'),
 ('Şarkı Manço’nun derlemelerinde de hep yer aldı. SesAtlası’ndaki kayıt, 1999 tarihli Barış Manço 20. Sanat Yılı Disco Manço derlemesinden.','https://musicbrainz.org/release/1164ff03-5fb0-4b53-b708-3b0e3466edf1')) as v(b,s);
alter table works add column if not exists release_id uuid,add column if not exists album text,add column if not exists year text;
create table if not exists music_cache(key text primary key, items jsonb not null, expires timestamptz not null default now()+interval '24 hours');
create table if not exists art_cache(release_id uuid primary key, image bytea, expires timestamptz not null default now()+interval '24 hours');
alter table members add column if not exists bio text default '',add column if not exists suspended boolean not null default false,
 add column if not exists verified boolean not null default false;
alter table feedback add column if not exists hidden boolean not null default false;
alter table feedback drop constraint if exists feedback_member_fkey,
 add constraint feedback_member_fkey foreign key(member) references members on delete cascade;
alter table stories drop constraint if exists stories_author_fkey,
 add constraint stories_author_fkey foreign key(author) references members on delete cascade,
 drop constraint if exists stories_editor_fkey,add constraint stories_editor_fkey foreign key(editor) references members on delete set null,
 drop constraint if exists stories_status_check,add constraint stories_status_check check(status in ('pending','published','rejected','hidden','draft')),
 add column if not exists version int not null default 1;
create table if not exists decisions(
 id serial primary key,story int references stories on delete cascade,editor int references members on delete set null,
 action text not null, reason text not null,created timestamptz default now()
);
create table if not exists lists(
 id serial primary key, owner int references members on delete cascade, title text not null, created timestamptz default now(),unique(owner,title)
);
create table if not exists entries(
 list int references lists on delete cascade,work int references works on delete cascade,primary key(list,work)
);
create table if not exists follows(
 follower int references members on delete cascade,person int references members on delete cascade,check(follower<>person),primary key(follower,person)
);
create table if not exists reports(
 id serial primary key, author int references members on delete cascade,story int references stories on delete cascade,
 reviewer int,work int,reason text not null,created timestamptz default now(),
 admin int references members on delete set null,decision text,closed timestamptz,
 foreign key (reviewer,work) references feedback(member,work) on delete cascade,
 check ((story is not null)<>(reviewer is not null and work is not null))
);
create table if not exists mail_tokens(
 member int references members on delete cascade,purpose text not null,token text unique not null,
 expires timestamptz default now()+interval '30 minutes', primary key(member,purpose)
);
create index if not exists work_feedback on feedback(work);
create index if not exists work_stories on stories(work);

delete from art_cache where image is null and release_id='d520df6b-1266-31f8-a431-391ec6568894' and not exists(select from app_seeds where name='cover-group'); insert into app_seeds values('cover-group') on conflict do nothing;
create table if not exists fingerprints(work int primary key references works on delete cascade, frames jsonb not null);
alter table works add column if not exists audio_source text;
create table if not exists audd_slots(
  slot smallint primary key check(slot between 1 and 10),
  used_at timestamptz not null default '-infinity'
);
insert into audd_slots(slot) select generate_series(1,10) on conflict do nothing;
alter table works add column if not exists composer text,add column if not exists lyricist text,
 add column if not exists credits_checked timestamptz;
