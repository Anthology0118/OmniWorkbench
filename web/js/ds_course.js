// ============================================================================
// TAB 4：C++ 数据结构与算法工作台（多章多节 + 彩色网页教程 + 练习框实时评测）
// ============================================================================
let dsCatalogData = null;
let dsCategoryFilter = '全部';
let dsOpenChapters = { ch0: true, ch2: true, ch7: true };
let dsActiveLesson = null;
let dsActiveExId = '';
let dsFreeCode = `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    cout << "Hello C++ Data Structures!" << "\\n";\n    return 0;\n}`;
let dsVizStep = 0;
let dsVizTimer = null;
let dsSearchTimer = null;

async function ensureDsLoaded() {
  if (!dsCatalogData) {
    await loadDsCatalog(true);
  }
}

function debouncedLoadDsCatalog() {
  clearTimeout(dsSearchTimer);
  dsSearchTimer = setTimeout(() => loadDsCatalog(false), 180);
}

function setDsCategory(cat) {
  dsCategoryFilter = cat;
  document.querySelectorAll('#ds-cat-row .ds-cat-btn').forEach(b => {
    b.classList.toggle('active', b.textContent.trim() === cat);
  });
  loadDsCatalog(false);
}

async function loadDsCatalog(autoSelectFirst = false) {
  const q = document.getElementById('ds-search-input')?.value.trim() || '';
  const url = `/api/ds/catalog?q=${encodeURIComponent(q)}&category=${encodeURIComponent(dsCategoryFilter)}`;
  const res = await api(url);
  if (!res.ok) return;
  dsCatalogData = res;

  const progEl = document.getElementById('ds-progress-pill');
  if (progEl) progEl.textContent = `已练 ${res.completed_exercises || 0} / ${res.total_exercises || 0} 题`;
  const dbEl = document.getElementById('ds-db-badge');
  if (dbEl) dbEl.textContent = (res.db_mode === 'sqlite3' ? 'SQLite3 课程库' : '课程库就绪') + (res.compiler_available ? ' · g++' : ' · 无g++');

  renderDsCatalogTree();

  if (autoSelectFirst && (!dsActiveLesson)) {
    const preferred = '2.1';
    let firstId = '';
    for (const ch of (res.chapters || [])) {
      for (const l of (ch.lessons || [])) {
        if (!firstId) firstId = l.id;
        if (l.id === preferred) { firstId = l.id; break; }
      }
      if (firstId === preferred) break;
    }
    if (firstId) await selectDsLesson(firstId);
  }
}

function toggleDsChapter(chId) {
  dsOpenChapters[chId] = !dsOpenChapters[chId];
  renderDsCatalogTree();
}

function renderDsCatalogTree() {
  const box = document.getElementById('ds-chap-scroll');
  if (!box || !dsCatalogData) return;
  const chapters = dsCatalogData.chapters || [];
  if (chapters.length === 0) {
    box.innerHTML = '<div style="padding:18px;text-align:center;font-size:11.5px;color:var(--text-muted);">未匹配到对应章节或算法关键词</div>';
    return;
  }
  const hasSearch = !!(document.getElementById('ds-search-input')?.value.trim());
  let html = '';
  chapters.forEach(ch => {
    const isActiveChap = !!(dsActiveLesson && dsActiveLesson.chapter_id === ch.id);
    const isOpen = hasSearch || !!dsOpenChapters[ch.id];
    const metaText = `${ch.lesson_count} 节 · ${ch.exercise_done}/${ch.exercise_total} 题`;
    html += `<div class="ds-chap-box${isOpen ? ' open' : ''}${isActiveChap ? ' has-active' : ''}">
      <button type="button" class="ds-chap-head" aria-expanded="${isOpen ? 'true' : 'false'}" onclick="toggleDsChapter('${escapeXml(ch.id)}')">
        <span>${isOpen ? '▾' : '▸'} ${escapeXml(ch.title)}</span>
        <span style="font-size:10px;font-weight:500;color:${isOpen ? 'var(--blue)' : 'var(--text-muted)'};flex-shrink:0;">${metaText}</span>
      </button>`;
    if (isOpen) {
      html += `<div class="ds-les-list">`;
      (ch.lessons || []).forEach(l => {
        const isActive = dsActiveLesson && dsActiveLesson.id === l.id;
        let badge = '';
        if (l.mastered) badge = `<span class="ds-pill green">✓ 已掌握</span>`;
        else if (l.exercise_total > 0) badge = `<span class="ds-pill ${l.exercise_done >= l.exercise_total ? 'green' : (isActive ? 'blue' : 'amber')}">${l.exercise_done}/${l.exercise_total} 题</span>`;
        html += `<button class="ds-les-btn${isActive ? ' active' : ''}" onclick="selectDsLesson('${escapeXml(l.id)}')">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeXml(l.title)}</span>
          ${badge}
        </button>`;
      });
      html += `</div>`;
    }
    html += `</div>`;
  });
  box.innerHTML = html;
}

async function selectDsLesson(lessonId) {
  const res = await api('/api/ds/lesson?id=' + encodeURIComponent(lessonId));
  if (!res.ok || !res.lesson) {
    showToast('加载教程失败');
    return;
  }
  dsActiveLesson = res.lesson;
  dsOpenChapters[res.lesson.chapter_id] = true;
  renderDsCatalogTree();

  document.getElementById('ds-les-title').textContent = res.lesson.title;
  document.getElementById('ds-les-time').textContent = '时间 ' + (res.lesson.time_comp || '—');
  document.getElementById('ds-les-space').textContent = '空间 ' + (res.lesson.space_comp || '—');
  document.getElementById('ds-les-src').textContent = res.lesson.source_ref || '课程库';
  document.getElementById('ds-les-src').title = res.lesson.source_ref || '';
  document.getElementById('ds-tutorial-html').innerHTML = res.lesson.tutorial_html || '';
  document.getElementById('ds-code-template').innerHTML = formatCppCodeHtml(res.lesson.code_template || '');
  document.getElementById('ds-lesson-note-input').value = res.lesson.note || '';

  updateDsMasteredButton();

  const exs = res.lesson.exercises || [];
  dsActiveExId = exs.length > 0 ? exs[0].id : 'free';
  renderDsExerciseTabs();
  loadCurrentDsExerciseIntoIde();

  dsVizStep = 0;
  stopDsVizPlay();
  renderDsViz();
}

function updateDsMasteredButton() {
  const btn = document.getElementById('ds-mastered-btn');
  if (!btn || !dsActiveLesson) return;
  if (dsActiveLesson.mastered) {
    btn.textContent = '✓ 已掌握';
    btn.style.background = 'var(--emerald-soft)';
    btn.style.color = 'var(--emerald)';
    btn.style.borderColor = 'var(--emerald)';
  } else {
    btn.textContent = '○ 标为已掌握';
    btn.style.background = '';
    btn.style.color = '';
    btn.style.borderColor = '';
  }
}

async function toggleDsMastered() {
  if (!dsActiveLesson) return;
  dsActiveLesson.mastered = !dsActiveLesson.mastered;
  updateDsMasteredButton();
  await api('/api/ds/save-progress', {
    method: 'POST',
    body: JSON.stringify({
      lesson_id: dsActiveLesson.id,
      mastered: dsActiveLesson.mastered,
      note: document.getElementById('ds-lesson-note-input')?.value || ''
    })
  });
  await loadDsCatalog(false);
  showToast(dsActiveLesson.mastered ? '已标记本节为「已掌握」✓' : '已取消掌握标记');
}

function toggleDsNoteDrawer() {
  document.getElementById('ds-note-drawer')?.classList.toggle('hidden');
}

async function saveDsLessonNote() {
  if (!dsActiveLesson) return;
  const note = document.getElementById('ds-lesson-note-input')?.value || '';
  dsActiveLesson.note = note;
  const res = await api('/api/ds/save-progress', {
    method: 'POST',
    body: JSON.stringify({ lesson_id: dsActiveLesson.id, mastered: !!dsActiveLesson.mastered, note })
  });
  if (res.ok) showToast('已保存本节笔记到课程数据库');
}

