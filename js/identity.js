/**
 * identity.js — Web Publik Gate V3
 * 
 * Flow:
 * 1. No credentials → gate create → createGuestSession(ign)
 * 2. Credentials ada → validateGuestSession
 *    a. Valid + IGN ada → tampil
 *    b. Valid + IGN kosong → gate fillIgn → updateIgnSelf
 *    c. Invalid → purge + gate create
 */

const STORAGE_UID = 'u_uid';
const STORAGE_TOKEN = 'umbrella_session_token';

window.myUID = '';
window.myIGN = '';

let gateMode = 'create';  // 'create' | 'fillIgn'

// ═══════════════════════════════════════════════════════════════
// UI Helpers
// ═══════════════════════════════════════════════════════════════
function updateIdentityUI() {
  const display = document.getElementById('current-ign-display');
  if (display) display.innerText = window.myIGN || 'Guest';
}

function showGateMessage(msg, type = 'error') {
  const el = document.getElementById('gateMessage');
  if (!el) return;
  el.innerText = msg;
  el.classList.remove('success');
  if (type === 'success') el.classList.add('success');
  el.classList.add('show');
}

function clearGateMessage() {
  const el = document.getElementById('gateMessage');
  if (!el) return;
  el.innerText = '';
  el.classList.remove('show', 'success');
}

