// ============================================================================
// 初始化与窗口生命周期心跳
// ============================================================================
window.addEventListener('DOMContentLoaded', async () => {
  initDsRightResizer();
  bindCubeStageGestures();
  render3x3Cube();
  focusLetter('I', false);
  switchEditorMode('word');
  const rdBox = document.getElementById('reading-reader-box');
  if (rdBox) {
    rdBox.addEventListener('click', e => {
      const pop = document.getElementById('rd-mini-popup');
      if (pop && !pop.contains(e.target) && (!e.target.classList || (!e.target.classList.contains('rd-word') && !e.target.classList.contains('rd-highlight')))) {
        closeReadingMiniPopup();
      }
    });
  }

  try {
    const st = await api('/api/state');
    if (st.ok) {
      appState = st;
      recordVaultTreeSnapshot(st.tree);
      const params = new URLSearchParams(window.location.search);
      const qTab = params.get('tab');
      const initTab = (qTab && ['english', 'knowledge', 'ds', 'study', 'tools'].includes(qTab))
        ? qTab : (st.active_tab || 'english');
      applyTheme(st.theme || 'white', false);
      switchTab(initTab, false);
      updateVaultLabels(st.vault_path || '');
      renderVaultTree();
      if (typeof st.dict_total === 'number') {
        document.getElementById('dict-total-badge').textContent = `SQLite3 词库 (${st.dict_total} 词)`;
        wordPager.total = st.dict_total;
      }
      if (initTab === 'ds') {
        await ensureDsLoaded();
        const qLes = params.get('lesson');
        if (qLes) await selectDsLesson(qLes);
      }
      if (initTab === 'study') {
        await ensureStudyLoaded();
        const qBook = params.get('book');
        const qChap = params.get('chapter');
        if (qBook) studyBankBookId = qBook;
        if (qChap) studyBankChapId = qChap;
        const qSub = params.get('sub');
        if (qSub && ['dashboard', 'bank', 'solver', 'templates', 'mock'].includes(qSub)) switchStudySub(qSub);
        const qProb = params.get('problem');
        if (qProb) await openStudyProblem(qProb);
      }
      await runWordQuery('', 1);
      await autoOpenFirstDoc();
    }
  } catch (e) {
    applyTheme('white', false);
    switchTab('english', false);
  }

  window.addEventListener('resize', fitWordSheetScale);
  window.addEventListener('focus', () => { checkVaultDiskNow(true); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkVaultDiskNow(true);
  });

  setInterval(() => {
    fetch('/api/window-ping', { method: 'POST' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d && d.ok && d.vault_sig) {
          handleVaultWatchSignal(d.vault_sig, d.root_exists, true);
        }
      })
      .catch(() => {});
  }, 1500);
});

window.addEventListener('beforeunload', () => {
  if (navigator.sendBeacon) {
    navigator.sendBeacon('/api/shutdown', '{}');
  }
});
