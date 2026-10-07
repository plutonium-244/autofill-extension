/**
 * TTD AUTOFILL -- content.js (v7.1 -- Field-Based Detection Architecture)
 *
 * PRIVACY & SECURITY CERTIFICATION:
 * - This script NEVER makes any network request
 * - No fetch(), no XMLHttpRequest, no axios, no WebSocket
 * - Only interacts with the DOM of the current TTD page
 * - Receives pilgrim data from the extension popup via chrome.runtime.onMessage
 * - Zero data exfiltration; no external URLs accessed
 *
 * v7.1 FIELD-BASED ARCHITECTURE:
 * - Finds pilgrim rows by their specific input name attributes (fname, age, gender, photoIdType).
 * - Inherently excludes general details inputs — no section container detection needed.
 * - Works regardless of page layout order (General top/Pilgrim bottom, or vice versa, or same container).
 * - Defaults ID Proof to 'Aadhaar Card' when selecting options if not specified.
 * - Ultra-fast 3-Phase batch execution (<500ms) with zero concurrency collisions.
 */

'use strict';

/* =============================================================
   DROPDOWN TEXT MAPPINGS
============================================================= */
const GENDER_MAP = {
  'Female': 'Female',
  'Male': 'Male',
};

const ID_PROOF_MAP = {
  'Aadhaar Card': 'Aadhaar Card',
  'Passport': 'Passport',
};

/* =============================================================
   HIGH-SPEED POLLING & TIMING UTILITIES
============================================================= */

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitFor(finderFn, maxTimeoutMs = 300) {
  const startTime = Date.now();
  while (Date.now() - startTime < maxTimeoutMs) {
    const result = finderFn();
    if (result) return result;
    await sleep(10);
  }
  return null;
}

/* =============================================================
   REACT / ANGULAR INPUT FILL HELPER (With Attribute Unlocking)
============================================================= */
function fillInput(input, value) {
  if (!input || value === undefined || value === null || value === '') return;

  if (input.disabled) {
    input.removeAttribute('disabled');
  }

  input.focus();
  input.click();

  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  );
  if (nativeSetter && nativeSetter.set) {
    nativeSetter.set.call(input, value);
  } else {
    input.value = value;
  }

  ['input', 'change', 'blur'].forEach(evt => {
    input.dispatchEvent(new Event(evt, { bubbles: true, cancelable: true }));
  });
  input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));

  if (input.value !== value) {
    console.warn(`[TTD Autofill] Value mismatch. Expected "${value}", got "${input.value}"`);
  }
}

