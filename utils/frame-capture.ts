import type { Browser } from '@wxt-dev/browser';
import type { CaptureStore } from './types';

// Match the page hook's ring buffer. The MAIN-world messages come from
// untrusted page JavaScript, even when their source is the current window.
const MAX_ENTRIES = 50;
const MAX_FRAMES = 12;
const LEVELS = new Set(['error', 'warn', 'uncaught', 'unhandled promise']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clip(value: unknown, length: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, length) : undefined;
}

/** Rebuild the allowed shape without accepting arbitrary fields or a claimed origin. */
export function readCapture(value: unknown): CaptureStore | undefined {
  if (!isRecord(value)) return;
  const { errors, network } = value;
  if (!Array.isArray(errors) || !Array.isArray(network) ||
      errors.length > MAX_ENTRIES || network.length > MAX_ENTRIES) return;

  const store: CaptureStore = { errors: [], network: [] };
  for (const entry of errors) {
    if (!isRecord(entry) || typeof entry.level !== 'string' || !LEVELS.has(entry.level) ||
        typeof entry.message !== 'string' || typeof entry.time !== 'string') continue;
    store.errors.push({
      level: entry.level, message: entry.message.slice(0, 2000), time: entry.time.slice(0, 32),
    });
  }
  for (const entry of network) {
    if (!isRecord(entry) || typeof entry.time !== 'string') continue;
    const { status } = entry;
    if (typeof status !== 'number' || !Number.isInteger(status) ||
        (status !== 0 && (status < 100 || status > 599))) continue;
    store.network.push({
      status,
      time: entry.time.slice(0, 32),
      method: clip(entry.method, 24),
      url: clip(entry.url, 2048),
      statusText: clip(entry.statusText, 320),
      body: clip(entry.body, 400),
    });
  }
  return store;
}

function webUrl(url?: string) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  try { return new URL(url); } catch { return; }
}

export interface FrameSnapshot {
  frameId: number;
  host: string;
  topOrigin?: string;
  payload: CaptureStore;
}

/** Only browser-supplied sender metadata decides the tab, frame and host. */
export function frameDelivery(sender: Browser.runtime.MessageSender, extensionId: string, raw: unknown) {
  const tabId = sender.tab?.id;
  const frameId = sender.frameId;
  if (sender.id !== extensionId || tabId == null || !Number.isSafeInteger(tabId) || tabId < 0 ||
      frameId == null || !Number.isSafeInteger(frameId) || frameId <= 0 ||
      (sender.documentLifecycle && sender.documentLifecycle !== 'active')) return;
  const payload = readCapture(raw);
  if (!payload) return;
  const snapshot: FrameSnapshot = {
    frameId,
    host: webUrl(sender.origin ?? sender.url)?.host ?? '',
    topOrigin: webUrl(sender.tab?.url)?.origin,
    payload,
  };
  return { tabId, message: { type: 'cg:frameSnapshot', snapshot }, target: { frameId: 0 } };
}

/** Keep at most one snapshot per browser frame, even when a preview navigates. */
export function rememberFrame(
  frames: Map<number, FrameSnapshot>,
  snapshot: FrameSnapshot,
  topOrigin: string
): boolean {
  // The tab may have navigated between the two extension messages.
  if (snapshot.topOrigin && snapshot.topOrigin !== topOrigin) return false;
  frames.delete(snapshot.frameId);
  if (snapshot.payload.errors.length || snapshot.payload.network.length) {
    frames.set(snapshot.frameId, snapshot);
  }
  if (frames.size > MAX_FRAMES) {
    const oldest = frames.keys().next();
    if (!oldest.done) frames.delete(oldest.value);
  }
  return true;
}
