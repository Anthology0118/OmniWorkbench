// ============================================================================
// 考研刷题与每日备考闭环 (Study Workbench)
// ============================================================================
const STUDY_MISTAKE_TAGS = ['边界特判', '指针断链', '复杂度超限', '审题遗漏', '语法细节', '概念混淆', '数组越界', '递归终止'];
const STUDY_PRESET_MAP = {
  foundation: { n: 3, r: 2, c: 5 },
  intensive: { n: 6, r: 4, c: 8 },
  sprint: { n: 4, r: 6, c: 12 }
};

let studyLoaded = false;
let studyDash = null;
let studyBooks = [];
let studyBankBookId = '';
let studyBankChapId = '';
let studyBankProblems = [];
let studyActiveProblem = null;
let studyLeftTab = 'desc';
let studyNoteTags = [];
let studySelectedChoice = '';
let studyHintsUnlocked = 0;
let studySolutionUnlocked = false;
let studyBlindMode = false;
let studyWrapped = true;
let studyEditMode = false;
let studyTimerSec = 0;
let studyTimerPaused = false;
let studyTimerHandle = null;
let studyLastCases = [];
let studySelectedCaseIdx = 0;
let studyImportDraft = null;
let studyMockExam = null;
let studyMockRemainSec = 0;
let studyMockTimer = null;
let studyMockResults = {};
let studyPresetCurrent = 'intensive';

function studyEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function studyOriginBadgesHtml(tags) {
  if (!Array.isArray(tags) || !tags.length) return '';
  let html = '';
  if (tags.includes('课程库同步')) {
    html += `<span class="study-pill blue" style="font-size:9.5px;padding:1px 5px;">课程库</span>`;
  }
  tags.forEach(t => {
    if (typeof t === 'string' && (t.startsWith('同考点:') || t.startsWith('配套:'))) {
      html += ` <span class="study-pill warn" style="font-size:9.5px;padding:1px 5px;">${studyEsc(t)}</span>`;
    }
  });
  return html;
}

function studyRenderMath(expr) {
  let s = String(expr || '').trim();
  s = s.replace(/\\text\{([^{}]*)\}/g, '$1')
       .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
       .replace(/\\binom\{([^{}]+)\}\{([^{}]+)\}/g, 'C($1,$2)')
       .replace(/\\times/g, '×').replace(/\\cdot/g, '·')
       .replace(/\\oplus/g, '⊕').replace(/\\le/g, '≤').replace(/\\ge/g, '≥')
       .replace(/\\neq/g, '≠').replace(/\\pm/g, '±').replace(/\\infty/g, '∞')
       .replace(/\\sim/g, '~').replace(/\\approx/g, '≈').replace(/\\tau/g, 'τ')
       .replace(/\\alpha/g, 'α').replace(/\\lfloor/g, '⌊').replace(/\\rfloor/g, '⌋')
       .replace(/\\log_2/g, 'log₂').replace(/\\log/g, 'log').replace(/\\lg/g, 'lg')
       .replace(/\\min/g, 'min').replace(/\\max/g, 'max')
       .replace(/\\;/g, ' ').replace(/\\,/g, ' ');
  s = s.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>')
       .replace(/\^([0-9a-zA-Z+\-])/g, '<sup>$1</sup>')
       .replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>')
       .replace(/_([0-9a-zA-Z])/g, '<sub>$1</sub>');
  return `<span style="font-family:'Cambria Math','Times New Roman',serif;font-style:italic;padding:0 1px;">${s}</span>`;
}

function isSafeStudyImgUrl(url) {
  if (!url) return false;
  const u = String(url).trim().replace(/&amp;/g, '&');
  return u.startsWith('/api/study/asset?') || u.startsWith('/api/vault/asset?') || u.startsWith('data:image/');
}

let studyImgZoomLightDismissBound = false;
function openStudyImgZoom(src, title) {
  const dlg = document.getElementById('study-img-zoom-dialog');
  const img = document.getElementById('study-img-zoom-el');
  const tit = document.getElementById('study-img-zoom-title');
  if (!dlg || !img) return;
  if (!studyImgZoomLightDismissBound) {
    studyImgZoomLightDismissBound = true;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close(); });
    }
  }
  img.src = src || '';
  img.alt = title || '原图预览';
  if (tit) tit.textContent = title || '原图预览';
  if (!dlg.open) dlg.showModal();
}

function closeStudyImgZoom() {
  const dlg = document.getElementById('study-img-zoom-dialog');
  if (dlg && dlg.open) dlg.close();
}

function studyInlineMd(escapedLine) {
  return escapedLine
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (full, alt, url) => {
      if (!isSafeStudyImgUrl(url)) return full;
      const safeUrl = url.replace(/&amp;/g, '&');
      return `<img src="${safeUrl}" alt="${alt}" loading="lazy" onclick="openStudyImgZoom(this.src, this.alt)" style="max-width:100%;max-height:360px;background:#fff;border:1px solid var(--border-line);border-radius:6px;padding:4px;cursor:zoom-in;vertical-align:middle;margin:4px 0;" />`;
    })
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\$\$([^$]+)\$\$/g, (_, m) => `<div style="margin:4px 0;text-align:center;">${studyRenderMath(m)}</div>`)
    .replace(/\$([^$\n]+)\$/g, (_, m) => studyRenderMath(m));
}

function studyFormatMd(md) {
  if (!md) return '';
  const codeBlocks = [];
  const raw = String(md).replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${studyEsc(code)}</code></pre>`);
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });
  const lines = raw.split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const cbMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cbMatch) {
      out.push(codeBlocks[Number(cbMatch[1])]);
      ++i;
      continue;
    }
    if (!trimmed) {
      ++i;
      continue;
    }
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && isSafeStudyImgUrl(imgMatch[2])) {
      const alt = studyEsc(imgMatch[1]);
      const src = studyEsc(imgMatch[2]);
      out.push(`<figure class="study-md-fig"><img src="${src}" alt="${alt}" loading="lazy" onclick="openStudyImgZoom(this.src, this.alt)" />${alt ? `<figcaption>${alt}（点击放大）</figcaption>` : ''}</figure>`);
      ++i;
      continue;
    }
    // Markdown table block
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().match(/^\|[\s\-:|]+\|$/)) {
      const parseCells = row => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => studyInlineMd(studyEsc(c.trim())));
      const headers = parseCells(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        ++i;
      }
      out.push(`<table class="study-md-table"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (trimmed.startsWith('### ')) {
      out.push(`<h4>${studyInlineMd(studyEsc(trimmed.slice(4)))}</h4>`);
      ++i;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      out.push(`<h4>${studyInlineMd(studyEsc(trimmed.slice(3)))}</h4>`);
      ++i;
      continue;
    }
    if (trimmed.startsWith('> ')) {
      out.push(`<div class="study-callout">${studyInlineMd(studyEsc(trimmed.slice(2)))}</div>`);
      ++i;
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const items = [];
      while (i < lines.length && (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))) {
        items.push(`<li>${studyInlineMd(studyEsc(lines[i].trim().slice(2)))}</li>`);
        ++i;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    out.push(`<div style="margin:2px 0;">${studyInlineMd(studyEsc(line))}</div>`);
    ++i;
  }
  return out.join('');
}

async function ensureStudyLoaded() {
  if (!studyLoaded) {
    initStudySplitter();
    renderStudyMistakeTagChips();
    studyLoaded = true;
  }
  await loadStudyDashboard();
}

function switchStudySub(sub) {
  ['dashboard', 'bank', 'solver', 'templates', 'mock'].forEach(k => {
    const p = document.getElementById('study-pane-' + k);
    const b = document.getElementById('study-subbtn-' + k);
    if (p) p.classList.toggle('hidden', k !== sub);
    if (b) b.classList.toggle('active', k === sub);
  });
  if (sub === 'dashboard') loadStudyDashboard();
  if (sub === 'bank') loadStudyBank();
  if (sub === 'templates') loadStudyTemplates();
  if (sub === 'mock') populateStudyMockBooks();
  if (sub === 'solver' && !studyActiveProblem) {
    if (studyBankProblems.length > 0) openStudyProblem(studyBankProblems[0].id);
    else if (studyDash && studyDash.new_queue && studyDash.new_queue.length > 0) openStudyProblem(studyDash.new_queue[0].id);
  }
}

