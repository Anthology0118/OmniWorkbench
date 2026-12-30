// ============================================================================
// 知识库多格式互通编辑器 (Word / MD / LaTeX / PDF + WPS工具栏 + Figma算法画布)
// ============================================================================
let formatPainterSpec = null;
let wpsToolbarLock = false;
let editingAtomicEl = null; // currently editing CodeBox / MathBlock / FigmaBlock in Word view

function setDirty(dirty) {
  activeDocDirty = dirty;
  document.getElementById('doc-dirty-badge').classList.toggle('hidden', !dirty);
}

function showDocLoading(msg) {
  showToast(msg);
}

async function renderMdToWordDom(md) {
  const res = await api('/api/render-md', {
    method: 'POST',
    body: JSON.stringify({ markdown: md, doc_path: activeDocPath })
  });
  if (res.ok) {
    document.getElementById('word-rendered-body').innerHTML = res.html || '<p class="omni-p"><br/></p>';
    updateFormulasPanel(res.formulas || []);
    requestAnimationFrame(() => relayoutWordPages());
  }
}

async function openVaultFile(relPath) {
  const res = await api('/api/vault/file?path=' + encodeURIComponent(relPath));
  if (!res.ok) {
    showToast('打开失败：' + (res.error || '未知错误'));
    return;
  }
  activeDocPath = res.rel_path;
  currentWordPage = 1;
  document.getElementById('active-doc-tab').textContent = res.rel_path;
  document.getElementById('active-doc-tab').title = res.abs_path;
  document.getElementById('md-source-editor').value = res.markdown || '';
  document.getElementById('word-rendered-body').innerHTML = res.html || '<p class="omni-p"><br/></p>';
  updateFormulasPanel(res.formulas || []);
  setDirty(false);
  renderVaultTree();
  hideFloatToolbar();
  requestAnimationFrame(() => {
    relayoutWordPages();
    goToWordPage(1);
  });
  showToast('已打开：' + res.rel_path);
}

async function openVaultByName(name) {
  const res = await api('/api/vault/resolve-wikilink', {
    method: 'POST',
    body: JSON.stringify({ name })
  });
  if (res.ok && res.rel_path) {
    await openVaultFile(res.rel_path);
  } else {
    showToast(res.error || ('未找到双链目标：' + name));
  }
}

function updateFormulasPanel(formulas) {
  const box = document.getElementById('doc-formulas-list');
  box.innerHTML = '';
  if (!formulas || formulas.length === 0) {
    box.innerHTML = '<div style="font-size:11.5px;color:var(--text-muted);">当前文档暂无 $$...$$ 或 $...$ 公式</div>';
    return;
  }
  formulas.forEach(f => {
    const d = document.createElement('div');
    d.className = 'simple-card mono selectable-text';
    d.style.fontSize = '11.5px';
    d.textContent = f;
    box.appendChild(d);
  });
}

function onMarkdownInput() {
  setDirty(true);
  clearTimeout(renderDebounce);
  renderDebounce = setTimeout(async () => {
    const md = document.getElementById('md-source-editor').value;
    await renderMdToWordDom(md);
    renderVaultTree();
  }, 180);
}

// ---------- Word DOM -> Clean Markdown Serializer ----------
function serializeInlineNodes(node) {
  let out = '';
  node.childNodes.forEach(ch => {
    if (ch.nodeType === Node.TEXT_NODE) {
      out += ch.textContent.replace(/\u200B/g, '');
      return;
    }
    if (ch.nodeType !== Node.ELEMENT_NODE) return;
    const tag = ch.tagName.toLowerCase();
    if (tag === 'br') {
      out += '<br/>';
      return;
    }
    if (ch.classList.contains('omni-wikilink')) {
      const target = ch.getAttribute('data-target') || ch.textContent.replace(/^\[\[|\]\]$/g, '');
      const label = ch.textContent.replace(/^\[\[|\]\]$/g, '');
      out += (label && label !== target) ? `[[${target}|${label}]]` : `[[${target}]]`;
      return;
    }
    if (ch.classList.contains('omni-inline-math')) {
      const tex = ch.getAttribute('data-tex') || '';
      if (tex) out += `$${tex}$`;
      return;
    }
    if (tag === 'img' || ch.classList.contains('omni-img-wrap')) {
      const img = tag === 'img' ? ch : ch.querySelector('img');
      if (img) {
        const raw = img.getAttribute('data-raw-src') || img.getAttribute('src') || '';
        const alt = img.getAttribute('alt') || 'image';
        out += `![${alt}](${raw})`;
      }
      return;
    }
    if (tag === 'a') {
      const href = ch.getAttribute('href') || '';
      out += `[${ch.textContent}](${href})`;
      return;
    }

    const inner = serializeInlineNodes(ch);
    if (!inner && tag !== 'br') return;

    if (tag === 'code') { out += '`' + inner + '`'; return; }
    if (tag === 'strong' || tag === 'b') { out += `**${inner}**`; return; }
    if (tag === 'em' || tag === 'i') { out += `*${inner}*`; return; }
    if (tag === 'u') { out += `<u>${inner}</u>`; return; }
    if (tag === 'del' || tag === 's' || tag === 'strike') { out += `~~${inner}~~`; return; }
    if (tag === 'sup') { out += `<sup>${inner}</sup>`; return; }
    if (tag === 'sub') { out += `<sub>${inner}</sub>`; return; }
    if (tag === 'mark') {
      const bg = ch.style.backgroundColor || '#FEF08A';
      out += `<mark style="background-color:${rgbToHex(bg)}">${inner}</mark>`;
      return;
    }
    if (tag === 'span' || tag === 'font') {
      const st = buildInlineSpanStyle(ch);
      if (st) out += `<span style="${st}">${inner}</span>`;
      else out += inner;
      return;
    }
    out += inner;
  });
  return out;
}

