// ============================================================================
// 3D 立体三阶魔方 & 二阶音标魔方
// ============================================================================
const qwertyLetters = ['Q','W','E','R','T','Y','U','I','O','P','A','S','D','F','G','H','J','K','L','Z','X','C','V','B','N','M'];
const vowelSet = new Set(['A', 'E', 'I', 'O', 'U']);
const ipaSingle = {
  Q:'/kw/', W:'/w/', E:'/iː/', R:'/r/', T:'/t/', Y:'/j/', U:'/juː/', I:'/aɪ/', O:'/əʊ/', P:'/p/',
  A:'/eɪ/', S:'/s/', D:'/d/', F:'/f/', G:'/ɡ/', H:'/h/', J:'/dʒ/', K:'/k/', L:'/l/',
  Z:'/z/', X:'/ks/', C:'/k/', V:'/v/', B:'/b/', N:'/n/', M:'/m/'
};
const phoneticClusters = {
  I: [
    { combo: 'i',  ipa: '/ɪ/',   word: 'insight' },
    { combo: 'i',  ipa: '/aɪ/',  word: 'insight' },
    { combo: 'igh', ipa: '/aɪ/', word: 'paradigm' },
    { combo: 'ing', ipa: '/ɪŋ/', word: 'insight' },
    { combo: 'ir',  ipa: '/ɜːr/', word: 'heuristic' },
    { combo: 'ie',  ipa: '/iː/', word: 'architecture' },
    { combo: 'oi',  ipa: '/ɔɪ/', word: 'insight' }
  ],
  E: [
    { combo: 'e',  ipa: '/e/',   word: 'heuristic' },
    { combo: 'ee', ipa: '/iː/',  word: 'coherent' },
    { combo: 'ea', ipa: '/iː/',  word: 'insight' },
    { combo: 'er', ipa: '/ər/',  word: 'architecture' },
    { combo: 'eu', ipa: '/jʊə/', word: 'heuristic' },
    { combo: 'es', ipa: '/ɪs/',  word: 'synthesis' },
    { combo: 'ed', ipa: '/ɪd/',  word: 'paradigm' }
  ],
  A: [
    { combo: 'a',  ipa: '/æ/',   word: 'paradigm' },
    { combo: 'a',  ipa: '/eɪ/',  word: 'invariant' },
    { combo: 'ar', ipa: '/ɑːr/', word: 'architecture' },
    { combo: 'ai', ipa: '/eɪ/',  word: 'invariant' },
    { combo: 'al', ipa: '/ɔːl/', word: 'empirical' },
    { combo: 'at', ipa: '/æt/',  word: 'latency' },
    { combo: 'as', ipa: '/æs/',  word: 'stochastic' }
  ],
  O: [
    { combo: 'o',  ipa: '/ɒ/',   word: 'stochastic' },
    { combo: 'o',  ipa: '/əʊ/',  word: 'coherent' },
    { combo: 'or', ipa: '/ɔːr/', word: 'orthogonal' },
    { combo: 'oi', ipa: '/ɔɪ/',  word: 'insight' },
    { combo: 'ou', ipa: '/aʊ/',  word: 'robust' },
    { combo: 'on', ipa: '/ɒn/',  word: 'orthogonal' },
    { combo: 'oc', ipa: '/ɒk/',  word: 'stochastic' }
  ],
  U: [
    { combo: 'u',  ipa: '/ʌ/',   word: 'robust' },
    { combo: 'u',  ipa: '/juː/', word: 'ubiquitous' },
    { combo: 'ur', ipa: '/ɜːr/', word: 'architecture' },
    { combo: 'ue', ipa: '/uː/',  word: 'heuristic' },
    { combo: 'us', ipa: '/əs/',  word: 'ubiquitous' },
    { combo: 'ul', ipa: '/jʊl/', word: 'granular' },
    { combo: 'qu', ipa: '/kw/',  word: 'ubiquitous' }
  ],
  CH: [
    { combo: 'ch', ipa: '/k/',   word: 'architecture' },
    { combo: 'ch', ipa: '/tʃ/',  word: 'architecture' },
    { combo: 'ch', ipa: '/ʃ/',   word: 'architecture' },
    { combo: 'arch', ipa: '/ɑːk/', word: 'architecture' },
    { combo: 'st', ipa: '/st/',  word: 'stochastic' },
    { combo: 'th', ipa: '/θ/',   word: 'orthogonal' },
    { combo: 'ct', ipa: '/kt/',  word: 'trajectory' }
  ],
  TH: [
    { combo: 'th', ipa: '/θ/',   word: 'orthogonal' },
    { combo: 'th', ipa: '/ð/',   word: 'synthesis' },
    { combo: 'the', ipa: '/θi/', word: 'synthesis' },
    { combo: 'sy', ipa: '/sɪ/',  word: 'synthesis' },
    { combo: 'or', ipa: '/ɔː/',  word: 'orthogonal' },
    { combo: 'ch', ipa: '/k/',   word: 'stochastic' },
    { combo: 'st', ipa: '/st/',  word: 'stochastic' }
  ],
  AR: [
    { combo: 'ar', ipa: '/ɑːr/', word: 'architecture' },
    { combo: 'ar', ipa: '/ər/',  word: 'granular' },
    { combo: 'or', ipa: '/ɔːr/', word: 'orthogonal' },
    { combo: 'er', ipa: '/ər/',  word: 'coherent' },
    { combo: 'ir', ipa: '/ɜːr/', word: 'empirical' },
    { combo: 'ur', ipa: '/ɜːr/', word: 'architecture' },
    { combo: 'par', ipa: '/pær/', word: 'paradigm' }
  ],
  ST: [
    { combo: 'st', ipa: '/st/',  word: 'stochastic' },
    { combo: 'str', ipa: '/str/', word: 'stochastic' },
    { combo: 'tr', ipa: '/tr/',  word: 'trajectory' },
    { combo: 'sc', ipa: '/sk/',  word: 'discrepancy' },
    { combo: 'sp', ipa: '/sp/',  word: 'discrepancy' },
    { combo: 'ch', ipa: '/k/',   word: 'stochastic' },
    { combo: 'ic', ipa: '/ɪk/',  word: 'heuristic' }
  ],
  DEFAULT: [
    { combo: 'th', ipa: '/θ/',   word: 'synthesis' },
    { combo: 'ch', ipa: '/k/',   word: 'architecture' },
    { combo: 'st', ipa: '/st/',  word: 'stochastic' },
    { combo: 'tr', ipa: '/tr/',  word: 'trajectory' },
    { combo: 'er', ipa: '/ər/',  word: 'coherent' },
    { combo: 'ar', ipa: '/ɑːr/', word: 'architecture' },
    { combo: 'ic', ipa: '/ɪk/',  word: 'heuristic' }
  ]
};

