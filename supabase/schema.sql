-- Tray — Supabase Schema, RLS Policies, Storage Bucket & Realtime
-- Run this in your Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.tray_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('text', 'markdown', 'code', 'link', 'image', 'pdf', 'file')),
  title text,
  content text,
  language text,
  url text,
  url_meta jsonb,
  file_path text,
  file_name text,
  file_size bigint,
  mime_type text,
  tags text[] not null default '{}',
  pinned boolean not null default false,
  archived boolean not null default false,
  share_enabled boolean not null default false,
  share_token text,
  share_expires_at timestamptz,
  share_burn_after_view boolean not null default false,
  share_views integer not null default 0,
  share_burned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tray_items_user_inbox_idx
  on public.tray_items (user_id, archived, pinned desc, created_at desc);

create unique index if not exists tray_items_share_token_idx
  on public.tray_items (share_token)
  where share_token is not null;

create or replace function public.set_tray_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_tray_items_updated_at on public.tray_items;
create trigger trg_tray_items_updated_at
  before update on public.tray_items
  for each row execute function public.set_tray_updated_at();

-- Row Level Security
alter table public.tray_items enable row level security;

drop policy if exists "Users can view own tray items" on public.tray_items;
create policy "Users can view own tray items"
  on public.tray_items for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own tray items" on public.tray_items;
create policy "Users can insert own tray items"
  on public.tray_items for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own tray items" on public.tray_items;
create policy "Users can update own tray items"
  on public.tray_items for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own tray items" on public.tray_items;
create policy "Users can delete own tray items"
  on public.tray_items for delete
  using (auth.uid() = user_id);

-- Private Storage Bucket for images & files
insert into storage.buckets (id, name, public)
values ('tray-files', 'tray-files', false)
on conflict (id) do nothing;

drop policy if exists "Users can read own tray files" on storage.objects;
create policy "Users can read own tray files"
  on storage.objects for select
  using (
    bucket_id = 'tray-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can upload own tray files" on storage.objects;
create policy "Users can upload own tray files"
  on storage.objects for insert
  with check (
    bucket_id = 'tray-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can delete own tray files" on storage.objects;
create policy "Users can delete own tray files"
  on storage.objects for delete
  using (
    bucket_id = 'tray-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Enable Realtime for instant cross-device sync
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tray_items'
  ) then
    alter publication supabase_realtime add table public.tray_items;
  end if;
end $$;
