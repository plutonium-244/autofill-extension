// Theme Management
function applyTheme() {
  chrome.storage.local.get(['theme'], (result) => {
    const theme = result.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  });
}
document.getElementById('theme-toggle').addEventListener('click', () => {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
  const newTheme = currentTheme === 'light' ? 'dark' : 'light';
  chrome.storage.local.set({ theme: newTheme }, applyTheme);
});
applyTheme();

// Validation Logic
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

// Tab Navigation
document.querySelectorAll('.opt-nav-btn').forEach(btn => {
  if (btn.id === 'theme-toggle') return;
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.opt-nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.opt-tab-content').forEach(c => c.classList.remove('active'));
    e.target.classList.add('active');
    document.getElementById('tab-' + e.target.dataset.tab).classList.add('active');
  });
});

// ── In-UI notification helpers (replaces browser alert/confirm) ──────────────
function showOptToast(message, type = 'info') {
  let toastEl = document.getElementById('opt-toast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'opt-toast';
    toastEl.style.cssText = [
      'position:fixed', 'bottom:24px', 'right:24px', 'z-index:9999',
      'padding:12px 20px', 'border-radius:12px', 'font-size:0.95rem',
      'font-weight:600', 'max-width:420px', 'box-shadow:0 4px 20px rgba(0,0,0,0.25)',
      'transition:opacity 0.3s', 'pointer-events:none'
    ].join(';');
    document.body.appendChild(toastEl);
  }
  const colors = {
    success: { bg: '#2E7D32', text: '#fff' },
    error: { bg: '#B71C1C', text: '#fff' },
    info: { bg: '#37474F', text: '#fff' },
  };
  const c = colors[type] || colors.info;
  toastEl.style.background = c.bg;
  toastEl.style.color = c.text;
  toastEl.style.fontWeight = 'bold';
  toastEl.style.opacity = '1';
  toastEl.textContent = message;
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => { toastEl.style.opacity = '0'; }, 3000);
}

