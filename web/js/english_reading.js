// ============================================================================
// 长文应用与真题练习模块 (RACE / CLOTH / BBC / TED / SimpleWiki / TinyStories / Gutenberg)
// ============================================================================
let readingMode = 'word'; // 'word' | 'browse'
let currentReadingSource = '';
let readingResults = [];
let readingPage = 1;
const READING_PAGE_SIZE = 12;
let readingMatchTotal = 0;
let readingMatchQuestions = 0;
let readingLastQuery = '';
let currentReadingArticle = null;
let readingShowZh = true;
let readingUserAnswers = {};
let readingGraded = false;
let readingKwDebounce = null;
let miniPopupEntry = null;

function setReadingMode(mode) {
  readingMode = mode;
  document.getElementById('btn-rd-mode-word').classList.toggle('active', mode === 'word');
  document.getElementById('btn-rd-mode-browse').classList.toggle('active', mode === 'browse');
  if (mode === 'word') {
    loadReadingList(currentWord, 1);
  } else {
    loadReadingList(document.getElementById('reading-keyword-input').value.trim(), 1);
  }
}

function setReadingSource(src) {
  currentReadingSource = src;
  document.querySelectorAll('#reading-source-row .word-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.source === src);
  });
  const kw = readingMode === 'word' ? currentWord : document.getElementById('reading-keyword-input').value.trim();
  loadReadingList(kw, 1);
}

function handleReadingKeyword(val) {
  if (val.trim()) setReadingMode('browse');
  clearTimeout(readingKwDebounce);
  readingKwDebounce = setTimeout(() => loadReadingList(val.trim(), 1), 180);
}

function turnReadingPage(delta) {
  const totalPages = Math.max(1, Math.ceil((readingMatchTotal || 0) / READING_PAGE_SIZE));
  const next = Math.max(1, Math.min(totalPages, readingPage + delta));
  if (next === readingPage) return;
  loadReadingList(readingLastQuery, next);
}

function updateReadingPagerUI() {
  const totalPages = Math.max(1, Math.ceil((readingMatchTotal || 0) / READING_PAGE_SIZE));
  const info = document.getElementById('reading-page-info');
  const prev = document.getElementById('btn-rd-prev');
  const next = document.getElementById('btn-rd-next');
  if (info) info.textContent = `第 ${readingPage}/${totalPages} 页`;
  if (prev) prev.disabled = readingPage <= 1;
  if (next) next.disabled = readingPage >= totalPages;
}

async function loadReadingList(query = '', page = 1) {
  const q = String(query || '').trim();
  readingPage = Math.max(1, page);
  readingLastQuery = q;
  const offset = (readingPage - 1) * READING_PAGE_SIZE;
  const url = `/api/reading/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(currentReadingSource)}&limit=${READING_PAGE_SIZE}&offset=${offset}`;
  const res = await api(url);
  if (!res.ok) return;
  if (typeof res.total === 'number') {
    const tq = (typeof res.total_questions === 'number') ? ` · ${res.total_questions.toLocaleString()} 题` : '';
    document.getElementById('reading-total-badge').textContent = `全库 ${res.total.toLocaleString()} 篇${tq}`;
  }
  readingResults = res.results || [];
  readingMatchTotal = (typeof res.match_total === 'number') ? res.match_total : readingResults.length;
  readingMatchQuestions = (typeof res.match_questions === 'number') ? res.match_questions : 0;

  // 若按当前单词搜无匹配，自动兜底展示当前来源的热门文章
  let fellBack = false;
  if (readingResults.length === 0 && q && readingPage === 1) {
    const fb = await api(`/api/reading/search?q=&source=${encodeURIComponent(currentReadingSource)}&limit=${READING_PAGE_SIZE}&offset=0`);
    if (fb.ok && (fb.results || []).length > 0) {
      readingResults = fb.results;
      readingMatchTotal = fb.match_total || readingResults.length;
      readingMatchQuestions = fb.match_questions || 0;
      readingLastQuery = '';
      fellBack = true;
    }
  }

  const scopeName = currentReadingSource || (q && !fellBack ? `关联「${q}」` : '全部语料');
  document.getElementById('reading-match-stats').textContent =
    `${scopeName}：命中 ${readingMatchTotal.toLocaleString()} 篇 · 共 ${readingMatchQuestions.toLocaleString()} 题`;
  document.getElementById('rd-target-word-label').textContent =
    fellBack ? `${q} (当前来源无直接命中，已展示推荐长文)` : (q || currentReadingSource || '全部文章');

  renderReadingChips();
  updateReadingPagerUI();
  if (readingResults.length > 0) {
    await openReadingArticle(readingResults[0].id);
  } else {
    document.getElementById('rd-title').textContent = '暂无匹配文章，请先切换来源或清空搜索关键词';
    document.getElementById('rd-passage-container').innerHTML = '';
    document.getElementById('rd-questions-wrap').classList.add('hidden');
  }
}

