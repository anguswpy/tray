import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { computeExpiryIso, detectFileKind, detectTextKind, normalizeTags } from '@/lib/detect';
import { enrichUrlMeta } from '@/lib/link-preview';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type {
  CreateTextItemInput,
  ItemListFilter,
  PublicShareResponse,
  ShareConfigInput,
  TrayItem,
  UpdateItemInput,
} from '@/lib/types';
import type { FilePayload, TrayStore } from './types';

function createAnonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

const BUCKET = 'tray-files';

const globalForTickets = globalThis as unknown as {
  __traySbTickets?: Map<string, { token: string; expiresAt: number }>;
};

const downloadTickets: Map<string, { token: string; expiresAt: number }> =
  globalForTickets.__traySbTickets ?? (globalForTickets.__traySbTickets = new Map());

interface DbRow {
  id: string;
  user_id: string;
  kind: TrayItem['kind'];
  title: string | null;
  content: string | null;
  language: string | null;
  url: string | null;
  url_meta: TrayItem['urlMeta'];
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  tags: string[] | null;
  pinned: boolean;
  archived: boolean;
  share_enabled: boolean;
  share_token: string | null;
  share_expires_at: string | null;
  share_burn_after_view: boolean;
  share_views: number;
  share_burned_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: DbRow): TrayItem {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    title: row.title,
    content: row.content,
    language: row.language,
    url: row.url,
    urlMeta: row.url_meta,
    filePath: row.file_path,
    fileName: row.file_name,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    tags: row.tags ?? [],
    pinned: row.pinned,
    archived: row.archived,
    shareEnabled: row.share_enabled,
    shareToken: row.share_token,
    shareExpiresAt: row.share_expires_at,
    shareBurnAfterView: row.share_burn_after_view,
    shareViews: row.share_views,
    shareBurnedAt: row.share_burned_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function makeShareToken(): string {
  return randomBytes(8).toString('base64url').slice(0, 10);
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

export const supabaseStore: TrayStore = {
  async listItems(userId, filter?: ItemListFilter): Promise<TrayItem[]> {
    const supabase = await createSupabaseServerClient();
    const view = filter?.view ?? 'active';
    let query = supabase
      .from('tray_items')
      .select('*')
      .eq('user_id', userId)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false });

    if (view === 'archive') {
      query = query.eq('archived', true);
    } else if (view === 'shared') {
      query = query.eq('archived', false).eq('share_enabled', true);
    } else {
      query = query.eq('archived', false);
    }

    if (filter?.kind && filter.kind !== 'all') {
      query = query.eq('kind', filter.kind);
    }
    if (filter?.tag) {
      query = query.contains('tags', [filter.tag.toLowerCase()]);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    let items = (data as DbRow[]).map(mapRow);
    const q = filter?.q?.trim().toLowerCase();
    if (q) {
      items = items.filter((item) =>
        [item.title ?? '', item.content ?? '', item.fileName ?? '', item.url ?? '', ...item.tags]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    return items;
  },

  async getItem(userId, id: string): Promise<TrayItem | null> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('tray_items')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (error.code === '23505') throw new Error('Slug already in use');
      return null;
    }
    if (!data) return null;
    return mapRow(data as DbRow);
  },

  async createTextItem(userId, input: CreateTextItemInput): Promise<TrayItem> {
    const supabase = await createSupabaseServerClient();
    const detected = detectTextKind(input.content);

    let urlMeta = detected.urlMeta;
    let resolvedTitle = input.title?.trim() || detected.title;
    if (detected.kind === 'link' && detected.url && detected.urlMeta && !input.kind) {
      urlMeta = await enrichUrlMeta(detected.url, detected.urlMeta);
      if (!input.title?.trim() && urlMeta.title) {
        resolvedTitle = urlMeta.title;
      }
    }

    const { data, error } = await supabase
      .from('tray_items')
      .insert({
        user_id: userId,
        kind: input.kind ?? detected.kind,
        title: resolvedTitle,
        content: input.content,
        language: input.language ?? detected.language,
        url: detected.url,
        url_meta: urlMeta,
        tags: normalizeTags([...(input.tags ?? []), ...detected.extractedTags]),
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to create item');
    }
    return mapRow(data as DbRow);
  },

  async createFileItem(userId, file, meta): Promise<TrayItem> {
    const supabase = await createSupabaseServerClient();
    const id = randomUUID();
    const safeName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
    const filePath = `${userId}/${id}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(filePath, file.buffer, {
        contentType: file.mimeType || 'application/octet-stream',
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const kind = detectFileKind(file.mimeType, file.fileName);
    const { data, error } = await supabase
      .from('tray_items')
      .insert({
        id,
        user_id: userId,
        kind,
        title: meta?.title?.trim() || file.fileName,
        file_path: filePath,
        file_name: file.fileName,
        file_size: file.size,
        mime_type: file.mimeType || 'application/octet-stream',
        tags: normalizeTags(meta?.tags ?? []),
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to save file metadata');
    }
    return mapRow(data as DbRow);
  },

  async updateItem(userId, id: string, input: UpdateItemInput): Promise<TrayItem | null> {
    const supabase = await createSupabaseServerClient();
    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.content !== undefined) {
      patch.content = input.content;
      if (input.content) {
        const detected = detectTextKind(input.content);
        if (detected.kind === 'link' && detected.url && detected.urlMeta) {
          patch.url = detected.url;
          patch.url_meta = await enrichUrlMeta(detected.url, detected.urlMeta);
        }
      }
    }
    if (input.tags !== undefined) patch.tags = normalizeTags(input.tags);
    if (input.pinned !== undefined) patch.pinned = input.pinned;
    if (input.archived !== undefined) patch.archived = input.archived;
    if (input.language !== undefined) patch.language = input.language;

    const { data, error } = await supabase
      .from('tray_items')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') throw new Error('Slug already in use');
      return null;
    }
    if (!data) return null;
    return mapRow(data as DbRow);
  },

  async deleteItem(userId, id: string): Promise<boolean> {
    const supabase = await createSupabaseServerClient();
    const existing = await this.getItem(userId, id);
    if (!existing) return false;

    if (existing.filePath) {
      await supabase.storage.from(BUCKET).remove([existing.filePath]);
    }

    const { error } = await supabase
      .from('tray_items')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    return !error;
  },

  async updateShare(userId, id: string, input: ShareConfigInput): Promise<TrayItem | null> {
    const supabase = await createSupabaseServerClient();
    const existing = await this.getItem(userId, id);
    if (!existing) return null;

    const shouldGen = input.enabled && (!existing.shareToken || input.regenerate);
    const patch: Record<string, unknown> = {
      share_enabled: input.enabled,
    };

    const slug = input.customSlug?.trim().toLowerCase();
    if (slug) {
      if (!/^[a-z0-9-]{3,32}$/.test(slug)) {
        throw new Error('Slug must be 3-32 lowercase letters, numbers, or hyphens');
      }
      patch.share_token = slug;
    } else if (input.enabled && shouldGen) {
      patch.share_token = makeShareToken();
    }
    if (input.password !== undefined) {
      if (input.password && input.password.trim()) {
        const salt = randomBytes(16).toString('hex');
        const hash = scryptSync(input.password.trim(), salt, 32).toString('hex');
        patch.share_password_hash = `${salt}:${hash}`;
      } else {
        patch.share_password_hash = null;
      }
    }
    if (input.expiresIn !== undefined) {
      patch.share_expires_at = computeExpiryIso(input.expiresIn);
    }
    if (input.burnAfterView !== undefined) {
      patch.share_burn_after_view = input.burnAfterView;
    }
    if (input.regenerate) {
      patch.share_burned_at = null;
      patch.share_views = 0;
    }

    const { data, error } = await supabase
      .from('tray_items')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') throw new Error('Slug already in use');
      return null;
    }
    if (!data) return null;
    return mapRow(data as DbRow);
  },

  async readFile(userId, id: string): Promise<FilePayload | null> {
    const item = await this.getItem(userId, id);
    if (!item || !item.filePath) return null;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from(BUCKET).download(item.filePath);
    if (error || !data) return null;

    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: item.fileName || 'download',
      mimeType: item.mimeType || 'application/octet-stream',
    };
  },

  async getPublicShare(token: string, countView = false): Promise<PublicShareResponse> {
    const anon = createAnonClient();
    const { data, error } = await anon.rpc('get_public_tray_share', {
      p_token: token,
      p_count_view: countView,
    });
    if (error || !data) return { status: 'not_found' };
    return data as PublicShareResponse;
  },

  async revealBurnShare(token: string, _password?: string): Promise<PublicShareResponse> {
    const anon = createAnonClient();
    const { data, error } = await anon.rpc('reveal_burn_tray_share', {
      p_token: token,
    });
    if (error || !data) return { status: 'not_found' };

    const result = data as PublicShareResponse & { hasFile?: boolean };
    let downloadTicket: string | undefined;
    if (result.status === 'ready' && result.hasFile) {
      downloadTicket = randomBytes(16).toString('hex');
      downloadTickets.set(downloadTicket, {
        token,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    }

    return {
      status: result.status,
      item: result.item,
      preview: result.preview,
      downloadTicket,
    };
  },

  async readPublicShareFile(
    token: string,
    ticket?: string | null
  ): Promise<FilePayload | null> {
    const anon = createAnonClient();
    let allowRecentlyBurned = false;
    if (ticket) {
      const entry = downloadTickets.get(ticket);
      if (entry && entry.token === token && entry.expiresAt >= Date.now()) {
        allowRecentlyBurned = true;
      }
    }

    const { data: meta, error } = await anon.rpc('get_public_tray_file_meta', {
      p_token: token,
      p_allow_recently_burned: allowRecentlyBurned,
    });
    if (error || !meta) return null;

    const { filePath, fileName, mimeType } = meta as {
      filePath: string;
      fileName: string;
      mimeType: string;
    };

    const { data: blob, error: dlError } = await anon.storage
      .from(BUCKET)
      .download(filePath);
    if (dlError || !blob) return null;

    const arrayBuffer = await blob.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: fileName || 'download',
      mimeType: mimeType || 'application/octet-stream',
    };
  },
};
