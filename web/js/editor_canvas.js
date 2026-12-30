// ============================================================================
// 代码框可视化弹窗
// ============================================================================
function openCodeBoxModal(targetEl = null) {
  editingAtomicEl = targetEl;
  const langEl = document.getElementById('code-box-lang');
  const codeEl = document.getElementById('code-box-input');
  if (targetEl) {
    langEl.value = targetEl.getAttribute('data-lang') || 'python';
    codeEl.value = targetEl.getAttribute('data-code') || targetEl.querySelector('pre code')?.textContent || '';
  } else {
    langEl.value = 'python';
    codeEl.value = 'def solve(n):\n    return n * (n + 1) // 2';
  }
  document.getElementById('code-box-modal').classList.remove('hidden');
}

function editCodeBoxBlock(btnOrEl) {
  const box = btnOrEl.classList?.contains('omni-code-box') ? btnOrEl : btnOrEl.closest('.omni-code-box');
  if (box) openCodeBoxModal(box);
}

async function confirmCodeBoxModal() {
  const lang = document.getElementById('code-box-lang').value || 'text';
  const code = document.getElementById('code-box-input').value;
  closeModal('code-box-modal');
  if (editingAtomicEl && editingAtomicEl.classList.contains('omni-code-box')) {
    editingAtomicEl.setAttribute('data-lang', lang);
    editingAtomicEl.setAttribute('data-code', code);
    const lspan = editingAtomicEl.querySelector('.omni-code-lang');
    if (lspan) lspan.textContent = lang;
    const preCode = editingAtomicEl.querySelector('pre code');
    if (preCode) preCode.textContent = code;
    onWordBodyInput();
    showToast('已更新代码框');
    return;
  }
  if (currentEditorMode === 'word') syncWordToMdImmediate();
  const ed = document.getElementById('md-source-editor');
  ed.value += `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n`;
  await renderMdToWordDom(ed.value);
  setDirty(true);
  showToast('已插入代码框');
}

// ============================================================================
// 可视化数学公式编辑器弹窗
// ============================================================================
function openFormulaStudioModal(targetEl = null) {
  editingAtomicEl = targetEl;
  const inp = document.getElementById('formula-studio-input');
  const inlineChk = document.getElementById('formula-inline-mode');
  if (targetEl) {
    inp.value = targetEl.getAttribute('data-tex') || '';
    inlineChk.checked = targetEl.classList.contains('omni-inline-math');
  } else {
    inp.value = '\\mathcal{L}_{total} = \\sum_{i=1}^{N} (y_i - \\hat{y}_i)^2 + \\lambda \\|\\mathbf{W}\\|_2^2';
    inlineChk.checked = false;
  }
  document.getElementById('formula-studio-modal').classList.remove('hidden');
  previewFormulaStudio();
}

function editFormulaBlock(btnOrEl) {
  const blk = (btnOrEl.classList?.contains('omni-math-block') || btnOrEl.classList?.contains('omni-inline-math'))
    ? btnOrEl : btnOrEl.closest('.omni-math-block, .omni-inline-math');
  if (blk) openFormulaStudioModal(blk);
}

function insertFormulaSnippet(snip) {
  const inp = document.getElementById('formula-studio-input');
  const s = inp.selectionStart, e = inp.selectionEnd;
  inp.setRangeText(snip, s, e, 'end');
  inp.focus();
  previewFormulaStudio();
}

let formulaPreviewTimer = null;
function previewFormulaStudio() {
  clearTimeout(formulaPreviewTimer);
  formulaPreviewTimer = setTimeout(async () => {
    const tex = document.getElementById('formula-studio-input').value.trim();
    const res = await api('/api/render-md', { method: 'POST', body: JSON.stringify({ markdown: `$$${tex}$$` }) });
    if (res.ok) {
      const tmp = document.createElement('div');
      tmp.innerHTML = res.html;
      const rendered = tmp.querySelector('.omni-math-rendered');
      document.getElementById('formula-studio-preview').innerHTML = rendered ? rendered.innerHTML : escapeXml(tex);
    }
  }, 120);
}

