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
  share_password_hash text,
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

drop policy if exists "Public can read shared tray files" on storage.objects;
create policy "Public can read shared tray files"
  on storage.objects for select
  using (
    bucket_id = 'tray-files'
    and exists (
      select 1 from public.tray_items t
      where t.file_path = storage.objects.name
        and t.share_enabled = true
        and (t.share_expires_at is null or t.share_expires_at > now())
        and (
          t.share_burned_at is null
          or t.share_burned_at > now() - interval '5 minutes'
        )
    )
  );

-- Keyless public share RPCs (no service role key required)
create or replace function public.get_public_tray_share(
  p_token text,
  p_count_view boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tray_items%rowtype;
  v_views integer;
begin
  select * into v_row
  from public.tray_items
  where share_token = p_token
    and share_enabled = true
  limit 1;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_row.share_expires_at is not null and v_row.share_expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;

  if v_row.share_burned_at is not null then
    return jsonb_build_object('status', 'burned');
  end if;

  if v_row.share_burn_after_view then
    return jsonb_build_object(
      'status', 'requires_reveal',
      'preview', jsonb_build_object(
        'kind', v_row.kind,
        'title', v_row.title,
        'fileName', v_row.file_name,
        'fileSize', v_row.file_size,
        'shareExpiresAt', v_row.share_expires_at
      )
    );
  end if;

  v_views := v_row.share_views;
  if p_count_view then
    update public.tray_items
    set share_views = share_views + 1
    where id = v_row.id
    returning share_views into v_views;
  end if;

  return jsonb_build_object(
    'status', 'ready',
    'item', jsonb_build_object(
      'id', v_row.id,
      'kind', v_row.kind,
      'title', v_row.title,
      'content', v_row.content,
      'language', v_row.language,
      'url', v_row.url,
      'urlMeta', v_row.url_meta,
      'fileName', v_row.file_name,
      'fileSize', v_row.file_size,
      'mimeType', v_row.mime_type,
      'shareExpiresAt', v_row.share_expires_at,
      'shareBurnAfterView', v_row.share_burn_after_view,
      'shareViews', v_views,
      'createdAt', v_row.created_at
    )
  );
end;
$$;

create or replace function public.reveal_burn_tray_share(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tray_items%rowtype;
begin
  update public.tray_items
  set share_burned_at = now(),
      share_views = share_views + 1
  where share_token = p_token
    and share_enabled = true
    and share_burned_at is null
    and (share_expires_at is null or share_expires_at > now())
  returning * into v_row;

  if not found then
    select * into v_row
    from public.tray_items
    where share_token = p_token
      and share_enabled = true
    limit 1;

    if not found then
      return jsonb_build_object('status', 'not_found');
    elsif v_row.share_expires_at is not null and v_row.share_expires_at <= now() then
      return jsonb_build_object('status', 'expired');
    else
      return jsonb_build_object('status', 'burned');
    end if;
  end if;

  return jsonb_build_object(
    'status', 'ready',
    'hasFile', (v_row.file_path is not null),
    'item', jsonb_build_object(
      'id', v_row.id,
      'kind', v_row.kind,
      'title', v_row.title,
      'content', v_row.content,
      'language', v_row.language,
      'url', v_row.url,
      'urlMeta', v_row.url_meta,
      'fileName', v_row.file_name,
      'fileSize', v_row.file_size,
      'mimeType', v_row.mime_type,
      'shareExpiresAt', v_row.share_expires_at,
      'shareBurnAfterView', v_row.share_burn_after_view,
      'shareViews', v_row.share_views,
      'createdAt', v_row.created_at
    )
  );
end;
$$;

create or replace function public.get_public_tray_file_meta(
  p_token text,
  p_allow_recently_burned boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tray_items%rowtype;
begin
  select * into v_row
  from public.tray_items
  where share_token = p_token
    and share_enabled = true
    and file_path is not null
    and (share_expires_at is null or share_expires_at > now())
    and (
      share_burned_at is null
      or (p_allow_recently_burned and share_burned_at > now() - interval '5 minutes')
    )
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'filePath', v_row.file_path,
    'fileName', coalesce(v_row.file_name, 'download'),
    'mimeType', coalesce(v_row.mime_type, 'application/octet-stream')
  );
end;
$$;

grant execute on function public.get_public_tray_share(text, boolean) to anon, authenticated;
grant execute on function public.reveal_burn_tray_share(text) to anon, authenticated;
grant execute on function public.get_public_tray_file_meta(text, boolean) to anon, authenticated;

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