async function saveDsNoteToVault() {
  if (!dsActiveLesson) return;
  if (!appState.vault_path || (appState.tree && appState.tree.root_exists === false)) {
    showToast('请先在左侧「知识」板块绑定一个本地文件夹后再导入');
    return;
  }
  const safeName = dsActiveLesson.id.replace(/[^\w.-]+/g, '_') + '_' +
    dsActiveLesson.title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 28);
  const relPath = `数据结构笔记/${safeName}.md`;
  const tmpDiv = document.createElement('div');
  tmpDiv.innerHTML = dsActiveLesson.tutorial_html || '';
  const plain = (tmpDiv.innerText || '').trim();
  const md = `# ${dsActiveLesson.title}\n\n` +
    `> 来源：${dsActiveLesson.source_ref} | 时间：${dsActiveLesson.time_comp} | 空间：${dsActiveLesson.space_comp}\n\n` +
    `## 核心知识点总结\n\n${plain}\n\n` +
    `## 核心 C++17 模板\n\n\`\`\`cpp\n${dsActiveLesson.code_template || ''}\n\`\`\`\n` +
    (dsActiveLesson.note ? `\n## 个人反思批注\n\n${dsActiveLesson.note}\n` : '');
  const res = await api('/api/vault/create', {
    method: 'POST',
    body: JSON.stringify({ kind: 'note', path: relPath, markdown: md })
  });
  if (res.ok) {
    appState.tree = res.tree;
    recordVaultTreeSnapshot(res.tree);
    showToast('✎ 已存入知识库：' + relPath);
  } else {
    const w = await api('/api/vault/file', {
      method: 'POST',
      body: JSON.stringify({ path: relPath, markdown: md })
    });
    if (w.ok) showToast('✎ 已更新知识库笔记：' + relPath);
    else showToast(res.error || '存入知识库失败');
  }
}

function getActiveDsExercise() {
  if (!dsActiveLesson || dsActiveExId === 'free') return null;
  return (dsActiveLesson.exercises || []).find(ex => ex.id === dsActiveExId) || null;
}

function renderDsExerciseTabs() {
  const row = document.getElementById('ds-ex-tab-row');
  if (!row || !dsActiveLesson) return;
  const exs = dsActiveLesson.exercises || [];
  let html = '';
  exs.forEach(ex => {
    const isAct = (ex.id === dsActiveExId);
    const doneMark = ex.completed ? ' <span style="color:var(--emerald);">✓</span>' : '';
    html += `<button class="ds-ex-tab${isAct ? ' active' : ''}" onclick="selectDsExercise('${escapeXml(ex.id)}')">📝 ${escapeXml(ex.title)}${doneMark}</button>`;
  });
  html += `<button class="ds-ex-tab${dsActiveExId === 'free' ? ' active' : ''}" onclick="selectDsExercise('free')">⚡ 自由演练</button>`;
  row.innerHTML = html;
}

function selectDsExercise(exId) {
  saveDraftInMemory();
  dsActiveExId = exId;
  renderDsExerciseTabs();
  loadCurrentDsExerciseIntoIde();
}

function saveDraftInMemory() {
  const ed = document.getElementById('ds-ide-editor');
  if (!ed) return;
  if (dsActiveExId === 'free') {
    dsFreeCode = ed.value;
  } else {
    const ex = getActiveDsExercise();
    if (ex) ex.user_code = ed.value;
  }
}

function loadCurrentDsExerciseIntoIde() {
  const ed = document.getElementById('ds-ide-editor');
  const promptEl = document.getElementById('ds-ex-prompt-text');
  const sampleEl = document.getElementById('ds-ex-sample-badge');
  const modePill = document.getElementById('ds-ex-mode-pill');
  const statusPill = document.getElementById('ds-ex-status-pill');
  const stdinInp = document.getElementById('ds-custom-stdin');
  const submitBtn = document.getElementById('ds-submit-tests-btn');
  const consoleEl = document.getElementById('ds-ex-console');

  if (dsActiveExId === 'free') {
    if (ed) ed.value = dsFreeCode;
    if (promptEl) promptEl.innerHTML = '<strong>自由演练模式：</strong>可编写任意完整 C++17 程序或改造右侧教程模板，配合自定义 stdin 测试运行。';
    if (sampleEl) sampleEl.textContent = 'C++17 自由沙盒';
    if (modePill) modePill.textContent = '模式：自由编程';
    if (statusPill) { statusPill.className = 'ds-pill purple'; statusPill.textContent = '自由模式'; }
    if (submitBtn) submitBtn.classList.add('hidden');
  } else {
    const ex = getActiveDsExercise();
    if (!ex) return;
    if (ed) ed.value = ex.user_code || ex.starter_code || '';
    if (promptEl) promptEl.innerHTML = `<strong>题目要求：</strong>${escapeXml(ex.prompt || '')}`;
    const smpIn = (ex.sample_input || '').replace(/\n/g, ' ');
    const smpOut = (ex.expected_output || '').replace(/\n/g, ' ');
    if (sampleEl) sampleEl.textContent = `样例: ${shortLabel(smpIn, 20)} → ${shortLabel(smpOut, 22)}`;
    if (modePill) modePill.textContent = ex.mode === 'completion' ? '模式：核心填空补全' : '模式：独立实现';
    if (statusPill) {
      if (ex.completed || ex.last_status === 'PASS') {
        statusPill.className = 'ds-pill green'; statusPill.textContent = '已自测通过 ✓';
      } else if (ex.last_status === 'WA' || ex.last_status === 'CE') {
        statusPill.className = 'ds-pill amber'; statusPill.textContent = ex.last_status === 'CE' ? '存在编译错误' : '部分未通过';
      } else {
        statusPill.className = 'ds-pill amber'; statusPill.textContent = '待提交评测';
      }
    }
    if (stdinInp) stdinInp.value = smpIn;
    if (submitBtn) submitBtn.classList.remove('hidden');
  }
  updateDsIdeGutter();
  if (consoleEl) {
    consoleEl.innerHTML = '<div style="color:var(--text-muted);">点击「✓ 提交自测用例」或按 Ctrl+Enter 编译运行并查看结果。</div>';
  }
}

function syncDsIdeScroll() {
  const ed = document.getElementById('ds-ide-editor');
  const gut = document.getElementById('ds-ide-gutter');
  const hl = document.getElementById('ds-ide-hl');
  if (!ed) return;
  if (gut) gut.scrollTop = ed.scrollTop;
  if (hl) {
    hl.scrollTop = ed.scrollTop;
    hl.scrollLeft = ed.scrollLeft;
  }
}

function updateDsIdeGutter() {
  const ed = document.getElementById('ds-ide-editor');
  const gut = document.getElementById('ds-ide-gutter');
  const hl = document.getElementById('ds-ide-hl');
  if (!ed) return;
  if (gut) {
    const n = Math.max(1, ed.value.split('\n').length);
    let lines = '';
    for (let i = 1; i <= n; ++i) lines += i + '\n';
    gut.textContent = lines;
  }
  if (hl) {
    hl.innerHTML = formatCppHighlightOverlay(ed.value);
    hl.scrollTop = ed.scrollTop;
    hl.scrollLeft = ed.scrollLeft;
  }
}

function onDsEditorInput() {
  updateDsIdeGutter();
  saveDraftInMemory();
}

function handleDsEditorKeyDown(e) {
  if (e.key === 'Tab') {
    e.preventDefault();
    const el = e.target;
    const s = el.selectionStart, end = el.selectionEnd;
    el.value = el.value.slice(0, s) + '    ' + el.value.slice(end);
    el.selectionStart = el.selectionEnd = s + 4;
    onDsEditorInput();
    return;
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    runDsExercise(dsActiveExId !== 'free');
  }
}