function renderReadingChips() {
  const box = document.getElementById('reading-list-row');
  box.innerHTML = '';
  readingResults.forEach(item => {
    const btn = document.createElement('button');
    btn.className = 'word-chip' + (currentReadingArticle && currentReadingArticle.id === item.id ? ' active' : '');
    const qTag = item.questionCount > 0 ? ` (${item.questionCount}题)` : '';
    const shortTitle = item.title.length > 26 ? item.title.slice(0, 26) + '…' : item.title;
    btn.textContent = `[${item.source || '阅读'}] ${shortTitle}${qTag}`;
    btn.title = `${item.title} (${item.level || item.source})`;
    btn.onclick = () => openReadingArticle(item.id);
    box.appendChild(btn);
  });
}

let currentReadingMarks = []; // [{articleId, word, surface, color, meaning, context}]
let dockState = { side: 'divider', top: 150, expandedWord: null };
let dockJumpIdx = {}; // word -> occurrence cursor

try {
  const savedDock = JSON.parse(localStorage.getItem('omni_dock_state') || 'null');
  if (savedDock && (savedDock.side === 'divider' || savedDock.side === 'right')) {
    dockState.side = savedDock.side;
    if (typeof savedDock.top === 'number') dockState.top = savedDock.top;
  }
} catch (_) {}

const MARK_COLOR_MAP = {
  yellow: { label: '黄', hex: '#EAB308', bg: '#FEF08A', cls: 'rd-mark-yellow' },
  red:    { label: '红', hex: '#EF4444', bg: '#FECACA', cls: 'rd-mark-red' },
  blue:   { label: '蓝', hex: '#3B82F6', bg: '#BFDBFE', cls: 'rd-mark-blue' },
  green:  { label: '绿', hex: '#22C55E', bg: '#BBF7D0', cls: 'rd-mark-green' },
  purple: { label: '紫', hex: '#A855F7', bg: '#E9D5FF', cls: 'rd-mark-purple' }
};

function saveDockLayout() {
  try { localStorage.setItem('omni_dock_state', JSON.stringify({ side: dockState.side, top: dockState.top })); } catch (_) {}
}

function positionDockedMarks() {
  const dock = document.getElementById('floating-marks-dock');
  if (!dock || dock.classList.contains('hidden')) return;
  const view = document.getElementById('view-english');
  const leftPane = view ? view.querySelector('.left-pane') : null;
  const maxTop = Math.max(76, window.innerHeight - dock.offsetHeight - 20);
  const clampedTop = Math.max(66, Math.min(maxTop, dockState.top));
  dock.style.top = `${clampedTop}px`;
  dock.style.right = 'auto';

  if (dockState.side === 'divider' && leftPane) {
    const r = leftPane.getBoundingClientRect();
    const w = dock.offsetWidth || 100;
    // 贴靠在左栏与右栏之间的竖向分割线上
    const x = Math.max(74, Math.min(window.innerWidth - w - 8, r.right - Math.round(w / 2)));
    dock.style.left = `${x}px`;
  } else {
    dock.style.left = 'auto';
    dock.style.right = '14px';
  }
}

function toggleDockEdge() {
  dockState.side = (dockState.side === 'divider') ? 'right' : 'divider';
  saveDockLayout();
  positionDockedMarks();
  showToast(dockState.side === 'divider' ? '📌 已挂靠至左侧分割线' : '📌 已挂靠至右侧边线');
}