async function loadStudyDashboard() {
  try {
    const d = await api('/api/study/dashboard');
    if (!d.ok) return;
    studyDash = d;
    studyBooks = d.books || [];
    if (!studyBankBookId && studyBooks.length > 0) studyBankBookId = (d.plan && d.plan.active_book_id) || studyBooks[0].id;

    const cp = document.getElementById('study-compiler-pill');
    if (cp) {
      cp.className = 'study-pill ' + (d.compiler_ready ? 'ok' : 'err');
      cp.textContent = d.compiler_ready ? 'g++ 本地评测就绪' : '未检测到 g++';
      cp.title = d.compiler_path || '';
    }
    const pp = document.getElementById('study-pymupdf-pill');
    if (pp) {
      pp.className = 'study-pill ' + (d.pymupdf_ready ? 'ok' : 'warn');
      pp.textContent = d.pymupdf_ready ? 'PyMuPDF 高精度' : 'C++ 回退解析';
    }

    const tp = d.today_progress || {};
    const pct = tp.percent || 0;
    const circ = 238.76;
    const fg = document.getElementById('study-ring-fg');
    if (fg) fg.setAttribute('stroke-dashoffset', String(circ * (1 - pct / 100)));
    document.getElementById('study-ring-pct').textContent = pct + '%';
    document.getElementById('study-ring-frac').textContent = `${tp.total_done || 0}/${tp.total_target || 0}`;
    document.getElementById('study-target-school').textContent = (d.plan && d.plan.target_school) || '目标院校 · 计算机考研';
    document.getElementById('study-countdown-pill').textContent = `倒计时 ${d.countdown_days || 0} 天`;
    document.getElementById('study-streak-days').textContent = String(d.streak_days || 0);
    document.getElementById('study-focus-min').textContent = String(tp.focus_minutes || 0);

    const st = d.stats || {};
    document.getElementById('study-overall-done').textContent = `${st.done_problems || 0}/${st.total_problems || 0}`;
    document.getElementById('study-stat-review').textContent = `待回炉 ${st.overdue_total || 0}`;
    document.getElementById('study-stat-fav').textContent = `收藏 ${st.favorite_problems || 0}`;
    document.getElementById('study-stat-notes').textContent = `复盘笔记 ${st.note_count || 0}`;
    document.getElementById('study-stat-tpl').textContent = `模板 ${st.template_count || 0}`;

    if (d.plan) {
      studyPresetCurrent = d.plan.preset_mode || 'intensive';
      ['foundation', 'intensive', 'sprint', 'custom'].forEach(m => {
        const el = document.getElementById('study-preset-' + m);
        if (el) el.classList.toggle('primary', m === studyPresetCurrent);
      });
      document.getElementById('study-plan-new').value = d.plan.daily_new_target;
      document.getElementById('study-plan-rev').value = d.plan.daily_review_target;
      document.getElementById('study-plan-cho').value = d.plan.daily_choice_target;
      document.getElementById('study-plan-date').value = d.plan.exam_date || '';
      document.getElementById('study-plan-school').value = d.plan.target_school || '';
      const bsel = document.getElementById('study-plan-book');
      if (bsel) {
        bsel.innerHTML = studyBooks.map(b => `<option value="${studyEsc(b.id)}" ${b.id === d.plan.active_book_id ? 'selected' : ''}>${studyEsc(b.title)}</option>`).join('');
      }
    }

    renderStudyQueue('study-q-review', d.review_queue || [], '今日暂无到期回炉错题，保持节奏！');
    renderStudyQueue('study-q-new', d.new_queue || [], '当前书籍新题已全部推进完成。');
    renderStudyQueue('study-q-choice', d.choice_queue || [], '选择题快刷已全部完成。');

    const hm = document.getElementById('study-heatmap');
    if (hm) {
      hm.innerHTML = (d.heatmap || []).map(c =>
        `<div class="study-hm-cell l${c.level || 0}" title="${studyEsc(c.date)} · 完成 ${c.count} 题 · 提交 ${c.submissions} 次 · ${c.minutes} 分钟"></div>`
      ).join('');
    }

    const wc = document.getElementById('study-weak-chapters');
    if (wc) {
      wc.innerHTML = (d.weak_chapters || []).map(ch => `
        <div style="cursor:pointer;" onclick="jumpStudyChapter('${studyEsc(ch.book_id)}','${studyEsc(ch.chapter_id)}')">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px;">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studyEsc(ch.title)}</span>
            <span class="study-muted">${ch.done}/${ch.total}${ch.wrong > 0 ? ` · <span style="color:#DC2626;">错${ch.wrong}</span>` : ''}</span>
          </div>
          <div class="study-pbar"><div style="width:${ch.accuracy_pct}%;background:${ch.wrong > 0 ? '#D97706' : 'var(--emerald)'};"></div></div>
        </div>
      `).join('') || '<span class="study-muted">暂无统计数据</span>';
    }
  } catch (e) {}
}

function renderStudyQueue(elId, items, emptyText) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!items.length) {
    el.innerHTML = `<div class="study-muted" style="padding:6px 2px;">${studyEsc(emptyText)}</div>`;
    return;
  }
  el.innerHTML = items.map(p => `
    <div class="study-queue-row" onclick="openStudyProblem('${studyEsc(p.id)}')">
      <div style="min-width:0;display:flex;align-items:center;gap:7px;">
        <span class="study-pill mono" style="font-size:10px;">${studyEsc(p.display_code)}</span>
        <span style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studyEsc(p.title)}</span>
        ${studyOriginBadgesHtml(p.tags)}
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
        <span class="study-pill" style="font-size:10px;">${studyEsc(p.kind_label)}</span>
        <span class="study-pill ${p.status === 2 ? 'ok' : (p.status === 1 ? 'err' : '')}" style="font-size:10px;">${p.status === 2 ? '已过' : (p.status === 1 ? '待巩固' : '未做')}</span>
      </div>
    </div>
  `).join('');
}

function applyStudyPreset(mode) {
  studyPresetCurrent = mode;
  ['foundation', 'intensive', 'sprint', 'custom'].forEach(m => {
    const el = document.getElementById('study-preset-' + m);
    if (el) el.classList.toggle('primary', m === mode);
  });
  if (STUDY_PRESET_MAP[mode]) {
    document.getElementById('study-plan-new').value = STUDY_PRESET_MAP[mode].n;
    document.getElementById('study-plan-rev').value = STUDY_PRESET_MAP[mode].r;
    document.getElementById('study-plan-cho').value = STUDY_PRESET_MAP[mode].c;
  }
}

async function saveStudyPlan() {
  const payload = {
    preset_mode: studyPresetCurrent,
    daily_new_target: parseInt(document.getElementById('study-plan-new').value || '6', 10),
    daily_review_target: parseInt(document.getElementById('study-plan-rev').value || '4', 10),
    daily_choice_target: parseInt(document.getElementById('study-plan-cho').value || '8', 10),
    exam_date: document.getElementById('study-plan-date').value,
    target_school: document.getElementById('study-plan-school').value,
    active_book_id: document.getElementById('study-plan-book').value || studyBankBookId
  };
  await api('/api/study/plan', { method: 'POST', body: JSON.stringify(payload) });
  showToast('已更新每日备考计划');
  loadStudyDashboard();
}

function jumpToNextStudyTask() {
  if (!studyDash) { switchStudySub('bank'); return; }
  const first = (studyDash.review_queue || [])[0] || (studyDash.new_queue || [])[0] || (studyDash.choice_queue || [])[0];
  if (first) openStudyProblem(first.id);
  else switchStudySub('bank');
}

function jumpStudyChapter(bookId, chapId) {
  studyBankBookId = bookId;
  studyBankChapId = chapId;
  switchStudySub('bank');
}

async function loadStudyBank() {
  const d = await api('/api/study/books');
  if (d.ok) {
    studyBooks = d.books || [];
    updateStudyTrashBadge(d.deleted_count || 0);
  }
  if (!studyBankBookId && studyBooks.length > 0) studyBankBookId = studyBooks[0].id;
  renderStudyBooksSidebar();
  renderStudyChapterNotesCard();
  await renderStudyBankProblems();
}

