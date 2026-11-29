/**
 * chat.js — Chat Box (Log Only) V10
 * + Deteksi admin pakai prefix 'ADM-'
 */

const chatBox = document.getElementById('chatBox');
const chatDrag = document.getElementById('chatDrag');

let isDragging = false;
let startPointer = { x: 0, y: 0 };
let startChatHeightPct = 22;
let currentChatHeightPct = 22;
let hasMoved = false;
let _chatSyncServerDownNotifiedAt = 0;

const DEFAULT_PERCENT = 22;
const SNAP_THRESHOLD = 90;
const FULL_PERCENT = 100;
const MIN_PERCENT = 3;
const MOVE_THRESHOLD = 3;

// ===== CACHE & POLLING =====
const CHAT_CACHE_KEY = 'umbrella_chat_cache';
const CHAT_STAMP_KEY = 'umbrella_chat_stamp';
const POLL_INTERVAL_MS = 4500;
let chatPollingTimer = null;
let lastChatStamp = sessionStorage.getItem(CHAT_STAMP_KEY) || '';

// ==========================================
// 🎯 AUTO-SCROLL HELPER
// ==========================================
function scrollChatToBottom() {
  const body = document.getElementById('chatLogs');
  if (!body) return;
  
  requestAnimationFrame(() => {
    body.scrollTop = 0;
  });
}

// ==========================================
// 🎯 CEK CHAT MAXIMIZED
// ==========================================
function isChatMaximized() {
    return chatBox && chatBox.classList.contains('maximized');
}

// ==========================================
// 🎯 MINIMIZE CHAT BOX
// ==========================================
function minimizeChatBox() {
    if (!chatBox) return;
    
    chatBox.style.height = DEFAULT_PERCENT + '%';
    currentChatHeightPct = DEFAULT_PERCENT;
    chatBox.classList.remove('maximized');
    
    scrollChatToBottom();
    
    if (typeof updateButtons === 'function') updateButtons();
    
    console.log('📉 Chat minimized');
}

