export interface NearbyPeer {
  id: string;
  name: string;
  device: string;
}

export interface IncomingNearbyOffer {
  fromId: string;
  fromName: string;
  kind: 'text' | 'file';
  title: string | null;
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  textContent?: string;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad|Macintosh/i.test(ua) && 'ontouchend' in document) return 'iPad';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Android/i.test(ua)) return 'Android';
  return 'Desktop';
}

export function detectBrowserLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent;
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Chrome\//i.test(ua) || /CriOS/i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Browser';
}

const CUSTOM_NAME_KEY = 'tray-device-name-custom';

export function setCustomDeviceName(name: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = name.trim();
  if (trimmed) {
    localStorage.setItem(CUSTOM_NAME_KEY, trimmed);
  }
}

export function clearCustomDeviceName(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CUSTOM_NAME_KEY);
}

export function getOrCreateDeviceIdentity(ip?: string | null): NearbyPeer {
  const device = detectDeviceLabel();
  if (typeof window === 'undefined') {
    return { id: 'server', name: `${device} · Tray`, device };
  }
  let id = sessionStorage.getItem('tray-peer-id');
  if (!id) {
    id = crypto.randomUUID().slice(0, 8);
    sessionStorage.setItem('tray-peer-id', id);
  }
  const custom = localStorage.getItem(CUSTOM_NAME_KEY);
  if (custom && custom.trim()) {
    return { id, name: custom.trim(), device };
  }
  const browser = detectBrowserLabel();
  const name = `${device} · ${browser}${ip ? ` (${ip})` : ''}`;
  return { id, name, device };
}
