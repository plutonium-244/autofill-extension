/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║     TTD AUTOFILL — popup.js (Monochrome + Accent Edition)    ║
 * ║                                                              ║
 * ║  PRIVACY & SECURITY CERTIFICATION:                           ║
 * ║  ✅ ALL data stored ONLY in chrome.storage.local             ║
 * ║  ✅ ZERO external network requests (no fetch, no XHR,        ║
 * ║     no axios, no WebSocket, no any external URL)             ║
 * ║  ✅ No data ever leaves the user's browser                   ║
 * ║  ✅ This file contains no networking code whatsoever         ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

'use strict';

/* ═══════════════════════════════════════════════════════════
   CONSTANTS
═══════════════════════════════════════════════════════════ */
const MAX_PILGRIMS = 6;
const STORAGE_KEY_PILGRIMS = 'ttd_pilgrims';
const STORAGE_KEY_GENERAL = 'ttd_general';

/* ═══════════════════════════════════════════════════════════
   STORAGE HELPERS
═══════════════════════════════════════════════════════════ */

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

function verhoeffCheck(digits) {
  let c = 0;
  const reversed = String(digits).split("").reverse();
  for (let i = 0; i < reversed.length; i++) {
    const digit = Number(reversed[i]);
    if (Number.isNaN(digit)) return false;
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][digit]];
  }
  return c === 0;
}

async function getPilgrims() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY_PILGRIMS], (result) => {
      resolve(result[STORAGE_KEY_PILGRIMS] || []);
    });
  });
}

async function savePilgrims(pilgrims) {
  const capped = pilgrims.slice(0, MAX_PILGRIMS);
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY_PILGRIMS]: capped }, resolve);
  });
}

async function getGeneralDetails() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY_GENERAL], (result) => {
      const stored = result[STORAGE_KEY_GENERAL] || {};
      if (stored.country === undefined || stored.country === '') {
        stored.country = 'India';
      }
      resolve(stored);
    });
  });
}

async function saveGeneralDetails(details) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY_GENERAL]: details }, resolve);
  });
}

/* ═══════════════════════════════════════════════════════════
   TOAST NOTIFICATION
═══════════════════════════════════════════════════════════ */
let toastTimeout = null;

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type}`;
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2800);
}

/* ═══════════════════════════════════════════════════════════
   VIEW MANAGEMENT
═══════════════════════════════════════════════════════════ */

function showView(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById(`view-${viewId}`);
  if (el) el.classList.add('active');
}

/* ═══════════════════════════════════════════════════════════
   PILGRIM CARD RENDERER (Pill-Shaped Rows + Male/Female Icons)
═══════════════════════════════════════════════════════════ */

function renderPilgrimList(pilgrims) {
  const list = document.getElementById('pilgrim-list');
  const emptyMsg = document.getElementById('no-pilgrims-msg');
  const badge = document.getElementById('pilgrim-count-badge');
  const addBtn = document.getElementById('btn-add-pilgrim');
  const maxBanner = document.getElementById('max-pilgrims-banner');
  const clearPilBtn = document.getElementById('btn-clear-pilgrims');

  badge.textContent = `${pilgrims.length} / ${MAX_PILGRIMS}`;
  list.innerHTML = '';

  if (pilgrims.length > 0) {
    clearPilBtn.classList.remove('hidden');
    emptyMsg.classList.add('hidden');
  } else {
    clearPilBtn.classList.add('hidden');
    emptyMsg.classList.remove('hidden');
  }

  if (pilgrims.length >= MAX_PILGRIMS) {
    addBtn.classList.add('hidden');
    maxBanner.classList.remove('hidden');
  } else {
    addBtn.classList.remove('hidden');
    maxBanner.classList.add('hidden');
  }

  pilgrims.forEach((pilgrim, index) => {
    // Replace initial avatar circles with Male/Female gender icons as requested
    const genderAvatarIcon = pilgrim.gender === 'Female' ? '👩🏻' : '🧔🏻‍♂️';

    const idShort = pilgrim.idNumber ? `****${pilgrim.idNumber.slice(-4)}` : '—';
    const idTypeCompact = (pilgrim.idProof || 'Aadhaar Card').replace(' Card', '');

    const card = document.createElement('div');
    card.className = 'pilgrim-card-pill';
    card.setAttribute('role', 'listitem');
    card.innerHTML = `
      <div class="pill-avatar" title="${escapeHtml(pilgrim.gender || 'Pilgrim')}">${genderAvatarIcon}</div>
      <div class="pill-info">
        <div class="pill-name">${escapeHtml(pilgrim.name)}</div>
        <div class="pill-summary">
          <span>Age: ${escapeHtml(String(pilgrim.age || '—'))}</span>
          <span class="dot-sep">•</span>
          <span>${escapeHtml(idTypeCompact)} ${idShort}</span>
        </div>
      </div>
      <div class="pill-actions">
        <button
          class="pill-action-btn edit"
          data-index="${index}"
          aria-label="Edit pilgrim ${escapeHtml(pilgrim.name)}"
          title="Edit">✏️</button>
        <button
          class="pill-action-btn delete"
          data-index="${index}"
          aria-label="Delete pilgrim ${escapeHtml(pilgrim.name)}"
          title="Delete">🗑️</button>
      </div>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('.pill-action-btn.edit').forEach(btn => {
    btn.addEventListener('click', () => openEditView(parseInt(btn.dataset.index)));
  });

  list.querySelectorAll('.pill-action-btn.delete').forEach(btn => {
    btn.addEventListener('click', () => deletePilgrim(parseInt(btn.dataset.index)));
  });
}