// ===== DRAG LOGIC =====
function getPointer(e) {
  if (e.touches && e.touches.length) {
    return { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  return { x: e.clientX, y: e.clientY };
}

function getVisualVH() {
  return isPortrait() ? window.innerWidth : window.innerHeight;
}

function onDown(e) {
  isDragging = true;
  hasMoved = false;
  startPointer = getPointer(e);
  startChatHeightPct = currentChatHeightPct;
  chatBox.classList.add('dragging');
  if (e.type === 'mousedown') e.preventDefault();
}

function onMove(e) {
  if (!isDragging) return;
  const pointer = getPointer(e);
  const dx = pointer.x - startPointer.x;
  const dy = pointer.y - startPointer.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (!hasMoved && distance < MOVE_THRESHOLD) return;
  hasMoved = true;

  let movement;
  if (isPortrait()) {
    movement = dx;
  } else {
    movement = -dy;
  }

  const vh = getVisualVH();
  const percent = startChatHeightPct + (movement / vh) * 100;
  const clamped = Math.max(MIN_PERCENT, Math.min(FULL_PERCENT, percent));
  currentChatHeightPct = clamped;
  chatBox.style.height = clamped + '%';

  if (clamped > SNAP_THRESHOLD) {
    chatBox.classList.add('maximized');
  } else {
    chatBox.classList.remove('maximized');
  }

  e.preventDefault();
}

function onUp() {
  if (!isDragging) return;
  isDragging = false;
  chatBox.classList.remove('dragging');
  if (!hasMoved) return;

  if (currentChatHeightPct > SNAP_THRESHOLD) {
    chatBox.style.height = FULL_PERCENT + '%';
    currentChatHeightPct = FULL_PERCENT;
    chatBox.classList.add('maximized');
  } else {
    chatBox.style.height = DEFAULT_PERCENT + '%';
    currentChatHeightPct = DEFAULT_PERCENT;
    chatBox.classList.remove('maximized');
  }
  
  if (typeof updateButtons === 'function') updateButtons();
  
  if (!chatBox.classList.contains('maximized')) {
    scrollChatToBottom();
  }
}

chatDrag.addEventListener('mousedown', onDown);
document.addEventListener('mousemove', onMove);
document.addEventListener('mouseup', onUp);
chatDrag.addEventListener('touchstart', onDown, { passive: true });
document.addEventListener('touchmove', onMove, { passive: false });
document.addEventListener('touchend', onUp);

// ===== PARSE COMMAND =====
function parseCommand(msgText) {
  if (msgText.startsWith('MUTE_')) {
    const parts = msgText.split('_');
    return {
      type: 'mute',
      uid: parts[1] || '',
      durasi: parseInt(parts[2]) || 0,
      ign: parts[3] || 'Seseorang'
    };
  }
  if (msgText.startsWith('UNMUTE_')) {
    const parts = msgText.split('_');
    return {
      type: 'unmute',
      uid: parts[1] || '',
      ign: parts[2] || 'Seseorang'
    };
  }
  return null;
}

// ===== CEK SYSTEM MESSAGE MASIH BERLAKU =====
function isSystemMessageMasihBerlaku(logs, index) {
  const msg = logs[index];
  const msgText = msg.message || '';
  const parsed = parseCommand(msgText);
  if (!parsed) return true;

  if (parsed.type === 'mute') {
    for (let i = index + 1; i < logs.length; i++) {
      const next = logs[i];
      if (next.type !== 'command') continue;
      const nextParsed = parseCommand(next.message || '');
      if (nextParsed && nextParsed.type === 'unmute' && nextParsed.uid === parsed.uid) {
        return false;
      }
    }
    
    // Cek durasi
    if (parsed.durasi > 0) {
      const msgTime = msg.timestamp || 0;
      const muteEndTime = msgTime + (parsed.durasi * 60 * 1000);
      if (Date.now() > muteEndTime) return false;
    }
    return true;
  }

  if (parsed.type === 'unmute') {
    for (let i = index + 1; i < logs.length; i++) {
      const next = logs[i];
      if (next.type !== 'command') continue;
      const nextParsed = parseCommand(next.message || '');
      if (nextParsed && nextParsed.type === 'mute' && nextParsed.uid === parsed.uid) {
        return false;
      }
    }
    return true;
  }

  return true;
}

// ==========================================
// 🎯 DETEKSI CLASS DARI UID PREFIX
// V10: Update untuk deteksi 'ADM-' (migrasi dari 'ADMIN_')
// ==========================================
function getChatClass(msg) {
  const uid = msg.uid || '';
  
  // 🎯 Deteksi admin: prefix 'ADM-' (format baru) atau 'ADMIN_' (format lama)
  if (uid.startsWith('ADM-') || uid.startsWith('ADMIN_')) return 'admin';
  
  // Deteksi member: prefix 'M-'
  if (uid.startsWith('M-')) return 'member';
  
  // Sisanya = guest
  return 'guest';
}

// ==========================================
// 🎯 PASTIKAN CHAT-INNER ADA
// ==========================================
function ensureChatInner() {
  const container = document.getElementById('chatLogs');
  if (!container) return null;
  
  let inner = container.querySelector('.chat-inner');
  if (!inner) {
    inner = document.createElement('div');
    inner.className = 'chat-inner';
    container.insertBefore(inner, container.firstChild);
  }
  
  return inner;
}

// ===== RENDER LOG =====
function renderChatLogs(logs) {
  const container = document.getElementById('chatLogs');
  if (!container) return;

  const inner = ensureChatInner();
  if (!inner) return;

  const welcomeEl = document.getElementById('chatWelcome');
  if (welcomeEl) {
    welcomeEl.remove();
  }

  inner.innerHTML = '';

  if (!Array.isArray(logs) || logs.length === 0) {
    inner.innerHTML = '<div class="chat-line chat-system"><span class="chat-text">Belum ada pesan.</span></div>';
    scrollChatToBottom();
    return;
  }

  logs.forEach((msg, index) => {
    try {
      const msgType = msg.type || 'msg';
      const msgUID = msg.uid || '';
      const msgName = msg.username || 'Anon';
      const msgText = msg.message || '';
      const msgRole = msg.role || '';

      const isDeleted = msgText === '[deleted by admin]';

      const d = document.createElement('div');

      if (msgType === 'command') {
        const parsed = parseCommand(msgText);
        if (!parsed) return;
        if (!isSystemMessageMasihBerlaku(logs, index)) return;

        if (parsed.uid === window.myUID) {
            if (parsed.type === 'mute') {
                // 🎯 Hitung expiry dari TIMESTAMP COMMAND, bukan waktu polling
                const msgTimestamp = msg.timestamp || Date.now();
                const expiry = msgTimestamp + (parsed.durasi * 60 * 1000);
                const now = Date.now();
                
                if (expiry <= now) {
                    // Mute sudah expire, tidak perlu set
                    console.log('⏭️ Mute command ditemukan tapi sudah expired');
                    if (typeof hideMuteNotif === 'function') hideMuteNotif();
                    localStorage.removeItem('umbrella_mute_expiry');
                    return;
                }
                
                // Set localStorage pakai expiry AKURAT dari command timestamp
                const existingExpiry = parseInt(localStorage.getItem('umbrella_mute_expiry')) || 0;
                
                // Update hanya kalau expiry berbeda signifikan (>2s)
                if (Math.abs(existingExpiry - expiry) > 2000) {
                    localStorage.setItem('umbrella_mute_expiry', expiry.toString());
                    console.log('🔇 Kamu di-mute:', parsed.durasi, 'menit, expiry:', new Date(expiry).toISOString());
                }
                
                // Selalu tampilkan notif (idempotent — tidak reset timer kalau sudah ada)
                if (typeof showMuteNotif === 'function') showMuteNotif();
                
            } else if (parsed.type === 'unmute') {
                localStorage.removeItem('umbrella_mute_expiry');
                console.log('🔊 Kamu di-unmute');
                if (typeof hideMuteNotif === 'function') hideMuteNotif();
            }
        }

        let displayText = '';
        if (parsed.type === 'mute') {
          displayText = `${parsed.ign} dibisukan selama ${parsed.durasi} menit`;
        } else if (parsed.type === 'unmute') {
          displayText = `Bisuan ${parsed.ign} telah dibuka`;
        }

        d.className = 'chat-line chat-system';
        d.innerHTML = `<span class="chat-text">${escapeHtml(displayText)}</span>`;
      }
      else if (isDeleted) {
        d.className = 'chat-line chat-system';
        d.innerHTML = `<span class="chat-text">Sebuah pesan dihapus oleh admin</span>`;
      }
      else {
        const chatClass = getChatClass(msg);
        const isVerified = msgUID.endsWith('-v') || chatClass === 'admin';
        const badge = isVerified ? '<i class="fas fa-check-circle chat-verified-badge"></i>' : '';
        
        if (chatClass === 'admin') {
          d.className = 'chat-line chat-admin';
          d.innerHTML = `<span class="chat-name">${escapeHtml(msgName)}${badge} :</span><span class="chat-text"> ${escapeHtml(msgText)}</span>`;
        } else if (chatClass === 'member') {
          d.className = 'chat-line chat-member';
          d.innerHTML = `<span class="chat-name">${escapeHtml(msgName)}${badge} :</span><span class="chat-text"> ${escapeHtml(msgText)}</span>`;
        } else {
          d.className = 'chat-line';
          d.innerHTML = `<span class="chat-name">${escapeHtml(msgName)} :</span><span class="chat-text"> ${escapeHtml(msgText)}</span>`;
        }
      }

      inner.appendChild(d);
    } catch (e) {
      console.error('Error render chat:', e);
    }
  });

  scrollChatToBottom();
}

// ===== SINKRONISASI CHAT =====
async function syncChat(force = false) {
  const uid = window.myUID;
  const ign = window.myIGN;
  if (!uid || !ign) return;

  const muteExpiry = parseInt(localStorage.getItem('umbrella_mute_expiry')) || 0;
  const isMuted = Date.now() < muteExpiry;

  if (muteExpiry > 0 && !isMuted) {
    console.log('🔓 Mute expired, auto-unlock');
    localStorage.removeItem('umbrella_mute_expiry');
    if (typeof hideMuteNotif === 'function') {
      hideMuteNotif();
    }
  }

  if (isMuted && typeof showMuteNotif === 'function') {
    showMuteNotif();
  }

  try {
    const data = await API.getChats(uid, ign, isMuted, muteExpiry);
    if (!data) return;
    
    if (data.status === 'rejected' || data.status === 'rate_limited') {
        console.warn('Sync rejected:', data.reason || data.message);
        return;   // skip this poll cycle
    }
    
    if (typeof handleMailTrigger === 'function') {
      handleMailTrigger(data.lastMailReply || 0);
    }

    const arrayChat = data.logs || [];
    const currentStamp = JSON.stringify(arrayChat);

    if (currentStamp === lastChatStamp && !force) {
      console.log('✅ Chat stamp sama, skip render');
      return;
    }

    lastChatStamp = currentStamp;
    sessionStorage.setItem(CHAT_STAMP_KEY, currentStamp);
    sessionStorage.setItem(CHAT_CACHE_KEY, currentStamp);

    renderChatLogs(arrayChat);
    console.log('🔄 Chat disinkronkan:', arrayChat.length, 'pesan');
  } catch (err) {
    console.error('❌ Gagal sync chat:', err);
    
    // Notifikasi max 1x/menit — hindari spam polling
    const now = Date.now();
    if (now - _chatSyncServerDownNotifiedAt > 60000) {
      _chatSyncServerDownNotifiedAt = now;
      const errMsg = getFriendlyErrorMessage(err, '');
      if (errMsg && typeof showToast === 'function') {
        showToast(errMsg, true);
      }
    }
  }
}

// ===== LOAD DARI CACHE =====
function loadChatFromCache() {
  const cached = sessionStorage.getItem(CHAT_CACHE_KEY);
  if (!cached) return false;

  try {
    const logs = JSON.parse(cached);
    renderChatLogs(logs);
    console.log('✅ Chat dari cache:', logs.length, 'pesan');
    return true;
  } catch (e) {
    console.error('Error load cache:', e);
    return false;
  }
}

// ===== POLLING =====
function startPolling() {
  if (chatPollingTimer) return;
  chatPollingTimer = setInterval(() => {
    syncChat(false);
  }, POLL_INTERVAL_MS);
  console.log('▶️ Polling chat dimulai (interval ' + POLL_INTERVAL_MS + 'ms)');
}

function stopPolling() {
  if (chatPollingTimer) {
    clearInterval(chatPollingTimer);
    chatPollingTimer = null;
    console.log('⏸️ Polling chat dihentikan');
  }
}

// ===== INISIALISASI =====
document.addEventListener('DOMContentLoaded', () => {
  ensureChatInner();
  const loaded = loadChatFromCache();
  
  // Polling jalan tanpa syarat — syncChat punya guard (skip kalau myUID/myIGN kosong)
  // Setelah identity.js selesai, syncChat berikutnya (interval 4.5s) otomatis jalan
  setTimeout(() => {
    syncChat(true);
    startPolling();
  }, loaded ? 500 : 0);
});

// ===== PAUSE POLLING SAAT TAB TIDAK AKTIF =====
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopPolling();
  } else {
    syncChat(true);
    startPolling();
  }
});

// ===== EXPOSE =====
window.syncChat = syncChat;
window.renderChatLogs = renderChatLogs;
window.scrollChatToBottom = scrollChatToBottom;
window.isChatMaximized = isChatMaximized;
window.minimizeChatBox = minimizeChatBox;

console.log('✅ chat.js loaded');
