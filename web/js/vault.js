// ============================================================================
// 物理文件夹绑定 & 4 层 SVG 波纹树渲染
// ============================================================================
function updateVaultLabels(path) {
  appState.vault_path = path || '';
  const display = path || '尚未选择（请点击右侧「选择文件夹」）';
  document.querySelectorAll('.vault-path-label').forEach(el => {
    el.textContent = display;
    el.title = display;
  });
  document.getElementById('vault-path-input').value = path || '';
}

function resetVaultEditorSelection() {
  focusedFolderRel = '';
  activeDocPath = '';
  ringScrollOffsets = {};
  const tabEl = document.getElementById('active-doc-tab');
  if (tabEl) tabEl.textContent = '未打开文档';
}

let lastVaultSig = '';
let lastRootExists = null;
let syncVaultBusy = false;

function recordVaultTreeSnapshot(tree) {
  if (!tree) return;
  if (typeof tree.signature === 'string') lastVaultSig = tree.signature;
  if (typeof tree.root_exists === 'boolean') lastRootExists = tree.root_exists;
}

function treeHasFolderRel(node, rel) {
  if (!rel) return true;
  if (!node) return false;
  if (node.rel_path === rel) return true;
  return (node.dirs || []).some(d => treeHasFolderRel(d, rel));
}

async function applySyncedVaultTree(tree, announceExternal = false) {
  if (!tree) return;
  appState.tree = tree;
  if (typeof tree.root_path === 'string') updateVaultLabels(tree.root_path);
  const prevExists = lastRootExists;
  recordVaultTreeSnapshot(tree);

  if (tree.bound && tree.root_exists === false) {
    resetVaultEditorSelection();
    renderVaultTree();
    if (announceExternal || prevExists !== false) {
      showToast('⚠️ 原文件夹已在电脑中被改名或删除，请重新选择');
    }
    return;
  }

  if (focusedFolderRel && !treeHasFolderRel(tree.tree_root, focusedFolderRel)) {
    focusedFolderRel = '';
  }
  if (activeDocPath && !(tree.files || []).some(f => f.rel_path === activeDocPath)) {
    showToast('⚠️ 当前打开的文件已在本地被重命名或删除');
    activeDocPath = '';
    const tabEl = document.getElementById('active-doc-tab');
    if (tabEl) tabEl.textContent = '未打开文档 (本地已移除)';
  }
  renderVaultTree();
  if (announceExternal) {
    showToast('↻ 检测到本地文件夹变更，已自动同步');
  }
}

async function handleVaultWatchSignal(sig, rootExists, announceExternal = false) {
  if (!sig || syncVaultBusy) return;
  if (!lastVaultSig) {
    lastVaultSig = sig;
    if (typeof rootExists === 'boolean') lastRootExists = rootExists;
    return;
  }
  if (sig !== lastVaultSig || (typeof rootExists === 'boolean' && lastRootExists !== null && rootExists !== lastRootExists)) {
    syncVaultBusy = true;
    try {
      const res = await api('/api/vault/tree');
      if (res.ok && res.tree) {
        await applySyncedVaultTree(res.tree, announceExternal);
      }
    } catch (_) {
    } finally {
      syncVaultBusy = false;
    }
  }
}

async function checkVaultDiskNow(announceExternal = false) {
  if (syncVaultBusy) return;
  try {
    const r = await fetch('/api/vault/watch');
    if (!r.ok) return;
    const d = await r.json();
    if (d.ok && d.vault_sig) {
      await handleVaultWatchSignal(d.vault_sig, d.root_exists, announceExternal);
    }
  } catch (_) {}
}

async function clearVaultBinding() {
  const res = await api('/api/config', { method: 'POST', body: JSON.stringify({ vault_path: '' }) });
  if (res.ok) {
    resetVaultEditorSelection();
    updateVaultLabels('');
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    renderVaultTree();
    showToast('已清空原文件夹绑定，可重新选择目录');
  }
}

async function pickVaultFolder() {
  try {
    const res = await api('/api/vault/pick', { method: 'POST', body: '{}' });
    if (res.ok) {
      resetVaultEditorSelection();
      updateVaultLabels(res.vault_path);
      appState.tree = res.tree;
      recordVaultTreeSnapshot(res.tree);
      renderVaultTree();
      showToast('已切换本地知识库：' + res.vault_path);
      autoOpenFirstDoc();
    } else if (!res.cancelled) {
      document.getElementById('vault-path-modal').classList.remove('hidden');
    }
  } catch (_) {
    document.getElementById('vault-path-modal').classList.remove('hidden');
  }
}

async function confirmVaultPathInput() {
  const val = document.getElementById('vault-path-input').value.trim();
  if (!val) return;
  const res = await api('/api/config', { method: 'POST', body: JSON.stringify({ vault_path: val }) });
  if (res.ok) {
    resetVaultEditorSelection();
    updateVaultLabels(res.vault_path);
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    renderVaultTree();
    closeModal('vault-path-modal');
    showToast('已同步知识库路径：' + res.vault_path);
    autoOpenFirstDoc();
  }
}