async function confirmFormulaStudioModal() {
  const tex = document.getElementById('formula-studio-input').value.trim();
  const isInline = document.getElementById('formula-inline-mode').checked;
  closeModal('formula-studio-modal');
  if (!tex) return;

  if (editingAtomicEl && (editingAtomicEl.classList.contains('omni-math-block') || editingAtomicEl.classList.contains('omni-inline-math'))) {
    editingAtomicEl.setAttribute('data-tex', tex);
    const md = syncWordToMdImmediate();
    await renderMdToWordDom(md);
    setDirty(true);
    showToast('已更新数学公式（Word 导出原生 OMML）');
    return;
  }
  if (currentEditorMode === 'word') syncWordToMdImmediate();
  const ed = document.getElementById('md-source-editor');
  ed.value += isInline ? ` $${tex}$ ` : `\n\n$$\n${tex}\n$$\n`;
  await renderMdToWordDom(ed.value);
  setDirty(true);
  showToast('已插入数学公式框');
}

// ============================================================================
// Figma 风格算法可视化框 (拖拽画布 + 模板 + Inspector + 高清 PNG 导出)
// ============================================================================
let figmaState = {
  width: 680,
  height: 380,
  title: '算法求解流程图',
  nodes: [],
  edges: []
};
let figmaTool = 'select'; // 'select' | 'connect'
let figmaSelectedNodeId = null;
let figmaSelectedEdgeIdx = -1;
let figmaConnectSourceId = null;
let figmaDrag = null;