function renderStudyBooksSidebar() {
  const bl = document.getElementById('study-books-list');
  const cl = document.getElementById('study-chapters-list');
  if (!bl || !cl) return;
  bl.innerHTML = studyBooks.map(b => {
    const pct = b.total_count > 0 ? Math.round(100 * b.done_count / b.total_count) : 0;
    return `
      <div class="study-book-item ${b.id === studyBankBookId ? 'active' : ''}" onclick="selectStudyBook('${studyEsc(b.id)}')">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <strong style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studyEsc(b.title)}</strong>
          ${!b.is_builtin ? `<button type="button" class="study-book-del-btn" title="移入回收站" onclick="event.stopPropagation();deleteStudyBook('${studyEsc(b.id)}')">删</button>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10.5px;" class="study-muted">
          <span>${studyEsc(b.subject || '综合')}</span>
          <span>${b.done_count}/${b.total_count} (${pct}%)</span>
        </div>
        <div class="study-pbar"><div style="width:${pct}%;"></div></div>
      </div>
    `;
  }).join('');

  const cur = studyBooks.find(b => b.id === studyBankBookId);
  const chaps = cur ? (cur.chapters || []) : [];
  cl.innerHTML = `
    <div class="study-chap-item ${studyBankChapId === '' ? 'active' : ''}" onclick="selectStudyChapter('')">
      <div style="font-size:12px;font-weight:600;">全部章节</div>
      <div class="study-muted">${cur ? `${cur.done_count}/${cur.total_count} 题已完成` : ''}</div>
    </div>
  ` + chaps.map(c => {
    const pct = c.total_count > 0 ? Math.round(100 * c.done_count / c.total_count) : 0;
    return `
      <div class="study-chap-item ${studyBankChapId === c.id ? 'active' : ''}" onclick="selectStudyChapter('${studyEsc(c.id)}')">
        <div style="display:flex;justify-content:space-between;gap:6px;font-size:11.5px;font-weight:600;">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studyEsc(c.title)}</span>
          <span class="study-muted">${c.done_count}/${c.total_count}</span>
        </div>
        <div class="study-pbar"><div style="width:${pct}%;"></div></div>
      </div>
    `;
  }).join('');
}

let studyNotesCollapsed = false;

function renderStudyChapterNotesCard() {
  const card = document.getElementById('study-chapter-notes-card');
  const titleEl = document.getElementById('study-notes-title');
  const bodyEl = document.getElementById('study-notes-body');
  const btnEl = document.getElementById('study-notes-toggle-btn');
  if (!card || !titleEl || !bodyEl) return;
  const book = studyBooks.find(b => b.id === studyBankBookId);
  const chap = book ? (book.chapters || []).find(c => c.id === studyBankChapId) : null;
  if (!chap || !chap.notes_md || !chap.notes_md.trim()) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  titleEl.textContent = `${book.title} · ${chap.title}`;
  bodyEl.innerHTML = studyFormatMd(chap.notes_md);
  bodyEl.classList.toggle('hidden', studyNotesCollapsed);
  if (btnEl) btnEl.textContent = studyNotesCollapsed ? '展开讲义' : '收起讲义';
}

function toggleStudyChapterNotes() {
  studyNotesCollapsed = !studyNotesCollapsed;
  renderStudyChapterNotesCard();
}

async function syncStudyChapterToVault() {
  if (!studyBankChapId) return;
  const res = await api('/api/study/chapter/sync-vault', {
    method: 'POST',
    body: JSON.stringify({ chapter_id: studyBankChapId })
  });
  if (!res.ok) { showToast(res.error || '同步失败'); return; }
  showToast(`已同步至知识库：${res.synced_path}`);
}

function selectStudyBook(bid) {
  studyBankBookId = bid;
  studyBankChapId = '';
  renderStudyBooksSidebar();
  renderStudyChapterNotesCard();
  renderStudyBankProblems();
}

function selectStudyChapter(cid) {
  studyBankChapId = cid;
  studyNotesCollapsed = false;
  renderStudyBooksSidebar();
  renderStudyChapterNotesCard();
  renderStudyBankProblems();
}

function updateStudyTrashBadge(cnt) {
  const badge = document.getElementById('study-trash-badge');
  if (!badge) return;
  const n = Math.max(0, parseInt(cnt, 10) || 0);
  badge.textContent = String(n);
  badge.classList.toggle('hidden', n === 0);
}

let studyTrashLightDismissBound = false;
function ensureStudyTrashLightDismiss() {
  if (studyTrashLightDismissBound) return;
  studyTrashLightDismissBound = true;
  const dlg = document.getElementById('study-trash-dialog');
  if (!dlg || ('closedBy' in HTMLDialogElement.prototype)) return;
  const outside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close(); });
}

async function deleteStudyBook(bid) {
  const res = await api('/api/study/book/delete', { method: 'POST', body: JSON.stringify({ book_id: bid }) });
  if (!res.ok) { showToast(res.error || '删除失败'); return; }
  showToast('已移入回收站，可在右上角「回收站」一键恢复');
  updateStudyTrashBadge(res.deleted_count || 0);
  if (studyBankBookId === bid) { studyBankBookId = ''; studyBankChapId = ''; }
  await loadStudyBank();
  if (typeof loadStudyDash === 'function') loadStudyDash();
}

async function openStudyTrashModal() {
  ensureStudyTrashLightDismiss();
  const dlg = document.getElementById('study-trash-dialog');
  if (!dlg) return;
  const res = await api('/api/study/trash');
  if (!res.ok) { showToast(res.error || '读取回收站失败'); return; }
  renderStudyTrashList(res.books || []);
  updateStudyTrashBadge(res.deleted_count || 0);
  if (!dlg.open) dlg.showModal();
}

function closeStudyTrashModal() {
  const dlg = document.getElementById('study-trash-dialog');
  if (dlg && dlg.open) dlg.close();
}

function renderStudyTrashList(items) {
  const list = document.getElementById('study-trash-list');
  const emptyBtn = document.getElementById('study-trash-empty-btn');
  if (!list) return;
  if (emptyBtn) emptyBtn.classList.toggle('hidden', !items.length);
  if (!items.length) {
    list.innerHTML = '<div style="padding:28px 12px;text-align:center;color:var(--text-muted);font-size:12px;">回收站为空，暂无已删除书籍。</div>';
    return;
  }
  list.innerHTML = items.map(b => {
    const jsTitle = studyEsc(b.title).replace(/'/g, '&#39;');
    return `
      <div class="study-trash-item">
        <div style="min-width:0;flex:1;">
          <div style="font-size:12.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studyEsc(b.title)}</div>
          <div class="study-muted" style="font-size:11px;margin-top:2px;">
            ${studyEsc(b.subject || '综合')} · ${b.chapter_count || 0} 章 / ${b.total_count || 0} 题（已完成 ${b.done_count || 0}） · 删除于 ${studyEsc(b.deleted_at || '未知')}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button type="button" class="study-btn sm emerald" onclick="restoreStudyBook('${studyEsc(b.id)}')">恢复</button>
          <button type="button" class="study-btn sm danger" onclick="purgeStudyBook('${studyEsc(b.id)}', '${jsTitle}')">彻底删除</button>
        </div>
      </div>
    `;
  }).join('');
}

async function restoreStudyBook(bid) {
  const res = await api('/api/study/book/restore', { method: 'POST', body: JSON.stringify({ book_id: bid }) });
  if (!res.ok) { showToast(res.error || '恢复失败'); return; }
  showToast('已恢复书籍及全部做题进度');
  renderStudyTrashList(res.trash || []);
  updateStudyTrashBadge(res.deleted_count || 0);
  if (!studyBankBookId) studyBankBookId = bid;
  await loadStudyBank();
  if (typeof loadStudyDash === 'function') loadStudyDash();
}

async function purgeStudyBook(bid, title) {
  if (!window.confirm(`确定彻底删除「${title}」吗？\n删除后将永久移除该书全部题目与做题记录，无法恢复。`)) return;
  const res = await api('/api/study/book/purge', { method: 'POST', body: JSON.stringify({ book_id: bid }) });
  if (!res.ok) { showToast(res.error || '彻底删除失败'); return; }
  showToast('已彻底删除书籍');
  renderStudyTrashList(res.trash || []);
  updateStudyTrashBadge(res.deleted_count || 0);
}

async function emptyStudyTrash() {
  if (!window.confirm('确定清空回收站吗？\n回收站内的所有书籍及其做题记录将被永久删除，无法恢复。')) return;
  const res = await api('/api/study/trash/empty', { method: 'POST', body: '{}' });
  if (!res.ok) { showToast(res.error || '清空失败'); return; }
  showToast(`已清空回收站（共彻底移除 ${res.purged || 0} 本）`);
  renderStudyTrashList([]);
  updateStudyTrashBadge(0);
}

async function renderStudyBankProblems() {
  const q = encodeURIComponent(document.getElementById('study-filter-q')?.value || '');
  const kind = encodeURIComponent(document.getElementById('study-filter-kind')?.value || 'all');
  const status = encodeURIComponent(document.getElementById('study-filter-status')?.value || '');
  const diff = encodeURIComponent(document.getElementById('study-filter-diff')?.value || '0');
  const d = await api(`/api/study/problems?book_id=${encodeURIComponent(studyBankBookId)}&chapter_id=${encodeURIComponent(studyBankChapId)}&kind=${kind}&status=${status}&difficulty=${diff}&q=${q}`);
  studyBankProblems = d.problems || [];
  const tbody = document.getElementById('study-bank-tbody');
  if (!tbody) return;
  if (!studyBankProblems.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">当前筛选条件下暂无题目</td></tr>`;
    return;
  }
  tbody.innerHTML = studyBankProblems.map(p => {
    const stPill = p.status === 2 ? '<span class="study-pill ok">已通过</span>'
      : (p.status === 1 ? '<span class="study-pill err">待巩固</span>' : '<span class="study-pill">未做</span>');
    const kindCls = p.kind === 'coding_func' ? 'study-pill blue'
      : (p.kind === 'coding_full' ? 'study-pill purple'
        : (p.kind === 'short_answer' ? 'study-pill warn' : 'study-pill'));
    return `
      <tr class="study-row" onclick="openStudyProblem('${studyEsc(p.id)}')">
        <td class="mono study-code-cell">${studyEsc(p.display_code)}</td>
        <td>
          <div style="font-weight:600;display:flex;align-items:center;gap:5px;flex-wrap:wrap;"><span>${p.favorite ? '★ ' : ''}${studyEsc(p.title)}</span>${p.is_template ? '<span class="study-pill purple" style="font-size:9.5px;padding:1px 5px;">模板</span>' : ''}${studyOriginBadgesHtml(p.tags)}</div>
          ${p.has_note ? '<span class="study-muted">含复盘笔记</span>' : ''}
        </td>
        <td class="study-muted">${studyEsc(p.chapter_title)}</td>
        <td><span class="${kindCls}" style="font-size:10.5px;">${studyEsc(p.kind_label)}</span></td>
        <td class="mono" style="font-size:11px;">L${p.difficulty}</td>
        <td>${stPill}</td>
        <td><button type="button" class="study-btn sm primary" onclick="event.stopPropagation();openStudyProblem('${studyEsc(p.id)}')">做题</button></td>
      </tr>
    `;
  }).join('');
}

