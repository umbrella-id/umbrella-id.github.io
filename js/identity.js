/**
 * identity.js — Identity Gate
 */

// ===== KONFIG =====
const STORAGE_UID = 'u_uid';
const STORAGE_TOKEN = 'umbrella_session_token';

// ===== INISIALISASI =====
window.myUID = localStorage.getItem(STORAGE_UID) || '';
window.myIGN = '';  // ← selalu kosong saat load, diisi dari server

let gateMode = 'first';

// ===== UI =====
function updateIdentityUI() {
  const ign = window.myIGN || '';
  console.log('[updateIdentityUI] myIGN:', ign || '(kosong)');
  
  // Update semua tempat yang display IGN
  const displays = [
    'current-ign-display',
    'modal-ign-display',
    'chat-ign-display',
    'user-name-display'
  ];
  
  displays.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.innerText = ign || 'Guest';
    }
  });
  
  // Update window.myIGN untuk caller lain (kalau ada module yang baca)
  window.myIGN = ign;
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

// ===== VALIDASI IGN =====
function sanitizeIGN(raw) {
  if (!raw || typeof raw !== 'string') return { error: 'Nama tidak boleh kosong' };
  
  let value = raw.trim();
  
  // Remove control chars + zero-width + bidi marks (anti visual spoofing)
  // Range:
  //  \u0000-\u001F  control
  //  \u007F         DEL
  //  \u061C         Arabic Letter Mark
  //  \u200B-\u200F  ZWSP, ZWNJ, ZWJ, LRM, RLM
  //  \u202A-\u202E  LRE, RLE, PDF, LRO, RLO
  //  \u2066-\u2069  LRI, RLI, FSI, PDI
  //  \uFEFF         BOM
  value = value.replace(/[\u0000-\u001F\u007F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  
  // Remove leading formula chars
  value = value.replace(/^[=+\-@]+/, '');
  
  // Collapse spaces
  value = value.replace(/\s+/g, ' ').trim();
  
  // Normalize untuk deteksi "admin" (l33t reverse)
  const normalized = value.toLowerCase()
    .replace(/0/g, 'o').replace(/1|!|\|/g, 'i').replace(/3/g, 'e')
    .replace(/4|@/g, 'a').replace(/5|\$/g, 's').replace(/7/g, 't')
    .replace(/8/g, 'b').replace(/9/g, 'g')
    .replace(/[^a-z]/g, '');
  
  if (/admin/.test(normalized)) {
    return { error: 'Nama tidak boleh mengandung kata "admin"' };
  }
  
  // Strip HTML special chars (defense in depth)
  value = value.replace(/[<>"']/g, '');
  
  if (value.length > 15) {
    value = value.substring(0, 15).trim();
  }
  
  if (value === '') {
    return { error: 'Nama tidak boleh kosong' };
  }
  
  return { value: value };
}

// ===== COOLDOWN =====
function cekCooldownGantiNama() {
  const lastChange = parseInt(localStorage.getItem(STORAGE_LAST_CHANGE)) || 0;
  if (lastChange === 0) return { bisa: true, sisaMs: 0 };

  const elapsed = Date.now() - lastChange;
  const sisaMs = NAMA_COOLDOWN_MS - elapsed;

  if (sisaMs <= 0) return { bisa: true, sisaMs: 0 };
  return { bisa: false, sisaMs: sisaMs };
}

function formatSisaWaktu(ms) {
  const totalMenit = Math.ceil(ms / 60000);
  const jam = Math.floor(totalMenit / 60);
  const menit = totalMenit % 60;
  if (jam > 0) return `${jam} jam ${menit} menit`;
  return `${menit} menit`;
}

// ===== CEK APAKAH MEMBER =====
function isMember() {
  const uid = localStorage.getItem('u_uid') || '';
  return uid.startsWith('M-');
}

// ===== BUKA GATE =====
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

// ===== SIMPAN IDENTITY =====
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
  
  // Disable input selama proses
  input.disabled = true;
  const saveBtn = document.getElementById('gate-save-btn');
  if (saveBtn) saveBtn.disabled = true;
  
  try {
    const data = await API.updateIgnSelf(token, newIgn);
    
    if (data.status === 'success') {
      // ✅ Update memory (bukan lokal)
      window.myIGN = data.ign;
      
      // ✅ Re-render UI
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

// ===== TUTUP GATE =====
function closeGate(skipMenu = false) {
  const gate = document.getElementById('gatekeeper');
  const stage = document.getElementById('stage');
  if (!gate) return;

  // Reset login state kalau ada
  if (typeof loginModalPreviousState !== 'undefined') {
      if (window.loginModalPreviousState) {
          window.loginModalPreviousState = null;
      }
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

  const wasEditMode = (gateMode === 'change');

  gate.classList.remove('open');
  clearGateMessage();

  const input = document.getElementById('gate-input');
  if (input) input.disabled = false;

  if (wasEditMode && !skipMenu && stage) {
    stage.classList.add('modal-open');
  }

  if (stage) stage.classList.remove('gate-edit-mode', 'gate-first');

  gateMode = 'first';

  if (typeof updateButtons === 'function') updateButtons();

  if (!wasEditMode) {
    if (typeof initHeadlineDisplay === 'function') {
      setTimeout(() => {
        initHeadlineDisplay();
      }, 300);
    }
  }

  if (wasEditMode) {
      if (skipMenu) {
          if (typeof goHome === 'function') goHome();
      } else {
          setTimeout(() => {
              if (typeof openModal === 'function') openModal();
          }, 100);
      }
  }

  if (typeof cekStatusAkun === 'function') {
    setTimeout(() => {
      const result = cekStatusAkun();  // sekarang sinkron
      if (result.hasAccount && result.webUID) {
        const currentUid = localStorage.getItem('u_uid');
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

// ==========================================
// 🎯 PURGE FULL USER LOCAL STATE
// Dipanggil saat token invalid — hapus SEMUA jejak user,
// bukan hanya uid + token. User baru tidak boleh lihat data lama.
// ==========================================
function purgeUserLocalState(oldUid) {
  localStorage.removeItem('u_uid');
  localStorage.removeItem('umbrella_session_token');
  localStorage.removeItem('u_web_uid');
  localStorage.removeItem('u_class');
  localStorage.removeItem('u_ign_changed_at');
  localStorage.removeItem('umbrella_member_session');
  localStorage.removeItem('umbrella_mute_expiry');
  localStorage.removeItem('u_ign');  // ← tetap hapus (cleanup kalau ada sisa)
  
  if (oldUid) {
    localStorage.removeItem('umbrella_mail_read_' + oldUid);
  }
  
  window.myUID = '';
  window.myIGN = '';
  
  Object.keys(sessionStorage).forEach(key => {
    if (key.startsWith('umbrella_')) {
      sessionStorage.removeItem(key);
    }
  });
  
  console.log('🧹 Purge local state (oldUid=' + (oldUid || 'none') + ')');
}

window.purgeUserLocalState = purgeUserLocalState;

// ==========================================
// 🎯 ENSURE GUEST SESSION (server-issued via GAS1)
// ==========================================
let __guestSessionPromise = null;

async function ensureGuestSession() {
  if (__guestSessionPromise) {
    const current = __guestSessionPromise;
    const result = await current;
    if (result) return result;
    if (__guestSessionPromise === current) __guestSessionPromise = null;
    if (__guestSessionPromise) return __guestSessionPromise;
  }
  
  __guestSessionPromise = (async () => {
    const token = localStorage.getItem(STORAGE_TOKEN);
    const uid = localStorage.getItem(STORAGE_UID);
    
    // ═══════════════════════════════════════════════════════════
    // KONDISI 1: Ada session lokal → validate
    // ═══════════════════════════════════════════════════════════
    if (uid && token && (uid.startsWith('M-') || uid.startsWith('G-'))) {
      try {
        const data = await API.validateGuestSession(uid, token);
        
        if (data.valid) {
          window.myUID = uid;
          window.myIGN = data.ign || '';  // ← dari server, tidak ke lokal
          console.log('✅ Session valid (' + uid + '), ign:', data.ign || '(kosong)');
          return { 
            valid: true, 
            uid, 
            token, 
            ign: data.ign || '',
            needsName: !data.ign  // ← flag: butuh set nama
          };
        }
        
        // Session invalid → purge + create fresh
        console.log('❌ Session invalid, purging');
        purgeUserLocalState(uid);
      } catch(e) {
        console.warn('Session validation error:', e);
      }
    }
    
    // ═══════════════════════════════════════════════════════════
    // KONDISI 2: Tidak ada session / invalid → create fresh guest
    // ═══════════════════════════════════════════════════════════
    try {
      const ua = (navigator.userAgent || 'unknown').substring(0, 100);
      const data = await API.createGuestSession(ua, '');  // ← tidak kirim ign
      
      if (data.status === 'success' && data.uid && data.sessionToken) {
        localStorage.setItem(STORAGE_UID, data.uid);
        localStorage.setItem(STORAGE_TOKEN, data.sessionToken);
        window.myUID = data.uid;
        window.myIGN = data.ign || '';  // ← server sanitized
        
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

// ===== INISIALISASI =====
document.addEventListener('DOMContentLoaded', async () => {
  // ═══════════════════════════════════════════════════════════
  // 1. INPUT HANDLER (sync, biar gate langsung interaktif)
  // ═══════════════════════════════════════════════════════════
  const input = document.getElementById('gate-input');
  if (input) {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') saveIdentity();
    });
  }
  
  // ═══════════════════════════════════════════════════════════
  // 2. GATE STATE — TUNGGU SESSION RESULT
  // ═══════════════════════════════════════════════════════════
  const stage = document.getElementById('stage');
  
  // Sementara: sembunyikan UI, tampilkan loading
  if (stage) stage.classList.add('gate-first');
  
  // Warm up auth URL (async)
  if (typeof getAuthConfig === 'function') {
    getAuthConfig().catch(() => {});
  }
  
  // Tunggu session (blocking untuk gate detection)
  const session = await ensureGuestSession();
  
  if (!session) {
    console.error('❌ Tidak bisa membuat sesi.');
    // Tetap buka gate
    openGate('first');
    return;
  }
  
  console.log('✅ Session siap:', session.uid, 'ign:', session.ign || '(kosong)');
  
  // ═══════════════════════════════════════════════════════════
  // 3. GATE DETECTION — 3 KONDISI
  // ═══════════════════════════════════════════════════════════
  
  if (session.needsName) {
    // KONDISI 3: Session valid tapi ign kosong
    if (stage) stage.classList.add('gate-first');
    openGate('first');
    console.log('🔓 Gate opened (needs name)');
  } else {
    // KONDISI 4: Session valid + ign ada
    if (stage) stage.classList.remove('gate-first');
    updateIdentityUI();
    closeGate(true);  // pastikan gate tertutup
    console.log('✅ UI shown, ign:', session.ign);
  }
});

// ===== EXPOSE =====
window.openGate = openGate;
window.saveIdentity = saveIdentity;
window.closeGate = closeGate;
window.updateIdentityUI = updateIdentityUI;
window.cekCooldownGantiNama = cekCooldownGantiNama;
window.clearGateMessage = clearGateMessage;
window.isMember = isMember;
window.sanitizeIGN = sanitizeIGN;
window.ensureGuestSession = ensureGuestSession;

console.log('✅ identity.js loaded (V2 — Prefix G- + Sanitasi IGN)');