/* ═══════════════════════════════════════════════════════════
   ADD / EDIT PILGRIM VIEW
═══════════════════════════════════════════════════════════ */

let editingIndex = -1;

async function openEditView(index) {
  editingIndex = (index !== undefined) ? index : -1;

  const title = document.getElementById('add-edit-title');
  const btnText = document.getElementById('save-pilgrim-btn-text');
  const indicator = document.getElementById('pilgrim-slot-indicator');
  const pilgrims = await getPilgrims();

  indicator.textContent = `(${pilgrims.length}/${MAX_PILGRIMS} pilgrims)`;

  if (editingIndex === -1) {
    title.textContent = 'ADD PILGRIM';
    btnText.textContent = 'Add Pilgrim';
    clearPilgrimForm();
  } else {
    title.textContent = 'EDIT PILGRIM';
    btnText.textContent = 'Save Changes';
    prefillPilgrimForm(pilgrims[editingIndex]);
  }

  clearFormError('form-error');
  showView('add-edit');
}

function updateIdNumberConstraints() {
  const idProof = document.getElementById('input-id-proof')?.value || 'Aadhaar Card';
  const idInput = document.getElementById('input-id-number');
  if (!idInput) return;
  if (idProof === 'Aadhaar Card') {
    idInput.setAttribute('maxlength', '12');
    idInput.setAttribute('inputmode', 'numeric');
    idInput.setAttribute('placeholder', 'e.g. 12-digit Aadhaar Number');
    // Enforce 12-digit numeric constraint immediately if switching back to Aadhaar
    idInput.value = idInput.value.replace(/\D/g, '').slice(0, 12);
  } else {
    idInput.setAttribute('maxlength', '30');
    idInput.setAttribute('inputmode', 'text');
    idInput.setAttribute('placeholder', 'e.g. Passport Number');
  }
}

function clearPilgrimForm() {
  document.getElementById('input-name').value = '';
  document.getElementById('input-age').value = '';
  document.getElementById('input-gender').value = '';
  document.getElementById('input-id-proof').value = 'Aadhaar Card';
  document.getElementById('input-id-number').value = '';
  updateIdNumberConstraints();
  document.querySelectorAll('#form-pilgrim input, #form-pilgrim select')
    .forEach(el => el.classList.remove('error'));
}