function rgbToHex(col) {
  if (!col) return '';
  col = col.trim();
  if (col.startsWith('#')) return col.toUpperCase();
  const m = col.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return col;
  return '#' + [m[1], m[2], m[3]].map(v => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function buildInlineSpanStyle(el) {
  let parts = [];
  let rawColor = '', rawBg = '', rawFont = '', rawSizePt = 0;

  if (el.tagName && el.tagName.toLowerCase() === 'font') {
    if (el.getAttribute('color')) rawColor = rgbToHex(el.getAttribute('color'));
    if (el.getAttribute('face')) rawFont = el.getAttribute('face').trim();
    const szAttr = parseInt(el.getAttribute('size') || '0', 10);
    const fontSzMap = { 1: 7.5, 2: 9, 3: 10.5, 4: 12, 5: 16, 6: 22, 7: 36 };
    if (fontSzMap[szAttr]) rawSizePt = fontSzMap[szAttr];
  }
  if (el.style) {
    if (el.style.color) rawColor = rgbToHex(el.style.color);
    if (el.style.backgroundColor) rawBg = rgbToHex(el.style.backgroundColor);
    if (el.style.fontFamily) {
      rawFont = el.style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    }
    if (el.style.fontSize) {
      const rawSz = el.style.fontSize.trim().toLowerCase();
      if (rawSz.endsWith('px')) rawSizePt = parseFloat(rawSz) * 0.75;
      else if (rawSz.endsWith('pt')) rawSizePt = parseFloat(rawSz);
      else if (!isNaN(parseFloat(rawSz))) rawSizePt = parseFloat(rawSz);
    }
  }

  // Omit default body styles (宋体 / Times New Roman / 五号 10.5pt / default dark text) so MD stays clean
  if (rawColor && rawColor !== '#111827' && rawColor !== '#000000') {
    parts.push('color:' + rawColor);
  }
  if (rawBg && rawBg !== 'TRANSPARENT' && rawBg !== '#FFFFFF') {
    parts.push('background-color:' + rawBg);
  }
  if (rawFont && rawFont !== '宋体' && rawFont !== 'SimSun' && rawFont !== 'Times New Roman') {
    parts.push(`font-family:'${rawFont}'`);
  }
  if (rawSizePt > 0 && Math.abs(rawSizePt - 10.5) >= 0.25) {
    parts.push('font-size:' + rawSizePt.toFixed(1).replace(/\.0$/, '') + 'pt');
  }
  return parts.join(';');
}

function extractBlockDirective(el) {
  if (!el || !el.getAttribute) return '';
  let kvs = [];
  const align = el.getAttribute('data-wp-align') || (el.style && el.style.textAlign) || '';
  if (align === 'center' || align === 'right' || align === 'justify') kvs.push('align=' + align);
  const lineRule = el.getAttribute('data-wp-line-rule') || '';
  const linePt = el.getAttribute('data-wp-line-pt') || '';
  const line = el.getAttribute('data-wp-line') || '';
  if ((lineRule === 'atLeast' || lineRule === 'exact') && linePt) {
    kvs.push(`line=${lineRule === 'atLeast' ? 'min' : 'exact'}:${parseFloat(linePt).toFixed(1)}pt`);
  } else if (line) {
    kvs.push('line=' + line);
  }
  const before = el.getAttribute('data-wp-before') || '';
  if (before !== '') kvs.push('before=' + before);
  const after = el.getAttribute('data-wp-after') || '';
  if (after !== '') kvs.push('after=' + after);
  const indent = el.getAttribute('data-wp-indent') || '';
  if (indent && parseFloat(indent) > 0) kvs.push('indent=' + indent);
  const font = el.getAttribute('data-wp-font') || '';
  if (font) kvs.push('font=' + font);
  const size = el.getAttribute('data-wp-size') || '';
  if (size) kvs.push('size=' + size);
  const border = el.getAttribute('data-wp-border') || '';
  if (border === '1') kvs.push('border=1');
  const bg = el.getAttribute('data-wp-bg') || '';
  if (bg) kvs.push('bg=' + rgbToHex(bg));
  return kvs.length > 0 ? `<!-- wp:${kvs.join(';')} -->\n` : '';
}

function serializeListNode(listEl, depth, outBlocks) {
  const isOl = listEl.tagName.toLowerCase() === 'ol';
  const indent = '  '.repeat(depth);
  let idx = 1;
  let isFirstLi = true;
  Array.from(listEl.children).forEach(ch => {
    const tag = ch.tagName ? ch.tagName.toLowerCase() : '';
    if (tag === 'ul' || tag === 'ol') {
      serializeListNode(ch, depth + 1, outBlocks);
      return;
    }
    if (tag !== 'li') return;
    if (isFirstLi) {
      const valAttr = ch.getAttribute('value');
      if (valAttr) idx = parseInt(valAttr, 10) || 1;
      isFirstLi = false;
    }

    // Extract direct inline content excluding nested ul/ol
    const clone = ch.cloneNode(true);
    clone.querySelectorAll(':scope > ul, :scope > ol, :scope > input.omni-task-cb').forEach(x => x.remove());
    const text = serializeInlineNodes(clone).replace(/(<br\/>)+$/g, '').trim();
    const dir = extractBlockDirective(ch);

    if (ch.classList.contains('omni-task-li') || listEl.classList.contains('omni-task-list')) {
      const cb = ch.querySelector('input.omni-task-cb');
      const checked = cb ? cb.checked : (ch.getAttribute('data-checked') === '1');
      outBlocks.push(`${dir}${indent}- [${checked ? 'x' : ' '}] ${text}`);
    } else if (isOl) {
      outBlocks.push(`${dir}${indent}${idx++}. ${text}`);
    } else {
      outBlocks.push(`${dir}${indent}- ${text}`);
    }

    Array.from(ch.children).forEach(sub => {
      const stag = sub.tagName ? sub.tagName.toLowerCase() : '';
      if (stag === 'ul' || stag === 'ol') serializeListNode(sub, depth + 1, outBlocks);
    });
  });
}

function serializeWordDomToMarkdown() {
  const root = document.getElementById('word-rendered-body');
  if (!root) return document.getElementById('md-source-editor').value;
  const blocks = [];

  root.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent.trim();
      if (t) blocks.push(t);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();

    if (node.classList.contains('omni-code-box')) {
      const lang = node.getAttribute('data-lang') || '';
      const code = node.getAttribute('data-code') ?? (node.querySelector('pre code')?.textContent || '');
      blocks.push('```' + lang + '\n' + code + '\n```');
      return;
    }
    if (node.classList.contains('omni-math-block')) {
      const tex = node.getAttribute('data-tex') || '';
      blocks.push('$$\n' + tex + '\n$$');
      return;
    }
    if (node.classList.contains('omni-figma-block')) {
      const json = node.getAttribute('data-figma-json') || '{}';
      blocks.push('```figma\n' + json + '\n```');
      return;
    }
    if (node.classList.contains('omni-pagebreak')) {
      blocks.push('<!-- pagebreak -->');
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      const lvl = parseInt(tag[1], 10);
      const dir = extractBlockDirective(node);
      const txt = serializeInlineNodes(node).replace(/(<br\/>)+$/g, '').trim();
      blocks.push(`${dir}${'#'.repeat(lvl)} ${txt}`);
      return;
    }
    if (tag === 'blockquote') {
      const dir = extractBlockDirective(node);
      const txt = serializeInlineNodes(node).replace(/<br\/>/g, '\n> ').trim();
      blocks.push(`${dir}> ${txt}`);
      return;
    }
    if (tag === 'hr') {
      blocks.push('---');
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const listLines = [];
      serializeListNode(node, 0, listLines);
      if (listLines.length > 0) blocks.push(listLines.join('\n'));
      return;
    }
    if (tag === 'table') {
      const trs = Array.from(node.querySelectorAll('tr'));
      if (trs.length === 0) return;
      const rows = [];
      const aligns = [];
      trs.forEach((tr, ri) => {
        const cells = Array.from(tr.children).map((td, ci) => {
          if (ri === 0) {
            const al = td.getAttribute('data-align') || td.style.textAlign || 'left';
            aligns[ci] = al;
          }
          return serializeInlineNodes(td).replace(/\|/g, '\\|').trim();
        });
        rows.push('| ' + cells.join(' | ') + ' |');
        if (ri === 0) {
          const sep = aligns.map(al => al === 'center' ? ':---:' : (al === 'right' ? '---:' : ':---'));
          rows.push('| ' + sep.join(' | ') + ' |');
        }
      });
      blocks.push(rows.join('\n'));
      return;
    }
    // Generic paragraph / div
    const dir = extractBlockDirective(node);
    const txt = serializeInlineNodes(node).replace(/(<br\/>)+$/g, '').trim();
    if (txt) blocks.push(`${dir}${txt}`);
  });

  return blocks.join('\n\n') + '\n';
}

