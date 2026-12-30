// ============================================================================
// English SQLite3 离线词库 & 音标联动 & 生词本
// ============================================================================
async function selectWordChip(w) {
  if (!w) return;
  if (!w._hydrated && (!w.sentences || w.sentences.length === 0) && (!w.phrases || w.phrases.length === 0)) {
    const res = await api('/api/dict/word?w=' + encodeURIComponent(w.word));
    if (res.ok && res.entry) {
      const full = res.entry;
      if (w.matchedFrom && !full.matchedFrom) full.matchedFrom = w.matchedFrom;
      full._hydrated = true;
      const idx = (appState.words || []).findIndex(item => item.word === w.word);
      if (idx >= 0) appState.words[idx] = full;
      applyWordDetail(full, true);
      return;
    }
  }
  applyWordDetail(w, true);
}

function renderWordChips(words) {
  const row = document.getElementById('word-chips-row');
  row.innerHTML = '';
  words.forEach(w => {
    const b = document.createElement('button');
    b.className = 'word-chip' + (w.word === currentWord ? ' active' : '');
    b.title = [w.word, w.ipa, w.pos].filter(Boolean).join(' · ');
    b.textContent = (w.marked ? '★ ' : '') + w.word + (w.ipa ? ' ' + w.ipa : '');
    b.onclick = () => selectWordChip(w);
    row.appendChild(b);
  });
}

