-- Additive migration: retain every existing tracks column and storage object for rollback.
create table if not exists public.track_audio_versions (
  id text primary key,
  track_id text not null references public.tracks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  source text not null check(source in ('legacy','icloud','upload')),
  relative_path text,
  storage_path text,
  track_version text not null default '',
  arrangement_version text not null default '',
  mix_version text not null default '',
  mastered_version text not null default '',
  timestamp_notes jsonb not null default '[]'::jsonb,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists track_audio_versions_parent_idx on public.track_audio_versions(track_id,updated_at desc);
alter table public.track_audio_versions enable row level security;
revoke all on public.track_audio_versions from anon;
grant select,insert,update,delete on public.track_audio_versions to authenticated;
create policy audio_version_owner_select on public.track_audio_versions for select to authenticated using (
  user_id=(select auth.uid()) and exists(select 1 from public.tracks t where t.id=track_id and t.user_id=(select auth.uid()))
);
create policy audio_version_owner_insert on public.track_audio_versions for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.tracks t where t.id=track_id and t.user_id=(select auth.uid()))
  and (storage_path is null or split_part(storage_path,'/',1)=user_id::text)
);
create policy audio_version_owner_update on public.track_audio_versions for update to authenticated using (
  user_id=(select auth.uid()) and exists(select 1 from public.tracks t where t.id=track_id and t.user_id=(select auth.uid()))
) with check (
  user_id=(select auth.uid()) and exists(select 1 from public.tracks t where t.id=track_id and t.user_id=(select auth.uid()))
  and (storage_path is null or split_part(storage_path,'/',1)=user_id::text)
);
create policy audio_version_owner_delete on public.track_audio_versions for delete to authenticated using (
  user_id=(select auth.uid()) and exists(select 1 from public.tracks t where t.id=track_id and t.user_id=(select auth.uid()))
);
insert into public.track_audio_versions(id,track_id,user_id,name,source,storage_path,track_version,arrangement_version,mix_version,mastered_version,timestamp_notes,created_at,updated_at)
select 'legacy:'||id,id,user_id,coalesce(nullif(audio_name,''),'Previous audio details'),'legacy',audio_path,
coalesce((regexp_match(audio_name,'(?:^|[ _-])v([0-9]+(?:\.[0-9]+)*)(?:[ _-]|\.[a-zA-Z]{2,5}$)','i'))[1],''),
arrangement_version,mix_version,mastered_version,timestamp_notes,created_at,updated_at
from public.tracks
where nullif(audio_path,'') is not null or nullif(audio_name,'') is not null
or arrangement_version<>'' or mix_version<>'' or mastered_version<>'' or timestamp_notes<>'[]'::jsonb
on conflict(id) do nothing;