function getPhoneticClusterList(token) {
  const key = String(token || '').toUpperCase();
  if (phoneticClusters[key]) return phoneticClusters[key];
  const ch = key[0] || 'A';
  const low = key.toLowerCase();
  const singleIpa = ipaSingle[ch] || `/${low}/`;
  return [
    { combo: low, ipa: singleIpa, word: currentWord },
    { combo: low + 'e', ipa: singleIpa, word: currentWord },
    { combo: low + 'r', ipa: '/r/', word: currentWord },
    { combo: low + 'n', ipa: '/n/', word: currentWord },
    { combo: low + 't', ipa: '/t/', word: currentWord },
    { combo: 'th', ipa: '/θ/', word: 'synthesis' },
    { combo: 'ing', ipa: '/ɪŋ/', word: 'insight' }
  ];
}

// ============================================================================
// 音标切分引擎：同音字母组合并块 + 标出音标 + 不发音字母单独占格(静)
// ============================================================================
const PHONICS_PATTERNS = [
  // 常见词尾与三字母音素
  { pat: 'tion', ipa: '/ʃn/' }, { pat: 'sion', ipa: '/ʒn/' }, { pat: 'ture', ipa: '/tʃər/' },
  { pat: 'ious', ipa: '/iəs/' }, { pat: 'eous', ipa: '/iəs/' }, { pat: 'igh', ipa: '/aɪ/' },
  { pat: 'ear', ipa: '/ɪər/' }, { pat: 'air', ipa: '/eər/' }, { pat: 'our', ipa: '/aʊr/' },
  // 常见二字母辅音/元音组合
  { pat: 'ch', ipa: '/tʃ/' }, { pat: 'sh', ipa: '/ʃ/' }, { pat: 'th', ipa: '/θ/' },
  { pat: 'ph', ipa: '/f/' },  { pat: 'wh', ipa: '/w/' }, { pat: 'qu', ipa: '/kw/' },
  { pat: 'ck', ipa: '/k/' },  { pat: 'ng', ipa: '/ŋ/' }, { pat: 'nk', ipa: '/ŋk/' },
  { pat: 'ar', ipa: '/ɑːr/' }, { pat: 'er', ipa: '/ər/' }, { pat: 'ir', ipa: '/ɜːr/' },
  { pat: 'or', ipa: '/ɔːr/' }, { pat: 'ur', ipa: '/ɜːr/' },
  { pat: 'ea', ipa: '/iː/' },  { pat: 'ee', ipa: '/iː/' }, { pat: 'oo', ipa: '/uː/' },
  { pat: 'ou', ipa: '/aʊ/' },  { pat: 'ow', ipa: '/əʊ/' }, { pat: 'ai', ipa: '/eɪ/' },
  { pat: 'ay', ipa: '/eɪ/' },  { pat: 'oi', ipa: '/ɔɪ/' }, { pat: 'oy', ipa: '/ɔɪ/' },
  { pat: 'au', ipa: '/ɔː/' },  { pat: 'aw', ipa: '/ɔː/' }, { pat: 'ie', ipa: '/iː/' },
  { pat: 'ei', ipa: '/eɪ/' },  { pat: 'eu', ipa: '/jʊə/' }, { pat: 'ic', ipa: '/ɪk/' }
];

