(() => {
  'use strict';

  const CFG = window.SCIMODEL_CONFIG || {};
  const I18N = window.SCIMODEL_I18N;
  const T = (key, ...args) => I18N.t(key, ...args);
  const $ = id => document.getElementById(id);
  const DRAFT_KEY = 'scimodel_submit_draft_v1';
  const DOMAINS = ['生命科学', '物理与天文', '化学与材料', '信息与计算', '地球与气候', '能源与工程', '数学'];

  function currentLang() {
    return I18N.getLang();
  }

  function defaultForm() {
    return {
      discipline: '生命科学',
      node_id: 'LF-BIO-08',
      title: '',
      scope: '',
      scientific_value: '',
      m1_ok: false,
      code_license: 'Apache-2.0',
      data_license: '',
      leakage_control: '',
      manifest_sha256: '',
      m2_ok: false,
      io_spec: '',
      primary_metric: '',
      secondary_metrics: '',
      harbor_version: 'Harbor >= 0.25.0',
      hardware: 'CPU 8核 / 内存 32GB / 超时 30 min / 强制断网 --network=none',
      oracle_expectation: '标准真值解应达到满分或已知理论上限',
      noop_expectation: '空提交或常数输出得分应接近随机基线/0',
      m3_ok: false,
      dockerfile: 'FROM python:3.11-slim\nWORKDIR /workspace\n# 安装确定性科学计算依赖\n',
      eval_script: '#!/usr/bin/env python3\n# 读取预测输出与 /eval_ground_truth 计算主次指标\n',
      data_url: '',
      submitter: '',
      invite_code: '',
      m4_ok: false
    };
  }

  function loadDraft() {
    const base = defaultForm();
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        const merged = { ...base, ...saved };
        merged.invite_code = ''; // Never persist invite tokens in localStorage
        return merged;
      }
    } catch (_) {
      // ignore storage errors
    }
    return base;
  }

  function saveDraft() {
    try {
      const toSave = { ...STATE.form, invite_code: '' };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(toSave));
    } catch (_) {
      // ignore quota/private mode errors
    }
  }

  const STATE = {
    nodes: [],
    submissions: [],
    view: 'atlas', // atlas | reviews | detail | submit | guide
    activeTaskId: null,
    pendingFocusNodeId: null,
    selectedAtlasNode: null,
    atlasReady: false,
    filterDom: 'all',
    filterStatus: 'all',
    hideDemo: false,
    searchQ: '',
    wizardStep: 1,
    form: loadDraft()
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isSafeGithubUrl(url) {
    return typeof url === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/.test(url.trim());
  }

  function isSafeApiUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return false;
    const u = url.trim();
    return /^https:\/\//i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u);
  }

  function isRepoConfigured() {
    return Boolean(CFG.repoOwner && CFG.repoName && !String(CFG.repoOwner).includes('YOUR_GITHUB'));
  }

  function repoBaseUrl() {
    return `https://github.com/${CFG.repoOwner}/${CFG.repoName}`;
  }

  function currentTheme() {
    return document.body.classList.contains('light') ? 'light' : 'dark';
  }

  async function copyText(text, btn, doneLabel) {
    const label = doneLabel || T('copied');
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = label;
      setTimeout(() => { btn.textContent = orig; }, 1600);
    }
  }

  async function computeSha256Hex(text) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error(T('noWebCrypto'));
    }
    const buf = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Lazy-load fallback_bundle.js ONLY when fetch fails (e.g., local file:// preview)
  function loadFallbackScript() {
    return new Promise(resolve => {
      if (window.__SCIMODEL_FALLBACK__) { resolve(window.__SCIMODEL_FALLBACK__); return; }
      const s = document.createElement('script');
      s.src = './data/fallback_bundle.js';
      s.onload = () => resolve(window.__SCIMODEL_FALLBACK__ || { nodes: [], submissions: { items: [] } });
      s.onerror = () => resolve({ nodes: [], submissions: { items: [] } });
      document.head.appendChild(s);
    });
  }

  async function loadData() {
    const isEn = currentLang() === 'en';
    const nodesUrl = isEn ? './data/atlas_nodes_index_en.json' : './data/atlas_nodes_index.json';
    const subsUrl = isEn ? './data/submissions_en.json' : './data/submissions.json';
    if (window.location.protocol !== 'file:') {
      try {
        const [rNodes, rSubs] = await Promise.all([
          fetch(nodesUrl, { cache: 'no-cache' }),
          fetch(subsUrl, { cache: 'no-cache' })
        ]);
        if (rNodes.ok && rSubs.ok) {
          STATE.nodes = await rNodes.json();
          const subData = await rSubs.json();
          STATE.submissions = subData.items || [];
          return;
        }
      } catch (_) {
        // fallback below
      }
    }
    const fb = await loadFallbackScript();
    STATE.nodes = (isEn && fb.nodes_en) ? fb.nodes_en : (fb.nodes || []);
    STATE.submissions = (isEn && fb.submissions_en && fb.submissions_en.items)
      ? fb.submissions_en.items
      : ((fb.submissions && fb.submissions.items) || []);
  }

  // ==================== Atlas iframe postMessage Bridge ====================
  function postToAtlas(payload) {
    const frame = $('atlasFrame');
    if (!frame || !frame.contentWindow) return;
    const targetOrigin = window.location.origin === 'null' ? '*' : window.location.origin;
    try {
      frame.contentWindow.postMessage(payload, targetOrigin);
    } catch (_) {
      frame.contentWindow.postMessage(payload, '*');
    }
  }

  function syncSubmissionsToAtlas() {
    if (!STATE.atlasReady) return;
    const summary = STATE.submissions.map(s => ({
      id: s.id,
      node_id: s.node_id,
      status: s.status,
      status_label: s.status_label,
      title: s.title,
      is_demo: Boolean(s.is_demo)
    }));
    postToAtlas({ type: 'scimodel:submissions-sync', items: summary });
  }

  function updateAtlasFloatBar() {
    const hint = $('atlasFloatHint');
    const btn = $('atlasQuickSubmit');
    if (!hint || !btn) return;
    const sel = STATE.selectedAtlasNode;
    if (sel && sel.id) {
      hint.innerHTML = T('floatHintSelected', esc(sel.id), esc(sel.short || sel.title || ''));
      btn.textContent = T('floatBtnSelected', sel.id);
    } else {
      hint.textContent = T('floatHintDefault');
      btn.textContent = T('floatBtnDefault');
    }
  }

  function prefillSubmitNode(nodeId, discipline) {
    const node = STATE.nodes.find(n => n.id === nodeId);
    if (node) {
      STATE.form.discipline = node.dom;
      STATE.form.node_id = node.id;
    } else if (nodeId) {
      if (discipline) STATE.form.discipline = discipline;
      STATE.form.node_id = nodeId;
    }
    STATE.wizardStep = 1;
    saveDraft();
  }

  window.addEventListener('message', e => {
    if (window.location.origin !== 'null' && e.origin !== window.location.origin) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (msg.type === 'atlas:ready') {
      STATE.atlasReady = true;
      postToAtlas({ type: 'scimodel:set-theme', theme: currentTheme() });
      postToAtlas({ type: 'scimodel:set-lang', lang: currentLang() });
      postToAtlas({ type: 'scimodel:set-visible', visible: STATE.view === 'atlas' });
      syncSubmissionsToAtlas();
      if (STATE.pendingFocusNodeId) {
        postToAtlas({ type: 'scimodel:focus-node', nodeId: STATE.pendingFocusNodeId });
        STATE.pendingFocusNodeId = null;
      }
    } else if (msg.type === 'atlas:lang-changed' && (msg.lang === 'zh' || msg.lang === 'en')) {
      if (msg.lang !== currentLang()) applyLang(msg.lang, false);
    } else if (msg.type === 'atlas:node-selected') {
      STATE.selectedAtlasNode = msg.node || null;
      updateAtlasFloatBar();
    } else if (msg.type === 'atlas:submit-node') {
      prefillSubmitNode(msg.nodeId, msg.discipline);
      navigate('#submit');
    } else if (msg.type === 'atlas:open-review' && msg.taskId) {
      navigate('#review/' + encodeURIComponent(msg.taskId));
    }
  });

  // Theme management (sync html + body + atlas iframe + giscus without losing draft text)
  function applyTheme(theme) {
    const isLight = theme === 'light';
    document.documentElement.classList.toggle('light', isLight);
    document.body.classList.toggle('light', isLight);
    try { localStorage.setItem('scimodel_theme', theme); } catch (_) {}
    const btn = $('themeBtn');
    if (btn) btn.textContent = isLight ? T('themeDark') : T('themeLight');
    postToAtlas({ type: 'scimodel:set-theme', theme });
    const giscusFrame = document.querySelector('iframe.giscus-frame');
    if (giscusFrame && giscusFrame.contentWindow) {
      giscusFrame.contentWindow.postMessage(
        { giscus: { setConfig: { theme: isLight ? 'light' : 'dark_dimmed' } } },
        'https://giscus.app'
      );
    }
  }

  function applyStaticShellTexts() {
    document.title = T('pageTitle');
    const brandHome = $('brandHome');
    if (brandHome) brandHome.title = T('brandHomeTitle');
    const brandSub = $('brandSub');
    if (brandSub) brandSub.textContent = T('brandSub');
    const tAtlas = $('navTabAtlas');
    if (tAtlas) tAtlas.textContent = T('navAtlas');
    const tRev = $('navReviewsLabel');
    if (tRev) tRev.textContent = T('navReviews');
    const tSub = $('navTabSubmit');
    if (tSub) tSub.textContent = T('navSubmit');
    const tGuide = $('navTabGuide');
    if (tGuide) tGuide.textContent = T('navGuide');
    const stand = $('standaloneAtlasLink');
    if (stand) {
      stand.textContent = T('openStandalone');
      stand.title = T('openStandaloneTitle');
      stand.href = currentLang() === 'en' ? './atlas.html?lang=en' : './atlas.html';
    }
    const langBtn = $('langBtn');
    if (langBtn) {
      langBtn.textContent = T('langSwitch');
      langBtn.title = T('langSwitchTitle');
    }
    const themeBtn = $('themeBtn');
    if (themeBtn) themeBtn.textContent = currentTheme() === 'light' ? T('themeDark') : T('themeLight');
    updateAtlasFloatBar();
  }

  async function applyLang(lang, notifyAtlas = true) {
    const next = I18N.setLang(lang);
    applyStaticShellTexts();
    if (notifyAtlas) postToAtlas({ type: 'scimodel:set-lang', lang: next });
    await loadData();
    syncSubmissionsToAtlas();
    const giscusFrame = document.querySelector('iframe.giscus-frame');
    if (giscusFrame && giscusFrame.contentWindow) {
      giscusFrame.contentWindow.postMessage(
        { giscus: { setConfig: { lang: next === 'en' ? 'en' : 'zh-CN' } } },
        'https://giscus.app'
      );
    }
    render();
  }

  // Router via URL hash
  function navigate(hash) {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      handleRoute();
    }
  }

  function handleRoute() {
    const raw = (window.location.hash || '#atlas').replace(/^#/, '');
    if (raw.startsWith('review/')) {
      STATE.view = 'detail';
      STATE.activeTaskId = decodeURIComponent(raw.slice('review/'.length));
    } else if (raw.startsWith('atlas/')) {
      STATE.view = 'atlas';
      STATE.activeTaskId = null;
      const focusId = decodeURIComponent(raw.slice('atlas/'.length));
      if (focusId) {
        if (STATE.atlasReady) postToAtlas({ type: 'scimodel:focus-node', nodeId: focusId });
        else STATE.pendingFocusNodeId = focusId;
      }
    } else if (raw === 'reviews' || raw === 'submit' || raw === 'guide' || raw === 'atlas') {
      STATE.view = raw;
      STATE.activeTaskId = null;
    } else {
      STATE.view = 'atlas';
      STATE.activeTaskId = null;
    }
    render();
  }

  function updateNavHighlight() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      const target = btn.dataset.tab;
      const active = target === STATE.view || (STATE.view === 'detail' && target === 'reviews');
      btn.classList.toggle('active', active);
    });
    const cnt = $('navReviewCount');
    if (cnt) cnt.textContent = String(STATE.submissions.length);
  }

  function render() {
    updateNavHighlight();
    const isAtlas = STATE.view === 'atlas';
    $('viewAtlas').classList.toggle('hidden', !isAtlas);
    $('viewMain').classList.toggle('hidden', isAtlas);
    postToAtlas({ type: 'scimodel:set-visible', visible: isAtlas });

    if (isAtlas) return;
    if (STATE.view === 'reviews') {
      renderReviewsList();
    } else if (STATE.view === 'detail') {
      renderTaskDetail(STATE.activeTaskId);
    } else if (STATE.view === 'submit') {
      renderSubmitWizard();
    } else if (STATE.view === 'guide') {
      renderGuide();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Helpers for 3-state evaluation status (true | false | null)
  function statusPillClass(status) {
    if (status === 'sandbox_passed') return 'emerald';
    if (status === 'sandbox_failed') return 'rose';
    if (status === 'frozen') return 'violet';
    return 'amber';
  }

  function evalStateMeta(passed, scoreText) {
    if (passed === true) return { cls: 'pass', icon: '✅ PASS · ', short: '✅ ' + (scoreText || T('evalPass')) };
    if (passed === false) return { cls: 'fail', icon: '❌ FAIL · ', short: '❌ ' + (scoreText || T('evalFail')) };
    return { cls: 'wait', icon: '⏳ ', short: T('evalWait') };
  }

  function stepStateMeta(status) {
    if (status === 'passed') return { pill: 'emerald', itemCls: '', label: T('stepPassed') };
    if (status === 'failed') return { pill: 'rose', itemCls: 'fail', label: T('stepFailed') };
    return { pill: 'amber', itemCls: '', label: T('stepWait') };
  }

  // ==================== VIEW 2: OpenReview Task List ====================
  function renderReviewsCards() {
    const listEl = $('subList');
    if (!listEl) return;

    const filtered = STATE.submissions.filter(x => {
      if (STATE.hideDemo && x.is_demo) return false;
      if (STATE.filterDom !== 'all' && x.discipline !== STATE.filterDom) return false;
      if (STATE.filterStatus !== 'all' && x.status !== STATE.filterStatus) return false;
      if (STATE.searchQ.trim()) {
        const q = STATE.searchQ.trim().toLowerCase();
        const hay = `${x.id} ${x.title} ${x.node_id} ${x.node_short} ${x.discipline} ${I18N.tDom(x.discipline)} ${x.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    listEl.innerHTML = filtered.length === 0
      ? `<div class="banner">${T('emptyFiltered')}</div>`
      : filtered.map(t => {
          const stClass = statusPillClass(t.status);
          const rep = t.eval_report || {};
          const oc = evalStateMeta(rep.oracle_check?.passed, rep.oracle_check?.score);
          const nc = evalStateMeta(rep.noop_check?.passed, rep.noop_check?.passed === true ? T('evalPass') : rep.noop_check?.score);
          return `
            <article class="sub-card" data-open-task="${esc(t.id)}">
              <div class="sub-card-top">
                <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
                  <span class="pill accent mono">${esc(t.id)}</span>
                  <button type="button" class="pill clickable" data-jump-node="${esc(t.node_id)}" title="${esc(T('jumpNodeTitle'))}">🌌 ${esc(I18N.tDom(t.discipline))} · <span class="mono">${esc(t.node_id)}</span> ${esc(t.node_short)}</button>
                  ${t.is_demo ? `<span class="pill amber">${esc(T('demoBadge'))}</span>` : ''}
                </div>
                <span class="pill ${stClass}">${esc(t.status_label)}</span>
              </div>
              <h3>${esc(t.title)}</h3>
              <p>${esc(t.summary)}</p>
              <div class="sub-meta-row">
                <span>👤 ${esc(t.submitted_by)}</span>
                <span>· 📅 ${esc(t.submitted_at)}</span>
                <span>· Oracle: <strong>${esc(oc.short)}</strong></span>
                <span>· ${esc(T('noopAntiCheat'))}: <strong>${esc(nc.short)}</strong></span>
                <span style="margin-left:auto;color:var(--accent);font-weight:600;">${esc(T('enterReviewPage'))}</span>
              </div>
            </article>
          `;
        }).join('');

    listEl.querySelectorAll('[data-jump-node]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        navigate('#atlas/' + encodeURIComponent(btn.dataset.jumpNode));
      };
    });
    listEl.querySelectorAll('[data-open-task]').forEach(el => {
      el.onclick = () => navigate('#review/' + encodeURIComponent(el.dataset.openTask));
    });
  }

  function renderReviewsList() {
    const items = STATE.submissions;
    const passedCnt = items.filter(x => x.status === 'sandbox_passed').length;
    const pendingCnt = items.filter(x => x.status === 'pending_review' || x.status === 'sandbox_failed').length;
    const frozenCnt = items.filter(x => x.status === 'frozen').length;

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">OPENREVIEW-STYLE PEER REVIEW HUB</div>
            <h1>${esc(T('revTitle'))}</h1>
            <p>${esc(T('revDesc'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="btnBackAtlas">${esc(T('btnBackAtlas'))}</button>
            <button class="btn primary" id="btnGoSubmit">${esc(T('btnGoSubmit'))}</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-box accent"><div class="k-val">${items.length}</div><div class="k-lbl">${esc(T('kpiTotal'))}</div></div>
          <div class="kpi-box emerald"><div class="k-val">${passedCnt}</div><div class="k-lbl">${esc(T('kpiPassed'))}</div></div>
          <div class="kpi-box amber"><div class="k-val">${pendingCnt}</div><div class="k-lbl">${esc(T('kpiPending'))}</div></div>
          <div class="kpi-box"><div class="k-val">${frozenCnt}</div><div class="k-lbl">${esc(T('kpiFrozen'))}</div></div>
        </div>

        <div class="filter-bar">
          <input class="input" id="revSearch" type="text" placeholder="${esc(T('revSearchPh'))}" value="${esc(STATE.searchQ)}" />
          <select class="select" id="revDom">
            <option value="all">${esc(T('allDomains'))}</option>
            ${DOMAINS.map(d => `<option value="${esc(d)}" ${STATE.filterDom === d ? 'selected' : ''}>${esc(I18N.tDom(d))}</option>`).join('')}
          </select>
          <select class="select" id="revStatus">
            <option value="all" ${STATE.filterStatus === 'all' ? 'selected' : ''}>${esc(T('allStatuses'))}</option>
            <option value="sandbox_passed" ${STATE.filterStatus === 'sandbox_passed' ? 'selected' : ''}>${esc(T('stSandboxPassed'))}</option>
            <option value="sandbox_failed" ${STATE.filterStatus === 'sandbox_failed' ? 'selected' : ''}>${esc(T('stSandboxFailed'))}</option>
            <option value="pending_review" ${STATE.filterStatus === 'pending_review' ? 'selected' : ''}>${esc(T('stPendingReview'))}</option>
            <option value="frozen" ${STATE.filterStatus === 'frozen' ? 'selected' : ''}>${esc(T('stFrozen'))}</option>
          </select>
          <label class="toggle-chip">
            <input type="checkbox" id="revHideDemo" ${STATE.hideDemo ? 'checked' : ''} />
            <span>${esc(T('hideDemo'))}</span>
          </label>
        </div>

        <div class="sub-list" id="subList"></div>
      </div>
    `;

    $('btnBackAtlas').onclick = () => navigate('#atlas');
    $('btnGoSubmit').onclick = () => navigate('#submit');
    // Only re-render #subList on input so #revSearch never loses focus or breaks IME
    $('revSearch').oninput = e => { STATE.searchQ = e.target.value; renderReviewsCards(); };
    $('revDom').onchange = e => { STATE.filterDom = e.target.value; renderReviewsCards(); };
    $('revStatus').onchange = e => { STATE.filterStatus = e.target.value; renderReviewsCards(); };
    $('revHideDemo').onchange = e => { STATE.hideDemo = e.target.checked; renderReviewsCards(); };
    renderReviewsCards();
  }

  // ==================== VIEW 2B: OpenReview Task Detail + Step Replay + Giscus ====================
  function buildReviewIssueUrl(task) {
    const title = `[同行评审] ${task.id} (${task.node_id}) ${task.title}`;
    const body = [
      `## 评审对象`,
      `- **任务 ID**: ${task.id}`,
      `- **绑定星图节点**: ${task.node_id} (${task.node_short})`,
      `- **所属学科**: ${task.discipline}`,
      ``,
      `## OpenReview 四维结构化评审意见`,
      `1. **科学相关性与适用范围**（是否切中该节点核心能力，任务范围定义是否清晰）：`,
      `   - `,
      `2. **数据与真值防泄露严谨性**（是否存在训练数据污染或刷分捷径）：`,
      `   - `,
      `3. **评分指标与验证步骤合理性**（Oracle / No-op 与关键 Step 是否可信）：`,
      `   - `,
      `4. **许可拆分与复现边界**（代码/数据许可是否清晰，硬件与离线条件是否明确）：`,
      `   - `,
      ``,
      `## 总体审签建议`,
      `- [ ] 建议通过并冻结入库（点亮星图）`,
      `- [ ] 需小幅修改后复审`,
      `- [ ] 暂不建议入库`
    ].join('\n');
    return `${repoBaseUrl()}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  }

  function renderTaskDetail(taskId) {
    const task = STATE.submissions.find(x => x.id === taskId);
    if (!task) {
      $('viewMain').innerHTML = `
        <div class="container">
          <div class="banner amber">${T('taskNotFound', esc(taskId))}</div>
          <button class="btn" id="backListBtn">${esc(T('backToReviews'))}</button>
        </div>
      `;
      $('backListBtn').onclick = () => navigate('#reviews');
      return;
    }

    const m = task.modules || {};
    const rep = task.eval_report || {};
    const oc = rep.oracle_check || {};
    const nc = rep.noop_check || {};
    const bc = rep.baseline_check || {};
    const ocMeta = evalStateMeta(oc.passed, oc.score);
    const ncMeta = evalStateMeta(nc.passed, nc.score);
    const bcMeta = evalStateMeta(bc.passed, bc.score);
    const stClass = statusPillClass(task.status);
    const repoOk = isRepoConfigured();
    const giscusOn = Boolean(CFG.giscus && CFG.giscus.enabled && CFG.giscus.repoId && CFG.giscus.categoryId);
    const prHref = (!task.is_demo && Number.isInteger(task.pr_number) && task.pr_number > 0)
      ? `${repoBaseUrl()}/pull/${task.pr_number}`
      : `${repoBaseUrl()}/pulls`;
    const prLabel = (!task.is_demo && Number.isInteger(task.pr_number) && task.pr_number > 0)
      ? T('viewPrNum', task.pr_number)
      : T('viewGithubPr');

    const m1Scope = m.m1_science?.scope || m.m1_science?.coverage_scope_and_limits || '—';
    const m2DataLic = m.m2_data_license?.data_license || m.m2_data_license?.data_or_companion_license || '—';
    const m3Hw = m.m3_eval_env?.hardware || m.m3_eval_env?.hardware_and_isolation || '—';
    const m4Harbor = m.m4_artifacts?.harbor_version || m.m3_eval_env?.harbor_version || '—';
    const steps = rep.steps || [];
    const hasFailedCheck = oc.passed === false || nc.passed === false || steps.some(s => s.status === 'failed');

    $('viewMain').innerHTML = `
      <div class="container">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap;">
          <button class="btn sm" id="backListBtn">${esc(T('backToReviews'))}</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn sm" id="btnCopyLink">${esc(T('copyReviewLink'))}</button>
            ${repoOk ? `<a class="btn sm" href="${esc(prHref)}" target="_blank" rel="noopener">${esc(prLabel)}</a>` : ''}
            <button class="btn sm emerald" id="btnJumpReviewAnchor">${esc(T('jumpReviewAnchor'))}</button>
          </div>
        </div>

        ${task.is_demo ? `<div class="banner amber">${T('demoDetailBanner')}</div>` : ''}
        ${hasFailedCheck ? `<div class="banner rose">${T('failedCheckBanner')}</div>` : ''}

        <div class="detail-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span class="pill accent mono">${esc(task.id)}</span>
            <button type="button" class="pill clickable" id="btnFocusAtlasNode" title="${esc(T('jumpNodeTitle'))}">🌌 ${esc(I18N.tDom(task.discipline))} · <span class="mono">${esc(task.node_id)}</span> ${esc(task.node_short)}</button>
            <span class="pill ${stClass}">${esc(task.status_label)}</span>
          </div>
          <h1>${esc(task.title)}</h1>
          <p style="color:var(--text-muted);font-size:13.5px;margin-bottom:12px;">${esc(task.summary)}</p>
          <div class="sub-meta-row">
            <span>${esc(T('submittedBy'))}${esc(task.submitted_by)}</span>
            <span>${esc(T('submittedAt'))}${esc(task.submitted_at)}</span>
            <span>${esc(T('commitSha'))}<code class="mono">${esc(task.commit_sha)}</code></span>
          </div>
        </div>

        <!-- 4 Modular Confirmation Cards -->
        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('modChecklistTitle'))}</span>
            <span class="pill emerald">${esc(T('modAllFilled'))}</span>
          </div>
          <div class="mod-grid">
            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod1Head'))}</span>
                <span class="pill ${m.m1_science?.confirmed ? 'emerald' : 'amber'}">${m.m1_science?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod1Node'))}</strong><span class="mono">${esc(m.m1_science?.node_id || task.node_id)}</span></div>
                <div class="kv-item"><strong>${esc(T('mod1Scope'))}</strong><span>${esc(m1Scope)}</span></div>
                <div class="kv-item"><strong>${esc(T('mod1Val'))}</strong><span>${esc(m.m1_science?.scientific_value || '—')}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod2Head'))}</span>
                <span class="pill ${m.m2_data_license?.confirmed ? 'emerald' : 'amber'}">${m.m2_data_license?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod2CodeLic'))}</strong><span>${esc(m.m2_data_license?.code_license || '—')}</span></div>
                <div class="kv-item"><strong>${esc(T('mod2DataLic'))}</strong><span>${esc(m2DataLic)}</span></div>
                <div class="kv-item"><strong>${esc(T('mod2Leak'))}</strong><span>${esc(m.m2_data_license?.leakage_control || '—')}</span></div>
                <div class="kv-item"><strong>Manifest SHA-256</strong><span class="mono">${esc(m.m2_data_license?.manifest_sha256 || '—')}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod3Head'))}</span>
                <span class="pill ${m.m3_eval_env?.confirmed ? 'emerald' : 'amber'}">${m.m3_eval_env?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod3IO'))}</strong><span>${esc(m.m3_eval_env?.io_spec || '—')}</span></div>
                <div class="kv-item"><strong>${esc(T('mod3Metrics'))}</strong><span>${esc(m.m3_eval_env?.primary_metric || '—')} ｜ ${esc(m.m3_eval_env?.secondary_metrics || '—')}</span></div>
                <div class="kv-item"><strong>${esc(T('mod3Hw'))}</strong><span>${esc(m3Hw)}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod4Head'))}</span>
                <span class="pill ${m.m4_artifacts?.confirmed ? 'emerald' : 'amber'}">${m.m4_artifacts?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod4Harbor'))}</strong><span class="mono">${esc(m4Harbor)}</span></div>
                <div class="kv-item"><strong>${esc(T('mod4Files'))}</strong><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">${(m.m4_artifacts?.files || []).map(fn => `<span class="pill mono">${esc(fn)}</span>`).join('') || '<span>—</span>'}</div></div>
              </div>
            </div>
          </div>
        </section>

        <!-- Server Auto-Run Report & Key Steps -->
        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('evalSectionTitle'))}</span>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <span class="pill mono">${esc(rep.runner_env || T('pendingRun'))} · ${esc(T('durationLbl'))} ${rep.total_duration_sec ? rep.total_duration_sec + 's' : '—'}</span>
              ${steps.length ? `<button class="btn sm" id="btnToggleSteps">${esc(T('expandSteps'))}</button>` : ''}
            </div>
          </div>

          <div class="eval-kpi-row">
            <div class="eval-kpi ${ocMeta.cls}">
              <div class="ek-title">${esc(T('oracleTitle'))}</div>
              <div class="ek-val">${ocMeta.icon}${esc(oc.score || T('pendingRun'))}</div>
              <div class="ek-sub">${esc(oc.note || '')}</div>
            </div>
            <div class="eval-kpi ${ncMeta.cls}">
              <div class="ek-title">${esc(T('noopTitle'))}</div>
              <div class="ek-val">${ncMeta.icon}${esc(nc.score || T('pendingRun'))}</div>
              <div class="ek-sub">${esc(nc.note || '')}</div>
            </div>
            <div class="eval-kpi ${bcMeta.cls}">
              <div class="ek-title">${esc(T('baselineTitle', bc.model))}</div>
              <div class="ek-val">${bc.passed === false ? '❌ FAIL · ' : ''}${esc(bc.score || '—')}</div>
              <div class="ek-sub">${esc(T('baselineSub'))}</div>
            </div>
          </div>

          <div class="banner ${hasFailedCheck ? 'rose' : 'accent'}" style="margin-bottom:14px;">
            <strong>${esc(T('conclusionPrefix'))}</strong>${esc(rep.conclusion || T('noConclusion'))}
          </div>

          <div class="step-list" id="stepList">
            ${steps.map((st, idx) => {
              const sm = stepStateMeta(st.status);
              const openAttr = (st.status === 'failed' || idx >= steps.length - 2) ? 'open' : '';
              return `
                <details class="step-item ${sm.itemCls}" ${openAttr}>
                  <summary>
                    <span><span class="pill ${sm.pill} mono" style="margin-right:8px;">STEP ${esc(st.step)}</span>${esc(st.name)}</span>
                    <span class="mono" style="font-size:12px;color:var(--text-muted);">${sm.label} · ${esc(st.duration)}</span>
                  </summary>
                  <div class="step-body">
                    <div class="step-cmd-row">
                      <div class="step-cmd">$ ${esc(st.cmd)}</div>
                      <button type="button" class="btn sm" data-copy-step="${idx}" title="${esc(T('copyCmdTitle'))}">${esc(T('copyBtn'))}</button>
                    </div>
                    <pre class="step-out">${esc(st.output)}</pre>
                  </div>
                </details>
              `;
            }).join('')}
          </div>
        </section>

        <!-- OpenReview Peer Review & Giscus -->
        <section class="section-block" id="peerReviewSection">
          <div class="section-title">
            <span>${esc(T('peerReviewTitle'))}</span>
            <a class="btn sm emerald" id="ghReviewBtn" href="${repoOk ? esc(buildReviewIssueUrl(task)) : '#guide'}" ${repoOk ? 'target="_blank" rel="noopener"' : ''}>
              ${repoOk ? esc(T('ghReviewBtn')) : esc(T('ghReviewNeedCfg'))}
            </a>
          </div>

          <div class="rubric-grid">
            <div class="rubric-box"><b>${esc(T('rubric1Title'))}</b>${esc(T('rubric1Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubric2Title'))}</b>${esc(T('rubric2Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubric3Title'))}</b>${esc(T('rubric3Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubric4Title'))}</b>${esc(T('rubric4Desc'))}</div>
          </div>

          <div class="giscus-shell" id="giscusContainer">
            ${giscusOn ? `<div style="color:var(--text-muted);font-size:12.5px;">${esc(T('giscusLoading'))}</div>` : `
              <div style="font-size:13px;color:var(--text-2);">
                <strong>${esc(T('giscusOffTitle'))}</strong>
                <p style="color:var(--text-muted);margin-top:6px;">${T('giscusOffDesc')}</p>
              </div>
            `}
          </div>
        </section>
      </div>
    `;

    $('backListBtn').onclick = () => navigate('#reviews');
    $('btnCopyLink').onclick = e => copyText(window.location.href, e.currentTarget, T('linkCopied'));
    $('btnFocusAtlasNode').onclick = () => navigate('#atlas/' + encodeURIComponent(task.node_id));
    $('btnJumpReviewAnchor').onclick = () => $('peerReviewSection').scrollIntoView({ behavior: 'smooth' });

    const toggleBtn = $('btnToggleSteps');
    if (toggleBtn) {
      let expanded = false;
      toggleBtn.onclick = () => {
        expanded = !expanded;
        document.querySelectorAll('#stepList details').forEach(d => { d.open = expanded; });
        toggleBtn.textContent = expanded ? T('collapseSteps') : T('expandSteps');
      };
    }
    document.querySelectorAll('[data-copy-step]').forEach(btn => {
      btn.onclick = () => {
        const st = steps[Number(btn.dataset.copyStep)];
        if (st) copyText(st.cmd || '', btn, T('copied'));
      };
    });

    if (giscusOn) {
      const box = $('giscusContainer');
      box.innerHTML = '';
      const s = document.createElement('script');
      s.src = 'https://giscus.app/client.js';
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.setAttribute('data-repo', CFG.giscus.repo);
      s.setAttribute('data-repo-id', CFG.giscus.repoId);
      s.setAttribute('data-category', CFG.giscus.category || 'General');
      s.setAttribute('data-category-id', CFG.giscus.categoryId);
      s.setAttribute('data-mapping', 'specific');
      s.setAttribute('data-term', `SciModel-Task-${task.id}`);
      s.setAttribute('data-strict', '0');
      s.setAttribute('data-reactions-enabled', '1');
      s.setAttribute('data-emit-metadata', '0');
      s.setAttribute('data-input-position', 'top');
      s.setAttribute('data-theme', currentTheme() === 'light' ? 'light' : 'dark_dimmed');
      s.setAttribute('data-lang', currentLang() === 'en' ? 'en' : (CFG.giscus.lang || 'zh-CN'));
      box.appendChild(s);
    }
  }

  // ==================== VIEW 3: 4-Step Modular Task Submission Wizard ====================
  // Unified schema scimodel-task-v0.2 (aligned with data/submissions.json & schemas/task_manifest.schema.json)
  function buildManifestObject() {
    const f = STATE.form;
    const node = STATE.nodes.find(n => n.id === f.node_id) || {};
    const files = ['manifest.json'];
    if (f.dockerfile && f.dockerfile.trim()) files.push('Dockerfile');
    if (f.eval_script && f.eval_script.trim()) files.push('eval_script.py');

    return {
      schema_version: 'scimodel-task-v0.2',
      submitted_at: new Date().toISOString().slice(0, 10),
      submitter: f.submitter.trim() || 'Anonymous Expert',
      target_atlas_version: CFG.atlasVersion || 'v0.1',
      modules: {
        m1_science: {
          confirmed: Boolean(f.m1_ok),
          discipline: node.dom || f.discipline,
          node_id: f.node_id,
          node_short: node.short || '',
          task_title: f.title.trim(),
          scope: f.scope.trim(),
          scientific_value: f.scientific_value.trim()
        },
        m2_data_license: {
          confirmed: Boolean(f.m2_ok),
          code_license: f.code_license.trim(),
          data_license: f.data_license.trim(),
          leakage_control: f.leakage_control.trim(),
          manifest_sha256: f.manifest_sha256.trim() || 'pending_compute_on_upload'
        },
        m3_eval_env: {
          confirmed: Boolean(f.m3_ok),
          io_spec: f.io_spec.trim(),
          primary_metric: f.primary_metric.trim(),
          secondary_metrics: f.secondary_metrics.trim(),
          hardware: f.hardware.trim(),
          oracle_expectation: f.oracle_expectation.trim(),
          noop_expectation: f.noop_expectation.trim()
        },
        m4_artifacts: {
          confirmed: Boolean(f.m4_ok),
          harbor_version: f.harbor_version.trim(),
          files,
          external_dataset_url: f.data_url.trim(),
          dockerfile_inline: f.dockerfile,
          eval_script_inline: f.eval_script
        }
      }
    };
  }

  function validateStep(step) {
    const f = STATE.form;
    if (step === 1) {
      if (!f.node_id) return T('errNode');
      if (!f.title.trim()) return T('errTitle');
      if (!f.scope.trim()) return T('errScope');
      if (!f.m1_ok) return T('errM1');
    } else if (step === 2) {
      if (!f.code_license.trim() || !f.data_license.trim()) return T('errLic');
      if (!f.leakage_control.trim()) return T('errLeak');
      if (!f.m2_ok) return T('errM2');
    } else if (step === 3) {
      if (!f.io_spec.trim() || !f.primary_metric.trim()) return T('errIO');
      if (!f.m3_ok) return T('errM3');
    } else if (step === 4) {
      if (!f.submitter.trim()) return T('errSub');
      if (!f.m4_ok) return T('errM4');
    }
    return null;
  }

  function computeStepDone() {
    return [1, 2, 3, 4].map(s => validateStep(s) === null);
  }

  function syncStepperBadges() {
    const done = computeStepDone();
    document.querySelectorAll('[data-go-step]').forEach(btn => {
      const n = Number(btn.dataset.goStep);
      const isDone = done[n - 1];
      btn.classList.toggle('done', isDone);
      const numEl = btn.querySelector('.step-num');
      if (numEl) numEl.textContent = isDone ? '✓' : String(n);
    });
  }

  function renderSubmitWizard() {
    const f = STATE.form;
    const domNodes = STATE.nodes.filter(n => n.dom === f.discipline);
    if (domNodes.length && !domNodes.some(n => n.id === f.node_id)) {
      f.node_id = domNodes[0].id;
    }
    const selNode = STATE.nodes.find(n => n.id === f.node_id);
    const hasApi = isSafeApiUrl(CFG.submitApiUrl);
    const repoOk = isRepoConfigured();
    const stepDone = computeStepDone();

    let stepHtml = '';
    if (STATE.wizardStep === 1) {
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>${esc(T('lblDiscipline'))}<span class="req">*</span></label>
            <select class="select" id="fDom">
              ${DOMAINS.map(d => `<option value="${esc(d)}" ${f.discipline === d ? 'selected' : ''}>${esc(I18N.tDom(d))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>${esc(T('lblBindNode', STATE.nodes.length))}<span class="req">*</span></label>
            <select class="select" id="fNode">
              ${domNodes.map(n => `<option value="${esc(n.id)}" ${f.node_id === n.id ? 'selected' : ''}>${esc(n.id)} · ${esc(n.short)}</option>`).join('')}
            </select>
          </div>
          ${selNode ? `
            <div class="field full">
              <div class="node-preview">
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px;">
                  <span class="pill accent mono">${esc(selNode.id)}</span>
                  <span class="pill">${esc(I18N.tLayer(selNode.layer))}</span>
                  <span class="pill">${esc(I18N.tStatus(selNode.status))}</span>
                </div>
                <strong>${esc(selNode.title)}</strong>
                <div style="color:var(--text-muted);margin-top:4px;">${esc(selNode.what)}</div>
              </div>
            </div>
          ` : ''}
          <div class="field full">
            <label>${esc(T('lblTaskTitle'))}<span class="req">*</span></label>
            <input class="input" id="fTitle" value="${esc(f.title)}" placeholder="${esc(T('phTaskTitle'))}" />
          </div>
          <div class="field full">
            <label>${esc(T('lblScope'))}<span class="req">*</span></label>
            <textarea class="textarea" id="fScope" placeholder="${esc(T('phScope'))}">${esc(f.scope)}</textarea>
          </div>
          <div class="field full">
            <label>${esc(T('lblSciVal'))}</label>
            <textarea class="textarea" id="fVal" placeholder="${esc(T('phSciVal'))}">${esc(f.scientific_value)}</textarea>
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM1Ok" ${f.m1_ok ? 'checked' : ''} />
          <span>${T('m1Confirm')}</span>
        </label>
      `;
    } else if (STATE.wizardStep === 2) {
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>${esc(T('lblCodeLic'))}<span class="req">*</span></label>
            <input class="input" id="fCodeLic" value="${esc(f.code_license)}" placeholder="${esc(T('phCodeLic'))}" />
            <small>${esc(T('hintCodeLic'))}</small>
          </div>
          <div class="field">
            <label>${esc(T('lblDataLic'))}<span class="req">*</span></label>
            <input class="input" id="fDataLic" value="${esc(f.data_license)}" placeholder="${esc(T('phDataLic'))}" />
          </div>
          <div class="field full">
            <label>${esc(T('lblLeak'))}<span class="req">*</span></label>
            <textarea class="textarea" id="fLeak" placeholder="${esc(T('phLeak'))}">${esc(f.leakage_control)}</textarea>
            <small>${esc(T('hintLeak'))}</small>
          </div>
          <div class="field full">
            <label>${esc(T('lblSha'))}</label>
            <input class="input mono" id="fSha" value="${esc(f.manifest_sha256)}" placeholder="${esc(T('phSha'))}" />
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM2Ok" ${f.m2_ok ? 'checked' : ''} />
          <span>${T('m2Confirm')}</span>
        </label>
      `;
    } else if (STATE.wizardStep === 3) {
      stepHtml = `
        <div class="form-grid">
          <div class="field full">
            <label>${esc(T('lblIO'))}<span class="req">*</span></label>
            <input class="input" id="fIO" value="${esc(f.io_spec)}" placeholder="${esc(T('phIO'))}" />
          </div>
          <div class="field">
            <label>${esc(T('lblPrimary'))}<span class="req">*</span></label>
            <input class="input" id="fPrimary" value="${esc(f.primary_metric)}" placeholder="${esc(T('phPrimary'))}" />
          </div>
          <div class="field">
            <label>${esc(T('lblSecondary'))}</label>
            <input class="input" id="fSecondary" value="${esc(f.secondary_metrics)}" placeholder="${esc(T('phSecondary'))}" />
          </div>
          <div class="field">
            <label>${esc(T('lblHarborVer'))}</label>
            <input class="input mono" id="fHarborVer" value="${esc(f.harbor_version)}" />
          </div>
          <div class="field">
            <label>${esc(T('lblHardware'))}</label>
            <input class="input" id="fHardware" value="${esc(f.hardware)}" />
          </div>
          <div class="field">
            <label>${esc(T('lblOracleExp'))}</label>
            <input class="input" id="fOracleExp" value="${esc(f.oracle_expectation)}" />
          </div>
          <div class="field">
            <label>${esc(T('lblNoopExp'))}</label>
            <input class="input" id="fNoopExp" value="${esc(f.noop_expectation)}" />
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM3Ok" ${f.m3_ok ? 'checked' : ''} />
          <span>${T('m3Confirm')}</span>
        </label>
      `;
    } else {
      const manifestJson = JSON.stringify(buildManifestObject(), null, 2);
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>${esc(T('lblSubmitter'))}<span class="req">*</span></label>
            <input class="input" id="fSub" value="${esc(f.submitter)}" placeholder="${esc(T('phSubmitter'))}" />
          </div>
          <div class="field">
            <label>${esc(T('lblInvite'))}</label>
            <input class="input mono" id="fInvite" type="password" value="${esc(f.invite_code)}" placeholder="${esc(hasApi ? T('phInviteOn') : T('phInviteOff'))}" />
          </div>
          <div class="field full">
            <label>${esc(T('lblDataUrl'))}</label>
            <input class="input" id="fDataUrl" value="${esc(f.data_url)}" placeholder="https://huggingface.co/datasets/..." />
          </div>
          <div class="field full">
            <div class="drop-zone" id="fileDropZone">
              <span>${T('dropHint')}</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <label class="btn sm" style="cursor:pointer;">${esc(T('pickDocker'))}<input type="file" id="pickDocker" class="hidden" /></label>
                <label class="btn sm" style="cursor:pointer;">${esc(T('pickEval'))}<input type="file" id="pickEval" accept=".py,.sh,.txt" class="hidden" /></label>
                <button type="button" class="btn sm" id="btnCalcSha">${esc(T('calcShaBtn'))}</button>
              </div>
            </div>
          </div>
          <div class="field">
            <label>${esc(T('lblDocker'))}</label>
            <textarea class="textarea mono" id="fDocker" style="min-height:130px;font-size:12px;">${esc(f.dockerfile)}</textarea>
          </div>
          <div class="field">
            <label>${esc(T('lblEvalScript'))}</label>
            <textarea class="textarea mono" id="fEval" style="min-height:130px;font-size:12px;">${esc(f.eval_script)}</textarea>
          </div>
          <div class="field full">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <label style="margin:0;">${T('lblManifestPrev')}</label>
              <button type="button" class="btn sm" id="btnCopyJson">${esc(T('btnCopyJson'))}</button>
            </div>
            <pre class="code-preview" id="manifestPreview">${esc(manifestJson)}</pre>
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM4Ok" ${f.m4_ok ? 'checked' : ''} />
          <span>${T('m4Confirm')}</span>
        </label>
        <div id="submitFeedback" style="margin-top:12px;"></div>
      `;
    }

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">MODULAR HARBOR TASK SUBMISSION · SCHEMA V0.2</div>
            <h1>${esc(T('subTitle'))}</h1>
            <p>${esc(T('subDesc'))}</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="pill ${hasApi ? 'emerald' : 'amber'}">${esc(hasApi ? T('apiOnBadge') : T('apiOffBadge'))}</span>
            <button class="btn sm" id="btnLoadDemo" title="${esc(T('btnLoadDemoTitle'))}">${esc(T('btnLoadDemo'))}</button>
            <button class="btn sm" id="btnClearDraft" title="${esc(T('btnClearDraftTitle'))}">${esc(T('btnClearDraft'))}</button>
          </div>
        </div>

        <div class="stepper">
          ${T('steps').map(([n, t, s]) => `
            <button class="step-pill ${STATE.wizardStep === n ? 'active' : ''} ${stepDone[n - 1] ? 'done' : ''}" data-go-step="${n}">
              <span class="step-num">${stepDone[n - 1] ? '✓' : n}</span>
              <span><b>${esc(t)}</b><small>${esc(s)}</small></span>
            </button>
          `).join('')}
        </div>

        <div class="form-card">
          ${stepHtml}
          <div id="stepErr" style="color:var(--rose);font-size:13px;font-weight:600;margin-top:10px;"></div>
          <div class="wizard-footer">
            <button class="btn" id="btnPrev" ${STATE.wizardStep === 1 ? 'disabled' : ''}>${esc(T('btnPrev'))}</button>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${STATE.wizardStep < 4 ? `
                <button class="btn primary" id="btnNext">${esc(T('btnNext'))}</button>
              ` : `
                <button class="btn" id="btnDownloadJson">${esc(T('btnDownloadJson'))}</button>
                <button class="btn emerald" id="btnGithubSubmit">${esc(repoOk ? T('btnGithubSubmit') : T('btnGithubCfg'))}</button>
                <button class="btn primary" id="btnApiSubmit" ${hasApi ? '' : `title="${esc(T('btnApiTitle'))}"`}>${esc(T('btnApiSubmit'))}</button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;

    $('btnLoadDemo').onclick = () => {
      Object.assign(STATE.form, {
        discipline: '生命科学',
        node_id: 'LF-BIO-08',
        title: 'ProteinGym DMS 单点替换零样本适应度预测（B-032 切片）',
        scope: '仅覆盖单氨基酸替换（B-032 单点子集），按实验测定类型与蛋白家族分层抽样；不覆盖多点上位性与插删变体。',
        scientific_value: '检验蛋白语言模型与结构感知模型在真实湿实验 DMS 数据上的零样本排序一致性。',
        m1_ok: true,
        code_license: 'MIT（ProteinGym 官方评测脚本）',
        data_license: 'MIT / 原始 DMS 文献开源许可（逐表核验）',
        leakage_control: '公开仓仅保留 20 条脱敏样例；留出测试集真值存放于私有存储，仅内网 Runner 在评分区只读挂载。',
        m2_ok: true,
        io_spec: '输入：野生型序列与单点突变列表 CSV → 输出：预测适应度得分 CSV',
        primary_metric: 'Spearman Rank Correlation (ρ)',
        secondary_metrics: 'NDCG@10%、Top-10% Recall、AUC',
        m3_ok: true,
        submitter: '示范专家（SciModel 工作组）',
        m4_ok: false
      });
      saveDraft();
      renderSubmitWizard();
    };

    $('btnClearDraft').onclick = () => {
      STATE.form = defaultForm();
      STATE.wizardStep = 1;
      try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
      renderSubmitWizard();
    };

    document.querySelectorAll('[data-go-step]').forEach(btn => {
      btn.onclick = () => {
        STATE.wizardStep = Number(btn.dataset.goStep);
        renderSubmitWizard();
      };
    });

    const onFieldChange = () => { saveDraft(); syncStepperBadges(); };

    if (STATE.wizardStep === 1) {
      $('fDom').onchange = e => { f.discipline = e.target.value; saveDraft(); renderSubmitWizard(); };
      $('fNode').onchange = e => { f.node_id = e.target.value; saveDraft(); renderSubmitWizard(); };
      $('fTitle').oninput = e => { f.title = e.target.value; onFieldChange(); };
      $('fScope').oninput = e => { f.scope = e.target.value; onFieldChange(); };
      $('fVal').oninput = e => { f.scientific_value = e.target.value; onFieldChange(); };
      $('fM1Ok').onchange = e => { f.m1_ok = e.target.checked; onFieldChange(); };
    } else if (STATE.wizardStep === 2) {
      $('fCodeLic').oninput = e => { f.code_license = e.target.value; onFieldChange(); };
      $('fDataLic').oninput = e => { f.data_license = e.target.value; onFieldChange(); };
      $('fLeak').oninput = e => { f.leakage_control = e.target.value; onFieldChange(); };
      $('fSha').oninput = e => { f.manifest_sha256 = e.target.value; onFieldChange(); };
      $('fM2Ok').onchange = e => { f.m2_ok = e.target.checked; onFieldChange(); };
    } else if (STATE.wizardStep === 3) {
      $('fIO').oninput = e => { f.io_spec = e.target.value; onFieldChange(); };
      $('fPrimary').oninput = e => { f.primary_metric = e.target.value; onFieldChange(); };
      $('fSecondary').oninput = e => { f.secondary_metrics = e.target.value; onFieldChange(); };
      $('fHarborVer').oninput = e => { f.harbor_version = e.target.value; onFieldChange(); };
      $('fHardware').oninput = e => { f.hardware = e.target.value; onFieldChange(); };
      $('fOracleExp').oninput = e => { f.oracle_expectation = e.target.value; onFieldChange(); };
      $('fNoopExp').oninput = e => { f.noop_expectation = e.target.value; onFieldChange(); };
      $('fM3Ok').onchange = e => { f.m3_ok = e.target.checked; onFieldChange(); };
    } else {
      const refreshPrev = () => {
        saveDraft();
        syncStepperBadges();
        const pre = $('manifestPreview');
        if (pre) pre.textContent = JSON.stringify(buildManifestObject(), null, 2);
      };
      $('fSub').oninput = e => { f.submitter = e.target.value; refreshPrev(); };
      $('fInvite').oninput = e => { f.invite_code = e.target.value; };
      $('fDataUrl').oninput = e => { f.data_url = e.target.value; refreshPrev(); };
      $('fDocker').oninput = e => { f.dockerfile = e.target.value; refreshPrev(); };
      $('fEval').oninput = e => { f.eval_script = e.target.value; refreshPrev(); };
      $('fM4Ok').onchange = e => { f.m4_ok = e.target.checked; refreshPrev(); };

      const readPickedFile = (file, target) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const text = String(reader.result || '');
          if (target === 'docker') { f.dockerfile = text; $('fDocker').value = text; }
          else { f.eval_script = text; $('fEval').value = text; }
          refreshPrev();
        };
        reader.readAsText(file);
      };
      $('pickDocker').onchange = e => readPickedFile(e.target.files[0], 'docker');
      $('pickEval').onchange = e => readPickedFile(e.target.files[0], 'eval');

      const dz = $('fileDropZone');
      dz.ondragover = e => { e.preventDefault(); dz.classList.add('dragover'); };
      dz.ondragleave = () => dz.classList.remove('dragover');
      dz.ondrop = e => {
        e.preventDefault();
        dz.classList.remove('dragover');
        Array.from(e.dataTransfer.files || []).forEach(file => {
          if (/dockerfile/i.test(file.name)) readPickedFile(file, 'docker');
          else readPickedFile(file, 'eval');
        });
      };

      $('btnCalcSha').onclick = async e => {
        const btn = e.currentTarget;
        try {
          const obj = buildManifestObject();
          obj.modules.m2_data_license.manifest_sha256 = '';
          const hex = await computeSha256Hex(JSON.stringify(obj));
          f.manifest_sha256 = hex;
          refreshPrev();
          $('submitFeedback').innerHTML = T('fbShaDone', esc(hex));
          btn.textContent = T('calcDone');
          setTimeout(() => { btn.textContent = T('calcShaBtn'); }, 1800);
        } catch (err) {
          $('submitFeedback').innerHTML = `<div class="banner amber">⚠️ ${esc(err.message)}</div>`;
        }
      };

      $('btnCopyJson').onclick = e => copyText(JSON.stringify(buildManifestObject(), null, 2), e.currentTarget, T('jsonCopied'));
    }

    $('btnPrev').onclick = () => {
      if (STATE.wizardStep > 1) { STATE.wizardStep--; renderSubmitWizard(); }
    };

    if (STATE.wizardStep < 4) {
      $('btnNext').onclick = () => {
        const err = validateStep(STATE.wizardStep);
        if (err) { $('stepErr').textContent = '⚠️ ' + err; return; }
        STATE.wizardStep++;
        renderSubmitWizard();
      };
    } else {
      const checkAll = () => {
        for (let s = 1; s <= 4; s++) {
          const err = validateStep(s);
          if (err) { $('stepErr').textContent = T('errModIncomplete', s, err); return false; }
        }
        $('stepErr').textContent = '';
        return true;
      };

      $('btnDownloadJson').onclick = () => {
        if (!checkAll()) return;
        const obj = buildManifestObject();
        const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `scimodel_task_${f.node_id.toLowerCase()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        $('submitFeedback').innerHTML = T('fbDownloadDone', esc(f.node_id.toLowerCase()));
      };

      // Keep GitHub Issue URL compact (no truncated inline JSON / 414 URI Too Long)
      $('btnGithubSubmit').onclick = () => {
        if (!repoOk) { navigate('#guide'); return; }
        if (!checkAll()) return;
        const obj = buildManifestObject();
        const m1 = obj.modules.m1_science;
        const m2 = obj.modules.m2_data_license;
        const m3 = obj.modules.m3_eval_env;
        const m4 = obj.modules.m4_artifacts;
        const title = `[任务投稿] ${m1.node_id} · ${m1.task_title}`;
        const body = [
          `## 1. 绑定节点与提交信息`,
          `- **星图节点**: \`${m1.node_id}\` (${m1.discipline} · ${m1.node_short})`,
          `- **提交专家**: ${obj.submitter}`,
          `- **Harbor 版本**: \`${m4.harbor_version}\``,
          `- **Manifest SHA-256**: \`${m2.manifest_sha256}\``,
          ``,
          `## 2. 覆盖边界与科学价值`,
          `- **覆盖范围**: ${m1.scope.slice(0, 400)}`,
          m1.scientific_value ? `- **科学价值**: ${m1.scientific_value.slice(0, 300)}` : '',
          ``,
          `## 3. 许可与防泄露`,
          `- **代码许可**: ${m2.code_license}`,
          `- **数据/配套许可**: ${m2.data_license}`,
          `- **防泄露划分**: ${m2.leakage_control.slice(0, 400)}`,
          ``,
          `## 4. 评测协议`,
          `- **I/O 规范**: ${m3.io_spec.slice(0, 300)}`,
          `- **主/次指标**: ${m3.primary_metric} | ${m3.secondary_metrics || '—'}`,
          `- **硬件约束**: ${m3.hardware}`,
          m4.external_dataset_url ? `- **外部数据链接**: ${m4.external_dataset_url}` : '',
          ``,
          `## 5. 完整任务包附件`,
          `> 请将页面下载的 \`scimodel_task_${m1.node_id.toLowerCase()}.json\` 拖入此处，或点击页面「复制 JSON」粘贴到下方代码块，并随 \`Dockerfile\` / \`eval_script.py\` 提交 PR。`
        ].filter(Boolean).join('\n');
        const url = `${repoBaseUrl()}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
        window.open(url, '_blank', 'noopener');
        $('submitFeedback').innerHTML = T('fbGithubOpened');
      };

      $('btnApiSubmit').onclick = async () => {
        if (!hasApi) {
          $('submitFeedback').innerHTML = T('fbApiMissing');
          return;
        }
        if (!checkAll()) return;
        if (!f.invite_code.trim()) {
          $('stepErr').textContent = T('errInviteRequired');
          return;
        }
        $('submitFeedback').innerHTML = T('fbApiSending');
        try {
          const resp = await fetch(CFG.submitApiUrl.trim(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Expert-Invite': f.invite_code.trim()
            },
            body: JSON.stringify(buildManifestObject())
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.detail || resp.statusText);
          const safePrLink = isSafeGithubUrl(data.pr_url)
            ? `<a href="${esc(data.pr_url)}" target="_blank" rel="noopener">${esc(data.pr_url)}</a>`
            : '';
          $('submitFeedback').innerHTML = T('fbApiSuccess', safePrLink);
        } catch (err) {
          $('submitFeedback').innerHTML = T('fbApiFail', esc(err.message));
        }
      };
    }
  }

  // ==================== VIEW 4: Architecture & Setup Self-Check ====================
  function renderGuide() {
    const repoOk = isRepoConfigured();
    const giscusOn = Boolean(CFG.giscus && CFG.giscus.enabled && CFG.giscus.repoId && CFG.giscus.categoryId);
    const apiOn = isSafeApiUrl(CFG.submitApiUrl);

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">ARCHITECTURE &amp; DEPLOYMENT STATUS</div>
            <h1>${esc(T('guideTitle'))}</h1>
            <p>${T('guideDesc')}</p>
          </div>
        </div>

        <section class="section-block">
          <div class="section-title"><span>${esc(T('guideCheckTitle'))}</span></div>
          <div class="checklist">
            <div class="check-row">
              <div><strong>${esc(T('chk1Title'))}</strong><div style="font-size:12px;color:var(--text-muted);">${esc(T('chk1Desc'))}</div></div>
              <span class="pill emerald">${esc(T('chk1Ok'))}</span>
            </div>
            <div class="check-row">
              <div><strong>${esc(T('chk2Title'))}</strong><div style="font-size:12px;color:var(--text-muted);">${esc(T('chk2Cur'))}<code class="mono">${esc(CFG.repoOwner)}/${esc(CFG.repoName)}</code></div></div>
              <span class="pill ${repoOk ? 'emerald' : 'amber'}">${esc(repoOk ? T('chk2Ok') : T('chk2Wait'))}</span>
            </div>
            <div class="check-row">
              <div><strong>${esc(T('chk3Title'))}</strong><div style="font-size:12px;color:var(--text-muted);">${esc(T('chk3Desc'))}</div></div>
              <span class="pill ${giscusOn ? 'emerald' : 'amber'}">${esc(giscusOn ? T('chk3Ok') : T('chk3Wait'))}</span>
            </div>
            <div class="check-row">
              <div><strong>${esc(T('chk4Title'))}</strong><div style="font-size:12px;color:var(--text-muted);">${esc(T('chk4Desc'))}</div></div>
              <span class="pill ${apiOn ? 'emerald' : 'accent'}">${esc(apiOn ? T('chk4Ok') : T('chk4Wait'))}</span>
            </div>
          </div>
        </section>

        <section class="section-block">
          <div class="section-title"><span>${esc(T('flowTitle'))}</span></div>
          <div class="rubric-grid">
            <div class="rubric-box"><b>${esc(T('flow1Title'))}</b>${esc(T('flow1Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('flow2Title'))}</b>${esc(T('flow2Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('flow3Title'))}</b>${esc(T('flow3Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('flow4Title'))}</b>${esc(T('flow4Desc'))}</div>
          </div>
        </section>
      </div>
    `;
  }

  // Bootstrap
  async function init() {
    I18N.setLang(currentLang());
    applyTheme(localStorage.getItem('scimodel_theme') || 'dark');
    applyStaticShellTexts();
    $('themeBtn').onclick = () => {
      const next = currentTheme() === 'light' ? 'dark' : 'light';
      applyTheme(next);
    };
    const langBtn = $('langBtn');
    if (langBtn) {
      langBtn.onclick = () => {
        const next = currentLang() === 'en' ? 'zh' : 'en';
        applyLang(next, true);
      };
    }
    $('brandHome').onclick = () => navigate('#atlas');
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.onclick = () => navigate('#' + btn.dataset.tab);
    });
    $('atlasQuickSubmit').onclick = () => {
      if (STATE.selectedAtlasNode && STATE.selectedAtlasNode.id) {
        prefillSubmitNode(STATE.selectedAtlasNode.id, STATE.selectedAtlasNode.dom);
      }
      navigate('#submit');
    };

    await loadData();
    syncSubmissionsToAtlas();
    window.addEventListener('hashchange', handleRoute);
    handleRoute();
  }

  init();
})();
