import type { PickedElement } from '@/utils/types';
import { frameDelivery } from '@/utils/frame-capture';

export default defineBackground(() => {
  // Per-tab error badge + storing picked elements (content scripts don't know
  // their own tabId, so the relay happens here).
  browser.runtime.onMessage.addListener(
    (
      msg: {
        type?: string;
        payload?: unknown;
        errors?: number;
        element?: PickedElement;
        rect?: { x: number; y: number; w: number; h: number };
        dpr?: number;
      },
      sender
    ) => {
      if (sender.id !== browser.runtime.id) return;
      if (msg?.type === 'cg:frameCapture') {
        const delivery = frameDelivery(sender, browser.runtime.id, msg.payload);
        if (!delivery) return;
        // Never broadcast child diagnostics to other frames or return them as a reply.
        return browser.tabs.sendMessage(delivery.tabId, delivery.message, delivery.target)
          .then(() => true, () => false);
      }

      const tabId = sender.tab?.id;
      if (tabId == null || sender.frameId !== 0) return;

      if (msg?.type === 'cg:counts') {
        const n = msg.errors ?? 0;
        browser.action.setBadgeText({
          tabId,
          text: n > 0 ? String(Math.min(n, 99)) : '',
        });
        browser.action.setBadgeBackgroundColor({ tabId, color: '#dc2626' });
        browser.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
      }

      if (msg?.type === 'cg:picked' && msg.element) {
        browser.storage.session.set({ [`picked_${tabId}`]: msg.element });
      }

      // Region screenshot: the content script sends the selected rectangle
      // (CSS pixels); we capture the visible tab and crop it here, because
      // only the background can call captureVisibleTab.
      if (msg?.type === 'cg:captureRegion' && msg.rect) {
        const { rect } = msg;
        const dpr = msg.dpr || 1;
        return (async () => {
          try {
            const dataUrl = await browser.tabs.captureVisibleTab(sender.tab!.windowId!, {
              format: 'png',
            });
            const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
            const sx = Math.max(0, Math.round(rect.x * dpr));
            const sy = Math.max(0, Math.round(rect.y * dpr));
            const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(rect.w * dpr)));
            const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(rect.h * dpr)));
            const canvas = new OffscreenCanvas(sw, sh);
            canvas.getContext('2d')!.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
            const blob = await canvas.convertToBlob({ type: 'image/png' });
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            await browser.storage.session.set({
              [`shot_${tabId}`]: `data:image/png;base64,${btoa(binary)}`,
            });
            return true;
          } catch {
            return false;
          }
        })();
      }
    }
  );

  // Screenshots and drafts belong to one page, even if a tab is reused.
  function clearTab(tabId: number) {
    browser.storage.session.remove([
      `picked_${tabId}`, `shot_${tabId}`, `expectation_${tabId}`, `include_${tabId}`,
    ]).catch(() => {});
  }
  browser.tabs.onRemoved.addListener(clearTab);
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') clearTab(tabId);
  });

  // First-run onboarding: let the user catch a demo bug in 30 seconds.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      browser.tabs.create({ url: browser.runtime.getURL('/onboarding.html') });
    }
  });

  // Branded farewell page on uninstall. Chrome only accepts an http(s) URL
  // here (a local extension page is not allowed), so this points at the hosted
  // copy of site/uninstall.html. Change this URL to wherever you host it.
  browser.runtime
    .setUninstallURL('https://christophbarton1.github.io/Context-Finder/uninstall.html')
    .catch(() => {});
});