async function refreshVaultTree() {
  const res = await api('/api/vault/tree');
  if (res.ok) {
    await applySyncedVaultTree(res.tree, false);
    if (res.tree && res.tree.bound && res.tree.root_exists === false) {
      showToast('⚠️ 本地目录已不存在或改名：' + res.tree.root_path);
    } else {
      showToast('已刷新本地目录映射');
    }
  }
}

function escapeXml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function shortLabel(s, maxLen = 11) {
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
}

let focusedFolderRel = '';
let ringScrollOffsets = {}; // depthIdx -> integer scroll offset
let lastWifiRingMeta = { ox: 46, oy: 195, baseR: 66, stepR: 56, rings: [] };

function focusVaultFolder(rel) {
  focusedFolderRel = rel || '';
  renderVaultTree();
}

function stepRingScroll(depth, delta) {
  const ring = (lastWifiRingMeta.rings || []).find(r => r.depth === depth);
  if (!ring) return;
  const maxOff = Math.max(0, ring.total - ring.maxVis);
  const cur = ringScrollOffsets[depth] || 0;
  const next = Math.max(0, Math.min(maxOff, cur + delta));
  if (next !== cur) {
    ringScrollOffsets[depth] = next;
    hideWifiHoverLabel();
    renderVaultTree();
  }
}

function showWifiHoverLabel(evt, text) {
  const pill = document.getElementById('wifi-hover-pill');
  const wrap = document.querySelector('.vault-svg-area');
  if (!pill || !wrap) return;
  const rect = wrap.getBoundingClientRect();
  pill.textContent = text;
  pill.classList.remove('hidden');
  const pw = pill.offsetWidth || 100;
  const x = Math.max(8, Math.min(rect.width - pw - 8, evt.clientX - rect.left + 12));
  const y = Math.max(8, Math.min(rect.height - 28, evt.clientY - rect.top - 26));
  pill.style.left = x + 'px';
  pill.style.top = y + 'px';
}

function hideWifiHoverLabel() {
  const pill = document.getElementById('wifi-hover-pill');
  if (pill) pill.classList.add('hidden');
}

function bindWifiSvgInteractions() {
  const svg = document.getElementById('vault-ripple-svg');
  if (!svg || svg.dataset.wifiBound) return;
  svg.dataset.wifiBound = '1';

  const getDepthAtClient = (clientX, clientY) => {
    const r = svg.getBoundingClientRect();
    const sx = (clientX - r.left) * (540 / r.width);
    const sy = (clientY - r.top) * (390 / r.height);
    const { ox, oy, baseR, stepR, rings } = lastWifiRingMeta;
    if (!rings || rings.length === 0) return -1;
    const dist = Math.hypot(sx - ox, sy - oy);
    const d = Math.round((dist - baseR) / stepR);
    return (d >= 0 && d < rings.length) ? d : -1;
  };

  svg.addEventListener('wheel', e => {
    const d = getDepthAtClient(e.clientX, e.clientY);
    if (d >= 0) {
      const ring = lastWifiRingMeta.rings[d];
      if (ring && ring.total > ring.maxVis) {
        e.preventDefault();
        stepRingScroll(d, e.deltaY > 0 ? 1 : -1);
      }
    }
  }, { passive: false });

  let dragState = null;
  svg.addEventListener('pointerdown', e => {
    const d = getDepthAtClient(e.clientX, e.clientY);
    if (d >= 0 && lastWifiRingMeta.rings[d] && lastWifiRingMeta.rings[d].total > lastWifiRingMeta.rings[d].maxVis) {
      dragState = { depth: d, startY: e.clientY };
    }
  });
  window.addEventListener('pointermove', e => {
    if (!dragState) return;
    const dy = e.clientY - dragState.startY;
    if (Math.abs(dy) >= 18) {
      // Drag upward (dy < 0) -> top disappears, bottom appears (+1)
      stepRingScroll(dragState.depth, dy < 0 ? 1 : -1);
      dragState.startY = e.clientY;
    }
  });
  window.addEventListener('pointerup', () => { dragState = null; });
}

