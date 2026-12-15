export type ItemKind =
  | 'text'
  | 'markdown'
  | 'code'
  | 'link'
  | 'image'
  | 'pdf'
  | 'file';

export type ShareExpiryOption = '1h' | '24h' | '7d' | 'never';

export type ViewMode = 'active' | 'shared' | 'archive';

export interface UrlMeta {
  hostname: string;
  pathname: string;
  protocol: string;
  siteName?: string;
  title?: string;
  description?: string;
  image?: string;
  favicon?: string;
}

export interface TrayItem {
  id: string;
  userId: string;
  kind: ItemKind;
  title: string | null;
  content: string | null;
  language: string | null;
  url: string | null;
  urlMeta: UrlMeta | null;
  filePath: string | null;
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  shareEnabled: boolean;
  shareToken: string | null;
  shareExpiresAt: string | null;
  shareBurnAfterView: boolean;
  shareViews: number;
  shareBurnedAt: string | null;
  sharePasswordProtected?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PublicShareStatus =
  | 'ready'
  | 'requires_reveal'
  | 'requires_password'
  | 'burned'
  | 'expired'
  | 'not_found';

export interface PublicShareResponse {
  status: PublicShareStatus;
  item?: {
    id: string;
    kind: ItemKind;
    title: string | null;
    content: string | null;
    language: string | null;
    url: string | null;
    urlMeta: UrlMeta | null;
    fileName: string | null;
    fileSize: number | null;
    mimeType: string | null;
    shareExpiresAt: string | null;
    shareBurnAfterView: boolean;
    shareViews: number;
    createdAt: string;
  };
  preview?: {
    kind: ItemKind;
    title: string | null;
    fileName: string | null;
    fileSize: number | null;
    shareExpiresAt: string | null;
  };
  downloadTicket?: string;
}

export interface CreateTextItemInput {
  content: string;
  title?: string | null;
  tags?: string[];
  kind?: ItemKind;
  language?: string | null;
}

export interface UpdateItemInput {
  title?: string | null;
  content?: string | null;
  tags?: string[];
  pinned?: boolean;
  archived?: boolean;
  language?: string | null;
}

export interface ShareConfigInput {
  enabled: boolean;
  expiresIn?: ShareExpiryOption;
  burnAfterView?: boolean;
  regenerate?: boolean;
  password?: string | null;
  customSlug?: string | null;
}

export interface ItemListFilter {
  view?: ViewMode;
  q?: string;
  tag?: string;
  kind?: ItemKind | 'all';
}