function prefillPilgrimForm(pilgrim) {
  if (!pilgrim) return;
  document.getElementById('input-name').value = pilgrim.name || '';
  document.getElementById('input-age').value = pilgrim.age || '';
  document.getElementById('input-gender').value = pilgrim.gender || '';
  document.getElementById('input-id-proof').value = pilgrim.idProof || 'Aadhaar Card';
  document.getElementById('input-id-number').value = pilgrim.idNumber || '';
  updateIdNumberConstraints();
}

function validatePilgrimForm() {
  const name = document.getElementById('input-name').value.trim();
  const age = document.getElementById('input-age').value.trim();
  const gender = document.getElementById('input-gender').value;
  const idProof = document.getElementById('input-id-proof').value || 'Aadhaar Card';
  const idNumber = document.getElementById('input-id-number').value.trim();

  document.querySelectorAll('#form-pilgrim input, #form-pilgrim select')
    .forEach(el => el.classList.remove('error'));

  const errors = [];

  if (!name) {
    errors.push('Full Name is required.');
    document.getElementById('input-name').classList.add('error');
  }
  if (!age || isNaN(age) || parseInt(age) < 1 || parseInt(age) > 120) {
    errors.push('A valid age (1–120) is required.');
    document.getElementById('input-age').classList.add('error');
  }
  if (!gender) {
    errors.push('Gender selection is required.');
    document.getElementById('input-gender').classList.add('error');
  }
  if (!idNumber) {
    errors.push('ID Number is required.');
    document.getElementById('input-id-number').classList.add('error');
  } else if (idProof === 'Aadhaar Card') {
    if (idNumber.length !== 12 || !/^\d{12}$/.test(idNumber) || !verhoeffCheck(idNumber)) {
      document.getElementById('aadhaar-error-msg').style.display = 'block';
      document.getElementById('input-id-number').classList.add('error');
      errors.push('Please enter a valid Aadhaar number.');
    } else {
      document.getElementById('aadhaar-error-msg').style.display = 'none';
    }
  }

  if (errors.length > 0) {
    showFormError('form-error', errors[0]);
    return null;
  }

  return { name, age: parseInt(age), gender, idProof, idNumber };
}

async function handlePilgrimFormSubmit(e) {
  e.preventDefault();
  const data = validatePilgrimForm();
  if (!data) return;

  const pilgrims = await getPilgrims();

  if (editingIndex === -1) {
    if (pilgrims.length >= MAX_PILGRIMS) {
      showFormError('form-error', `Maximum limit of ${MAX_PILGRIMS} pilgrims reached.`);
      return;
    }
    // Duplicate Aadhaar check
    if (data.idProof === 'Aadhaar Card') {
      const dup = pilgrims.find(p => p.idNumber === data.idNumber && p.idProof === 'Aadhaar Card');
      if (dup) {
        showFormError('form-error', `"${dup.name}" is already added with this Aadhaar number.`);
        return;
      }
    }
    pilgrims.push(data);
    showToast('Pilgrim profile added!', 'success');
  } else {
    // Duplicate check on edit (exclude self)
    if (data.idProof === 'Aadhaar Card') {
      const dup = pilgrims.find((p, i) => i !== editingIndex && p.idNumber === data.idNumber && p.idProof === 'Aadhaar Card');
      if (dup) {
        showFormError('form-error', `"${dup.name}" is already added with this Aadhaar number.`);
        return;
      }
    }
    pilgrims[editingIndex] = data;
    showToast('Pilgrim profile updated!', 'success');
  }

  await savePilgrims(pilgrims);
  renderPilgrimList(pilgrims);
  showView('main');
}

async function deletePilgrim(index) {
  const pilgrims = await getPilgrims();
  const name = pilgrims[index]?.name || 'Pilgrim';
  pilgrims.splice(index, 1);
  await savePilgrims(pilgrims);
  renderPilgrimList(pilgrims);
  showToast(`"${name}" permanently removed.`, 'info');
}

