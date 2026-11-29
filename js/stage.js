/**
 * stage.js — Auto-scale + Orientasi + Background Dinamis V5
 * 
 * Perubahan V5:
 * - window.load → DOMContentLoaded (layout siap ~100-500ms lebih awal)
 * - Content preload fire lebih agresif (300-350ms, bukan 500-700ms)
 * - Parallel dengan identity.js validation
 */

function isPortrait() {
  return window.innerHeight > window.innerWidth;
}

function checkOrientation() {
  if (isPortrait()) {
    document.documentElement.classList.add('portrait');
  } else {
    document.documentElement.classList.remove('portrait');
  }
}

const BASE_HEIGHT = 300;

function resizeStage() {
  const stage = document.getElementById('stage');
  if (!stage) return;

  const vw = isPortrait() ? window.innerHeight : window.innerWidth;
  const vh = isPortrait() ? window.innerWidth : window.innerHeight;
  const scale = vh / BASE_HEIGHT;
  const stageWidth = vw / scale;

  stage.style.width = stageWidth + 'px';
  stage.style.height = BASE_HEIGHT + 'px';
  stage.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
}

function updateLayout() {
  checkOrientation();
  resizeStage();
}

// ==========================================
// BACKGROUND LOADER
// ==========================================

const BG_JSON_URL = 'https://raw.githubusercontent.com/umbrella-id/umbrella-id.github.io/main/upload/bg.json';
const BG_IMG_URL  = 'https://raw.githubusercontent.com/umbrella-id/umbrella-id.github.io/main/upload/bg-img';

const FORMAT_TO_MIME = {
    'jpeg': 'image/jpeg',
    'jpg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'avif': 'image/avif'
};

window.__umbrella_current_blob = null;

async function loadBackground() {
    console.log('🎨 Load background...');
    
    const bgEl = document.querySelector('.bg');
    document.documentElement.style.backgroundColor = '#030208';
    
    try {
        const res = await fetch(BG_JSON_URL, { cache: 'no-cache' });
        
        if (!res.ok) throw new Error('bg.json tidak ada');
        
        const config = await res.json();
        
        if (config.status !== 'aktif') {
            console.log('🎨 Status nonaktif, pakai default');
            applyDefaultBackground(bgEl);
            return;
        }
        
        console.log('🔄 Fetch bg-img (binary)...');
        const imgRes = await fetch(BG_IMG_URL + '?v=' + (config.version || Date.now()), { cache: 'no-cache' });
        
        if (!imgRes.ok) throw new Error('bg-img tidak ada');
        
        const rawBlob = await imgRes.blob();
        
        const actualMime = FORMAT_TO_MIME[(config.format || '').toLowerCase()] || 'image/jpeg';
        const blob = new Blob([rawBlob], { type: actualMime });
        const blobUrl = URL.createObjectURL(blob);
        
        const oldBlobUrl = window.__umbrella_current_blob;
        if (oldBlobUrl && oldBlobUrl !== blobUrl) {
            try { URL.revokeObjectURL(oldBlobUrl); } catch(e) {}
        }
        window.__umbrella_current_blob = blobUrl;
        
        document.documentElement.style.setProperty('--bg-image', `url('${blobUrl}')`);
        console.log('✅ Background custom:', config.format, ((config.size || 0) / 1024).toFixed(0) + 'KB');
        
        if (bgEl) { void bgEl.offsetHeight; bgEl.classList.add('loaded'); }
        
    } catch(e) {
        console.warn('⚠️ bg.json gagal:', e.message);
        applyDefaultBackground(bgEl);
    }
}

function applyDefaultBackground(bgEl) {
    document.documentElement.style.setProperty('--bg-image', `url('/Assets/Background.webp')`);
    console.log('🎨 Pakai background DEFAULT');
    
    if (bgEl) { void bgEl.offsetHeight; bgEl.classList.add('loaded'); }
}

// ==========================================
// NPC / MASKOT
// ==========================================

function loadNpc() {
    const container = document.getElementById('npcContainer');
    if (!container) return;
    
    if (container.querySelector('.npc-maskot')) return;
    
    const stage = document.getElementById('stage');
    if (stage && (stage.classList.contains('gate-first') || stage.classList.contains('gate-edit-mode'))) {
        console.log('⏸️ NPC ditunda — gate aktif');
        return;
    }
    
    const img = document.createElement('img');
    img.className = 'npc-maskot';
    img.alt = 'Umbrella NPC';
    img.src = 'Assets/NPC.webp';
    
    img.onload = () => {
        console.log('✅ NPC loaded');
        container.classList.add('npc-ready');
    };
    
    img.onerror = () => {
        console.warn('⚠️ NPC gagal load:', img.src);
        img.remove();
    };
    
    container.appendChild(img);
}

function checkAndLoadNpc() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    
    if (!stage.classList.contains('gate-first') && !stage.classList.contains('gate-edit-mode')) {
        loadNpc();
    }
}

// ==========================================
// CLEANUP
// ==========================================

window.addEventListener('beforeunload', () => {
    if (window.__umbrella_current_blob) {
        try { URL.revokeObjectURL(window.__umbrella_current_blob); } catch(e) {}
        window.__umbrella_current_blob = null;
    }
});

// ==========================================
// PRELOAD
// ==========================================

function preloadAllData() {
  if (typeof preloadInfoData === 'function') preloadInfoData();
  if (typeof preloadHeadlineData === 'function') preloadHeadlineData();
}

function preloadTentang() {
  if (typeof preloadTentangData === 'function') preloadTentangData();
}

function preloadGallery() {
  if (typeof preloadGalleryData === 'function') preloadGalleryData();
}

// ══════════════════════════════════════════════════════════════════
// INIT — DOMContentLoaded (bukan window.load)
// ══════════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  updateLayout();
  console.log('✅ Layout siap (DOMContentLoaded)');

  // Background: fire segera
  setTimeout(loadBackground, 100);
  
  // Content preload: paralel dengan identity.js validation
  setTimeout(preloadAllData, 300);
  setTimeout(preloadTentang, 350);
  setTimeout(preloadGallery, 350);
  
  // NPC lazy load
  setTimeout(checkAndLoadNpc, 800);
});

window.addEventListener('resize', updateLayout);
window.addEventListener('orientationchange', () => setTimeout(updateLayout, 150));

window.isPortrait = isPortrait;
window.loadBackground = loadBackground;
window.loadNpc = loadNpc;
window.checkAndLoadNpc = checkAndLoadNpc;

console.log('✅ stage.js V5 loaded (DOMContentLoaded + Agresif Preload)');