/* =============================================================
   DROPDOWN FILL HELPER (With React Fiber Hack)
============================================================= */
async function fillDropdown(triggerEl, targetText) {
  if (!triggerEl || !targetText) return false;

  const normTarget = targetText.trim().toLowerCase();

  // --- HACK: Bypass UI entirely by invoking React's internal onChange ---
  // TTD's frontend is built with React. Rather than simulating clicks and 
  // waiting for animations, we can directly set the value if we find the 
  // internal React Fiber node attached to the DOM element.
  const propsKey = Object.keys(triggerEl).find(
    k => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$") || k.startsWith("__reactProps$")
  );

  if (propsKey && triggerEl[propsKey]) {
    // Traverse to the closest node that has the onChange prop
    let node = triggerEl;
    let props = node[propsKey];

    // Sometimes the prop is higher up (e.g., wrapper div for the custom select)
    for (let depth = 0; depth < 3; depth++) {
      if (props && props.onChange) {
        // We must dispatch a synthetic React event
        const evt = {
          target: { value: targetText },
          currentTarget: { value: targetText },
          preventDefault: () => { },
          stopPropagation: () => { },
          persist: () => { },
          nativeEvent: new Event("change")
        };
        try {
          props.onChange(evt);

          // Nudge the native value setter just in case
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
          if (setter) setter.call(triggerEl, targetText);

          triggerEl.dispatchEvent(new Event("input", { bubbles: true }));
          triggerEl.dispatchEvent(new Event("change", { bubbles: true }));

          console.log(`[TTD Autofill] React-hacked dropdown to "${targetText}"`);
          return true; // Instant fill complete!
        } catch (e) {
          console.warn("[TTD Autofill] React hack failed, falling back to UI simulation", e);
        }
        break; // Found the prop but it failed, so break to fallback
      }
      node = node.parentElement;
      if (!node) break;
      const nextKey = Object.keys(node).find(k => k.startsWith("__reactProps$"));
      if (nextKey) props = node[nextKey];
    }
  }

  // --- FALLBACK: UI Simulation ---
  function isVisible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
  }

  function realClick(el) {
    el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    el.click();
  }

  function closeAnyOpen() {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true })
    );
    document.body.click();
  }

  /* ---- CASE 1: Native <select> ---- */
  if (triggerEl.tagName === 'SELECT') {
    const option = [...triggerEl.options].find(
      opt => opt.text.trim().toLowerCase() === normTarget || opt.value.toLowerCase() === normTarget
    );
    if (option) {
      triggerEl.value = option.value;
      triggerEl.dispatchEvent(new Event('change', { bubbles: true }));
      triggerEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }

  /* ---- Open the TTD custom dropdown trigger ---- */
  realClick(triggerEl);
  await sleep(20);

  const optionSelectors = [
    'li.floatingDropdown_listItem__tU_5x',
    'li[class*="floatingDropdown"]',
    'ul li', 'ol li',
    'mat-option', '.mat-option', '.mat-mdc-option',
    '.cdk-overlay-container li', '.cdk-overlay-container [role="option"]',
    '[role="option"]', '[role="listbox"] li',
    'li.p-dropdown-item', '.ng-option',
    'li[class*="option"]', 'li[class*="item"]',
    'div[class*="option"]', 'div[class*="item"]'
  ].join(', ');

  const findOptionFn = () => {
    const candidates = [...document.querySelectorAll(optionSelectors)];
    for (const el of candidates) {
      if (isVisible(el) && el.textContent.trim().toLowerCase() === normTarget) {
        return el;
      }
    }
    return null;
  };

  let match = await waitFor(findOptionFn, 140);

  if (!match) {
    realClick(triggerEl);
    await sleep(25);
    match = await waitFor(findOptionFn, 200);
  }

  if (match) {
    realClick(match);
    await sleep(15);
    return true;
  }

  /* ---- CASE 3: Universal text-scan fallback ---- */
  const allEls = [...document.querySelectorAll('*')];
  const textMatch = allEls.find(el => {
    if (el.childElementCount > 0) return false;
    if (el.textContent.trim().toLowerCase() !== normTarget) return false;
    return isVisible(el);
  });

  if (textMatch) {
    realClick(textMatch);
    await sleep(15);
    return true;
  }

  closeAnyOpen();
  await sleep(20);
  console.warn('[TTD Autofill] No visible option found for "' + targetText + '"');
  return false;
}

/* =============================================================
   PILGRIM ROW DETECTION — FIELD-BASED (Primary)
   Finds pilgrim rows by their specific input name attributes.
   This inherently excludes general details inputs (email, city, etc.)
   because they use completely different name attributes.
============================================================= */
function findPilgrimRowsByFieldNames() {
  // Find all pilgrim name inputs (arjita seva uses fname, virtual seva uses name)
  let nameInputs = [...document.querySelectorAll('input[name="fname" i]')];
  if (nameInputs.length === 0) {
    nameInputs = [...document.querySelectorAll('input[name="name" i]')];
  }

  if (nameInputs.length === 0) return null; // Signal to use fallback

  // Gather arrays of the other inputs by their expected names
  const ageInputs = [...document.querySelectorAll('input[name="age" i]')];
  const genderInputs = [...document.querySelectorAll('input[name="gender" i]')];

  let idProofInputs = [...document.querySelectorAll('input[name="photoIdType" i]')];
  if (idProofInputs.length === 0) {
    idProofInputs = [...document.querySelectorAll('input[name="idType" i]')];
  }

  let idNumberInputs = [...document.querySelectorAll('input[name="idProofNumber" i]')];
  if (idNumberInputs.length === 0) {
    idNumberInputs = [...document.querySelectorAll('input[name="idNumber" i]')];
  }

  console.log(`[TTD Autofill] Field-based detection found ${nameInputs.length} pilgrim row(s).`);

  return nameInputs.map((nameInput, index) => {
    // Determine a rowId for fallback use in Phase 3 just in case
    const rowId = nameInput.getAttribute('id') ?? String(index);
    return {
      rowId,
      nameInput,
      // Zip by index (this handles pages where IDs don't match or don't exist)
      ageInput: ageInputs[index],
      genderTrigger: genderInputs[index],
      idProofTrigger: idProofInputs[index],
      idNumberInput: idNumberInputs[index] // Pre-cache this if found
    };
  });
}

