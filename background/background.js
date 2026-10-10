/**
 * TTD AUTOFILL -- background.js (Service Worker)
 *
 * Provides real hardware-level mouse clicks via chrome.debugger
 * (Chrome DevTools Protocol - Input.dispatchMouseEvent).
 * This completely satisfies isTrusted === true checks on modern
 * protected web components like TTD custom dropdowns.
 */

'use strict';

let attachedTabId = null;

async function attachDebugger(tabId) {
  if (attachedTabId === tabId) return;
  if (attachedTabId !== null) {
    try {
      await chrome.debugger.detach({ tabId: attachedTabId });
    } catch (_) {}
    attachedTabId = null;
  }
  await chrome.debugger.attach({ tabId }, '1.3');
  attachedTabId = tabId;
}

async function detachDebugger() {
  if (attachedTabId !== null) {
    try {
      await chrome.debugger.detach({ tabId: attachedTabId });
    } catch (_) {}
    attachedTabId = null;
  }
}

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId === attachedTabId) {
    attachedTabId = null;
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'CDP_CLICK') {
    const tabId = sender.tab?.id || message.tabId;
    if (!tabId) {
      sendResponse({ success: false, error: 'No tabId found' });
      return true;
    }

    (async () => {
      try {
        await attachDebugger(tabId);
        const { x, y } = message;

        // Dispatch hardware-level mousePressed with isTrusted === true
        await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: Math.round(x),
          y: Math.round(y),
          button: 'left',
          buttons: 1,
          clickCount: 1,
        });

        // Natural click interval
        await new Promise(r => setTimeout(r, 40));

        // Dispatch mouseReleased
        await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: Math.round(x),
          y: Math.round(y),
          button: 'left',
          buttons: 0,
          clickCount: 1,
        });

        sendResponse({ success: true });
      } catch (err) {
        console.error('[TTD Autofill] CDP_CLICK failed:', err);
        sendResponse({ success: false, error: err.message });
      }
    })();

    return true;
  }

  if (message.action === 'CDP_DETACH') {
    detachDebugger().then(() => sendResponse({ success: true }));
    return true;
  }

  return false;
});