// ═══════════════════════════════════════════════════════════════
// Sanitasi IGN (mirror backend)
// ═══════════════════════════════════════════════════════════════
function sanitizeIGN(raw) {
  if (!raw || typeof raw !== 'string') return { error: 'Nama tidak boleh kosong' };
  let value = raw.trim();
  value = value.replace(/[\u0000-\u001F\u007F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  value = value.replace(/^[=+\-@]+/, '');
  value = value.replace(/\s+/g, ' ').trim();
  
  const normalized = value.toLowerCase()
    .replace(/0/g, 'o').replace(/1|!|\|/g, 'i').replace(/3/g, 'e')
    .replace(/4|@/g, 'a').replace(/5|\$/g, 's').replace(/7/g, 't')
    .replace(/8/g, 'b').replace(/9/g, 'g').replace(/[^a-z]/g, '');
  if (/admin/.test(normalized)) return { error: 'Nama tidak boleh mengandung kata "admin"' };
  
  value = value.replace(/[<>"']/g, '');
  if (value.length > 15) value = value.substring(0, 15).trim();
  if (value === '') return { error: 'Nama tidak boleh kosong' };
  return { value: value };
}

// ═══════════════════════════════════════════════════════════════
// BACKWARD COMPAT — ensureGuestSession
// Dipakai oleh utils.js requireSession()
// Return { uid, token } kalau valid, null kalau gagal
// ═══════════════════════════════════════════════════════════════
let __ensureGuestSessionPromise = null;

async function ensureGuestSession() {
  // Kalau sudah ada promise yang jalan, return yang sama
  if (__ensureGuestSessionPromise) return __ensureGuestSessionPromise;
  
  __ensureGuestSessionPromise = (async () => {
    // Cek memory dulu (kalau initGate sudah selesai)
    if (window.myUID && window.myIGN) {
      const token = localStorage.getItem(STORAGE_TOKEN);
      if (token) return { uid: window.myUID, token };
    }
    
    // Cek credentials di localStorage
    const uid = localStorage.getItem(STORAGE_UID) || '';
    const token = localStorage.getItem(STORAGE_TOKEN) || '';
    
    if (!uid || !token) {
      // Tidak ada credentials — guest belum create session
      // Tunggu initGate selesai (dipanggil di DOMContentLoaded)
      // Kalau initGate belum jalan, return null (chat/mail akan handle error)
      return null;
    }
    
    // Validate session
    try {
      const data = await API.validateGuestSession(uid, token);
      
      if (!data.valid) {
        purgeUserLocalState(uid);
        return null;
      }
      
      window.myUID = uid;
      window.myIGN = data.ign || '';
      
      if (!window.myIGN) {
        // IGN kosong — tampilkan gate fillIgn
        openGate('fillIgn');
        return null;  // belum bisa chat/mail sampai IGN diisi
      }
      
      return { uid, token };
    } catch(e) {
      console.error('ensureGuestSession validate error:', e);
      return null;
    }
  })();
  
  // Reset promise setelah selesai (untuk retry berikutnya kalau gagal)
  const result = await __ensureGuestSessionPromise;
  if (!result) __ensureGuestSessionPromise = null;
  return result;
}

window.ensureGuestSession = ensureGuestSession;

// ═══════════════════════════════════════════════════════════════
// INIT GATE — 4 kasus
// ═══════════════════════════════════════════════════════════════
async function initGate() {
  const uid = localStorage.getItem(STORAGE_UID) || '';
  const token = localStorage.getItem(STORAGE_TOKEN) || '';
  
  // === KASUS 1: No credentials → create guest ===
  if (!uid || !token) {
    console.log('🆕 No credentials → gate create');
    openGate('create');
    return;
  }
  
  // === KASUS 2: Validate ===
  try {
    const data = await API.validateGuestSession(uid, token);
    
    if (!data.valid) {
      console.warn('⚠️ Session invalid:', data.reason);
      purgeUserLocalState(uid);
      openGate('create');
      return;
    }
    
    window.myUID = uid;
    window.myIGN = data.ign || '';
    
    // === KASUS 3: IGN ada → selesai ===
    if (window.myIGN) {
      console.log('✅ IGN ready:', window.myIGN);
      updateIdentityUI();
      return;
    }
    
    // === KASUS 4: IGN kosong → gate fillIgn ===
    console.log('⚠️ IGN kosong → gate fillIgn');
    openGate('fillIgn');
    
  } catch(e) {
    console.error('Validate error:', e.message);
    openGate('create');
  }
}

// ═══════════════════════════════════════════════════════════════
// OPEN GATE — 2 mode
// ═══════════════════════════════════════════════════════════════
function openGate(mode) {
  gateMode = mode || 'create';
  
  const headlineOverlay = document.getElementById('headlineOverlay');
  if (headlineOverlay && headlineOverlay.classList.contains('open')) {
    if (typeof closeHeadlinePopup === 'function') closeHeadlinePopup();
  }
  
  const gate = document.getElementById('gatekeeper');
  const input = document.getElementById('gate-input');
  const label = document.querySelector('.gate-label');
  const stage = document.getElementById('stage');
  if (!gate || !input) return;
  
  clearGateMessage();
  
  if (stage) {
    stage.classList.remove('gate-first', 'gate-edit-mode');
    if (mode === 'create') stage.classList.add('gate-first');
  }
  
  if (label) label.innerText = 'Masukan Nama Anda';
  input.value = window.myIGN || '';
  input.disabled = false;
  
  gate.classList.add('open');
  if (typeof updateButtons === 'function') updateButtons();
  
  if (input && window.innerWidth >= 768) {
    setTimeout(() => { input.focus(); input.select(); }, 300);
  }
}

// ═══════════════════════════════════════════════════════════════
// SAVE IDENTITY
// ═══════════════════════════════════════════════════════════════
async function saveIdentity() {
  const input = document.getElementById('gate-input');
  if (!input) return;
  
  clearGateMessage();
  
  const result = sanitizeIGN(input.value);
  if (result.error) {
    input.focus();
    input.style.color = '#ff6666';
    setTimeout(() => input.style.color = '', 800);
    showGateMessage(result.error);
    return;
  }
  
  const newIgn = result.value;
  
  // ═══════════════════════════════════════════════════════════
  // MODE create
  // ═══════════════════════════════════════════════════════════
  if (gateMode === 'create') {
    try {
      const ua = (navigator.userAgent || 'unknown').substring(0, 100);
      const data = await API.createGuestSession(ua, newIgn);
      
      if (data.status === 'success' && data.uid && data.sessionToken) {
        localStorage.setItem(STORAGE_UID, data.uid);
        localStorage.setItem(STORAGE_TOKEN, data.sessionToken);
        window.myUID = data.uid;
        window.myIGN = data.ign || newIgn;
        
        updateIdentityUI();
        closeGate(true);
        return;
      }
      
      if (data.status === 'rate_limited') {
        showGateMessage('Server sibuk. Coba lagi nanti.');
      } else {
        showGateMessage(data.message || 'Gagal membuat sesi');
      }
    } catch(e) {
      showGateMessage('Koneksi gagal. Coba lagi.');
    }
    return;
  }
  
  // ═══════════════════════════════════════════════════════════
  // MODE fillIgn (session ada, IGN kosong)
  // ═══════════════════════════════════════════════════════════
  if (gateMode === 'fillIgn') {
    const token = localStorage.getItem(STORAGE_TOKEN);
    if (!token) {
      showGateMessage('Sesi tidak ditemukan. Muat ulang.');
      return;
    }
    
    try {
      const data = await API.updateIgnSelf(token, newIgn);
      
      if (data.status === 'success') {
        window.myIGN = data.ign;
        updateIdentityUI();
        closeGate(true);
        return;
      }
      
      if (data.reason === 'ign_already_set') {
        showGateMessage('Nama sudah diatur. Memuat ulang...');
        setTimeout(() => location.reload(), 1500);
        return;
      }
      
      showGateMessage(data.message || 'Gagal menyimpan nama');
    } catch(e) {
      showGateMessage('Koneksi gagal. Coba lagi.');
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// CLOSE GATE
// ═══════════════════════════════════════════════════════════════
function closeGate(skipMenu = false) {
  const gate = document.getElementById('gatekeeper');
  const stage = document.getElementById('stage');
  if (!gate) return;
  
  console.log('🔓 closeGate called. myIGN:', window.myIGN, 'gateMode:', gateMode);
  
  // Safety: kalau IGN kosong, block
  if (!window.myIGN) {
    console.warn('⚠️ closeGate: myIGN kosong, blocked');
    const input = document.getElementById('gate-input');
    if (input) {
      input.focus();
      input.style.color = '#ff6666';
      setTimeout(() => input.style.color = '', 800);
    }
    return;
  }
  
  gate.classList.remove('open');
  clearGateMessage();
  
  const input = document.getElementById('gate-input');
  if (input) input.disabled = false;
  
  // ═══════════════════════════════════════════════════════════
  // CRITICAL: Remove gate-first & gate-edit-mode
  // ═══════════════════════════════════════════════════════════
  if (stage) {
    stage.classList.remove('gate-edit-mode', 'gate-first');
    console.log('🔓 stage classes after remove:', stage.className);
  } else {
    console.error('❌ stage not found!');
  }
  
  gateMode = 'create';
  if (typeof updateButtons === 'function') updateButtons();
  
  if (typeof initHeadlineDisplay === 'function') {
    setTimeout(() => initHeadlineDisplay(), 300);
  }
  
  setTimeout(() => {
    if (typeof window.loadNpc === 'function') window.loadNpc();
  }, 500);
}

// ═══════════════════════════════════════════════════════════════
// PURGE LOCAL STATE
// ═══════════════════════════════════════════════════════════════
function purgeUserLocalState(oldUid) {
  localStorage.removeItem('u_uid');
  localStorage.removeItem('u_ign');
  localStorage.removeItem('u_web_uid');
  localStorage.removeItem('u_class');
  localStorage.removeItem('u_ign_changed_at');
  localStorage.removeItem('umbrella_session_token');
  localStorage.removeItem('umbrella_member_session');
  localStorage.removeItem('umbrella_mute_expiry');
  
  if (oldUid) localStorage.removeItem('umbrella_mail_read_' + oldUid);
  
  window.myUID = '';
  window.myIGN = '';
  
  Object.keys(sessionStorage).forEach(key => {
    if (key.startsWith('umbrella_')) sessionStorage.removeItem(key);
  });
  
  console.log('🧹 Purge local state (oldUid=' + (oldUid || 'none') + ')');
}

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
  const input = document.getElementById('gate-input');
  if (input) {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') saveIdentity();
    });
  }
  
  if (typeof getAuthConfig === 'function') {
    getAuthConfig().catch(() => {});
  }
  
  await initGate();
});

// ═══════════════════════════════════════════════════════════════
// EXPOSE
// ═══════════════════════════════════════════════════════════════
window.openGate = openGate;
window.saveIdentity = saveIdentity;
window.closeGate = closeGate;
window.updateIdentityUI = updateIdentityUI;
window.clearGateMessage = clearGateMessage;
window.sanitizeIGN = sanitizeIGN;
window.purgeUserLocalState = purgeUserLocalState;
window.initGate = initGate;

console.log('✅ identity.js loaded (V3 — Gate flow 4 kasus)');