function splitWordTo8CubeSlots(word, wordIpa = '') {
  const clean = String(word || '').replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const ipaLow = String(wordIpa || '').toLowerCase();

  const segments = [];
  let i = 0;
  while (i < lower.length) {
    // 1. 不发音规则：词尾静音 -e（前面是辅音且音标不以 /i/ 或 /e/ 结尾）
    if (i === lower.length - 1 && lower[i] === 'e' && lower.length >= 3 &&
        !'aeiou'.includes(lower[i - 1]) && !/[ieɪ][\/]?$/.test(ipaLow)) {
      segments.push({ label: 'E', ipa: '静', merged: false, silent: true });
      i += 1;
      continue;
    }
    // 2. 不发音规则：词首 kn- / wr- / ps- / pn-
    if (i === 0 && (lower.startsWith('kn') || lower.startsWith('wr') || lower.startsWith('ps') || lower.startsWith('pn'))) {
      segments.push({ label: clean[0], ipa: '静', merged: false, silent: true });
      i += 1;
      continue;
    }
    // 3. 不发音规则：gh (如 insight / high) 与词尾 -gm (paradigm) / -mb (climb)
    if (lower.startsWith('gh', i) && i > 0 && !ipaLow.includes('ɡ') && !ipaLow.includes('f')) {
      segments.push({ label: 'GH', ipa: '静', merged: true, silent: true });
      i += 2;
      continue;
    }
    if (i === lower.length - 2 && lower.endsWith('gm') && !ipaLow.includes('ɡ')) {
      segments.push({ label: 'G', ipa: '静', merged: false, silent: true });
      i += 1;
      continue;
    }
    if (i === lower.length - 2 && lower.endsWith('mb') && !ipaLow.includes('b')) {
      segments.push({ label: 'M', ipa: '/m/', merged: false, silent: false });
      segments.push({ label: 'B', ipa: '静', merged: false, silent: true });
      i += 2;
      continue;
    }

    // 4. 特殊复合音素匹配（参考实际音标消歧 ch=/k/ vs /tʃ/）
    if (lower.startsWith('igh', i) && (ipaLow.includes('aɪ') || !ipaLow)) {
      segments.push({ label: 'I', ipa: '/aɪ/', merged: false, silent: false });
      segments.push({ label: 'GH', ipa: '静', merged: true, silent: true });
      i += 3;
      continue;
    }

    let matched = null;
    for (const p of PHONICS_PATTERNS) {
      if (lower.startsWith(p.pat, i)) {
        let pIpa = p.ipa;
        if (p.pat === 'ch' && ipaLow && !ipaLow.includes('tʃ') && ipaLow.includes('k')) pIpa = '/k/';
        if (p.pat === 'th' && ipaLow && ipaLow.includes('ð') && !ipaLow.includes('θ')) pIpa = '/ð/';
        matched = { label: clean.slice(i, i + p.pat.length), ipa: pIpa, merged: true, silent: false };
        break;
      }
    }
    if (matched) {
      segments.push(matched);
      i += matched.label.length;
      continue;
    }

    // 5. 同字母双写合读 (如 tt/ss/ll/pp/cc)
    if (i + 1 < lower.length && lower[i] === lower[i + 1]) {
      const ch = clean[i];
      segments.push({ label: clean.slice(i, i + 2), ipa: ipaSingle[ch] || `/${lower[i]}/`, merged: true, silent: false });
      i += 2;
      continue;
    }

    // 6. 单字母音标
    const ch = clean[i];
    segments.push({ label: ch, ipa: ipaSingle[ch] || `/${lower[i]}/`, merged: false, silent: false });
    i += 1;
  }

  // 若仍超过 WIN 正面 8 个空位，优先合并非静音的短辅音连缀（如 st/tr/ct）直至 <= 8
  while (segments.length > 8) {
    let bestIdx = -1;
    let bestScore = 999;
    for (let k = 0; k < segments.length - 1; k++) {
      if (segments[k].silent || segments[k + 1].silent) continue;
      const score = segments[k].label.length + segments[k + 1].label.length;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = k;
      }
    }
    if (bestIdx < 0) bestIdx = 0;
    const a = segments[bestIdx], b = segments[bestIdx + 1];
    const cleanA = (a.ipa || '').replace(/\//g, '');
    const cleanB = (b.ipa || '').replace(/\//g, '');
    segments.splice(bestIdx, 2, {
      label: a.label + b.label,
      ipa: `/${cleanA}${cleanB}/`,
      merged: true,
      silent: false
    });
  }
  return segments;
}

// WIN 正面的 8 个环绕空位坐标 (绕中心 WIN=(0,0,1) 按顺时针/阅读顺序排列)
const WIN_FACE_SLOTS = [
  { x: -1, y: -1, z: 1 },
  { x:  0, y: -1, z: 1 },
  { x:  1, y: -1, z: 1 },
  { x: -1, y:  0, z: 1 },
  { x:  1, y:  0, z: 1 },
  { x: -1, y:  1, z: 1 },
  { x:  0, y:  1, z: 1 },
  { x:  1, y:  1, z: 1 }
];

let cubeDimension = '3x3', selectedLetter = 'I', cubieEntities = [], isSpinning = false;
let activeCubeSearchWord = '';
let camRotX = -24, camRotY = -36, camZoom = 1.0, pointerDown = false, pointerMoved = false, lastX = 0, lastY = 0;
let dragTarget = null; // { entity, faceKey, startX, startY, triggered }

const FACE_NORMALS = {
  front:  { x:  0, y:  0, z:  1 },
  back:   { x:  0, y:  0, z: -1 },
  right:  { x:  1, y:  0, z:  0 },
  left:   { x: -1, y:  0, z:  0 },
  top:    { x:  0, y: -1, z:  0 },
  bottom: { x:  0, y:  1, z:  0 }
};

function projectVecToScreen(v) {
  const ry = camRotY * Math.PI / 180;
  const rx = camRotX * Math.PI / 180;
  const x1 = v.x * Math.cos(ry) + v.z * Math.sin(ry);
  const y1 = v.y;
  const z1 = -v.x * Math.sin(ry) + v.z * Math.cos(ry);
  const x2 = x1;
  const y2 = y1 * Math.cos(rx) - z1 * Math.sin(rx);
  return { sx: x2, sy: y2 };
}

function resolveSliceDragMove(faceKey, cubie, dx, dy) {
  const n = FACE_NORMALS[faceKey];
  if (!n) return null;
  let best = null;
  let bestDot = -Infinity;

  for (const axis of ['x', 'y', 'z']) {
    if (n[axis] !== 0) continue; // 只沿与当前贴面垂直的切线方向旋转所在层
    for (const dir of [-1, 1]) {
      const movedN = rotateCoordByMove(n, { axis, layer: 0, dir });
      const proj = projectVecToScreen(movedN);
      const len = Math.hypot(proj.sx, proj.sy);
      if (len < 1e-4) continue;
      const dot = (proj.sx / len) * dx + (proj.sy / len) * dy;
      if (dot > bestDot) {
        bestDot = dot;
        best = { axis, layer: Math.round(cubie[axis]), dir };
      }
    }
  }
  return best;
}

function startStickerDrag(e, entity, faceKey, onTapFn = null) {
  if (e.button !== 0 || isSpinning) return;
  dragTarget = { entity, faceKey, startX: e.clientX, startY: e.clientY, triggered: false, onTap: onTapFn };
}

function zoomCube(delta) {
  camZoom = Math.max(0.60, Math.min(1.75, +(camZoom + delta).toFixed(2)));
  const pct = `${Math.round(camZoom * 100)}%`;
  const z1 = document.getElementById('cube-zoom-label');
  const z2 = document.getElementById('cube-zoom-label-2');
  if (z1) z1.textContent = pct;
  if (z2) z2.textContent = pct;
  syncCameraTransform(true);
}

function resetCubeZoom() {
  camZoom = 1.0;
  zoomCube(0);
}

function syncCameraTransform(smooth = false) {
  const world = document.getElementById('cube-world');
  if (!world) return;
  if (smooth) world.classList.add('smooth-cam');
  else world.classList.remove('smooth-cam');
  world.style.transform = `scale(${camZoom.toFixed(2)}) rotateX(${camRotX}deg) rotateY(${camRotY}deg)`;
}

function bindCubeStageGestures() {
  const stage = document.getElementById('cube-stage');
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    zoomCube(e.deltaY < 0 ? 0.08 : -0.08);
  }, { passive: false });
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest && e.target.closest('.cube-overlay-ctl')) return;
    pointerDown = true;
    pointerMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    // 若点在空白背景上（而非方块贴面），清空 dragTarget 以执行 360° 视角旋转
    if (!e.target.closest || !e.target.closest('.cubie-sticker')) {
      dragTarget = null;
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!pointerDown) return;
    if (dragTarget) {
      if (dragTarget.triggered) return;
      const totalDx = e.clientX - dragTarget.startX;
      const totalDy = e.clientY - dragTarget.startY;
      if (Math.hypot(totalDx, totalDy) >= 14) {
        dragTarget.triggered = true;
        pointerMoved = true;
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
        const move = resolveSliceDragMove(dragTarget.faceKey, dragTarget.entity, totalDx, totalDy);
        if (move) {
          if (cubeDimension === '3x3') spinSlice(move.axis, move.layer, move.dir);
          else spin2x2Slice(move.axis, move.layer, move.dir);
        }
      }
      return;
    }

    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 4) {
      pointerMoved = true;
      try { if (!stage.hasPointerCapture(e.pointerId)) stage.setPointerCapture(e.pointerId); } catch (_) {}
    }
    camRotY += dx * 0.55;
    camRotX = Math.max(-85, Math.min(85, camRotX - dy * 0.55));
    lastX = e.clientX; lastY = e.clientY;
    syncCameraTransform();
  });
  const rel = e => {
    if (!pointerDown) return;
    const tapped = (!pointerMoved && dragTarget && !dragTarget.triggered) ? dragTarget.onTap : null;
    pointerDown = false;
    dragTarget = null;
    try { if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId); } catch (_) {}
    if (typeof tapped === 'function') {
      tapped();
    }
  };
  stage.addEventListener('pointerup', rel);
  stage.addEventListener('pointercancel', rel);
}