let wordSyncDebounce = null;
function syncWordToMdImmediate() {
  if (currentEditorMode !== 'word') return document.getElementById('md-source-editor').value;
  const md = serializeWordDomToMarkdown();
  document.getElementById('md-source-editor').value = md;
  return md;
}

function onWordBodyInput() {
  setDirty(true);
  requestAnimationFrame(() => relayoutWordPages());
  clearTimeout(wordSyncDebounce);
  wordSyncDebounce = setTimeout(() => {
    const md = serializeWordDomToMarkdown();
    document.getElementById('md-source-editor').value = md;
    renderVaultTree();
  }, 180);
}

function toggleWordTaskItem(cb) {
  const li = cb.closest('li');
  if (li) li.setAttribute('data-checked', cb.checked ? '1' : '0');
  onWordBodyInput();
}

function deleteAtomicBlock(btn) {
  const blk = btn.closest('.omni-code-box, .omni-math-block, .omni-figma-block, .omni-pagebreak');
  if (blk) {
    blk.remove();
    onWordBodyInput();
    showToast('已删除模块');
  }
}

function handleWordBodyKeyDown(e) {
  if (e.key === 'Shift') return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    insertWordPageBreak();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    wpsAdjustListIndent(e.shiftKey ? -1 : 1);
    return;
  }
  if (e.key === 'Enter' && e.shiftKey) {
    e.preventDefault();
    document.execCommand('insertHTML', false, '<br/>');
    onWordBodyInput();
  }
}

function handleWordBodyDblClick(e) {
  const fig = e.target.closest('.omni-figma-block');
  if (fig) { editFigmaBlock(fig); return; }
  const mathBlk = e.target.closest('.omni-math-block, .omni-inline-math');
  if (mathBlk) { editFormulaBlock(mathBlk); return; }
  const codeBlk = e.target.closest('.omni-code-box');
  if (codeBlk) { editCodeBoxBlock(codeBlk); return; }
}

