/**
 * identity.js — Identity Gate (Server-Authoritative IGN) V4
 * 
 * Perubahan V4:
 * - Stage tampil INSTAN (tidak tunggu validasi)
 * - Validasi jalan di background (tidak block DOMContentLoaded)
 * - Gate decision dieksekusi setelah validasi selesai
 * 
 * 3 Jalur:
 *   Jalur 1: Validasi (getAuthConfig → validateGuestSession) — background
 *   Jalur 2: Stage tampil instan — DOMContentLoaded sync
 *   Jalur 3: Content preload — fire paralel via API.getContent() (di modul lain)
 */

// ===== KONSTANTA =====
const STORAGE_UID = 'u_uid';
const STORAGE_TOKEN = 'umbrella_session_token';

// ===== STATE IN-MEMORY =====
window.myUID = '';
window.myIGN = '';

let gateMode = 'first';
let __guestSessionPromise = null;

// ===== UI HELPERS =====
function updateIdentityUI() {
  const ign = window.myIGN || '';
  console.log('[updateIdentityUI] myIGN:', ign || '(kosong)');
  
  const ids = ['current-ign-display', 'modal-ign-display', 'user-name-display'];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) el.innerText = ign || 'Guest';
  }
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

// ===== VALIDASI IGN CLIENT-SIDE =====
function sanitizeIGN(raw) {
  if (!raw || typeof raw !== 'string') return { error: 'Nama tidak boleh kosong' };
  
  let value = raw.trim();
  value = value.replace(/[\u0000-\u001F\u007F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  value = value.replace(/^[=+\-@]+/, '');
  value = value.replace(/\s+/g, ' ').trim();
  
  const normalized = value.toLowerCase()
    .replace(/0/g, 'o').replace(/1|!|\|/g, 'i').replace(/3/g, 'e')
    .replace(/4|@/g, 'a').replace(/5|\$/g, 's').replace(/7/g, 't')
    .replace(/8/g, 'b').replace(/9/g, 'g')
    .replace(/[^a-z]/g, '');
  
  if (/admin/.test(normalized)) return { error: 'Nama tidak boleh mengandung kata "admin"' };
  
  value = value.replace(/[<>"']/g, '');
  if (value.length > 15) value = value.substring(0, 15).trim();
  if (value === '') return { error: 'Nama tidak boleh kosong' };
  
  return { value: value };
}

function isMember() {
  const uid = localStorage.getItem(STORAGE_UID) || '';
  return uid.startsWith('M-');
}

// ===== PURGE LOCAL STATE =====
function purgeUserLocalState(oldUid) {
  localStorage.removeItem(STORAGE_UID);
  localStorage.removeItem(STORAGE_TOKEN);
  localStorage.removeItem('u_web_uid');
  localStorage.removeItem('u_class');
  localStorage.removeItem('u_ign');
  localStorage.removeItem('u_ign_changed_at');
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

window.purgeUserLocalState = purgeUserLocalState;

// ===== ENSURE GUEST SESSION =====
async function ensureGuestSession() {
  if (__guestSessionPromise) {
    const current = __guestSessionPromise;
    const result = await current;
    if (result) return result;
    if (__guestSessionPromise === current) __guestSessionPromise = null;
    if (__guestSessionPromise) return __guestSessionPromise;
  }
  
  __guestSessionPromise = (async () => {
    const uid = localStorage.getItem(STORAGE_UID);
    const token = localStorage.getItem(STORAGE_TOKEN);
    
    // KONDISI 1-3: Ada session lokal → validate
    if (uid && token && (uid.startsWith('M-') || uid.startsWith('G-'))) {
      try {
        const data = await API.validateGuestSession(uid, token);
        
        if (data.valid) {
          window.myUID = uid;
          window.myIGN = data.ign || '';
          console.log('✅ Session valid (' + uid + '), ign:', data.ign || '(kosong)');
          return {
            valid: true,
            uid: uid,
            token: token,
            ign: data.ign || '',
            needsName: !data.ign
          };
        }
        
        console.log('❌ Session invalid, purging');
        purgeUserLocalState(uid);
      } catch(e) {
        console.warn('Session validation error:', e);
        if (String(e.message).includes('Server sedang sibuk') ||
            String(e.message).includes('Gagal resolve')) {
          return null;
        }
      }
    }
    
    // KONDISI 2: Tidak ada session / invalid → create fresh guest
    try {
      const ua = (navigator.userAgent || 'unknown').substring(0, 100);
      const data = await API.createGuestSession(ua, '');
      
      if (data.status === 'success' && data.uid && data.sessionToken) {
        localStorage.setItem(STORAGE_UID, data.uid);
        localStorage.setItem(STORAGE_TOKEN, data.sessionToken);
        window.myUID = data.uid;
        window.myIGN = data.ign || '';
        
        console.log('✅ Guest session created:', data.uid, 'ign:', data.ign || '(kosong)');
        return {
          valid: true,
          uid: data.uid,
          token: data.sessionToken,
          ign: data.ign || '',
          needsName: !data.ign
        };
      }
      
      if (data.status === 'rate_limited') {
        console.warn('⚠️ Rate limited:', data.message);
      } else {
        console.error('Guest session failed:', data.message || data);
      }
    } catch(e) {
      console.error('Guest session creation error:', e);
    }
    
    return null;
  })();
  
  return __guestSessionPromise;
}

// ===== OPEN GATE =====
function openGate(mode = 'first') {
  gateMode = mode;
  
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
    if (mode === 'first') stage.classList.add('gate-first');
  }
  
  if (label) label.innerText = 'Masukan Nama Anda';
  input.value = window.myIGN || '';
  input.disabled = false;
  
  gate.classList.add('open');
  
  if (typeof updateButtons === 'function') updateButtons();
  
  if (input && !input.disabled && window.innerWidth >= 768) {
    setTimeout(() => {
      input.focus();
      input.select();
    }, 300);
  }
}

// ===== SAVE IDENTITY =====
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
  const token = localStorage.getItem(STORAGE_TOKEN);
  
  if (!token) {
    showGateMessage('Sesi tidak valid. Refresh halaman.');
    return;
  }
  
  input.disabled = true;
  const saveBtn = document.getElementById('gate-save-btn');
  if (saveBtn) saveBtn.disabled = true;
  
  try {
    const data = await API.updateIgnSelf(token, newIgn);
    
    if (data.status === 'success') {
      window.myIGN = data.ign || newIgn;
      updateIdentityUI();
      closeGate(true);
      
      setTimeout(() => {
        if (typeof window.loadNpc === 'function') window.loadNpc();
      }, 500);
      return;
    }
    
    if (data.status === 'rejected') {
      if (data.reason === 'ign_already_set') {
        showGateMessage('Nama sudah diatur. Tidak bisa diubah.');
      } else if (data.reason === 'invalid_ign') {
        showGateMessage(data.message || 'Nama tidak valid');
      } else if (data.reason === 'invalid_token') {
        showGateMessage('Sesi tidak valid. Refresh halaman.');
        purgeUserLocalState(window.myUID);
      } else {
        showGateMessage(data.message || 'Gagal menyimpan nama');
      }
      return;
    }
    
    showGateMessage(data.message || 'Gagal menyimpan nama');
  } catch(e) {
    console.error('saveIdentity error:', e);
    showGateMessage('Koneksi gagal. Coba lagi.');
  } finally {
    input.disabled = false;
    if (saveBtn) saveBtn.disabled = false;
  }
}

// ===== CLOSE GATE =====
function closeGate(skipMenu = false) {
  const gate = document.getElementById('gatekeeper');
  const stage = document.getElementById('stage');
  if (!gate) return;
  
  if (typeof loginModalPreviousState !== 'undefined') {
    if (window.loginModalPreviousState) window.loginModalPreviousState = null;
  }
  
  if (gateMode === 'first' && !window.myIGN) {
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
  
  if (stage) stage.classList.remove('gate-edit-mode', 'gate-first');
  
  gateMode = 'first';
  
  if (typeof updateButtons === 'function') updateButtons();
  
  if (typeof initHeadlineDisplay === 'function') {
    setTimeout(() => initHeadlineDisplay(), 300);
  }
  
  if (typeof cekStatusAkun === 'function') {
    setTimeout(() => {
      const result = cekStatusAkun();
      if (result.hasAccount && result.webUID) {
        const currentUid = localStorage.getItem(STORAGE_UID);
        if (result.webUID !== currentUid) {
          if (typeof updateModalMenuItems === 'function') updateModalMenuItems();
        }
      }
    }, 600);
  }
  
  setTimeout(() => {
    if (typeof window.loadNpc === 'function') window.loadNpc();
  }, 500);
}

// ══════════════════════════════════════════════════════════════════
// ENTRY POINT — 2 JALUR PARALEL
// ══════════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  const stage = document.getElementById('stage');
  
  // ═══════════════════════════════════════════════════════════
  // JALUR 2: STAGE TAMPIL INSTAN (sync, tidak tunggu validasi)
  // ═══════════════════════════════════════════════════════════
  if (stage) stage.classList.remove('gate-first');
  
  // Input handler sync
  const input = document.getElementById('gate-input');
  if (input) {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') saveIdentity();
    });
  }
  
  // Warm up auth URL (async, tidak blocking)
  if (typeof getAuthConfig === 'function') {
    getAuthConfig().catch(() => {});
  }
  
  // ═══════════════════════════════════════════════════════════
  // JALUR 1: VALIDASI (background, tidak block DOMContentLoaded)
  // ═══════════════════════════════════════════════════════════
  (async () => {
    const session = await ensureGuestSession();
    
    if (!session) {
      console.error('❌ Tidak bisa membuat sesi. Cek koneksi.');
      openGate('first');
      return;
    }
    
    console.log('✅ Session siap:', session.uid, 'ign:', session.ign || '(kosong)');
    
    if (session.needsName) {
      // KONDISI 3: Session valid tapi ign kosong → gate tampil
      if (stage) stage.classList.add('gate-first');
      openGate('first');
      console.log('🔓 Gate opened (needs name)');
    } else {
      // KONDISI 4: Session valid + ign ada → tutup gate, tampil UI
      updateIdentityUI();
      closeGate(true);
      console.log('✅ UI shown, ign:', session.ign);
    }
  })();
});

// ===== EXPOSE =====
window.openGate = openGate;
window.saveIdentity = saveIdentity;
window.closeGate = closeGate;
window.updateIdentityUI = updateIdentityUI;
window.clearGateMessage = clearGateMessage;
window.isMember = isMember;
window.sanitizeIGN = sanitizeIGN;
window.ensureGuestSession = ensureGuestSession;

console.log('✅ identity.js V4 loaded (3 Jalur Paralel)');