async function openStudyProblem(problemId, opts = {}) {
  const d = await api(`/api/study/problem?id=${encodeURIComponent(problemId)}`);
  if (!d.ok) { showToast(d.error || '加载题目失败'); return; }
  studyActiveProblem = d;
  studyBlindMode = !!opts.blind;
  studyHintsUnlocked = 0;
  studySolutionUnlocked = false;
  studyEditMode = false;
  studySelectedChoice = '';
  studyLeftTab = 'desc';
  studyLastCases = [];
  studySelectedCaseIdx = 0;
  studyNoteTags = Array.isArray(d.note?.mistake_tags) ? [...d.note.mistake_tags] : [];

  ['dashboard', 'bank', 'solver', 'templates', 'mock'].forEach(k => {
    const p = document.getElementById('study-pane-' + k);
    const b = document.getElementById('study-subbtn-' + k);
    if (p) p.classList.toggle('hidden', k !== 'solver');
    if (b) b.classList.toggle('active', k === 'solver');
  });

  startStudyTimer();
  renderStudySolver();
}

function startStudyTimer() {
  if (studyTimerHandle) clearInterval(studyTimerHandle);
  studyTimerSec = 0;
  studyTimerPaused = false;
  document.getElementById('study-timer-btn').textContent = '⏸';
  updateStudyTimerLabel();
  studyTimerHandle = setInterval(() => {
    if (!studyTimerPaused && appState.active_tab === 'study') {
      studyTimerSec += 1;
      updateStudyTimerLabel();
    }
  }, 1000);
}

function toggleStudyTimer() {
  studyTimerPaused = !studyTimerPaused;
  document.getElementById('study-timer-btn').textContent = studyTimerPaused ? '▶' : '⏸';
}

function updateStudyTimerLabel() {
  const m = String(Math.floor(studyTimerSec / 60)).padStart(2, '0');
  const s = String(studyTimerSec % 60).padStart(2, '0');
  const el = document.getElementById('study-timer-display');
  if (el) el.textContent = `${m}:${s}`;
}

function renderStudySolver() {
  const p = studyActiveProblem;
  if (!p) return;
  document.getElementById('study-sv-breadcrumb').textContent = `${p.book_title} / ${p.chapter_title} / ${p.display_code} ${p.title}`;
  const b = document.getElementById('study-sv-badge');
  b.className = 'study-pill ' + (p.status === 2 ? 'ok' : (p.status === 1 ? 'err' : ''));
  b.textContent = p.status === 2 ? `已通过 · 阶段${p.review_stage}/4` : (p.status === 1 ? '待巩固' : '未完成');
  document.getElementById('study-blind-badge').classList.toggle('hidden', !studyBlindMode);
  document.getElementById('study-fav-btn').textContent = p.note?.favorite ? '★ 已收藏' : '☆ 收藏';
  document.getElementById('study-tpl-btn').textContent = p.note?.saved_template || p.is_template ? '✓ 模板题' : '设为模板';

  // Notes
  renderStudyMistakeTagChips();
  document.getElementById('study-note-summary').value = p.note?.summary_md || '';
  document.getElementById('study-note-pitfall').value = p.note?.pitfall_md || '';

  // Left tabs
  ['desc', 'hints', 'sol', 'subs'].forEach(k => {
    const el = document.getElementById('study-ltab-' + k);
    if (el) el.classList.toggle('active', k === studyLeftTab);
  });
  renderStudyLeftPane();

  // Adaptive right pane
  const isCoding = (p.kind === 'coding_full' || p.kind === 'coding_func');
  document.getElementById('study-right-coding').classList.toggle('hidden', !isCoding);
  document.getElementById('study-right-choice').classList.toggle('hidden', p.kind !== 'choice');
  document.getElementById('study-right-short').classList.toggle('hidden', p.kind !== 'short_answer');

  if (isCoding) {
    const hasTests = Array.isArray(p.tests) && p.tests.length > 0;
    document.getElementById('study-func-hint').classList.toggle('hidden', !(p.kind === 'coding_func' && (p.driver_prefix || p.driver_suffix)));
    document.getElementById('study-coding-judge-btn').classList.toggle('hidden', !hasTests);
    document.getElementById('study-coding-self-wrap').classList.toggle('hidden', hasTests);
    let initCode = '';
    if (studyBlindMode) {
      initCode = p.kind === 'coding_func'
        ? '// 盲写模式：请从零实现核心函数\n'
        : '#include <iostream>\nusing namespace std;\n\nint main() {\n    // 盲写模式：从零写出完整解答\n    return 0;\n}\n';
    } else {
      initCode = (p.note && p.note.draft_code) ? p.note.draft_code : (p.starter_code || '');
    }
    const ed = document.getElementById('study-ide-editor');
    ed.value = initCode;
    document.getElementById('study-custom-stdin').value = p.sample_input || '';
    document.getElementById('study-last-verdict').className = 'study-pill';
    document.getElementById('study-last-verdict').textContent = '待提交';
    document.getElementById('study-matrix-grid').innerHTML = hasTests
      ? '<span class="study-muted">提交评测后显示各测试点本地评测矩阵（AC / WA / TLE / CE / RE）。</span>'
      : '<span class="study-muted">点击「▶ 运行样例」可本地 g++ 编译调试，完成后对照「原书解析与代码」自评推进复习。</span>';
    document.getElementById('study-case-detail').textContent = '';
    onStudyEditorInput();
  } else if (p.kind === 'choice') {
    const opts = p.choices || [];
    document.getElementById('study-choice-options').innerHTML = opts.map(o => `
      <div class="study-choice-card ${studySelectedChoice === o.key ? 'selected' : ''}" data-key="${studyEsc(o.key)}" onclick="pickStudyChoice('${studyEsc(o.key)}')">
        <div class="study-choice-key">${studyEsc(o.key)}</div>
        <div style="font-size:13px;line-height:1.5;">${studyEsc(o.text)}</div>
      </div>
    `).join('');
    document.getElementById('study-choice-feedback').textContent = '';
    document.getElementById('study-choice-analysis').classList.add('hidden');
  } else {
    document.getElementById('study-short-editor').value = (p.note && p.note.draft_code) || '';
    const rub = p.rubric || [];
    document.getElementById('study-rubric-list').innerHTML = rub.map((r, i) => `
      <label style="display:flex;align-items:flex-start;gap:6px;font-size:12px;cursor:pointer;">
        <input type="checkbox" style="margin-top:2px;" /> <span>${studyEsc(r)}</span>
      </label>
    `).join('') || '<span class="study-muted">暂无预设采分点，可对照「原书解析与代码」自评。</span>';
    document.getElementById('study-short-feedback').textContent = '';
  }
}

function switchStudyLeftTab(tab) {
  studyLeftTab = tab;
  ['desc', 'hints', 'sol', 'subs'].forEach(k => {
    const el = document.getElementById('study-ltab-' + k);
    if (el) el.classList.toggle('active', k === tab);
  });
  renderStudyLeftPane();
}