/* =============================================================
   PILGRIM ROW DETECTION — FLOATING-INPUT FALLBACK
   Used only when name="fname" inputs are not found on the page.
============================================================= */
function findPilgrimRowsByIdGroupsFallback() {
  const inputs = [...document.querySelectorAll('input.floating-input')];
  if (inputs.length === 0) return [];

  const groups = {};
  for (const input of inputs) {
    const rowId = input.getAttribute('id') ?? '0';
    if (!groups[rowId]) groups[rowId] = [];
    groups[rowId].push(input);
  }

  console.log(`[TTD Autofill] Fallback detection: grouped ${inputs.length} floating-inputs into ${Object.keys(groups).length} row(s).`);

  return Object.entries(groups)
    .sort(([a], [b]) => parseInt(a) - parseInt(b))
    .map(([, els]) => els);
}

/* =============================================================
   MAIN FILL FUNCTION (v7.1 Field-Based 3-Phase Architecture)
============================================================= */
async function fillPilgrimRows(pilgrims) {
  const startTime = performance.now();
  const errors = [];
  let filled = 0;
  let rowDataList = [];

  /* --- PRIMARY: Field-based detection by name attributes --- */
  const fieldRows = findPilgrimRowsByFieldNames();

  if (fieldRows && fieldRows.length > 0) {
    const rowCount = Math.min(fieldRows.length, pilgrims.length);
    rowDataList = fieldRows.slice(0, rowCount).map((row, i) => ({
      index: i,
      rowId: row.rowId,
      nameInput: row.nameInput,
      ageInput: row.ageInput,
      genderTrigger: row.genderTrigger,
      idProofTrigger: row.idProofTrigger,
      pilgrim: pilgrims[i]
    }));
  } else {
    /* --- FALLBACK: floating-input grouping (legacy pages) --- */
    console.log('[TTD Autofill] No name="fname" inputs found. Using floating-input fallback.');
    const rows = findPilgrimRowsByIdGroupsFallback();
    if (rows.length === 0) {
      return { filled: 0, errors: ['No pilgrim input rows found. Are you on the Pilgrim Details page?'] };
    }

    const rowCount = Math.min(rows.length, pilgrims.length);
    for (let i = 0; i < rowCount; i++) {
      const rowInputs = rows[i];
      const rowId = rowInputs[0]?.getAttribute('id') ?? String(i);
      const textInputs = rowInputs.filter(el => !el.readOnly && el.type !== 'hidden');
      const readOnly = rowInputs.filter(el => el.readOnly);

      rowDataList.push({
        index: i,
        rowId: rowId,
        nameInput: document.querySelector(`input[name="fname"][id="${rowId}"]`) || textInputs[0] || null,
        ageInput: document.querySelector(`input[name="age"][id="${rowId}"]`) || textInputs[1] || null,
        genderTrigger: document.querySelector(`input[name="gender"][id="${rowId}"]`) || readOnly[0] || null,
        idProofTrigger: document.querySelector(`input[name="photoIdType"][id="${rowId}"]`) || readOnly[1] || null,
        pilgrim: pilgrims[i]
      });
    }
  }

  /* -------------------------------------------------------------
     PHASE 1: INSTANT BATCH TEXT FILL (Names & Ages)
  ------------------------------------------------------------- */
  for (const data of rowDataList) {
    try {
      if (data.nameInput) fillInput(data.nameInput, data.pilgrim.name);
      if (data.ageInput) fillInput(data.ageInput, String(data.pilgrim.age));
    } catch (err) {
      console.error(`[TTD Autofill] Phase 1 error (Row ${data.index + 1}):`, err);
    }
  }

  await sleep(15);

  /* -------------------------------------------------------------
     PHASE 2: ULTRA-FAST SEQUENTIAL DROPDOWN FILL (With Aadhaar Default)
  ------------------------------------------------------------- */
  for (const data of rowDataList) {
    try {
      if (data.genderTrigger && data.pilgrim.gender) {
        const genderText = GENDER_MAP[data.pilgrim.gender] || data.pilgrim.gender;
        await fillDropdown(data.genderTrigger, genderText);
      }

      if (data.idProofTrigger) {
        // Automatically default to 'Aadhaar Card' if idProof is unset or blank
        const idProofVal = data.pilgrim.idProof || 'Aadhaar Card';
        const idProofText = ID_PROOF_MAP[idProofVal] || idProofVal;
        await fillDropdown(data.idProofTrigger, idProofText);
      }
    } catch (err) {
      errors.push(`Row ${data.index + 1} dropdown error: ${err.message}`);
      console.error(`[TTD Autofill] Phase 2 error (Row ${data.index + 1}):`, err);
    }
  }

  /* -------------------------------------------------------------
     PHASE 3: INSTANT BATCH ID NUMBER FILL
  ------------------------------------------------------------- */
  for (const data of rowDataList) {
    try {
      let idNumberInput = data.idNumberInput;

      if (!idNumberInput) {
        idNumberInput = await waitFor(() => {
          // 1. Index-based lookup (solves dynamically added inputs on Virtual Seva)
          const allIdProof = [...document.querySelectorAll('input[name="idProofNumber" i]')];
          if (allIdProof[data.index]) return allIdProof[data.index];

          const allId = [...document.querySelectorAll('input[name="idNumber" i]')];
          if (allId[data.index]) return allId[data.index];

          // 2. ID-based fallback
          const byName = document.querySelector(`input[name="idProofNumber" i][id="${data.rowId}"]`) ||
            document.querySelector(`input[name*="number" i][id="${data.rowId}"]`);
          if (byName) return byName;

          // 3. Floating-input fallback
          const currentInputs = [...document.querySelectorAll(`input.floating-input[id="${data.rowId}"]`)];
          const textOnly = currentInputs.filter(el => !el.readOnly && el.type !== 'hidden');
          if (textOnly[2]) return textOnly[2];

          const lastInput = textOnly[textOnly.length - 1];
          if (lastInput && lastInput !== data.nameInput && lastInput !== data.ageInput) {
            return lastInput;
          }
          return null;
        }, 250);
      }

      if (idNumberInput) {
        fillInput(idNumberInput, data.pilgrim.idNumber);
        filled++;
      } else {
        errors.push(`Row ${data.index + 1}: ID Number input did not appear.`);
      }
    } catch (err) {
      errors.push(`Row ${data.index + 1} ID Number error: ${err.message}`);
      console.error(`[TTD Autofill] Phase 3 error (Row ${data.index + 1}):`, err);
    }
  }

  const duration = (performance.now() - startTime).toFixed(2);
  console.log(`[TTD Autofill] Successfully filled ${filled} pilgrim rows in lightning speed (${duration}ms)!`);
  return { filled, errors, duration };
}

