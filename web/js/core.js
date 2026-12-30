// ============================================================================
// 全局状态 & API 通信
// ============================================================================
let appState = {
  theme: 'white',
  active_tab: 'english',
  vault_path: '',
  tree: { root_name: 'OmniVault', categories: [], files: [] },
  words: []
};

let currentWord = 'insight';
let currentWordData = null;
let currentBookFilter = '';
let activeDocPath = '';
let activeDocDirty = false;
let currentEditorMode = 'word';
let renderDebounce = null;

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  return res.json();
}

let toastTimer = null;
function showToast(msg) {
  const box = document.getElementById('toast-box');
  box.textContent = msg;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 2600);
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// ============================================================================
// 主题 & 导航切换 (实时持久化到 C++ config.json)
// ============================================================================
function applyTheme(theme, persist = true) {
  appState.theme = theme;
  document.body.setAttribute('data-theme', theme);
  ['white', 'brown', 'dark'].forEach(t => {
    const btn = document.getElementById('theme-btn-' + t);
    btn.style.background = (t === theme) ? 'var(--bg-active)' : 'transparent';
    btn.style.color = (t === theme) ? 'var(--text-active)' : 'var(--text-secondary)';
  });
  if (persist) {
    api('/api/config', { method: 'POST', body: JSON.stringify({ theme }) }).catch(() => {});
  }
}

function switchTab(tab, persist = true) {
  appState.active_tab = tab;
  ['english', 'knowledge', 'ds', 'study', 'tools'].forEach(t => {
    const view = document.getElementById('view-' + t);
    const nav = document.getElementById('nav-' + t);
    if (!view || !nav) return;
    if (t === tab) {
      view.classList.remove('hidden');
      nav.style.background = 'var(--bg-active)';
      nav.style.color = 'var(--text-active)';
    } else {
      view.classList.add('hidden');
      nav.style.background = 'transparent';
      nav.style.color = 'var(--text-secondary)';
    }
  });
  if (persist) {
    api('/api/config', { method: 'POST', body: JSON.stringify({ active_tab: tab }) }).catch(() => {});
  }
  if (typeof renderDockedMarks === 'function') renderDockedMarks();
  if (tab === 'knowledge' && typeof relayoutWordPages === 'function') {
    requestAnimationFrame(() => relayoutWordPages());
  }
  if (tab === 'ds' && typeof ensureDsLoaded === 'function') {
    ensureDsLoaded();
  }
  if (tab === 'study' && typeof ensureStudyLoaded === 'function') {
    ensureStudyLoaded();
  }
}