function renderStudyLeftPane() {
  const p = studyActiveProblem;
  const box = document.getElementById('study-left-content');
  if (!p || !box) return;

  if (studyLeftTab === 'desc') {
    if (studyEditMode) {
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>编辑题目信息</strong>
          <button class="study-btn sm" onclick="studyEditMode=false;renderStudyLeftPane();">取消</button>
        </div>
        <label style="font-size:11px;">标题<input id="study-ed-title" class="study-input" style="width:100%;" value="${studyEsc(p.title)}" /></label>
        <label style="font-size:11px;">题干描述<textarea id="study-ed-stmt" class="study-textarea" style="width:100%;min-height:110px;">${studyEsc(p.statement_md)}</textarea></label>
        <label style="font-size:11px;">样例输入<textarea id="study-ed-sin" class="study-textarea mono" style="width:100%;min-height:48px;">${studyEsc(p.sample_input)}</textarea></label>
        <label style="font-size:11px;">样例输出<textarea id="study-ed-sout" class="study-textarea mono" style="width:100%;min-height:48px;">${studyEsc(p.sample_output)}</textarea></label>
        <label style="font-size:11px;">解析 Markdown<textarea id="study-ed-ana" class="study-textarea" style="width:100%;min-height:70px;">${studyEsc(p.analysis_md)}</textarea></label>
        <button class="study-btn primary" onclick="saveStudyProblemEdit()">保存修改</button>
      `;
      return;
    }
    const tags = (p.tags || []).map(t => `<span class="study-pill" style="font-size:10.5px;">${studyEsc(t)}</span>`).join('');
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <h3 style="margin:0;font-size:16px;font-weight:800;">${studyEsc(p.display_code)} ${studyEsc(p.title)}</h3>
        <button class="study-btn sm" onclick="studyEditMode=true;renderStudyLeftPane();">编辑</button>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        <span class="study-pill blue">${studyEsc(p.kind_label)}</span>
        <span class="study-pill">难度 L${p.difficulty}</span>
        ${p.source_page > 0 ? `<span class="study-pill">第 ${p.source_page} 页</span>` : ''}
        ${tags}
      </div>
      <div class="study-stmt-box">${studyFormatMd(p.statement_md)}</div>
      ${p.input_desc ? `<div class="study-stmt-box" style="font-size:12px;"><strong>输入说明：</strong>${studyFormatMd(p.input_desc)}</div>` : ''}
      ${p.output_desc ? `<div class="study-stmt-box" style="font-size:12px;"><strong>输出说明：</strong>${studyFormatMd(p.output_desc)}</div>` : ''}
      ${p.constraints_desc ? `<div class="study-stmt-box" style="font-size:12px;"><strong>数据范围：</strong>${studyFormatMd(p.constraints_desc)}</div>` : ''}
      ${(p.sample_input || p.sample_output) ? `
        <div class="study-card" style="box-shadow:none;padding:10px;display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:11.5px;">样例输入 / 输出</strong>
            <button class="study-btn sm" onclick="copyStudySample()">复制输入</button>
          </div>
          <div class="study-stmt-box" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <pre style="margin:0;">${studyEsc(p.sample_input)}</pre>
            <pre style="margin:0;">${studyEsc(p.sample_output)}</pre>
          </div>
        </div>` : ''}
    `;
  } else if (studyLeftTab === 'hints') {
    const hints = p.hints || [];
    if (!hints.length) { box.innerHTML = '<div class="study-muted">本题暂无分步提示。</div>'; return; }
    box.innerHTML = `
      <div class="study-pill warn" style="align-self:flex-start;">解锁提示将标记为辅助完成，系统会在明天轻柔提醒重做。</div>
      ${hints.map((h, i) => {
        if (i < studyHintsUnlocked) {
          return `<div class="study-card" style="box-shadow:none;padding:10px;"><strong>提示 ${i + 1}：</strong><div style="margin-top:4px;font-size:12.5px;">${studyEsc(h)}</div></div>`;
        }
        return `<button class="study-btn" onclick="unlockStudyHint(${i + 1})">🔓 解锁第 ${i + 1} 级提示</button>`;
      }).join('')}
    `;
  } else if (studyLeftTab === 'sol') {
    if (!studySolutionUnlocked) {
      box.innerHTML = `
        <div class="study-card" style="box-shadow:none;text-align:center;padding:24px;">
          <div style="font-size:14px;font-weight:700;margin-bottom:6px;">防剧透保护已开启</div>
          <p class="study-muted" style="margin-bottom:12px;">${studyBlindMode ? '当前处于盲写模式，建议独立跑通所有测试点后再查看参考实现。' : '独立思考 3 分钟再对照解析，记忆效果提升最显著。'}</p>
          <button class="study-btn primary" onclick="studySolutionUnlocked=true;renderStudyLeftPane();">我已思考完毕，查看解析与参考代码</button>
        </div>
      `;
      return;
    }
    const userCode = document.getElementById('study-ide-editor')?.value || '';
    const solCode = p.solution_code || '';
    box.innerHTML = `
      ${p.analysis_md ? `<div class="study-card" style="box-shadow:none;padding:10px 12px;"><strong>核心思路与复杂度解析</strong><div class="study-stmt-box" style="margin-top:6px;">${studyFormatMd(p.analysis_md)}</div></div>` : ''}
      ${solCode ? `
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
            <strong style="font-size:12px;">左右行级对比（左侧：你的代码 / 右侧：参考实现）</strong>
            <button class="study-btn sm" onclick="loadStudySolutionIntoEditor()">填入编辑器</button>
          </div>
          ${renderStudySideDiff(userCode, solCode)}
        </div>` : ''}
    `;
  } else {
    const subs = p.submissions || [];
    if (!subs.length) { box.innerHTML = '<div class="study-muted">暂无提交记录。</div>'; return; }
    box.innerHTML = subs.map(s => `
      <div class="study-queue-row" onclick="restoreStudySubCode(${s.id})">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="study-pill ${s.status === 'AC' || s.status === 'SELF_OK' ? 'ok' : (s.status === 'TLE' ? 'warn' : (s.status === 'CE' ? 'purple' : 'err'))}">${studyEsc(s.status)}</span>
          <span class="mono" style="font-size:11px;">${s.passed_cnt}/${s.total_cnt}</span>
          <span class="study-muted">${Math.round(s.time_ms || 0)}ms · ${studyEsc(s.language)}</span>
        </div>
        <span class="study-muted mono" style="font-size:10.5px;">${studyEsc(s.created_at)}</span>
      </div>
    `).join('');
  }
}

function renderStudySideDiff(leftStr, rightStr) {
  const la = String(leftStr || '').split('\n');
  const ra = String(rightStr || '').split('\n');
  const n = Math.max(la.length, ra.length);
  let lhtml = '', rhtml = '';
  for (let i = 0; i < n; ++i) {
    const lv = la[i] !== undefined ? la[i] : '';
    const rv = ra[i] !== undefined ? ra[i] : '';
    const same = (lv.trim() === rv.trim());
    lhtml += `<div class="study-diff-line ${same ? 'diff-eq' : 'diff-rem'}">${String(i + 1).padStart(2, ' ')}  ${studyEsc(lv)}</div>`;
    rhtml += `<div class="study-diff-line ${same ? 'diff-eq' : 'diff-add'}">${String(i + 1).padStart(2, ' ')}  ${studyEsc(rv)}</div>`;
  }
  return `<div class="study-diff-grid"><div class="study-diff-col">${lhtml}</div><div class="study-diff-col">${rhtml}</div></div>`;
}

async function unlockStudyHint(n) {
  studyHintsUnlocked = Math.max(studyHintsUnlocked, n);
  if (studyActiveProblem) {
    await api('/api/study/note', {
      method: 'POST',
      body: JSON.stringify({
        problem_id: studyActiveProblem.id,
        mistake_tags: studyNoteTags,
        summary_md: document.getElementById('study-note-summary').value,
        pitfall_md: document.getElementById('study-note-pitfall').value,
        favorite: !!(studyActiveProblem.note && studyActiveProblem.note.favorite),
        saved_template: !!(studyActiveProblem.note && studyActiveProblem.note.saved_template),
        used_hint: true
      })
    }).catch(() => {});
  }
  renderStudyLeftPane();
}

function loadStudySolutionIntoEditor() {
  if (!studyActiveProblem || !studyActiveProblem.solution_code) return;
  document.getElementById('study-ide-editor').value = studyActiveProblem.solution_code;
  onStudyEditorInput();
  showToast('已填入参考实现');
}

function copyStudySample() {
  if (!studyActiveProblem) return;
  const txt = studyActiveProblem.sample_input || '';
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  showToast('已复制样例输入');
}

function restoreStudySubCode(subId) {
  const s = (studyActiveProblem?.submissions || []).find(x => x.id === subId);
  if (!s || !s.code) return;
  if (studyActiveProblem.kind === 'coding_full' || studyActiveProblem.kind === 'coding_func') {
    document.getElementById('study-ide-editor').value = s.code;
    onStudyEditorInput();
    showToast('已恢复该次提交代码');
  }
}

async function saveStudyProblemEdit() {
  if (!studyActiveProblem) return;
  const payload = {
    id: studyActiveProblem.id,
    title: document.getElementById('study-ed-title').value,
    statement_md: document.getElementById('study-ed-stmt').value,
    sample_input: document.getElementById('study-ed-sin').value,
    sample_output: document.getElementById('study-ed-sout').value,
    analysis_md: document.getElementById('study-ed-ana').value
  };
  const d = await api('/api/study/problem', { method: 'POST', body: JSON.stringify(payload) });
  if (d.ok) {
    studyActiveProblem = d;
    studyEditMode = false;
    renderStudySolver();
    showToast('题目信息已更新');
  }
}

async function openStudyNewProblem() {
  const payload = {
    book_id: studyBankBookId,
    chapter_id: studyBankChapId,
    title: '新自定义练习题',
    kind: 'coding_full',
    difficulty: 2,
    statement_md: '在此点击「编辑」补充完整题面、样例与解析。',
    starter_code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    return 0;\n}\n'
  };
  const d = await api('/api/study/problem', { method: 'POST', body: JSON.stringify(payload) });
  if (d.ok) {
    studyActiveProblem = d;
    studyEditMode = true;
    switchStudySub('solver');
    renderStudySolver();
  }
}

function onStudyEditorInput() {
  const ed = document.getElementById('study-ide-editor');
  const hl = document.getElementById('study-ide-hl');
  const gt = document.getElementById('study-ide-gutter');
  if (!ed || !hl || !gt) return;
  const code = ed.value;
  hl.innerHTML = formatCppHighlightOverlay(code);
  const lineCnt = code.split('\n').length;
  let nums = '';
  for (let i = 1; i <= lineCnt; ++i) nums += i + '\n';
  gt.textContent = nums;
  syncStudyEditorScroll();
}

function syncStudyEditorScroll() {
  const ed = document.getElementById('study-ide-editor');
  const hl = document.getElementById('study-ide-hl');
  const gt = document.getElementById('study-ide-gutter');
  if (!ed || !hl || !gt) return;
  hl.scrollTop = ed.scrollTop;
  hl.scrollLeft = ed.scrollLeft;
  gt.scrollTop = ed.scrollTop;
}

function onStudyEditorKeydown(e) {
  if (e.key === 'Tab') {
    e.preventDefault();
    const ed = e.target;
    const s = ed.selectionStart, t = ed.selectionEnd;
    ed.value = ed.value.substring(0, s) + '    ' + ed.value.substring(t);
    ed.selectionStart = ed.selectionEnd = s + 4;
    onStudyEditorInput();
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    submitStudyCoding(true);
  }
}