/* =============================================================
   GENERAL / ADDRESS DETAILS FILL (Direct selector matching)
   Uses precise name/placeholder selectors that only match general
   detail fields — never matches pilgrim inputs (fname, age, etc.)
============================================================= */
async function fillGeneralDetails(details) {
  const selectors = {
    email: ['input[name*="mail" i]', 'input[type="email"]', 'input[placeholder*="mail" i]', 'input[formcontrolname*="email"]'],
    city: ['input[name*="city" i]', 'input[placeholder*="City" i]', 'input[formcontrolname*="city"]'],
    state: ['input[name*="state" i]', 'input[placeholder*="State" i]', 'input[formcontrolname*="state"]'],
    country: ['input[name*="country" i]', 'input[placeholder*="Country" i]', 'input[formcontrolname*="country"]'],
    pincode: ['input[name*="pin" i]', 'input[placeholder*="Pin" i]', 'input[placeholder*="pincode" i]', 'input[formcontrolname*="pin"]'],
    gothram: ['input[name*="gothra" i]', 'input[placeholder*="Gothra" i]', 'input[formcontrolname*="gothram"]'],
  };

  for (const [key, sels] of Object.entries(selectors)) {
    if (!details[key]) continue;
    for (const sel of sels) {
      try {
        const input = document.querySelector(sel);
        if (input) {
          fillInput(input, details[key]);
          break;
        }
      } catch (_) { }
    }
  }
}