function highlightCppLines(code) {
  const kws = new Set(['if','else','for','while','do','switch','case','default','break','continue','return','struct','class','using','namespace','const','static','explicit','sizeof','typedef','new','delete','true','false','nullptr','NULL','auto','public','private']);
  const tys = new Set(['int','long','double','float','char','bool','void','string','vector','queue','stack','deque','priority_queue','set','map','unordered_map','pair','Node','ListNode','Edge','bign','Fraction','BIT','DSU','SegTree','ull']);
  const fns = new Set(['main','scanf','printf','gets','puts','getchar','putchar','cin','cout','getline','sort','lower_bound','upper_bound','reverse','swap','min','max','memset','strlen','strcmp','strcpy','sscanf','sprintf','push_back','pop_back','push','pop','top','front','back','empty','size','begin','end','find','insert','erase','iota']);
  const lines = String(code || '').replace(/\r/g, '').split('\n');
  const highlightLine = (line) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) return `<span class="tok-pp">${escapeXml(line)}</span>`;
    let out = '', i = 0, n = line.length;
    while (i < n) {
      if (line[i] === '/' && line[i + 1] === '/') {
        out += `<span class="tok-cm">${escapeXml(line.slice(i))}</span>`;
        break;
      }
      if (line[i] === '"' || line[i] === "'") {
        const q = line[i]; let j = i + 1;
        while (j < n && (line[j] !== q || line[j - 1] === '\\')) ++j;
        if (j < n) ++j;
        out += `<span class="tok-st">${escapeXml(line.slice(i, j))}</span>`;
        i = j; continue;
      }
      if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]))) {
        let j = i;
        while (j < n && /[0-9xXa-fA-FlLuU.]/.test(line[j])) ++j;
        out += `<span class="tok-nm">${escapeXml(line.slice(i, j))}</span>`;
        i = j; continue;
      }
      if (/[A-Za-z_]/.test(line[i])) {
        let j = i;
        while (j < n && /[A-Za-z0-9_]/.test(line[j])) ++j;
        const w = line.slice(i, j);
        if (kws.has(w)) out += `<span class="tok-kw">${escapeXml(w)}</span>`;
        else if (tys.has(w)) out += `<span class="tok-ty">${escapeXml(w)}</span>`;
        else if (fns.has(w)) out += `<span class="tok-fn">${escapeXml(w)}</span>`;
        else out += escapeXml(w);
        i = j; continue;
      }
      out += escapeXml(line[i]);
      ++i;
    }
    return out;
  };
  return lines.map(highlightLine);
}

function formatCppCodeHtml(code) {
  return highlightCppLines(code).map((hl, idx) =>
    `<div class="ds-code-line"><span class="ds-code-ln">${idx + 1}</span><span class="ds-code-src">${hl || ' '}</span></div>`
  ).join('');
}

function formatCppHighlightOverlay(code) {
  return highlightCppLines(code).join('\n') + '\n ';
}

function copyDsTemplate() {
  const txt = (dsActiveLesson && dsActiveLesson.code_template) || '';
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
  showToast('已复制核心源码模板');
}

function loadDsTemplateToPractice() {
  const txt = (dsActiveLesson && dsActiveLesson.code_template) || '';
  if (!txt) return;
  dsFreeCode = txt;
  dsActiveExId = 'free';
  renderDsExerciseTabs();
  loadCurrentDsExerciseIntoIde();
  showToast('已将模板载入到「⚡ 自由演练」练习框');
}

function revealDsSolution() {
  const ex = getActiveDsExercise();
  if (!ex || !ex.solution_code) {
    showToast('当前处于自由演练模式，无固定标准解答');
    return;
  }
  ex.user_code = ex.solution_code;
  document.getElementById('ds-ide-editor').value = ex.solution_code;
  updateDsIdeGutter();
  showToast('已填入课程库标准参考解答，可直接点击提交自测验证');
}

function resetDsStarter() {
  if (dsActiveExId === 'free') {
    dsFreeCode = `#include <iostream>\nusing namespace std;\n\nint main() {\n    return 0;\n}\n`;
    document.getElementById('ds-ide-editor').value = dsFreeCode;
  } else {
    const ex = getActiveDsExercise();
    if (!ex) return;
    ex.user_code = ex.starter_code || '';
    document.getElementById('ds-ide-editor').value = ex.user_code;
  }
  updateDsIdeGutter();
  showToast('已重置为初始填空代码');
}

async function runDsExercise(runTests) {
  saveDraftInMemory();
  const consoleEl = document.getElementById('ds-ex-console');
  const ed = document.getElementById('ds-ide-editor');
  if (!ed || !consoleEl) return;

  const isFree = (dsActiveExId === 'free');
  const doTests = runTests && !isFree;
  const customInput = document.getElementById('ds-custom-stdin')?.value || '';
  consoleEl.innerHTML = '<div style="color:var(--blue);font-weight:600;">⏳ 正在调用本地 g++ -std=c++17 编译并执行...</div>';

  const res = await api('/api/ds/run', {
    method: 'POST',
    body: JSON.stringify({
      exercise_id: isFree ? '' : dsActiveExId,
      user_code: ed.value,
      custom_input: customInput.replace(/\\n/g, '\n'),
      run_tests: doTests
    })
  });

  if (!res.ok) {
    consoleEl.innerHTML = `<div style="color:#DC2626;white-space:pre-wrap;">${escapeXml(res.stderr || res.error || '运行请求失败')}</div>`;
    return;
  }

  if (!res.compiled) {
    consoleEl.innerHTML =
      `<div style="color:#DC2626;font-weight:700;">✕ 编译失败 (Compile Error · ${(res.compile_ms || 0).toFixed(0)}ms)</div>` +
      `<pre style="margin:2px 0 0 0;color:#DC2626;white-space:pre-wrap;font-size:10.5px;">${escapeXml(res.stderr || '')}</pre>`;
    const ex = getActiveDsExercise();
    if (ex) { ex.last_status = 'CE'; loadDsExerciseBadgeOnly(ex); }
    return;
  }

  if (doTests && Array.isArray(res.case_results) && res.case_results.length > 0) {
    let html = `<div style="display:flex;justify-content:space-between;font-weight:700;color:${res.all_passed ? 'var(--emerald)' : '#D97706'};">` +
      `<span>${res.all_passed ? '✓ 自测全部通过' : '⚠ 部分用例未通过'} (${res.passed_count} / ${res.total_count}) · g++ 编译 ${(res.compile_ms || 0).toFixed(0)}ms</span>` +
      `</div>`;
    res.case_results.forEach(tc => {
      const cls = tc.passed ? 'pass' : 'fail';
      const detail = tc.passed
        ? `输出: ${shortLabel(tc.actual || '', 36)} (${(tc.time_ms || 0).toFixed(1)}ms)`
        : `期望: ${shortLabel(tc.expected || '', 24)} | 实际: ${shortLabel(tc.actual || '', 24)}`;
      html += `<div class="ds-tc-row ${cls}"><span>[${tc.passed ? 'PASS' : 'FAIL'}] ${escapeXml(tc.label)}</span><span>${escapeXml(detail)}</span></div>`;
    });
    consoleEl.innerHTML = html;

    const ex = getActiveDsExercise();
    if (ex) {
      ex.completed = ex.completed || res.all_passed;
      ex.last_status = res.all_passed ? 'PASS' : 'WA';
      renderDsExerciseTabs();
      loadDsExerciseBadgeOnly(ex);
    }
    if (res.all_passed) {
      showToast('🎉 自测用例全部通过！进度已自动存入数据库');
      await loadDsCatalog(false);
    }
  } else {
    const outStr = res.stdout || '(程序正常退出，无标准输出)';
    consoleEl.innerHTML =
      `<div style="font-weight:700;color:var(--emerald);">▶ 编译运行成功 (编译 ${(res.compile_ms || 0).toFixed(0)}ms)</div>` +
      `<pre style="margin:2px 0 0 0;white-space:pre-wrap;color:var(--text-primary);font-size:11px;">${escapeXml(outStr)}</pre>` +
      (res.stderr ? `<pre style="margin:2px 0 0 0;color:#DC2626;white-space:pre-wrap;">${escapeXml(res.stderr)}</pre>` : '');
  }
}