function toggleStudyWrap() {
  studyWrapped = !studyWrapped;
  document.getElementById('study-ide-hl').classList.toggle('wrapped', studyWrapped);
  document.getElementById('study-ide-editor').classList.toggle('wrapped', studyWrapped);
  document.getElementById('study-wrap-btn').textContent = '换行: ' + (studyWrapped ? '开' : '关');
}

function resetStudyCode() {
  if (!studyActiveProblem) return;
  document.getElementById('study-ide-editor').value = studyActiveProblem.starter_code || '';
  onStudyEditorInput();
}

async function submitStudyCoding(runTests) {
  if (!studyActiveProblem) return;
  const code = document.getElementById('study-ide-editor').value;
  const lang = document.getElementById('study-lang-select').value;
  const stdin = document.getElementById('study-custom-stdin').value;
  const lv = document.getElementById('study-last-verdict');
  lv.className = 'study-pill warn';
  lv.textContent = runTests ? '评测中...' : '运行中...';

  const res = await api('/api/study/submit', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      language: lang,
      code,
      custom_input: stdin,
      run_tests: runTests,
      used_hint: studyHintsUnlocked > 0,
      elapsed_sec: studyTimerSec
    })
  });

  const st = res.status || 'ERR';
  const hasCaseResults = Array.isArray(res.case_results) && res.case_results.length > 0;
  lv.className = 'study-pill ' + (st === 'AC' || st === 'RAN' ? 'ok' : (st === 'TLE' ? 'warn' : (st === 'CE' ? 'purple' : 'err')));
  lv.textContent = (runTests && hasCaseResults) ? `${st} (${res.passed_count || 0}/${res.total_count || 0})` : `${st} (${Math.round(res.max_time_ms || 0)}ms)`;

  const grid = document.getElementById('study-matrix-grid');
  const det = document.getElementById('study-case-detail');
  if (!res.compiled) {
    grid.innerHTML = `<div class="study-case-tile CE selected"><span class="study-case-code">CE</span><span class="study-case-meta">编译错误</span></div>`;
    det.innerHTML = `<pre style="margin:0;white-space:pre-wrap;color:#DC2626;">${studyEsc(res.stderr || '编译失败')}</pre>`;
  } else if (!runTests || !hasCaseResults) {
    grid.innerHTML = `<div class="study-case-tile ${st === 'RAN' ? 'AC' : st} selected"><span class="study-case-code">${studyEsc(st)}</span><span class="study-case-meta">${Math.round(res.max_time_ms || 0)}ms</span></div>`;
    det.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"><div><strong>标准输出：</strong><pre style="margin:3px 0;white-space:pre-wrap;">${studyEsc(res.stdout || '(空)')}</pre></div><div><strong>标准错误：</strong><pre style="margin:3px 0;white-space:pre-wrap;color:#DC2626;">${studyEsc(res.stderr || '(无)')}</pre></div></div>`;
  } else {
    studyLastCases = res.case_results || [];
    studySelectedCaseIdx = Math.max(0, studyLastCases.findIndex(c => c.status !== 'AC'));
    renderStudyMatrix();
  }

  if (runTests && hasCaseResults && studyMockExam) {
    studyMockResults[studyActiveProblem.id] = { status: st, passed: st === 'AC', time_sec: studyTimerSec };
    renderStudyMockPills();
  }
  const detail = await api(`/api/study/problem?id=${encodeURIComponent(studyActiveProblem.id)}`);
  if (detail.ok) {
    studyActiveProblem = detail;
    if (studyLeftTab === 'subs') renderStudyLeftPane();
    const b = document.getElementById('study-sv-badge');
    b.className = 'study-pill ' + (detail.status === 2 ? 'ok' : (detail.status === 1 ? 'err' : ''));
    b.textContent = detail.status === 2 ? `已通过 · 阶段${detail.review_stage}/4` : (detail.status === 1 ? '待巩固' : '未完成');
  }
}

async function submitStudyCodingSelf(rating) {
  if (!studyActiveProblem) return;
  const code = document.getElementById('study-ide-editor').value;
  const lang = document.getElementById('study-lang-select').value;
  const res = await api('/api/study/submit', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      language: lang,
      code,
      self_rating: rating,
      used_hint: studyHintsUnlocked > 0,
      elapsed_sec: studyTimerSec
    })
  });
  const st = res.status || (rating === 'ok' ? 'SELF_OK' : 'SELF_REVIEW');
  const lv = document.getElementById('study-last-verdict');
  if (lv) {
    lv.className = 'study-pill ' + (rating === 'ok' ? 'ok' : 'warn');
    lv.textContent = rating === 'ok' ? '自评掌握' : '待巩固';
  }
  if (studyMockExam) {
    studyMockResults[studyActiveProblem.id] = { status: st, passed: rating === 'ok', time_sec: studyTimerSec };
    renderStudyMockPills();
  }
  const detail = await api(`/api/study/problem?id=${encodeURIComponent(studyActiveProblem.id)}`);
  if (detail.ok) {
    studyActiveProblem = detail;
    if (studyLeftTab === 'subs') renderStudyLeftPane();
    const b = document.getElementById('study-sv-badge');
    b.className = 'study-pill ' + (detail.status === 2 ? 'ok' : (detail.status === 1 ? 'err' : ''));
    b.textContent = detail.status === 2 ? `已通过 · 阶段${detail.review_stage}/4` : (detail.status === 1 ? '待巩固' : '未完成');
  }
  showToast(rating === 'ok' ? '已记录掌握并推进下次复习排期' : '已加入待巩固队列，明天优先回炉');
}

function renderStudyMatrix() {
  const grid = document.getElementById('study-matrix-grid');
  const det = document.getElementById('study-case-detail');
  if (!studyLastCases.length) return;
  grid.innerHTML = studyLastCases.map((c, i) => `
    <div class="study-case-tile ${studyEsc(c.status)} ${i === studySelectedCaseIdx ? 'selected' : ''}" onclick="studySelectedCaseIdx=${i};renderStudyMatrix();">
      <span class="study-case-code">#${i + 1} ${studyEsc(c.status)}</span>
      <span class="study-case-meta">${Math.round(c.time_ms || 0)}ms</span>
    </div>
  `).join('');
  const cur = studyLastCases[studySelectedCaseIdx] || studyLastCases[0];
  det.innerHTML = `
    <div style="padding:6px 8px;border-radius:7px;background:var(--bg-subtle);display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <div><strong>输入</strong><pre style="margin:2px 0;white-space:pre-wrap;">${studyEsc(cur.input)}</pre></div>
      <div><strong>期望输出</strong><pre style="margin:2px 0;white-space:pre-wrap;color:var(--emerald);">${studyEsc(cur.expected)}</pre></div>
      <div><strong>实际输出</strong><pre style="margin:2px 0;white-space:pre-wrap;color:${cur.status === 'AC' ? 'var(--emerald)' : '#DC2626'};">${studyEsc(cur.actual)}</pre></div>
    </div>
  `;
}

function pickStudyChoice(key) {
  studySelectedChoice = key;
  document.querySelectorAll('#study-choice-options .study-choice-card').forEach(el => {
    el.classList.toggle('selected', el.getAttribute('data-key') === key);
  });
}

async function submitStudyChoice() {
  if (!studyActiveProblem || !studySelectedChoice) { showToast('请先选择一个选项'); return; }
  const res = await api('/api/study/submit', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      selected_choice: studySelectedChoice,
      used_hint: studyHintsUnlocked > 0,
      elapsed_sec: studyTimerSec
    })
  });
  const fb = document.getElementById('study-choice-feedback');
  fb.textContent = res.all_passed ? `✓ 回答正确！（答案 ${res.choice_answer}）` : `✗ 回答错误，正确答案：${res.choice_answer}`;
  fb.style.color = res.all_passed ? 'var(--emerald)' : '#DC2626';
  document.querySelectorAll('#study-choice-options .study-choice-card').forEach(el => {
    const k = el.getAttribute('data-key');
    el.classList.remove('selected', 'correct', 'wrong');
    if (k === res.choice_answer) el.classList.add('correct');
    else if (k === studySelectedChoice && !res.all_passed) el.classList.add('wrong');
  });
  const ana = document.getElementById('study-choice-analysis');
  if (res.analysis_md) {
    ana.classList.remove('hidden');
    ana.innerHTML = `<strong>解析：</strong><div class="study-stmt-box" style="margin-top:4px;">${studyFormatMd(res.analysis_md)}</div>`;
  }
  if (studyMockExam) {
    studyMockResults[studyActiveProblem.id] = { status: res.status, passed: res.all_passed, time_sec: studyTimerSec };
    renderStudyMockPills();
  }
}

async function submitStudyShort(rating) {
  if (!studyActiveProblem) return;
  const text = document.getElementById('study-short-editor').value;
  const res = await api('/api/study/submit', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      code: text,
      self_rating: rating,
      used_hint: studyHintsUnlocked > 0,
      elapsed_sec: studyTimerSec
    })
  });
  const fb = document.getElementById('study-short-feedback');
  fb.textContent = rating === 'ok' ? '已记录掌握并推进下次复习排期。' : '已加入待巩固队列，明天优先回炉。';
  fb.style.color = rating === 'ok' ? 'var(--emerald)' : '#D97706';
  if (studyMockExam) {
    studyMockResults[studyActiveProblem.id] = { status: res.status, passed: rating === 'ok', time_sec: studyTimerSec };
    renderStudyMockPills();
  }
}