const FIGMA_TEMPLATES = {
  dp: {
    width: 680, height: 380, title: '动态规划 (DP) 状态转移框图',
    nodes: [
      { id: 'n1', shape: 'pill', x: 260, y: 24, w: 150, h: 44, fill: '#EFF6FF', stroke: '#2563EB', label: '初始化边界', sub: 'dp[0] = base' },
      { id: 'n2', shape: 'io', x: 245, y: 100, w: 180, h: 48, fill: '#ECFDF5', stroke: '#059669', label: '读取状态与决策空间', sub: 'State s ∈ S' },
      { id: 'n3', shape: 'rect', x: 225, y: 182, w: 220, h: 56, fill: '#FFFBEB', stroke: '#D97706', label: '状态转移方程更新', sub: 'dp[i] = min(dp[j]+w)' },
      { id: 'n4', shape: 'diamond', x: 255, y: 266, w: 160, h: 56, fill: '#F5F3FF', stroke: '#7C3AED', label: '遍历完所有阶段?', sub: '' },
      { id: 'n5', shape: 'pill', x: 485, y: 272, w: 150, h: 44, fill: '#ECFDF5', stroke: '#059669', label: '输出最优解', sub: 'dp[N]' }
    ],
    edges: [
      { from: 'n1', to: 'n2', label: '' },
      { from: 'n2', to: 'n3', label: '枚举转移' },
      { from: 'n3', to: 'n4', label: '' },
      { from: 'n4', to: 'n2', label: '否 (继续迭代)', dashed: true },
      { from: 'n4', to: 'n5', label: '是' }
    ]
  },
  model: {
    width: 680, height: 380, title: '数学建模综合优化求解架构',
    nodes: [
      { id: 'f1', shape: 'frame', x: 24, y: 50, w: 632, h: 112, stroke: '#94A3B8', label: '阶段一：问题预处理与特征构建' },
      { id: 'n1', shape: 'io', x: 46, y: 90, w: 160, h: 50, fill: '#EFF6FF', stroke: '#2563EB', label: '原始多源数据', sub: '缺失值/异常清洗' },
      { id: 'n2', shape: 'rect', x: 256, y: 90, w: 170, h: 50, fill: '#ECFDF5', stroke: '#059669', label: '指标归一化与降维', sub: '熵权法 / PCA' },
      { id: 'n3', shape: 'rect', x: 472, y: 90, w: 165, h: 50, fill: '#FFFBEB', stroke: '#D97706', label: '目标函数与约束建模', sub: 'min J(x), s.t. g≤0' },
      { id: 'n4', shape: 'rect', x: 140, y: 215, w: 190, h: 56, fill: '#F5F3FF', stroke: '#7C3AED', label: '智能优化求解器', sub: 'NSGA-II / 退火算法' },
      { id: 'n5', shape: 'diamond', x: 385, y: 215, w: 160, h: 56, fill: '#FEF2F2', stroke: '#DC2626', label: '满足灵敏度检验?', sub: '' },
      { id: 'n6', shape: 'pill', x: 255, y: 310, w: 180, h: 44, fill: '#ECFDF5', stroke: '#059669', label: '稳定策略输出', sub: 'O(G·P·D)' }
    ],
    edges: [
      { from: 'n1', to: 'n2', label: '' },
      { from: 'n2', to: 'n3', label: '' },
      { from: 'n3', to: 'n4', label: '求解' },
      { from: 'n4', to: 'n5', label: '扰动检验' },
      { from: 'n5', to: 'n6', label: '收敛通过' }
    ]
  },
  binary: {
    width: 680, height: 380, title: '二分查找 / 迭代收敛判断流程',
    nodes: [
      { id: 'n1', shape: 'pill', x: 260, y: 28, w: 160, h: 44, fill: '#EFF6FF', stroke: '#2563EB', label: '初始化区间', sub: 'l = 0, r = n - 1' },
      { id: 'n2', shape: 'diamond', x: 250, y: 105, w: 180, h: 56, fill: '#FFFBEB', stroke: '#D97706', label: 'l <= r ?', sub: '' },
      { id: 'n3', shape: 'rect', x: 245, y: 196, w: 190, h: 52, fill: '#ECFDF5', stroke: '#059669', label: '计算中点 mid', sub: 'mid = (l + r) >> 1' },
      { id: 'n4', shape: 'rect', x: 55, y: 285, w: 170, h: 50, fill: '#F5F3FF', stroke: '#7C3AED', label: '更新左右边界', sub: 'l = mid+1 或 r = mid-1' },
      { id: 'n5', shape: 'pill', x: 470, y: 111, w: 155, h: 44, fill: '#ECFDF5', stroke: '#059669', label: '返回答案', sub: 'O(log N)' }
    ],
    edges: [
      { from: 'n1', to: 'n2', label: '' },
      { from: 'n2', to: 'n3', label: '是' },
      { from: 'n2', to: 'n5', label: '否' },
      { from: 'n3', to: 'n4', label: 'check(mid)' },
      { from: 'n4', to: 'n2', label: '继续二分', dashed: true }
    ]
  },
  transformer: {
    width: 680, height: 380, title: 'Scaled Dot-Product Attention 结构图',
    nodes: [
      { id: 'n1', shape: 'io', x: 48, y: 48, w: 120, h: 46, fill: '#EFF6FF', stroke: '#2563EB', label: 'Query (Q)', sub: 'R^(n×d)' },
      { id: 'n2', shape: 'io', x: 48, y: 158, w: 120, h: 46, fill: '#EFF6FF', stroke: '#2563EB', label: 'Key (K)', sub: 'R^(m×d)' },
      { id: 'n3', shape: 'io', x: 48, y: 268, w: 120, h: 46, fill: '#ECFDF5', stroke: '#059669', label: 'Value (V)', sub: 'R^(m×dv)' },
      { id: 'n4', shape: 'rect', x: 230, y: 98, w: 155, h: 54, fill: '#FFFBEB', stroke: '#D97706', label: 'MatMul & Scale', sub: 'QK^T / √d_k' },
      { id: 'n5', shape: 'rect', x: 230, y: 205, w: 155, h: 50, fill: '#F5F3FF', stroke: '#7C3AED', label: 'Softmax 权重', sub: 'exp / Σexp' },
      { id: 'n6', shape: 'pill', x: 455, y: 170, w: 175, h: 56, fill: '#ECFDF5', stroke: '#059669', label: '加权聚合输出', sub: 'Attn(Q,K,V)' }
    ],
    edges: [
      { from: 'n1', to: 'n4', label: '' },
      { from: 'n2', to: 'n4', label: '' },
      { from: 'n4', to: 'n5', label: 'Mask可选' },
      { from: 'n5', to: 'n6', label: '' },
      { from: 'n3', to: 'n6', label: 'MatMul' }
    ]
  }
};