const WIN_FOUR_SQUARES_HTML = `<div class="win-four-grid" title="归位"><span style="background:#38BDF8;"></span><span style="background:#22B8F6;"></span><span style="background:#38BDF8;"></span><span style="background:#0284C7;"></span></div>`;

function createCubieBox(size, label, subText, isWin, isOuterFn, onClickFn) {
  const half = size / 2;
  const unit = document.createElement('div');
  unit.className = 'cubie-unit';
  const isVowel = vowelSet.has(label);
  const sides = [
    { key: 'front',  tf: `rotateY(0deg) translateZ(${half}px)` },
    { key: 'back',   tf: `rotateY(180deg) translateZ(${half}px)` },
    { key: 'right',  tf: `rotateY(90deg) translateZ(${half}px)` },
    { key: 'left',   tf: `rotateY(-90deg) translateZ(${half}px)` },
    { key: 'top',    tf: `rotateX(90deg) translateZ(${half}px)` },
    { key: 'bottom', tf: `rotateX(-90deg) translateZ(${half}px)` }
  ];
  sides.forEach(s => {
    const st = document.createElement('div');
    st.style.width = `${size}px`; st.style.height = `${size}px`;
    st.style.marginLeft = `${-half}px`; st.style.marginTop = `${-half}px`;
    st.style.transform = s.tf;
    const outer = isOuterFn(s.key);
    if (!outer) {
      st.className = 'cubie-sticker cubie-core';
    } else if (isWin) {
      st.className = 'cubie-sticker sticker-win';
      st.innerHTML = WIN_FOUR_SQUARES_HTML;
    } else {
      st.className = `cubie-sticker ${isVowel ? 'sticker-vowel' : 'sticker-consonant'}`;
      st.innerHTML = `<span class="mono" style="font-size:7.5px;opacity:0.55;align-self:flex-end;padding-right:5px;line-height:1;">${subText || ''}</span><span style="font-weight:700;font-size:${size>56?14:16}px;line-height:1.15;">${label}</span>`;
    }
    if (outer && onClickFn) {
      st.addEventListener('click', e => { e.stopPropagation(); if (!pointerMoved) onClickFn(); });
    }
    unit.appendChild(st);
  });
  return unit;
}

function applyCubieMatrix(c) {
  c.el.style.transform = `translate3d(${c.x * c.step}px, ${c.y * c.step}px, ${c.z * c.step}px) ${c.mat.toString()}`;
}

// ============================================================================
// 54 面精准布局：26 个大写字母 (A-Z) + 26 个小写字母 (a-z) + 2 个 WIN = 54 格
// 正面 8 格 + 上面 9 格 + 右面 9 格 = 26 大写；背面 8 格 + 下面 9 格 + 左面 9 格 = 26 小写
// 正面中心 (0,0,1) 与背面中心 (0,0,-1) 各放置 1 个 WIN
// ============================================================================
const UPPER_26 = qwertyLetters;
const LOWER_26 = qwertyLetters.map(ch => ch.toLowerCase());

function makeStickerData(label, subText = null, isWin = false, cls = '') {
  const up = label ? label[0].toUpperCase() : '';
  return {
    label,
    subText: subText !== null ? subText : (isWin ? 'HOME' : (ipaSingle[up] || '')),
    isWin,
    cls
  };
}

// 90° 旋转时，精确置换方块 6 个面的贴纸归属，既保持真魔方空间物理流转，又保持文字永远正向
function permuteFaces90(f, axis, dir) {
  if (!f) return f;
  const n = { ...f };
  if (axis === 'x') {
    if (dir === 1) { n.top = f.front; n.back = f.top; n.bottom = f.back; n.front = f.bottom; }
    else           { n.bottom = f.front; n.back = f.bottom; n.top = f.back; n.front = f.top; }
  } else if (axis === 'y') {
    if (dir === 1) { n.right = f.front; n.back = f.right; n.left = f.back; n.front = f.left; }
    else           { n.left = f.front; n.back = f.left; n.right = f.back; n.front = f.right; }
  } else {
    if (dir === 1) { n.bottom = f.right; n.left = f.bottom; n.top = f.left; n.right = f.top; }
    else           { n.top = f.right; n.left = f.top; n.bottom = f.left; n.right = f.bottom; }
  }
  return n;
}

function renderCubieStickersFromFaces(entity) {
  const sideKeys = ['front', 'back', 'right', 'left', 'top', 'bottom'];
  const stickers = entity.el.querySelectorAll('.cubie-sticker');
  entity.label = (entity.faces && entity.faces.front) ? entity.faces.front.label : '';
  entity.isWin = !!(entity.faces && entity.faces.front && entity.faces.front.isWin);

  stickers.forEach((st, idx) => {
    const key = sideKeys[idx];
    const data = entity.faces ? entity.faces[key] : null;
    st.className = 'cubie-sticker';
    if (entity.isCore || !data) {
      st.classList.add('cubie-core');
      st.innerHTML = '';
      st.onpointerdown = null;
      st.onclick = null;
    } else if (data.isWin) {
      st.classList.add('sticker-win');
      st.innerHTML = WIN_FOUR_SQUARES_HTML;
      st.onpointerdown = e => startStickerDrag(e, entity, key, () => resetFullCube());
      st.onclick = null;
    } else {
      const isVowel = vowelSet.has(data.label[0].toUpperCase());
      st.classList.add(isVowel ? 'sticker-vowel' : 'sticker-consonant');
      if (data.cls) st.classList.add(data.cls);
      const fs = data.label.length >= 3 ? 11.5 : (data.label.length === 2 ? 13.5 : 16);
      st.innerHTML = `<span class="mono" style="font-size:7.5px;opacity:0.65;align-self:flex-end;padding-right:5px;line-height:1;">${data.subText || ''}</span><span style="font-weight:700;font-size:${fs}px;line-height:1.15;">${data.label}</span>`;
      st.onpointerdown = e => startStickerDrag(e, entity, key, () => {
        if (data.label) focusLetter(data.label.toUpperCase(), true);
      });
      st.onclick = null;
    }
  });
}