function showOptConfirm(message, onConfirm) {
  let overlay = document.getElementById('opt-confirm-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'opt-confirm-overlay';
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:10000',
      'background:rgba(0,0,0,0.45)', 'display:flex',
      'align-items:center', 'justify-content:center'
    ].join(';');
    overlay.innerHTML = `
      <div style="background:var(--m3-surface);border-radius:16px;padding:28px 32px;max-width:420px;width:90%;box-shadow:0 8px 32px rgba(0,0,0,0.3);">
        <p id="opt-confirm-msg" style="margin:0 0 24px;font-size:1rem;line-height:1.5;color:var(--m3-on-surface);"></p>
        <div style="display:flex;gap:12px;justify-content:flex-end;">
          <button id="opt-confirm-cancel" class="btn-secondary" style="width:auto;padding:8px 20px;">Cancel</button>
          <button id="opt-confirm-ok" class="btn-fill-all" style="width:auto;padding:8px 20px;margin:0;">Confirm</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
  }
  document.getElementById('opt-confirm-msg').textContent = message;
  overlay.style.display = 'flex';
  const cleanup = () => { overlay.style.display = 'none'; };
  document.getElementById('opt-confirm-ok').onclick = () => { cleanup(); onConfirm(); };
  document.getElementById('opt-confirm-cancel').onclick = cleanup;
}

// Vault Logic
const vaultList = document.getElementById('vault-list');
const vaultForm = document.getElementById('vault-form');
const vaultFormPanel = document.getElementById('vault-form-panel');
let editingPilgrimId = null;

function renderVault() {
  chrome.storage.local.get(['vaultPilgrims'], (res) => {
    const pilgrims = res.vaultPilgrims || [];
    vaultList.innerHTML = '';
    pilgrims.forEach(p => {
      const row = document.createElement('div');
      row.className = 'vault-row';
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.padding = '12px 16px';
      row.style.borderBottom = '1px solid var(--m3-outline-variant)';
      row.style.justifyContent = 'space-between';

      row.innerHTML = `
        <div style="flex: 1; display: flex; align-items: center; gap: 16px;">
          <div style="width: 40px; height: 40px; border-radius: 50%; background: var(--m3-surface-container-highest); display: flex; align-items: center; justify-content: center; font-size: 1.2rem; flex-shrink: 0;">
            ${p.gender === 'Male' ? '🧔🏻‍♂️' : (p.gender === 'Female' ? '👩🏻' : '👤')}
          </div>
          <div style="display: flex; flex-direction: column;">
            <div style="font-weight: 600; font-size: 1rem; color: var(--m3-on-surface);">${p.name}</div>
            <div style="font-size: 0.85rem; color: var(--m3-on-surface-variant); margin-top: 2px;">
              ${p.age} yrs • ${p.gender} <span style="margin: 0 4px; opacity: 0.5;">|</span> ${p.idProof}: ${p.idNumber}
            </div>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-shrink: 0;">
          <button type="button" class="btn btn-secondary btn-sm edit-btn" data-id="${p.id}" style="padding: 6px 12px; border-radius: var(--radius-pill);">Edit</button>
          <button type="button" class="btn btn-secondary btn-sm delete-btn" data-id="${p.id}" style="padding: 6px 12px; border-radius: var(--radius-pill); color: var(--m3-error); border-color: var(--m3-error);">Delete</button>
        </div>
      `;
      vaultList.appendChild(row);
    });

    document.querySelectorAll('.edit-btn').forEach(btn => {
      btn.addEventListener('click', () => editPilgrim(btn.dataset.id, pilgrims));
    });
    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', () => deletePilgrim(btn.dataset.id, pilgrims));
    });
  });
}

function openVaultPanel(pilgrim = null) {
  if (pilgrim) {
    editingPilgrimId = pilgrim.id;
    document.getElementById('vault-modal-title').textContent = 'Edit Pilgrim';
    document.getElementById('v-name').value = pilgrim.name;
    document.getElementById('v-age').value = pilgrim.age;
    document.getElementById('v-gender').value = pilgrim.gender;
    document.getElementById('v-idproof').value = pilgrim.idProof;
    document.getElementById('v-idnumber').value = pilgrim.idNumber;
  } else {
    editingPilgrimId = null;
    document.getElementById('vault-modal-title').textContent = 'Add Pilgrim';
    vaultForm.reset();
    document.getElementById('v-idproof').value = 'Aadhaar Card';
    document.getElementById('v-aadhaar-error-msg').style.display = 'none';
    document.getElementById('v-idnumber').classList.remove('error');
  }
  vaultFormPanel.style.display = 'block';
}

document.getElementById('vault-add-btn').addEventListener('click', () => openVaultPanel());
document.getElementById('vault-cancel-btn').addEventListener('click', () => { vaultFormPanel.style.display = 'none'; });

vaultForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const idProof = document.getElementById('v-idproof').value;
  const idNumber = document.getElementById('v-idnumber').value.trim();

  if (idProof === 'Aadhaar Card') {
    if (idNumber.length !== 12 || !/^\d{12}$/.test(idNumber) || !verhoeffCheck(idNumber)) {
      document.getElementById('v-aadhaar-error-msg').style.display = 'block';
      document.getElementById('v-idnumber').classList.add('error');
      return; // prevent save
    }
  }

  const pilgrim = {
    id: editingPilgrimId || Date.now().toString(),
    name: document.getElementById('v-name').value.trim(),
    age: document.getElementById('v-age').value.trim(),
    gender: document.getElementById('v-gender').value,
    idProof: idProof,
    idNumber: idNumber
  };

  chrome.storage.local.get(['vaultPilgrims'], (res) => {
    let pilgrims = res.vaultPilgrims || [];

    // Duplicate check by Aadhaar number
    const duplicate = pilgrims.find(p =>
      p.idNumber === idNumber && p.idProof === 'Aadhaar Card' && p.id !== editingPilgrimId
    );
    if (duplicate) {
      showOptToast(`"${duplicate.name}" already exists with this Aadhaar number.`, 'error');
      return;
    }

    if (editingPilgrimId) {
      pilgrims = pilgrims.map(p => p.id === editingPilgrimId ? pilgrim : p);
    } else {
      pilgrims.push(pilgrim);
    }
    chrome.storage.local.set({ vaultPilgrims: pilgrims }, () => {
      vaultFormPanel.style.display = 'none';
      renderVault();
      renderSets();
      showOptToast(
        editingPilgrimId ? `${pilgrim.name} updated successfully!` : `${pilgrim.name} added to Vault!`,
        'success'
      );
    });
  });
});

function editPilgrim(id, pilgrims) {
  const p = pilgrims.find(p => p.id === id);
  if (p) openVaultPanel(p);
}

function deletePilgrim(id, pilgrims) {
  const name = pilgrims.find(p => p.id === id)?.name || 'Pilgrim';
  showOptConfirm(`Delete "${name}" permanently?`, () => {
    const newPilgrims = pilgrims.filter(p => p.id !== id);
    chrome.storage.local.set({ vaultPilgrims: newPilgrims }, () => {
      renderVault();
      renderSets();
      showOptToast(`"${name}" removed from Vault.`, 'info');
    });
  });
}

// Sets Logic
const setsList = document.getElementById('sets-list');
const setsModal = document.getElementById('sets-modal');
const setsForm = document.getElementById('sets-form');
let editingSetId = null;

function renderSets() {
  chrome.storage.local.get(['vaultPilgrims', 'pilgrimSets'], (res) => {
    const pilgrims = res.vaultPilgrims || [];
    const sets = res.pilgrimSets || [];
    setsList.innerHTML = '';

    sets.forEach(s => {
      const card = document.createElement('div');
      card.className = 'set-card';
      const memberNames = s.pilgrimIds.map(id => {
        const p = pilgrims.find(p => p.id === id);
        return p ? p.name : 'Unknown';
      }).join(', ');

      card.innerHTML = `
        <div class="set-card-header">
          <div class="vault-card-title">${s.name}</div>
        </div>
        <div class="vault-card-details">
          Members: ${memberNames || 'None'}
        </div>
        <div class="set-card-actions">
          <button type="button" class="btn btn-secondary btn-sm s-edit-btn" data-id="${s.id}">Edit</button>
          <button type="button" class="btn btn-secondary btn-sm s-delete-btn" data-id="${s.id}">Delete</button>
        </div>
      `;
      setsList.appendChild(card);
    });

    document.querySelectorAll('.s-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => editSet(btn.dataset.id, sets, pilgrims));
    });
    document.querySelectorAll('.s-delete-btn').forEach(btn => {
      btn.addEventListener('click', () => deleteSet(btn.dataset.id, sets));
    });
  });
}

let currentSetPilgrims = []; // Store pilgrims globally for the slot generator

function generatePilgrimSlots(count, preselectedIds = []) {
  const container = document.getElementById('s-pilgrim-slots');
  const wrapper = document.getElementById('s-pilgrim-slots-container');
  container.innerHTML = '';

  if (count > 0) {
    wrapper.style.display = 'block';
    for (let i = 0; i < count; i++) {
      const select = document.createElement('select');
      select.className = 's-pilgrim-slot-select';
      select.required = true;
      select.style.cssText = 'width: 100%; padding: 12px; border-radius: var(--radius-sm); border: 1px solid var(--m3-outline); background: var(--m3-surface); color: var(--m3-on-surface); font-family: inherit; font-size: 1rem;';

      const defaultOpt = document.createElement('option');
      defaultOpt.value = '';
      defaultOpt.textContent = `Select Pilgrim for Slot ${i + 1}`;
      defaultOpt.disabled = true;
      defaultOpt.selected = true;
      select.appendChild(defaultOpt);

      currentSetPilgrims.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.name} (${p.age}y, ${p.gender}) - ${p.idProof}`;
        select.appendChild(opt);
      });

      if (preselectedIds[i]) {
        select.value = preselectedIds[i];
      }
      container.appendChild(select);
    }
  } else {
    wrapper.style.display = 'none';
  }
}