function openFigmaStudioModal(targetEl = null) {
  editingAtomicEl = targetEl;
  figmaSelectedNodeId = null;
  figmaSelectedEdgeIdx = -1;
  figmaConnectSourceId = null;
  setFigmaTool('select');
  if (targetEl) {
    try {
      const parsed = JSON.parse(targetEl.getAttribute('data-figma-json') || '{}');
      figmaState = {
        width: parsed.width || 680,
        height: parsed.height || 380,
        title: parsed.title || '算法流程可视化框',
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : []
      };
    } catch (_) {
      figmaState = JSON.parse(JSON.stringify(FIGMA_TEMPLATES.dp));
    }
  } else {
    figmaState = JSON.parse(JSON.stringify(FIGMA_TEMPLATES.dp));
  }
  document.getElementById('figma-doc-title').value = figmaState.title;
  document.getElementById('figma-template-select').value = '';
  document.getElementById('figma-studio-modal').classList.remove('hidden');
  renderFigmaStudioCanvas();
  syncFigmaInspector();
}

function editFigmaBlock(btnOrEl) {
  const blk = btnOrEl.classList?.contains('omni-figma-block') ? btnOrEl : btnOrEl.closest('.omni-figma-block');
  if (blk) openFigmaStudioModal(blk);
}

function loadFigmaTemplate(key) {
  if (!key || !FIGMA_TEMPLATES[key]) return;
  figmaState = JSON.parse(JSON.stringify(FIGMA_TEMPLATES[key]));
  figmaSelectedNodeId = null;
  figmaSelectedEdgeIdx = -1;
  document.getElementById('figma-doc-title').value = figmaState.title;
  renderFigmaStudioCanvas();
  syncFigmaInspector();
}

function setFigmaTool(tool) {
  figmaTool = tool;
  figmaConnectSourceId = null;
  document.getElementById('figma-tool-select').classList.toggle('active', tool === 'select');
  document.getElementById('figma-tool-connect').classList.toggle('active', tool === 'connect');
}

function addFigmaNode(shape) {
  const id = 'n' + Date.now().toString().slice(-5);
  const labelMap = { pill: '开始/结束', rect: '算法步骤', diamond: '条件判断?', io: '数据/状态', frame: '子模块容器' };
  figmaState.nodes.push({
    id, shape,
    x: 60 + (figmaState.nodes.length % 5) * 35,
    y: 70 + (figmaState.nodes.length % 4) * 35,
    w: shape === 'frame' ? 240 : 145,
    h: shape === 'frame' ? 120 : 50,
    fill: '#FFFFFF',
    stroke: shape === 'frame' ? '#94A3B8' : '#2563EB',
    label: labelMap[shape] || '节点',
    sub: ''
  });
  figmaSelectedNodeId = id;
  figmaSelectedEdgeIdx = -1;
  renderFigmaStudioCanvas();
  syncFigmaInspector();
}

function computeClippedEdgeCoords(fn, tn) {
  const x1 = fn.x + (fn.w || 120) * 0.5, y1 = fn.y + (fn.h || 48) * 0.5;
  const x2 = tn.x + (tn.w || 120) * 0.5, y2 = tn.y + (tn.h || 48) * 0.5;
  const dx = x2 - x1, dy = y2 - y1;
  const fw = (fn.w || 120) * 0.5, fh = (fn.h || 48) * 0.5;
  const tw = (tn.w || 120) * 0.5, th = (tn.h || 48) * 0.5;
  let sx = x1, sy = y1, ex = x2, ey = y2;
  if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
    if (Math.abs(dx) * fh > Math.abs(dy) * fw) {
      sx = x1 + (dx > 0 ? fw : -fw); sy = y1 + dy * (fw / Math.abs(dx));
    } else {
      sy = y1 + (dy > 0 ? fh : -fh); sx = x1 + dx * (fh / Math.abs(dy));
    }
    if (Math.abs(dx) * th > Math.abs(dy) * tw) {
      ex = x2 - (dx > 0 ? tw : -tw); ey = y2 - dy * (tw / Math.abs(dx));
    } else {
      ey = y2 - (dy > 0 ? th : -th); ex = x2 - dx * (th / Math.abs(dy));
    }
  }
  return { sx, sy, ex, ey };
}

