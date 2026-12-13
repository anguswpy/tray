import { randomBytes, randomUUID } from 'node:crypto';
import { computeExpiryIso, detectFileKind, detectTextKind, normalizeTags } from '@/lib/detect';
import { enrichUrlMeta } from '@/lib/link-preview';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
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

    if (error || !data) return null;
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

    if (error || !data) return null;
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

    if (input.enabled && shouldGen) {
      patch.share_token = makeShareToken();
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

    if (error || !data) return null;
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
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from('tray_items')
      .select('*')
      .eq('share_token', token)
      .eq('share_enabled', true)
      .maybeSingle();

    if (error || !data) return { status: 'not_found' };
    const item = mapRow(data as DbRow);

    if (isExpired(item.shareExpiresAt)) return { status: 'expired' };
    if (item.shareBurnedAt) return { status: 'burned' };

    if (item.shareBurnAfterView) {
      return {
        status: 'requires_reveal',
        preview: {
          kind: item.kind,
          title: item.title,
          fileName: item.fileName,
          fileSize: item.fileSize,
          shareExpiresAt: item.shareExpiresAt,
        },
      };
    }

    if (countView) {
      await admin
        .from('tray_items')
        .update({ share_views: item.shareViews + 1 })
        .eq('id', item.id);
    }

    return {
      status: 'ready',
      item: {
        id: item.id,
        kind: item.kind,
        title: item.title,
        content: item.content,
        language: item.language,
        url: item.url,
        urlMeta: item.urlMeta,
        fileName: item.fileName,
        fileSize: item.fileSize,
        mimeType: item.mimeType,
        shareExpiresAt: item.shareExpiresAt,
        shareBurnAfterView: item.shareBurnAfterView,
        shareViews: countView ? item.shareViews + 1 : item.shareViews,
        createdAt: item.createdAt,
      },
    };
  },

  async revealBurnShare(token: string): Promise<PublicShareResponse> {
    const admin = createSupabaseAdminClient();
    const now = new Date().toISOString();

    const { data: existingData } = await admin
      .from('tray_items')
      .select('*')
      .eq('share_token', token)
      .eq('share_enabled', true)
      .maybeSingle();

    if (!existingData) return { status: 'not_found' };
    const existing = mapRow(existingData as DbRow);
    if (isExpired(existing.shareExpiresAt)) return { status: 'expired' };
    if (existing.shareBurnedAt) return { status: 'burned' };

    const { data: updatedData, error } = await admin
      .from('tray_items')
      .update({
        share_burned_at: now,
        share_views: existing.shareViews + 1,
      })
      .eq('id', existing.id)
      .is('share_burned_at', null)
      .select('*')
      .maybeSingle();

    if (error || !updatedData) return { status: 'burned' };
    const item = mapRow(updatedData as DbRow);

    let downloadTicket: string | undefined;
    if (item.filePath) {
      downloadTicket = randomBytes(16).toString('hex');
      downloadTickets.set(downloadTicket, {
        token,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    }

    return {
      status: 'ready',
      downloadTicket,
      item: {
        id: item.id,
        kind: item.kind,
        title: item.title,
        content: item.content,
        language: item.language,
        url: item.url,
        urlMeta: item.urlMeta,
        fileName: item.fileName,
        fileSize: item.fileSize,
        mimeType: item.mimeType,
        shareExpiresAt: item.shareExpiresAt,
        shareBurnAfterView: item.shareBurnAfterView,
        shareViews: item.shareViews,
        createdAt: item.createdAt,
      },
    };
  },

  async readPublicShareFile(
    token: string,
    ticket?: string | null
  ): Promise<FilePayload | null> {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from('tray_items')
      .select('*')
      .eq('share_token', token)
      .eq('share_enabled', true)
      .maybeSingle();

    if (error || !data) return null;
    const item = mapRow(data as DbRow);
    if (!item.filePath || isExpired(item.shareExpiresAt)) return null;

    if (item.shareBurnAfterView) {
      if (!ticket) return null;
      const entry = downloadTickets.get(ticket);
      if (!entry || entry.token !== token || entry.expiresAt < Date.now()) {
        return null;
      }
    } else if (item.shareBurnedAt) {
      return null;
    }

    const { data: blob, error: dlError } = await admin.storage
      .from(BUCKET)
      .download(item.filePath);
    if (dlError || !blob) return null;

    const arrayBuffer = await blob.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: item.fileName || 'download',
      mimeType: item.mimeType || 'application/octet-stream',
    };
  },
};