document.getElementById('s-num-pilgrims').addEventListener('change', (e) => {
  generatePilgrimSlots(parseInt(e.target.value) || 0);
});

function openSetsModal(set = null, pilgrims = []) {
  currentSetPilgrims = pilgrims;
  const numSelect = document.getElementById('s-num-pilgrims');
  const wrapper = document.getElementById('s-pilgrim-slots-container');
  document.getElementById('s-pilgrim-slots').innerHTML = '';

  if (pilgrims.length === 0) {
    showOptToast('No pilgrims in Vault. Add some first!', 'error');
    return;
  }

  if (set) {
    editingSetId = set.id;
    document.getElementById('s-name').value = set.name;
    numSelect.value = set.pilgrimIds.length.toString();
    generatePilgrimSlots(set.pilgrimIds.length, set.pilgrimIds);
  } else {
    editingSetId = null;
    setsForm.reset();
    wrapper.style.display = 'none';
  }
  setsModal.style.display = 'block';
}

document.getElementById('sets-add-btn').addEventListener('click', () => {
  chrome.storage.local.get(['vaultPilgrims'], (res) => {
    openSetsModal(null, res.vaultPilgrims || []);
  });
});
document.getElementById('sets-cancel-btn').addEventListener('click', () => { setsModal.style.display = 'none'; });

setsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const numPilgrims = parseInt(document.getElementById('s-num-pilgrims').value);
  if (!numPilgrims) {
    showOptToast('Please select the number of pilgrims.', 'error');
    return;
  }

  const slotSelects = Array.from(document.querySelectorAll('.s-pilgrim-slot-select'));
  if (slotSelects.length !== numPilgrims) return;

  const selectedIds = slotSelects.map(s => s.value);

  // Validate: no empty slots
  if (selectedIds.some(id => !id)) {
    showOptToast('Please select a pilgrim for every slot.', 'error');
    return;
  }

  // Check for duplicate pilgrims in slots
  const uniqueIds = new Set(selectedIds);
  if (uniqueIds.size !== selectedIds.length) {
    showOptToast('Each slot must have a unique pilgrim. Remove duplicates.', 'error');
    return;
  }

  const set = {
    id: editingSetId || 'set_' + Date.now().toString(),
    name: document.getElementById('s-name').value.trim(),
    pilgrimIds: selectedIds
  };

  chrome.storage.local.get(['pilgrimSets'], (res) => {
    let sets = res.pilgrimSets || [];
    if (editingSetId) {
      sets = sets.map(s => s.id === editingSetId ? set : s);
    } else {
      sets.push(set);
    }
    chrome.storage.local.set({ pilgrimSets: sets }, () => {
      setsModal.style.display = 'none';
      renderSets();
      showOptToast(
        editingSetId ? `Set "${set.name}" updated!` : `Set "${set.name}" created!`,
        'success'
      );
    });
  });
});

function editSet(id, sets, pilgrims) {
  const s = sets.find(s => s.id === id);
  if (s) openSetsModal(s, pilgrims);
}

function deleteSet(id, sets) {
  const setName = sets.find(s => s.id === id)?.name || 'Set';
  showOptConfirm(`Delete set "${setName}" permanently?`, () => {
    const newSets = sets.filter(s => s.id !== id);
    chrome.storage.local.set({ pilgrimSets: newSets }, () => {
      renderSets();
      showOptToast(`"${setName}" deleted.`, 'info');
    });
  });
}

