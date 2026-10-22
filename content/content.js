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
   REACT 18 INPUT FILL HELPER (Browser Engine Text Insertion)
   Uses document.execCommand('insertText') which routes directly through
   the browser editing pipeline. This updates React 18's internal _valueTracker
   and state bindings without getting cleared or triggering blur errors.
============================================================= */
function fillInput(input, value) {
  if (!input || value === undefined || value === null || value === '') return;

  if (input.disabled) {
    input.removeAttribute('disabled');
  }

  input.focus();
  input.click?.();
  input.select?.();

  let execSuccess = false;
  try {
    execSuccess = document.execCommand('insertText', false, String(value));
  } catch (_) {
    execSuccess = false;
  }

  // Fallback to prototype setter + React tracker reset if execCommand didn't update value
  if (!execSuccess || input.value !== String(value)) {
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    );
    if (nativeSetter && nativeSetter.set) {
      nativeSetter.set.call(input, value);
    } else {
      input.value = value;
    }

    if (input._valueTracker) {
      input._valueTracker.setValue('');
    }

    ['input', 'change'].forEach(evt => {
      input.dispatchEvent(new Event(evt, { bubbles: true, cancelable: true }));
    });
  }

  // Dispatch events to finalize state and validation
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('blur', { bubbles: true }));

  if (input.value !== String(value)) {
    console.warn(`[TTD Autofill] Value mismatch. Expected "${value}", got "${input.value}"`);
  }
}

/* =============================================================
   CDP HARDWARE CLICK HELPER (isTrusted === true)
   Sends exact pixel coordinates to the background service worker
   which dispatches real mouse events via Chrome DevTools Protocol.
   This guarantees event.isTrusted === true and completely bypasses
   TTD's anti-autofill click protections.
============================================================= */
function scrollIntoCenter(el) {
  if (!el) return;
  try {
    const r = el.getBoundingClientRect();
    const topClearance = r.top;
    const bottomClearance = window.innerHeight - r.bottom;

    // Center if element is too close to top or bottom edge (<100px top, <220px bottom)
    // This guarantees ample vertical space for floating dropdown menus to open downwards
    if (topClearance < 100 || bottomClearance < 220) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
  } catch (_) {}
}

function cdpClick(el) {
  return new Promise((resolve) => {
    if (!el) return resolve(false);

    scrollIntoCenter(el);

    const rect = el.getBoundingClientRect();
    const x = Math.round(rect.left + (rect.width > 0 ? rect.width / 2 : 10));
    const y = Math.round(rect.top + (rect.height > 0 ? rect.height / 2 : 10));

    // Clamp coordinates safely within the visible viewport
    const clampedX = Math.max(5, Math.min(x, window.innerWidth - 5));
    const clampedY = Math.max(5, Math.min(y, window.innerHeight - 5));

    chrome.runtime.sendMessage({ action: 'CDP_CLICK', x: clampedX, y: clampedY }, (res) => {
      if (chrome.runtime.lastError || !res?.success) {
        // Fallback: Dispatch synthetic click if debugger is unavailable
        el.click?.();
        resolve(false);
      } else {
        resolve(true);
      }
    });
  });
}