function render3x3Cube(searchWord = '') {
  cubeDimension = '3x3';
  activeCubeSearchWord = searchWord || '';
  const pill = document.getElementById('cube-state-pill');
  if (pill) {
    pill.textContent = activeCubeSearchWord
      ? `WIN 拼词: ${activeCubeSearchWord.toUpperCase()}`
      : '3×3×3 (54格)';
  }
  const b3 = document.getElementById('btn-back-3d');
  if (b3) {
    b3.style.opacity = '0.55';
    b3.title = '当前为三阶魔方；轻点任意字母可切入二阶音标魔方';
  }
  const scb = document.getElementById('slice-control-bar');
  if (scb) scb.classList.remove('hidden');
  const s2b = document.getElementById('slice-2x2-bar');
  if (s2b) s2b.classList.add('hidden');
  const mt = document.getElementById('btn-morph-toggle');
  if (mt) mt.textContent = '二阶音标';

  const world = document.getElementById('cube-world');
  world.innerHTML = ''; cubieEntities = [];
  const size = 46, step = size + 3;

  const shuffleCopy = arr => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const upperPool = shuffleCopy(UPPER_26);
  const lowerPool = shuffleCopy(LOWER_26);
  let upperIdx = 0;
  let lowerIdx = 0;

  for (let y = -1; y <= 1; y++) {
    for (let x = -1; x <= 1; x++) {
      for (let z = 1; z >= -1; z--) {
        const isCore = (x === 0 && y === 0 && z === 0);
        const isWin = (x === 0 && y === 0 && (z === 1 || z === -1));
        const faces = { front: null, back: null, right: null, left: null, top: null, bottom: null };

        if (!isCore) {
          // 26 大写字母 (Front 8 + Top 9 + Right 9 = 26) + 正面中心 WIN
          if (z === 1) {
            faces.front = (x === 0 && y === 0)
              ? makeStickerData('WIN', 'HOME', true, '')
              : makeStickerData(upperPool[upperIdx++]);
          }
          if (y === -1) faces.top   = makeStickerData(upperPool[upperIdx++]);
          if (x === 1)  faces.right = makeStickerData(upperPool[upperIdx++]);

          // 26 小写字母 (Back 8 + Bottom 9 + Left 9 = 26) + 背面中心 WIN
          if (z === -1) {
            faces.back = (x === 0 && y === 0)
              ? makeStickerData('WIN', 'HOME', true, '')
              : makeStickerData(lowerPool[lowerIdx++]);
          }
          if (y === 1)  faces.bottom = makeStickerData(lowerPool[lowerIdx++]);
          if (x === -1) faces.left   = makeStickerData(lowerPool[lowerIdx++]);
        }

        const el = createCubieBox(size, '', '', false, () => false, null);
        const entity = { x, y, z, mat: new DOMMatrix(), el, step, faces, label: '', isWin, isCore };
        renderCubieStickersFromFaces(entity);
        applyCubieMatrix(entity);
        world.appendChild(el);
        cubieEntities.push(entity);
      }
    }
  }
  syncCameraTransform(true);
}

function spinSliceAsync(axis, layer, dir, durationMs = 240) {
  return new Promise(resolve => {
    if (cubeDimension !== '3x3' || isSpinning) {
      resolve(false);
      return;
    }
    isSpinning = true;
    const world = document.getElementById('cube-world');
    const spinner = document.createElement('div');
    spinner.className = 'layer-spinner';
    spinner.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    world.appendChild(spinner);

    const group = cubieEntities.filter(c => Math.round(c[axis]) === layer);
    group.forEach(c => spinner.appendChild(c.el));
    const deg = dir * 90;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (axis === 'x') spinner.style.transform = `rotateX(${deg}deg)`;
        if (axis === 'y') spinner.style.transform = `rotateY(${deg}deg)`;
        if (axis === 'z') spinner.style.transform = `rotateZ(${deg}deg)`;
      });
    });

    setTimeout(() => {
      group.forEach(c => {
        const { x, y, z } = c;
        if (axis === 'x') { c.y = dir===1?-z:z; c.z = dir===1?y:-y; }
        else if (axis === 'y') { c.x = dir===1?z:-z; c.z = dir===1?-x:x; }
        else { c.x = dir===1?-y:y; c.y = dir===1?x:-x; }
        // 真实置换贴纸面归属，保证字母/音标在所有面上永远正立可读
        c.faces = permuteFaces90(c.faces, axis, dir);
        c.mat = new DOMMatrix();
        renderCubieStickersFromFaces(c);
        applyCubieMatrix(c);
        world.appendChild(c.el);
      });
      spinner.remove();
      isSpinning = false;
      resolve(true);
    }, durationMs + 25);
  });
}

function spinSlice(axis, layer, dir) {
  spinSliceAsync(axis, layer, dir, 300);
}

function scramble3x3() {
  if (cubeDimension !== '3x3') render3x3Cube('');
  const axes = ['x','y','z'], layers = [-1,0,1]; let n = 0;
  const iv = setInterval(() => {
    spinSlice(axes[Math.floor(Math.random()*3)], layers[Math.floor(Math.random()*3)], Math.random()>0.5?1:-1);
    if (++n >= 4) clearInterval(iv);
  }, 390);
}

// 单个方块从 (sx,sy,sz) 通过真实 6 个外层旋转走到目标位 (tx,ty,tz) 的最短拧动路径
function findShortestFaceMoves(sx, sy, sz, tx, ty, tz) {
  if (sx === tx && sy === ty && sz === tz) return [];
  const moves = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const layer of [-1, 1]) {
      for (const dir of [-1, 1]) {
        moves.push({ axis, layer, dir });
      }
    }
  }
  const key = (x, y, z) => `${x},${y},${z}`;
  const queue = [{ x: sx, y: sy, z: sz, path: [] }];
  const visited = new Set([key(sx, sy, sz)]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.path.length >= 4) continue;
    for (const m of moves) {
      if (cur[m.axis] !== m.layer) continue;
      let nx = cur.x, ny = cur.y, nz = cur.z;
      if (m.axis === 'x') { ny = m.dir===1?-cur.z:cur.z; nz = m.dir===1?cur.y:-cur.y; }
      else if (m.axis === 'y') { nx = m.dir===1?cur.z:-cur.z; nz = m.dir===1?-cur.x:cur.x; }
      else { nx = m.dir===1?-cur.y:cur.y; ny = m.dir===1?cur.x:-cur.x; }
      const k = key(nx, ny, nz);
      if (visited.has(k)) continue;
      visited.add(k);
      const nextPath = [...cur.path, m];
      if (nx === tx && ny === ty && nz === tz) return nextPath;
      queue.push({ x: nx, y: ny, z: nz, path: nextPath });
    }
  }
  return null;
}