async function clearAllPilgrims() {
  await savePilgrims([]);
  renderPilgrimList([]);
  showToast('All pilgrim data permanently erased!', 'info');
}

/* ═══════════════════════════════════════════════════════════
   GENERAL DETAILS FORM HANDLERS & CLEAR ALL
═══════════════════════════════════════════════════════════ */

async function loadGeneralDetailsForm() {
  const details = await getGeneralDetails();
  document.getElementById('input-email').value = details.email || '';
  document.getElementById('input-city').value = details.city || '';
  document.getElementById('input-state').value = details.state || '';
  document.getElementById('input-country').value = details.country || 'India';
  document.getElementById('input-pincode').value = details.pincode || '';
  document.getElementById('input-gothram').value = details.gothram || '';

  const hasData = Object.entries(details).some(([key, val]) => {
    if (!val || val.length === 0) return false;
    if (key === 'country' && val === 'India') return false;
    return true;
  });
  const clearGenBtn = document.getElementById('btn-clear-general');
  if (hasData) {
    clearGenBtn.classList.remove('hidden');
  } else {
    clearGenBtn.classList.add('hidden');
  }
}

async function handleGeneralFormSubmit(e) {
  e.preventDefault();
  const details = {
    email: document.getElementById('input-email').value.trim(),
    city: document.getElementById('input-city').value.trim(),
    state: document.getElementById('input-state').value.trim(),
    country: document.getElementById('input-country').value.trim(),
    pincode: document.getElementById('input-pincode').value.trim(),
    gothram: document.getElementById('input-gothram').value.trim(),
  };
  await saveGeneralDetails(details);
  showToast('General details saved to PC!', 'success');
  loadGeneralDetailsForm();
}

async function clearAllGeneralDetails() {
  await saveGeneralDetails({});
  await loadGeneralDetailsForm();
  showToast('General details permanently erased!', 'info');
}

/* ═══════════════════════════════════════════════════════════
   FILL ALL DETAILS
═══════════════════════════════════════════════════════════ */

async function handleFillAll() {
  const pilgrims = await getPilgrims();
  const generalDetails = await getGeneralDetails();

  if (pilgrims.length === 0 && Object.values(generalDetails).every(v => !v)) {
    showToast('No pilgrim or address data saved yet!', 'error');
    return;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    if (!tabs || tabs.length === 0) {
      showToast('No active tab found.', 'error');
      return;
    }
    const tab = tabs[0];

    if (!tab.url || !tab.url.includes('ttdevasthanams.ap.gov.in')) {
      showToast('Please open the TTD booking page first!', 'error');
      return;
    }

    const payload = {
      action: 'FILL_DETAILS',
      pilgrims,
      generalDetails,
    };

    const handleResponse = (response) => {
      if (chrome.runtime.lastError) {
        showToast('Error communicating with page. Please try again.', 'error');
        return false;
      }
      if (response && response.success) {
        showToast(`Autofilled instantly in sub-second speed!`, 'success');
        return true;
      } else if (response && response.error) {
        showToast(`Error: ${response.error}`, 'error');
      } else {
        showToast('Form section not found on this page.', 'error');
      }
      return true;
    };

    chrome.tabs.sendMessage(tab.id, payload, async (response) => {
      if (chrome.runtime.lastError) {
        console.warn('Content script disconnected. Auto-injecting script...', chrome.runtime.lastError.message);
        showToast('Connecting to page...', 'info');

        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content/content.js']
          });

          await new Promise(resolve => setTimeout(resolve, 350));

          chrome.tabs.sendMessage(tab.id, payload, (retryRes) => {
            handleResponse(retryRes);
          });
        } catch (injectionErr) {
          console.error('Auto-injection failed:', injectionErr);
          showToast('Could not attach to page. Please reload the TTD page.', 'error');
        }
      } else {
        handleResponse(response);
      }
    });
  });
}