function renderFigmaStudioCanvas() {
  figmaState.title = document.getElementById('figma-doc-title').value || '算法流程可视化框';
  const svg = document.getElementById('figma-studio-svg');
  const nmap = {};
  figmaState.nodes.forEach(n => { nmap[n.id] = n; });

  let out = `
    <defs>
      <marker id="fig-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
      </marker>
      <pattern id="fig-dots" width="20" height="20" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="0.9" fill="#CBD5E1"/>
      </pattern>
    </defs>
    <rect width="680" height="380" fill="#F8FAFC"/>
    <rect width="680" height="380" fill="url(#fig-dots)" opacity="0.7"/>
    <text x="16" y="24" font-size="12.5" font-weight="700" font-family="'黑体','Microsoft YaHei',sans-serif" fill="#1E293B">${escapeXml(figmaState.title)}</text>`;

  // Frames first
  figmaState.nodes.filter(n => n.shape === 'frame').forEach(n => {
    const sel = (n.id === figmaSelectedNodeId);
    out += `<g data-nid="${n.id}" style="cursor:move;">
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="rgba(241,245,249,0.55)"
            stroke="${sel ? '#2563EB' : (n.stroke || '#94A3B8')}" stroke-width="${sel ? 2.5 : 1.5}" stroke-dasharray="5 4"/>
      <text x="${n.x + 10}" y="${n.y + 18}" font-size="11" font-weight="600" fill="#475569">${escapeXml(n.label)}</text>
    </g>`;
  });

  // Edges
  figmaState.edges.forEach((e, idx) => {
    const fn = nmap[e.from], tn = nmap[e.to];
    if (!fn || !tn) return;
    const { sx, sy, ex, ey } = computeClippedEdgeCoords(fn, tn);
    const sel = (idx === figmaSelectedEdgeIdx);
    out += `<g data-eidx="${idx}" style="cursor:pointer;">
      <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="transparent" stroke-width="12"/>
      <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${sel ? '#2563EB' : '#475569'}" stroke-width="${sel ? 2.6 : 1.8}"
            ${e.dashed ? 'stroke-dasharray="5 3"' : ''} marker-end="url(#fig-arrow)"/>`;
    if (e.label) {
      const mx = (sx + ex) * 0.5, my = (sy + ey) * 0.5 - 5;
      out += `<rect x="${mx - e.label.length * 5 - 4}" y="${my - 11}" width="${e.label.length * 10 + 8}" height="15" rx="4" fill="#FFFFFF" opacity="0.92"/>
              <text x="${mx}" y="${my}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#334155">${escapeXml(e.label)}</text>`;
    }
    out += `</g>`;
  });

  // Normal Nodes
  figmaState.nodes.filter(n => n.shape !== 'frame').forEach(n => {
    const sel = (n.id === figmaSelectedNodeId || n.id === figmaConnectSourceId);
    const stroke = sel ? '#2563EB' : (n.stroke || '#2563EB');
    const sw = sel ? 2.8 : 1.8;
    const fill = n.fill || '#FFFFFF';
    out += `<g data-nid="${n.id}" style="cursor:${figmaTool === 'connect' ? 'crosshair' : 'move'};">`;
    if (n.shape === 'pill') {
      out += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.h * 0.5}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    } else if (n.shape === 'diamond') {
      const cx = n.x + n.w * 0.5, cy = n.y + n.h * 0.5;
      out += `<polygon points="${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    } else if (n.shape === 'io') {
      const sk = 12;
      out += `<polygon points="${n.x + sk},${n.y} ${n.x + n.w},${n.y} ${n.x + n.w - sk},${n.y + n.h} ${n.x},${n.y + n.h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    } else {
      out += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    }
    const cx = n.x + n.w * 0.5, cy = n.y + n.h * 0.5;
    if (!n.sub) {
      out += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="600" font-family="'黑体','Microsoft YaHei',sans-serif" fill="#0F172A">${escapeXml(n.label)}</text>`;
    } else {
      out += `<text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="11.5" font-weight="700" font-family="'黑体','Microsoft YaHei',sans-serif" fill="#0F172A">${escapeXml(n.label)}</text>
              <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="10" font-family="Consolas,monospace" fill="#475569">${escapeXml(n.sub)}</text>`;
    }
    out += `</g>`;
  });

  svg.innerHTML = out;
}

function initFigmaSvgHandlers() {
  const svg = document.getElementById('figma-studio-svg');
  if (!svg || svg.dataset.bound) return;
  svg.dataset.bound = '1';

  const svgPoint = (e) => {
    const r = svg.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (680 / r.width), y: (e.clientY - r.top) * (380 / r.height) };
  };

  svg.addEventListener('mousedown', e => {
    const ng = e.target.closest('g[data-nid]');
    const eg = e.target.closest('g[data-eidx]');
    if (ng) {
      const nid = ng.getAttribute('data-nid');
      if (figmaTool === 'connect') {
        if (!figmaConnectSourceId) {
          figmaConnectSourceId = nid;
          showToast('已选起点，请点击目标节点完成连线');
        } else if (figmaConnectSourceId !== nid) {
          figmaState.edges.push({ from: figmaConnectSourceId, to: nid, label: '' });
          figmaConnectSourceId = null;
          figmaSelectedEdgeIdx = figmaState.edges.length - 1;
          figmaSelectedNodeId = null;
        }
        renderFigmaStudioCanvas();
        syncFigmaInspector();
        return;
      }
      figmaSelectedNodeId = nid;
      figmaSelectedEdgeIdx = -1;
      const node = figmaState.nodes.find(n => n.id === nid);
      if (node) {
        const pt = svgPoint(e);
        figmaDrag = { node, offX: pt.x - node.x, offY: pt.y - node.y };
      }
      renderFigmaStudioCanvas();
      syncFigmaInspector();
    } else if (eg) {
      figmaSelectedEdgeIdx = parseInt(eg.getAttribute('data-eidx'), 10);
      figmaSelectedNodeId = null;
      renderFigmaStudioCanvas();
      syncFigmaInspector();
    } else {
      figmaSelectedNodeId = null;
      figmaSelectedEdgeIdx = -1;
      figmaConnectSourceId = null;
      renderFigmaStudioCanvas();
      syncFigmaInspector();
    }
  });

  window.addEventListener('mousemove', e => {
    if (!figmaDrag) return;
    const pt = svgPoint(e);
    figmaDrag.node.x = Math.round(Math.max(4, Math.min(676 - figmaDrag.node.w, pt.x - figmaDrag.offX)) / 5) * 5;
    figmaDrag.node.y = Math.round(Math.max(30, Math.min(376 - figmaDrag.node.h, pt.y - figmaDrag.offY)) / 5) * 5;
    renderFigmaStudioCanvas();
  });

  window.addEventListener('mouseup', () => { figmaDrag = null; });
}

function syncFigmaInspector() {
  const emptyEl = document.getElementById('figma-prop-empty');
  const nodeEl = document.getElementById('figma-node-props');
  const edgeEl = document.getElementById('figma-edge-props');
  emptyEl.classList.add('hidden'); nodeEl.classList.add('hidden'); edgeEl.classList.add('hidden');

  if (figmaSelectedNodeId) {
    const n = figmaState.nodes.find(x => x.id === figmaSelectedNodeId);
    if (n) {
      nodeEl.classList.remove('hidden');
      document.getElementById('fig-p-label').value = n.label || '';
      document.getElementById('fig-p-sub').value = n.sub || '';
      document.getElementById('fig-p-w').value = n.w || 130;
      document.getElementById('fig-p-h').value = n.h || 50;
      return;
    }
  }
  if (figmaSelectedEdgeIdx >= 0 && figmaState.edges[figmaSelectedEdgeIdx]) {
    const ed = figmaState.edges[figmaSelectedEdgeIdx];
    edgeEl.classList.remove('hidden');
    document.getElementById('fig-e-label').value = ed.label || '';
    document.getElementById('fig-e-dashed').checked = !!ed.dashed;
    return;
  }
  emptyEl.classList.remove('hidden');
}

function updateSelectedFigmaNode() {
  const n = figmaState.nodes.find(x => x.id === figmaSelectedNodeId);
  if (!n) return;
  n.label = document.getElementById('fig-p-label').value;
  n.sub = document.getElementById('fig-p-sub').value;
  n.w = Math.max(50, Math.min(640, parseInt(document.getElementById('fig-p-w').value, 10) || 130));
  n.h = Math.max(30, Math.min(320, parseInt(document.getElementById('fig-p-h').value, 10) || 50));
  renderFigmaStudioCanvas();
}

function setFigmaNodeColor(fill, stroke) {
  const n = figmaState.nodes.find(x => x.id === figmaSelectedNodeId);
  if (!n) return;
  n.fill = fill; n.stroke = stroke;
  renderFigmaStudioCanvas();
}

function updateSelectedFigmaEdge() {
  const e = figmaState.edges[figmaSelectedEdgeIdx];
  if (!e) return;
  e.label = document.getElementById('fig-e-label').value;
  e.dashed = document.getElementById('fig-e-dashed').checked;
  renderFigmaStudioCanvas();
}

function deleteSelectedFigmaItem() {
  if (figmaSelectedNodeId) {
    figmaState.nodes = figmaState.nodes.filter(n => n.id !== figmaSelectedNodeId);
    figmaState.edges = figmaState.edges.filter(e => e.from !== figmaSelectedNodeId && e.to !== figmaSelectedNodeId);
    figmaSelectedNodeId = null;
  } else if (figmaSelectedEdgeIdx >= 0) {
    figmaState.edges.splice(figmaSelectedEdgeIdx, 1);
    figmaSelectedEdgeIdx = -1;
  }
  renderFigmaStudioCanvas();
  syncFigmaInspector();
}

// Rasterize Figma diagram to 2x Retina PNG for crisp WPS/Word embedding
async function rasterizeFigmaJsonToPngDataUrl(jsonStr) {
  const doc = JSON.parse(jsonStr);
  const W = doc.width || 680, H = doc.height || 380;
  const scale = 2;
  const cv = document.createElement('canvas');
  cv.width = W * scale; cv.height = H * scale;
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#CBD5E1';
  for (let y = 20; y < H; y += 20)
    for (let x = 20; x < W; x += 20) { ctx.beginPath(); ctx.arc(x, y, 0.9, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, W - 1.5, H - 1.5);

  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 13px "黑体", "Microsoft YaHei", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(doc.title || '算法流程可视化框', 16, 20);

  const nodes = doc.nodes || [], edges = doc.edges || [];
  const nmap = {};
  nodes.forEach(n => { nmap[n.id] = n; });

  // Frames
  nodes.filter(n => n.shape === 'frame').forEach(n => {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.fillStyle = 'rgba(241,245,249,0.6)';
    ctx.strokeStyle = n.stroke || '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(n.x, n.y, n.w, n.h, 10); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#475569'; ctx.font = 'bold 11px "黑体", "Microsoft YaHei", sans-serif';
    ctx.fillText(n.label || '', n.x + 10, n.y + 15);
    ctx.restore();
  });

  // Edges
  edges.forEach(e => {
    const fn = nmap[e.from], tn = nmap[e.to];
    if (!fn || !tn) return;
    const { sx, sy, ex, ey } = computeClippedEdgeCoords(fn, tn);
    ctx.save();
    if (e.dashed) ctx.setLineDash([5, 3]);
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(ey - sy, ex - sx);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 9 * Math.cos(ang - 0.38), ey - 9 * Math.sin(ang - 0.38));
    ctx.lineTo(ex - 9 * Math.cos(ang + 0.38), ey - 9 * Math.sin(ang + 0.38));
    ctx.closePath(); ctx.fill();
    if (e.label) {
      const mx = (sx + ex) * 0.5, my = (sy + ey) * 0.5 - 6;
      ctx.font = '600 10.5px "宋体", "Microsoft YaHei", sans-serif';
      const tw = ctx.measureText(e.label).width + 8;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(mx - tw * 0.5, my - 8, tw, 15);
      ctx.fillStyle = '#334155'; ctx.textAlign = 'center';
      ctx.fillText(e.label, mx, my);
    }
    ctx.restore();
  });

  // Shapes
  nodes.filter(n => n.shape !== 'frame').forEach(n => {
    ctx.save();
    ctx.fillStyle = n.fill || '#FFFFFF';
    ctx.strokeStyle = n.stroke || '#2563EB';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (n.shape === 'pill') {
      ctx.roundRect(n.x, n.y, n.w, n.h, n.h * 0.5);
    } else if (n.shape === 'diamond') {
      const cx = n.x + n.w * 0.5, cy = n.y + n.h * 0.5;
      ctx.moveTo(cx, n.y); ctx.lineTo(n.x + n.w, cy); ctx.lineTo(cx, n.y + n.h); ctx.lineTo(n.x, cy); ctx.closePath();
    } else if (n.shape === 'io') {
      const sk = 12;
      ctx.moveTo(n.x + sk, n.y); ctx.lineTo(n.x + n.w, n.y); ctx.lineTo(n.x + n.w - sk, n.y + n.h); ctx.lineTo(n.x, n.y + n.h); ctx.closePath();
    } else {
      ctx.roundRect(n.x, n.y, n.w, n.h, 8);
    }
    ctx.fill(); ctx.stroke();

    const cx = n.x + n.w * 0.5, cy = n.y + n.h * 0.5;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 12px "黑体", "Microsoft YaHei", sans-serif';
    if (!n.sub) {
      ctx.fillText(n.label || '', cx, cy);
    } else {
      ctx.fillText(n.label || '', cx, cy - 8);
      ctx.fillStyle = '#475569';
      ctx.font = '10px Consolas, monospace';
      ctx.fillText(n.sub, cx, cy + 9);
    }
    ctx.restore();
  });

  return cv.toDataURL('image/png');
}

async function confirmFigmaStudioModal() {
  figmaState.title = document.getElementById('figma-doc-title').value || '算法流程可视化框';
  const jsonStr = JSON.stringify(figmaState);
  closeModal('figma-studio-modal');

  if (editingAtomicEl && editingAtomicEl.classList.contains('omni-figma-block')) {
    editingAtomicEl.setAttribute('data-figma-json', jsonStr);
    const md = syncWordToMdImmediate();
    await renderMdToWordDom(md);
    setDirty(true);
    showToast('已更新 Figma 算法可视化图');
    return;
  }
  if (currentEditorMode === 'word') syncWordToMdImmediate();
  const ed = document.getElementById('md-source-editor');
  ed.value += `\n\n\`\`\`figma\n${jsonStr}\n\`\`\`\n`;
  await renderMdToWordDom(ed.value);
  setDirty(true);
  showToast('已插入 Figma 算法可视化框（转 Word 后在 WPS 直接高清显示）');
}

function insertFormulaIntoDoc() {
  const tex = document.getElementById('latex-code-box').value.trim();
  if (!tex) return;
  const editor = document.getElementById('md-source-editor');
  editor.value += `\n\n$$\n${tex}\n$$\n`;
  onMarkdownInput();
  switchEditorMode('word');
  showToast('已插入 LaTeX 公式块');
}

function insertWikilinkSample() {
  if (currentEditorMode === 'word') syncWordToMdImmediate();
  const editor = document.getElementById('md-source-editor');
  editor.value += '\n\n关联笔记：[[Vocabulary]]\n';
  onMarkdownInput();
  showToast('已插入双向链接 [[Vocabulary]]');
}

async function openPhysicalVaultFolder() {
  await api('/api/vault/open-folder', { method: 'POST', body: JSON.stringify({ path: appState.vault_path }) });
}

function toggleExportMenu(e) {
  e.stopPropagation();
  const menu = document.getElementById('export-pop-menu');
  if (menu) menu.classList.toggle('hidden');
}
function closeExportMenu() {
  const menu = document.getElementById('export-pop-menu');
  if (menu) menu.classList.add('hidden');
}

function openEditorContextMenu(e) {
  e.preventDefault();
  const menu = document.getElementById('editor-context-menu');
  menu.classList.remove('hidden');
  const mw = menu.offsetWidth || 256;
  const mh = menu.offsetHeight || 420;
  menu.style.left = Math.max(10, Math.min(e.clientX, window.innerWidth - mw - 10)) + 'px';
  menu.style.top = Math.max(10, Math.min(e.clientY, window.innerHeight - mh - 10)) + 'px';
}
function hideContextMenu() {
  document.getElementById('editor-context-menu').classList.add('hidden');
}
window.addEventListener('click', e => {
  hideContextMenu();
  if (!e.target.closest('#export-pop-menu')) closeExportMenu();
  if (!e.target.closest('.wps-color-wrap')) {
    ['hl-pop', 'fg-pop'].forEach(id => { const x = document.getElementById(id); if (x) x.classList.add('hidden'); });
  }
  if (!e.target.closest('#word-rendered-body') && !e.target.closest('#wps-float-toolbar')) {
    hideFloatToolbar();
  }
});
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (appState.active_tab === 'knowledge') saveActiveDoc();
    else if (appState.active_tab === 'english') saveCurrentWordNote();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && appState.active_tab === 'knowledge') {
    e.preventDefault();
    wpsInsertLinkPrompt();
  }
});
initFigmaSvgHandlers();