// ---------- Collect High-DPI PNGs of Figma Diagrams for WPS .docx Export ----------
async function collectFigmaDiagramPngs(md) {
  const map = {};
  const re = /```figma\s*\n([\s\S]*?)```/gi;
  let m;
  let idx = 0;
  while ((m = re.exec(md)) !== null) {
    const rawJson = m[1].trim();
    try {
      const pngDataUrl = await rasterizeFigmaJsonToPngDataUrl(rawJson);
      if (pngDataUrl) {
        map[rawJson] = pngDataUrl;
        map['fig_' + idx] = pngDataUrl;
      }
    } catch (_) {}
    idx++;
  }
  return map;
}

async function saveActiveDoc() {
  if (!activeDocPath) {
    openNewNoteModal();
    return;
  }
  const md = (currentEditorMode === 'word') ? syncWordToMdImmediate() : document.getElementById('md-source-editor').value;
  const diagramPngs = await collectFigmaDiagramPngs(md);
  const res = await api('/api/vault/file', {
    method: 'POST',
    body: JSON.stringify({ path: activeDocPath, markdown: md, diagram_pngs: diagramPngs })
  });
  if (res.ok) {
    document.getElementById('word-rendered-body').innerHTML = res.html || '<p class="omni-p"><br/></p>';
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    setDirty(false);
    renderVaultTree();
    requestAnimationFrame(() => relayoutWordPages());
    showToast('已保存：' + activeDocPath);
  } else {
    showToast('保存失败：' + (res.error || ''));
  }
}

async function convertActiveDoc(targetFormat, saveAs) {
  const md = (currentEditorMode === 'word') ? syncWordToMdImmediate() : document.getElementById('md-source-editor').value;
  const diagramPngs = (targetFormat === 'docx') ? await collectFigmaDiagramPngs(md) : {};
  const res = await api('/api/convert', {
    method: 'POST',
    body: JSON.stringify({
      source_path: activeDocPath,
      markdown: md,
      target_format: targetFormat,
      save_as: saveAs,
      diagram_pngs: diagramPngs
    })
  });
  if (res.ok) {
    if (res.tree) {
      appState.tree = res.tree;
      recordVaultTreeSnapshot(res.tree);
      renderVaultTree();
    }
    showToast(`已成功转换生成 ${targetFormat.toUpperCase()}：${res.out_path}`);
  } else if (!res.cancelled) {
    showToast('转换失败：' + (res.error || ''));
  }
}

function openNewFolderModal() {
  if (!appState.vault_path || (appState.tree && appState.tree.root_exists === false)) {
    showToast('请先选择一个存在的本地文件夹作为根目录');
    pickVaultFolder();
    return;
  }
  const base = focusedFolderRel ? (focusedFolderRel + '/') : '';
  document.getElementById('new-folder-path').value = base + '新目录';
  document.getElementById('new-folder-modal').classList.remove('hidden');
}

async function createNewFolder() {
  const rel = document.getElementById('new-folder-path').value.trim();
  if (!rel) return;
  const res = await api('/api/vault/create', {
    method: 'POST',
    body: JSON.stringify({ kind: 'folder', path: rel })
  });
  if (res.ok) {
    closeModal('new-folder-modal');
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    focusedFolderRel = rel;
    renderVaultTree();
    showToast('已创建目录：' + rel);
  } else {
    showToast(res.error || '创建目录失败');
  }
}

function openNewNoteModal() {
  if (!appState.vault_path || (appState.tree && appState.tree.root_exists === false)) {
    showToast('请先选择一个存在的本地文件夹作为根目录');
    pickVaultFolder();
    return;
  }
  const base = focusedFolderRel ? (focusedFolderRel + '/') : '';
  document.getElementById('new-note-path').value = base + '新笔记_' + new Date().toISOString().slice(0,10) + '.md';
  document.getElementById('new-note-modal').classList.remove('hidden');
}

async function createNewNote() {
  const rel = document.getElementById('new-note-path').value.trim();
  if (!rel) return;
  const res = await api('/api/vault/create', {
    method: 'POST',
    body: JSON.stringify({
      kind: 'note',
      path: rel,
      markdown: `# ${rel.split('/').pop().replace(/\.(md|docx)$/i, '')}\n\n在此开始编写 Markdown、表格与 $$LaTeX$$ 公式。\n`
    })
  });
  if (res.ok) {
    closeModal('new-note-modal');
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    const normalized = rel.includes('.') ? rel : rel + '.md';
    await openVaultFile(normalized);
  } else {
    showToast(res.error || '创建失败');
  }
}

function switchEditorMode(mode) {
  if (currentEditorMode === 'word' && mode !== 'word') {
    syncWordToMdImmediate();
  }
  const prevMode = currentEditorMode;
  currentEditorMode = mode;
  ['word', 'md', 'latex'].forEach(m => {
    const view = document.getElementById('editor-view-' + m);
    const btn = document.getElementById('mode-btn-' + m);
    if (m === mode) {
      view.classList.remove('hidden');
      btn.style.background = 'var(--bg-active)';
      btn.style.color = 'var(--text-active)';
    } else {
      view.classList.add('hidden');
      btn.style.background = 'transparent';
      btn.style.color = 'var(--text-secondary)';
    }
  });
  document.getElementById('wps-ribbon-bar').classList.toggle('hidden', mode === 'latex');
  const sb = document.getElementById('word-status-bar');
  if (sb) sb.classList.toggle('hidden', mode !== 'word');
  const zoomDock = document.getElementById('word-zoom-dock');
  if (zoomDock) zoomDock.classList.toggle('hidden', mode !== 'word');
  const zoomBtn = document.getElementById('word-zoom-btn');
  if (zoomBtn) zoomBtn.classList.toggle('hidden', mode !== 'word');
  hideFloatToolbar();
  if (mode === 'word' && prevMode !== 'word') {
    renderMdToWordDom(document.getElementById('md-source-editor').value);
  }
  if (mode === 'word') {
    requestAnimationFrame(() => relayoutWordPages());
  }
}