// Vault idNumber input constraint
const vIdProofSelect = document.getElementById('v-idproof');
const vIdNumberInput = document.getElementById('v-idnumber');
vIdNumberInput.addEventListener('input', () => {
  if ((vIdProofSelect.value || 'Aadhaar Card') === 'Aadhaar Card') {
    let cleaned = vIdNumberInput.value.replace(/\D/g, '');
    if (cleaned.length > 12) cleaned = cleaned.slice(0, 12);
    if (vIdNumberInput.value !== cleaned) {
      vIdNumberInput.value = cleaned;
    }

    const errMsg = document.getElementById('v-aadhaar-error-msg');
    if (cleaned.length === 12) {
      if (!verhoeffCheck(cleaned)) {
        errMsg.style.display = 'block';
        vIdNumberInput.classList.add('error');
      } else {
        errMsg.style.display = 'none';
        vIdNumberInput.classList.remove('error');
      }
    } else {
      errMsg.style.display = 'none';
      vIdNumberInput.classList.remove('error');
    }
  } else {
    document.getElementById('v-aadhaar-error-msg').style.display = 'none';
  }
});
vIdProofSelect.addEventListener('change', () => {
  if (vIdProofSelect.value === 'Aadhaar Card') {
    vIdNumberInput.setAttribute('maxlength', '12');
    vIdNumberInput.setAttribute('inputmode', 'numeric');
    vIdNumberInput.value = vIdNumberInput.value.replace(/\D/g, '').slice(0, 12);
  } else {
    vIdNumberInput.setAttribute('maxlength', '30');
    vIdNumberInput.setAttribute('inputmode', 'text');
    document.getElementById('v-aadhaar-error-msg').style.display = 'none';
    vIdNumberInput.classList.remove('error');
  }
});

// Privacy & About Tab - Delete All
const btnDeleteAll = document.getElementById('btn-delete-all');
const inputDeleteConfirm = document.getElementById('input-delete-confirm');

btnDeleteAll.addEventListener('click', () => {
  const val = inputDeleteConfirm.value.trim();
  if (val !== 'DELETE') {
    showOptToast('Type DELETE in the input box to confirm.', 'error');
    return;
  }
  showOptConfirm('This will permanently erase ALL your data. This cannot be undone.', () => {
    chrome.storage.local.clear(() => {
      showOptToast('All data erased. Reloading…', 'info');
      setTimeout(() => window.location.reload(), 1500);
    });
  });
});

// ── Import / Export ──────────────────────────────────────────────────────────
const ALL_STORAGE_KEYS = ['vaultPilgrims', 'pilgrimSets', 'ttd_general', 'ttd_pilgrims', 'ttd_dark_mode', 'theme', 'ttd_shortcut', 'ttd_shortcut_enabled'];

document.getElementById('btn-export-data').addEventListener('click', () => {
  chrome.storage.local.get(ALL_STORAGE_KEYS, (data) => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ttd-autofill-backup-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showOptToast('Backup exported successfully! Save it somewhere safe.', 'success');
  });
});

document.getElementById('btn-import-data').addEventListener('click', () => {
  document.getElementById('import-file-input').click();
});

document.getElementById('import-file-input').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const statusEl = document.getElementById('import-status');
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const imported = JSON.parse(evt.target.result);

      chrome.storage.local.get(ALL_STORAGE_KEYS, (existing) => {
        // Merge vaultPilgrims – deduplicate by idNumber (Aadhaar)
        const existingPilgrims = existing.vaultPilgrims || [];
        const incomingPilgrims = imported.vaultPilgrims || [];
        const existingNumbers = new Set(existingPilgrims.map(p => p.idNumber));
        const newPilgrims = incomingPilgrims.filter(p => !existingNumbers.has(p.idNumber));
        const mergedPilgrims = [...existingPilgrims, ...newPilgrims];

        // Merge pilgrimSets – deduplicate by id
        const existingSets = existing.pilgrimSets || [];
        const incomingSets = imported.pilgrimSets || [];
        const existingSetIds = new Set(existingSets.map(s => s.id));
        const newSets = incomingSets.filter(s => !existingSetIds.has(s.id));
        const mergedSets = [...existingSets, ...newSets];

        const toSave = { vaultPilgrims: mergedPilgrims, pilgrimSets: mergedSets };
        if (imported.ttd_general) toSave.ttd_general = imported.ttd_general;
        if (imported.ttd_pilgrims) toSave.ttd_pilgrims = imported.ttd_pilgrims;
        if (imported.ttd_dark_mode !== undefined) toSave.ttd_dark_mode = imported.ttd_dark_mode;
        if (imported.theme) toSave.theme = imported.theme;

        chrome.storage.local.set(toSave, () => {
          showOptToast(`Import successful! Added ${newPilgrims.length} pilgrim(s) and ${newSets.length} set(s).`, 'success');
          statusEl.textContent = `Added ${newPilgrims.length} new pilgrim(s) and ${newSets.length} new set(s).`;
          statusEl.style.color = 'var(--m3-on-surface)';
          renderVault();
          renderSets();
        });
      });
    } catch (err) {
      showOptToast('❌ Import failed: Invalid or corrupt backup file.', 'error');
      statusEl.textContent = 'Import failed: Invalid backup file.';
      statusEl.style.color = 'var(--m3-error)';
    }
  };
  reader.readAsText(file);
  // Reset input so same file can be re-imported
  e.target.value = '';
});