// 等待当前层旋转结束
function waitIdleSpin() {
  return new Promise(resolve => {
    const check = () => {
      if (!isSpinning) resolve();
      else setTimeout(check, 40);
    };
    check();
  });
}

const ALL_RUBIK_MOVES = (() => {
  const arr = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const layer of [-1, 0, 1]) {
      for (const dir of [-1, 1]) arr.push({ axis, layer, dir });
    }
  }
  return arr;
})();

function rotateCoordByMove(p, m) {
  if (p[m.axis] !== m.layer) return p;
  let { x, y, z } = p;
  if (m.axis === 'x') { y = m.dir === 1 ? -p.z : p.z; z = m.dir === 1 ? p.y : -p.y; }
  else if (m.axis === 'y') { x = m.dir === 1 ? p.z : -p.z; z = m.dir === 1 ? -p.x : p.x; }
  else { x = m.dir === 1 ? -p.y : p.y; y = m.dir === 1 ? p.x : -p.x; }
  return { x, y, z };
}

function sameRubikOrbit(a, b) {
  return (Math.abs(a.x) + Math.abs(a.y) + Math.abs(a.z)) ===
         (Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.z));
}

// 严格遵守 3×3 魔方整层转动规则：在保持已就位槽位和 WIN 不变的前提下，求解最短 1~4 步层转序列
function findConstrainedRubikMoves(lockedPositions, sourcePos, targetPos, maxDepth = 4) {
  if (sourcePos.x === targetPos.x && sourcePos.y === targetPos.y && sourcePos.z === targetPos.z) return [];
  const targetLocked = [...lockedPositions, { x: 0, y: 0, z: 1 }];
  const tracked = [...targetLocked, sourcePos];
  const startKey = tracked.map(p => `${p.x},${p.y},${p.z}`).join('|');

  const queue = [{ state: tracked, path: [] }];
  const visited = new Set([startKey]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.path.length >= maxDepth) continue;
    for (const m of ALL_RUBIK_MOVES) {
      if (cur.path.length > 0) {
        const last = cur.path[cur.path.length - 1];
        if (last.axis === m.axis && last.layer === m.layer && last.dir === -m.dir) continue;
      }
      const nextState = cur.state.map(p => rotateCoordByMove(p, m));
      const srcMoved = nextState[nextState.length - 1];

      let lockedOk = true;
      for (let i = 0; i < targetLocked.length; i++) {
        if (nextState[i].x !== targetLocked[i].x ||
            nextState[i].y !== targetLocked[i].y ||
            nextState[i].z !== targetLocked[i].z) {
          lockedOk = false;
          break;
        }
      }
      const nextPath = [...cur.path, m];
      if (lockedOk && srcMoved.x === targetPos.x && srcMoved.y === targetPos.y && srcMoved.z === targetPos.z) {
        return nextPath;
      }
      const k = nextState.map(p => `${p.x},${p.y},${p.z}`).join('|');
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ state: nextState, path: nextPath });
      }
    }
  }
  return null;
}

function cubieHasLetterOnAnyFace(c, ch) {
  if (!c.faces || !ch) return false;
  const target = ch[0].toUpperCase();
  return Object.values(c.faces).some(f => f && !f.isWin && f.label && f.label[0].toUpperCase() === target);
}

function setFrontSlotFace(c, slotObj) {
  if (!c || c.isCore || c.isWin || !c.faces) return;
  const cls = slotObj.silent ? 'sticker-dim-slot' : (slotObj.merged ? 'sticker-merged-slot' : 'sticker-active-slot');
  c.faces.front = makeStickerData(slotObj.label, slotObj.ipa || (ipaSingle[slotObj.label[0].toUpperCase()] || ''), false, cls);
  renderCubieStickersFromFaces(c);
}

function clearFrontHighlight(c) {
  if (!c || c.isCore || c.isWin || !c.faces || !c.faces.front) return;
  const base = c.faces.front.label[0] || 'E';
  c.faces.front = makeStickerData(base, ipaSingle[base.toUpperCase()] || '', false, '');
  renderCubieStickersFromFaces(c);
}

// 求解把任意非当前轨道的字母方块先按魔方规则拧到背面 (z = -1)，同时不打乱正面已锁定的槽位
function findConstrainedMovesToBack(lockedPositions, sourcePos, maxDepth = 4) {
  if (sourcePos.z === -1) return [];
  const targetLocked = [...lockedPositions, { x: 0, y: 0, z: 1 }];
  const tracked = [...targetLocked, sourcePos];
  const startKey = tracked.map(p => `${p.x},${p.y},${p.z}`).join('|');

  const queue = [{ state: tracked, path: [] }];
  const visited = new Set([startKey]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.path.length >= maxDepth) continue;
    for (const m of ALL_RUBIK_MOVES) {
      if (cur.path.length > 0) {
        const last = cur.path[cur.path.length - 1];
        if (last.axis === m.axis && last.layer === m.layer && last.dir === -m.dir) continue;
      }
      const nextState = cur.state.map(p => rotateCoordByMove(p, m));
      const srcMoved = nextState[nextState.length - 1];
      let lockedOk = true;
      for (let i = 0; i < targetLocked.length; i++) {
        if (nextState[i].x !== targetLocked[i].x ||
            nextState[i].y !== targetLocked[i].y ||
            nextState[i].z !== targetLocked[i].z) {
          lockedOk = false;
          break;
        }
      }
      const nextPath = [...cur.path, m];
      if (lockedOk && srcMoved.z === -1) {
        return nextPath;
      }
      const k = nextState.map(p => `${p.x},${p.y},${p.z}`).join('|');
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ state: nextState, path: nextPath });
      }
    }
  }
  return null;
}