/* =============================================================
   MESSAGE LISTENER
============================================================= */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action !== 'FILL_DETAILS') return false;

  const { pilgrims = [], generalDetails = {} } = message;

  (async () => {
    try {
      const { filled, errors } = await fillPilgrimRows(pilgrims);
      await fillGeneralDetails(generalDetails);

      if (errors.length > 0) {
        console.warn('[TTD Autofill] Errors during fill:', errors);
      }
      sendResponse({ success: true, filled, errors });
    } catch (err) {
      console.error('[TTD Autofill] Unexpected error:', err);
      sendResponse({ success: false, error: err.message });
    }
  })();

  return true;
});

console.log('[TTD Autofill] Content script loaded (v7.1 -- Field-Based Detection Architecture). Ready.');

/* =============================================================
   KEYBOARD SHORTCUT — AUTOFILL WITHOUT OPENING POPUP
   Reads shortcut config from chrome.storage.local (key: 'ttd_shortcut').
   Default: Alt+A. Configurable from Settings → Keyboard Shortcut tab.
============================================================= */

function normaliseKey(e) {
  // Build a canonical string like "Alt+Shift+A" from the event
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(key);
  return parts.join('+');
}

document.addEventListener('keydown', (e) => {
  // Ignore when user is typing inside an input / textarea / select
  const tag = (e.target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;

  chrome.storage.local.get(['ttd_shortcut', 'ttd_shortcut_enabled', 'ttd_pilgrims', 'ttd_general'], (res) => {
    const enabled = res.ttd_shortcut_enabled !== false; // default true
    if (!enabled) return;

    const savedShortcut = res.ttd_shortcut || 'Alt+A';
    const pressed = normaliseKey(e);

    if (pressed !== savedShortcut) return;

    // Prevent browser default (e.g. Alt+A might open browser menu)
    e.preventDefault();
    e.stopPropagation();

    const pilgrims = res.ttd_pilgrims || [];
    const general = res.ttd_general || {};

    if (pilgrims.length === 0 && Object.values(general).every(v => !v)) {
      showShortcutBanner('No pilgrim or address data saved in the extension yet.', 'error');
      return;
    }

    (async () => {
      try {
        showShortcutBanner('Autofilling…', 'info');
        const { filled, errors } = await fillPilgrimRows(pilgrims);
        await fillGeneralDetails(general);
        if (errors && errors.length > 0) {
          showShortcutBanner(`Filled ${filled} field(s) with ${errors.length} warning(s). Check console.`, 'warn');
        } else {
          showShortcutBanner(`Autofilled instantly via ${savedShortcut}!`, 'success');
        }
      } catch (err) {
        showShortcutBanner('Autofill error: ' + err.message, 'error');
      }
    })();
  });
}, true);

/* Small on-page banner so user gets feedback without opening the popup */
function showShortcutBanner(message, type = 'info') {
  let banner = document.getElementById('__ttd_shortcut_banner__');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = '__ttd_shortcut_banner__';
    Object.assign(banner.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 18px',
      borderRadius: '999px',
      fontSize: '14px',
      fontWeight: '700',
      fontFamily: 'system-ui, sans-serif',
      boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
      transition: 'opacity 0.4s',
      pointerEvents: 'none',
      color: '#fff',
    });
    document.body.appendChild(banner);
  }
  const colours = {
    success: '#2E7D32',
    error: '#B71C1C',
    warn: '#E65100',
    info: '#1565C0',
  };
  banner.style.background = colours[type] || colours.info;
  banner.style.opacity = '1';
  banner.textContent = message;
  clearTimeout(banner._t);
  banner._t = setTimeout(() => { banner.style.opacity = '0'; }, 2800);
}
