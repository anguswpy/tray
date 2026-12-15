import type { ShareExpiryOption } from './types';

export interface TrayPreferences {
  autoExpireDays: 'off' | '7' | '14' | '30';
  autoExpireAction: 'archive' | 'delete';
  defaultShareExpiry: ShareExpiryOption;
  defaultPinOnDrop: boolean;
}

export const DEFAULT_PREFS: TrayPreferences = {
  autoExpireDays: 'off',
  autoExpireAction: 'archive',
  defaultShareExpiry: '24h',
  defaultPinOnDrop: false,
};

const PREFS_KEY = 'tray-prefs';

export function loadPreferences(): TrayPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<TrayPreferences>;
    return {
      autoExpireDays:
        parsed.autoExpireDays === '7' ||
        parsed.autoExpireDays === '14' ||
        parsed.autoExpireDays === '30'
          ? parsed.autoExpireDays
          : 'off',
      autoExpireAction:
        parsed.autoExpireAction === 'delete' ? 'delete' : 'archive',
      defaultShareExpiry:
        parsed.defaultShareExpiry === '1h' ||
        parsed.defaultShareExpiry === '24h' ||
        parsed.defaultShareExpiry === '7d' ||
        parsed.defaultShareExpiry === 'never'
          ? parsed.defaultShareExpiry
          : '24h',
      defaultPinOnDrop: Boolean(parsed.defaultPinOnDrop),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: TrayPreferences): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