function renderVaultTree() {
  bindWifiSvgInteractions();
  const svg = document.getElementById('vault-ripple-svg');
  const emptyOverlay = document.getElementById('vault-empty-picker');
  const emptyTitle = document.getElementById('vault-empty-title');
  const emptyDesc = document.getElementById('vault-empty-desc');
  const emptyPickBtn = document.getElementById('vault-empty-pick-btn');
  const clearBtn = document.getElementById('vault-clear-btn');
  const hasVault = !!(appState.vault_path && appState.vault_path.trim());
  const tree = appState.tree || { root_name: '未选择文件夹', root_exists: false, categories: [], files: [] };
  const rootExists = (tree.root_exists !== false);

  if (!hasVault || !rootExists) {
    lastWifiRingMeta = { ox: 46, oy: 195, baseR: 66, stepR: 56, rings: [] };
    if (emptyOverlay) emptyOverlay.classList.remove('hidden');
    if (hasVault && !rootExists) {
      if (emptyTitle) emptyTitle.textContent = '⚠️ 原文件夹已不存在或已在本地改名';
      if (emptyDesc) emptyDesc.textContent = `路径已失效：${appState.vault_path}。若你在电脑中删除或重命名了该目录，请重新选择或清空绑定。`;
      if (emptyPickBtn) emptyPickBtn.textContent = '📁 重新选择文件夹';
      if (clearBtn) clearBtn.classList.remove('hidden');
    } else {
      if (emptyTitle) emptyTitle.textContent = '尚未选择知识库文件夹';
      if (emptyDesc) emptyDesc.textContent = '请选择你自己的本地文件夹作为根目录';
      if (emptyPickBtn) emptyPickBtn.textContent = '📁 选择文件夹';
      if (clearBtn) clearBtn.classList.add('hidden');
    }
    svg.innerHTML = [66, 122, 178].map(r => {
      const p0x = 46 + r * Math.cos(-0.62), p0y = 195 + r * Math.sin(-0.62);
      const p1x = 46 + r * Math.cos(0.62), p1y = 195 + r * Math.sin(0.62);
      return `<path d="M ${p0x.toFixed(1)} ${p0y.toFixed(1)} A ${r} ${r} 0 0 1 ${p1x.toFixed(1)} ${p1y.toFixed(1)}" fill="none" stroke="${hasVault && !rootExists ? '#FCA5A5' : 'var(--border-line)'}" stroke-width="5" stroke-dasharray="7 7" stroke-linecap="round" opacity="0.55"/>`;
    }).join('');
    return;
  }
  if (emptyOverlay) emptyOverlay.classList.add('hidden');

  let rootNode = tree.tree_root;
  if (!rootNode) {
    rootNode = {
      name: tree.root_name || 'OmniVault',
      rel_path: '',
      dirs: (tree.categories || []).map(c => ({
        name: c.name,
        rel_path: c.rel_path || c.name,
        dirs: (c.subdirs || []).map(s => ({
          name: s.name,
          rel_path: s.rel_path || ((c.rel_path || c.name) + '/' + s.name),
          dirs: [],
          files: s.files || []
        })),
        files: c.files || []
      })),
      files: []
    };
  }

  // Active chain follows focused folder OR active document path
  const activePathRef = focusedFolderRel || activeDocPath || '';
  const isOnActiveChain = (itemRel) => {
    if (!itemRel || !activePathRef) return false;
    return activePathRef === itemRel || activePathRef.startsWith(itemRel + '/');
  };

  // Walk concentric rings outward from root dot along active folder branch
  // Max visible per layer: Layer 2 (depth 0) = 5, Layer 3 (depth 1) = 7, Layer 4 (depth 2) = 9, ... (5 + depth * 2)
  const rings = [];
  let curNode = rootNode;
  let depth = 0;
  while (curNode && depth < 5) {
    const dirs = (curNode.dirs || []).map(d => ({ ...d, _kind: 'dir' }));
    const files = (curNode.files || []).map(f => ({ ...f, _kind: 'file' }));
    const items = [...dirs, ...files];
    if (items.length === 0) break;

    const maxVis = 5 + depth * 2;
    const maxOff = Math.max(0, items.length - maxVis);
    let offset = Math.max(0, Math.min(maxOff, ringScrollOffsets[depth] || 0));
    ringScrollOffsets[depth] = offset;

    rings.push({ depth, items, total: items.length, maxVis, offset });
    const nextDir = dirs.find(d => isOnActiveChain(d.rel_path));
    if (!nextDir) break;
    curNode = nextDir;
    depth++;
  }

  const ox = 46, oy = 195;
  const baseR = 66;
  const stepR = rings.length <= 2 ? 70 : Math.min(66, Math.floor(200 / Math.max(1, rings.length)));
  lastWifiRingMeta = { ox, oy, baseR, stepR, rings };

  const polar = (r, ang) => ({ x: ox + r * Math.cos(ang), y: oy + r * Math.sin(ang) });
  const arcPath = (r, a0, a1) => {
    const p0 = polar(r, a0), p1 = polar(r, a1);
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  };

  let out = `
    <defs>
      <filter id="wifi-card-shadow" x="-12%" y="-15%" width="130%" height="140%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#0F172A" flood-opacity="0.12"/>
      </filter>
      <filter id="wifi-dot-glow" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#2563EB" flood-opacity="0.45"/>
      </filter>
    </defs>`;

  if (rings.length === 0) {
    [66, 122].forEach(r => {
      out += `<path d="${arcPath(r, -0.58, 0.58)}" fill="none" stroke="var(--border-line)" stroke-width="4" stroke-dasharray="6 6" stroke-linecap="round" opacity="0.6"/>`;
    });
    out += `<text x="180" y="199" font-size="11.5" fill="var(--text-muted)">目录为空 · 点击右上角「+ 目录」或「+ 笔记」</text>`;
  }

  let activeFileCard = null;
  const maxHalfCone = 0.72; // +/- 41 deg stays safely inside canvas height

  rings.forEach(ring => {
    const r = baseR + ring.depth * stepR;
    const visItems = ring.items.slice(ring.offset, ring.offset + ring.maxVis);
    const count = visItems.length;
    const totalSpan = Math.min(maxHalfCone * 2, 0.24 * count + 0.18);
    const gap = count > 1 ? Math.max(0.045, 0.095 - ring.depth * 0.015) : 0;
    const segSpan = (totalSpan - gap * (count - 1)) / count;
    let curAng = -totalSpan * 0.5;

    // Top / Bottom scroll indicator caps when items exceed maxVis (5, 7, 9...)
    if (ring.offset > 0) {
      const tp = polar(r, -totalSpan * 0.5 - 0.11);
      out += `<g style="cursor:pointer" onclick="stepRingScroll(${ring.depth}, -1)" onmousemove="showWifiHoverLabel(event,'向上滑动查看上方 ${ring.offset} 项')" onmouseleave="hideWifiHoverLabel()">
                <circle cx="${tp.x.toFixed(1)}" cy="${tp.y.toFixed(1)}" r="8" fill="var(--bg-card)" stroke="var(--border-line)"/>
                <text x="${tp.x.toFixed(1)}" y="${(tp.y + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--blue)">▲</text>
              </g>`;
    }
    const remBelow = ring.total - (ring.offset + visItems.length);
    if (remBelow > 0) {
      const bp = polar(r, totalSpan * 0.5 + 0.11);
      out += `<g style="cursor:pointer" onclick="stepRingScroll(${ring.depth}, 1)" onmousemove="showWifiHoverLabel(event,'向下滑动查看下方 ${remBelow} 项')" onmouseleave="hideWifiHoverLabel()">
                <circle cx="${bp.x.toFixed(1)}" cy="${bp.y.toFixed(1)}" r="8" fill="var(--bg-card)" stroke="var(--border-line)"/>
                <text x="${bp.x.toFixed(1)}" y="${(bp.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--blue)">▼</text>
              </g>`;
    }

    visItems.forEach((item, vidx) => {
      const a0 = curAng;
      const a1 = curAng + segSpan;
      const midA = (a0 + a1) * 0.5;
      curAng = a1 + gap;

      const isDir = (item._kind === 'dir');
      const isSelectedFile = (!isDir && item.rel_path === activeDocPath);
      const onChain = isOnActiveChain(item.rel_path) || isSelectedFile;
      const escRel = escapeXml(item.rel_path).replace(/'/g, "\\'");

      const strokeCol = onChain ? '#2563EB' : (isDir ? '#64748B' : '#94A3B8');
      const strokeW = onChain ? (isDir ? 8.5 : 7) : (isDir ? 6.5 : 4.5);
      const opacity = onChain ? 1 : 0.42;
      const clickHandler = isDir ? `focusVaultFolder('${escRel}')` : `openVaultFile('${escRel}')`;
      const hoverTitle = isDir
        ? `📁 ${item.name} (${(item.dirs?.length || 0) + (item.files?.length || 0)} 项)`
        : `${item.ext === '.docx' ? '📘' : '📝'} ${item.name}`;
      const escHover = escapeXml(hoverTitle).replace(/'/g, "\\'");

      // Wide invisible hit-target arc + crisp rounded visible arc (ONLY hover shows name!)
      out += `<path d="${arcPath(r, a0, a1)}" fill="none" stroke="transparent" stroke-width="18" stroke-linecap="round" style="cursor:pointer;"
                    onmousemove="showWifiHoverLabel(event,'${escHover}')" onmouseleave="hideWifiHoverLabel()" onclick="${clickHandler}"/>`;
      out += `<path d="${arcPath(r, a0, a1)}" fill="none" stroke="${strokeCol}" stroke-width="${strokeW}" stroke-linecap="round" opacity="${opacity}"
                    style="pointer-events:none;"/>`;

      if (isSelectedFile) {
        activeFileCard = { item, pt: polar(r, midA), idx: ring.offset + vidx, total: ring.total };
      }
    });
  });

  // Prominent Content Preview Card ONLY beside the clicked/selected file arc
  if (activeFileCard) {
    const { item, pt, idx, total } = activeFileCard;
    const stripMdHtml = (s) => s.replace(/<[^>]*>/g, '').replace(/[*`\[\]~]/g, '').trim();
    let liveTitle = stripMdHtml(item.preview_title || item.stem) || item.stem;
    let liveSnippet = stripMdHtml(item.preview || '点击在右侧编辑器直接编辑内容');
    if (item.rel_path === activeDocPath) {
      const mdVal = document.getElementById('md-source-editor')?.value || '';
      if (mdVal.trim()) {
        const lines = mdVal.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('<!--') && !s.startsWith('```') && s !== '$$');
        const hLine = lines.find(s => s.startsWith('#'));
        if (hLine) liveTitle = stripMdHtml(hLine.replace(/^#+\s*/, '')) || liveTitle;
        const bodyLines = lines.filter(s => !s.startsWith('#')).map(stripMdHtml).filter(Boolean);
        if (bodyLines.length > 0) liveSnippet = bodyLines.join(' ').slice(0, 120);
      }
    }

    const cardW = 208, cardH = 122;
    const cardX = Math.min(528 - cardW, pt.x + 20);
    const cardY = Math.max(12, Math.min(378 - cardH, pt.y - cardH * 0.5));
    out += `<line x1="${(pt.x + 4).toFixed(1)}" y1="${pt.y.toFixed(1)}" x2="${cardX}" y2="${Math.max(cardY + 18, Math.min(cardY + cardH - 18, pt.y)).toFixed(1)}"
                  stroke="#2563EB" stroke-width="2" stroke-linecap="round"/>`;
    out += `<g filter="url(#wifi-card-shadow)">
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="13" fill="var(--bg-card)" stroke="#2563EB" stroke-width="1.6"/>
      <foreignObject x="${cardX + 12}" y="${cardY + 10}" width="${cardW - 24}" height="${cardH - 20}">
        <div xmlns="http://www.w3.org/1999/xhtml" style="font-family:'Segoe UI','Microsoft YaHei',sans-serif;height:100%;display:flex;flex-direction:column;justify-content:space-between;color:var(--text-primary);">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
              <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeXml(liveTitle)}</div>
              <span style="font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;background:#DBEAFE;color:#1D4ED8;flex-shrink:0;">${escapeXml((item.ext || '').replace('.','').toUpperCase())}</span>
            </div>
            <div style="font-size:10.5px;line-height:1.45;color:var(--text-secondary);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${escapeXml(liveSnippet)}</div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:9.5px;color:var(--text-muted);border-top:1px solid var(--border-line);padding-top:4px;">
            <span>${idx + 1} of ${total}</span>
            <span style="color:#2563EB;font-weight:600;">已选中 · 内容高亮</span>
          </div>
        </div>
      </foreignObject>
    </g>`;
  }

  // ONLY Root Folder is a dot!
  const escRootHover = escapeXml('📁 ' + (rootNode.name || 'Vault') + ' (根文件夹)').replace(/'/g, "\\'");
  out += `
    <g style="cursor:pointer;" onclick="focusVaultFolder('')" onmousemove="showWifiHoverLabel(event,'${escRootHover}')" onmouseleave="hideWifiHoverLabel()">
      <circle cx="${ox}" cy="${oy}" r="16" fill="rgba(37,99,235,0.14)"/>
      <circle cx="${ox}" cy="${oy}" r="9" fill="var(--accent-dot)" filter="url(#wifi-dot-glow)"/>
      <text x="${ox}" y="${oy + 28}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-primary)">${escapeXml(shortLabel(rootNode.name || 'Vault', 12))}</text>
      <text x="${ox}" y="${oy + 40}" text-anchor="middle" font-size="9" fill="var(--text-muted)">根文件夹</text>
    </g>`;

  svg.innerHTML = out;
}

function useMdTip(snippet) {
  if (currentEditorMode === 'md') {
    const ed = document.getElementById('md-source-editor');
    if (ed) {
      const s = ed.selectionStart || 0, e = ed.selectionEnd || 0;
      ed.value = ed.value.slice(0, s) + snippet + ed.value.slice(e);
      ed.focus();
      onMarkdownInput();
      showToast('已插入 MD 语法：' + snippet);
      return;
    }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(snippet).catch(() => {});
  }
  showToast('已复制 MD 语法：' + snippet);
}

const WORD_PAGE_W = 794;
const WORD_PAGE_H = 1123;
const WORD_MARGIN_Y = 96;
const WORD_BODY_H = WORD_PAGE_H - WORD_MARGIN_Y * 2; // 931px printable area per A4 sheet
const WORD_PAGE_GAP = 18;
const WORD_PAGE_STEP = WORD_PAGE_H + WORD_PAGE_GAP;

let wordFitMode = 'width'; // 'width' = 适宽大图清晰排版, 'page' = 整页完整预览, 'custom' = 手动滑块/Ctrl滚轮缩放
let wordCustomZoom = 1.1;
let wordEffectiveZoom = 1.1;
let wordTotalPages = 1;
let currentWordPage = 1;
let wordScrollBound = false;

function bindWordWrapScroll() {
  const wrap = document.querySelector('#view-knowledge .editor-content-wrap');
  if (!wrap || wordScrollBound) return;
  wordScrollBound = true;
  let rafPending = false;
  wrap.addEventListener('scroll', () => {
    if (rafPending || currentEditorMode !== 'word') return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      syncCurrentWordPageFromScroll();
    });
  });
  wrap.addEventListener('wheel', (e) => {
    if ((e.ctrlKey || e.metaKey) && currentEditorMode === 'word') {
      e.preventDefault();
      stepWordZoom(e.deltaY < 0 ? 0.1 : -0.1);
    }
  }, { passive: false });
}

function updateWordPagerUI() {
  currentWordPage = Math.max(1, Math.min(wordTotalPages, currentWordPage));
  const inp = document.getElementById('word-page-input');
  const tot = document.getElementById('word-page-total');
  const prevBtn = document.getElementById('word-prev-page');
  const nextBtn = document.getElementById('word-next-page');
  const charEl = document.getElementById('word-char-count');
  if (inp) {
    inp.max = String(wordTotalPages);
    if (document.activeElement !== inp) inp.value = String(currentWordPage);
  }
  if (tot) tot.textContent = `/ ${wordTotalPages} 页`;
  if (prevBtn) prevBtn.disabled = (currentWordPage <= 1);
  if (nextBtn) nextBtn.disabled = (currentWordPage >= wordTotalPages);
  if (charEl) {
    const body = document.getElementById('word-rendered-body');
    const txt = body ? (body.innerText || '').replace(/\s+/g, '') : '';
    charEl.textContent = `${txt.length} 字`;
  }
  document.querySelectorAll('#word-pages-backdrop .word-page-card').forEach((card, idx) => {
    card.classList.toggle('active-page', idx + 1 === currentWordPage);
  });
}

function syncCurrentWordPageFromScroll() {
  const wrap = document.querySelector('#view-knowledge .editor-content-wrap');
  const cards = Array.from(document.querySelectorAll('#word-pages-backdrop .word-page-card'));
  if (!wrap || cards.length === 0) return;
  const z = wordEffectiveZoom || 1;
  const scrolledInStage = (wrap.scrollTop + wrap.clientHeight * 0.35) / z;
  const best = Math.max(1, Math.min(wordTotalPages, Math.floor(Math.max(0, scrolledInStage) / WORD_PAGE_STEP) + 1));
  if (best !== currentWordPage) {
    currentWordPage = best;
    updateWordPagerUI();
  }
}

function syncCurrentWordPageFromCaret() {
  const body = document.getElementById('word-rendered-body');
  const cards = Array.from(document.querySelectorAll('#word-pages-backdrop .word-page-card'));
  if (!body || cards.length === 0) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !body.contains(sel.anchorNode)) return;
  const blk = getActiveWordBlock();
  if (!blk) return;
  const top = blk.offsetTop;
  const p = Math.max(1, Math.min(wordTotalPages, Math.floor(Math.max(0, top - WORD_MARGIN_Y) / WORD_PAGE_STEP) + 1));
  if (p !== currentWordPage) {
    currentWordPage = p;
    updateWordPagerUI();
  }
}

function goToWordPage(pageNum) {
  const target = Math.max(1, Math.min(wordTotalPages, parseInt(pageNum, 10) || 1));
  currentWordPage = target;
  updateWordPagerUI();
  const wrap = document.querySelector('#view-knowledge .editor-content-wrap');
  if (wrap) {
    const z = wordEffectiveZoom || 1;
    const destTop = Math.max(0, (target - 1) * WORD_PAGE_STEP * z - 6);
    wrap.scrollTo({ top: destTop, behavior: 'smooth' });
  }
}

function stepWordPage(delta) {
  goToWordPage(currentWordPage + delta);
}

function insertWordPageBreak() {
  if (currentEditorMode !== 'word') {
    switchEditorMode('word');
  }
  const body = document.getElementById('word-rendered-body');
  if (!body) return;
  const breakHtml = `<div class="omni-pagebreak" contenteditable="false" data-omni-pagebreak="1"><span>—— 分页符 (Page Break) ——</span><button type="button" class="omni-box-btn" onclick="deleteAtomicBlock(this)">删除</button></div><p class="omni-p"><br/></p>`;
  const blk = getActiveWordBlock();
  if (blk && blk.parentNode === body) {
    blk.insertAdjacentHTML('afterend', breakHtml);
  } else {
    body.insertAdjacentHTML('beforeend', breakHtml);
  }
  const targetAfter = currentWordPage + 1;
  relayoutWordPages();
  onWordBodyInput();
  goToWordPage(Math.min(wordTotalPages, targetAfter));
}

function getOffsetTopInBody(el, body) {
  let top = 0;
  let cur = el;
  while (cur && cur !== body) {
    top += cur.offsetTop || 0;
    cur = cur.offsetParent;
  }
  return top;
}

function pushWordElToY(el, body, targetTop) {
  const curTop = getOffsetTopInBody(el, body);
  if (targetTop <= curTop + 0.5) return;
  const delta = targetTop - curTop;
  const baseMt = parseFloat(getComputedStyle(el).marginTop) || 0;
  el.style.marginTop = (baseMt + delta) + 'px';
  el.setAttribute('data-omni-pg-push', '1');
  // Compensate CSS margin collapsing between parent/sibling elements
  const afterTop = getOffsetTopInBody(el, body);
  if (afterTop < targetTop - 0.5) {
    const fix = targetTop - afterTop;
    const curMt = parseFloat(getComputedStyle(el).marginTop) || 0;
    el.style.marginTop = (curMt + fix) + 'px';
  }
}

function relayoutWordPages() {
  bindWordWrapScroll();
  const stage = document.getElementById('editor-view-word');
  const backdrop = document.getElementById('word-pages-backdrop');
  const body = document.getElementById('word-rendered-body');
  if (!stage || !backdrop || !body || currentEditorMode !== 'word') return;

  // Reset any previous pagination adjustments cleanly
  body.querySelectorAll('[data-omni-pg-push]').forEach(el => {
    el.style.marginTop = '';
    el.removeAttribute('data-omni-pg-push');
  });
  body.querySelectorAll('[data-omni-pg-pad]').forEach(el => {
    el.style.paddingTop = '';
    el.removeAttribute('data-omni-pg-pad');
  });

  const children = Array.from(body.children);
  children.forEach(el => {
    const sb = el.getAttribute('data-wp-before');
    el.style.marginTop = (sb !== null && sb !== '') ? (sb + 'pt') : '';
  });

  let minPageIdx = 0;
  let maxBottom = WORD_MARGIN_Y;

  const advancePageBounds = (bottomY) => {
    maxBottom = Math.max(maxBottom, bottomY);
    minPageIdx = Math.max(minPageIdx, Math.floor(Math.max(0, bottomY - 1 - WORD_MARGIN_Y) / WORD_PAGE_STEP));
  };

  const layoutFlowElement = (el) => {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    const tag = el.tagName.toLowerCase();

    if (el.classList.contains('omni-pagebreak')) {
      const top = getOffsetTopInBody(el, body);
      let p = Math.max(minPageIdx, Math.floor(Math.max(0, top - WORD_MARGIN_Y) / WORD_PAGE_STEP));
      const pStart = WORD_MARGIN_Y + p * WORD_PAGE_STEP;
      if (top < pStart) pushWordElToY(el, body, pStart);
      maxBottom = Math.max(maxBottom, getOffsetTopInBody(el, body) + el.offsetHeight);
      minPageIdx = p + 1;
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const listTop = getOffsetTopInBody(el, body);
      const listMinStart = WORD_MARGIN_Y + minPageIdx * WORD_PAGE_STEP;
      if (listTop < listMinStart) pushWordElToY(el, body, listMinStart);

      const items = Array.from(el.children).filter(c => c.tagName && c.tagName.toLowerCase() === 'li');
      items.forEach(li => {
        const subLists = Array.from(li.children).filter(c => {
          const st = c.tagName ? c.tagName.toLowerCase() : '';
          return st === 'ul' || st === 'ol';
        });
        const liTop = getOffsetTopInBody(li, body);
        const ownH = subLists.length > 0
          ? Math.max(18, getOffsetTopInBody(subLists[0], body) - liTop)
          : Math.max(18, li.offsetHeight);
        let p = Math.max(minPageIdx, Math.floor(Math.max(0, liTop - WORD_MARGIN_Y) / WORD_PAGE_STEP));
        const pStart = WORD_MARGIN_Y + p * WORD_PAGE_STEP;
        const pEnd = pStart + WORD_BODY_H;
        if (liTop < pStart) {
          pushWordElToY(li, body, pStart);
        } else if (liTop + ownH > pEnd) {
          p += 1;
          pushWordElToY(li, body, WORD_MARGIN_Y + p * WORD_PAGE_STEP);
        }
        const afterBottom = getOffsetTopInBody(li, body) + ownH;
        advancePageBounds(afterBottom);
        subLists.forEach(sub => layoutFlowElement(sub));
      });
      maxBottom = Math.max(maxBottom, getOffsetTopInBody(el, body) + el.offsetHeight);
      return;
    }

    if (tag === 'table' && el.offsetHeight > WORD_BODY_H) {
      const tblTop = getOffsetTopInBody(el, body);
      const tblMinStart = WORD_MARGIN_Y + minPageIdx * WORD_PAGE_STEP;
      if (tblTop < tblMinStart) pushWordElToY(el, body, tblMinStart);
      const rows = Array.from(el.querySelectorAll('tr'));
      rows.forEach(tr => {
        const trTop = getOffsetTopInBody(tr, body);
        const trH = Math.max(18, tr.offsetHeight);
        let p = Math.max(minPageIdx, Math.floor(Math.max(0, trTop - WORD_MARGIN_Y) / WORD_PAGE_STEP));
        const pStart = WORD_MARGIN_Y + p * WORD_PAGE_STEP;
        const pEnd = pStart + WORD_BODY_H;
        let targetTop = trTop;
        if (trTop < pStart) {
          targetTop = pStart;
        } else if (trTop + trH > pEnd && trH <= WORD_BODY_H) {
          p += 1;
          targetTop = WORD_MARGIN_Y + p * WORD_PAGE_STEP;
        }
        if (targetTop > trTop + 0.5) {
          const delta = targetTop - trTop;
          Array.from(tr.children).forEach(cell => {
            const basePt = parseFloat(getComputedStyle(cell).paddingTop) || 0;
            cell.style.paddingTop = (basePt + delta) + 'px';
            cell.setAttribute('data-omni-pg-pad', '1');
          });
        }
        advancePageBounds(getOffsetTopInBody(tr, body) + tr.offsetHeight);
      });
      maxBottom = Math.max(maxBottom, getOffsetTopInBody(el, body) + el.offsetHeight);
      return;
    }

    const top = getOffsetTopInBody(el, body);
    const h = Math.max(18, el.offsetHeight);
    let p = Math.max(minPageIdx, Math.floor(Math.max(0, top - WORD_MARGIN_Y) / WORD_PAGE_STEP));
    const pStart = WORD_MARGIN_Y + p * WORD_PAGE_STEP;
    const pEnd = pStart + WORD_BODY_H;
    const isHeading = /^h[1-6]$/.test(tag);

    if (top < pStart) {
      pushWordElToY(el, body, pStart);
    } else if ((top + h > pEnd && h <= WORD_BODY_H) || (isHeading && top + h > pEnd - 44)) {
      p += 1;
      pushWordElToY(el, body, WORD_MARGIN_Y + p * WORD_PAGE_STEP);
    }
    advancePageBounds(getOffsetTopInBody(el, body) + el.offsetHeight);
  };

  children.forEach(el => layoutFlowElement(el));

  const N = Math.max(
    1,
    minPageIdx + 1,
    Math.floor(Math.max(0, maxBottom - 1 - WORD_MARGIN_Y) / WORD_PAGE_STEP) + 1
  );
  wordTotalPages = N;
  const stageH = N * WORD_PAGE_H + (N - 1) * WORD_PAGE_GAP;
  stage.style.height = stageH + 'px';
  body.style.minHeight = stageH + 'px';

  let cardsHtml = '';
  for (let i = 0; i < N; i++) {
    const isFirst = (i === 0);
    cardsHtml += `
      <div class="word-page-card${i + 1 === currentWordPage ? ' active-page' : ''}" data-page-idx="${i}" style="margin-bottom:${i < N - 1 ? WORD_PAGE_GAP : 0}px;">
        <div class="word-page-corner tl"></div>
        <div class="word-page-corner tr"></div>
        <div class="word-page-corner bl"></div>
        <div class="word-page-corner br"></div>
        ${isFirst ? '<div class="a4-ruler mono"><span>|— 0cm</span><span>2</span><span>4</span><span>6</span><span>8</span><span>10</span><span>12</span><span>14</span><span>15.9cm —|</span></div>' : ''}
        <div class="word-page-footer">— 第 ${i + 1} 页 / 共 ${N} 页 —</div>
      </div>`;
  }
  backdrop.innerHTML = cardsHtml;
  updateWordPagerUI();
  fitWordSheetScale();
}

function fitWordSheetScale() {
  const sheet = document.getElementById('editor-view-word');
  const wrap = document.querySelector('#view-knowledge .editor-content-wrap');
  const fitWidthBtn = document.getElementById('word-fit-width-btn');
  const pageBtn = document.getElementById('word-zoom-btn');
  const pctBtn = document.getElementById('word-zoom-pct');
  const stPctBtn = document.getElementById('word-status-zoom-pct');
  const rangeEl = document.getElementById('word-zoom-range');
  if (!sheet || !wrap) return;
  if (sheet.classList.contains('hidden')) return;
  const availW = Math.max(360, wrap.clientWidth - 24);
  const availH = Math.max(320, wrap.clientHeight - 20);
  let z = 1;
  if (wordFitMode === 'width') {
    z = Math.max(0.55, Math.min(1.45, availW / WORD_PAGE_W));
  } else if (wordFitMode === 'page') {
    z = Math.max(0.5, Math.min(1.25, availW / WORD_PAGE_W, availH / WORD_PAGE_H));
  } else {
    z = Math.max(0.5, Math.min(1.8, wordCustomZoom));
  }
  wordEffectiveZoom = z;
  sheet.style.zoom = z.toFixed(3);
  const pct = Math.round(z * 100);
  if (pctBtn) pctBtn.textContent = `${pct}%`;
  if (stPctBtn) stPctBtn.textContent = `${pct}%`;
  if (rangeEl && document.activeElement !== rangeEl) rangeEl.value = String(Math.max(50, Math.min(180, pct)));
  if (fitWidthBtn) {
    fitWidthBtn.style.background = (wordFitMode === 'width') ? 'var(--bg-active)' : '';
    fitWidthBtn.style.color = (wordFitMode === 'width') ? 'var(--text-active)' : '';
  }
  if (pageBtn) {
    pageBtn.textContent = wordFitMode === 'page' ? '📄 整页 ✓' : '📄 整页';
    pageBtn.style.background = (wordFitMode === 'page') ? 'var(--bg-active)' : '';
    pageBtn.style.color = (wordFitMode === 'page') ? 'var(--text-active)' : '';
  }
}

function setWordFitMode(mode) {
  wordFitMode = (mode === 'page') ? 'page' : 'width';
  fitWordSheetScale();
}

function toggleWordFitMode() {
  wordFitMode = (wordFitMode === 'page') ? 'width' : 'page';
  fitWordSheetScale();
}

function setWordCustomZoom(z) {
  wordCustomZoom = Math.max(0.5, Math.min(1.8, z));
  wordFitMode = 'custom';
  fitWordSheetScale();
}

function stepWordZoom(delta) {
  const base = wordEffectiveZoom || 1.0;
  const next = Math.round((base + delta) * 20) / 20;
  setWordCustomZoom(next);
}

function toggleKnowledgeLeftPane() {
  const pane = document.getElementById('knowledge-left-pane');
  const btn = document.getElementById('btn-toggle-know-left');
  if (!pane) return;
  const collapsed = pane.classList.toggle('pane-collapsed');
  if (btn) btn.textContent = collapsed ? '▶ 展开目录' : '◀ 收起目录';
  requestAnimationFrame(() => fitWordSheetScale());
}

function toggleKnowledgeDock() {
  const dock = document.getElementById('knowledge-side-dock');
  const btn = document.getElementById('btn-toggle-know-dock');
  if (!dock) return;
  const collapsed = dock.classList.toggle('dock-collapsed');
  if (btn) btn.textContent = collapsed ? '◧ 展开工具栏' : '◧ 收起工具栏';
  requestAnimationFrame(() => fitWordSheetScale());
}

async function autoOpenFirstDoc() {
  const files = (appState.tree && appState.tree.files) || [];
  if (files.length > 0 && !activeDocPath) {
    const preferred = files.find(f => f.ext === '.md') || files[0];
    await openVaultFile(preferred.rel_path);
  }
}