function loadDsExerciseBadgeOnly(ex) {
  const statusPill = document.getElementById('ds-ex-status-pill');
  if (!statusPill || !ex) return;
  if (ex.completed || ex.last_status === 'PASS') {
    statusPill.className = 'ds-pill green'; statusPill.textContent = '已自测通过 ✓';
  } else if (ex.last_status === 'CE') {
    statusPill.className = 'ds-pill amber'; statusPill.textContent = '存在编译错误';
  } else if (ex.last_status === 'WA') {
    statusPill.className = 'ds-pill amber'; statusPill.textContent = '部分未通过';
  }
}

let dsFocusMode = 'split'; // 'split' | 'tutorial' | 'practice'

function toggleDsLeftPane() {
  const pane = document.getElementById('ds-left-pane');
  const btn = document.getElementById('btn-toggle-ds-left');
  if (!pane) return;
  const collapsed = pane.classList.toggle('pane-collapsed');
  if (btn) btn.textContent = collapsed ? '▶ 展开目录' : '◀ 收起目录';
}

function toggleDsFocus(mode) {
  const tut = document.getElementById('ds-tutorial-card');
  const prac = document.getElementById('ds-practice-card');
  const resizer = document.getElementById('ds-right-resizer');
  const bt = document.getElementById('btn-focus-tut');
  const bp = document.getElementById('btn-focus-prac');
  if (!tut || !prac) return;
  dsFocusMode = (dsFocusMode === mode) ? 'split' : mode;
  tut.style.flex = '';
  prac.style.flex = '';
  tut.classList.toggle('ds-panel-expanded', dsFocusMode === 'tutorial');
  tut.classList.toggle('ds-panel-hidden', dsFocusMode === 'practice');
  prac.classList.toggle('ds-panel-expanded', dsFocusMode === 'practice');
  prac.classList.toggle('ds-panel-hidden', dsFocusMode === 'tutorial');
  if (resizer) resizer.classList.toggle('hidden', dsFocusMode !== 'split');
  if (bt) bt.textContent = dsFocusMode === 'tutorial' ? '⊟ 恢复分屏' : '⤢ 展开教程';
  if (bp) bp.textContent = dsFocusMode === 'practice' ? '⊟ 恢复分屏' : '⤢ 放大练习';
}

function toggleDsCodeWrap() {
  const box = document.getElementById('ds-code-ref-box');
  const btn = document.getElementById('btn-ds-code-wrap');
  if (!box) return;
  const wrapped = box.classList.toggle('wrapped');
  if (btn) btn.textContent = wrapped ? '↩ 自动换行:开' : '↩ 自动换行:关';
}

function toggleDsIdeWrap() {
  const ed = document.getElementById('ds-ide-editor');
  const hl = document.getElementById('ds-ide-hl');
  const btn = document.getElementById('btn-ds-ide-wrap');
  if (!ed) return;
  const wrapped = ed.classList.toggle('wrapped');
  if (hl) hl.classList.toggle('wrapped', wrapped);
  if (btn) {
    btn.style.background = wrapped ? 'var(--bg-active)' : '';
    btn.style.color = wrapped ? 'var(--text-active)' : '';
  }
}