function toggleStudyNoteDrawer() {
  const b = document.getElementById('study-note-body');
  const a = document.getElementById('study-note-arrow');
  const hidden = b.classList.toggle('hidden');
  a.textContent = hidden ? '▲ 展开' : '▼ 收起';
}

function renderStudyMistakeTagChips() {
  const el = document.getElementById('study-mistake-tags');
  if (!el) return;
  el.innerHTML = STUDY_MISTAKE_TAGS.map(t => `
    <span class="study-tag-chip ${studyNoteTags.includes(t) ? 'active' : ''}" onclick="toggleStudyMistakeTag('${t}')">${t}</span>
  `).join('');
}

function toggleStudyMistakeTag(tag) {
  const idx = studyNoteTags.indexOf(tag);
  if (idx >= 0) studyNoteTags.splice(idx, 1);
  else studyNoteTags.push(tag);
  renderStudyMistakeTagChips();
}

async function saveStudyNote(syncVault) {
  if (!studyActiveProblem) return;
  const res = await api('/api/study/note', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      mistake_tags: studyNoteTags,
      summary_md: document.getElementById('study-note-summary').value,
      pitfall_md: document.getElementById('study-note-pitfall').value,
      favorite: !!(studyActiveProblem.note && studyActiveProblem.note.favorite),
      saved_template: !!(studyActiveProblem.note && studyActiveProblem.note.saved_template),
      draft_code: document.getElementById('study-ide-editor')?.value || '',
      sync_to_vault: !!syncVault
    })
  });
  if (res.ok) {
    studyActiveProblem = res.detail || studyActiveProblem;
    showToast(res.synced_path ? `已同步至知识库：${res.synced_path}` : '复盘笔记已保存');
  }
}

async function toggleStudyFlag(field) {
  if (!studyActiveProblem) return;
  const fav = field === 'favorite' ? !(studyActiveProblem.note && studyActiveProblem.note.favorite) : !!(studyActiveProblem.note && studyActiveProblem.note.favorite);
  const tpl = field === 'saved_template' ? !(studyActiveProblem.note && studyActiveProblem.note.saved_template) : !!(studyActiveProblem.note && studyActiveProblem.note.saved_template);
  const res = await api('/api/study/note', {
    method: 'POST',
    body: JSON.stringify({
      problem_id: studyActiveProblem.id,
      mistake_tags: studyNoteTags,
      summary_md: document.getElementById('study-note-summary').value,
      pitfall_md: document.getElementById('study-note-pitfall').value,
      favorite: fav,
      saved_template: tpl
    })
  });
  if (res.ok && res.detail) {
    studyActiveProblem = res.detail;
    document.getElementById('study-fav-btn').textContent = fav ? '★ 已收藏' : '☆ 收藏';
    document.getElementById('study-tpl-btn').textContent = (tpl || studyActiveProblem.is_template) ? '✓ 模板题' : '设为模板';
  }
}

function stepStudyProblem(delta) {
  if (!studyActiveProblem || !studyBankProblems.length) return;
  const idx = studyBankProblems.findIndex(p => p.id === studyActiveProblem.id);
  if (idx < 0) return;
  const next = studyBankProblems[(idx + delta + studyBankProblems.length) % studyBankProblems.length];
  if (next) openStudyProblem(next.id);
}

function initStudySplitter() {
  const sp = document.getElementById('study-solver-splitter');
  const left = document.getElementById('study-solver-left');
  const body = document.getElementById('study-solver-body');
  if (!sp || !left || !body) return;
  let dragging = false;
  sp.addEventListener('mousedown', e => { dragging = true; e.preventDefault(); });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    const rect = body.getBoundingClientRect();
    const pct = Math.max(25, Math.min(72, ((e.clientX - rect.left) / rect.width) * 100));
    left.style.width = pct + '%';
  });
  window.addEventListener('mouseup', () => { dragging = false; });
}

async function loadStudyTemplates() {
  const d = await api('/api/study/templates');
  const grid = document.getElementById('study-templates-grid');
  if (!grid) return;
  const items = d.templates || [];
  grid.innerHTML = items.map(t => `
    <div class="study-card" style="display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="study-pill mono">${studyEsc(t.display_code)}</span>
        <span class="study-pill ${t.status === 2 ? 'ok' : ''}">${t.status === 2 ? '已通关' : '待盲写'}</span>
      </div>
      <div style="font-size:13.5px;font-weight:700;">${studyEsc(t.title)}</div>
      <div class="study-muted">${studyEsc(t.chapter_title)}</div>
      <div style="margin-top:auto;display:flex;gap:6px;">
        <button class="study-btn primary sm" style="flex:1;justify-content:center;" onclick="openStudyProblem('${studyEsc(t.id)}',{blind:true})">开始盲写</button>
        <button class="study-btn sm" onclick="openStudyProblem('${studyEsc(t.id)}')">普通练习</button>
      </div>
    </div>
  `).join('') || '<div class="study-muted">暂无模板题，可在做题台点击「设为模板」收藏。</div>';
}

function populateStudyMockBooks() {
  const sel = document.getElementById('study-mock-book');
  if (!sel) return;
  sel.innerHTML =
    `<option value="408_all">408 全四科按大纲混合抽题（DS+CO+OS+CN）</option>` +
    `<option value="all">全部书籍混合抽题</option>` +
    studyBooks.map(b => `<option value="${studyEsc(b.id)}">${studyEsc(b.title)}</option>`).join('');
}

async function startStudyMockExam() {
  const res = await api('/api/study/mock-exam', {
    method: 'POST',
    body: JSON.stringify({
      book_id: document.getElementById('study-mock-book').value,
      choice_count: parseInt(document.getElementById('study-mock-cho').value || '4', 10),
      coding_count: parseInt(document.getElementById('study-mock-cod').value || '2', 10),
      duration_minutes: parseInt(document.getElementById('study-mock-dur').value || '45', 10)
    })
  });
  if (!res.ok || !(res.items || []).length) { showToast('当前范围题目不足，请调整组卷参数'); return; }
  studyMockExam = res;
  studyMockResults = {};
  studyMockRemainSec = (res.duration_minutes || 45) * 60;
  document.getElementById('study-mock-config').classList.add('hidden');
  document.getElementById('study-mock-active').classList.remove('hidden');
  document.getElementById('study-mock-report').classList.add('hidden');
  document.getElementById('study-mock-badge').classList.remove('hidden');
  renderStudyMockPills();

  if (studyMockTimer) clearInterval(studyMockTimer);
  studyMockTimer = setInterval(() => {
    studyMockRemainSec = Math.max(0, studyMockRemainSec - 1);
    const m = String(Math.floor(studyMockRemainSec / 60)).padStart(2, '0');
    const s = String(studyMockRemainSec % 60).padStart(2, '0');
    const txt = `${m}:${s}`;
    document.getElementById('study-mock-clock').textContent = txt;
    document.getElementById('study-mock-badge').textContent = '模拟倒计时 ' + txt;
    if (studyMockRemainSec === 0) finishStudyMockExam();
  }, 1000);
  openStudyProblem(res.items[0].id);
}

function renderStudyMockPills() {
  const el = document.getElementById('study-mock-pills');
  if (!el || !studyMockExam) return;
  el.innerHTML = (studyMockExam.items || []).map((it, idx) => {
    const r = studyMockResults[it.id];
    const cls = r ? (r.passed ? 'done' : 'miss') : '';
    return `<button class="study-exam-pill ${cls}" title="${studyEsc(it.title)}" onclick="openStudyProblem('${studyEsc(it.id)}')">${idx + 1}</button>`;
  }).join('');
}