// Init
renderVault();
renderSets();

// ── Keyboard Shortcut Settings ──────────────────────────────────────────────
const DEFAULT_SHORTCUT = 'Alt+A';

const recorderEl = document.getElementById('shortcut-recorder');
const hintEl = document.getElementById('shortcut-recorder-hint');
const enabledEl = document.getElementById('shortcut-enabled');
const clearBtn = document.getElementById('shortcut-clear-btn');

let recorderActive = false;

// Load saved state when the tab becomes visible
document.querySelector('[data-tab="shortcut"]').addEventListener('click', loadShortcutSettings);
loadShortcutSettings();

function loadShortcutSettings() {
  chrome.storage.local.get(['ttd_shortcut', 'ttd_shortcut_enabled'], (res) => {
    if (recorderEl) recorderEl.textContent = res.ttd_shortcut || DEFAULT_SHORTCUT;
    if (enabledEl) enabledEl.checked = res.ttd_shortcut_enabled !== false;
  });
}

function normaliseKeyForRecorder(e) {
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  // Skip if only a modifier key was pressed
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(key);
  return parts.length >= 2 ? parts.join('+') : null; // require at least 1 modifier + 1 key
}

if (recorderEl) {
  // Activate recording on click/focus
  recorderEl.addEventListener('click', () => {
    recorderActive = true;
    recorderEl.style.borderColor = 'var(--saffron-start)';
    recorderEl.style.boxShadow = '0 0 0 3px rgba(255,111,0,0.25)';
    hintEl.textContent = 'Listening… press your key combination now.';
    hintEl.style.color = 'var(--saffron-start)';
  });

  recorderEl.addEventListener('blur', () => {
    recorderActive = false;
    recorderEl.style.borderColor = '';
    recorderEl.style.boxShadow = '';
    hintEl.textContent = '';
  });

  document.addEventListener('keydown', (e) => {
    if (!recorderActive) return;
    e.preventDefault();
    e.stopPropagation();

    const combo = normaliseKeyForRecorder(e);
    if (!combo) {
      hintEl.textContent = 'Need at least one modifier key (Ctrl / Alt / Shift) + a letter or key.';
      hintEl.style.color = 'var(--m3-error)';
      return;
    }

    recorderEl.textContent = combo;
    chrome.storage.local.set({ ttd_shortcut: combo }, () => {
      hintEl.textContent = `Shortcut saved: ${combo}`;
      hintEl.style.color = '#2E7D32';
      recorderActive = false;
      recorderEl.style.borderColor = '#2E7D32';
      recorderEl.style.boxShadow = '0 0 0 3px rgba(46,125,50,0.2)';
      recorderEl.blur();
    });
  });
}

if (enabledEl) {
  enabledEl.addEventListener('change', () => {
    chrome.storage.local.set({ ttd_shortcut_enabled: enabledEl.checked }, () => {
      showOptToast(enabledEl.checked ? 'Shortcut enabled.' : 'Shortcut disabled.', enabledEl.checked ? 'success' : 'info');
    });
  });
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    chrome.storage.local.set({ ttd_shortcut: DEFAULT_SHORTCUT }, () => {
      if (recorderEl) recorderEl.textContent = DEFAULT_SHORTCUT;
      showOptToast(`Shortcut reset to default (${DEFAULT_SHORTCUT}).`, 'success');
    });
  });
}
