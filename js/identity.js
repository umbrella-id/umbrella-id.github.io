/**
 * identity.js — Identity Gate
 */

// ===== KONFIG =====
const NAMA_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const STORAGE_UID = 'u_uid';
const STORAGE_IGN = 'u_ign';
const STORAGE_LAST_CHANGE = 'u_ign_changed_at';

// ===== INISIALISASI =====
window.myUID = localStorage.getItem(STORAGE_UID) || '';
window.myIGN = localStorage.getItem(STORAGE_IGN) || '';
// Note: Guest UID sekarang dibuat server-side via ensureGuestSession()

let gateMode = 'first';

// ===== UI =====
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

  // 🎯 Safety: kalau headline popup somehow sudah terbuka, tutup dulu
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

    if (mode === 'change') {
      stage.classList.add('gate-edit-mode');
    } else {
      stage.classList.add('gate-first');
    }
  }

  if (mode === 'change') {
    const cd = cekCooldownGantiNama();
    if (!cd.bisa) {
      if (label) label.innerText = 'Ganti Nama';
      input.value = window.myIGN || '';
      input.disabled = true;
      showGateMessage('Kamu hanya bisa ganti nama 1× per 24 jam. Sisa: ' + formatSisaWaktu(cd.sisaMs));
      gate.classList.add('open');
      if (typeof updateButtons === 'function') updateButtons();
      return;
    }

    if (label) label.innerText = 'Ganti Nama Anda';
    input.value = window.myIGN || '';
    input.disabled = false;
  } else {
    if (label) label.innerText = 'Masukan Nama Anda';
    input.value = '';
    input.disabled = false;
  }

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

  // ═══════════════════════════════════════════════════════════════
  // SYNC KE SERVER (source of truth)
  // ═══════════════════════════════════════════════════════════════
  const token = localStorage.getItem('umbrella_session_token');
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
      window.myIGN = data.ign;
      localStorage.setItem(STORAGE_IGN, data.ign);
      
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
  // === localStorage: user-scoped ===
  localStorage.removeItem('u_uid');
  localStorage.removeItem('u_ign');
  localStorage.removeItem('u_web_uid');
  localStorage.removeItem('u_class');
  localStorage.removeItem('u_ign_changed_at');
  localStorage.removeItem('umbrella_session_token');
  localStorage.removeItem('umbrella_member_session');
  localStorage.removeItem('umbrella_mute_expiry');
  
  // Per-uid mail read marker
  if (oldUid) {
    localStorage.removeItem('umbrella_mail_read_' + oldUid);
  }
  
  // === In-memory ===
  window.myUID = '';
  window.myIGN = '';
  
  // === sessionStorage: semua umbrella_* ===
  // (chat cache, mail cache, stamp, headline seen, mute notif, dll)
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
    // Failed (rate-limit / network) → reset supaya bisa retry
    // Guard: hanya reset kalau masih promise yang sama
    // (cegah race condition jika ada caller lain sudah mulai baru)
    if (__guestSessionPromise === current) __guestSessionPromise = null;
    if (__guestSessionPromise) return __guestSessionPromise;
  }
  
  __guestSessionPromise = (async () => {
    const token = localStorage.getItem('umbrella_session_token');
    const uid = localStorage.getItem('u_uid');
    
    // === M- SESSION (member) ===
    if (uid && uid.startsWith('M-') && token) {
      try {
        const data = await API.validateGuestSession(uid, token);
        if (data.valid) {
          window.myUID = uid;
          // ═══ SYNC IGN DARI SERVER ═══
          if (data.ign) {
            window.myIGN = data.ign;
            localStorage.setItem(STORAGE_IGN, data.ign);
            console.log('✅ IGN Member loaded :', data.ign);
          }
          return { uid, token, ign: data.ign || '' };
        }
      } catch(e) {
        console.warn('Session validation error (M-):', e);
      }
      purgeUserLocalState(uid);
    }
    
    // === G- SESSION (guest) ===
    if (uid && uid.startsWith('G-') && token) {
      try {
        const data = await API.validateGuestSession(uid, token);
        if (data.valid) {
          window.myUID = uid;
          // ═══ SYNC IGN DARI SERVER ═══
          if (data.ign) {
            window.myIGN = data.ign;
            localStorage.setItem(STORAGE_IGN, data.ign);
            console.log('✅ IGN Guest loaded :', data.ign);
          }
          return { uid, token, ign: data.ign || '' };
        }
      } catch(e) {
        console.warn('Session validation error (G-):', e);
      }
      purgeUserLocalState(uid);
    }
    
    // === CREATE FRESH GUEST SESSION ===
    try {
      const ua = (navigator.userAgent || 'unknown').substring(0, 100);
      
      // ═══ Ambil IGN dari localStorage (user mungkin sudah set sebelum session dibuat) ═══
      const pendingIgn = localStorage.getItem(STORAGE_IGN) || '';
      
      const data = await API.createGuestSession(ua, pendingIgn);
      
      if (data.status === 'success' && data.uid && data.sessionToken) {
        localStorage.setItem('u_uid', data.uid);
        localStorage.setItem('umbrella_session_token', data.sessionToken);
        window.myUID = data.uid;
        
        // ═══ Simpan IGN dari server (sanitized) ═══
        if (data.ign) {
          window.myIGN = data.ign;
          localStorage.setItem(STORAGE_IGN, data.ign);
        }
        
        console.log('✅ Guest session created:', data.uid, 'ign:', data.ign);
        return { uid: data.uid, token: data.sessionToken, ign: data.ign || '' };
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
  // ==========================================
  // 1. GATE STATE — SYNCHRONOUS (no network wait)
  // ==========================================
  if (!window.myIGN) {
    // First timer → buka gate INSTAN
    // gate-first dari HTML tetap aktif → semua element hidden
    openGate('first');
  } else {
    // Return user → remove gate-first → semua element muncul
    const stage = document.getElementById('stage');
    if (stage) stage.classList.remove('gate-first');
    updateIdentityUI();
  }
  
  // ==========================================
  // 2. INPUT HANDLER — SYNCHRONOUS
  // ==========================================
  const input = document.getElementById('gate-input');
  if (input) {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') saveIdentity();
    });
  }
  
  // ==========================================
  // 3. GUEST SESSION — BACKGROUND (no await blocking UI)
  // ==========================================
  
  // Warm up auth URL (async, tidak blocking) — dipakai logout beacon nanti
  if (typeof getAuthConfig === 'function') {
    getAuthConfig().catch(() => {});
  }
  
  const session = await ensureGuestSession();
  if (!session) {
    console.error('❌ Tidak bisa membuat sesi. Guest tidak bisa chat/mail.');
    // User tetap bisa lihat UI + gate. Chat/mail akan fail dengan aman
    // via requireSession() — chat-input.js & mail.js sudah handle
  } else {
    console.log('✅ Session siap:', session.uid);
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