function initDockDrag() {
  const handle = document.getElementById('dock-drag-handle');
  const dock = document.getElementById('floating-marks-dock');
  if (!handle || !dock || handle.dataset.bound) return;
  handle.dataset.bound = '1';

  let dragging = false, startX = 0, startY = 0, startLeft = 0, startTop = 0;
  handle.addEventListener('pointerdown', e => {
    if (e.target.tagName === 'BUTTON') return;
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    const rect = dock.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    dock.style.right = 'auto';
    dock.style.left = `${startLeft}px`;
    dock.style.top = `${startTop}px`;
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
  });
  handle.addEventListener('pointermove', e => {
    if (!dragging) return;
    const nx = Math.max(72, Math.min(window.innerWidth - (dock.offsetWidth || 90) - 6, startLeft + (e.clientX - startX)));
    const ny = Math.max(66, Math.min(window.innerHeight - 80, startTop + (e.clientY - startY)));
    dock.style.left = `${nx}px`;
    dock.style.top = `${ny}px`;
    dockState.top = ny;
  });
  const endDrag = e => {
    if (!dragging) return;
    dragging = false;
    try { if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId); } catch (_) {}
    const rect = dock.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const view = document.getElementById('view-english');
    const leftPane = view ? view.querySelector('.left-pane') : null;
    const dividerX = leftPane ? leftPane.getBoundingClientRect().right : window.innerWidth * 0.43;
    // 松手自动吸附到距离更近的左侧分割线或右侧窗口边线
    dockState.side = (Math.abs(center - dividerX) <= Math.abs(window.innerWidth - center)) ? 'divider' : 'right';
    saveDockLayout();
    positionDockedMarks();
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  window.addEventListener('resize', positionDockedMarks);
}

function getReadingMarkForToken(tokenLower) {
  return currentReadingMarks.find(m =>
    m.word === tokenLower || (m.surface && m.surface.toLowerCase() === tokenLower)
  ) || null;
}

function jumpToMarkedWordInArticle(mark) {
  const box = document.getElementById('rd-passage-container');
  if (!box || !mark) return;
  const targets = Array.from(box.querySelectorAll('[data-token]')).filter(el => {
    const tk = (el.dataset.token || '').toLowerCase();
    return tk === mark.word || (mark.surface && tk === mark.surface.toLowerCase());
  });
  if (targets.length === 0) {
    showToast(`当前文章正文未定位到「${mark.surface || mark.word}」`);
    return;
  }
  const curIdx = dockJumpIdx[mark.word] || 0;
  const el = targets[curIdx % targets.length];
  dockJumpIdx[mark.word] = (curIdx + 1) % targets.length;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('rd-jump-flash');
  void el.offsetWidth;
  el.classList.add('rd-jump-flash');
  setTimeout(() => el.classList.remove('rd-jump-flash'), 1800);
}

function renderDockedMarks() {
  initDockDrag();
  const dock = document.getElementById('floating-marks-dock');
  const listEl = document.getElementById('dock-marks-list');
  const cntEl = document.getElementById('dock-marks-count');
  const viewEng = document.getElementById('view-english');
  const engVisible = viewEng && !viewEng.classList.contains('hidden');

  if (!dock || !listEl) return;
  if (!engVisible || !currentReadingArticle || currentReadingMarks.length === 0) {
    dock.classList.add('hidden');
    return;
  }
  dock.classList.remove('hidden');
  if (cntEl) cntEl.textContent = String(currentReadingMarks.length);
  listEl.innerHTML = '';

  currentReadingMarks.forEach(m => {
    const cInfo = MARK_COLOR_MAP[m.color] || MARK_COLOR_MAP.yellow;
    const isExp = (dockState.expandedWord === m.word);
    const card = document.createElement('div');
    card.className = 'dock-mark-card' + (isExp ? ' expanded' : '');
    card.style.borderLeftColor = cInfo.hex;

    if (!isExp) {
      // 默认精简挂件状态：仅显示颜色圆点与单词本身
      card.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <span style="display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:11.5px;">
            <span style="width:7px;height:7px;border-radius:50%;background:${cInfo.hex};flex-shrink:0;"></span>
            ${escapeXml(m.surface || m.word)}
          </span>
        </div>
      `;
      card.title = '点击展开在本文中的意思；再点击跳转原文位置';
      card.onclick = e => {
        e.stopPropagation();
        dockState.expandedWord = m.word;
        renderDockedMarks();
      };
    } else {
      // 第一次点击展开：显示单词、本文中文释义与原句上下文；再次点击直跳原文位置
      card.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <strong style="font-size:13px;display:inline-flex;align-items:center;gap:5px;">
            <span style="width:8px;height:8px;border-radius:50%;background:${cInfo.hex};"></span>
            ${escapeXml(m.word)}${m.surface && m.surface.toLowerCase() !== m.word ? ` <span class="mono" style="font-size:10px;opacity:0.65;">(${escapeXml(m.surface)})</span>` : ''}
          </strong>
          <div style="display:flex;align-items:center;gap:3px;">
            <button type="button" class="btn-subtle" style="padding:1px 5px;font-size:10px;" title="朗读">🔊</button>
            <button type="button" class="btn-subtle" style="padding:1px 5px;font-size:10px;" title="取消标记">✕</button>
          </div>
        </div>
        <div style="margin-top:4px;font-size:11.5px;color:var(--text-primary);font-weight:500;line-height:1.45;">
          ${escapeXml(m.meaning || '暂无释义')}
        </div>
        ${m.context ? `<div style="margin-top:4px;padding:4px 6px;border-radius:6px;background:var(--bg-subtle);font-size:10.5px;color:var(--text-secondary);line-height:1.45;font-style:italic;">${escapeXml(m.context)}</div>` : ''}
        <div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;font-size:10.5px;color:var(--blue);font-weight:600;">
          <span>📍 再点击直跳文中所在处 ›</span>
          <span onclick="event.stopPropagation(); dockState.expandedWord=null; renderDockedMarks();" style="color:var(--text-muted);padding:0 3px;">收起</span>
        </div>
      `;
      const btns = card.querySelectorAll('button');
      btns[0].onclick = e => { e.stopPropagation(); speakWord(m.word); };
      btns[1].onclick = e => { e.stopPropagation(); saveArticleWordMark(m.word, m.surface || m.word, '', m.meaning, m.context); };
      card.onclick = e => {
        e.stopPropagation();
        jumpToMarkedWordInArticle(m);
      };
    }
    listEl.appendChild(card);
  });

  requestAnimationFrame(positionDockedMarks);
}