// 严格按魔方规则：同轨直接拧到目标位；跨轨道(如3面角块↔2面棱块↔1面中心)则
// 先按规则转到后面(z=-1) -> 最后一面旋转一下变换到同轨方块 -> 再按魔方规则转回正面对应位置
async function moveCubieToSlotByRules(slotIndex, slotObj, seq) {
  if (slotIndex < 0 || slotIndex >= WIN_FACE_SLOTS.length) return;
  const targetPos = WIN_FACE_SLOTS[slotIndex];
  const locked = WIN_FACE_SLOTS.slice(0, slotIndex);

  const isLockedCoord = (c) =>
    c.isCore || c.isWin || (c.x === 0 && c.y === 0 && c.z === -1) ||
    locked.some(lp => lp.x === c.x && lp.y === c.y && lp.z === c.z);

  const atTarget = cubieEntities.find(c => c.x === targetPos.x && c.y === targetPos.y && c.z === targetPos.z);
  if (atTarget && atTarget.faces && atTarget.faces.front && atTarget.faces.front.label === slotObj.label) {
    setFrontSlotFace(atTarget, slotObj);
    return;
  }

  // 1. 优先尝试“同轨道直接拧到正面对应位”
  let sameOrbitSrc = cubieEntities.find(c =>
    !isLockedCoord(c) && sameRubikOrbit(c, targetPos) && cubieHasLetterOnAnyFace(c, slotObj.label)
  );

  if (sameOrbitSrc) {
    const path = findConstrainedRubikMoves(locked, { x: sameOrbitSrc.x, y: sameOrbitSrc.y, z: sameOrbitSrc.z }, targetPos, 4);
    if (path && path.length > 0) {
      for (const m of path) {
        if (seq !== autoTwistSeq) return;
        await spinSliceAsync(m.axis, m.layer, m.dir, 185);
      }
    }
    if (seq !== autoTwistSeq) return;
    const landed = cubieEntities.find(c => c.x === targetPos.x && c.y === targetPos.y && c.z === targetPos.z);
    setFrontSlotFace(landed, slotObj);
    return;
  }

  // 2. 跨轨道情况（如 3 面角块与 2 面棱块互转，或 1 面中心/音标合体块）：
  //    第一步：找到携带目标字母的方块，按魔方规则转到背面 (z = -1)
  let anySrc = cubieEntities.find(c => !isLockedCoord(c) && cubieHasLetterOnAnyFace(c, slotObj.label));
  let setupMove = null;

  if (anySrc && anySrc.z !== -1) {
    const toBackPath = findConstrainedMovesToBack(locked, { x: anySrc.x, y: anySrc.y, z: anySrc.z }, 4);
    if (toBackPath && toBackPath.length > 0) {
      for (const m of toBackPath) {
        if (seq !== autoTwistSeq) return;
        await spinSliceAsync(m.axis, m.layer, m.dir, 175);
      }
    } else {
      // 1 面中心块或后期被正面锁住的中层棱块：做 1 步临时借道步转到背面，后面会原路还原
      if (anySrc.x !== 0) setupMove = { axis: 'x', layer: anySrc.x, dir: 1 };
      else if (anySrc.y !== 0) setupMove = { axis: 'y', layer: anySrc.y, dir: 1 };
      if (setupMove) {
        if (seq !== autoTwistSeq) return;
        await spinSliceAsync(setupMove.axis, setupMove.layer, setupMove.dir, 175);
      }
    }
  }
  if (seq !== autoTwistSeq) return;

  // 第二步：最后一面 (z = -1) 旋转一下，再选取背面同轨方块承接该字母（确保不被后续借道还原移走）
  await spinSliceAsync('z', -1, 1, 185);
  if (seq !== autoTwistSeq) return;

  const backOrbitCands = cubieEntities.filter(c =>
    c.z === -1 && !isLockedCoord(c) && sameRubikOrbit(c, targetPos) &&
    (!setupMove || c[setupMove.axis] !== setupMove.layer)
  );
  const partner = backOrbitCands[0] || cubieEntities.find(c => c.z === -1 && !isLockedCoord(c) && sameRubikOrbit(c, targetPos));

  if (partner && partner.faces) {
    partner.faces.back = makeStickerData(
      slotObj.label,
      slotObj.ipa || (ipaSingle[slotObj.label[0].toUpperCase()] || ''),
      false,
      slotObj.silent ? 'sticker-dim-slot' : (slotObj.merged ? 'sticker-merged-slot' : 'sticker-active-slot')
    );
    renderCubieStickersFromFaces(partner);
  }

  // 若第一步使用了临时借道步，立即逆向还原借道步，确保正面与 WIN 中心丝毫不差
  if (setupMove) {
    await spinSliceAsync(setupMove.axis, setupMove.layer, -setupMove.dir, 175);
    if (seq !== autoTwistSeq) return;
  }

  // 第三步：现在 partner 已在背面 (z = -1) 且与 targetPos 同轨道，按魔方规则拧回正面对应位置！
  if (partner) {
    const toFrontPath = findConstrainedRubikMoves(locked, { x: partner.x, y: partner.y, z: partner.z }, targetPos, 4);
    if (toFrontPath && toFrontPath.length > 0) {
      for (const m of toFrontPath) {
        if (seq !== autoTwistSeq) return;
        await spinSliceAsync(m.axis, m.layer, m.dir, 185);
      }
    }
  }

  if (seq !== autoTwistSeq) return;
  const landed = cubieEntities.find(c => c.x === targetPos.x && c.y === targetPos.y && c.z === targetPos.z);
  setFrontSlotFace(landed, slotObj);
}

// 搜索单词时：严格遵循魔方整层拧动规则，按音标组合合并 + 静音单格 + 只拧当前已输入字母（不超前）
let autoTwistSeq = 0;
async function focusWordOnCube(word, wordIpa = '') {
  const clean = String(word || '').replace(/[^a-zA-Z]/g, '').toUpperCase();
  const seq = ++autoTwistSeq;
  const prevClean = activeCubeSearchWord.toUpperCase();

  if (!clean) {
    activeCubeSearchWord = '';
    if (cubeDimension !== '3x3') render3x3Cube('');
    else {
      document.getElementById('cube-state-pill').textContent = '3×3×3 (26大写+26小写+2WIN=54)';
      cubieEntities.forEach(clearFrontHighlight);
    }
    return;
  }

  if (cubeDimension !== '3x3') {
    render3x3Cube('');
  }
  await waitIdleSpin();
  if (seq !== autoTwistSeq) return;

  camRotX = -12;
  camRotY = -14;
  syncCameraTransform(true);

  const prevSlots = prevClean ? splitWordTo8CubeSlots(prevClean, wordIpa) : [];
  const slots = splitWordTo8CubeSlots(clean, wordIpa);
  const hasMerged = slots.some(s => s.merged);
  const hasSilent = slots.some(s => s.silent);
  document.getElementById('cube-state-pill').textContent =
    `WIN 拼词: ${clean}${hasMerged ? ' · 音标合体' : ''}${hasSilent ? ' · 含静音' : ''}`;

  activeCubeSearchWord = clean;

  WIN_FACE_SLOTS.forEach((pos, idx) => {
    if (idx >= slots.length) {
      const c = cubieEntities.find(item => item.x === pos.x && item.y === pos.y && item.z === pos.z);
      clearFrontHighlight(c);
    }
  });

  for (let i = 0; i < slots.length; i++) {
    if (seq !== autoTwistSeq) return;
    const prevLbl = (i < prevSlots.length) ? prevSlots[i].label : null;
    const pos = WIN_FACE_SLOTS[i];
    const curAtPos = cubieEntities.find(c => c.x === pos.x && c.y === pos.y && c.z === pos.z);
    if (prevLbl === slots[i].label && curAtPos && curAtPos.faces && curAtPos.faces.front && curAtPos.faces.front.label === slots[i].label) {
      setFrontSlotFace(curAtPos, slots[i]);
      continue;
    }
    await moveCubieToSlotByRules(i, slots[i], seq);
  }

  if (seq !== autoTwistSeq) return;
  WIN_FACE_SLOTS.forEach((pos, idx) => {
    const c = cubieEntities.find(item => item.x === pos.x && item.y === pos.y && item.z === pos.z);
    if (idx < slots.length) setFrontSlotFace(c, slots[idx]);
    else clearFrontHighlight(c);
  });
}

