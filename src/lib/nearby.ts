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

const ADJECTIVES = ['Amber', 'Cobalt', 'Cedar', 'Ivory', 'Sage', 'Coral', 'Slate', 'Ochre'];
const ANIMALS = ['Fox', 'Owl', 'Lynx', 'Wren', 'Hare', 'Seal', 'Hawk', 'Deer'];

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

export function getOrCreateDeviceIdentity(): NearbyPeer {
  const device = detectDeviceLabel();
  if (typeof window === 'undefined') {
    return { id: 'server', name: `${device} · Tray`, device };
  }
  let id = sessionStorage.getItem('tray-peer-id');
  if (!id) {
    id = crypto.randomUUID().slice(0, 8);
    sessionStorage.setItem('tray-peer-id', id);
  }
  let name = localStorage.getItem('tray-device-name');
  if (!name) {
    const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
    const ani = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
    name = `${device} · ${adj} ${ani}`;
    localStorage.setItem('tray-device-name', name);
  }
  return { id, name, device };
}
