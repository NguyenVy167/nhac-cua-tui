-- Chạy toàn bộ file này trong Supabase > SQL Editor. Chạy lại nhiều lần vẫn an toàn.

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  artist text not null default '',
  album text not null default '',
  path text not null unique,
  cover_path text,
  size bigint not null default 0,
  duration real not null default 0,
  favorite boolean not null default false,
  plays integer not null default 0,
  last_played timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table if not exists public.playlist_songs (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (playlist_id, song_id)
);

-- Quyền truy cập API (chỉ người đã đăng nhập)
grant select, insert, update, delete on public.songs, public.playlists, public.playlist_songs to authenticated;

-- Bảo mật theo dòng: ai chỉ thấy dữ liệu của người đó
alter table public.songs enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_songs enable row level security;

drop policy if exists "own songs" on public.songs;
create policy "own songs" on public.songs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own playlists" on public.playlists;
create policy "own playlists" on public.playlists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own playlist songs" on public.playlist_songs;
create policy "own playlist songs" on public.playlist_songs for all to authenticated
  using (exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = auth.uid()))
  with check (
    exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = auth.uid())
    and exists (select 1 from public.songs s where s.id = song_id and s.user_id = auth.uid())
  );

-- Kho file riêng tư, mỗi file tối đa 50MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('music', 'music', false, 52428800, array['audio/*', 'image/*'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Mỗi người chỉ đọc/ghi trong thư mục mang ID của mình
drop policy if exists "own music files" on storage.objects;
create policy "own music files" on storage.objects for all to authenticated
  using (bucket_id = 'music' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'music' and (storage.foldername(name))[1] = auth.uid()::text);
