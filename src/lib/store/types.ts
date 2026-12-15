import type {
  CreateTextItemInput,
  ItemListFilter,
  PublicShareResponse,
  ShareConfigInput,
  TrayItem,
  UpdateItemInput,
} from '@/lib/types';

export interface FilePayload {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

export interface TrayStore {
  listItems(userId: string, filter?: ItemListFilter): Promise<TrayItem[]>;
  getItem(userId: string, id: string): Promise<TrayItem | null>;
  createTextItem(userId: string, input: CreateTextItemInput): Promise<TrayItem>;
  createFileItem(
    userId: string,
    file: { buffer: Buffer; fileName: string; mimeType: string; size: number },
    meta?: { title?: string | null; tags?: string[] }
  ): Promise<TrayItem>;
  updateItem(userId: string, id: string, input: UpdateItemInput): Promise<TrayItem | null>;
  deleteItem(userId: string, id: string): Promise<boolean>;
  updateShare(userId: string, id: string, input: ShareConfigInput): Promise<TrayItem | null>;
  readFile(userId: string, id: string): Promise<FilePayload | null>;
  getPublicShare(token: string, countView?: boolean): Promise<PublicShareResponse>;
  revealBurnShare(token: string, password?: string): Promise<PublicShareResponse>;
  readPublicShareFile(token: string, ticket?: string | null): Promise<FilePayload | null>;
}