// ============================================================================
// WPS 常用排版工具栏 & 悬浮格式条 & 格式刷
// ============================================================================
function toggleColorPop(id) {
  ['hl-pop', 'fg-pop'].forEach(pid => {
    const el = document.getElementById(pid);
    if (pid === id) el.classList.toggle('hidden');
    else el.classList.add('hidden');
  });
}

function getActiveWordBlock() {
  const body = document.getElementById('word-rendered-body');
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return body.querySelector('p, h1, h2, h3, h4, h5, h6, blockquote, li');
  let node = sel.anchorNode;
  while (node && node !== body) {
    if (node.nodeType === Node.ELEMENT_NODE && node.parentElement === body) return node;
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toLowerCase() === 'li') return node;
    node = node.parentNode;
  }
  return body.querySelector('p, h1, h2, h3, h4, h5, h6, blockquote, li');
}

function wrapWordSelectionWithStyle(tagName, styleObj = {}) {
  const body = document.getElementById('word-rendered-body');
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !body.contains(sel.anchorNode)) return false;
  const range = sel.getRangeAt(0);
  if (range.collapsed) {
    const blk = getActiveWordBlock();
    if (blk && tagName === 'span') {
      if (styleObj.fontFamily) {
        blk.style.fontFamily = `'${styleObj.fontFamily}', serif`;
        blk.setAttribute('data-wp-font', styleObj.fontFamily);
      }
      if (styleObj.fontSize) {
        blk.style.fontSize = styleObj.fontSize;
        blk.setAttribute('data-wp-size', parseFloat(styleObj.fontSize));
      }
      if (styleObj.color) blk.style.color = styleObj.color;
      onWordBodyInput();
      return true;
    }
    return false;
  }

  // If selection sits completely inside an existing single styled span with identical tag, update it directly
  let ancestor = range.commonAncestorContainer;
  if (ancestor.nodeType === 3) ancestor = ancestor.parentElement;
  if (ancestor && ancestor !== body && ancestor.tagName && ancestor.tagName.toLowerCase() === tagName &&
      ancestor.textContent === range.toString() && ancestor.classList.contains('omni-styled-span')) {
    Object.assign(ancestor.style, styleObj);
    onWordBodyInput();
    return true;
  }

  const el = document.createElement(tagName);
  if (tagName === 'span') el.className = 'omni-styled-span';
  if (tagName === 'mark') el.className = 'omni-mark';
  if (tagName === 'code') el.className = 'omni-inline-code';
  Object.assign(el.style, styleObj);
  try {
    const frag = range.extractContents();
    // Clean redundant inner fontSize/fontFamily/color/background properties overridden by outer style
    frag.querySelectorAll('span.omni-styled-span, font').forEach(sp => {
      if (styleObj.fontSize && sp.style) sp.style.fontSize = '';
      if (styleObj.fontFamily && sp.style) sp.style.fontFamily = '';
      if (styleObj.color && sp.style) sp.style.color = '';
      if (styleObj.backgroundColor && sp.style) sp.style.backgroundColor = '';
    });
    el.appendChild(frag);
    range.insertNode(el);
    sel.removeAllRanges();
    const nr = document.createRange();
    nr.selectNodeContents(el);
    sel.addRange(nr);
    onWordBodyInput();
    return true;
  } catch (_) {
    return false;
  }
}

function wrapMdSelection(before, after) {
  const ed = document.getElementById('md-source-editor');
  const s = ed.selectionStart, e = ed.selectionEnd;
  const sel = ed.value.slice(s, e) || '文本';
  ed.setRangeText(before + sel + after, s, e, 'select');
  onMarkdownInput();
}

function wpsToggleInline(kind) {
  if (currentEditorMode === 'md') {
    const map = {
      bold: ['**', '**'], italic: ['*', '*'], underline: ['<u>', '</u>'],
      strike: ['~~', '~~'], sup: ['<sup>', '</sup>'], sub: ['<sub>', '</sub>'], code: ['`', '`']
    };
    const [b, a] = map[kind] || ['', ''];
    wrapMdSelection(b, a);
    return;
  }
  const body = document.getElementById('word-rendered-body');
  body.focus();
  const cmdMap = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', sup: 'superscript', sub: 'subscript' };
  if (kind === 'code') {
    wrapWordSelectionWithStyle('code');
  } else if (cmdMap[kind]) {
    document.execCommand(cmdMap[kind], false, null);
    onWordBodyInput();
  }
}

function wpsSetFontFamily(font) {
  document.getElementById('wps-font-family').value = font;
  document.getElementById('float-font-family').value = font;
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<span style="font-family:'${font}'">`, '</span>');
    return;
  }
  wrapWordSelectionWithStyle('span', { fontFamily: font });
}

function wpsSetFontSize(pt) {
  if (!pt || pt < 5 || pt > 96) return;
  const setSel = (id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const match = Array.from(sel.options).find(o => Math.abs(parseFloat(o.value) - pt) < 0.2);
    if (match) sel.value = match.value;
    else {
      let dyn = Array.from(sel.options).find(o => o.dataset.dyn === '1');
      if (!dyn) { dyn = document.createElement('option'); dyn.dataset.dyn = '1'; sel.appendChild(dyn); }
      dyn.value = String(pt); dyn.textContent = pt + 'pt';
      sel.value = dyn.value;
    }
  };
  setSel('wps-font-size');
  setSel('float-font-size');
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<span style="font-size:${pt}pt">`, '</span>');
    return;
  }
  wrapWordSelectionWithStyle('span', { fontSize: pt + 'pt' });
}