function finishStudyMockExam() {
  if (studyMockTimer) { clearInterval(studyMockTimer); studyMockTimer = null; }
  document.getElementById('study-mock-badge').classList.add('hidden');
  if (!studyMockExam) return;
  let score = 0, total = studyMockExam.total_points || 0;
  const rows = (studyMockExam.items || []).map((it, idx) => {
    const r = studyMockResults[it.id];
    if (r && r.passed) score += (it.points || 0);
    const st = r ? r.status : '未答';
    return `<div class="study-queue-row" onclick="openStudyProblem('${studyEsc(it.id)}')"><span>${idx + 1}. ${studyEsc(it.display_code)} ${studyEsc(it.title)}</span><span class="study-pill ${r && r.passed ? 'ok' : 'err'}">${st} · ${it.points}分</span></div>`;
  }).join('');
  const rep = document.getElementById('study-mock-report');
  rep.classList.remove('hidden');
  rep.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <strong style="font-size:15px;">模拟成绩报告：${score} / ${total} 分</strong>
      <button class="study-btn sm primary" onclick="document.getElementById('study-mock-active').classList.add('hidden');document.getElementById('study-mock-config').classList.remove('hidden');studyMockExam=null;">重新组卷</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px;">${rows}</div>
  `;
  switchStudySub('mock');
}

const studyDialogDismissSet = new WeakSet();
function ensureStudyDialogLightDismiss(dlg) {
  if (!dlg || studyDialogDismissSet.has(dlg) || ('closedBy' in HTMLDialogElement.prototype)) return;
  studyDialogDismissSet.add(dlg);
  const outside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close(); });
}

function openStudyImportModal() {
  const dlg = document.getElementById('study-import-modal');
  if (!dlg) return;
  ensureStudyDialogLightDismiss(dlg);
  if (!dlg.open) dlg.showModal();
}

function closeStudyImportModal() {
  const dlg = document.getElementById('study-import-modal');
  if (dlg && dlg.open) dlg.close();
}

async function pickStudyImportFile() {
  const res = await api('/api/study/pick-file', { method: 'POST', body: '{}' });
  if (res.ok && res.path) document.getElementById('study-imp-path').value = res.path;
}

async function previewStudyImport() {
  const p = document.getElementById('study-imp-path').value.trim();
  if (!p) { showToast('请先选择或填写文件路径'); return; }
  const st = document.getElementById('study-imp-status');
  st.textContent = '正在运行智能解析（表格还原 / 代码对齐 / 配图裁剪 / 题型识别），请稍候...';
  const res = await api('/api/study/import-preview', {
    method: 'POST',
    body: JSON.stringify({
      path: p,
      page_start: parseInt(document.getElementById('study-imp-pstart').value || '1', 10),
      page_end: parseInt(document.getElementById('study-imp-pend').value || '0', 10)
    })
  });
  if (!res.ok) { st.textContent = '解析失败：' + (res.error || '未知错误'); return; }
  studyImportDraft = res;
  const scanWarn = res.is_scanned_pdf
    ? (res.ocr_available === false ? ' · ⚠ 扫描版 PDF（本机未装 RapidOCR/Tesseract，建议先 OCR）' : ' · ⚠ 疑似扫描版 PDF，文字较稀疏')
    : (res.ocr_pages > 0 ? ` · 已 OCR ${res.ocr_pages} 页` : '');
  st.textContent = `解析器：${res.parser || 'auto'} · 提取 ${(res.chapters || []).length} 章（第 ${res.page_start || 1}-${res.page_end || '?'} 页）${scanWarn}`;
  renderStudyImportPreview();
  document.getElementById('study-imp-confirm-btn').disabled = false;
}

function renderStudyImportRowHtml(pr, ci, pi) {
  const ansInput = pr.kind === 'choice'
    ? `<input class="study-input mono" style="width:42px;padding:3px 5px;font-size:11px;text-align:center;text-transform:uppercase;" maxlength="1" value="${studyEsc(pr.choice_answer || '')}" placeholder="答" title="参考答案 (A/B/C/D)" onchange="studyImportDraft.chapters[${ci}].problems[${pi}].choice_answer=this.value.toUpperCase()" />`
    : '';
  return `
    <div style="display:flex;gap:6px;align-items:center;">
      <input class="study-input" style="flex:1;padding:3px 7px;font-size:11.5px;" value="${studyEsc(pr.title)}" onchange="studyImportDraft.chapters[${ci}].problems[${pi}].title=this.value" />
      ${ansInput}
      <select class="study-select" style="padding:3px 6px;font-size:11px;" onchange="studyImportDraft.chapters[${ci}].problems[${pi}].kind=this.value;renderStudyImportPreview();">
        <option value="coding_full" ${pr.kind === 'coding_full' ? 'selected' : ''}>完整编程</option>
        <option value="coding_func" ${pr.kind === 'coding_func' ? 'selected' : ''}>核心函数</option>
        <option value="choice" ${pr.kind === 'choice' ? 'selected' : ''}>选择题</option>
        <option value="short_answer" ${pr.kind === 'short_answer' ? 'selected' : ''}>简答</option>
      </select>
      <button type="button" class="study-btn sm danger" onclick="studyImportDraft.chapters[${ci}].problems.splice(${pi},1);renderStudyImportPreview();">✕</button>
    </div>`;
}

function renderStudyImportPreview() {
  const el = document.getElementById('study-imp-preview');
  if (!el || !studyImportDraft) return;
  const st = studyImportDraft.stats || null;
  const statsBar = st ? `
    <div style="display:flex;gap:6px;flex-wrap:wrap;padding:7px 10px;border-radius:9px;background:var(--bg-subtle);border:1px solid var(--border-line);">
      <span class="study-pill">选择 ${st.choice_count || 0}</span>
      <span class="study-pill purple">编程 ${st.coding_count || 0}</span>
      <span class="study-pill warn">简答 ${st.short_count || 0}</span>
      <span class="study-pill blue">表格 ${st.table_count || 0}</span>
      <span class="study-pill ok">原图 ${st.figure_count || 0}</span>
      <span class="study-pill">代码块 ${st.code_block_count || 0}</span>
      <span class="study-pill ok">自动配答 ${st.answered_count || 0}</span>
    </div>` : '';
  el.innerHTML = statsBar + `
    <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;">
      <input class="study-input" value="${studyEsc(studyImportDraft.title || '')}" onchange="studyImportDraft.title=this.value" placeholder="书籍名称" />
      <input class="study-input" value="${studyEsc(studyImportDraft.subject || '')}" onchange="studyImportDraft.subject=this.value" placeholder="科目分类" />
    </div>
  ` + (studyImportDraft.chapters || []).map((c, ci) => {
    const probs = c.problems || [];
    const headList = probs.slice(0, 15).map((pr, pi) => renderStudyImportRowHtml(pr, ci, pi)).join('');
    const tailList = probs.length > 15 ? `
      <details style="margin-top:4px;">
        <summary style="cursor:pointer;font-size:11px;color:var(--text-muted);font-weight:600;">展开其余 ${probs.length - 15} 道题目</summary>
        <div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">
          ${probs.slice(15).map((pr, idx) => renderStudyImportRowHtml(pr, ci, idx + 15)).join('')}
        </div>
      </details>` : '';
    return `
      <div class="study-card" style="box-shadow:none;padding:9px 11px;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input class="study-input" style="flex:1;font-weight:700;" value="${studyEsc(c.title)}" onchange="studyImportDraft.chapters[${ci}].title=this.value" />
          <span class="study-muted">${probs.length} 题${c.notes_md ? ' · 含讲义' : ''}</span>
          <button type="button" class="study-btn sm danger" onclick="studyImportDraft.chapters.splice(${ci},1);renderStudyImportPreview();">删章</button>
        </div>
        ${c.notes_md ? `
          <details style="margin-bottom:6px;">
            <summary style="cursor:pointer;font-size:11px;color:var(--blue);font-weight:600;">查看 / 编辑本章提取的知识点讲义（${c.notes_md.length} 字）</summary>
            <textarea class="study-textarea selectable-text" style="min-height:85px;margin-top:4px;font-size:11.5px;" onchange="studyImportDraft.chapters[${ci}].notes_md=this.value">${studyEsc(c.notes_md)}</textarea>
          </details>
        ` : ''}
        <div style="display:flex;flex-direction:column;gap:4px;">${headList}</div>
        ${tailList}
      </div>`;
  }).join('');
}

async function confirmStudyImport() {
  if (!studyImportDraft) return;
  const payload = Object.assign({}, studyImportDraft, {
    sync_notes_to_vault: !!document.getElementById('study-imp-sync-vault')?.checked
  });
  const res = await api('/api/study/import-confirm', { method: 'POST', body: JSON.stringify(payload) });
  if (!res.ok) { showToast(res.error || '入库失败'); return; }
  showToast(res.synced_notes_count > 0 ? `书籍已入库，并同步 ${res.synced_notes_count} 章讲义至知识库` : '书籍已成功入库并加入书架');
  closeStudyImportModal();
  studyBankBookId = res.book_id || '';
  studyBankChapId = '';
  studyImportDraft = null;
  document.getElementById('study-imp-confirm-btn').disabled = true;
  loadStudyBank();
}

function openStudyExportModal() {
  const sel = document.getElementById('study-exp-book');
  if (sel) {
    sel.innerHTML = `<option value="all">全部书籍</option>` + studyBooks.map(b => `<option value="${studyEsc(b.id)}">${studyEsc(b.title)}</option>`).join('');
  }
  document.getElementById('study-exp-result').textContent = '';
  const dlg = document.getElementById('study-export-modal');
  if (!dlg) return;
  ensureStudyDialogLightDismiss(dlg);
  if (!dlg.open) dlg.showModal();
}

function closeStudyExportModal() {
  const dlg = document.getElementById('study-export-modal');
  if (dlg && dlg.open) dlg.close();
}

async function runStudyExport() {
  const res = await api('/api/study/export-mistakes', {
    method: 'POST',
    body: JSON.stringify({
      book_id: document.getElementById('study-exp-book').value,
      mistake_tag: document.getElementById('study-exp-tag').value.trim(),
      format: document.getElementById('study-exp-fmt').value,
      use_dialog: document.getElementById('study-exp-dialog').checked,
      include_all_noted: true
    })
  });
  const el = document.getElementById('study-exp-result');
  if (res.cancelled) { el.textContent = '已取消导出'; return; }
  if (!res.ok) { el.textContent = '导出失败：' + (res.error || ''); return; }
  el.textContent = '已导出至：' + res.path;
  showToast('错题手册已生成');
}