async function saveArticleWordMark(word, surface, color, meaning, context) {
  if (!currentReadingArticle) return;
  const res = await api('/api/reading/mark', {
    method: 'POST',
    body: JSON.stringify({
      article_id: currentReadingArticle.id,
      word,
      surface,
      color,
      meaning,
      context
    })
  });
  if (res.ok) {
    currentReadingMarks = res.marks || [];
    if (color) {
      dockState.expandedWord = null;
      showToast(`🏷 已用${(MARK_COLOR_MAP[color] || {}).label || ''}色标记「${surface || word}」并挂至边栏`);
    } else {
      if (dockState.expandedWord === word) dockState.expandedWord = null;
      showToast(`已移除「${word}」标记`);
    }
    renderActiveReading();
    renderDockedMarks();
  }
}

function extractContextSentence(text, surfaceWord) {
  if (!text || !surfaceWord) return '';
  const esc = surfaceWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sents = String(text).split(/(?<=[.!?])\s+|\n+/);
  const re = new RegExp(`\\b${esc}\\b`, 'i');
  const hit = sents.find(s => re.test(s));
  return hit ? hit.trim().slice(0, 180) : '';
}

async function openReadingArticle(id) {
  closeReadingMiniPopup();
  const res = await api(`/api/reading/item?id=${id}`);
  if (!res.ok || !res.article) return;
  currentReadingArticle = res.article;
  currentReadingMarks = res.marks || [];
  dockState.expandedWord = null;
  dockJumpIdx = {};
  readingUserAnswers = {};
  readingGraded = false;
  readingShowZh = true;
  renderReadingChips();
  renderActiveReading();
  renderDockedMarks();
}

function toggleReadingZh() {
  readingShowZh = !readingShowZh;
  renderActiveReading();
}

function speakFullReading() {
  if (!currentReadingArticle || !currentReadingArticle.passageEn) return;
  const clean = currentReadingArticle.passageEn.replace(/_/g, ' blank ');
  speakWord(clean.slice(0, 2800), 'en-US');
}

function closeReadingMiniPopup() {
  const pop = document.getElementById('rd-mini-popup');
  if (pop) pop.classList.add('hidden');
  miniPopupEntry = null;
}

function pinWordFromMiniPopup() {
  if (!miniPopupEntry) return;
  applyWordDetail(miniPopupEntry, true, true);
  showToast(`📌 已将「${miniPopupEntry.word}」固定到当前记忆卡片`);
  closeReadingMiniPopup();
}