function initDsRightResizer() {
  const bar = document.getElementById('ds-right-resizer');
  const pane = document.querySelector('#view-ds .right-pane');
  const tut = document.getElementById('ds-tutorial-card');
  const prac = document.getElementById('ds-practice-card');
  if (!bar || !pane || !tut || !prac) return;
  bar.addEventListener('pointerdown', (e) => {
    if (dsFocusMode !== 'split') return;
    e.preventDefault();
    const rect = pane.getBoundingClientRect();
    const onMove = (ev) => {
      const y = ev.clientY - rect.top - 10;
      const avail = Math.max(400, rect.height - 28);
      const ratio = Math.max(0.24, Math.min(0.76, y / avail));
      tut.style.flex = `${ratio.toFixed(3)} 1 0`;
      prac.style.flex = `${(1 - ratio).toFixed(3)} 1 0`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
}

function stepDsViz(delta) {
  dsVizStep = (dsVizStep + delta + 4) % 4;
  renderDsViz();
}

function stopDsVizPlay() {
  if (dsVizTimer) { clearInterval(dsVizTimer); dsVizTimer = null; }
  const btn = document.getElementById('ds-viz-play-btn');
  if (btn) btn.textContent = '⏯ 自动演示';
}

function toggleDsVizPlay() {
  const btn = document.getElementById('ds-viz-play-btn');
  if (dsVizTimer) {
    stopDsVizPlay();
  } else {
    if (btn) btn.textContent = '⏸ 暂停';
    dsVizTimer = setInterval(() => {
      dsVizStep = (dsVizStep + 1) % 4;
      renderDsViz();
    }, 1250);
  }
}

function renderDsViz() {
  const svg = document.getElementById('ds-viz-svg');
  const titleEl = document.getElementById('ds-viz-title');
  const pillEl = document.getElementById('ds-viz-step-pill');
  const capEl = document.getElementById('ds-viz-caption');
  if (!svg) return;
  const lid = (dsActiveLesson && dsActiveLesson.id) || '';
  const vt = (dsActiveLesson && dsActiveLesson.viz_type) || 'linked_list';
  const vlabel = (dsActiveLesson && dsActiveLesson.viz_label) || '数据结构动画演练';
  if (titleEl) titleEl.textContent = '🎯 ' + vlabel;
  if (pillEl) pillEl.textContent = `Step ${dsVizStep + 1} / 4`;

  const defs = `<defs>
    <marker id="dsv-b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9 Z" fill="#2563EB"/></marker>
    <marker id="dsv-g" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9 Z" fill="#059669"/></marker>
    <marker id="dsv-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9 Z" fill="#64748B"/></marker>
    <marker id="dsv-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9 Z" fill="#D97706"/></marker>
  </defs>`;

  let body = '';
  let caption = '';

  if (lid === '5.6') {
    // 《算法笔记》5.6 bign 高精度大整数低位在前竖式进位动画
    const aD = [8, 6, 5, 0], bD = [7, 8, 4, 0], carries = [0, 1, 1, 1], sums = [5, 5, 0, 1];
    const xs = [130, 200, 270, 340];
    body += `<text x="36" y="42" font-size="11" font-weight="700" fill="#475569" font-family="Consolas">a.d[i]</text>`;
    body += `<text x="36" y="72" font-size="11" font-weight="700" fill="#475569" font-family="Consolas">b.d[i]</text>`;
    body += `<text x="36" y="108" font-size="11" font-weight="700" fill="#059669" font-family="Consolas">c.d[i]</text>`;
    for (let i = 0; i < 4; ++i) {
      const done = i <= dsVizStep;
      const cur = i === dsVizStep;
      const bg = cur ? '#EFF6FF' : (done ? '#ECFDF5' : '#FFFFFF');
      const st = cur ? '#2563EB' : (done ? '#059669' : '#CBD5E1');
      body += `<rect x="${xs[i]}" y="22" width="44" height="24" rx="5" fill="#F8FAFC" stroke="#CBD5E1"/>`;
      body += `<text x="${xs[i] + 22}" y="39" text-anchor="middle" font-size="12" font-weight="700" fill="#111827">${i < 3 ? aD[i] : '-'}</text>`;
      body += `<rect x="${xs[i]}" y="52" width="44" height="24" rx="5" fill="#F8FAFC" stroke="#CBD5E1"/>`;
      body += `<text x="${xs[i] + 22}" y="69" text-anchor="middle" font-size="12" font-weight="700" fill="#111827">${i < 3 ? bD[i] : '-'}</text>`;
      body += `<rect x="${xs[i]}" y="90" width="44" height="26" rx="6" fill="${bg}" stroke="${st}" stroke-width="${cur ? 2.2 : 1.4}"/>`;
      body += `<text x="${xs[i] + 22}" y="108" text-anchor="middle" font-size="13" font-weight="700" fill="${done ? '#111827' : '#94A3B8'}">${done ? sums[i] : '?'}</text>`;
      body += `<text x="${xs[i] + 22}" y="130" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">d[${i}]</text>`;
    }
    body += `<text x="415" y="42" font-size="10.5" fill="#64748B">(低位 d[0]=个位)</text>`;
    body += `<text x="415" y="72" font-size="10.5" font-weight="700" fill="#D97706">carry = ${carries[dsVizStep]}</text>`;
    body += `<text x="415" y="108" font-size="10.5" font-weight="700" fill="#059669">逆序输出: 1055</text>`;
    caption = `568 + 487 竖式第 ${dsVizStep} 位: ${aD[dsVizStep]} + ${bD[dsVizStep]} + 进位${carries[dsVizStep]} -> 写入 c.d[${dsVizStep}] = ${sums[dsVizStep]}`;
  } else if (lid === '2.7' || lid === '2.8') {
    const val = [10, 10, 25, 25][dsVizStep];
    const ptrLinked = dsVizStep >= 1;
    body += `<rect x="48" y="34" width="150" height="68" rx="10" fill="${dsVizStep >= 2 ? '#ECFDF5' : '#EFF6FF'}" stroke="#2563EB" stroke-width="2"/>`;
    body += `<text x="123" y="54" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563EB" font-family="Consolas">${lid === '2.8' ? 'Stu s' : 'int a'} (地址 0x7ff0)</text>`;
    body += `<text x="123" y="82" text-anchor="middle" font-size="18" font-weight="700" fill="#111827">${lid === '2.8' ? `score=${val}` : `a = ${val}`}</text>`;
    body += `<rect x="295" y="34" width="165" height="68" rx="10" fill="#FFFFFF" stroke="${ptrLinked ? '#059669' : '#94A3B8'}" stroke-width="2"/>`;
    body += `<text x="377" y="54" text-anchor="middle" font-size="10.5" font-weight="700" fill="#059669" font-family="Consolas">${lid === '2.8' ? 'Stu* p = &s' : 'int* p = &a'}</text>`;
    body += `<text x="377" y="82" text-anchor="middle" font-size="14" font-weight="700" fill="#111827" font-family="Consolas">${ptrLinked ? '0x7ff0' : 'nullptr'}</text>`;
    if (ptrLinked) {
      body += `<path d="M 295 68 L 204 68" stroke="#059669" stroke-width="2.2" marker-end="url(#dsv-g)"/>`;
      body += `<text x="250" y="58" text-anchor="middle" font-size="10" font-weight="700" fill="#059669" font-family="Consolas">${lid === '2.8' ? 'p->score' : '*p'}</text>`;
    }
    caption = dsVizStep === 0 ? '定义变量或结构体，分配栈内存' : (dsVizStep === 1 ? '指针 p 保存目标内存地址 &a' : '通过解引用 *p / p->score 直接修改原内存值！');
  } else if (lid === '2.5B' || lid === '3.6' || lid === '6.3') {
    const chars = ['P', 'A', 'T', 'I', 'T', 'A', 'P', '\\0'];
    const iPtr = Math.min(3, dsVizStep), jPtr = 6 - iPtr;
    chars.forEach((ch, idx) => {
      const x = 35 + idx * 56;
      const isNull = (ch === '\\0');
      const hit = (idx === iPtr || idx === jPtr);
      body += `<rect x="${x}" y="44" width="48" height="44" rx="7" fill="${isNull ? '#FEF2F2' : (hit ? '#EFF6FF' : '#FFFFFF')}" stroke="${isNull ? '#DC2626' : (hit ? '#2563EB' : '#94A3B8')}" stroke-width="${hit || isNull ? 2 : 1.4}"/>`;
      body += `<text x="${x + 24}" y="71" text-anchor="middle" font-size="13" font-weight="700" fill="${isNull ? '#DC2626' : '#111827'}" font-family="Consolas">${ch}</text>`;
      body += `<text x="${x + 24}" y="106" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">[${idx}]</text>`;
      if (idx === iPtr) body += `<text x="${x + 24}" y="28" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563EB" font-family="Consolas">L=${iPtr}</text>`;
      if (idx === jPtr && jPtr !== iPtr) body += `<text x="${x + 24}" y="28" text-anchor="middle" font-size="10.5" font-weight="700" fill="#059669" font-family="Consolas">R=${jPtr}</text>`;
    });
    caption = `C 字符串末尾必含 '\\0' (ASCII 0) 结束符 · 当前首尾比对 s[${iPtr}]=='${chars[iPtr]}' vs s[${jPtr}]=='${chars[jPtr]}'`;
  } else if (lid === '2.5A' || lid === '4.1' || lid === '4.6') {
    const frames = [[5, 1, 4, 2, 8], [1, 4, 2, 5, 8], [1, 2, 4, 5, 8], [1, 2, 4, 5, 8]];
    const arr = frames[dsVizStep];
    const sortedStart = 5 - dsVizStep - (dsVizStep === 3 ? 2 : 0);
    arr.forEach((v, idx) => {
      const x = 68 + idx * 78;
      const h = v * 9 + 14;
      const isDone = idx >= Math.max(0, 4 - dsVizStep);
      body += `<rect x="${x}" y="${108 - h}" width="52" height="${h}" rx="6" fill="${isDone ? '#ECFDF5' : '#EFF6FF'}" stroke="${isDone ? '#059669' : '#2563EB'}" stroke-width="1.8"/>`;
      body += `<text x="${x + 26}" y="${102 - h}" text-anchor="middle" font-size="12" font-weight="700" fill="#111827">${v}</text>`;
      body += `<text x="${x + 26}" y="124" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">a[${idx}]</text>`;
    });
    caption = `第 ${dsVizStep + 1} 轮排序推进：当前序列 [${arr.join(', ')}]（绿色区域已就位）`;
  } else if (lid === '5.4') {
    const nums = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    nums.forEach((v, idx) => {
      const x = 32 + idx * 50;
      const crossed2 = dsVizStep >= 1 && v > 2 && v % 2 === 0;
      const crossed3 = dsVizStep >= 2 && v > 3 && v % 3 === 0;
      const cross = crossed2 || crossed3;
      const prime = dsVizStep === 3 && !cross;
      body += `<rect x="${x}" y="44" width="42" height="42" rx="7" fill="${cross ? '#FEF2F2' : (prime ? '#ECFDF5' : '#EFF6FF')}" stroke="${cross ? '#DC2626' : (prime ? '#059669' : '#2563EB')}" stroke-width="1.7"/>`;
      body += `<text x="${x + 21}" y="70" text-anchor="middle" font-size="13" font-weight="700" fill="${cross ? '#9CA3AF' : '#111827'}">${v}</text>`;
      if (cross) body += `<line x1="${x + 6}" y1="80" x2="${x + 36}" y2="50" stroke="#DC2626" stroke-width="2"/>`;
    });
    caption = dsVizStep === 0 ? '初始化 2..10 全部待筛' : (dsVizStep === 1 ? '素数 2 筛除所有偶数倍 (4,6,8,10)' : (dsVizStep === 2 ? '素数 3 筛除 9' : '剩余绿色全部为素数 [2, 3, 5, 7]'));
  } else if (lid === '5.1' || lid === '5.3' || lid === '5.7') {
    const pairs = [['48, 18', '48%18=12'], ['18, 12', '18%12=6'], ['12, 6', '12%6=0'], ['gcd=6', '终止!']];
    pairs.forEach((p, idx) => {
      const x = 22 + idx * 122;
      const act = idx === dsVizStep;
      const done = idx < dsVizStep;
      body += `<rect x="${x}" y="42" width="96" height="48" rx="8" fill="${act ? '#EFF6FF' : (done ? '#ECFDF5' : '#FFFFFF')}" stroke="${act ? '#2563EB' : (done ? '#059669' : '#CBD5E1')}" stroke-width="${act ? 2.2 : 1.5}"/>`;
      body += `<text x="${x + 48}" y="64" text-anchor="middle" font-size="12" font-weight="700" fill="#111827" font-family="Consolas">${p[0]}</text>`;
      body += `<text x="${x + 48}" y="81" text-anchor="middle" font-size="9.5" fill="#64748B">${p[1]}</text>`;
      if (idx > 0) body += `<path d="M ${x - 24} 66 L ${x - 4} 66" stroke="#2563EB" stroke-width="1.8" marker-end="url(#dsv-b)"/>`;
    });
    caption = `欧几里得辗转相除 Step ${dsVizStep + 1}: ${pairs[dsVizStep][0]} (${pairs[dsVizStep][1]})`;
  } else if (lid === '0.3' || lid === '3.3' || lid === '8.2') {
    const dists = [0, 1, 2, 1, 1, 9, 3, 2, 2, 3, 4, 3];
    for (let r = 0; r < 3; ++r) {
      for (let c = 0; c < 4; ++c) {
        const x = 148 + c * 54, y = 16 + r * 38;
        const d = dists[r * 4 + c];
        const isWall = d === 9;
        const vis = !isWall && d <= dsVizStep;
        body += `<rect x="${x}" y="${y}" width="48" height="33" rx="6" fill="${isWall ? '#334155' : (vis ? '#EFF6FF' : '#FFFFFF')}" stroke="${vis ? '#2563EB' : '#CBD5E1'}" stroke-width="1.6"/>`;
        body += `<text x="${x + 24}" y="${y + 21}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${isWall ? '#FFFFFF' : (vis ? '#1D4ED8' : '#94A3B8')}">${isWall ? '#' : (vis ? (lid === '8.2' ? `d=${d}` : '✓') : '.')}</text>`;
      }
    }
    caption = `二维网格逐层扩展 / 模拟扫描（当前扩散到第 ${dsVizStep} 层）`;
  } else if (lid === '7.3B') {
    const rows = [
      { addr: '00001', d: 10, nx: '22222' },
      { addr: '22222', d: 20, nx: '12345' },
      { addr: '12345', d: 30, nx: '-1' },
      { addr: '99999', d: -5, nx: '废点' }
    ];
    rows.forEach((r, idx) => {
      const x = 22 + idx * 120;
      const valid = idx < 3;
      const cur = idx === dsVizStep;
      body += `<rect x="${x}" y="38" width="102" height="62" rx="8" fill="${!valid ? '#FEF2F2' : (cur ? '#EFF6FF' : '#FFFFFF')}" stroke="${!valid ? '#DC2626' : (cur ? '#2563EB' : '#64748B')}" stroke-width="${cur ? 2.2 : 1.5}"/>`;
      body += `<text x="${x + 51}" y="55" text-anchor="middle" font-size="10" font-weight="700" fill="#2563EB" font-family="Consolas">nodes[${r.addr}]</text>`;
      body += `<text x="${x + 51}" y="73" text-anchor="middle" font-size="12" font-weight="700" fill="#111827">data=${r.d}</text>`;
      body += `<text x="${x + 51}" y="90" text-anchor="middle" font-size="10" fill="${valid ? '#059669' : '#DC2626'}" font-family="Consolas">next=${r.nx}</text>`;
      if (idx < 2) body += `<path d="M ${x + 104} 69 L ${x + 117} 69" stroke="#2563EB" stroke-width="1.8" marker-end="url(#dsv-b)"/>`;
    });
    caption = `静态链表数组下标即地址：先沿 head 标出有效节点，剔除废点 [99999] 后再 sort`;
  } else if (vt === 'linked_list') {
    const xs = [90, 196, 302, 408];
    const reversedN = dsVizStep + 1;
    caption = `已反转 ${reversedN}/4 节点 · curr 指向后继并翻转 next`;
    body += `<text x="20" y="75" font-size="11" font-weight="700" fill="#6B7280" font-family="Consolas">NULL</text>`;
    for (let i = 0; i < 4; ++i) {
      const done = i < dsVizStep;
      const cur = i === dsVizStep;
      const st = done ? '#059669' : (cur ? '#2563EB' : '#94A3B8');
      const bg = done ? '#ECFDF5' : (cur ? '#EFF6FF' : '#FFFFFF');
      body += `<rect x="${xs[i]}" y="53" width="62" height="32" rx="7" fill="${bg}" stroke="${st}" stroke-width="${cur ? 2.2 : 1.6}"/>`;
      body += `<line x1="${xs[i] + 40}" y1="53" x2="${xs[i] + 40}" y2="85" stroke="${st}" stroke-width="1"/>`;
      body += `<text x="${xs[i] + 20}" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="#111827">${i + 1}</text>`;
      body += `<circle cx="${xs[i] + 51}" cy="69" r="3" fill="${st}"/>`;
      if (i <= dsVizStep) {
        if (i === 0) body += `<path d="M ${xs[0]} 69 L 54 69" stroke="#059669" stroke-width="2" marker-end="url(#dsv-g)"/>`;
        else body += `<path d="M ${xs[i] + 51} 85 C ${xs[i] + 30} 114, ${xs[i - 1] + 55} 114, ${xs[i - 1] + 58} 82" fill="none" stroke="#2563EB" stroke-width="1.8" stroke-dasharray="4 2.5" marker-end="url(#dsv-b)"/>`;
      } else if (i > 0) {
        body += `<path d="M ${xs[i - 1] + 54} 69 L ${xs[i] - 4} 69" stroke="#64748B" stroke-width="1.7" marker-end="url(#dsv-m)"/>`;
      }
      if (cur) {
        body += `<text x="${xs[i] + 31}" y="22" text-anchor="middle" font-size="11" font-weight="700" fill="#2563EB" font-family="Consolas">curr</text>`;
        body += `<path d="M ${xs[i] + 31} 28 L ${xs[i] + 31} 49" stroke="#2563EB" stroke-width="1.6" marker-end="url(#dsv-b)"/>`;
      } else if (i === dsVizStep - 1) {
        body += `<text x="${xs[i] + 31}" y="22" text-anchor="middle" font-size="11" font-weight="700" fill="#059669" font-family="Consolas">prev</text>`;
        body += `<path d="M ${xs[i] + 31} 28 L ${xs[i] + 31} 49" stroke="#059669" stroke-width="1.6" marker-end="url(#dsv-g)"/>`;
      }
    }
    body += `<text x="488" y="74" font-size="10.5" fill="#6B7280" font-family="Consolas">NULL</text>`;
  } else if (vt === 'stack' || lid === '3.5') {
    const stackFrames = lid === '3.5' ? ['余数 3', '余数 0', '余数 1', '余数 1'] : ['frame 1', 'frame 2', 'op(+)', 'val 15'];
    const curArr = stackFrames.slice(0, dsVizStep + 1);
    body += `<path d="M 195 16 L 195 122 L 315 122 L 315 16" fill="none" stroke="#64748B" stroke-width="2.5"/>`;
    curArr.forEach((lbl, idx) => {
      const y = 94 - idx * 24;
      const isTop = idx === curArr.length - 1;
      body += `<rect x="203" y="${y}" width="104" height="20" rx="5" fill="${isTop ? '#EFF6FF' : '#ECFDF5'}" stroke="${isTop ? '#2563EB' : '#059669'}" stroke-width="1.6"/>`;
      body += `<text x="255" y="${y + 14}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${lbl}</text>`;
      if (isTop) {
        body += `<text x="355" y="${y + 14}" font-size="10.5" font-weight="700" fill="#2563EB" font-family="Consolas">← top (${idx})</text>`;
      }
    });
    caption = lid === '3.5'
      ? `除基取余低位依次入栈，出栈即得高位到低位正序结果`
      : `LIFO 后进先出栈：top = ${curArr.length - 1}，当前栈顶 [${curArr[curArr.length - 1]}]`;
  } else if (vt === 'queue') {
    if (lid === '9.8') {
      const steps = [['1', '2', '2', '3', '6'], ['3*', '2', '3', '6'], ['5*', '3', '6'], ['8*', '6']];
      const arr = steps[dsVizStep];
      arr.forEach((v, idx) => {
        const x = 68 + idx * 82;
        const merge = idx < 2 && dsVizStep < 3;
        body += `<circle cx="${x + 24}" cy="66" r="21" fill="${merge ? '#EFF6FF' : '#ECFDF5'}" stroke="${merge ? '#2563EB' : '#059669'}" stroke-width="2"/>`;
        body += `<text x="${x + 24}" y="71" text-anchor="middle" font-size="13" font-weight="700" fill="#111827">${v}</text>`;
      });
      caption = `哈夫曼树每次挑最小两堆合并累加进 WPL`;
    } else {
      const vals = [1, 3, -1, 5, 3, 6];
      const startX = 76;
      vals.forEach((v, i) => {
        const x = startX + i * 60;
        const inWin = (i >= dsVizStep && i <= Math.min(5, dsVizStep + 2));
        const isMax = (i === Math.max(dsVizStep, Math.min(5, dsVizStep + 2) - (dsVizStep === 0 ? 1 : 0)));
        body += `<rect x="${x}" y="44" width="52" height="42" rx="8" fill="${isMax ? '#EFF6FF' : (inWin ? '#ECFDF5' : '#FFFFFF')}" stroke="${isMax ? '#2563EB' : (inWin ? '#059669' : '#CBD5E1')}" stroke-width="${isMax ? 2.2 : 1.5}"/>`;
        body += `<text x="${x + 26}" y="70" text-anchor="middle" font-size="13" font-weight="700" fill="#111827">${v}</text>`;
        body += `<text x="${x + 26}" y="102" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">[${i}]</text>`;
      });
      caption = `单调队列 / FIFO 窗口 [${dsVizStep} .. ${Math.min(5, dsVizStep + 2)}]`;
    }
  } else if (vt === 'bsearch' || lid === '3.2') {
    const vals = [2, 5, 8, 12, 16, 23, 38];
    const states = [[0, 3, 6], [4, 5, 6], [5, 5, 5], [5, 5, 5]];
    const [L, M, R] = states[dsVizStep];
    vals.forEach((v, i) => {
      const x = 42 + i * 62;
      const inRng = (i >= L && i <= R);
      const isMid = (i === M);
      body += `<rect x="${x}" y="44" width="54" height="40" rx="7" fill="${isMid ? '#EFF6FF' : (inRng ? '#F8FAFC' : '#F1F5F9')}" stroke="${isMid ? '#2563EB' : (inRng ? '#059669' : '#CBD5E1')}" stroke-width="${isMid ? 2.2 : 1.4}"/>`;
      body += `<text x="${x + 27}" y="69" text-anchor="middle" font-size="13" font-weight="700" fill="${inRng ? '#111827' : '#94A3B8'}">${v}</text>`;
      body += `<text x="${x + 27}" y="100" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">[${i}]</text>`;
      if (i === M) body += `<text x="${x + 27}" y="28" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563EB" font-family="Consolas">mid=${M}</text>`;
    });
    caption = `二分查找目标 23: 搜索区间 [L=${L}, R=${R}], mid=${M} (a[mid]=${vals[M]})`;
  } else if (vt === 'tree' || vt === 'bst') {
    const nodes = lid === '9.7'
      ? [{ x: 255, y: 26, v: '90' }, { x: 165, y: 74, v: '70' }, { x: 345, y: 74, v: '80' }, { x: 115, y: 120, v: '30' }, { x: 215, y: 120, v: '40' }, { x: 395, y: 120, v: '50' }]
      : [
          { x: 255, y: 26, v: vt === 'bst' ? '70' : 'A' },
          { x: 165, y: 74, v: vt === 'bst' ? '61' : 'B' },
          { x: 345, y: 74, v: vt === 'bst' ? '88' : 'C' },
          { x: 115, y: 120, v: vt === 'bst' ? '12' : 'D' },
          { x: 215, y: 120, v: vt === 'bst' ? '65' : 'E' },
          { x: 395, y: 120, v: vt === 'bst' ? '96' : 'F' }
        ];
    const edges = [[0,1],[0,2],[1,3],[1,4],[2,5]];
    const order = [0, 1, 3, 2];
    const active = order[dsVizStep];
    edges.forEach(([a, b]) => {
      body += `<line x1="${nodes[a].x}" y1="${nodes[a].y}" x2="${nodes[b].x}" y2="${nodes[b].y}" stroke="#CBD5E1" stroke-width="2"/>`;
    });
    nodes.forEach((n, i) => {
      const hit = i === active;
      body += `<circle cx="${n.x}" cy="${n.y}" r="16" fill="${hit ? '#2563EB' : '#FFFFFF'}" stroke="${hit ? '#1D4ED8' : '#64748B'}" stroke-width="2"/>`;
      body += `<text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${hit ? '#FFFFFF' : '#111827'}">${n.v}</text>`;
      if (lid === '9.7') body += `<text x="${n.x + 22}" y="${n.y - 6}" font-size="9" font-weight="700" fill="#059669" font-family="Consolas">[${i + 1}]</text>`;
    });
    caption = lid === '9.7'
      ? `大顶堆数组下标 [i] -> 左子[2i], 右子[2i+1]`
      : `当前访问节点 ${nodes[active].v} · 树递归 / 平衡调整轨迹`;
  } else if (vt === 'graph') {
    const gnodes = [
      { x: 95, y: 70, id: '1', d: [0,0,0,0] },
      { x: 225, y: 30, id: '2', d: ['∞',2,2,2] },
      { x: 225, y: 112, id: '3', d: ['∞',5,3,3] },
      { x: 390, y: 70, id: '4', d: ['∞','∞',8,5] }
    ];
    const gedges = [[0,1,'2'],[0,2,'5'],[1,2,'1'],[1,3,'6'],[2,3,'2']];
    gedges.forEach(([a, b, w]) => {
      const na = gnodes[a], nb = gnodes[b];
      const act = (dsVizStep === 1 && a === 0) || (dsVizStep === 2 && a === 1) || (dsVizStep === 3 && a === 2);
      body += `<line x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" stroke="${act ? '#2563EB' : '#CBD5E1'}" stroke-width="${act ? 2.4 : 1.6}" marker-end="${act ? 'url(#dsv-b)' : 'url(#dsv-m)'}"/>`;
      body += `<rect x="${(na.x+nb.x)/2-10}" y="${(na.y+nb.y)/2-9}" width="20" height="16" rx="4" fill="#FFFFFF" stroke="#E2E8F0"/>`;
      body += `<text x="${(na.x+nb.x)/2}" y="${(na.y+nb.y)/2+3}" text-anchor="middle" font-size="10" font-weight="700" fill="#475569">${w}</text>`;
    });
    gnodes.forEach((n, i) => {
      const done = i <= dsVizStep;
      body += `<circle cx="${n.x}" cy="${n.y}" r="18" fill="${done ? '#EFF6FF' : '#FFFFFF'}" stroke="${done ? '#2563EB' : '#94A3B8'}" stroke-width="2"/>`;
      body += `<text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#111827">${n.id}</text>`;
      body += `<text x="${n.x}" y="${n.y + 30}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#059669" font-family="Consolas">d=${n.d[dsVizStep]}</text>`;
    });
    caption = `图算法第 ${dsVizStep + 1} 轮松弛/推进：dist = [0, ${gnodes[1].d[dsVizStep]}, ${gnodes[2].d[dsVizStep]}, ${gnodes[3].d[dsVizStep]}]`;
  } else if (vt === 'dsu') {
    const sets = dsVizStep < 2
      ? [[1,2],[3],[4,5]]
      : (dsVizStep === 2 ? [[1,2,3],[4,5]] : [[1,2,3,4,5]]);
    let xcur = 50;
    sets.forEach((grp) => {
      const gw = Math.max(80, grp.length * 42 + 24);
      body += `<rect x="${xcur}" y="26" width="${gw}" height="88" rx="12" fill="rgba(37,99,235,0.05)" stroke="#2563EB" stroke-dasharray="4 3"/>`;
      grp.forEach((v, vi) => {
        const cx = xcur + 28 + vi * 42;
        const isRoot = (vi === 0);
        body += `<circle cx="${cx}" cy="70" r="15" fill="${isRoot ? '#2563EB' : '#FFFFFF'}" stroke="#2563EB" stroke-width="1.8"/>`;
        body += `<text x="${cx}" y="74" text-anchor="middle" font-size="12" font-weight="700" fill="${isRoot ? '#FFFFFF' : '#111827'}">${v}</text>`;
      });
      xcur += gw + 18;
    });
    caption = `当前连通块个数 = ${sets.length} · 并查集路径压缩直连根节点`;
  } else if (vt === 'dp') {
    const vals = [0, 3, 5, 8, 10, 14];
    const focus = dsVizStep + 1;
    vals.forEach((v, i) => {
      const x = 44 + i * 74;
      const done = i <= focus;
      const cur = i === focus;
      body += `<rect x="${x}" y="48" width="58" height="42" rx="8" fill="${cur ? '#EFF6FF' : (done ? '#ECFDF5' : '#FFFFFF')}" stroke="${cur ? '#2563EB' : (done ? '#059669' : '#CBD5E1')}" stroke-width="${cur ? 2.2 : 1.5}"/>`;
      body += `<text x="${x + 29}" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="${done ? '#111827' : '#94A3B8'}">${done ? v : '?'}</text>`;
      body += `<text x="${x + 29}" y="108" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">dp[${i}]</text>`;
      if (cur && i > 0) {
        body += `<path d="M ${x - 45} 48 C ${x - 30} 20, ${x + 15} 20, ${x + 29} 44" fill="none" stroke="#2563EB" stroke-width="1.8" marker-end="url(#dsv-b)"/>`;
      }
    });
    caption = `无后效性递推转移：由已有前驱状态推出 dp[${focus}] = ${vals[focus]}`;
  } else if (vt === 'kmp') {
    const txt = 'abababa', pat = 'aba';
    const shift = Math.min(4, dsVizStep * 2);
    for (let i = 0; i < txt.length; ++i) {
      const x = 62 + i * 54;
      body += `<rect x="${x}" y="22" width="44" height="34" rx="6" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.5"/>`;
      body += `<text x="${x + 22}" y="44" text-anchor="middle" font-size="14" font-weight="700" fill="#111827" font-family="Consolas">${txt[i]}</text>`;
    }
    for (let j = 0; j < pat.length; ++j) {
      const x = 62 + (shift + j) * 54;
      if (x + 44 <= 500) {
        body += `<rect x="${x}" y="76" width="44" height="34" rx="6" fill="#EFF6FF" stroke="#2563EB" stroke-width="2"/>`;
        body += `<text x="${x + 22}" y="98" text-anchor="middle" font-size="14" font-weight="700" fill="#1D4ED8" font-family="Consolas">${pat[j]}</text>`;
      }
    }
    caption = `主串指针 i 不回退，模式串滑至偏移 ${shift} 处对齐匹配`;
  } else if (vt === 'bit') {
    if (lid === '4.2') {
      const bkts = [1, 2, 0, 3, 1, 0];
      bkts.forEach((cnt, i) => {
        const x = 62 + i * 68;
        const act = i === (dsVizStep % 5);
        body += `<rect x="${x}" y="44" width="52" height="42" rx="8" fill="${act ? '#EFF6FF' : '#ECFDF5'}" stroke="${act ? '#2563EB' : '#059669'}" stroke-width="${act ? 2.2 : 1.5}"/>`;
        body += `<text x="${x + 26}" y="70" text-anchor="middle" font-size="13" font-weight="700" fill="#111827">${cnt}</text>`;
        body += `<text x="${x + 26}" y="102" text-anchor="middle" font-size="9.5" fill="#64748B" font-family="Consolas">h[${i}]</text>`;
      });
      caption = `散列表下标即关键码：O(1) 计数统计与直接寻址`;
    } else {
      const spans = [1, 2, 1, 4, 1, 2, 1, 8];
      const highlightIdx = [0, 1, 3, 7][dsVizStep];
      spans.forEach((len, i) => {
        const w = len * 48 - 4;
        const x = 32 + (i + 1 - len) * 56;
        const act = i === highlightIdx;
        const y = 104 - Math.log2(len) * 26;
        body += `<rect x="${x}" y="${y}" width="${Math.min(440, len * 54 - 6)}" height="20" rx="5" fill="${act ? '#EFF6FF' : '#F8FAFC'}" stroke="${act ? '#2563EB' : '#94A3B8'}" stroke-width="${act ? 2.2 : 1.3}"/>`;
        body += `<text x="${x + Math.min(440, len * 54 - 6)/2}" y="${y + 14}" text-anchor="middle" font-size="10" font-weight="700" fill="${act ? '#1D4ED8' : '#475569'}" font-family="Consolas">c[${i + 1}]</text>`;
      });
      caption = `lowbit(x)=x&-x 树状区间覆盖：c[${highlightIdx + 1}] 管辖 ${spans[highlightIdx]} 项`;
    }
  } else if (vt === 'two_ptr') {
    if (lid === '6.1') {
      const cap = [1, 2, 4, 4][dsVizStep];
      const len = dsVizStep + 1;
      for (let i = 0; i < cap; ++i) {
        const x = 70 + i * 95;
        const filled = i < len;
        body += `<rect x="${x}" y="44" width="78" height="44" rx="8" fill="${filled ? '#EFF6FF' : '#F8FAFC'}" stroke="${filled ? '#2563EB' : '#CBD5E1'}" stroke-dasharray="${filled ? '' : '4 3'}" stroke-width="1.8"/>`;
        body += `<text x="${x + 39}" y="71" text-anchor="middle" font-size="12.5" font-weight="700" fill="${filled ? '#111827' : '#94A3B8'}">${filled ? (i + 1) * 10 : '空闲'}</text>`;
      }
      caption = `vector 动态扩容：size=${len}, capacity=${cap}（满则倍增搬迁）`;
    } else {
      const vals = [2, 5, 7, 10, 13, 18];
      const L = dsVizStep < 2 ? dsVizStep : 1;
      const R = 5 - Math.max(0, dsVizStep - 1);
      vals.forEach((v, i) => {
        const x = 58 + i * 66;
        const isL = i === L, isR = i === R;
        body += `<rect x="${x}" y="44" width="52" height="42" rx="8" fill="${isL || isR ? '#EFF6FF' : '#FFFFFF'}" stroke="${isL ? '#2563EB' : (isR ? '#059669' : '#CBD5E1')}" stroke-width="${isL || isR ? 2.2 : 1.4}"/>`;
        body += `<text x="${x + 26}" y="70" text-anchor="middle" font-size="13" font-weight="700" fill="#111827">${v}</text>`;
        if (isL) body += `<text x="${x + 26}" y="28" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563EB" font-family="Consolas">L</text>`;
        if (isR) body += `<text x="${x + 26}" y="106" text-anchor="middle" font-size="10.5" font-weight="700" fill="#059669" font-family="Consolas">R</text>`;
      });
      caption = `双指针协同推进：L=${L}, R=${R}（有序收拢 / 线性扫描）`;
    }
  } else {
    // 复杂度与通用C程序执行流对比
    const bars = [
      { lbl: 'O(1)/O(log n)', w: 70, c: '#059669', maxN: '10^9' },
      { lbl: 'O(n) 线性', w: 145, c: '#2563EB', maxN: '10^7' },
      { lbl: 'O(n log n)', w: 225, c: '#7C3AED', maxN: '10^5' },
      { lbl: 'O(n^2) 双循环', w: 320, c: '#D97706', maxN: '3000' }
    ];
    bars.forEach((b, idx) => {
      const y = 14 + idx * 30;
      const act = idx === dsVizStep;
      body += `<text x="16" y="${y + 16}" font-size="10.5" font-weight="700" fill="${act ? b.c : '#475569'}" font-family="Consolas">${b.lbl}</text>`;
      body += `<rect x="118" y="${y + 3}" width="${b.w}" height="18" rx="5" fill="${b.c}" opacity="${act ? '1' : '0.32'}"/>`;
      body += `<text x="${126 + b.w}" y="${y + 16}" font-size="10" font-weight="700" fill="#475569">n ≤ ${b.maxN}</text>`;
    });
    caption = `复杂度预算规则（1s ≈ 10^8 次运算）· 当前聚焦 ${bars[dsVizStep].lbl}`;
  }

  svg.innerHTML = defs + body;
  if (capEl) capEl.textContent = caption;
}