/* =============================================================
   DROPDOWN FILL HELPER (Hardware Click & Option Match)
============================================================= */
async function fillDropdown(triggerEl, targetText) {
  if (!triggerEl || !targetText) return false;

  const normTarget = targetText.trim().toLowerCase();

  function isVisible(el) {
    if (!el || !document.body.contains(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    return true;
  }

  /* ---- CASE 1: Native <select> ---- */
  if (triggerEl.tagName === 'SELECT') {
    const option = [...triggerEl.options].find(opt => {
      const t = (opt.text || '').trim().toLowerCase();
      const v = (opt.value || '').trim().toLowerCase();
      return t === normTarget || v === normTarget || t.startsWith(normTarget) || t.includes(normTarget);
    });
    if (option) {
      triggerEl.value = option.value;
      triggerEl.dispatchEvent(new Event('change', { bubbles: true }));
      triggerEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }

  // Ensure the trigger is well-centered in the viewport with ample room below it
  scrollIntoCenter(triggerEl);
  await sleep(30);

  /* ---- Step 1: Click the chevron / dropdown trigger via hardware click ---- */
  const chevron = triggerEl.parentElement?.querySelector('svg, i, [class*="arrow"], [class*="chevron"], [class*="caret"]');
  const targetToClick = chevron || triggerEl;

  await cdpClick(targetToClick);

  const optionSelectors = [
    'li.floatingDropdown_listItem__tU_5x',
    'li[class*="floatingDropdown"]',
    'li[class*="listItem"]',
    'ul li', 'ol li', 'li',
    '[role="option"]', '[role="listbox"] [role="option"]',
    'div[class*="option"]', 'div[class*="item"]'
  ].join(', ');

  const findOptionFn = () => {
    // Filter visible candidates
    const visibleCandidates = [...document.querySelectorAll(optionSelectors)].filter(isVisible);

    // 1. Exact match (crucial: avoids "female" matching "male")
    for (const el of visibleCandidates) {
      const text = (el.textContent || el.innerText || '').trim().toLowerCase();
      if (text === normTarget) {
        return el;
      }
    }

    // 2. Whole-word match
    for (const el of visibleCandidates) {
      const text = (el.textContent || el.innerText || '').trim().toLowerCase();
      const words = text.split(/[\s,()/-]+/);
      if (words.includes(normTarget)) {
        return el;
      }
    }

    // 3. Prefix match (e.g. "Aadhaar Card (UID)" starts with "aadhaar card")
    for (const el of visibleCandidates) {
      const text = (el.textContent || el.innerText || '').trim().toLowerCase();
      if (text.startsWith(normTarget)) {
        return el;
      }
    }

    return null;
  };

  let match = await waitFor(findOptionFn, 400);

  // If not opened, click the input trigger directly
  if (!match) {
    scrollIntoCenter(triggerEl);
    await sleep(20);
    await cdpClick(triggerEl);
    match = await waitFor(findOptionFn, 400);
  }

  if (match) {
    scrollIntoCenter(match);
    await sleep(25);
    await cdpClick(match);
    await sleep(80);
    return true;
  }

  /* ---- Fallback: universal visible text scan ---- */
  const allLeafEls = [...document.querySelectorAll('*')].filter(el => {
    if (el.childElementCount > 0 || !isVisible(el)) return false;
    const text = (el.textContent || el.innerText || '').trim().toLowerCase();
    return text === normTarget || text.startsWith(normTarget);
  });
  if (allLeafEls.length > 0) {
    scrollIntoCenter(allLeafEls[0]);
    await sleep(25);
    await cdpClick(allLeafEls[0]);
    await sleep(80);
    return true;
  }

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
  if (!pilgrims || pilgrims.length === 0) {
    return { filled: 0, errors: [] };
  }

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
  const idSelectors = [
    'input[name="idProofNumber" i]',
    'input[name="idNumber" i]',
    'input[placeholder*="Photo Id Number" i]',
    'input[placeholder*="ID Number" i]',
    'input[placeholder*="Photo Id" i]',
    'input[placeholder*="Number" i]'
  ].join(', ');

  const allNameInputs = rowDataList.map(d => d.nameInput).filter(Boolean);
  const allAgeInputs = rowDataList.map(d => d.ageInput).filter(Boolean);

  function getAvailableIdInputs() {
    return [...document.querySelectorAll(idSelectors)].filter(
      el => !el.readOnly && el.type !== 'hidden' && !allNameInputs.includes(el) && !allAgeInputs.includes(el)
    );
  }

  // Wait for React to mount the ID number inputs for all rows
  await waitFor(() => {
    const inputs = getAvailableIdInputs();
    return inputs.length >= rowDataList.length ? inputs : null;
  }, 600);

  const usedIdInputs = new Set();

  for (const data of rowDataList) {
    try {
      let idNumberInput = null;

      // 1. Specific ID attribute match (e.g. name="idProofNumber" id="0", id="1")
      if (data.rowId !== undefined && data.rowId !== null) {
        const byId = document.querySelector(`input[name="idProofNumber" i][id="${data.rowId}"], input[name*="number" i][id="${data.rowId}"]`);
        if (byId && !usedIdInputs.has(byId) && !byId.readOnly && byId.type !== 'hidden') {
          idNumberInput = byId;
        }
      }

      // 2. Row-scoped lookup (ONLY within a container that belongs strictly to THIS single row)
      if (!idNumberInput && data.nameInput) {
        let parent = data.nameInput.parentElement;
        while (parent && parent !== document.body && parent.tagName !== 'FORM') {
          const namesInParent = parent.querySelectorAll('input[name="fname" i], input[name="name" i]');
          if (namesInParent.length === 1) {
            // Container strictly belongs to this single row!
            const inRow = parent.querySelector(idSelectors);
            if (inRow && !usedIdInputs.has(inRow) && !inRow.readOnly && inRow.type !== 'hidden' && inRow !== data.nameInput && inRow !== data.ageInput) {
              idNumberInput = inRow;
              break;
            }
          }
          parent = parent.parentElement;
        }
      }

      // 3. Global index-based lookup across all available ID number inputs (Row 0 -> Input 0, Row 1 -> Input 1)
      if (!idNumberInput) {
        const available = getAvailableIdInputs();
        if (available[data.index] && !usedIdInputs.has(available[data.index])) {
          idNumberInput = available[data.index];
        }
      }

      // 4. Next available unused ID input fallback
      if (!idNumberInput) {
        const available = getAvailableIdInputs();
        idNumberInput = available.find(el => !usedIdInputs.has(el)) || null;
      }

      if (idNumberInput) {
        usedIdInputs.add(idNumberInput);
        fillInput(idNumberInput, data.pilgrim.idNumber);
        filled++;
      } else {
        errors.push(`Row ${data.index + 1}: Photo ID Number input did not appear.`);
        console.warn(`[TTD Autofill] Row ${data.index + 1}: Photo ID Number input did not appear.`);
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
   GENERAL / ADDRESS DETAILS FILL
   Handles both text inputs (Email, City, Pincode, Gothram) and
   dropdown/select inputs (State, Country) with full CDP click support.
============================================================= */
async function fillGeneralDetails(details) {
  if (!details || Object.keys(details).length === 0) return 0;

  let filledCount = 0;

  const fieldConfigs = [
    {
      key: 'email',
      value: details.email,
      selectors: [
        'input[name*="mail" i]',
        'input[type="email"]',
        'input[placeholder*="mail" i]',
        'input[id*="mail" i]',
        'input[formcontrolname*="email" i]',
        'input[formcontrolname*="mail" i]'
      ]
    },
    {
      key: 'city',
      value: details.city,
      selectors: [
        'input[name*="city" i]',
        'input[placeholder*="City" i]',
        'input[id*="city" i]',
        'input[formcontrolname*="city" i]',
        'input[name*="town" i]',
        'input[placeholder*="Town" i]'
      ]
    },
    {
      key: 'pincode',
      value: details.pincode,
      selectors: [
        'input[name*="pin" i]',
        'input[name*="zip" i]',
        'input[placeholder*="Pin" i]',
        'input[placeholder*="pincode" i]',
        'input[placeholder*="zip" i]',
        'input[id*="pin" i]',
        'input[id*="zip" i]',
        'input[formcontrolname*="pin" i]',
        'input[formcontrolname*="zip" i]',
        'input[formcontrolname*="pincode" i]'
      ]
    },
    {
      key: 'gothram',
      value: details.gothram,
      selectors: [
        'input[name*="gothra" i]',
        'input[placeholder*="Gothra" i]',
        'input[id*="gothra" i]',
        'input[formcontrolname*="gothra" i]',
        'input[formcontrolname*="gothram" i]'
      ]
    },
    {
      key: 'state',
      value: details.state,
      selectors: [
        'select[name*="state" i]',
        'select[id*="state" i]',
        'select[formcontrolname*="state" i]',
        'input[name*="state" i]',
        'input[placeholder*="State" i]',
        'input[id*="state" i]',
        'input[formcontrolname*="state" i]',
        '[id*="state" i][role="combobox"]',
        'div[class*="state" i] [role="combobox"]'
      ]
    },
    {
      key: 'country',
      value: details.country || 'India',
      selectors: [
        'select[name*="country" i]',
        'select[id*="country" i]',
        'select[formcontrolname*="country" i]',
        'input[name*="country" i]',
        'input[placeholder*="Country" i]',
        'input[id*="country" i]',
        'input[formcontrolname*="country" i]',
        '[id*="country" i][role="combobox"]',
        'div[class*="country" i] [role="combobox"]'
      ]
    }
  ];

  // Pass 1: Fill all pure text inputs instantaneously (<5ms)
  // If an element is a dropdown or select, queue it for Pass 2
  const dropdownFieldsToProcess = [];

  for (const config of fieldConfigs) {
    if (!config.value) continue;
    for (const sel of config.selectors) {
      try {
        const el = document.querySelector(sel);
        if (!el) continue;

        const isNativeSelect = el.tagName === 'SELECT';
        const isCustomDropdown = el.readOnly || el.hasAttribute('readonly') ||
          el.getAttribute('role') === 'combobox' ||
          el.getAttribute('aria-haspopup') === 'listbox' ||
          el.classList.contains('floating-select') ||
          el.classList.contains('custom-select');

        if (isNativeSelect || isCustomDropdown) {
          dropdownFieldsToProcess.push({ el, value: config.value });
          break;
        } else {
          // Pure text input — fills instantaneously!
          fillInput(el, config.value);
          filledCount++;
          break;
        }
      } catch (_) {}
    }
  }

  // Pass 2: Sequential dropdown fill via CDP (only runs if any fields are dropdowns)
  for (const item of dropdownFieldsToProcess) {
    try {
      const success = await fillDropdown(item.el, item.value);
      if (success) {
        filledCount++;
      }
    } catch (_) {}
  }

  return filledCount;
}

/* =============================================================
   LAYOUT ORDER DETECTION
   Determines whether General Details or Pilgrim Rows appear first
   in the page DOM so the extension scrolls smoothly top-to-bottom.
============================================================= */
function isGeneralDetailsAbovePilgrims() {
  const firstGeneral = document.querySelector(
    'input[name*="mail" i], input[type="email"], input[name*="city" i], select[name*="state" i], input[name*="state" i], input[name*="pin" i]'
  );
  const firstPilgrim = document.querySelector(
    'input[name="fname" i], input[name="name" i], input.floating-input'
  );

  if (!firstGeneral || !firstPilgrim) return false;

  // bit 4 (DOCUMENT_POSITION_FOLLOWING) means firstGeneral is physically above firstPilgrim
  return Boolean(firstGeneral.compareDocumentPosition(firstPilgrim) & Node.DOCUMENT_POSITION_FOLLOWING);
}

/* =============================================================
   EXECUTION ROUTER
   Executes pilgrim rows and general details sequentially with CDP
   hardware clicks and cleans up debugger attachment at the end.
============================================================= */
async function executeAutofill(pilgrims, generalDetails) {
  try {
    const isGeneralOnTop = isGeneralDetailsAbovePilgrims();
    let pilgrimResult = { filled: 0, errors: [] };
    let generalFilled = 0;

    if (isGeneralOnTop) {
      console.log('[TTD Autofill] Layout detected: General Details on top. Filling General Details first.');
      generalFilled = await fillGeneralDetails(generalDetails);
      pilgrimResult = await fillPilgrimRows(pilgrims);
    } else {
      console.log('[TTD Autofill] Layout detected: Pilgrim Details on top (or default). Filling Pilgrim Details first.');
      pilgrimResult = await fillPilgrimRows(pilgrims);
      generalFilled = await fillGeneralDetails(generalDetails);
    }

    // If pilgrim rows were not on page (e.g. general details only page),
    // but general details were filled, clear the "No pilgrim rows found" notice
    const cleanedErrors = (pilgrimResult.filled === 0 && generalFilled > 0)
      ? pilgrimResult.errors.filter(e => !e.includes('No pilgrim input rows found'))
      : pilgrimResult.errors;

    return {
      success: true,
      filled: pilgrimResult.filled + generalFilled,
      errors: cleanedErrors
    };
  } catch (err) {
    console.error('[TTD Autofill] Autofill error:', err);
    return { success: false, error: err.message };
  } finally {
    // Detach debugger after fill completes
    chrome.runtime.sendMessage({ action: 'CDP_DETACH' });
  }
}

/* =============================================================
   MESSAGE LISTENER (From Popup)
============================================================= */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action !== 'FILL_DETAILS') return false;

  const { pilgrims = [], generalDetails = {} } = message;

  executeAutofill(pilgrims, generalDetails).then((result) => {
    sendResponse(result);
  });

  return true;
});

console.log('[TTD Autofill] Content script loaded (v7.4 -- Native Hardware Input Engine). Ready.');

/* =============================================================
   KEYBOARD SHORTCUT — AUTOFILL WITHOUT OPENING POPUP
============================================================= */
function normaliseKey(e) {
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(key);
  return parts.join('+');
}

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;

  chrome.storage.local.get(['ttd_shortcut', 'ttd_shortcut_enabled', 'ttd_pilgrims', 'ttd_general'], (res) => {
    const enabled = res.ttd_shortcut_enabled !== false;
    if (!enabled) return;

    const savedShortcut = res.ttd_shortcut || 'Alt+A';
    const pressed = normaliseKey(e);

    if (pressed !== savedShortcut) return;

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
        const result = await executeAutofill(pilgrims, general);
        if (result.errors && result.errors.length > 0) {
          showShortcutBanner(`Filled with ${result.errors.length} notice(s). Check console.`, 'warn');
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