async function saveMiniPopupWordToVault() {
  if (!miniPopupEntry) return;
  const res = await api('/api/dict/append-vocab', {
    method: 'POST',
    body: JSON.stringify({
      word: miniPopupEntry.word,
      ipa: miniPopupEntry.ipa || '',
      pos: miniPopupEntry.pos || '',
      note: miniPopupEntry.note || ''
    })
  });
  if (res.ok) {
    if (res.synced_to_vault === false) {
      showToast(`💾 已保存「${miniPopupEntry.word}」至本地词库（尚未绑定知识库文件夹）`);
      return;
    }
    if (res.tree) { appState.tree = res.tree; renderVaultTree(); }
    showToast(`✎ 已将「${miniPopupEntry.word}」写入 Vocabulary.md`);
  }
}

async function lookupWordFromReading(word, anchorEl = null) {
  const surface = String(word || '').replace(/[^a-zA-Z'-]/g, '');
  const clean = surface.toLowerCase();
  if (!clean) return;
  const res = await api(`/api/dict/search?q=${encodeURIComponent(clean)}&limit=1`);
  if (!res.ok || !res.results || res.results.length === 0) {
    showToast(`词库中暂未收录「${clean}」`);
    return;
  }
  const fullRes = await api(`/api/dict/word?w=${encodeURIComponent(res.results[0].word)}`);
  const entry = (fullRes.ok && fullRes.entry) ? fullRes.entry : res.results[0];
  if (res.results[0].matchedFrom && !entry.matchedFrom) entry.matchedFrom = res.results[0].matchedFrom;
  entry._surface = surface;
  miniPopupEntry = entry;

  const pop = document.getElementById('rd-mini-popup');
  const box = document.getElementById('reading-reader-box');
  if (!pop || !box) return;

  const curMark = getReadingMarkForToken(entry.word) || getReadingMarkForToken(clean);
  const ctxSent = extractContextSentence(currentReadingArticle ? currentReadingArticle.passageEn : '', surface);
  entry._context = ctxSent;

  const swatchesHtml = Object.keys(MARK_COLOR_MAP).map(colKey => {
    const c = MARK_COLOR_MAP[colKey];
    const activeCls = (curMark && curMark.color === colKey) ? ' active' : '';
    return `<button type="button" class="color-swatch-btn${activeCls}" data-mark-color="${colKey}" style="background:${c.bg};border-color:${c.hex};" title="${c.label}色标记并挂边栏"></button>`;
  }).join('');

  const phrasesHtml = (entry.phrases || []).slice(0, 2)
    .map(p => `<div style="font-size:11px;color:var(--text-secondary);">• ${escapeXml(p.phrase)}：${escapeXml(p.translation || '')}</div>`)
    .join('');

  pop.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <strong style="font-size:15px;">${escapeXml(entry.word)}</strong>
        ${entry.ipa ? `<button type="button" onclick="speakWord('${escapeXml(entry.word)}','en-US')" class="mono ipa-pill" style="font-size:10.5px;">美 ${escapeXml(entry.ipa)}</button>` : ''}
        ${entry.tags ? `<span class="tech-pill mono" style="font-size:9.5px;">${escapeXml(entry.tags.split(' ').slice(0, 3).join(' '))}</span>` : ''}
      </div>
      <button type="button" onclick="closeReadingMiniPopup()" class="btn-subtle" style="padding:1px 6px;font-size:11px;">✕</button>
    </div>
    ${entry.matchedFrom ? `<div style="font-size:10.5px;color:var(--emerald);margin-top:3px;">↳ 词形还原自 ${escapeXml(entry.matchedFrom)}</div>` : ''}
    <div class="selectable-text" style="font-size:12px;margin-top:5px;line-height:1.5;color:var(--text-primary);font-weight:500;">${escapeXml(entry.pos || '暂无释义')}</div>
    ${phrasesHtml ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed var(--border-line);">${phrasesHtml}</div>` : ''}
    <div style="margin-top:7px;padding-top:6px;border-top:1px dashed var(--border-line);display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
      <span style="font-size:10.5px;color:var(--text-muted);font-weight:600;">🎨 颜色标记挂边栏:</span>
      ${swatchesHtml}
      ${curMark ? `<button type="button" data-mark-color="" class="btn-subtle" style="padding:1px 6px;font-size:10px;">清除</button>` : ''}
    </div>
    <div style="display:flex;align-items:center;gap:6px;margin-top:8px;flex-wrap:wrap;">
      <button type="button" onclick="speakWord('${escapeXml(entry.word)}','en-US')" class="btn-subtle" style="padding:2px 8px;font-size:10.5px;">🔊 朗读</button>
      <button type="button" onclick="pinWordFromMiniPopup()" class="btn-subtle" style="padding:2px 8px;font-size:10.5px;">📌 设为当前词</button>
      <button type="button" onclick="saveMiniPopupWordToVault()" class="btn-primary" style="padding:2px 8px;font-size:10.5px;">✎ 存生词本</button>
    </div>
  `;
  pop.querySelectorAll('[data-mark-color]').forEach(btn => {
    btn.onclick = () => {
      const col = btn.dataset.markColor || '';
      saveArticleWordMark(entry.word, entry._surface || entry.word, col, entry.pos || '', entry._context || '');
      closeReadingMiniPopup();
    };
  });
  pop.classList.remove('hidden');

  if (anchorEl && anchorEl.getBoundingClientRect) {
    const aRect = anchorEl.getBoundingClientRect();
    const bRect = box.getBoundingClientRect();
    let left = Math.max(8, Math.min(bRect.width - 332, aRect.left - bRect.left));
    let top = (aRect.bottom - bRect.top) + 6;
    if (top + pop.offsetHeight > box.offsetHeight - 10) {
      top = Math.max(8, (aRect.top - bRect.top) - pop.offsetHeight - 6);
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  } else {
    pop.style.left = '14px';
    pop.style.top = '14px';
  }
}

function buildTargetHighlightSet() {
  const set = new Set();
  if (currentWord) set.add(currentWord.toLowerCase());
  if (currentWordData && Array.isArray(currentWordData.forms)) {
    currentWordData.forms.forEach(f => {
      if (f.word) set.add(f.word.toLowerCase());
    });
  }
  return set;
}

function renderClickableEnFragment(text, targetSet) {
  const wrap = document.createDocumentFragment();
  const parts = String(text || '').split(/([A-Za-z]+(?:'[A-Za-z]+)?)/g);
  parts.forEach(p => {
    if (/^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(p)) {
      const span = document.createElement('span');
      const low = p.toLowerCase();
      const mark = getReadingMarkForToken(low);
      const isHit = targetSet.has(low);
      if (mark && MARK_COLOR_MAP[mark.color]) {
        span.className = `rd-word ${MARK_COLOR_MAP[mark.color].cls}`;
      } else {
        span.className = isHit ? 'rd-highlight' : 'rd-word';
      }
      span.dataset.token = low;
      span.textContent = p;
      span.title = mark ? `已标记 (${mark.meaning || mark.word}) · 点击查看` : `点击查词/标记: ${p}`;
      span.onclick = e => { e.stopPropagation(); lookupWordFromReading(p, span); };
      wrap.appendChild(span);
    } else if (p) {
      wrap.appendChild(document.createTextNode(p));
    }
  });
  return wrap;
}

function renderActiveReading() {
  const art = currentReadingArticle;
  if (!art) return;
  document.getElementById('rd-source-pill').textContent = art.source || '阅读';
  document.getElementById('rd-level-pill').textContent = [art.level, art.kind === 'cloze' ? '完形填空' : (art.kind === 'bilingual' ? '双语对照' : '精读')].filter(Boolean).join(' · ');
  document.getElementById('rd-title').textContent = art.title || '';

  const hasZh = !!(art.passageZh && art.passageZh.trim());
  const zhBtn = document.getElementById('btn-rd-toggle-zh');
  zhBtn.classList.toggle('hidden', !hasZh);
  zhBtn.textContent = readingShowZh ? '隐藏中文' : '显示中文';

  const container = document.getElementById('rd-passage-container');
  container.innerHTML = '';
  const targetSet = buildTargetHighlightSet();
  const qs = Array.isArray(art.questions) ? art.questions : [];

  if (art.kind === 'cloze' && qs.length > 0) {
    // CLOTH 完形填空：将文章中的 _ 替换为可下拉选择的 [1 ▼] 挖空控件
    const paras = String(art.passageEn || '').split(/\n{2,}|\r?\n/);
    let blankIdx = 0;
    paras.forEach(para => {
      if (!para.trim()) return;
      const pEl = document.createElement('p');
      pEl.style.margin = '0';
      const chunks = para.split(/(\b_\b|(?:\s|^)_(?=\s|[.,!?;:]|$))/g);
      chunks.forEach(seg => {
        if (seg.trim() === '_' && blankIdx < qs.length) {
          const leadSpace = seg.startsWith(' ') ? ' ' : '';
          if (leadSpace) pEl.appendChild(document.createTextNode(leadSpace));
          const qIndex = blankIdx++;
          const qObj = qs[qIndex];
          const sel = document.createElement('select');
          sel.className = 'rd-cloze-select';
          const chosen = readingUserAnswers[qIndex] || '';
          if (readingGraded) {
            sel.classList.add(chosen === qObj.answer ? 'ok' : 'err');
          }
          const emptyOpt = document.createElement('option');
          emptyOpt.value = '';
          emptyOpt.textContent = `[${qIndex + 1}]`;
          sel.appendChild(emptyOpt);
          const letters = 'ABCDEFGHIJKLMNO'.split('');
          (qObj.options || []).forEach((optText, oIdx) => {
            const opt = document.createElement('option');
            const code = letters[oIdx] || String(oIdx + 1);
            opt.value = code;
            opt.textContent = `${qIndex + 1}.${code} ${optText}`;
            if (chosen === code) opt.selected = true;
            sel.appendChild(opt);
          });
          sel.onchange = () => {
            readingUserAnswers[qIndex] = sel.value;
            if (readingGraded) { readingGraded = false; renderActiveReading(); }
          };
          pEl.appendChild(sel);
        } else {
          pEl.appendChild(renderClickableEnFragment(seg, targetSet));
        }
      });
      container.appendChild(pEl);
    });
  } else if (hasZh) {
    // 双语对照段落 (TED Talks / 带摘要外刊)
    const enParas = String(art.passageEn || '').split(/\n{2,}/).filter(s => s.trim());
    const zhParas = String(art.passageZh || '').split(/\n{2,}/).filter(s => s.trim());
    const count = Math.max(enParas.length, zhParas.length);
    for (let i = 0; i < count; i++) {
      const card = document.createElement('div');
      card.style.cssText = 'background:var(--bg-card);border:1px solid var(--border-line);border-radius:10px;padding:9px 12px;';
      if (enParas[i]) {
        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:8px;';
        const pEn = document.createElement('div');
        pEn.style.cssText = 'flex:1;line-height:1.75;';
        pEn.appendChild(renderClickableEnFragment(enParas[i], targetSet));
        const spk = document.createElement('button');
        spk.type = 'button';
        spk.className = 'btn-subtle';
        spk.style.cssText = 'padding:2px 6px;font-size:10px;flex-shrink:0;';
        spk.textContent = '🔊';
        spk.title = '朗读本段';
        spk.onclick = () => speakWord(enParas[i], 'en-US');
        topRow.appendChild(pEn);
        topRow.appendChild(spk);
        card.appendChild(topRow);
      }
      if (readingShowZh && zhParas[i]) {
        const pZh = document.createElement('div');
        pZh.style.cssText = 'margin-top:5px;padding-top:5px;border-top:1px dashed var(--border-line);font-size:12px;color:var(--text-secondary);line-height:1.6;';
        pZh.textContent = zhParas[i];
        card.appendChild(pZh);
      }
      container.appendChild(card);
    }
  } else {
    // 纯英文长文 / RACE 阅读理解 / SimpleWiki / BBC / 名著章节
    const paras = String(art.passageEn || '').split(/\n{2,}|\r?\n/).filter(s => s.trim());
    paras.forEach(para => {
      const pEl = document.createElement('p');
      pEl.style.margin = '0';
      pEl.appendChild(renderClickableEnFragment(para, targetSet));
      container.appendChild(pEl);
    });
  }

  // 渲染题目区 (RACE / CLOTH)
  const qWrap = document.getElementById('rd-questions-wrap');
  const qBox = document.getElementById('rd-questions-container');
  const scoreBadge = document.getElementById('rd-score-badge');
  qBox.innerHTML = '';
  if (qs.length === 0) {
    qWrap.classList.add('hidden');
    return;
  }
  qWrap.classList.remove('hidden');
  document.getElementById('rd-questions-title').textContent =
    art.kind === 'cloze' ? `📝 完形填空选项 (${qs.length} 空，支持文中或下方点选)` : `📝 阅读理解单选 (${qs.length} 题)`;

  if (readingGraded) {
    let okCnt = 0;
    qs.forEach((q, idx) => { if (readingUserAnswers[idx] === q.answer) okCnt++; });
    const pct = Math.round((okCnt / qs.length) * 100);
    scoreBadge.textContent = `得分 ${okCnt}/${qs.length} (${pct}%)`;
    scoreBadge.classList.remove('hidden');
  } else {
    scoreBadge.classList.add('hidden');
  }

  const letters = 'ABCDEFGHIJKLMNO'.split('');
  const isWordBankCloze = (art.kind === 'cloze' && qs.length > 0 && (qs[0].options || []).length > 5);
  if (isWordBankCloze) {
    const bankCard = document.createElement('div');
    bankCard.style.cssText = 'background:var(--bg-card);border:1px solid var(--border-line);border-radius:10px;padding:10px 12px;';
    const bankTitle = document.createElement('div');
    bankTitle.style.cssText = 'font-size:11.5px;font-weight:700;margin-bottom:6px;color:var(--text-secondary);';
    bankTitle.textContent = '📚 选词填空备选词库 (请在上方文章下拉框作答)：';
    bankCard.appendChild(bankTitle);
    const bankGrid = document.createElement('div');
    bankGrid.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 8px;font-size:11.5px;';
    (qs[0].options || []).forEach((w, oIdx) => {
      const sp = document.createElement('span');
      sp.className = 'mono';
      sp.innerHTML = `<strong>${letters[oIdx] || (oIdx + 1)}.</strong> ${escapeXml(w)}`;
      bankGrid.appendChild(sp);
    });
    bankCard.appendChild(bankGrid);
    qBox.appendChild(bankCard);
  }

  qs.forEach((q, idx) => {
    const qCard = document.createElement('div');
    qCard.style.cssText = 'background:var(--bg-card);border:1px solid var(--border-line);border-radius:10px;padding:10px 12px;';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:6px;line-height:1.5;';
    title.textContent = art.kind === 'cloze'
      ? `第 ${idx + 1} 空：${readingUserAnswers[idx] ? '已选 ' + readingUserAnswers[idx] : '请在上方文中选择'}`
      : `Q${idx + 1}. ${q.question || ''}`;
    qCard.appendChild(title);

    if (!isWordBankCloze) {
      const optList = q.options || [];
      const optGrid = document.createElement('div');
      optGrid.style.cssText = (optList.length > 5)
        ? 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;'
        : (art.kind === 'cloze'
          ? 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;'
          : 'display:flex;flex-direction:column;gap:5px;');
      optList.forEach((optText, oIdx) => {
        const code = letters[oIdx] || String(oIdx + 1);
        const cleanOpt = String(optText || '').replace(/^\([A-E]\)\s*/i, '');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rd-opt-btn';
        const chosen = readingUserAnswers[idx];
        if (readingGraded) {
          if (code === q.answer) btn.classList.add('correct');
          else if (chosen === code && chosen !== q.answer) btn.classList.add('wrong');
        } else if (chosen === code) {
          btn.classList.add('selected');
        }
        btn.innerHTML = `<span class="mono" style="font-weight:700;flex-shrink:0;">${code}.</span><span>${escapeXml(cleanOpt)}</span>`;
        btn.onclick = () => {
          readingUserAnswers[idx] = code;
          if (readingGraded) readingGraded = false;
          renderActiveReading();
        };
        optGrid.appendChild(btn);
      });
      qCard.appendChild(optGrid);
    }

    if (readingGraded) {
      const ansTip = document.createElement('div');
      const ok = readingUserAnswers[idx] === q.answer;
      ansTip.style.cssText = `margin-top:6px;font-size:11px;font-weight:600;color:${ok ? '#047857' : '#B91C1C'};`;
      ansTip.textContent = ok ? `✓ 回答正确 (${q.answer})` : `✗ 正确答案：${q.answer}`;
      qCard.appendChild(ansTip);
      if (q.explanation) {
        const expEl = document.createElement('div');
        expEl.style.cssText = 'margin-top:5px;padding:7px 9px;border-radius:8px;background:var(--bg-subtle);font-size:11.5px;color:var(--text-secondary);line-height:1.55;';
        expEl.textContent = `解析：${q.explanation}`;
        qCard.appendChild(expEl);
      }
    }
    if (!isWordBankCloze || readingGraded || readingUserAnswers[idx]) {
      qBox.appendChild(qCard);
    }
  });
}

function gradeCurrentReading() {
  if (!currentReadingArticle || !Array.isArray(currentReadingArticle.questions) || currentReadingArticle.questions.length === 0) return;
  readingGraded = true;
  renderActiveReading();
  const qs = currentReadingArticle.questions;
  let okCnt = 0;
  qs.forEach((q, idx) => { if (readingUserAnswers[idx] === q.answer) okCnt++; });
  showToast(`批改完成：答对 ${okCnt} / ${qs.length} 题`);
}

function resetCurrentReadingAnswers() {
  readingUserAnswers = {};
  readingGraded = false;
  renderActiveReading();
}

