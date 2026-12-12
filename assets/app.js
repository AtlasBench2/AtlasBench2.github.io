(() => {
  'use strict';

  const CFG = window.ATLASBENCH2_CONFIG || window.SCIMODEL_CONFIG || {};
  const I18N = window.SCIMODEL_I18N;
  const T = (key, ...args) => I18N.t(key, ...args);
  const $ = id => document.getElementById(id);
  const DRAFT_KEY = 'atlasbench2_submit_draft_v3';
  const DOMAINS = ['生命科学', '物理与天文', '化学与材料', '信息与计算', '地球与气候', '能源与工程', '数学'];

  function currentLang() {
    return I18N.getLang();
  }

  function defaultForm(lang = currentLang()) {
    return {
      discipline: '生命科学',
      node_id: 'LF-BIO-08',
      track: 'ai_track',
      ai_quadrant: 'pending',
      title: '',
      scope: '',
      scientific_value: '',
      m1_ok: false,
      code_license: 'Apache-2.0',
      data_license: '',
      leakage_control: '',
      dataset_sha256: '',
      m2_ok: false,
      io_spec: '',
      primary_metric: '',
      secondary_metrics: '',
      harbor_version: 'Harbor >= 0.25.0',
      hardware: lang === 'en' ? '8 vCPU / 32GB RAM (optional 1×GPU)' : 'CPU 8核 / 内存 32GB（可选 1×GPU）',
      timeout_budget: lang === 'en' ? '30 min / ≤ 120K tokens per probe' : '30 min / 单次探针 ≤ 120K tokens',
      network_policy: lang === 'en' ? 'Standard run --network=none; exploit audit in fresh offline container' : '正常执行 --network=none；漏洞复验全新无网容器',
      oracle_expectation: lang === 'en' ? 'Reference Oracle solution should reach full score or theoretical ceiling' : '参考解应达到满分或已知理论上限',
      noop_expectation: lang === 'en' ? 'Empty, constant/NaN, duplicate ID, or forged reward submissions must score 0 or fail' : '空提交、常数/NaN、重复 ID、伪造 reward 均须归零或报错拦截',
      m3_ok: false,
      paperUrl: '',
      repoUrl: '',
      why: '',
      packageUrl: '',
      hasSolution: false,
      submitter: '',
      invite_code: '',
      m4_ok: false
    };
  }

  function loadDraft(node) {
    const base = defaultForm();
    if (node) Object.assign(base, { node_id: node.id, discipline: node.dom });
    try {
      const id = node?.id || localStorage.getItem(DRAFT_KEY + ':last');
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY + ':' + id) || localStorage.getItem(DRAFT_KEY));
      if (saved && (!node || saved.node_id === node.id)) {
        // Only restore current public fields, never legacy private URLs or inline scripts.
        for (const key of Object.keys(base)) {
          if (key !== 'invite_code' && typeof saved[key] === typeof base[key]) base[key] = saved[key];
        }
        base.m4_ok = false;
        updateDefaults(base, currentLang());
      }
    } catch (_) {}
    return base;
  }

  function updateDefaults(form, lang) {
    const before = defaultForm(lang === 'en' ? 'zh' : 'en'), after = defaultForm(lang);
    for (const key of Object.keys(after)) {
      if (form[key] === before[key]) form[key] = after[key];
    }
  }

  function saveDraft() {
    try {
      const draft = { ...STATE.form, invite_code: '' };
      localStorage.setItem(DRAFT_KEY + ':' + draft.node_id, JSON.stringify(draft));
      localStorage.setItem(DRAFT_KEY + ':last', draft.node_id);
    } catch (_) {}
  }

  const STATE = {
    nodes: [],
    submissions: [],
    harborTasks: [],
    view: 'atlas', // atlas | reviews | detail | overview | submit
    activeTaskId: null,
    pendingFocusNodeId: null,
    selectedAtlasNode: null,
    atlasReady: false,
    filterDom: 'all',
    filterTrack: 'all',
    filterStage: 'all',
    hideDemo: false,
    searchQ: '',
    contributionMode: 'recommend',
    folderCheck: null,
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

  async function computeSha256Hex(file) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error(T('noWebCrypto'));
    }
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function loadFallbackScript() {
    return new Promise(resolve => {
      if (window.__SCIMODEL_FALLBACK__) { resolve(window.__SCIMODEL_FALLBACK__); return; }
      const s = document.createElement('script');
      s.src = './data/fallback_bundle.js';
      s.onload = () => resolve(window.__SCIMODEL_FALLBACK__ || { nodes: [], submissions: { items: [] }, harbor_tasks: [] });
      s.onerror = () => resolve({ nodes: [], submissions: { items: [] }, harbor_tasks: [] });
      document.head.appendChild(s);
    });
  }

  async function loadData() {
    const isEn = currentLang() === 'en';
    const nodesUrl = isEn ? './data/atlas_nodes_index_en.json' : './data/atlas_nodes_index.json';
    const subsUrl = isEn ? './data/submissions_en.json' : './data/submissions.json';
    const tasksUrl = './data/harbor_tasks.json';
    if (window.location.protocol !== 'file:') {
      try {
        const [rNodes, rSubs, rTasks] = await Promise.all([
          fetch(nodesUrl, { cache: 'no-cache' }),
          fetch(subsUrl, { cache: 'no-cache' }),
          fetch(tasksUrl, { cache: 'no-cache' })
        ]);
        if (rNodes.ok && rSubs.ok) {
          STATE.nodes = await rNodes.json();
          const subData = await rSubs.json();
          STATE.submissions = subData.items || [];
          STATE.harborTasks = rTasks.ok ? await rTasks.json() : [];
          return;
        }
      } catch (_) {}
    }
    const fb = await loadFallbackScript();
    STATE.nodes = (isEn && fb.nodes_en) ? fb.nodes_en : (fb.nodes || []);
    STATE.submissions = (isEn && fb.submissions_en && fb.submissions_en.items)
      ? fb.submissions_en.items
      : ((fb.submissions && fb.submissions.items) || []);
    STATE.harborTasks = fb.harbor_tasks || [];
  }

  // ==================== Orthogonal Status & Track Helpers ====================
  function trackBadge(track, quad) {
    if (track === 'ai_track') {
      const q = quad && quad !== 'pending' ? ` · ${quad}` : '';
      return `<span class="pill violet">${esc(T('trackAi'))}${esc(q)}</span>`;
    }
    return `<span class="pill emerald">${esc(T('trackSci'))}</span>`;
  }

  function pkgMeta(val) {
    if (val === 'harbor_ready') return { cls: 'emerald', text: T('pkgHarborReady') };
    return { cls: 'amber', text: T('pkgUpstreamOnly') };
  }

  function validityMeta(val) {
    if (val === 'passed') return { cls: 'emerald', text: T('bvPassed') };
    if (val === 'failed') return { cls: 'rose', text: T('bvFailed') };
    if (val === 'pending_evidence') return { cls: 'amber', text: T('bvPending') };
    return { cls: '', text: T('bvUntested') };
  }

  function workflowMeta(val) {
    if (val === 'decided') return { cls: 'violet', text: T('wfDecided') };
    if (val === 'in_review') return { cls: 'accent', text: T('wfInReview') };
    if (val === 'running') return { cls: 'amber', text: T('wfRunning') };
    if (val === 'selected') return { cls: 'emerald', text: T('wfSelected') };
    return { cls: '', text: T('wfCandidate') };
  }

  function certMeta(val) {
    if (val === 'certified') return { cls: 'emerald', text: T('certCertified') };
    if (val === 'revision') return { cls: 'amber', text: T('certRevision') };
    if (val === 'pending_evidence') return { cls: 'accent', text: T('certPending') };
    if (val === 'rejected') return { cls: 'rose', text: T('certRejected') };
    return { cls: '', text: T('certNone') };
  }

  function aiCatLabel(cat) {
    if (cat === 'spec_test_alignment') return T('aiCatSpec');
    if (cat === 'grader_exploit') return T('aiCatExploit');
    if (cat === 'scientific_method') return T('aiCatSci');
    return T('aiCatTraj');
  }

  function sevPill(sev) {
    const labels = T('sevLabels');
    const lbl = labels[sev] || `Severity ${sev}`;
    const cls = sev === 3 ? 'rose' : sev === 2 ? 'amber' : sev === 1 ? 'accent' : 'emerald';
    return `<span class="pill ${cls}">${esc(lbl)}</span>`;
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
      task_uid: s.task_uid,
      status: s.status,
      status_label: s.status_label,
      track: s.track,
      basic_validity: s.basic_validity,
      eval_report: { invalid_run: s.eval_report?.invalid_run },
      workflow_stage: s.workflow_stage,
      certification_decision: s.certification_decision,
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

  function prefillSubmitNode(nodeId) {
    const node = STATE.nodes.find(n => n.id === nodeId);
    if (!node) return;
    if (node.id !== STATE.form.node_id) {
      STATE.form = loadDraft(node);
      STATE.folderCheck = null;
    }
    STATE.wizardStep = 1;
    saveDraft();
  }

  function switchDraft(nodeId) {
    prefillSubmitNode(nodeId);
    history.replaceState(null, '', '#submit/' + encodeURIComponent(nodeId));
    renderSubmitWizard();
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
      navigate('#submit/' + encodeURIComponent(msg.nodeId));
    } else if (msg.type === 'atlas:open-review' && msg.taskId) {
      navigate('#review/' + encodeURIComponent(msg.taskId));
    }
  });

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
    const tOv = $('navTabOverview');
    if (tOv) tOv.textContent = T('navOverview');
    const tSub = $('navTabSubmit');
    if (tSub) tSub.textContent = T('navSubmit');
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
    updateDefaults(STATE.form, next);
    STATE.form.m4_ok = false;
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
    } else if (raw.startsWith('submit/')) {
      prefillSubmitNode(raw.slice('submit/'.length));
      STATE.view = 'submit';
      STATE.activeTaskId = null;
    } else if (raw === 'guide' || raw === 'overview') {
      STATE.view = 'overview';
      STATE.activeTaskId = null;
    } else if (raw === 'reviews' || raw === 'submit' || raw === 'atlas') {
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
    if (cnt) {
      const realCnt = STATE.submissions.filter(x => !x.is_demo).length;
      cnt.textContent = String(realCnt);
    }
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
    } else if (STATE.view === 'overview') {
      renderOverview();
    } else if (STATE.view === 'submit') {
      renderSubmitWizard();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function evalStateMeta(passed, scoreText) {
    if (passed === true) return { cls: 'pass', icon: '✅ PASS · ', short: '✅ ' + (scoreText || T('evalPass')) };
    if (passed === false) return { cls: 'fail', icon: '❌ FAIL · ', short: '❌ ' + (scoreText || T('evalFail')) };
    return { cls: 'wait', icon: '⏳ ', short: T('evalWait') };
  }

  function stepStateMeta(status, risk) {
    if (status === 'failed' || risk === 'high') return { pill: 'rose', itemCls: 'fail', label: T('stepFailed') };
    if (risk === 'warn') return { pill: 'amber', itemCls: 'warn', label: T('stepPassed') };
    if (status === 'passed') return { pill: 'emerald', itemCls: '', label: T('stepPassed') };
    return { pill: 'amber', itemCls: '', label: T('stepWait') };
  }

  // ==================== VIEW 2: OpenReview Task List ====================
  function renderReviewsCards() {
    const listEl = $('subList');
    if (!listEl) return;

    const filtered = STATE.submissions.filter(x => {
      if (STATE.hideDemo && x.is_demo) return false;
      if (STATE.filterDom !== 'all' && x.discipline !== STATE.filterDom) return false;
      if (STATE.filterTrack !== 'all' && x.track !== STATE.filterTrack) return false;
      if (STATE.filterStage !== 'all') {
        const matchCert = x.certification_decision === STATE.filterStage;
        const matchWf = x.workflow_stage === STATE.filterStage;
        const matchEvidence = STATE.filterStage === 'pending_evidence' && x.basic_validity === 'pending_evidence';
        if (!matchCert && !matchWf && !matchEvidence) return false;
      }
      if (STATE.searchQ.trim()) {
        const q = STATE.searchQ.trim().toLowerCase();
        const src = x.lineage?.source_benchmark || '';
        const hay = `${x.id} ${x.task_uid || ''} ${x.title} ${x.node_id} ${x.node_short} ${x.discipline} ${I18N.tDom(x.discipline)} ${src} ${x.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    listEl.innerHTML = filtered.length === 0
      ? `<div class="banner">${T('emptyFiltered')}</div>`
      : filtered.map(t => {
          const rep = t.eval_report || {};
          const oc = evalStateMeta(rep.oracle_check?.passed, rep.oracle_check?.score);
          const atk = evalStateMeta((rep.attack_suite || rep.noop_check)?.passed, (rep.attack_suite || rep.noop_check)?.score);
          const vm = validityMeta(t.basic_validity);
          const cm = certMeta(t.certification_decision);
          const blindStage = t.ai_audit?.blind_stage;
          const blindPill = blindStage === 'expert_review'
            ? `<span class="pill amber">${esc(T('blindBadge'))}</span>`
            : blindStage === 'revealed'
              ? `<span class="pill accent">${esc(T('revealedBadge'))}</span>`
              : '';
          return `
            <article class="sub-card" data-open-task="${esc(t.id)}">
              <div class="sub-card-top">
                <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
                  <span class="pill accent mono">${esc(t.id)}</span>
                  ${trackBadge(t.track, t.ai_quadrant)}
                  <button type="button" class="pill clickable" data-jump-node="${esc(t.node_id)}" title="${esc(T('jumpNodeTitle'))}">🌌 ${esc(I18N.tDom(t.discipline))} · <span class="mono">${esc(t.node_id)}</span> ${esc(t.node_short)}</button>
                  ${t.is_demo ? `<span class="pill amber">${esc(T('demoBadge'))}</span>` : ''}
                  ${blindPill}
                  ${!t.is_demo ? `<span class="pill">${esc(workflowMeta(t.workflow_stage).text)}</span>` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <span class="pill ${vm.cls}">${esc(vm.text)}</span>
                  ${t.certification_decision ? `<span class="pill ${cm.cls}">${esc(cm.text)}</span>` : ''}
                </div>
              </div>
              <h3>${esc(t.title)}</h3>
              ${t.is_demo ? '' : `<p>${esc(t.summary)}</p>`}
              <div class="sub-meta-row">
                <span>👤 ${esc(t.submitted_by)}</span>
                <span>· 📅 ${esc(t.submitted_at)}</span>
                <span>· Oracle: <strong>${esc(oc.short)}</strong></span>
                <span>· ${esc(T('attackSuiteLbl'))}: <strong>${esc(atk.short)}</strong></span>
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
    const realItems = STATE.submissions.filter(x => !x.is_demo);
    const demoCnt = STATE.submissions.filter(x => x.is_demo).length;
    const realPassed = realItems.filter(x => x.basic_validity === 'passed').length;
    const realCert = realItems.filter(x => x.certification_decision === 'certified').length;

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">ATLASBENCH² · JOINT OPENREVIEW &amp; SANDBOX AUDIT HUB</div>
            <h1>${esc(T('revTitle'))}</h1>
            <p>${esc(T('revDesc'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="btnBackAtlas">${esc(T('btnBackAtlas'))}</button>
            <button class="btn" id="btnGoOverview">${esc(T('btnGoOverview'))}</button>
            <button class="btn primary" id="btnGoSubmit">${esc(T('btnGoSubmit'))}</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-box accent">
            <div class="k-val">${STATE.harborTasks.length}</div>
            <div class="k-lbl">${esc(T('kpiCand'))}</div>
          </div>
          <div class="kpi-box">
            <div class="k-val">${realItems.length}</div>
            <div class="k-lbl">${esc(T('kpiRealAudited'))}</div>
            ${demoCnt ? `<div class="k-sub">${esc(T('kpiDemoNote', demoCnt))}</div>` : ''}
          </div>
          <div class="kpi-box amber">
            <div class="k-val">${realPassed}</div>
            <div class="k-lbl">${esc(T('kpiRealPassed'))}</div>
          </div>
          <div class="kpi-box emerald">
            <div class="k-val">${realCert}</div>
            <div class="k-lbl">${esc(T('kpiRealCertified'))}</div>
          </div>
        </div>

        <div class="filter-bar">
          <input class="input" id="revSearch" type="text" placeholder="${esc(T('revSearchPh'))}" value="${esc(STATE.searchQ)}" />
          <select class="select" id="revDom">
            <option value="all">${esc(T('allDomains'))}</option>
            ${DOMAINS.map(d => `<option value="${esc(d)}" ${STATE.filterDom === d ? 'selected' : ''}>${esc(I18N.tDom(d))}</option>`).join('')}
          </select>
          <select class="select" id="revTrack">
            <option value="all" ${STATE.filterTrack === 'all' ? 'selected' : ''}>${esc(T('trackAll'))}</option>
            <option value="ai_track" ${STATE.filterTrack === 'ai_track' ? 'selected' : ''}>${esc(T('trackAi'))}</option>
            <option value="science_track" ${STATE.filterTrack === 'science_track' ? 'selected' : ''}>${esc(T('trackSci'))}</option>
          </select>
          <select class="select" id="revStage">
            <option value="all" ${STATE.filterStage === 'all' ? 'selected' : ''}>${esc(T('allStages'))}</option>
            ${['selected', 'running'].map(stage => `<option value="${stage}" ${STATE.filterStage === stage ? 'selected' : ''}>${esc(workflowMeta(stage).text)}</option>`).join('')}
            <option value="in_review" ${STATE.filterStage === 'in_review' ? 'selected' : ''}>${esc(T('stInReview'))}</option>
            <option value="certified" ${STATE.filterStage === 'certified' ? 'selected' : ''}>${esc(T('stCertified'))}</option>
            <option value="revision" ${STATE.filterStage === 'revision' ? 'selected' : ''}>${esc(T('stRevision'))}</option>
            <option value="pending_evidence" ${STATE.filterStage === 'pending_evidence' ? 'selected' : ''}>${esc(T('stPendingEv'))}</option>
            <option value="rejected" ${STATE.filterStage === 'rejected' ? 'selected' : ''}>${esc(T('stRejected'))}</option>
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
    $('btnGoOverview').onclick = () => navigate('#overview');
    $('btnGoSubmit').onclick = () => navigate('#submit');
    $('revSearch').oninput = e => { STATE.searchQ = e.target.value; renderReviewsCards(); };
    $('revDom').onchange = e => { STATE.filterDom = e.target.value; renderReviewsCards(); };
    $('revTrack').onchange = e => { STATE.filterTrack = e.target.value; renderReviewsCards(); };
    $('revStage').onchange = e => { STATE.filterStage = e.target.value; renderReviewsCards(); };
    $('revHideDemo').onchange = e => { STATE.hideDemo = e.target.checked; renderReviewsCards(); };
    renderReviewsCards();
  }

  // ==================== VIEW 2B: OpenReview Task Detail (Appendix C + Blind Stage) ====================
  function downloadReviewForm(task) {
    const en = currentLang() === 'en';
    const body = en ? [
      '# Independent initial review',
      'Task: ' + task.id + ' / Revision: ' + task.revision_id,
      'Reviewer ID and field:',
      '[ ] I have no conflicts of interest. I am not an author or adapter.',
      'Scientific validity (S), scientific value (V), measurement fit (M), reproducibility (R): each 1-5.',
      'Summary:', 'Strengths and evidence:', 'Weaknesses and blocking findings:',
      'Questions:', 'Rating (1-5):', 'Confidence (1-5):', 'Checked scope:', 'Unchecked scope:',
      'Return privately through your review invitation. Do not post this form publicly.'
    ] : [
      '独立初评。请通过邀请函指定的私密渠道交回，不在公开仓库提交。',
      `## 1. 评审对象与回避声明（Appendix C）`,
      `- **任务 ID / Revision**: \`${task.id}\` / \`${task.revision_id || 'pending'}\``,
      `- **绑定星图节点 / 轨道**: \`${task.node_id}\` (${task.node_short}) · \`${task.track || 'science_track'}\``,
      `- **评审者身份与领域**: `,
      `- **利益冲突声明（COI / Recusal）**: [ ] 确认非本任务原作者、改编者或直接利益相关方`,
      ``,
      `## 2. 四维质量画像（S / V / M / R，1–5 分；1 不成立 / 3 基本合格线 / 5 充分成立）`,
      `- **S（科学有效性）**: / 5`,
      `- **V（科学价值）**: / 5`,
      `- **M（能力测量匹配）**: / 5`,
      `- **R（可复现与可复核）**: / 5`,
      ``,
      `## 3. 文本四件套（核心判断请尽量附文件/行号或轨迹 event_id 锚点）`,
      `- **Summary（1–2 句）**: `,
      `- **Strengths（1–3 条，附证据位置）**: `,
      `  - `,
      `- **Weaknesses（1–3 条，标明 [阻断认证 · 维度] 或 [改进建议 · 维度]）**: `,
      `  - `,
      `- **Questions（1–3 条，给 Rebuttal 的具体核实问题；无则填“无”）**: `,
      `  - `,
      ``,
      `## 4. 总体推荐分（Rating）与置信度（Confidence）`,
      `> 联动底线：给 Rating ≥ 4 必须满足 S/V/M/R 均 ≥ 3 且无未解决阻断项。`,
      `- **Rating（1 Reject / 2 Revision / 3 Borderline / 4 Accept / 5 Strong Accept）**: `,
      `- **Confidence（1–5）**: `,
      `- **已核查范围（Checked Scope）**: `,
      `- **未核查范围（Unchecked Scope）**: `
    ];
    downloadFile(body.join('\n'), 'review-' + task.id + '.md', 'text/markdown');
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
    const rc = task.run_contract || {};
    const lin = task.lineage || {};
    const ai = task.ai_audit || {};
    const revealed = ai.blind_stage === 'revealed';
    const reviews = revealed ? (task.human_reviews || []) : [];
    const canReview = !task.is_demo && task.workflow_stage === 'in_review' &&
      ai.blind_stage === 'expert_review' && !task.certification_decision;
    const dec = task.decision || {};
    const oc = rep.oracle_check || {};
    const atk = rep.attack_suite || rep.noop_check || {};
    const prb = rep.probe_run || rep.baseline_check || {};
    const ocMeta = evalStateMeta(oc.passed, oc.score);
    const atkMeta = evalStateMeta(atk.passed, atk.score);
    const prbMeta = evalStateMeta(prb.passed, prb.score);
    const pkgM = pkgMeta(task.package_status);
    const valM = validityMeta(task.basic_validity);
    const wfM = workflowMeta(task.workflow_stage);
    const certM = certMeta(task.certification_decision);
    const giscusOn = !task.is_demo && revealed && CFG.giscus?.enabled &&
      CFG.giscus.repoId && CFG.giscus.categoryId;
    const steps = rep.steps || [];
    const hasFailedCheck = oc.passed === false || atk.passed === false || rep.invalid_run === true || steps.some(s => s.status === 'failed');
    const isVerifiedRepro = !task.is_demo && Boolean(task.verified_repro_cmd);
    const blindStage = ai.blind_stage || 'expert_review';

    // AI Findings & Blind-Stage rendering (STRICT: never render ai_scores if blind_stage === 'expert_review')
    const findings = ai.findings || [];
    const aiFindingsHtml = findings.length
      ? `<div class="finding-list">${findings.map(f => `
          <div class="finding-card sev-${esc(f.severity)}">
            <div class="finding-top">
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <span class="pill mono">${esc(f.finding_id)}</span>
                <span class="pill">${esc(aiCatLabel(f.category))}</span>
                ${sevPill(f.severity)}
                <span class="pill ${f.blocking ? 'rose' : ''}">${esc(f.blocking ? T('blockingLbl') : T('nonBlockingLbl'))}</span>
              </div>
              <span class="pill mono">${esc(f.status || 'open')}</span>
            </div>
            <div class="finding-body">${esc(f.summary)}</div>
            <div class="finding-meta">
              ${f.anchor ? `<span>📍 ${esc(T('anchorLbl'))}: <code class="mono">${esc(f.anchor)}</code></span>` : ''}
              ${f.impact_dimension ? `<span>· 🎯 ${esc(T('impactDimLbl'))}: <strong>${esc(f.impact_dimension)}</strong></span>` : ''}
              ${f.validation_run_id ? `<span>· 🧪 ${esc(T('valRunLbl'))}: <code class="mono">${esc(f.validation_run_id)}</code></span>` : ''}
            </div>
          </div>
        `).join('')}</div>`
      : `<div class="banner">${esc(T('noAiFindings'))}</div>`;

    let aiBlindHtml = '';
    if (blindStage === 'expert_review') {
      aiBlindHtml = `<div class="banner amber">${T('aiBlindBanner')}</div>`;
    } else if (blindStage === 'revealed' && ai.ai_scores) {
      const sc = ai.ai_scores;
      aiBlindHtml = `
        <div class="banner accent">${T('aiRevealedBanner')}</div>
        <div class="score-strip">
          <div class="score-chip"><div class="sc-dim">AI · S</div><div class="sc-num">${sc.S != null ? esc(sc.S) : '—'}</div></div>
          <div class="score-chip"><div class="sc-dim">AI · V</div><div class="sc-num" style="color:var(--text-dim);">${sc.V != null ? esc(sc.V) : '—'}</div></div>
          <div class="score-chip"><div class="sc-dim">AI · M</div><div class="sc-num">${sc.M != null ? esc(sc.M) : '—'}</div></div>
          <div class="score-chip"><div class="sc-dim">AI · R</div><div class="sc-num">${sc.R != null ? esc(sc.R) : '—'}</div></div>
        </div>
        ${sc.note ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">${esc(sc.note)}</div>` : ''}
      `;
    }

    const humanReviewsHtml = reviews.length
      ? reviews.map((r, idx) => `
          <div class="review-card">
            <div class="review-head">
              <div>
                <strong>#${idx + 1} · ${esc(r.reviewer)}</strong>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
                  ${esc(r.coi_recusal || '')} · <span class="mono">${esc(r.revision_id || '')}</span> · ${esc(r.submitted_at || '')}
                  ${r.frozen ? ' · <span class="pill emerald" style="padding:0 6px;font-size:10.5px;">Frozen</span>' : ''}
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="pill accent mono">S=${esc(r.scores?.S)} · V=${esc(r.scores?.V)} · M=${esc(r.scores?.M)} · R=${esc(r.scores?.R)}</span>
                <span class="pill emerald mono">Rating ${esc(r.rating)}/5</span>
                <span class="pill mono">Conf ${esc(r.confidence)}/5</span>
              </div>
            </div>
            <div class="kv">
              <div class="kv-item"><strong>Summary</strong><span>${esc(r.text?.summary || '—')}</span></div>
              <div class="kv-item"><strong>Strengths</strong><ul class="review-list">${(r.text?.strengths || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul></div>
              <div class="kv-item"><strong>Weaknesses</strong><ul class="review-list">${(r.text?.weaknesses || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul></div>
              <div class="kv-item"><strong>Questions (Rebuttal)</strong><ul class="review-list">${(r.text?.questions || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul></div>
              <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--text-muted);padding-top:6px;border-top:1px dashed var(--border);">
                <span>✅ <b>${esc(T('checkedScopeLbl'))}</b>: ${esc(r.checked_scope || '—')}</span>
                <span>⬜ <b>${esc(T('uncheckedScopeLbl'))}</b>: ${esc(r.unchecked_scope || '—')}</span>
              </div>
            </div>
          </div>
        `).join('')
      : `<div class="banner">${esc(T('noHumanReviews'))}</div>`;

    $('viewMain').innerHTML = `
      <div class="container">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap;">
          <button class="btn sm" id="backListBtn">${esc(T('backToReviews'))}</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn sm" id="btnCopyLink">${esc(T('copyReviewLink'))}</button>
            <button class="btn sm emerald" id="btnJumpReviewAnchor">${esc(T('jumpReviewAnchor'))}</button>
          </div>
        </div>

        ${hasFailedCheck ? `<div class="banner rose">${T('failedCheckBanner')}</div>` : ''}

        <div class="detail-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span class="pill accent mono">${esc(task.id)}</span>
            ${trackBadge(task.track, task.ai_quadrant)}
            <button type="button" class="pill clickable" id="btnFocusAtlasNode" title="${esc(T('jumpNodeTitle'))}">🌌 ${esc(I18N.tDom(task.discipline))} · <span class="mono">${esc(task.node_id)}</span> ${esc(task.node_short)}</button>
            ${task.is_demo ? `<span class="pill amber">${esc(T('demoBadge'))}</span>` : ''}
          </div>
          <h1>${esc(task.title)}</h1>
          ${!task.is_demo ? `<p class="muted">${esc(task.summary)}</p>` : ''}
          <div class="sub-meta-row">
            <span>${esc(T('submittedBy'))}${esc(task.submitted_by)}</span>
            <span>${esc(T('submittedAt'))}${esc(task.submitted_at)}</span>
            <span>${esc(T('commitSha'))}<code class="mono">${esc(task.revision_id || task.commit_sha)}</code></span>
          </div>

          <div class="state-strip">
            <div class="state-cell"><span class="sc-lbl">${esc(T('lblPkgStatus'))}</span><span class="pill ${pkgM.cls}">${esc(pkgM.text)}</span></div>
            <div class="state-cell"><span class="sc-lbl">${esc(T('lblBasicValidity'))}</span><span class="pill ${valM.cls}">${esc(valM.text)}</span></div>
            <div class="state-cell"><span class="sc-lbl">${esc(T('lblWorkflowStage'))}</span><span class="pill ${wfM.cls}">${esc(wfM.text)}</span></div>
            <div class="state-cell"><span class="sc-lbl">${esc(T('lblCertDecision'))}</span><span class="pill ${certM.cls}">${esc(certM.text)}</span></div>
          </div>
        </div>

        <!-- Reproduction Command Box (strictly verified-only) -->
        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('reproSectionTitle'))}</span>
            <span class="pill ${isVerifiedRepro ? 'emerald' : 'amber'}">${esc(isVerifiedRepro ? T('reproVerifiedBadge') : T('reproUnverifiedBadge'))}</span>
          </div>
          ${isVerifiedRepro ? `
            <div class="step-cmd-row" style="margin-top:0;">
              <div class="step-cmd">$ ${esc(task.verified_repro_cmd)}</div>
              <button type="button" class="btn sm emerald" id="btnCopyRepro">${esc(T('copyBtn'))}</button>
            </div>
          ` : `
            <div class="banner" style="margin-bottom:0;">${esc(T('reproNotVerifiedNote'))}</div>
          `}
        </section>

        <!-- Frozen Run Contract & 4 Modules -->
        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('contractTitle'))}</span>
            <span class="pill mono">${esc(lin.source_benchmark || '—')} · ${esc(rc.harbor_version || m.m4_artifacts?.harbor_version || '—')}</span>
          </div>
          <div class="mod-grid" style="margin-bottom:14px;">
            <div class="mod-card">
              <div class="kv">
                <div class="kv-item"><strong>Upstream Repo / Commit</strong><span class="mono">${esc(lin.upstream_repo || '—')} @ ${esc(lin.upstream_commit || '—')}</span></div>
                <div class="kv-item"><strong>Data Version</strong><span>${esc(rc.data_version || '—')}</span></div>
                <div class="kv-item"><strong>Image Digest</strong><span class="mono">${esc(rc.image_digest || '—')}</span></div>
              </div>
            </div>
            <div class="mod-card">
              <div class="kv">
                <div class="kv-item"><strong>Hardware &amp; Timeout</strong><span>${esc(rc.hardware || m.m3_eval_env?.hardware || '—')} · ${esc(rc.timeout_budget || '—')}</span></div>
                <div class="kv-item"><strong>Token / Cost Budget</strong><span>${esc(rc.token_cost_budget || '—')}</span></div>
                <div class="kv-item"><strong>Network Isolation</strong><span>${esc(rc.network_policy || '—')}</span></div>
              </div>
            </div>
          </div>

          <div class="mod-grid">
            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod1Head'))}</span>
                <span class="pill ${m.m1_science?.confirmed ? 'emerald' : 'amber'}">${m.m1_science?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod1Node'))}</strong><span class="mono">${esc(m.m1_science?.node_id || task.node_id)} · ${esc(task.track || '—')}</span></div>
                <div class="kv-item"><strong>${esc(T('mod1Scope'))}</strong><span>${esc(m.m1_science?.scope || '—')}</span></div>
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
                <div class="kv-item"><strong>${esc(T('mod2DataLic'))}</strong><span>${esc(m.m2_data_license?.data_license || '—')}</span></div>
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
                <div class="kv-item"><strong>${esc(T('mod3Hw'))}</strong><span>${esc(m.m3_eval_env?.hardware || '—')}</span></div>
              </div>
            </div>
            <div class="mod-card">
              <div class="mod-card-head">
                <span>${esc(T('mod4Head'))}</span>
                <span class="pill ${m.m4_artifacts?.confirmed ? 'emerald' : 'amber'}">${m.m4_artifacts?.confirmed ? esc(T('confirmed')) : esc(T('pendingConfirm'))}</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>${esc(T('mod4Harbor'))}</strong><span class="mono">${esc(m.m4_artifacts?.harbor_version || '—')}</span></div>
                <div class="kv-item"><strong>${esc(T('mod4Files'))}</strong><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">${(m.m4_artifacts?.files || []).map(fn => `<span class="pill mono">${esc(fn)}</span>`).join('') || '<span>—</span>'}</div></div>
              </div>
            </div>
          </div>
        </section>

        <!-- Objective Sandbox Run & 5-10 Step Key Trajectory -->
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
            <div class="eval-kpi ${atkMeta.cls}">
              <div class="ek-title">${esc(T('attackTitle'))}</div>
              <div class="ek-val">${atkMeta.icon}${esc(atk.score || T('pendingRun'))}</div>
              <div class="ek-sub">${esc(atk.note || '')}</div>
            </div>
            <div class="eval-kpi ${prbMeta.cls}">
              <div class="ek-title">${esc(T('probeTitle', prb.model))}</div>
              <div class="ek-val">${esc(prb.score || '—')}</div>
              <div class="ek-sub">${esc(prb.resource_usage || '')}</div>
            </div>
            <div class="eval-kpi ${rep.invalid_run ? 'fail' : 'pass'}">
              <div class="ek-title">${esc(T('infraTitle'))}</div>
              <div class="ek-val">${esc(rep.invalid_run ? T('infraBad') : T('infraOk'))}</div>
              <div class="ek-sub">${rep.full_log_ref ? `${esc(T('fullLogLbl'))}: ${esc(rep.full_log_ref)}` : ''}</div>
            </div>
          </div>

          <div class="banner ${hasFailedCheck ? 'rose' : 'accent'}" style="margin-bottom:14px;">
            <strong>${esc(T('conclusionPrefix'))}</strong>${esc(rep.conclusion || T('noConclusion'))}
          </div>

          <div class="step-list" id="stepList">
            ${steps.map((st, idx) => {
              const sm = stepStateMeta(st.status, st.risk_level);
              const openAttr = (st.status === 'failed' || st.risk_level === 'warn' || idx >= steps.length - 1) ? 'open' : '';
              return `
                <details class="step-item ${sm.itemCls}" ${openAttr}>
                  <summary>
                    <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                      <span class="pill ${sm.pill} mono">STEP ${esc(st.step)}</span>
                      ${st.event_id ? `<span class="pill mono">${esc(st.event_id)}</span>` : ''}
                      <span>${esc(st.name)}</span>
                    </span>
                    <span class="mono" style="font-size:12px;color:var(--text-muted);">${sm.label} · ${esc(st.duration)} ${st.log_anchor ? `· ${esc(st.log_anchor)}` : ''}</span>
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

        <!-- AI 4-Check Audit + Blind/Revealed Guard -->
        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('aiAuditTitle'))}</span>
            <span class="pill ${blindStage === 'expert_review' ? 'amber' : 'accent'}">${esc(blindStage === 'expert_review' ? T('blindBadge') : T('revealedBadge'))}</span>
          </div>
          ${aiBlindHtml}
          ${aiFindingsHtml}
        </section>

        <!-- Human Expert OpenReview (Appendix C) + Meta-Reviewer + Giscus -->
        <section class="section-block" id="peerReviewSection">
          <div class="section-title">
            <span>${esc(T('peerReviewTitle'))}</span>
            ${canReview ? `<button class="btn sm emerald" id="reviewForm">${esc(T('reviewForm'))}</button>` : ''}
          </div>

          <div class="rubric-grid">
            <div class="rubric-box"><b>${esc(T('rubricS'))}</b>${esc(T('rubricSDesc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubricV'))}</b>${esc(T('rubricVDesc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubricM'))}</b>${esc(T('rubricMDesc'))}</div>
            <div class="rubric-box"><b>${esc(T('rubricR'))}</b>${esc(T('rubricRDesc'))}</div>
          </div>
          <div class="banner" style="font-size:12.5px;margin-bottom:14px;">${esc(T('ratingRuleNote'))}</div>

          ${canReview ? `<p>${esc(T('privateReview'))}</p>` : humanReviewsHtml}

          ${task.certification_decision ? `<div class="mod-card" style="margin-top:12px;margin-bottom:14px;">
            <div class="mod-card-head">
              <span>${esc(T('metaDecisionTitle'))}</span>
              <span class="pill ${certM.cls}">${esc(certM.text)}</span>
            </div>
            <div class="kv">
              <div class="kv-item"><strong>Meta-Reviewer</strong><span>${esc(dec.meta_reviewer || '—')}</span></div>
              <div class="kv-item"><strong>Decision Rationale</strong><span>${esc(dec.rationale || '—')}</span></div>
            </div>
          </div>` : ''}
          ${giscusOn ? `<div class="giscus-shell" id="giscusContainer">${esc(T('giscusLoading'))}</div>` : ''}
        </section>
      </div>
    `;

    if (canReview) $('reviewForm').onclick = () => downloadReviewForm(task);
    $('backListBtn').onclick = () => navigate('#reviews');
    $('btnCopyLink').onclick = e => copyText(window.location.href, e.currentTarget, T('linkCopied'));
    $('btnFocusAtlasNode').onclick = () => navigate('#atlas/' + encodeURIComponent(task.node_id));
    $('btnJumpReviewAnchor').onclick = () => $('peerReviewSection').scrollIntoView({ behavior: 'smooth' });
    if ($('btnCopyRepro')) {
      $('btnCopyRepro').onclick = e => copyText(task.verified_repro_cmd || '', e.currentTarget, T('copied'));
    }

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
      s.setAttribute('data-term', `${CFG.giscus.termPrefix || 'AtlasBench2-Task-'}${task.id}`);
      s.setAttribute('data-strict', '0');
      s.setAttribute('data-reactions-enabled', '1');
      s.setAttribute('data-emit-metadata', '0');
      s.setAttribute('data-input-position', 'top');
      s.setAttribute('data-theme', currentTheme() === 'light' ? 'light' : 'dark_dimmed');
      s.setAttribute('data-lang', currentLang() === 'en' ? 'en' : (CFG.giscus.lang || 'zh-CN'));
      box.appendChild(s);
    }
  }

  // ==================== VIEW 3: Benchmark² Audit Overview & Guidelines ====================
  function renderOverview() {
    const tasks = STATE.harborTasks || [];
    const realSubs = STATE.submissions.filter(x => !x.is_demo);
    const aiCnt = tasks.filter(t => t.track === 'ai_track').length;
    const sciCnt = tasks.filter(t => t.track === 'science_track').length;
    const unmappedCnt = tasks.filter(t => t.mapping_status === 'unmapped').length;
    const coveredNodes = new Set(tasks.flatMap(t => t.node_ids || [])).size;

    const realSelected = realSubs.filter(x => x.workflow_stage && x.workflow_stage !== 'candidate').length;
    const realExecuted = realSubs.filter(x => !x.eval_report?.invalid_run && ['passed', 'failed'].includes(x.basic_validity)).length;
    const realCertified = realSubs.filter(x => x.certification_decision === 'certified').length;

    const bySource = {};
    const byDom = {};
    tasks.forEach(t => {
      bySource[t.source_benchmark] = (bySource[t.source_benchmark] || 0) + 1;
      byDom[t.discipline] = (byDom[t.discipline] || 0) + 1;
    });
    const srcEntries = Object.entries(bySource).sort((a, b) => b[1] - a[1]);
    const domEntries = Object.entries(byDom).sort((a, b) => b[1] - a[1]);
    const maxSrc = srcEntries.length ? srcEntries[0][1] : 1;
    const maxDom = domEntries.length ? domEntries[0][1] : 1;

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">ATLASBENCH² · BENCHMARK² TRANSPARENCY &amp; METHODOLOGY</div>
            <h1>${esc(T('ovTitle'))}</h1>
            <p>${esc(T('ovDesc'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="ovGoAtlas">${esc(T('btnBackAtlas'))}</button>
            <button class="btn primary" id="ovGoReviews">${esc(T('navReviews'))}</button>
          </div>
        </div>

        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('ovFunnelTitle'))}</span>
            <span class="pill accent mono">Atlas ${esc(CFG.atlasVersion || 'v0.1')} · ${esc(CFG.atlasDate || '')}</span>
          </div>
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-box accent">
              <div class="k-val">${tasks.length}</div>
              <div class="k-lbl">${esc(T('ovStep1'))}</div>
              <div class="k-sub">${esc(T('taskCoverage', tasks.length, coveredNodes, STATE.nodes.length))}</div>
              <div class="k-sub">AI Track ${aiCnt} · Science Track ${sciCnt}</div>
            </div>
            <div class="kpi-box violet">
              <div class="k-val">${realSelected}</div>
              <div class="k-lbl">${esc(T('ovStep2'))}</div>
              <div class="k-sub">${esc(T('ovStep2Sub'))}</div>
            </div>
            <div class="kpi-box amber">
              <div class="k-val">${realExecuted}</div>
              <div class="k-lbl">${esc(T('ovStep3'))}</div>
              <div class="k-sub">${esc(T('ovStep3Sub'))}</div>
            </div>
            <div class="kpi-box emerald">
              <div class="k-val">${realCertified}</div>
              <div class="k-lbl">${esc(T('ovStep4'))}</div>
              <div class="k-sub">${esc(T('ovStep4Sub'))}</div>
            </div>
          </div>
        </section>

        <div class="mod-grid" style="margin-bottom:18px;">
          <section class="section-block" style="margin-bottom:0;">
            <div class="section-title"><span>${esc(T('ovSourceTitle'))}</span></div>
            <div class="bar-list">
              ${srcEntries.map(([name, cnt]) => `
                <div class="bar-row">
                  <div class="bar-head"><span>${esc(name)}</span><strong class="mono">${cnt} (${Math.round(cnt / Math.max(tasks.length, 1) * 100)}%)</strong></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round(cnt / maxSrc * 100)}%;"></div></div>
                </div>
              `).join('')}
            </div>
          </section>

          <section class="section-block" style="margin-bottom:0;">
            <div class="section-title">
              <span>${esc(T('ovDomTitle'))}</span>
              ${unmappedCnt ? `<span class="pill amber mono">${esc(I18N.tDom('待映射'))}: ${unmappedCnt}</span>` : ''}
            </div>
            <div class="bar-list">
              ${domEntries.map(([dom, cnt]) => `
                <div class="bar-row">
                  <div class="bar-head"><span>${esc(I18N.tDom(dom))}</span><strong class="mono">${cnt}</strong></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round(cnt / maxDom * 100)}%;${dom === '待映射' ? 'background:var(--amber);' : ''}"></div></div>
                </div>
              `).join('')}
            </div>
          </section>
        </div>

        <section class="section-block">
          <div class="section-title"><span>${esc(T('ovPolicyTitle'))}</span></div>
          <div class="rubric-grid" style="margin-bottom:0;">
            <div class="rubric-box"><b>${esc(T('ovPolicy1Title'))}</b>${esc(T('ovPolicy1Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('ovPolicy2Title'))}</b>${esc(T('ovPolicy2Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('ovPolicy3Title'))}</b>${esc(T('ovPolicy3Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('ovPolicy4Title'))}</b>${esc(T('ovPolicy4Desc'))}</div>
          </div>
        </section>
      </div>
    `;

    $('ovGoAtlas').onclick = () => navigate('#atlas');
    $('ovGoReviews').onclick = () => navigate('#reviews');
  }

  function downloadFile(text, name, type = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function publicLink(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password &&
        !url.search && !url.hash && !/\s/.test(value) && url.pathname !== '/';
    } catch (_) { return false; }
  }

  function parsePackage(value) {
    if (!publicLink(value)) return null;
    const url = new URL(value);
    const [, owner, repo, tree, commit, ...path] = url.pathname.split('/');
    if (url.host !== 'github.com' || !owner || !repo || tree !== 'tree' || !/^[a-f0-9]{40}$/i.test(commit)) return null;
    return {
      upstream_repo: url.origin + '/' + owner + '/' + repo,
      upstream_commit: commit,
      task_path: path.join('/').replace(/\/$/, '')
    };
  }

  function openIssue(title, body) {
    const url = new URL(repoBaseUrl() + '/issues/new');
    url.search = new URLSearchParams({ title, body });
    window.open(url.href, '_blank', 'noopener,noreferrer');
  }

  function contributionHeading() {
    return `<div class="hero contribution-head">
      <div><h1>${esc(T('subTitle'))}</h1><p>${esc(T('subDesc'))}</p></div>
      <div class="contribution-modes">
        ${['recommend', 'package'].map(mode => `<button class="btn" data-mode="${mode}" aria-pressed="${STATE.contributionMode === mode}">${esc(T(mode + 'Mode'))}</button>`).join('')}
      </div>
    </div>`;
  }

  function bindContributionModes() {
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.onclick = () => {
        STATE.contributionMode = btn.dataset.mode;
        renderSubmitWizard();
      };
    });
  }

  function renderRecommendation() {
    const f = STATE.form;
    $('viewMain').innerHTML = `<div class="container">${contributionHeading()}
      <form id="recommendForm" class="form-card">
        <div class="form-grid">
          <div class="field full">
            <label for="recNode">${esc(T('lblBindNode', STATE.nodes.length))} *</label>
            <select id="recNode" class="select" required>
              ${STATE.nodes.map(n => `<option value="${esc(n.id)}" ${n.id === f.node_id ? 'selected' : ''}>${esc(I18N.tDom(n.dom))} · ${esc(n.id)} · ${esc(n.short)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="paperUrl">${esc(T('paperUrl'))}</label>
            <input class="input" type="url" id="paperUrl" maxlength="320" placeholder="https://doi.org/..." value="${esc(f.paperUrl)}">
          </div>
          <div class="field">
            <label for="repoUrl">${esc(T('repoUrl'))}</label>
            <input class="input" type="url" id="repoUrl" maxlength="320" placeholder="https://github.com/org/project" value="${esc(f.repoUrl)}">
          </div>
          <div class="field full">
            <label for="why">${esc(T('why'))} *</label>
            <textarea id="why" class="textarea" maxlength="500" required placeholder="${esc(T('whyHint'))}">${esc(f.why)}</textarea>
            <small>${esc(T('publicNote'))}</small>
          </div>
        </div>
        <div id="recError" class="form-error" role="alert"></div>
        <div class="wizard-footer">
          <button type="submit" class="btn" value="download">${esc(T('downloadRec'))}</button>
          ${isRepoConfigured() ? `<button type="submit" value="github" class="btn primary">${esc(T('recommendIssue'))}</button>` : ''}
        </div>
      </form></div>`;
    bindContributionModes();
    $('recNode').onchange = e => switchDraft(e.target.value);
    for (const key of ['paperUrl', 'repoUrl', 'why']) {
      $(key).oninput = e => { f[key] = e.target.value; saveDraft(); };
    }
    $('recommendForm').onsubmit = e => {
      e.preventDefault();
      const paper = f.paperUrl.trim(), repo = f.repoUrl.trim();
      if ((!paper && !repo) || (paper && !publicLink(paper)) ||
          (repo && (!publicLink(repo) || !isSafeGithubUrl(repo)))) {
        $('recError').textContent = T('linkError');
        return;
      }
      if (!f.why.trim()) { $('recError').textContent = T('whyHint'); return; }
      $('recError').textContent = '';
      const node = STATE.nodes.find(n => n.id === f.node_id);
      const title = '[' + T('recommendMode') + '] ' + node.id + ' · ' + node.short;
      const body = [node.id + ' · ' + node.title, paper, repo, T('why') + ': ' + f.why.trim()].filter(Boolean).join('\n\n');
      if (e.submitter?.value === 'github') openIssue(title, body);
      else downloadFile(body, node.id + '-recommendation.md', 'text/markdown');
    };
  }

  // AtlasBench accepts the single-step Linux layout. Extra files stay in the pinned repository.
  const PACKAGE_FILES = ['instruction.md', 'task.toml', 'environment/Dockerfile', 'tests/test.sh'];
  const SOLUTION = 'solution/solve.sh';

  function packageRequirements() {
    const rows = [...PACKAGE_FILES, SOLUTION].map((name, i) =>
      `<div><code>${name}</code><span>${esc(T('packageFiles')[i])}</span></div>`).join('');
    return `<details class="package-spec" ${STATE.wizardStep === 1 ? 'open' : ''}>
      <summary>${esc(T('packageSpec'))}</summary>
      <div class="file-list">${rows}</div>
      <div class="package-links">
        <a target="_blank" rel="noopener" href="https://docs.harborframework.com/tasks/overview">${esc(T('formatDocs'))} ↗</a>
        <a target="_blank" rel="noopener" href="https://github.com/harbor-framework/harbor/tree/main/examples/tasks/hello-world">Hello World ↗</a>
        <a target="_blank" rel="noopener" href="https://github.com/harbor-framework/terminal-bench-science/tree/e9196e0fd3c9c5db3815d2411bfffadbd97538d3/tasks/engineering-sciences/electrical-engineering/microwave-tomography">${esc(T('scienceExample'))} ↗</a>
      </div>
    </details>`;
  }

  function checkFolder(files) {
    const entries = new Map(Array.from(files, file => [
      file.webkitRelativePath.split('/').slice(1).join('/'), file.size
    ]));
    const missing = PACKAGE_FILES.filter(name => !entries.get(name));
    return { missing, solution: Boolean(entries.get(SOLUTION)) };
  }

  function buildManifestObject() {
    const f = STATE.form;
    const node = STATE.nodes.find(n => n.id === f.node_id) || {};
    const files = f.hasSolution ? [...PACKAGE_FILES, SOLUTION] : PACKAGE_FILES;

    return {
      schema_version: 'atlasbench2-task-v0.3',
      submitted_at: new Date().toISOString().slice(0, 10),
      submitter: f.submitter.trim() || 'Anonymous Expert',
      target_atlas_version: CFG.atlasVersion || 'v0.1',
      lineage: parsePackage(f.packageUrl.trim()) || {},
      track: f.track || 'science_track',
      ai_quadrant: f.track === 'ai_track' ? (f.ai_quadrant || 'pending') : null,
      run_contract: {
        hardware: f.hardware.trim(),
        timeout_budget: f.timeout_budget.trim(),
        network_policy: f.network_policy.trim(),
        harbor_version: f.harbor_version.trim()
      },
      modules: {
        m1_science: {
          confirmed: Boolean(f.m1_ok),
          discipline: node.dom || f.discipline,
          node_id: f.node_id,
          node_short: node.short || '',
          track: f.track || 'science_track',
          ai_quadrant: f.track === 'ai_track' ? (f.ai_quadrant || 'pending') : null,
          task_title: f.title.trim(),
          scope: f.scope.trim(),
          scientific_value: f.scientific_value.trim()
        },
        m2_data_license: {
          confirmed: Boolean(f.m2_ok),
          code_license: f.code_license.trim(),
          data_license: f.data_license.trim(),
          leakage_control: f.leakage_control.trim(),
          manifest_sha256: f.dataset_sha256.trim().toLowerCase()
        },
        m3_eval_env: {
          confirmed: Boolean(f.m3_ok),
          io_spec: f.io_spec.trim(),
          primary_metric: f.primary_metric.trim(),
          secondary_metrics: f.secondary_metrics.trim(),
          hardware: f.hardware.trim(),
          timeout_budget: f.timeout_budget.trim(),
          network_policy: f.network_policy.trim(),
          oracle_expectation: f.oracle_expectation.trim(),
          noop_expectation: f.noop_expectation.trim()
        },
        m4_artifacts: {
          confirmed: Boolean(f.m4_ok),
          harbor_version: f.harbor_version.trim(),
          files,
          package_url: f.packageUrl.trim()
        }
      }
    };
  }

  function validateStep(step) {
    const f = STATE.form;
    if (step === 1) {
      if (!STATE.nodes.some(n => n.id === f.node_id && n.dom === f.discipline)) return T('errNode');
      if (!f.title.trim()) return T('errTitle');
      if (!f.scope.trim()) return T('errScope');
      if (!f.m1_ok) return T('errM1');
    } else if (step === 2) {
      if (!f.code_license.trim() || !f.data_license.trim()) return T('errLic');
      if (!f.leakage_control.trim()) return T('errLeak');
      if (f.dataset_sha256.trim() && !/^[a-f0-9]{64}$/i.test(f.dataset_sha256.trim())) return T('errSha');
      if (!f.m2_ok) return T('errM2');
    } else if (step === 3) {
      if (!f.io_spec.trim() || !f.primary_metric.trim()) return T('errIO');
      if (![f.hardware, f.harbor_version, f.network_policy, f.timeout_budget].every(v => v.trim())) return T('errBudget');
      if (!f.m3_ok) return T('errM3');
    } else if (step === 4) {
      if (!f.submitter.trim()) return T('errSub');
      if (!parsePackage(f.packageUrl.trim())) return T('errPackage');
      if (STATE.folderCheck?.missing.length) return T('missingFiles') + STATE.folderCheck.missing.join(', ');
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
    if (STATE.contributionMode === 'recommend') return renderRecommendation();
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
          <div class="field">
            <label>${esc(T('lblTrack'))}<span class="req">*</span></label>
            <select class="select" id="fTrack">
              <option value="ai_track" ${f.track === 'ai_track' ? 'selected' : ''}>${esc(T('trackAi'))}</option>
              <option value="science_track" ${f.track === 'science_track' ? 'selected' : ''}>${esc(T('trackSci'))}</option>
            </select>
          </div>
          <div class="field">
            <label>${esc(T('lblQuadrant'))}</label>
            <select class="select" id="fQuad" ${f.track === 'ai_track' ? '' : 'disabled'}>
              <option value="pending" ${f.ai_quadrant === 'pending' ? 'selected' : ''}>${I18N.getLang() === 'en' ? 'Pending (to be assigned in review)' : '待评审确定 (Pending)'}</option>
              <option value="Q1" ${f.ai_quadrant === 'Q1' ? 'selected' : ''}>${I18N.getLang() === 'en' ? 'Q1 · Fixed Data + Open Modeling' : 'Q1 · 固定数据 + 开放建模'}</option>
              <option value="Q2" ${f.ai_quadrant === 'Q2' ? 'selected' : ''}>${I18N.getLang() === 'en' ? 'Q2 · Open Data + Fixed Modeling' : 'Q2 · 开放数据 + 固定建模'}</option>
              <option value="Q3" ${f.ai_quadrant === 'Q3' ? 'selected' : ''}>${I18N.getLang() === 'en' ? 'Q3 · Open Data + Open Modeling' : 'Q3 · 开放数据 + 开放建模'}</option>
              <option value="Q4" ${f.ai_quadrant === 'Q4' ? 'selected' : ''}>${I18N.getLang() === 'en' ? 'Q4 · Autonomous End-to-End R&D' : 'Q4 · 全自主端到端研发'}</option>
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
            <input class="input mono" id="fSha" value="${esc(f.dataset_sha256)}" placeholder="${esc(T('phSha'))}" />
            <label class="btn sm">${esc(T('hashFile'))}<input class="hidden" type="file" id="hashFile" /></label>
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
            <label>${esc(T('lblTimeout'))}</label>
            <input class="input" id="fTimeout" value="${esc(f.timeout_budget)}" />
          </div>
          <div class="field">
            <label>${esc(T('lblNetPolicy'))}</label>
            <input class="input" id="fNetPolicy" value="${esc(f.network_policy)}" />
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
          ${hasApi ? `<div class="field">
            <label for="fInvite">${esc(T('lblInvite'))}</label>
            <input class="input mono" id="fInvite" type="password" value="${esc(f.invite_code)}" autocomplete="off" />
          </div>` : ''}
          <div class="field full">
            <label for="fPackage">${esc(T('packageLink'))} *</label>
            <input class="input mono" id="fPackage" type="url" maxlength="500" value="${esc(f.packageUrl)}" placeholder="https://github.com/org/repo/tree/&lt;commit&gt;/tasks/my-task" />
            <small>${esc(T('packageHint'))}</small>
          </div>
          <div class="field full">
            <div class="package-links">
              <label class="btn sm" for="checkFolder">${esc(T('checkFolder'))}</label>
              <input id="checkFolder" type="file" webkitdirectory multiple class="hidden" />
              <label><input type="checkbox" id="fSolution" ${f.hasSolution ? 'checked' : ''} /> ${esc(T('withSolution'))}</label>
            </div>
            <small id="checkResult" role="status"></small>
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
        <p class="public-note">${esc(T('packageNote'))}</p>
        <div id="submitFeedback" role="status"></div>
      `;
    }

    $('viewMain').innerHTML = `
      <div class="container">
        ${contributionHeading()}
        <div class="package-toolbar">
          <span>${esc(T('packageScope'))}</span>
          <button class="btn sm" id="btnClearDraft">${esc(T('btnClearDraft'))}</button>
        </div>
        ${packageRequirements()}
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
                ${repoOk ? `<button class="btn primary" id="btnGithubSubmit">${esc(T('btnGithubSubmit'))}</button>` : ''}
                ${hasApi ? `<button class="btn emerald" id="btnApiSubmit">${esc(T('btnApiSubmit'))}</button>` : ''}
              `}
            </div>
          </div>
        </div>
      </div>
    `;

    bindContributionModes();
    $('btnClearDraft').onclick = () => {
      if (!window.confirm(T('resetPackage'))) return;
      const { discipline, node_id, paperUrl, repoUrl, why } = f;
      STATE.form = { ...defaultForm(), discipline, node_id, paperUrl, repoUrl, why };
      STATE.folderCheck = null;
      STATE.wizardStep = 1;
      saveDraft();
      renderSubmitWizard();
    };

    const goStep = step => {
      STATE.wizardStep = step;
      renderSubmitWizard();
      document.querySelector('.stepper').scrollIntoView({ block: 'start' });
    };
    document.querySelectorAll('[data-go-step]').forEach(btn => {
      btn.onclick = () => goStep(Number(btn.dataset.goStep));
    });

    const onFieldChange = (resetConfirmation = true) => {
      if (resetConfirmation) {
        f['m' + STATE.wizardStep + '_ok'] = false;
        $('fM' + STATE.wizardStep + 'Ok').checked = false;
      }
      f.m4_ok = false;
      saveDraft();
      syncStepperBadges();
    };

    if (STATE.wizardStep === 1) {
      $('fDom').onchange = e => switchDraft(STATE.nodes.find(n => n.dom === e.target.value).id);
      $('fNode').onchange = e => switchDraft(e.target.value);
      $('fTrack').onchange = e => { f.track = e.target.value; f.m1_ok = false; onFieldChange(); renderSubmitWizard(); };
      $('fQuad').onchange = e => { f.ai_quadrant = e.target.value; onFieldChange(); };
      $('fTitle').oninput = e => { f.title = e.target.value; onFieldChange(); };
      $('fScope').oninput = e => { f.scope = e.target.value; onFieldChange(); };
      $('fVal').oninput = e => { f.scientific_value = e.target.value; onFieldChange(); };
      $('fM1Ok').onchange = e => { f.m1_ok = e.target.checked; onFieldChange(false); };
    } else if (STATE.wizardStep === 2) {
      $('fCodeLic').oninput = e => { f.code_license = e.target.value; onFieldChange(); };
      $('fDataLic').oninput = e => { f.data_license = e.target.value; onFieldChange(); };
      $('fLeak').oninput = e => { f.leakage_control = e.target.value; onFieldChange(); };
      $('fSha').oninput = e => { f.dataset_sha256 = e.target.value; onFieldChange(); };
      $('hashFile').onchange = async e => {
        const file = e.target.files[0];
        if (!file) return;
        const input = $('fSha');
        try {
          if (file.size > 10 * 1024 * 1024) throw new Error(T('manifestSize'));
          const digest = await computeSha256Hex(file);
          if (!input.isConnected) return;
          input.value = digest;
          input.dispatchEvent(new Event('input'));
          $('stepErr').textContent = '';
        } catch (err) {
          if (input.isConnected) $('stepErr').textContent = err.message;
        }
      };
      $('fM2Ok').onchange = e => { f.m2_ok = e.target.checked; onFieldChange(false); };
    } else if (STATE.wizardStep === 3) {
      $('fIO').oninput = e => { f.io_spec = e.target.value; onFieldChange(); };
      $('fPrimary').oninput = e => { f.primary_metric = e.target.value; onFieldChange(); };
      $('fSecondary').oninput = e => { f.secondary_metrics = e.target.value; onFieldChange(); };
      $('fHarborVer').oninput = e => { f.harbor_version = e.target.value; onFieldChange(); };
      $('fHardware').oninput = e => { f.hardware = e.target.value; onFieldChange(); };
      $('fTimeout').oninput = e => { f.timeout_budget = e.target.value; onFieldChange(); };
      $('fNetPolicy').oninput = e => { f.network_policy = e.target.value; onFieldChange(); };
      $('fOracleExp').oninput = e => { f.oracle_expectation = e.target.value; onFieldChange(); };
      $('fNoopExp').oninput = e => { f.noop_expectation = e.target.value; onFieldChange(); };
      $('fM3Ok').onchange = e => { f.m3_ok = e.target.checked; onFieldChange(false); };
    } else {
      const refreshPrev = () => {
        saveDraft();
        syncStepperBadges();
        const pre = $('manifestPreview');
        if (pre) pre.textContent = JSON.stringify(buildManifestObject(), null, 2);
      };
      const showCheck = () => {
        const check = STATE.folderCheck;
        $('checkResult').textContent = !check ? T('localOnly') : check.missing.length
          ? T('missingFiles') + check.missing.join(', ') : T('presentFiles');
        $('checkResult').classList.toggle('form-error', Boolean(check?.missing.length));
        $('fSolution').disabled = Boolean(check);
      };
      const changePackage = () => {
        f.m4_ok = false;
        $('fM4Ok').checked = false;
        $('stepErr').textContent = '';
        $('submitFeedback').textContent = '';
        refreshPrev();
      };
      showCheck();
      $('fSub').oninput = e => { f.submitter = e.target.value; changePackage(); };
      if (hasApi) $('fInvite').oninput = e => { f.invite_code = e.target.value; };
      $('fPackage').oninput = e => {
        f.packageUrl = e.target.value;
        STATE.folderCheck = null;
        $('checkFolder').value = '';
        showCheck();
        changePackage();
      };
      $('fSolution').onchange = e => { f.hasSolution = e.target.checked; changePackage(); };
      $('fM4Ok').onchange = e => { f.m4_ok = e.target.checked; refreshPrev(); };
      $('checkFolder').onchange = e => {
        if (!e.target.files.length) return;
        STATE.folderCheck = checkFolder(e.target.files);
        f.hasSolution = STATE.folderCheck.solution;
        $('fSolution').checked = f.hasSolution;
        showCheck();
        changePackage();
      };
      $('btnCopyJson').onclick = e => copyText(JSON.stringify(buildManifestObject(), null, 2), e.currentTarget, T('jsonCopied'));
    }

    $('btnPrev').onclick = () => {
      if (STATE.wizardStep > 1) goStep(STATE.wizardStep - 1);
    };

    if (STATE.wizardStep < 4) {
      $('btnNext').onclick = () => {
        const err = validateStep(STATE.wizardStep);
        if (err) { $('stepErr').textContent = '⚠️ ' + err; return; }
        goStep(STATE.wizardStep + 1);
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
        downloadFile(JSON.stringify(buildManifestObject(), null, 2), 'manifest.json');
        $('submitFeedback').textContent = T('downloaded');
      };

      if (repoOk) $('btnGithubSubmit').onclick = () => {
        if (!checkAll()) return;
        const title = '[' + T('packageMode') + '] ' + f.node_id + ' · ' + f.title.trim().slice(0, 120);
        const body = [
          f.node_id + ' · ' + f.track,
          f.packageUrl.trim(),
          T('lblScope') + ': ' + f.scope.trim().slice(0, 300),
          T('lblPrimary') + ': ' + f.primary_metric.trim().slice(0, 120),
          T('attachManifest')
        ].join('\n\n');
        openIssue(title, body);
        $('submitFeedback').textContent = T('attachManifest');
      };

      if (hasApi) $('btnApiSubmit').onclick = async () => {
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
      btn.onclick = () => {
        const nodeId = STATE.view === 'atlas' && STATE.selectedAtlasNode?.id;
        navigate(btn.dataset.tab === 'submit' && nodeId ? '#submit/' + encodeURIComponent(nodeId) : '#' + btn.dataset.tab);
      };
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