function wpsStepFontSize(delta) {
  const selEl = document.getElementById('wps-font-size');
  const cur = parseFloat(selEl.value) || 10.5;
  const next = Math.max(5.5, Math.min(72, Math.round((cur + delta) * 2) / 2));
  wpsSetFontSize(next);
}

function wpsApplyHighlight(hex) {
  ['hl-pop', 'fg-pop'].forEach(id => document.getElementById(id).classList.add('hidden'));
  if (currentEditorMode === 'md') {
    if (hex) wrapMdSelection(`<mark style="background-color:${hex}">`, '</mark>');
    return;
  }
  if (!hex) {
    document.execCommand('hiliteColor', false, 'transparent');
    onWordBodyInput();
    return;
  }
  wrapWordSelectionWithStyle('mark', { backgroundColor: hex });
}

function wpsApplyColor(hex) {
  ['hl-pop', 'fg-pop'].forEach(id => document.getElementById(id).classList.add('hidden'));
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<span style="color:${hex}">`, '</span>');
    return;
  }
  wrapWordSelectionWithStyle('span', { color: hex });
}

function wpsClearFormat() {
  if (currentEditorMode !== 'word') return;
  document.execCommand('removeFormat', false, null);
  const blk = getActiveWordBlock();
  if (blk) {
    ['data-wp-font', 'data-wp-size', 'data-wp-border', 'data-wp-bg'].forEach(a => blk.removeAttribute(a));
    blk.style.fontFamily = ''; blk.style.fontSize = ''; blk.style.border = ''; blk.style.backgroundColor = '';
  }
  onWordBodyInput();
  showToast('已清除格式');
}

function wpsToggleFormatPainter() {
  const btn = document.getElementById('wps-painter-btn');
  if (formatPainterSpec) {
    formatPainterSpec = null;
    btn.classList.remove('active');
    showToast('已关闭格式刷');
    return;
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode) {
    showToast('请先选中要复制格式的源文字');
    return;
  }
  const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
  const cs = window.getComputedStyle(el);
  formatPainterSpec = {
    bold: parseInt(cs.fontWeight, 10) >= 600 || cs.fontWeight === 'bold',
    italic: cs.fontStyle === 'italic',
    underline: cs.textDecorationLine.includes('underline'),
    color: rgbToHex(cs.color),
    bg: (cs.backgroundColor && !cs.backgroundColor.includes('0, 0, 0, 0')) ? rgbToHex(cs.backgroundColor) : '',
    fontFamily: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
    fontSize: (parseFloat(cs.fontSize) * 0.75).toFixed(1) + 'pt'
  };
  btn.classList.add('active');
  showToast('格式刷已吸取：请拖选目标文本以应用格式');
}

function wpsSetBlockType(tag) {
  if (currentEditorMode === 'md') {
    const pfxMap = { p: '', h1: '# ', h2: '## ', h3: '### ', h4: '#### ', blockquote: '> ' };
    wrapMdSelection(pfxMap[tag] || '', '');
    return;
  }
  document.getElementById('word-rendered-body').focus();
  document.execCommand('formatBlock', false, tag);
  const blk = getActiveWordBlock();
  if (blk) {
    blk.className = tag === 'blockquote' ? 'omni-quote' : (tag.startsWith('h') ? 'omni-' + tag : 'omni-p');
  }
  onWordBodyInput();
}

function wpsSetBlockAlign(align) {
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<!-- wp:align=${align} -->\n`, '');
    return;
  }
  const blk = getActiveWordBlock();
  if (!blk) return;
  blk.style.textAlign = align;
  blk.setAttribute('data-wp-align', align);
  onWordBodyInput();
}

function wpsHandleLineSpacingSelect(spec) {
  if (spec === 'custom') {
    openParagraphModal();
    return;
  }
  const [kind, numStr] = spec.split(':');
  const val = parseFloat(numStr);
  if (!val) return;
  if (kind === 'min') wpsSetLineSpacingRule('atLeast', val);
  else if (kind === 'exact') wpsSetLineSpacingRule('exact', val);
  else wpsSetLineSpacingRule('auto', val);
}

function wpsSetLineSpacingRule(rule, val) {
  if (currentEditorMode === 'md') {
    const dir = (rule === 'atLeast' || rule === 'exact')
      ? `<!-- wp:line=${rule === 'atLeast' ? 'min' : 'exact'}:${val.toFixed(1)}pt -->\n`
      : `<!-- wp:line=${val.toFixed(2)} -->\n`;
    wrapMdSelection(dir, '');
    return;
  }
  const blk = getActiveWordBlock();
  if (!blk) return;
  if (rule === 'atLeast' || rule === 'exact') {
    blk.style.lineHeight = val + 'pt';
    blk.setAttribute('data-wp-line-rule', rule);
    blk.setAttribute('data-wp-line-pt', val.toFixed(1));
    blk.removeAttribute('data-wp-line');
    showToast(`已设置行距：${rule === 'atLeast' ? '最小值' : '固定值'} ${val} 磅`);
  } else {
    blk.style.lineHeight = String(val);
    blk.setAttribute('data-wp-line', val.toFixed(2));
    blk.removeAttribute('data-wp-line-rule');
    blk.removeAttribute('data-wp-line-pt');
    showToast(`已设置行距：${val} 倍`);
  }
  onWordBodyInput();
}

function wpsSetLineSpacing(val) {
  wpsSetLineSpacingRule('auto', val);
}