/* ═══════════════════════════════════════════════════════════
   DARK MODE
═══════════════════════════════════════════════════════════ */

function initDarkMode() {
  chrome.storage.local.get(['ttd_dark_mode'], (result) => {
    if (result.ttd_dark_mode) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  });
}

function toggleDarkMode() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = isDark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next === 'dark' ? 'dark' : '');
  chrome.storage.local.set({ ttd_dark_mode: next === 'dark' });
  document.getElementById('btn-dark-mode').textContent = next === 'dark' ? '☀️' : '🌙';
}

/* ═══════════════════════════════════════════════════════════
   UTILITY HELPERS
═══════════════════════════════════════════════════════════ */

function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(String(str)));
  return div.innerHTML;
}

function showFormError(elementId, message) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
}

function clearFormError(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = '';
  el.classList.add('hidden');
}

/* ═══════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', async () => {
  initDarkMode();
  document.getElementById('btn-dark-mode').addEventListener('click', toggleDarkMode);

  // Options Page button
  const settingsBtn = document.getElementById('btn-open-settings');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      if (chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      } else {
        window.open(chrome.runtime.getURL('options/options.html'));
      }
    });
  }

  // Load from Vault / Sets logic
  const selectSet = document.getElementById('select-saved-set');
  const customBtn = document.getElementById('custom-set-dropdown-btn');
  const customList = document.getElementById('custom-set-dropdown-list');
  const customText = document.getElementById('custom-set-dropdown-text');

  if (selectSet && customBtn && customList) {
    // Populate the dropdown
    chrome.storage.local.get(['pilgrimSets'], (res) => {
      const sets = res.pilgrimSets || [];
      sets.forEach(s => {
        // Hidden select
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.name;
        selectSet.appendChild(opt);

        // Custom UI
        const li = document.createElement('li');
        li.className = 'dropdown-item';
        li.dataset.value = s.id;
        li.textContent = s.name;
        customList.appendChild(li);
      });
    });

    customBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      customList.classList.toggle('hidden');
    });

    document.addEventListener('click', () => {
      customList.classList.add('hidden');
    });

    customList.addEventListener('click', (e) => {
      if (e.target.classList.contains('dropdown-item')) {
        const val = e.target.dataset.value;
        const text = e.target.textContent;
        customText.textContent = text;
        selectSet.value = val;
        customList.classList.add('hidden');

        if (val) {
          const setId = val;
          chrome.storage.local.get(['pilgrimSets', 'vaultPilgrims'], async (res) => {
            const sets = res.pilgrimSets || [];
            const vault = res.vaultPilgrims || [];
            const targetSet = sets.find(s => s.id === setId);

            if (!targetSet) return;

            const setPilgrims = targetSet.pilgrimIds
              .map(id => vault.find(p => p.id === id))
              .filter(Boolean);

            if (setPilgrims.length === 0) {
              return showToast('Set is empty or pilgrims deleted.', 'error');
            }

            await savePilgrims(setPilgrims);
            renderPilgrimList(setPilgrims);
            showToast(`Loaded set: ${targetSet.name}`);
          });
        }
      }
    });
  }

  document.getElementById('btn-fill-all').addEventListener('click', handleFillAll);
  document.getElementById('btn-add-pilgrim').addEventListener('click', () => openEditView());
  document.getElementById('btn-add-saved').addEventListener('click', openSavedPilgrimsView);

  document.getElementById('btn-back-from-edit').addEventListener('click', async () => {
    const pilgrims = await getPilgrims();
    renderPilgrimList(pilgrims);
    showView('main');
  });

  document.getElementById('btn-back-from-saved').addEventListener('click', async () => {
    const pilgrims = await getPilgrims();
    renderPilgrimList(pilgrims);
    showView('main');
  });

  function openSavedPilgrimsView() {
    chrome.storage.local.get(['vaultPilgrims', 'pilgrims'], (res) => {
      const vault = res.vaultPilgrims || [];
      const current = res.pilgrims || [];
      const listContainer = document.getElementById('saved-pilgrims-list');
      listContainer.innerHTML = '';

      if (vault.length === 0) {
        listContainer.innerHTML = '<p class="opt-subtitle" style="padding:8px;margin:0;">No saved pilgrims in Vault.</p>';
      } else {
        vault.forEach(p => {
          const isAlreadyAdded = current.some(cp => cp.id === p.id || (cp.name === p.name && cp.idNumber === p.idNumber));
          const label = document.createElement('label');
          label.className = 'pilgrim-select-row';
          label.innerHTML = `
            <input type="checkbox" ${isAlreadyAdded ? 'checked disabled' : ''}>
            <div class="pilgrim-select-info">
              <span class="pilgrim-select-name">${p.name}</span>
              <span class="pilgrim-select-details">Age: ${p.age} • ${p.gender} • ${p.idProof}: ${p.idNumber}</span>
            </div>
            <div class="pilgrim-select-btn">${isAlreadyAdded ? 'Added' : 'Add'}</div>
          `;

          if (!isAlreadyAdded) {
            label.querySelector('input').addEventListener('change', async function () {
              if (this.checked) {
                const currentPilgrims = await getPilgrims();
                if (currentPilgrims.length >= MAX_PILGRIMS) {
                  showToast(`Maximum limit of ${MAX_PILGRIMS} reached.`, 'error');
                  this.checked = false;
                  return;
                }
                // Duplicate Aadhaar check
                if (p.idProof === 'Aadhaar Card') {
                  const dup = currentPilgrims.find(cp => cp.idNumber === p.idNumber && cp.idProof === 'Aadhaar Card');
                  if (dup) {
                    showToast(`"${dup.name}" already in list with this Aadhaar.`, 'error');
                    this.checked = false;
                    return;
                  }
                }
                currentPilgrims.push(p);
                await savePilgrims(currentPilgrims);
                label.querySelector('.pilgrim-select-btn').textContent = 'Added';
                this.disabled = true;
                showToast(`Added ${p.name} to current list!`, 'success');
              }
            });
          }

          listContainer.appendChild(label);
        });
      }
      showView('saved-list');
    });
  }

  document.getElementById('form-pilgrim').addEventListener('submit', handlePilgrimFormSubmit);
  document.getElementById('form-general').addEventListener('submit', handleGeneralFormSubmit);

  document.getElementById('btn-clear-pilgrims').addEventListener('click', clearAllPilgrims);
  document.getElementById('btn-clear-general').addEventListener('click', clearAllGeneralDetails);

  const idProofSelect = document.getElementById('input-id-proof');
  const idNumberInput = document.getElementById('input-id-number');
  if (idProofSelect && idNumberInput) {
    idProofSelect.addEventListener('change', updateIdNumberConstraints);
    idNumberInput.addEventListener('input', () => {
      if ((idProofSelect.value || 'Aadhaar Card') === 'Aadhaar Card') {
        let cleaned = idNumberInput.value.replace(/\D/g, '');
        if (cleaned.length > 12) cleaned = cleaned.slice(0, 12);
        if (idNumberInput.value !== cleaned) {
          idNumberInput.value = cleaned;
        }

        const errMsg = document.getElementById('aadhaar-error-msg');
        if (cleaned.length === 12) {
          if (!verhoeffCheck(cleaned)) {
            errMsg.style.display = 'block';
            idNumberInput.classList.add('error');
          } else {
            errMsg.style.display = 'none';
            idNumberInput.classList.remove('error');
          }
        } else {
          errMsg.style.display = 'none';
          idNumberInput.classList.remove('error');
        }
      } else {
        document.getElementById('aadhaar-error-msg').style.display = 'none';
      }
    });
    updateIdNumberConstraints();
  }

  const pilgrims = await getPilgrims();
  renderPilgrimList(pilgrims);
  await loadGeneralDetailsForm();
  showView('main');
});