function applyWordDetail(item, syncCube = false, keepReading = false) {
  if (!item) return;
  currentWord = item.word;
  currentWordData = item;
  document.getElementById('detail-word-title').textContent = item.word;
  const usEl = document.getElementById('detail-word-ipa');
  if (item.ipa) {
    usEl.textContent = `美 ${item.ipa}`;
    usEl.classList.remove('hidden');
  } else {
    usEl.classList.add('hidden');
  }
  const ukEl = document.getElementById('detail-word-uk-ipa');
  if (item.ukIpa && item.ukIpa !== item.ipa) {
    ukEl.textContent = `英 ${item.ukIpa}`;
    ukEl.classList.remove('hidden');
  } else {
    ukEl.classList.add('hidden');
  }

  const mfEl = document.getElementById('detail-matched-from');
  if (item.matchedFrom) {
    mfEl.textContent = `↳ 由「${item.matchedFrom}」词形还原查得原形`;
    mfEl.classList.remove('hidden');
  } else {
    mfEl.classList.add('hidden');
  }

  const tagsEl = document.getElementById('detail-word-tags');
  tagsEl.textContent = item.tags || '';
  tagsEl.classList.toggle('hidden', !item.tags);
  document.getElementById('detail-word-pos').textContent = item.pos || '';

  // 词形变化胶囊 (word_forms / ECDICT exchange)
  const formsWrap = document.getElementById('detail-forms-wrap');
  const formsBox = document.getElementById('detail-word-forms');
  const forms = item.forms || [];
  formsBox.innerHTML = '';
  if (forms.length > 0) {
    formsWrap.classList.remove('hidden');
    forms.forEach(fm => {
      const chip = document.createElement('span');
      chip.className = 'tech-pill mono';
      chip.textContent = `${fm.label}: ${fm.word}`;
      formsBox.appendChild(chip);
    });
  } else {
    formsWrap.classList.add('hidden');
  }

  // 核心搭配 (word_phrases 表优先，兜底 usage)
  const phrases = (item.phrases && item.phrases.length > 0)
    ? item.phrases.map(p => `• ${p.phrase}${p.translation ? '：' + p.translation : ''}`)
    : (item.usage || []);
  const usageEl = document.getElementById('detail-word-usage');
  usageEl.innerHTML = phrases.length > 0
    ? phrases.map(u => `<li>${escapeXml(u)}</li>`).join('')
    : '<li style="color:var(--text-muted);">暂无搭配记录</li>';

  // 助记、同根词、近义词
  const extraEl = document.getElementById('detail-word-extra');
  const extraLines = [];
  if (item.remMethod) extraLines.push(`<div><strong>💡 助记：</strong>${escapeXml(item.remMethod)}</div>`);
  if (item.relWords)  extraLines.push(`<div><strong>🌿 同根词：</strong>${escapeXml(item.relWords)}</div>`);
  if (item.syno)      extraLines.push(`<div><strong>🔁 近义词：</strong>${escapeXml(item.syno)}</div>`);
  if (extraLines.length > 0) {
    extraEl.innerHTML = extraLines.join('');
    extraEl.classList.remove('hidden');
  } else {
    extraEl.classList.add('hidden');
  }

  // 中部：双语例句与真题句 (word_sentences 表优先)
  const sents = (item.sentences && item.sentences.length > 0)
    ? item.sentences
    : (item.exampleEn ? [{ en: item.exampleEn, zh: item.exampleZh || '', source: '精选例句' }] : []);
  document.getElementById('detail-sentences-count').textContent = `${sents.length} 条`;
  const sentBox = document.getElementById('detail-sentences-list');
  sentBox.innerHTML = '';
  if (sents.length === 0) {
    sentBox.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">当前词条暂无例句，导入 kajweb/dict 词书后可显示精选与历年真题例句。</div>';
  } else {
    sents.forEach(sn => {
      const card = document.createElement('div');
      card.style.cssText = 'background:var(--bg-subtle);padding:10px 12px;border-radius:11px;';
      card.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
          <span class="tech-pill mono" style="font-size:10px;">${escapeXml(sn.source || '精选例句')}</span>
          <button type="button" class="btn-subtle" style="padding:2px 7px;font-size:10.5px;">🔊 朗读例句</button>
        </div>
        <p style="margin:0;font-size:12px;font-style:italic;font-weight:500;line-height:1.55;">${escapeXml(sn.en)}</p>
        ${sn.zh ? `<p style="margin:4px 0 0 0;font-size:11.5px;color:var(--text-secondary);line-height:1.5;">${escapeXml(sn.zh)}</p>` : ''}
      `;
      card.querySelector('button').onclick = () => speakWord(sn.en);
      sentBox.appendChild(card);
    });
  }

  document.getElementById('word-note-textarea').value = item.note || '';
  document.getElementById('word-match-summary').textContent = `${item.word} ${item.ipa} — ${(item.pos || '').split('(')[0].trim()}`;
  document.getElementById('cube-mark-label').textContent = item.marked ? '★ 已标记方块' : '☆ 添加方块标记';
  document.getElementById('btn-favorite-word').textContent = item.favorite ? '★ 已重点收藏' : '☆ 收藏单词';
  syncPinnedWordBanner(item);
  renderWordChips(appState.words || []);
  if (syncCube) {
    focusWordOnCube(item.word, item.ipa || '');
  }
  if (!keepReading && typeof readingMode !== 'undefined' && readingMode === 'word') {
    loadReadingList(item.word, 1);
  } else if (keepReading && currentReadingArticle) {
    renderActiveReading();
  }
}

function syncPinnedWordBanner(item) {
  if (!item) return;
  const t = document.getElementById('pinned-word-title');
  const p = document.getElementById('pinned-word-ipa');
  const tg = document.getElementById('pinned-word-tags');
  const pos = document.getElementById('pinned-word-pos');
  if (t) t.textContent = item.word || '';
  if (p) {
    p.textContent = item.ipa ? `${item.ipa}` : '';
    p.classList.toggle('hidden', !item.ipa);
  }
  if (tg) {
    tg.textContent = item.tags || '';
    tg.classList.toggle('hidden', !item.tags);
  }
  if (pos) pos.textContent = (item.pos || '').slice(0, 75);
}

const wordPager = {
  mode: 'search', // 'search' | 'phonetic' | 'similar'
  page: 1,
  limit: 50,
  total: 0,
  combo: '',
  ipa: '',
  anchor: ''
};

function updateWordPagerUI() {
  const totalPages = Math.max(1, Math.ceil((wordPager.total || 0) / wordPager.limit));
  const infoEl = document.getElementById('word-page-info');
  const prevBtn = document.getElementById('btn-word-prev');
  const nextBtn = document.getElementById('btn-word-next');
  if (infoEl) infoEl.textContent = `第 ${wordPager.page}/${totalPages} 页`;
  if (prevBtn) prevBtn.disabled = wordPager.page <= 1;
  if (nextBtn) nextBtn.disabled = wordPager.page >= totalPages;
  const simBtn = document.getElementById('btn-similar-mode');
  if (simBtn) simBtn.classList.toggle('active', wordPager.mode === 'similar');
}

function turnWordPage(delta) {
  const totalPages = Math.max(1, Math.ceil((wordPager.total || 0) / wordPager.limit));
  const next = Math.max(1, Math.min(totalPages, wordPager.page + delta));
  if (next === wordPager.page) return;
  if (wordPager.mode === 'phonetic') {
    filterWordsByPhonetic(wordPager.combo, wordPager.ipa, next);
  } else if (wordPager.mode === 'similar') {
    loadSimilarWords(wordPager.anchor || currentWord, next);
  } else {
    runWordQuery(document.getElementById('word-search-input').value.trim(), next);
  }
}

function changeWordPageSize(sz) {
  wordPager.limit = Math.max(10, Math.min(100, parseInt(sz, 10) || 50));
  if (wordPager.mode === 'phonetic') {
    filterWordsByPhonetic(wordPager.combo, wordPager.ipa, 1);
  } else if (wordPager.mode === 'similar') {
    loadSimilarWords(wordPager.anchor || currentWord, 1);
  } else {
    runWordQuery(document.getElementById('word-search-input').value.trim(), 1);
  }
}

function toggleSimilarMode() {
  if (wordPager.mode === 'similar') {
    runWordQuery(document.getElementById('word-search-input').value.trim(), 1);
  } else {
    const anchor = currentWord || document.getElementById('word-search-input').value.trim() || 'insight';
    loadSimilarWords(anchor, 1);
  }
}

async function loadSimilarWords(anchor, page = 1) {
  document.getElementById('phonetic-filter-banner').classList.add('hidden');
  wordPager.mode = 'similar';
  wordPager.page = Math.max(1, page);
  wordPager.anchor = anchor;
  const offset = (wordPager.page - 1) * wordPager.limit;
  const tag = (currentBookFilter && currentBookFilter !== '__MARKED__') ? currentBookFilter : '';
  const url = `/api/dict/similar?w=${encodeURIComponent(anchor)}&tag=${encodeURIComponent(tag)}&limit=${wordPager.limit}&offset=${offset}`;
  const res = await api(url);
  if (res.ok) {
    appState.words = res.results || [];
    wordPager.total = (typeof res.match_total === 'number') ? res.match_total : appState.words.length;
    document.getElementById('word-match-count').textContent = `形近「${anchor}」共 ${wordPager.total} 词`;
    renderWordChips(appState.words);
    updateWordPagerUI();
    if (appState.words.length > 0 && page === 1) {
      showToast(`≈ 已按拼写长相相近排序展示「${anchor}」的 ${wordPager.total} 个形近词`);
    }
  }
}

async function filterWordsByPhonetic(combo, ipa, page = 1) {
  wordPager.mode = 'phonetic';
  wordPager.page = Math.max(1, page);
  wordPager.combo = combo;
  wordPager.ipa = ipa;
  const offset = (wordPager.page - 1) * wordPager.limit;
  const url = `/api/dict/by-phonetic?combo=${encodeURIComponent(combo)}&ipa=${encodeURIComponent(ipa)}&limit=${wordPager.limit}&offset=${offset}`;
  const res = await api(url);
  if (res.ok) {
    appState.words = res.results || [];
    const matchTotal = (typeof res.match_total === 'number') ? res.match_total : appState.words.length;
    wordPager.total = matchTotal;
    const banner = document.getElementById('phonetic-filter-banner');
    banner.classList.remove('hidden');
    document.getElementById('phonetic-filter-label').textContent =
      `音标 / 组合筛选「${combo} ${ipa}」— 共匹配 ${matchTotal} 个单词（支持翻页查看全部）`;
    document.getElementById('word-match-count').textContent = `音标共 ${matchTotal} 词`;
    renderWordChips(appState.words);
    updateWordPagerUI();
    if (appState.words.length > 0) {
      applyWordDetail(appState.words[0], false);
    } else {
      document.getElementById('word-match-summary').textContent = `当前词库暂无匹配「${combo} ${ipa}」的词条，可先导入扩展词库`;
    }
    if (page === 1) showToast(`已匹配含「${combo} ${ipa}」的 ${matchTotal} 个单词`);
  }
}

function clearPhoneticFilter() {
  document.getElementById('phonetic-filter-banner').classList.add('hidden');
  runWordQuery(document.getElementById('word-search-input').value.trim(), 1);
}

async function runWordQuery(q, page = 1) {
  document.getElementById('phonetic-filter-banner').classList.add('hidden');
  wordPager.mode = 'search';
  wordPager.page = Math.max(1, page);
  const offset = (wordPager.page - 1) * wordPager.limit;
  const markedOnly = (currentBookFilter === '__MARKED__') ? '1' : '0';
  const tag = (currentBookFilter && currentBookFilter !== '__MARKED__') ? currentBookFilter : '';
  const url = `/api/dict/search?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}&marked=${markedOnly}&limit=${wordPager.limit}&offset=${offset}`;
  const res = await api(url);
  if (res.ok) {
    appState.words = res.results || [];
    if (typeof res.total === 'number') {
      document.getElementById('dict-total-badge').textContent = `SQLite3 词库 (${res.total} 词)`;
    }
    const matchTotal = (typeof res.match_total === 'number') ? res.match_total : appState.words.length;
    wordPager.total = matchTotal;
    renderWordChips(appState.words);
    updateWordPagerUI();
    document.getElementById('word-match-count').textContent = `共 ${matchTotal} 词`;
    if (appState.words.length > 0) {
      applyWordDetail(appState.words[0], false);
    } else {
      document.getElementById('word-match-summary').textContent = `未找到匹配「${q}」的词条`;
    }
    if (page === 1) {
      const typedLetters = q.replace(/[^a-zA-Z]/g, '');
      const exactMatch = (appState.words || []).find(w => w.word.toLowerCase() === typedLetters.toLowerCase());
      focusWordOnCube(typedLetters, exactMatch ? (exactMatch.ipa || '') : '');
    }
  }
}

function setBookFilter(book) {
  currentBookFilter = book;
  document.querySelectorAll('#book-filter-row .word-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.book === book);
  });
  runWordQuery(document.getElementById('word-search-input').value.trim());
}

function openDictImportModal() {
  document.getElementById('dict-import-modal').classList.remove('hidden');
}

async function doImportDict(payload) {
  showToast('正在批量导入词库至 SQLite3...');
  const res = await api('/api/dict/import', { method: 'POST', body: JSON.stringify(payload) });
  if (res.ok) {
    closeModal('dict-import-modal');
    document.getElementById('dict-total-badge').textContent = `SQLite3 词库 (${res.total} 词)`;
    showToast(`导入成功！新增/更新 ${res.imported} 词，总计 ${res.total} 词`);
    await runWordQuery('');
  } else if (!res.cancelled) {
    showToast('导入失败：' + (res.error || '格式不支持或路径无效'));
  }
}

function pickAndImportDict() {
  const book_tag = document.getElementById('dict-import-tag').value;
  doImportDict({ pick: true, book_tag });
}

function importDictFromPath() {
  const path = document.getElementById('dict-import-path').value.trim();
  const book_tag = document.getElementById('dict-import-tag').value;
  if (!path) { showToast('请输入词库文件路径或点击“选择文件并导入”'); return; }
  doImportDict({ path, book_tag });
}

async function loadWordFromBackend(word) {
  const res = await api('/api/dict/word?w=' + encodeURIComponent(word));
  if (res.ok && res.entry) applyWordDetail(res.entry, true);
}

let searchDebounce = null;
function handleWordSearch(val) {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => runWordQuery(val.trim()), 150);
}

async function toggleWordCubeMark() {
  if (!currentWordData) return;
  const next = !currentWordData.marked;
  const res = await api('/api/dict/mark', { method: 'POST', body: JSON.stringify({ word: currentWord, marked: next }) });
  if (res.ok) {
    currentWordData.marked = next;
    const hit = appState.words.find(w => w.word === currentWord);
    if (hit) hit.marked = next;
    applyWordDetail(currentWordData);
    showToast(next ? `❖ 已为「${currentWord}」挂载方块标记` : `已取消「${currentWord}」方块标记`);
  }
}

async function toggleFavoriteWord() {
  if (!currentWordData) return;
  const next = !currentWordData.favorite;
  const res = await api('/api/dict/favorite', { method: 'POST', body: JSON.stringify({ word: currentWord, favorite: next }) });
  if (res.ok) {
    currentWordData.favorite = next;
    applyWordDetail(currentWordData);
    showToast(next ? `★ 已将「${currentWord}」加入重点收藏` : `已取消收藏「${currentWord}」`);
  }
}

async function saveCurrentWordNote() {
  const note = document.getElementById('word-note-textarea').value;
  const res = await api('/api/dict/note', { method: 'POST', body: JSON.stringify({ word: currentWord, note }) });
  if (res.ok) {
    if (currentWordData) currentWordData.note = note;
    showToast(`💾 已保存「${currentWord}」笔记至 SQLite3`);
  }
}

async function appendWordToVault() {
  if (!currentWordData) return;
  const note = document.getElementById('word-note-textarea').value;
  const res = await api('/api/dict/append-vocab', {
    method: 'POST',
    body: JSON.stringify({
      word: currentWordData.word,
      ipa: currentWordData.ipa,
      pos: currentWordData.pos,
      note
    })
  });
  if (res.ok) {
    if (res.synced_to_vault === false) {
      showToast(`💾 已保存「${currentWordData.word}」至本地词库（尚未绑定知识库文件夹）`);
      return;
    }
    if (res.tree) {
      appState.tree = res.tree;
      recordVaultTreeSnapshot(res.tree);
      renderVaultTree();
    }
    showToast(`✎ 已将「${currentWordData.word}」真实写入 Vocabulary.md`);
  }
}

function speakWord(text, lang = 'en-US') {
  const spoken = String(text || '').trim();
  if (!spoken) return;
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(spoken);
    u.lang = lang;
    u.rate = 0.92;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const exactVoice = voices.find(v => (v.lang || '').toLowerCase() === lang.toLowerCase())
      || voices.find(v => (v.lang || '').toLowerCase().startsWith('en'));
    if (exactVoice) u.voice = exactVoice;
    window.speechSynthesis.speak(u);
    showToast(`🔊 正在朗读: ${spoken} (${lang === 'en-GB' ? '英式' : '美式'})`);
  } else {
    showToast('当前环境不支持语音朗读接口');
  }
}

function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