let cubie2x2Entities = [];

function scrambleActiveCube() {
  if (cubeDimension === '2x2') scramble2x2();
  else scramble3x3();
}

function resetActiveCube() {
  if (cubeDimension === '2x2') reset2x2Cube();
  else resetFullCube();
}

function render2x2Cube(letter) {
  cubeDimension = '2x2';
  selectedLetter = letter || selectedLetter || 'I';
  const pill = document.getElementById('cube-state-pill');
  if (pill) pill.textContent = `2×2×2 音标 (${selectedLetter})`;
  const b3 = document.getElementById('btn-back-3d');
  if (b3) {
    b3.style.opacity = '1';
    b3.title = '返回三阶字母魔方';
  }
  const scb = document.getElementById('slice-control-bar');
  if (scb) scb.classList.add('hidden');
  const s2b = document.getElementById('slice-2x2-bar');
  if (s2b) s2b.classList.remove('hidden');
  const mt2 = document.getElementById('btn-morph-toggle');
  if (mt2) mt2.textContent = '返回三阶';
  const world = document.getElementById('cube-world');
  world.innerHTML = '';
  cubie2x2Entities = [];
  const list = getPhoneticClusterList(selectedLetter);
  const size = 58, offset = (size + 4) / 2;
  const coords = [
    {x:-1,y:-1,z:1},{x:1,y:-1,z:1},{x:-1,y:1,z:1},{x:1,y:1,z:1},
    {x:-1,y:-1,z:-1},{x:1,y:-1,z:-1},{x:-1,y:1,z:-1},{x:1,y:1,z:-1}
  ];
  coords.forEach((p, i) => {
    const isBack = (i === 7);
    const item = list[i % list.length];
    // 6 面均有贴片，确保 2×2 任意层转动后均清晰可读
    const box = createCubieBox(size, isBack ? 'WIN' : item.combo, isBack ? '3×3' : item.ipa, isBack,
      () => true,
      null);
    const entity = { x: p.x, y: p.y, z: p.z, mat: new DOMMatrix(), el: box, step: offset };
    const sideKeys = ['front', 'back', 'right', 'left', 'top', 'bottom'];
    const onStickerTap = () => {
      if (isBack) {
        restore3x3Cube();
      } else {
        speakWord(item.word || item.combo);
        filterWordsByPhonetic(item.combo, item.ipa);
      }
    };
    box.querySelectorAll('.cubie-sticker').forEach((st, sIdx) => {
      st.onpointerdown = e => startStickerDrag(e, entity, sideKeys[sIdx], onStickerTap);
    });
    applyCubieMatrix(entity);
    world.appendChild(box);
    cubie2x2Entities.push(entity);
  });
  camRotX = -16; camRotY = -22;
  syncCameraTransform(true);
}

function spin2x2SliceAsync(axis, layer, dir, durationMs = 280) {
  return new Promise(resolve => {
    if (cubeDimension !== '2x2' || isSpinning) { resolve(false); return; }
    isSpinning = true;
    const world = document.getElementById('cube-world');
    const spinner = document.createElement('div');
    spinner.className = 'layer-spinner';
    spinner.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    world.appendChild(spinner);

    const group = cubie2x2Entities.filter(c => Math.round(c[axis]) === layer);
    group.forEach(c => spinner.appendChild(c.el));
    const deg = dir * 90;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (axis === 'x') spinner.style.transform = `rotateX(${deg}deg)`;
        if (axis === 'y') spinner.style.transform = `rotateY(${deg}deg)`;
        if (axis === 'z') spinner.style.transform = `rotateZ(${deg}deg)`;
      });
    });

    setTimeout(() => {
      const rot = new DOMMatrix();
      if (axis === 'x') rot.rotateSelf(deg, 0, 0);
      if (axis === 'y') rot.rotateSelf(0, deg, 0);
      if (axis === 'z') rot.rotateSelf(0, 0, deg);
      group.forEach(c => {
        const { x, y, z } = c;
        if (axis === 'x') { c.y = dir===1?-z:z; c.z = dir===1?y:-y; }
        else if (axis === 'y') { c.x = dir===1?z:-z; c.z = dir===1?-x:x; }
        else { c.x = dir===1?-y:y; c.y = dir===1?x:-x; }
        c.mat = new DOMMatrix();
        applyCubieMatrix(c);
        world.appendChild(c.el);
      });
      spinner.remove();
      isSpinning = false;
      resolve(true);
    }, durationMs + 25);
  });
}

function spin2x2Slice(axis, layer, dir) {
  spin2x2SliceAsync(axis, layer, dir, 280);
}

function scramble2x2() {
  if (cubeDimension !== '2x2') render2x2Cube(selectedLetter);
  const axes = ['x','y','z'], layers = [-1,1]; let n = 0;
  const iv = setInterval(() => {
    spin2x2Slice(axes[Math.floor(Math.random()*3)], layers[Math.floor(Math.random()*2)], Math.random()>0.5?1:-1);
    if (++n >= 4) clearInterval(iv);
  }, 340);
}

function reset2x2Cube() {
  render2x2Cube(selectedLetter);
  showToast(`二阶音标魔方 (${selectedLetter}) 已归位`);
}

function restore3x3Cube() {
  const prevWord = activeCubeSearchWord;
  render3x3Cube('');
  if (prevWord) {
    focusWordOnCube(prevWord, currentWordData ? (currentWordData.ipa || '') : '');
  }
}
function toggleSecondaryCube() { if (cubeDimension === '3x3') render2x2Cube(selectedLetter); else restore3x3Cube(); }
function resetFullCube() {
  camRotX = -24; camRotY = -36;
  render3x3Cube('');
  showToast('三阶魔方已归位');
}

function focusLetter(letter, morph = false) {
  selectedLetter = letter;
  if (morph) { render2x2Cube(letter); speakWord(letter); }
}