function wpsSetSpaceBefore(pt) {
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<!-- wp:before=${pt} -->\n`, '');
    return;
  }
  const blk = getActiveWordBlock();
  if (!blk) return;
  blk.style.marginTop = pt + 'pt';
  blk.setAttribute('data-wp-before', String(pt));
  onWordBodyInput();
}

function wpsSetSpaceAfter(pt) {
  if (currentEditorMode === 'md') {
    wrapMdSelection(`<!-- wp:after=${pt} -->\n`, '');
    return;
  }
  const blk = getActiveWordBlock();
  if (!blk) return;
  blk.style.marginBottom = pt + 'pt';
  blk.setAttribute('data-wp-after', String(pt));
  onWordBodyInput();
}

function onParaLineRuleChange() {
  const rule = document.getElementById('para-m-line-rule').value;
  const inp = document.getElementById('para-m-line-val');
  if (rule === 'atLeast' || rule === 'exact') {
    if (parseFloat(inp.value) <= 4) inp.value = '23';
    inp.step = '1';
  } else {
    if (parseFloat(inp.value) >= 8) inp.value = '1.5';
    inp.step = '0.05';
  }
}

function openParagraphModal() {
  const blk = getActiveWordBlock();
  document.getElementById('para-m-align').value = (blk && (blk.getAttribute('data-wp-align') || blk.style.textAlign)) || '';
  document.getElementById('para-m-indent').value = (blk && blk.getAttribute('data-wp-indent')) || '0';
  document.getElementById('para-m-before').value = (blk && blk.getAttribute('data-wp-before')) || '0';
  document.getElementById('para-m-after').value = (blk && blk.getAttribute('data-wp-after')) || '6';
  const lr = (blk && blk.getAttribute('data-wp-line-rule')) || 'auto';
  document.getElementById('para-m-line-rule').value = lr;
  document.getElementById('para-m-line-val').value = (lr === 'atLeast' || lr === 'exact')
    ? ((blk && blk.getAttribute('data-wp-line-pt')) || '23')
    : ((blk && blk.getAttribute('data-wp-line')) || '1.5');
  document.getElementById('paragraph-modal').classList.remove('hidden');
}

function confirmParagraphModal() {
  const align = document.getElementById('para-m-align').value;
  const indent = parseFloat(document.getElementById('para-m-indent').value) || 0;
  const before = parseFloat(document.getElementById('para-m-before').value);
  const after = parseFloat(document.getElementById('para-m-after').value);
  const lr = document.getElementById('para-m-line-rule').value;
  const lv = parseFloat(document.getElementById('para-m-line-val').value) || (lr === 'auto' ? 1.5 : 23);
  closeModal('paragraph-modal');

  if (currentEditorMode === 'md') {
    let kvs = [];
    if (align) kvs.push('align=' + align);
    if (lr === 'atLeast' || lr === 'exact') kvs.push(`line=${lr === 'atLeast' ? 'min' : 'exact'}:${lv.toFixed(1)}pt`);
    else kvs.push(`line=${lv.toFixed(2)}`);
    if (!isNaN(before)) kvs.push('before=' + before);
    if (!isNaN(after)) kvs.push('after=' + after);
    if (indent > 0) kvs.push('indent=' + indent.toFixed(1));
    wrapMdSelection(`<!-- wp:${kvs.join(';')} -->\n`, '');
    return;
  }

  const blk = getActiveWordBlock();
  if (!blk) return;
  if (align) { blk.style.textAlign = align; blk.setAttribute('data-wp-align', align); }
  else { blk.style.textAlign = ''; blk.removeAttribute('data-wp-align'); }

  if (indent > 0) { blk.style.textIndent = indent + 'em'; blk.setAttribute('data-wp-indent', indent.toFixed(1)); }
  else { blk.style.textIndent = ''; blk.removeAttribute('data-wp-indent'); }

  if (!isNaN(before)) { blk.style.marginTop = before + 'pt'; blk.setAttribute('data-wp-before', String(before)); }
  if (!isNaN(after)) { blk.style.marginBottom = after + 'pt'; blk.setAttribute('data-wp-after', String(after)); }

  wpsSetLineSpacingRule(lr, lv);
}

function wpsToggleFirstIndent() {
  if (currentEditorMode === 'md') {
    wrapMdSelection('<!-- wp:indent=2.0 -->\n', '');
    return;
  }
  const blk = getActiveWordBlock();
  if (!blk) return;
  const cur = parseFloat(blk.getAttribute('data-wp-indent') || '0');
  if (cur > 0) {
    blk.style.textIndent = '';
    blk.removeAttribute('data-wp-indent');
  } else {
    blk.style.textIndent = '2em';
    blk.setAttribute('data-wp-indent', '2.0');
  }
  onWordBodyInput();
}

function wpsToggleBlockBorder() {
  const blk = getActiveWordBlock();
  if (!blk) return;
  if (blk.getAttribute('data-wp-border') === '1') {
    blk.removeAttribute('data-wp-border');
    blk.style.border = ''; blk.style.padding = '';
  } else {
    blk.setAttribute('data-wp-border', '1');
    blk.style.border = '1px solid #CBD5E1';
    blk.style.padding = '6pt 9pt';
    blk.style.borderRadius = '4px';
  }
  onWordBodyInput();
}

function wpsInsertSoftBreak() {
  if (currentEditorMode === 'md') {
    wrapMdSelection('<br/>', '');
    return;
  }
  document.getElementById('word-rendered-body').focus();
  document.execCommand('insertHTML', false, '<br/>');
  onWordBodyInput();
}

function wpsInsertList(kind) {
  if (currentEditorMode === 'md') {
    const pfx = kind === 'ol' ? '1. ' : (kind === 'task' ? '- [ ] ' : '- ');
    wrapMdSelection(pfx, '');
    return;
  }
  const body = document.getElementById('word-rendered-body');
  body.focus();
  if (kind === 'task') {
    const ul = document.createElement('ul');
    ul.className = 'omni-ul omni-task-list';
    ul.innerHTML = '<li class="omni-task-li" data-checked="0"><input type="checkbox" class="omni-task-cb" onclick="toggleWordTaskItem(this)"/> 待办事项</li>';
    const blk = getActiveWordBlock();
    if (blk && blk.parentElement === body) blk.after(ul);
    else body.appendChild(ul);
    onWordBodyInput();
    return;
  }
  document.execCommand(kind === 'ol' ? 'insertOrderedList' : 'insertUnorderedList', false, null);
  body.querySelectorAll('ul').forEach(u => { if (!u.classList.contains('omni-ul')) u.classList.add('omni-ul'); });
  body.querySelectorAll('ol').forEach(o => { if (!o.classList.contains('omni-ol')) o.classList.add('omni-ol'); });
  onWordBodyInput();
}

function wpsAdjustListIndent(delta) {
  if (currentEditorMode !== 'word') return;
  document.getElementById('word-rendered-body').focus();
  document.execCommand(delta > 0 ? 'indent' : 'outdent', false, null);
  onWordBodyInput();
}

function wpsInsertTablePrompt() {
  const mdTbl = '\n| 列1 | 列2 | 列3 |\n| :--- | :---: | ---: |\n| 内容A | 内容B | 数值1 |\n';
  if (currentEditorMode === 'word') syncWordToMdImmediate();
  const ed = document.getElementById('md-source-editor');
  ed.value += mdTbl;
  onMarkdownInput();
  showToast('已插入 3×2 表格（支持左/中/右对齐）');
}

function wpsInsertLinkPrompt() {
  const url = prompt('输入超链接 URL（例如 https://example.com）：', 'https://');
  if (!url) return;
  if (currentEditorMode === 'md') {
    wrapMdSelection('[', `](${url})`);
    return;
  }
  const sel = window.getSelection();
  const text = (sel && !sel.isCollapsed) ? sel.toString() : url;
  document.execCommand('insertHTML', false, `<a href="${escapeXml(url)}" target="_blank" class="omni-link">${escapeXml(text)}</a>`);
  onWordBodyInput();
}

async function handleWpsImageFile(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const dataUrl = reader.result;
    let imgRef = dataUrl;
    const up = await api('/api/vault/upload-image', {
      method: 'POST',
      body: JSON.stringify({ doc_path: activeDocPath, filename: f.name, data_url: dataUrl })
    });
    if (up.ok && up.rel_url) imgRef = up.rel_url;

    if (currentEditorMode === 'word') syncWordToMdImmediate();
    const ed = document.getElementById('md-source-editor');
    ed.value += `\n\n![${f.name}](${imgRef})\n`;
    await renderMdToWordDom(ed.value);
    setDirty(true);
    showToast('已插入图片（导出 Word 时自动嵌入文档）');
  };
  reader.readAsDataURL(f);
}

function handleWordSelectionChange() {
  const body = document.getElementById('word-rendered-body');
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !body.contains(sel.anchorNode)) {
    hideFloatToolbar();
    return;
  }

  // Apply format painter if active
  if (formatPainterSpec && !sel.isCollapsed) {
    const spec = formatPainterSpec;
    formatPainterSpec = null;
    document.getElementById('wps-painter-btn').classList.remove('active');
    if (spec.bold) document.execCommand('bold', false, null);
    if (spec.italic) document.execCommand('italic', false, null);
    if (spec.underline) document.execCommand('underline', false, null);
    wrapWordSelectionWithStyle('span', {
      color: spec.color,
      backgroundColor: spec.bg || '',
      fontFamily: spec.fontFamily,
      fontSize: spec.fontSize
    });
    showToast('已应用格式刷');
    return;
  }

  // Sync Ribbon controls with active block/caret formatting
  syncCurrentWordPageFromCaret();
  const blk = getActiveWordBlock();
  if (blk) {
    const lr = blk.getAttribute('data-wp-line-rule');
    const lp = blk.getAttribute('data-wp-line-pt');
    const lsEl = document.getElementById('wps-line-spacing');
    if (lsEl) {
      if ((lr === 'atLeast' || lr === 'exact') && lp) {
        const key = (lr === 'atLeast' ? 'min:' : 'exact:') + Math.round(parseFloat(lp));
        if (Array.from(lsEl.options).some(o => o.value === key)) lsEl.value = key;
      } else if (blk.getAttribute('data-wp-line')) {
        const key = 'multi:' + parseFloat(blk.getAttribute('data-wp-line'));
        if (Array.from(lsEl.options).some(o => o.value === key)) lsEl.value = key;
      }
    }
    const anchorEl = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    if (anchorEl) {
      const cs = window.getComputedStyle(anchorEl);
      const pt = Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2;
      const szEl = document.getElementById('wps-font-size');
      if (szEl && pt > 0) {
        const opt = Array.from(szEl.options).find(o => Math.abs(parseFloat(o.value) - pt) < 0.3);
        if (opt) szEl.value = opt.value;
      }
    }
  }

  if (sel.isCollapsed) {
    hideFloatToolbar();
    return;
  }
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideFloatToolbar();
    return;
  }
  const ft = document.getElementById('wps-float-toolbar');
  ft.classList.remove('hidden');
  const fw = ft.offsetWidth || 350;
  const fh = ft.offsetHeight || 74;
  ft.style.left = Math.max(12, Math.min(window.innerWidth - fw - 12, rect.left)) + 'px';
  const preferTop = rect.top - fh - 10;
  ft.style.top = (preferTop >= 110 ? preferTop : Math.min(window.innerHeight - fh - 12, rect.bottom + 8)) + 'px';
}

function hideFloatToolbar() {
  const ft = document.getElementById('wps-float-toolbar');
  if (ft) ft.classList.add('hidden');
}

