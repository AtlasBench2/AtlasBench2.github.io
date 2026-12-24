(() => {
  'use strict';

  const CFG = window.ATLASBENCH2_CONFIG || window.SCIMODEL_CONFIG || {};
  const I18N = window.SCIMODEL_I18N;
  const REPORTS = window.SCIMODEL_REPORTS;
  const TASK_CATALOG = window.SCIMODEL_TASK_CATALOG;
  const catalogue = window.AtlasCatalogue;
  const TASK_PAGE_SIZE = 24;
  const T = (key, ...args) => I18N.t(key, ...args);
  const $ = id => document.getElementById(id);
  const DRAFT_KEY = 'atlasbench2_submit_draft_v4';
  const UNASSIGNED_DRAFT_ID = 'unassigned';
  const CUSTOM_DIRECTION = '__custom__';
  const DOMAINS = TASK_CATALOG.DISCIPLINES;
  const TASK_DISCUSSION_PUBLIC_ORIGIN = 'https://atlasbench2.github.io';
  const TASK_DISCUSSION_REPO = 'AtlasBench2/AtlasBench2.github.io';
  const TASK_DISCUSSION_TERM_PREFIX = 'AtlasBench2-Catalog-';
  const TASK_DISCUSSION_SCRIPT_SRC = 'https://giscus.app/client.js';
  const TASK_DISCUSSION_TIMEOUT_MS = 15000;
  const TASK_DISCUSSION_RUNTIME = {
    scripts: [],
    scriptHost: null,
    mount: null,
    target: null,
    identity: null,
    generation: 0,
    timer: null,
    observer: null,
    backlink: null,
    location: null,
    messageHandler: null,
    setState: null,
    needsScript: false,
    onlineHandler: null
  };

  function currentLang() {
    return I18N.getLang();
  }

  function defaultForm() {
    return {
      node_id: '',
      direction: '',
      customDirection: '',
      sourceUrl: '',
      why: '',
      title: '',
      summary: '',
      capabilities: '',
      instructionTask: '',
      instructionInput: '',
      instructionOutput: '',
      instructionConstraints: '',
      dataNotes: '',
      environmentNotes: '',
      evaluationNotes: '',
      materialUrl: '',
      authorization: false
    };
  }

  function draftStorageKey(mode, id) {
    return DRAFT_KEY + ':' + mode + ':' + (id || UNASSIGNED_DRAFT_ID);
  }

  function draftLastKey(mode) {
    return DRAFT_KEY + ':last:' + mode;
  }

  function nodeName(node) {
    return String(node.title || node.short || I18N.tDom(node.dom) || '').trim();
  }

  function loadDraft(mode, node, useLast = false) {
    const base = defaultForm();
    if (node) Object.assign(base, { node_id: node.id, direction: nodeName(node) });
    try {
      const id = node ? node.id : (useLast ? localStorage.getItem(draftLastKey(mode)) : UNASSIGNED_DRAFT_ID);
      const saved = id ? JSON.parse(localStorage.getItem(draftStorageKey(mode, id)) || 'null') : null;
      if (saved && (!node || saved.node_id === node.id)) {
        for (const key of Object.keys(base)) {
          if (key !== 'authorization' && typeof saved[key] === typeof base[key]) base[key] = saved[key];
        }
      }
    } catch (_) {}
    if (node) base.direction = nodeName(node);
    base.authorization = false;
    return base;
  }

  function submissionPath() {
    return STATE.contributionMode === 'package' ? STATE.packageMode : 'recommend';
  }

  function touchSubmission() {
    STATE.documentVersion += 1;
  }

  function saveDraft(mode = submissionPath()) {
    try {
      const draft = { ...STATE.form, authorization: false };
      const id = draft.node_id || UNASSIGNED_DRAFT_ID;
      localStorage.setItem(draftStorageKey(mode, id), JSON.stringify(draft));
      localStorage.setItem(draftLastKey(mode), id);
    } catch (_) {}
  }

  const STATE = {
    nodes: [],
    searchNodes: [],
    submissions: [],
    harborTasks: [],
    taskBoard: null,
    listPosition: null,
    view: 'home', // home | atlas | tasks | reports | reviews | detail | overview | submit
    activeReport: null,
    reportSearch: '',
    activeTaskId: null,
    pendingFocusNodeId: null,
    selectedAtlasNode: null,
    atlasReady: false,
    activeProblemId: null,
    problemQuery: '',
    problemDiscipline: 'all',
    problemLayer: 'question',
    caseJudgments: {},
    filterDom: 'all',
    filterTrack: 'all',
    filterStage: 'all',
    hideDemo: false,
    searchQ: '',
    contributionMode: 'recommend',
    packageMode: 'organize',
    documentVersion: 0,
    materialSets: {
      recommend: { items: [], error: '', zip: null, zipVersion: -1, version: 0 },
      organize: { items: [], error: '', zip: null, zipVersion: -1, version: 0 },
      existing: { items: [], error: '', zip: null, zipVersion: -1, version: 0 }
    },
    submissionPreview: null,
    form: loadDraft('recommend', null, true)
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function taskDiscussionIdentity(task) {
    if (!task || task.is_demo === true) return null;
    const taskId = typeof task.id === 'string' ? task.id : '';
    const revisionId = typeof task.revision_id === 'string' ? task.revision_id : '';
    if (!/^HT-\d{4}$/.test(taskId) || !/^[A-Za-z0-9_-]{12}$/.test(revisionId)) return null;
    return {
      taskId,
      revisionId,
      term: `${TASK_DISCUSSION_TERM_PREFIX}${taskId}-${revisionId}`,
      containerId: `harbor-tasks/${taskId}`,
      route: `#harbor-tasks/${taskId}`,
      strict: '1',
      backlink: `${TASK_DISCUSSION_PUBLIC_ORIGIN}/#harbor-tasks/${taskId}`
    };
  }

  function reportDiscussionIdentity(task) {
    const taskId = typeof task?.id === 'string' ? task.id : '';
    if (!taskId) return null;
    return {
      taskId,
      term: `${CFG.giscus?.termPrefix || 'AtlasBench2-Task-'}${taskId}`,
      containerId: `review/${encodeURIComponent(taskId)}`,
      backlink: `${TASK_DISCUSSION_PUBLIC_ORIGIN}/#review/${encodeURIComponent(taskId)}`,
      strict: '0'
    };
  }

  function taskDiscussionConfig() {
    const giscus = CFG.giscus;
    if (!giscus || giscus.enabled !== true || giscus.repo !== TASK_DISCUSSION_REPO) return null;
    const required = ['repoId', 'category', 'categoryId'];
    if (required.some(key => typeof giscus[key] !== 'string' || !giscus[key].trim())) return null;
    return {
      repo: TASK_DISCUSSION_REPO,
      repoId: giscus.repoId.trim(),
      category: giscus.category.trim(),
      categoryId: giscus.categoryId.trim(),
      lang: typeof giscus.lang === 'string' && giscus.lang.trim() ? giscus.lang.trim() : 'zh-CN'
    };
  }

  function isTaskDiscussionPublicOrigin(location) {
    return Boolean(location) && location.protocol === 'https:' &&
      location.hostname === 'atlasbench2.github.io' && !location.port;
  }

  function taskDiscussionFrameMatches(frame, identity) {
    if (!frame || !identity || !frame.classList || !frame.classList.contains('giscus-frame')) return false;
    try {
      const url = new URL(frame.src);
      const repo = url.searchParams.get('repo');
      const mapping = url.searchParams.get('mapping');
      const strict = url.searchParams.get('strict');
      const expectedStrict = identity.strict || '1';
      return url.origin === 'https://giscus.app' && url.searchParams.get('term') === identity.term &&
        repo === TASK_DISCUSSION_REPO && strict === expectedStrict &&
        (!mapping || mapping === 'specific');
    } catch (_) {
      return false;
    }
  }

  function prepareTaskDiscussionLocation(generation) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (!window.location.search) return true;
    // Let client.js consume its own OAuth parameter. Never save it in the return URL.
    const params = new URLSearchParams(window.location.search);
    const callback = params.has('giscus');
    const widgetQuery = callback ? '?' + new URLSearchParams({ giscus: params.get('giscus') }) : '';
    params.delete('giscus');
    const { hash, pathname } = window.location;
    runtime.location = { generation, hash, params, callback, state: history.state };
    try {
      history.replaceState(history.state, '', pathname + widgetQuery + hash);
      return true;
    } catch (_) {
      runtime.location = null;
      return false;
    }
  }

  function restoreTaskDiscussionLocation(generation, clientLoaded = false) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    const saved = runtime.location;
    if (!saved || saved.generation !== generation) return;
    runtime.location = null;
    const callback = clientLoaded && saved.callback && !window.location.hash;
    const hash = callback ? saved.hash : window.location.hash;
    const query = saved.params.toString();
    try {
      history.replaceState(callback ? saved.state : history.state, '',
        window.location.pathname + (query ? '?' + query : '') + hash);
    } catch (_) {}
  }

  function syncTaskDiscussionBacklink(identity) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (runtime.backlink && runtime.backlink.parentNode) runtime.backlink.parentNode.removeChild(runtime.backlink);
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'giscus:backlink');
    meta.setAttribute('content', identity.backlink);
    meta.setAttribute('data-task-discussion', '1');
    document.head.appendChild(meta);
    runtime.backlink = meta;
  }

  function setTaskDiscussionState(mount, state, messageKey, canRetry) {
    if (!mount) return;
    mount.dataset.state = state;
    const status = mount.querySelector('[data-task-discussion-status]');
    if (status) {
      status.textContent = messageKey ? T(messageKey) : '';
      status.hidden = !messageKey;
    }
    const actions = mount.querySelector('[data-task-discussion-actions]');
    if (actions) actions.hidden = state === 'ready' || state === 'loading';
    const retry = mount.querySelector('[data-task-discussion-retry]');
    if (retry) retry.hidden = !canRetry;
  }

  function removeTaskDiscussionScript(script) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    const index = runtime.scripts.indexOf(script);
    if (index >= 0) runtime.scripts.splice(index, 1);
    script.onload = null;
    script.onerror = null;
    script.remove();
    if (!runtime.scriptHost) return;
    runtime.scriptHost.querySelectorAll('iframe.giscus-frame').forEach(frame => frame.remove());
    runtime.scriptHost.querySelectorAll('.giscus').forEach(wrapper => wrapper.remove());
    if (!runtime.scripts.length) {
      if (runtime.scriptHost.parentNode) runtime.scriptHost.parentNode.removeChild(runtime.scriptHost);
      runtime.scriptHost = null;
    }
  }

  function clearTaskDiscussionTarget() {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (!runtime.mount) return;
    runtime.mount.querySelectorAll('iframe.giscus-frame').forEach(frame => frame.remove());
    if (runtime.target?.classList.contains('giscus')) runtime.target.classList.remove('giscus');
  }

  function destroyTaskDiscussion() {
    const runtime = TASK_DISCUSSION_RUNTIME;
    const generation = runtime.generation;
    clearTaskDiscussionTarget();
    if (runtime.timer) clearTimeout(runtime.timer);
    if (runtime.observer) runtime.observer.disconnect();
    if (runtime.onlineHandler) window.removeEventListener('online', runtime.onlineHandler);
    if (runtime.messageHandler) window.removeEventListener('message', runtime.messageHandler);
    if (runtime.backlink && runtime.backlink.parentNode) runtime.backlink.parentNode.removeChild(runtime.backlink);
    restoreTaskDiscussionLocation(generation);
    runtime.generation += 1;
    runtime.timer = null;
    runtime.observer = null;
    runtime.onlineHandler = null;
    runtime.messageHandler = null;
    runtime.backlink = null;
    runtime.mount = null;
    runtime.target = null;
    runtime.identity = null;
    runtime.setState = null;
  }

  function failTaskDiscussion(mount, messageKey, canRetry) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (runtime.mount !== mount) return;
    const generation = runtime.generation;
    if (runtime.timer) clearTimeout(runtime.timer);
    if (runtime.observer) runtime.observer.disconnect();
    runtime.timer = null;
    runtime.observer = null;
    runtime.needsScript = true;
    clearTaskDiscussionTarget();
    restoreTaskDiscussionLocation(generation);
    if (runtime.setState) runtime.setState('failed', messageKey, canRetry);
  }

  function inspectTaskDiscussion(mount, identity) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (runtime.mount !== mount || runtime.identity !== identity) return;
    const frames = Array.from(mount.querySelectorAll('iframe.giscus-frame'));
    if (!frames.length) return;
    const matching = frames.filter(frame => taskDiscussionFrameMatches(frame, identity));
    if (matching.length !== frames.length) {
      failTaskDiscussion(mount, 'taskDiscussionFailed', true);
      return;
    }
    matching.slice(1).forEach(frame => frame.remove());
    if (runtime.target?.classList.contains('giscus')) runtime.target.classList.remove('giscus');
  }

  function configureTaskDiscussionScript(script, identity, config, generation) {
    script.setAttribute('data-managed-giscus', '1');
    script.setAttribute('data-task-discussion-generation', String(generation));
    script.setAttribute('data-repo', config.repo);
    script.setAttribute('data-repo-id', config.repoId);
    script.setAttribute('data-category', config.category);
    script.setAttribute('data-category-id', config.categoryId);
    script.setAttribute('data-mapping', 'specific');
    script.setAttribute('data-term', identity.term);
    script.setAttribute('data-strict', identity.strict);
    script.setAttribute('data-reactions-enabled', '1');
    script.setAttribute('data-emit-metadata', '0');
    script.setAttribute('data-input-position', 'top');
    script.setAttribute('data-theme', currentTheme() === 'light' ? 'light' : 'dark_dimmed');
    script.setAttribute('data-lang', currentLang() === 'en' ? 'en' : config.lang);
  }

  function createTaskDiscussionScript() {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (!runtime.scriptHost || !runtime.scriptHost.parentNode) {
      const host = document.createElement('span');
      host.hidden = true;
      host.setAttribute('data-task-discussion-script-host', '1');
      document.body.appendChild(host);
      runtime.scriptHost = host;
    }
    const script = document.createElement('script');
    script.src = TASK_DISCUSSION_SCRIPT_SRC;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      const generation = Number(script.getAttribute('data-task-discussion-generation'));
      removeTaskDiscussionScript(script);
      if (runtime.generation !== generation || !runtime.mount) return;
      restoreTaskDiscussionLocation(generation, true);
      if (!runtime.mount.querySelector('iframe.giscus-frame') && !runtime.scripts.length) {
        failTaskDiscussion(runtime.mount, 'taskDiscussionFailed', true);
        return;
      }
      inspectTaskDiscussion(runtime.mount, runtime.identity);
    };
    script.onerror = () => {
      const generation = Number(script.getAttribute('data-task-discussion-generation'));
      removeTaskDiscussionScript(script);
      if (runtime.generation !== generation || !runtime.mount || runtime.scripts.length ||
          runtime.mount.querySelector('iframe.giscus-frame')) return;
      failTaskDiscussion(runtime.mount, 'taskDiscussionFailed', true);
    };
    runtime.scripts.push(script);
    return script;
  }

  function handleTaskDiscussionMessage(event) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (!runtime.mount || event.origin !== 'https://giscus.app') return;
    const frame = runtime.mount.querySelector('iframe.giscus-frame');
    if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;
    const message = event.data && event.data.giscus;
    if (!message || !taskDiscussionFrameMatches(frame, runtime.identity)) return;
    if (typeof message.error === 'string' && message.error &&
        !/Discussion not found|Bad credentials|Invalid state value|State has expired/i.test(message.error)) {
      failTaskDiscussion(runtime.mount, 'taskDiscussionFailed', true);
      return;
    }
    if (runtime.timer === null || (!(Number.isFinite(message.resizeHeight) && message.resizeHeight > 0) &&
        message.discussionLoaded !== true)) return;
    if (runtime.timer) clearTimeout(runtime.timer);
    if (runtime.observer) runtime.observer.disconnect();
    runtime.timer = null;
    runtime.observer = null;
    if (runtime.setState) runtime.setState('ready', '', false);
    frame.contentWindow.postMessage({ giscus: { setConfig: {
      theme: currentTheme() === 'light' ? 'light' : 'dark_dimmed',
      lang: currentLang() === 'en' ? 'en' : (taskDiscussionConfig()?.lang || 'zh-CN')
    } } }, 'https://giscus.app');
  }

  function startManagedDiscussion(mount, identity, config, options) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    if (runtime.mount) destroyTaskDiscussion();
    runtime.generation += 1;
    const generation = runtime.generation;
    runtime.mount = mount;
    runtime.target = options.target || mount;
    runtime.identity = identity;
    runtime.setState = options.setState;
    document.querySelectorAll('.giscus').forEach(element => {
      if (element !== runtime.target) element.classList.remove('giscus');
    });
    if (!isTaskDiscussionPublicOrigin(window.location)) {
      clearTaskDiscussionTarget();
      options.setState('unavailable', 'taskDiscussionUnavailable', false);
      return;
    }
    if (!config) {
      clearTaskDiscussionTarget();
      options.setState('unavailable', 'taskDiscussionUnavailable', false);
      return;
    }
    if (navigator.onLine === false) {
      clearTaskDiscussionTarget();
      options.setState('failed', 'taskDiscussionOffline', true);
      runtime.onlineHandler = () => {
        destroyTaskDiscussion();
        startManagedDiscussion(mount, identity, config, options);
      };
      window.addEventListener('online', runtime.onlineHandler);
      return;
    }

    options.setState('loading', 'taskDiscussionLoading', false);
    syncTaskDiscussionBacklink(identity);
    if (!prepareTaskDiscussionLocation(generation)) {
      failTaskDiscussion(mount, 'taskDiscussionFailed', true);
      return;
    }
    runtime.target.classList.add('giscus');
    runtime.messageHandler = handleTaskDiscussionMessage;
    window.addEventListener('message', runtime.messageHandler);
    runtime.observer = new MutationObserver(() => inspectTaskDiscussion(mount, identity));
    runtime.observer.observe(mount, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    runtime.timer = setTimeout(() => failTaskDiscussion(mount, 'taskDiscussionFailed', true), TASK_DISCUSSION_TIMEOUT_MS);

    if (!runtime.scripts.length || runtime.needsScript) createTaskDiscussionScript();
    runtime.needsScript = false;
    runtime.scripts.forEach(script => {
      configureTaskDiscussionScript(script, identity, config, generation);
      if (!script.parentNode) runtime.scriptHost.appendChild(script);
    });
  }

  function startTaskDiscussion(mount, identity, config) {
    startManagedDiscussion(mount, identity, config, {
      target: mount.querySelector('.task-discussion-giscus') || document.getElementById(identity.containerId),
      setState: (state, messageKey, canRetry) => setTaskDiscussionState(mount, state, messageKey, canRetry)
    });
  }

  function startReportDiscussion(mount, task, config) {
    const identity = reportDiscussionIdentity(task);
    if (!identity) return;
    mount.id = identity.containerId;
    startManagedDiscussion(mount, identity, config, {
      setState: (state, messageKey) => {
        mount.dataset.state = state;
        if (state === 'loading') mount.textContent = T('giscusLoading');
        else if (state !== 'ready' && messageKey) mount.textContent = T(messageKey);
      }
    });
  }

  function updateTaskDiscussionWidget(attribute, value, message) {
    const runtime = TASK_DISCUSSION_RUNTIME;
    runtime.scripts.forEach(script => script.setAttribute(attribute, value));
    const frame = runtime.mount && runtime.mount.querySelector('iframe.giscus-frame');
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(message, 'https://giscus.app');
  }

  function isSafeGithubUrl(url) {
    return typeof url === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/.test(url.trim());
  }

  function currentTheme() {
    return document.body.classList.contains('light') ? 'light' : 'dark';
  }

  async function copyText(text, btn, doneLabel) {
    const label = doneLabel || T('copied');
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      try {
        ta.select();
        copied = document.execCommand('copy');
      } catch (_) {
        copied = false;
      } finally {
        ta.remove();
      }
    }
    if (btn && copied) {
      const orig = btn.textContent;
      btn.textContent = label;
      setTimeout(() => { btn.textContent = orig; }, 1600);
    }
    return copied;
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
    const subsUrl = isEn ? './data/submissions_en.json' : './data/submissions.json';
    if (catalogue) {
      const view = catalogue.view(currentLang());
      STATE.nodes = view.entries;
      STATE.searchNodes = [...catalogue.view('zh').entries, ...catalogue.view('en').entries];
      STATE.harborTasks = view.tasks;
      STATE.submissions = [];
      if (!catalogue.preview) {
        try {
          const response = await fetch(subsUrl, { cache: 'no-cache' });
          if (response.ok) STATE.submissions = (await response.json()).items || [];
        } catch (_) {
          const fallback = await loadFallbackScript();
          STATE.submissions = (isEn ? fallback.submissions_en : fallback.submissions)?.items || [];
        }
      }
      return;
    }
    const tasksUrl = './data/harbor_tasks.json';
    if (window.location.protocol !== 'file:') {
      try {
        const [rZh, rEn, rSubs, rTasks] = await Promise.all([
          fetch('./data/atlas_nodes_index.json', { cache: 'no-cache' }),
          fetch('./data/atlas_nodes_index_en.json', { cache: 'no-cache' }),
          fetch(subsUrl, { cache: 'no-cache' }),
          fetch(tasksUrl, { cache: 'no-cache' })
        ]);
        if (rZh.ok && rEn.ok && rSubs.ok && rTasks.ok) {
          const [zh, en, subData, tasks] = await Promise.all([rZh.json(), rEn.json(), rSubs.json(), rTasks.json()]);
          STATE.nodes = isEn ? en : zh;
          STATE.searchNodes = zh.concat(en);
          STATE.submissions = subData.items || [];
          STATE.harborTasks = tasks;
          return;
        }
      } catch (_) {}
    }
    const fb = await loadFallbackScript();
    STATE.nodes = (isEn && fb.nodes_en) ? fb.nodes_en : (fb.nodes || []);
    STATE.searchNodes = (fb.nodes || []).concat(fb.nodes_en || []);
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
    const targetOrigin = window.location.protocol === 'file:' || window.location.origin === 'null' ? '*' : window.location.origin;
    try {
      frame.contentWindow.postMessage(payload, targetOrigin);
    } catch (_) {
      frame.contentWindow.postMessage(payload, '*');
    }
  }

  function syncSubmissionsToAtlas() {
    if (!STATE.atlasReady) return;
    const summary = STATE.submissions.filter(s => !s.is_demo).map(s => ({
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
      revision_id: s.revision_id,
      is_demo: Boolean(s.is_demo),
      report_published: REPORTS.isPublishedReport(s),
      report_updated_at: REPORTS.reportTime(s)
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
    saveDraft();
    if (node.id !== STATE.form.node_id) {
      STATE.form = loadDraft(submissionPath(), node);
      clearMaterials();
    }
    STATE.form.direction = nodeName(node);
    touchSubmission();
    STATE.submissionPreview = null;
    saveDraft();
  }

  function switchDraft(nodeId) {
    saveDraft();
    const node = STATE.nodes.find(item => item.id === nodeId);
    STATE.form = node ? loadDraft(submissionPath(), node) : loadDraft(submissionPath());
    clearMaterials();
    touchSubmission();
    STATE.submissionPreview = null;
    history.replaceState(null, '', node ? '#submit/' + encodeURIComponent(node.id) : '#submit');
    renderSubmitWizard();
  }

  window.addEventListener('message', e => {
    const local = window.location.protocol === 'file:';
    if (!local && window.location.origin !== 'null' && e.origin !== window.location.origin) return;
    if ((local || catalogue) && e.source !== $('atlasFrame')?.contentWindow) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (catalogue && msg.type === 'atlas:directory') {
      STATE.problemLayer = catalogue.layers.includes(msg.layer) ? msg.layer : 'question';
      STATE.problemQuery = '';
      STATE.problemDiscipline = 'all';
      navigate('#problems');
    } else if (msg.type === 'atlas:ready') {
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
    } else if (msg.type === 'atlas:open-task-board') {
      const node = taskNode(msg.nodeId);
      const task = STATE.harborTasks.find(item => item.id === msg.taskId);
      navigate(TASK_CATALOG.buildRoute({ node: node?.id || '' }, task?.id));
    } else if (msg.type === 'atlas:open-problem' && msg.nodeId) {
      navigate('#problem/' + encodeURIComponent(msg.nodeId));
    } else if (msg.type === 'atlas:submit-node') {
      navigate('#submit/' + encodeURIComponent(msg.nodeId));
    } else if (msg.type === 'atlas:open-review' && msg.taskId) {
      navigate('#review/' + encodeURIComponent(msg.taskId));
    } else if (msg.type === 'atlas:open-report' && msg.taskUid && msg.revisionId) {
      navigate('#report/' + encodeURIComponent(msg.taskUid) + '/' + encodeURIComponent(msg.revisionId));
    }
  });

  function applyTheme(theme) {
    const isLight = theme === 'light';
    document.documentElement.classList.toggle('light', isLight);
    document.body.classList.toggle('light', isLight);
    try { localStorage.setItem('scimodel_theme', theme); } catch (_) {}
    const btn = $('themeBtn');
    if (btn) btn.title = btn.ariaLabel = isLight ? T('themeDark') : T('themeLight');
    postToAtlas({ type: 'scimodel:set-theme', theme });
    updateTaskDiscussionWidget('data-theme', isLight ? 'light' : 'dark_dimmed',
      { giscus: { setConfig: { theme: isLight ? 'light' : 'dark_dimmed' } } });
  }

  function applyStaticShellTexts() {
    document.title = T('pageTitle');
    const brandHome = $('brandHome');
    if (brandHome) brandHome.title = T('brandHomeTitle');
    $('mainNav').ariaLabel = T('mainNav');
    const tHome = $('navTabHome');
    if (tHome) tHome.textContent = T('navHome');
    const tAtlas = $('navTabAtlas');
    if (tAtlas) tAtlas.textContent = T('navAtlas');
    const tRev = $('navReviewsLabel');
    if (tRev) tRev.textContent = T('navReviews');
    const tOv = $('navTabOverview');
    if (tOv) tOv.textContent = T('navOverview');
    const tSub = $('navTabSubmit');
    if (tSub) tSub.textContent = T('navSubmit');
    const langBtn = $('langBtn');
    if (langBtn) {
      $('langLabel').textContent = T('langSwitch');
      langBtn.title = T('langSwitchTitle');
    }
    const themeBtn = $('themeBtn');
    if (themeBtn) themeBtn.title = themeBtn.ariaLabel = currentTheme() === 'light' ? T('themeDark') : T('themeLight');
    updateAtlasFloatBar();
  }

  async function applyLang(lang, notifyAtlas = true) {
    const next = I18N.setLang(lang);
    touchSubmission();
    const savedQuery = TASK_DISCUSSION_RUNTIME.location?.params;
    if (savedQuery?.has('lang')) savedQuery.set('lang', next);
    if (window.location.search) {
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next);
        history.replaceState(history.state, '', url);
      }
    }
    STATE.submissionPreview = null;
    applyStaticShellTexts();
    if (notifyAtlas) postToAtlas({ type: 'scimodel:set-lang', lang: next });
    await loadData();
    syncSubmissionsToAtlas();
    updateTaskDiscussionWidget('data-lang', next === 'en' ? 'en' : 'zh-CN',
      { giscus: { setConfig: { lang: next === 'en' ? 'en' : 'zh-CN' } } });
    render();
  }

  function navigate(hash) {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      handleRoute();
    }
  }

  function safeExternalUrl(url) {
    return typeof url === 'string' && /^https:\/\//i.test(url.trim()) ? url.trim() : '';
  }

  function taskBoardHref(detailId, overrides) {
    const state = Object.assign({}, STATE.taskBoard || TASK_CATALOG.DEFAULT_FILTERS, overrides || {});
    return TASK_CATALOG.buildRoute(state, detailId, state.alias);
  }

  function replaceTaskBoardState(overrides) {
    STATE.taskBoard = Object.assign({}, STATE.taskBoard || TASK_CATALOG.DEFAULT_FILTERS, overrides || {});
    history.replaceState(null, '', taskBoardHref(''));
  }

  function taskTrackLabel(track) {
    return track === 'ai_track' ? T('taskBoardAiTrack') : T('taskBoardScienceTrack');
  }

  function taskNode(nodeId) {
    return STATE.nodes.find(node => node.id === nodeId) || null;
  }

  function taskNodeLabel(nodeId) {
    const node = taskNode(nodeId);
    return node?.short || node?.title || nodeId;
  }

  function taskTopicLabel(task) {
    for (const nodeId of task.node_ids || []) {
      const node = taskNode(nodeId);
      if (!node) continue;
      const short = (node.short || '').trim();
      const title = (node.title || '').trim();
      // A truncated short name falls back to the full title so a label never ends in an ellipsis.
      const label = short && /(?:…|\.\.\.)$/.test(short) && title ? title : (short || title);
      if (label && label !== nodeId) return label;
    }
    return '';
  }

  function formatDuration(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return T('taskBoardUndeclared');
    if (value >= 3600) return `${Number((value / 3600).toFixed(1))} h`;
    if (value >= 60) return `${Math.round(value / 60)} min`;
    return `${value} s`;
  }

  function formatMemory(memoryMb) {
    if (typeof memoryMb === 'string' && /^\d+(?:\.\d+)?\s*[kmgt]i?b?$/i.test(memoryMb.trim())) {
      return memoryMb.trim();
    }
    const value = Number(memoryMb);
    if (!Number.isFinite(value) || value <= 0) return T('taskBoardUndeclared');
    return value >= 1024 ? `${Number((value / 1024).toFixed(1))} GB` : `${value} MB`;
  }

  function resourceValue(task, keys) {
    const hint = task.resource_hint || {};
    for (const key of keys) {
      if (hint[key] !== undefined && hint[key] !== null && hint[key] !== '') return hint[key];
    }
    return null;
  }

  // Compact, only-declared resource summary shared by catalog cards and detail specs.
  function taskResourceBrief(task) {
    const cpus = resourceValue(task, ['environment.cpus']);
    const memory = resourceValue(task, ['environment.memory_mb', 'environment.memory']);
    const gpus = resourceValue(task, ['environment.gpus']);
    const timeout = resourceValue(task, ['agent.timeout_sec']);
    const parts = [];
    if (cpus != null) parts.push(`CPU ${cpus}`);
    if (gpus != null && Number(gpus) > 0) parts.push(`GPU ${gpus}`);
    if (memory != null) parts.push(formatMemory(memory));
    if (timeout != null) parts.push(formatDuration(timeout));
    return parts.join(' · ');
  }

  function taskCard(task) {
    const lang = currentLang();
    const topicLabel = taskTopicLabel(task);
    const title = TASK_CATALOG.taskTitle(task, lang, topicLabel);
    const badge = TASK_CATALOG.taskBadge(task);
    const summary = TASK_CATALOG.taskSummary(task, lang);
    const spec = taskResourceBrief(task);
    const hasReport = Boolean(TASK_CATALOG.publicAssessment(task) || TASK_CATALOG.reportsForTask(task, STATE.submissions, REPORTS).current);
    return `<article class="task-card" data-discipline="${esc(task.discipline)}">
      <div class="task-card-head">
        <div class="task-card-discipline">${esc(I18N.tDom(task.discipline))}</div>
        <div class="task-card-head-meta">
          <span class="task-card-id mono">${esc(task.id)}</span>
          ${badge ? `<span class="task-card-badge mono" title="${esc(task.id)}">${esc(badge)}</span>` : ''}
        </div>
      </div>
      <h2><a href="${esc(taskBoardHref(task.id))}" title="${esc(title)}">${esc(title)}</a></h2>
      ${summary ? `<p class="task-card-summary">${esc(summary)}</p>` : ''}
      ${spec ? `<div class="task-card-spec"><span>${esc(spec)}</span></div>` : ''}
      <div class="task-card-footer">
        <div class="task-card-source"><strong>${esc(task.source_benchmark)}</strong><code class="mono" title="${esc(T('taskBoardRevision'))} · ${esc(task.revision_id)}">${esc(String(task.revision_id || '').slice(0, 8))}</code></div>
        <div class="task-card-meta">${hasReport ? `<span class="has-report">${esc(T('taskWithReport'))}</span>` : ''}<b aria-hidden="true">→</b></div>
      </div>
    </article>`;
  }

  function updateTaskBoardResults() {
    const filters = STATE.taskBoard;
    const filtered = TASK_CATALOG.filterTasks(STATE.harborTasks, filters, STATE.searchNodes);
    const pages = TASK_CATALOG.pageCount(filtered.length, TASK_PAGE_SIZE);
    if (filters.page > pages) {
      replaceTaskBoardState({ page: pages });
      return updateTaskBoardResults();
    }
    const shown = TASK_CATALOG.pageItems(filtered, filters.page, TASK_PAGE_SIZE);
    const counts = TASK_CATALOG.disciplineCounts(STATE.harborTasks, filters, STATE.searchNodes);
    const allCount = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const disciplineNames = [TASK_CATALOG.DEFAULT_FILTERS.discipline, ...TASK_CATALOG.DISCIPLINES];
    $('taskBoardDisciplines').innerHTML = disciplineNames.map(name => {
      const value = name === 'all' ? allCount : counts[name];
      const label = name === 'all' ? T('taskBoardAllDisciplines') : I18N.tDom(name);
      return `<button type="button" data-task-discipline="${esc(name)}" aria-pressed="${name === filters.discipline}"><span>${esc(label)}</span><b>${value}</b></button>`;
    }).join('');
    const first = (filters.page - 1) * TASK_PAGE_SIZE + 1;
    $('taskBoardCount').textContent = T('taskBoardShowing', first, first + shown.length - 1, filtered.length);
    $('taskBoardCards').innerHTML = shown.length
      ? shown.map(taskCard).join('')
      : `<div class="task-board-empty"><p>${esc(T('taskBoardEmpty'))}</p>
          <a class="btn" href="#harbor-tasks">${esc(T('homeAll'))}</a>
          <a class="btn" href="${taskNode(filters.node) ? '#submit/' + encodeURIComponent(filters.node) : '#submit'}">${esc(T('homeContribute'))}</a></div>`;
    $('taskBoardPagination').innerHTML = filtered.length > TASK_PAGE_SIZE
      ? `<a class="btn ${filters.page <= 1 ? 'disabled' : ''}" href="${esc(taskBoardHref('', { page: Math.max(1, filters.page - 1) }))}" ${filters.page <= 1 ? 'aria-disabled="true" tabindex="-1"' : ''}>${esc(T('taskBoardPrevious'))}</a>
         <span>${esc(T('taskBoardPage', filters.page, pages))}</span>
         <a class="btn ${filters.page >= pages ? 'disabled' : ''}" href="${esc(taskBoardHref('', { page: Math.min(pages, filters.page + 1) }))}" ${filters.page >= pages ? 'aria-disabled="true" tabindex="-1"' : ''}>${esc(T('taskBoardNext'))}</a>`
      : '';
    if (filters.node) $('clearNode').href = taskBoardHref('', { node: '', page: 1 });
    $('taskBoardReset').hidden = filters.discipline === 'all' && filters.track === 'all' && filters.source === 'all' && !filters.query && !filters.node;
  }

  function renderTaskBoard() {
    const filters = STATE.taskBoard;
    const sourceOptions = TASK_CATALOG.sources(STATE.harborTasks).map(source =>
      `<option value="${esc(source)}" ${source === filters.source ? 'selected' : ''}>${esc(source)}</option>`).join('');
    $('viewMain').innerHTML = `
      <div class="container task-board">
        <header class="task-board-head">
          <div><h1>${esc(T('taskBoardTitle'))}</h1><p>${esc(T('taskBoardDesc'))}</p></div>
          ${REPORTS.listReports(STATE.submissions).length
            ? `<a class="btn" href="#reports">${esc(T('taskBoardPublishedReports'))} →</a>`
            : `<a class="btn" href="#atlas">${esc(T('homeAtlas'))} ↗</a>`}
        </header>
        <section class="task-board-controls" aria-label="${esc(T('taskBoardTitle'))}">
          ${filters.node ? `<div class="area-focus">
            <a href="#atlas/${encodeURIComponent(filters.node)}">${esc(T('taskFocus'))} · ${esc(taskNodeLabel(filters.node))}</a>
            <a href="${esc(taskBoardHref('', { node: '', page: 1 }))}" id="clearNode" aria-label="${esc(T('taskClearFocus'))}">×</a>
          </div>` : ''}
          <div class="task-board-filters">
            <input class="input" id="taskBoardQuery" type="search" value="${esc(filters.query)}" placeholder="${esc(T('taskBoardSearchPh'))}" aria-label="${esc(T('taskBoardSearchPh'))}" />
            <select class="input" id="taskBoardTrack" aria-label="${esc(T('taskBoardTrack'))}">
              <option value="all">${esc(T('taskBoardAllTracks'))}</option>
              <option value="science_track" ${filters.track === 'science_track' ? 'selected' : ''}>${esc(T('taskBoardScienceTrack'))}</option>
              <option value="ai_track" ${filters.track === 'ai_track' ? 'selected' : ''}>${esc(T('taskBoardAiTrack'))}</option>
            </select>
            <select class="input" id="taskBoardSource" aria-label="${esc(T('taskBoardSource'))}"><option value="all">${esc(T('taskBoardAllSources'))}</option>${sourceOptions}</select>
          </div>
          <div class="task-board-disciplines" id="taskBoardDisciplines"></div>
        </section>
        <div class="task-board-toolbar">
          <div class="task-board-count" id="taskBoardCount" aria-live="polite"></div>
          <button id="taskBoardReset" type="button">${esc(T('taskBoardReset'))} ×</button>
        </div>
        <section class="task-board-grid" id="taskBoardCards"></section>
        <nav class="task-board-pagination" id="taskBoardPagination" aria-label="${esc(T('taskPagination'))}"></nav>
      </div>`;
    $('taskBoardDisciplines').onclick = event => {
      const button = event.target.closest('[data-task-discipline]');
      if (!button) return;
      replaceTaskBoardState({ discipline: button.dataset.taskDiscipline, page: 1 });
      updateTaskBoardResults();
      $('taskBoardDisciplines').querySelector('[aria-pressed="true"]').focus();
    };
    $('taskBoardQuery').oninput = event => {
      replaceTaskBoardState({ query: event.target.value, page: 1 });
      updateTaskBoardResults();
    };
    $('taskBoardTrack').onchange = event => {
      replaceTaskBoardState({ track: event.target.value, page: 1 });
      updateTaskBoardResults();
    };
    $('taskBoardSource').onchange = event => {
      replaceTaskBoardState({ source: event.target.value, page: 1 });
      updateTaskBoardResults();
    };
    $('taskBoardReset').onclick = () => {
      STATE.taskBoard = Object.assign({}, TASK_CATALOG.DEFAULT_FILTERS, { alias: filters.alias });
      history.replaceState(null, '', taskBoardHref(''));
      renderTaskBoard();
    };
    updateTaskBoardResults();
  }

  function detailDefinition(task) {
    return `<dl class="task-detail-dl">
      <div><dt>${esc(T('taskBoardTaskId'))}</dt><dd class="mono">${esc(task.id)}</dd></div>
      <div><dt>${esc(T('taskBoardTrack'))}</dt><dd>${esc(taskTrackLabel(task.track))}</dd></div>
      <div><dt>${esc(T('taskBoardSource'))}</dt><dd>${esc(task.source_benchmark)}</dd></div>
      ${task.upstream_repo ? `<div><dt>${esc(T('taskBoardRepo'))}</dt><dd class="mono">${esc(task.upstream_repo)}</dd></div>` : ''}
      <div><dt>${esc(T('taskBoardRevision'))}</dt><dd class="mono">${esc(task.revision_id)}</dd></div>
      <div><dt>${esc(T('taskBoardCommit'))}</dt><dd class="mono">${esc(task.upstream_commit)}</dd></div>
      ${task.upstream_path ? `<div><dt>${esc(T('taskBoardPath'))}</dt><dd class="mono">${esc(task.upstream_path)}</dd></div>` : ''}
    </dl>`;
  }

  function specKv(label, value) {
    return `<span class="task-spec-kv"><span class="k">${esc(label)}</span><span class="v">${esc(value)}</span></span>`;
  }

  function detailSpecs(task) {
    const cpu = resourceValue(task, ['environment.cpus', 'verifier.environment.cpus']);
    const memory = resourceValue(task, ['environment.memory_mb', 'environment.memory', 'verifier.environment.memory_mb', 'verifier.environment.memory']);
    const gpu = resourceValue(task, ['environment.gpus', 'verifier.environment.gpus']);
    const storage = resourceValue(task, ['environment.storage_mb', 'verifier.environment.storage_mb']);
    const resources = [
      cpu == null ? '' : specKv(T('taskBoardCpu'), cpu),
      memory == null ? '' : specKv(T('taskBoardMemory'), formatMemory(memory)),
      gpu == null ? '' : specKv(T('taskBoardGpu'), gpu),
      storage == null ? '' : specKv(T('taskBoardStorage'), formatMemory(storage))
    ].filter(Boolean).join('');
    const timeouts = [
      resourceValue(task, ['agent.timeout_sec']) == null ? '' : specKv(T('taskBoardAgentTimeout'), formatDuration(resourceValue(task, ['agent.timeout_sec']))),
      resourceValue(task, ['verifier.timeout_sec']) == null ? '' : specKv(T('taskBoardVerifierTimeout'), formatDuration(resourceValue(task, ['verifier.timeout_sec']))),
      resourceValue(task, ['environment.build_timeout_sec']) == null ? '' : specKv(T('taskBoardBuildTimeout'), formatDuration(resourceValue(task, ['environment.build_timeout_sec'])))
    ].filter(Boolean).join('');
    const declared = `<span class="task-spec-empty">${esc(T('taskBoardUndeclared'))}</span>`;
    return `<dl class="task-spec-list">
      <div class="task-spec-row"><dt>${esc(T('taskSpecArea'))}</dt><dd class="task-spec-nodes">${detailNodes(task)}</dd></div>
      <div class="task-spec-row"><dt>${esc(T('taskBoardResources'))}</dt><dd>${resources || declared}</dd></div>
      <div class="task-spec-row"><dt>${esc(T('taskBoardTimeouts'))}</dt><dd>${timeouts || declared}</dd></div>
    </dl>`;
  }

  function detailNodes(task) {
    const nodeIds = [...new Set([...(task.node_ids || []), ...(task.secondary_nodes || []).map(node => node.node_id)])];
    const chips = nodeIds.map(id => `<a class="task-spec-chip" href="#atlas/${encodeURIComponent(id)}">${esc(taskNodeLabel(id))} <span aria-hidden="true">↗</span></a>`).join('');
    const first = nodeIds[0];
    const hasQuestion = first && (!catalogue || catalogue.view(currentLang()).byId.get(first)?.kind === 'question');
    const problem = hasQuestion ? `<a class="task-spec-problem" href="#problem/${encodeURIComponent(first)}">${esc(T('taskBoardProblemLink'))} →</a>` : '';
    return chips ? chips + problem : `<span class="task-spec-empty">${esc(T('taskBoardUndeclared'))}</span>`;
  }

  function detailReports(task) {
    const assessment = TASK_CATALOG.assessmentHtml(task, currentLang());
    const reports = TASK_CATALOG.reportsForTask(task, STATE.submissions, REPORTS);
    const current = reports.current
      ? `<a class="task-report-link current" href="${esc(REPORTS.reportRoute(reports.current, false))}"><strong>${esc(T('taskBoardCurrentReport'))}</strong><span class="mono">${esc(task.revision_id)} · ${esc(REPORTS.reportTime(reports.current))}</span></a>`
      : assessment ? '' : `<p class="task-report-empty">${esc(T('taskBoardNoCurrentReport'))}</p>`;
    const history = reports.history.length
      ? `<h3>${esc(T('taskBoardHistoryReports'))}</h3>${reports.history.map(item => `<a class="task-report-link history" href="${esc(REPORTS.reportRoute(item, false))}"><strong>${esc(T('taskBoardHistoryLabel'))}</strong><span class="mono">${esc(item.revision_id)} · ${esc(REPORTS.reportTime(item))}</span></a>`).join('')}`
      : '';
    return assessment + current + history;
  }

  function renderTaskDetailBoard() {
    const task = STATE.harborTasks.find(item => item.id === STATE.taskBoard.detailId || item.task_id === STATE.taskBoard.detailId);
    if (!task) {
      destroyTaskDiscussion();
      $('viewMain').innerHTML = `<div class="container task-board"><div class="task-board-empty"><p>${esc(T('taskNotFound'))}</p><a class="btn" href="${esc(taskBoardHref(''))}">${esc(T('taskBoardDetailBack'))}</a></div></div>`;
      return;
    }
    const discussionConfig = taskDiscussionConfig();
    const discussionIdentity = discussionConfig && taskDiscussionIdentity(task);
    destroyTaskDiscussion();
    const lang = currentLang();
    const title = TASK_CATALOG.taskTitle(task, lang, taskTopicLabel(task));
    const badge = TASK_CATALOG.taskBadge(task);
    const instructionUrl = safeExternalUrl(task.instruction_url);
    const sourceUrl = safeExternalUrl(task.url);
    const summary = TASK_CATALOG.taskSummary(task, lang);
    const rights = TASK_CATALOG.rightsHtml(task, lang);
    $('viewMain').innerHTML = `
      <div class="container task-detail">
        <a class="task-detail-back" href="${esc(taskBoardHref(''))}">← ${esc(T('taskBoardDetailBack'))}</a>
        <header class="task-detail-head">
          <div class="task-card-head" data-discipline="${esc(task.discipline)}">
            <div class="task-card-discipline">${esc(I18N.tDom(task.discipline))} · ${esc(taskTrackLabel(task.track))}</div>
            <div class="task-card-head-meta">
              <span class="task-card-id mono">${esc(task.id)}</span>
              ${badge ? `<span class="task-card-badge mono" title="${esc(task.id)}">${esc(badge)}</span>` : ''}
            </div>
          </div>
          <h1>${esc(title)}</h1>
          <div class="task-byline">${esc(task.source_benchmark)} · <code>${esc(String(task.revision_id || '').slice(0, 8))}</code></div>
          <div class="task-detail-actions">
            ${instructionUrl ? `<a class="btn primary" href="${esc(instructionUrl)}" target="_blank" rel="noopener">${esc(T('taskBoardOriginal'))} ↗</a>` : ''}
            ${sourceUrl && sourceUrl !== instructionUrl ? `<a class="btn" href="${esc(sourceUrl)}" target="_blank" rel="noopener">${esc(T(instructionUrl ? 'taskBoardPinnedSource' : 'taskBoardSourcePage'))} ↗</a>` : ''}
            ${discussionIdentity ? `<button type="button" class="btn" id="taskDiscussionJump">${esc(T('taskDiscussionJump'))} <span aria-hidden="true">↓</span></button>` : ''}
          </div>
        </header>
        <section class="task-detail-section task-spec" aria-labelledby="taskSpecTitle">
          <h2 id="taskSpecTitle">${esc(T('taskBoardSpecs'))}</h2>
          ${detailSpecs(task)}
        </section>
        <section class="task-detail-section task-context" aria-labelledby="taskContextTitle">
          <h2 id="taskContextTitle">${esc(T('taskScientificContext'))}</h2>
          <p class="task-detail-summary">${esc(summary || T('taskNoSummary'))}</p>
        </section>
        <section class="task-detail-section">
          <h2>${esc(T('taskBoardReports'))}</h2>
          <div class="task-detail-reports">${detailReports(task)}</div>
          <a class="method-link" href="#overview">${esc(T('navOverview'))} →</a>
        </section>
        ${discussionIdentity ? `
          <section class="task-detail-section task-discussion" id="task-discussion" aria-labelledby="taskDiscussionTitle">
            <h2 id="taskDiscussionTitle" tabindex="-1">${esc(T('taskDiscussionTitle'))}</h2>
            <p class="task-discussion-prompt">${esc(T('taskDiscussionPrompt'))}</p>
            ${summary ? '' : `<p class="task-discussion-note">${esc(T('taskDiscussionNoSummary'))}</p>`}
            <p class="task-discussion-note">${esc(T('taskDiscussionAccess'))} ${esc(T('taskDiscussionGuide'))}</p>
            <p class="task-discussion-warning">${esc(T('taskDiscussionPublic'))}</p>
            <div class="task-discussion-mount" id="taskDiscussionMount" data-state="loading">
              <div class="giscus task-discussion-giscus" id="${esc(discussionIdentity.containerId)}"></div>
              <p class="task-discussion-status" data-task-discussion-status role="status" aria-live="polite">${esc(T('taskDiscussionLoading'))}</p>
              <div class="task-discussion-actions" data-task-discussion-actions hidden>
                <button type="button" class="btn" data-task-discussion-retry hidden>${esc(T('taskDiscussionRetry'))}</button>
                <a class="btn" data-task-discussion-public href="${TASK_DISCUSSION_PUBLIC_ORIGIN}/#harbor-tasks" rel="noreferrer">${esc(T('taskDiscussionOpenPublic'))} <span aria-hidden="true">↗</span></a>
                <a class="btn" href="https://github.com/${TASK_DISCUSSION_REPO}/discussions" target="_blank" rel="noopener noreferrer">${esc(T('taskDiscussionOpenGithub'))} <span aria-hidden="true">↗</span></a>
              </div>
            </div>
          </section>` : ''}
        <details class="task-detail-section task-runtime">
          <summary>${esc(T('taskBoardRuntime'))}</summary>
          ${detailDefinition(task)}
        </details>
        ${rights ? `<details class="task-detail-section task-detail-rights"><summary>${esc(T('taskBoardRightsSource'))}</summary>${rights}</details>` : ''}
      </div>`;

    if (!discussionIdentity) return;
    const discussionMount = $('taskDiscussionMount');
    const publicLink = discussionMount.querySelector('[data-task-discussion-public]');
    if (publicLink) publicLink.hidden = isTaskDiscussionPublicOrigin(window.location);
    $('taskDiscussionJump').onclick = () => {
      $('taskDiscussionTitle').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      $('taskDiscussionTitle').focus({ preventScroll: true });
    };
    discussionMount.querySelector('[data-task-discussion-retry]').onclick = () => {
      $('taskDiscussionTitle').focus({ preventScroll: true });
      destroyTaskDiscussion();
      startTaskDiscussion(discussionMount, discussionIdentity, discussionConfig);
    };
    startTaskDiscussion(discussionMount, discussionIdentity, discussionConfig);
  }

  function handleRoute() {
    const raw = (window.location.hash || '').replace(/^#/, '') || (catalogue?.preview ? 'atlas' : '');
    if (catalogue?.preview && (raw === 'submit' || raw.startsWith('submit/'))) {
      navigate('#problems');
      return;
    }
    const taskRoute = TASK_CATALOG.parseRoute(raw);
    if (catalogue && taskRoute?.node && !taskNode(taskRoute.node)) {
      const view = catalogue.view(currentLang());
      const targets = view.resolve(taskRoute.node);
      const owner = STATE.harborTasks.find(t => t.id === taskRoute.detailId)?.node_ids[0];
      if (owner || targets.length === 1) {
        taskRoute.node = owner || targets[0];
      } else {
        navigate('#problem/' + encodeURIComponent(taskRoute.node));
        return;
      }
    }
    if (taskRoute) {
      // Keep the reader's place only when returning to the same filtered page.
      const listRoute = TASK_CATALOG.buildRoute(taskRoute, '', taskRoute.alias);
      const fromList = STATE.view === 'tasks' && !STATE.taskBoard.detailId;
      const returning = !taskRoute.detailId && STATE.listPosition?.route === listRoute;
      const position = returning ? STATE.listPosition : null;
      STATE.listPosition = fromList && taskRoute.detailId && taskBoardHref('') === listRoute
        ? { route: listRoute, top: window.scrollY, taskId: taskRoute.detailId }
        : null;
      STATE.view = 'tasks';
      STATE.taskBoard = taskRoute;
      STATE.activeTaskId = null;
      STATE.activeReport = null;
      render();
      if (position) {
        const link = Array.from(document.querySelectorAll('.task-card h2 a'))
          .find(a => a.hash === taskBoardHref(position.taskId));
        link?.focus({ preventScroll: true });
        window.scrollTo({ top: position.top, behavior: 'instant' });
      }
      return;
    }
    STATE.listPosition = null;
    if (raw === 'problems' || (catalogue && raw.startsWith('problems/'))) {
      if (catalogue && catalogue.layers.includes(raw.slice(9))) STATE.problemLayer = raw.slice(9);
      STATE.view = 'problems';
      STATE.activeProblemId = null;
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else if (raw.startsWith('problem/')) {
      STATE.view = 'problem';
      try {
        STATE.activeProblemId = decodeURIComponent(raw.slice('problem/'.length));
      } catch (_) {
        STATE.activeProblemId = null;
      }
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else if (raw === 'case-demo') {
      STATE.view = 'case';
      STATE.caseJudgments = {};
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else if (raw.startsWith('report/') || raw.startsWith('report-demo/')) {
      const demo = raw.startsWith('report-demo/');
      const parts = raw.slice((demo ? 'report-demo/' : 'report/').length).split('/');
      STATE.view = 'reports';
      STATE.activeTaskId = null;
      STATE.activeReport = parts.length >= 2 ? {
        taskUid: decodeURIComponent(parts[0]),
        revisionId: decodeURIComponent(parts.slice(1).join('/')),
        demo
      } : null;
    } else if (raw.startsWith('review/')) {
      STATE.view = 'detail';
      STATE.activeTaskId = decodeURIComponent(raw.slice('review/'.length));
      STATE.activeReport = null;
    } else if (raw.startsWith('atlas/')) {
      STATE.view = 'atlas';
      STATE.activeTaskId = null;
      let focusId;
      try { focusId = decodeURIComponent(raw.slice('atlas/'.length)); } catch (_) { focusId = ''; }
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
    } else if (raw === 'reports') {
      STATE.view = 'reports';
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else if (raw === 'reviews' || raw === 'review-list') {
      STATE.view = 'reviews';
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else if (!raw || raw === 'home' || raw === 'submit') {
      STATE.view = raw || 'home';
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    } else {
      STATE.view = 'atlas';
      STATE.activeTaskId = null;
      STATE.activeReport = null;
    }
    render();
  }

  function updateNavHighlight() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      const target = btn.dataset.tab;
      const active = target === STATE.view || (target === 'reports' && ['tasks', 'detail', 'reviews'].includes(STATE.view));
      btn.classList.toggle('active', active);
      btn.ariaCurrent = active ? 'page' : null;
    });
  }

  function render() {
    updateNavHighlight();
    if (!(STATE.view === 'tasks' && STATE.taskBoard && STATE.taskBoard.detailId)) destroyTaskDiscussion();
    if (STATE.view !== 'home') destroyAstrolabe();
    const isAtlas = STATE.view === 'atlas';
    $('viewAtlas').classList.toggle('hidden', !isAtlas);
    $('viewMain').classList.toggle('hidden', isAtlas);
    postToAtlas({ type: 'scimodel:set-visible', visible: isAtlas });

    if (isAtlas) return;
    if (STATE.view === 'home') {
      renderHome();
    } else if (STATE.view === 'problems') {
      renderProblems();
    } else if (STATE.view === 'problem') {
      renderProblemDetail();
    } else if (STATE.view === 'case') {
      renderCaseDemo();
    } else if (STATE.view === 'tasks') {
      if (STATE.taskBoard && STATE.taskBoard.detailId) renderTaskDetailBoard();
      else renderTaskBoard();
    } else if (STATE.view === 'reports') {
      renderReports();
    } else if (STATE.view === 'reviews') {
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

  function reportFactText(fact) {
    const generated = ['reliableControls', 'failedControl', 'environmentFailure', 'insufficientEvidence'];
    return {
      title: generated.includes(fact.title) ? T('fact_' + fact.title) : fact.title,
      statement: fact.title === 'scope' ? fact.statement : (generated.includes(fact.title) ? T('fact_' + fact.title + '_statement') : fact.statement)
    };
  }

  function reportList(items) {
    return items.map(item => `<li>${esc(item)}</li>`).join('');
  }

  function reportEvidenceRef(reference) {
    if (typeof reference === 'string' && /^https:\/\/[^\s]+$/i.test(reference)) {
      return `<a href="${esc(reference)}" target="_blank" rel="noopener noreferrer">${esc(reference)}</a>`;
    }
    return esc(reference);
  }

  function renderReportDirectory(reports, active) {
    const tasks = new Map();
    for (const item of REPORTS.searchReports(reports, STATE.reportSearch)) {
      if (!tasks.has(item.task_uid)) tasks.set(item.task_uid, item);
    }
    if (!tasks.size) return `<div class="report-directory-empty">${esc(T('emptyFiltered'))}</div>`;
    return Array.from(tasks.values(), item => `
      <a class="report-directory-group report-directory-link ${active.task_uid === item.task_uid ? 'active' : ''}"
         href="${esc(REPORTS.reportRoute(item, false))}">
        <span class="report-directory-task">${esc(item.title)}</span>
        <span class="report-directory-uid">${esc(I18N.tDom(item.discipline))} · ${esc(REPORTS.reportTime(item))}</span>
      </a>
    `).join('');
  }

  function renderReportFacts(task) {
    return REPORTS.measuredFacts(task).map(fact => {
      const content = reportFactText(fact);
      return `
        <article class="report-fact report-fact-${esc(fact.kind)}">
          <h3>${esc(content.title)}</h3>
          <p>${esc(content.statement)}</p>
          ${fact.evidence.length ? `<div class="report-evidence"><strong>${esc(T('evidenceLbl'))}</strong><ul>${fact.evidence.map(ref => `<li>${reportEvidenceRef(ref)}</li>`).join('')}</ul></div>` : ''}
        </article>
      `;
    }).join('');
  }

  function renderReportRun(task) {
    const rep = task.eval_report || {};
    const controls = [
      ['Oracle', rep.oracle_check],
      [T('attackSuiteLbl'), rep.attack_suite || rep.noop_check]
    ].filter(entry => entry[1] && (entry[1].score || entry[1].note));
    const probe = rep.probe_run || rep.baseline_check;
    return `
      <details class="report-disclosure">
        <summary>${esc(T('reportRunDetails'))}</summary>
        <div class="report-disclosure-body">
          <dl class="report-dl">
            <div><dt>${esc(T('reportRunId'))}</dt><dd class="mono">${esc(rep.run_id || T('reportNoLog'))}</dd></div>
            <div><dt>${esc(T('reportEnvironment'))}</dt><dd>${esc(rep.runner_env || T('reportNoLog'))}</dd></div>
            <div><dt>${esc(T('reportDuration'))}</dt><dd>${esc(rep.total_duration_sec != null ? rep.total_duration_sec + 's' : T('reportNoLog'))}</dd></div>
            <div><dt>${esc(T('reportLog'))}</dt><dd class="mono">${reportEvidenceRef(rep.full_log_ref || T('reportNoLog'))}</dd></div>
          </dl>
          <h3>${esc(T('reportControls'))}</h3>
          ${controls.length ? controls.map(([label, value]) => `
            <div class="report-control"><strong>${esc(label)}</strong><span>${esc(value.score || '')}</span><p>${esc(value.note || '')}</p></div>
          `).join('') : `<p class="report-muted">${esc(T('reportNoControls'))}</p>`}
          <details class="report-agent">
            <summary>${esc(T('reportAgentEvidence'))}</summary>
            <div class="report-disclosure-body">
              ${probe ? `<p><strong>${esc(probe.model || '')}</strong> · ${esc(probe.score || '')}</p><p>${esc(probe.resource_usage || '')}</p>` : `<p class="report-muted">${esc(T('reportNoAgent'))}</p>`}
            </div>
          </details>
        </div>
      </details>
    `;
  }

  function renderReportTrajectory(task) {
    const steps = task.eval_report?.steps || [];
    return `
      <details class="report-disclosure">
        <summary>${esc(T('reportTrajectory'))}</summary>
        <div class="report-disclosure-body">
          ${steps.length ? steps.map(step => `
            <details class="step-item">
              <summary><span><span class="pill mono">STEP ${esc(step.step)}</span> ${esc(step.name)}</span><span class="mono">${esc(step.duration || '')}</span></summary>
              <div class="step-body">
                ${step.event_id ? `<p class="mono">${esc(step.event_id)}</p>` : ''}
                ${step.log_anchor ? `<p class="mono">${esc(step.log_anchor)}</p>` : ''}
                <div class="step-cmd">$ ${esc(step.cmd || '')}</div>
                <pre class="step-out">${esc(step.output || '')}</pre>
              </div>
            </details>
          `).join('') : `<p class="report-muted">${esc(T('reportNoTrajectory'))}</p>`}
        </div>
      </details>
    `;
  }

  function renderReportReproduction(task) {
    const contract = task.run_contract || {};
    return `
      <details class="report-disclosure">
        <summary>${esc(T('reportReproduction'))}</summary>
        <div class="report-disclosure-body">
          <dl class="report-dl">
            <div><dt>Harbor</dt><dd>${esc(contract.harbor_version || task.modules?.m4_artifacts?.harbor_version || T('reportNoLog'))}</dd></div>
            <div><dt>Data</dt><dd>${esc(contract.data_version || T('reportNoLog'))}</dd></div>
            <div><dt>Hardware</dt><dd>${esc(contract.hardware || T('reportNoLog'))}</dd></div>
            <div><dt>Network</dt><dd>${esc(contract.network_policy || T('reportNoLog'))}</dd></div>
          </dl>
          ${task.verified_repro_cmd ? `<div class="step-cmd">$ ${esc(task.verified_repro_cmd)}</div>` : `<p class="report-muted">${esc(T('reportNoRepro'))}</p>`}
        </div>
      </details>
    `;
  }

  function renderReportReviews(task) {
    const reviews = REPORTS.publicReviews(task);
    if (!reviews.length) return '';
    return `
      <details class="report-disclosure">
        <summary>${esc(T('reportReviews'))}</summary>
        <div class="report-disclosure-body">
          ${reviews.map(review => `
            <article class="report-review">
              <h3>${esc(review.reviewer || T('reportReviewer'))}</h3>
              <p>${esc(review.text?.summary || '')}</p>
              <p><strong>${esc(T('reportChecked'))}</strong> ${esc(review.checked_scope || '')}</p>
              <p><strong>${esc(T('reportUnchecked'))}</strong> ${esc(review.unchecked_scope || '')}</p>
              <h4>${esc(T('reportStrengths'))}</h4><ul>${reportList(review.text?.strengths || [])}</ul>
              <h4>${esc(T('reportWeaknesses'))}</h4><ul>${reportList(review.text?.weaknesses || [])}</ul>
              <h4>${esc(T('reportQuestions'))}</h4><ul>${reportList(review.text?.questions || [])}</ul>
            </article>
          `).join('')}
        </div>
      </details>
    `;
  }

  function renderReportDecision(task) {
    const decision = REPORTS.publicDecision(task);
    if (!decision) return '';
    const outcome = decision.verdict ? certMeta(decision.verdict).text : '';
    return `
      <section class="report-conclusion">
        <h2>${esc(T('reportDecision'))}</h2>
        ${outcome ? `<p><strong>${esc(T('reportOutcome'))}</strong> ${esc(outcome)}</p>` : ''}
        <p>${esc(decision.rationale || '')}</p>
        ${decision.decided_at ? `<p class="mono">${esc(decision.decided_at)}</p>` : ''}
      </section>
    `;
  }

  function renderReportArticle(task, options) {
    const report = task.quality_report || {};
    const history = REPORTS.historyFor(options.items, task.task_uid, options);
    const overview = report.overview || task.summary || '';
    const summary = task.ai_audit?.blind_stage === 'revealed' ? report.summary : '';
    return `
      <article class="report-article">
        ${task.is_demo ? `<div class="banner amber report-demo-banner">${esc(T('reportDemoBanner'))}</div>` : ''}
        <header class="report-header">
          <div>
            <div class="eyebrow">${esc(I18N.tDom(task.discipline))} · ${esc(task.node_id)}</div>
            <h1>${esc(task.title)}</h1>
            <div class="report-meta">
              <span class="pill accent mono">${esc(T('reportFixedVersion'))} · ${esc(task.revision_id)}</span>
              <span class="mono">${esc(task.task_uid)}</span>
              ${report.published_at ? `<span>${esc(T('reportPublished'))} ${esc(report.published_at)}</span>` : ''}
              <span>${esc(T('reportUpdated'))} ${esc(REPORTS.reportTime(task))}</span>
            </div>
          </div>
          <button class="btn sm" id="reportCopyLink">${esc(T('reportCopyLink'))}</button>
        </header>

        <section class="report-section">
          <h2>${esc(T('reportTaskOverview'))}</h2>
          <p>${esc(overview)}</p>
        </section>

        <section class="report-section">
          <h2>${esc(T('reportMeasuredFindings'))}</h2>
          <div class="report-facts">${renderReportFacts(task)}</div>
          ${!task.is_demo && !REPORTS.publicDecision(task) ? `<p class="report-muted">${esc(T('reportNoDecision'))}</p>` : ''}
        </section>

        <section class="report-section report-evidence-sections">
          ${renderReportRun(task)}
          ${renderReportTrajectory(task)}
          ${renderReportReproduction(task)}
          ${renderReportReviews(task)}
        </section>

        ${renderReportDecision(task)}
        ${summary ? `<section class="report-conclusion"><h2>${esc(T('reportSummary'))}</h2><p>${esc(summary)}</p></section>` : ''}

        ${history.length > 1 ? `
          <section class="report-section report-history">
            <h2>${esc(T('reportOtherVersions'))}</h2>
            ${history.map(item => `<a class="report-version-link ${item.revision_id === task.revision_id ? 'active' : ''}" href="${esc(REPORTS.reportRoute(item, Boolean(item.is_demo)))}"><span class="mono">${esc(item.revision_id)}</span><span>${esc(REPORTS.reportTime(item))}</span></a>`).join('')}
          </section>
        ` : ''}
      </article>
    `;
  }

  const ASTROLABE_RUNTIME = {
    rafId: 0,
    timerId: 0,
    cleanup: null,
    redraw: null
  };

  const ASTROLABE_SECTOR_CODES = {
    '生命科学': 'BIO',
    '物理与天文': 'PHY',
    '化学与材料': 'CHEM',
    '信息与计算': 'CS',
    '地球与气候': 'EARTH',
    '能源与工程': 'ENG',
    '数学': 'MATH'
  };

  const ASTROLABE_COLORS = {
    dark: {
      '生命科学': '#34D399',
      '物理与天文': '#C084FC',
      '化学与材料': '#FBBF24',
      '信息与计算': '#38BDF8',
      '地球与气候': '#2DD4BF',
      '能源与工程': '#FB7185',
      '数学': '#818CF8'
    },
    light: {
      '生命科学': '#059669',
      '物理与天文': '#7C3AED',
      '化学与材料': '#D97706',
      '信息与计算': '#0284C7',
      '地球与气候': '#0D9488',
      '能源与工程': '#E11D48',
      '数学': '#4F46E5'
    }
  };

  function hashSeed(text) {
    let h = 2166136261;
    const str = String(text || '');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295;
  }

  function destroyAstrolabe() {
    if (ASTROLABE_RUNTIME.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(ASTROLABE_RUNTIME.rafId);
    }
    if (ASTROLABE_RUNTIME.timerId) clearInterval(ASTROLABE_RUNTIME.timerId);
    if (typeof ASTROLABE_RUNTIME.cleanup === 'function') ASTROLABE_RUNTIME.cleanup();
    ASTROLABE_RUNTIME.rafId = 0;
    ASTROLABE_RUNTIME.timerId = 0;
    ASTROLABE_RUNTIME.cleanup = null;
    ASTROLABE_RUNTIME.redraw = null;
  }

  // Interactive precision scientific astrolabe driven by real catalog nodes and task coverage.
  function drawSky() {
    if (ASTROLABE_RUNTIME.redraw) {
      ASTROLABE_RUNTIME.redraw();
      return;
    }
    initAstrolabe();
  }

  function initAstrolabe() {
    destroyAstrolabe();
    const canvas = $('sky');
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;

    const readoutEl = $('astrolabeReadout');
    const stageEl = $('astrolabeStage');
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    const sourceNodes = (catalogue ? STATE.nodes.filter(n => n.kind === 'question') : STATE.nodes) || [];
    const byDomain = new Map(DOMAINS.map(d => [d, []]));
    for (const node of sourceNodes) {
      if (byDomain.has(node.dom)) byDomain.get(node.dom).push(node);
    }

    // Precompute real task & benchmark counts per node.
    const nodeTaskCounts = new Map();
    const nodeSources = new Map();
    for (const task of STATE.harborTasks || []) {
      const src = task.source_benchmark || '';
      for (const nid of task.node_ids || []) {
        nodeTaskCounts.set(nid, (nodeTaskCounts.get(nid) || 0) + 1);
        if (src) {
          if (!nodeSources.has(nid)) nodeSources.set(nid, new Set());
          nodeSources.get(nid).add(src);
        }
      }
    }

    const sectorCount = DOMAINS.length;
    const sectorSpan = (Math.PI * 2) / sectorCount;
    const baseAngle = -Math.PI / 2 - sectorSpan / 2;
    const stars = [];

    DOMAINS.forEach((dom, sIdx) => {
      const list = (byDomain.get(dom) || []).slice().sort((a, b) => {
        const diff = (nodeTaskCounts.get(b.id) || 0) - (nodeTaskCounts.get(a.id) || 0);
        return diff || String(a.id).localeCompare(String(b.id));
      });
      const start = baseAngle + sIdx * sectorSpan;
      const pad = sectorSpan * 0.11;
      const usable = sectorSpan - pad * 2;
      const count = list.length;

      list.forEach((node, idx) => {
        const tasks = nodeTaskCounts.get(node.id) || 0;
        const sources = nodeSources.get(node.id)?.size || 0;
        const j1 = hashSeed(node.id + ':a');
        const j2 = hashSeed(node.id + ':r');
        // Spread deterministically across sector angle with subtle organic variation.
        const frac = count > 1 ? (idx + 0.5) / count : 0.5;
        const angle = start + pad + usable * Math.min(0.96, Math.max(0.04, frac + (j1 - 0.5) * (0.7 / Math.max(count, 3))));
        // High-coverage problems orbit inner/mid bands; unmapped frontier problems sit along outer rim.
        let radiusNorm;
        if (tasks > 0) {
          const weight = Math.min(1, Math.log1p(tasks) / Math.log1p(36));
          radiusNorm = 0.67 - weight * 0.34 + (j2 - 0.5) * 0.08;
        } else {
          radiusNorm = 0.72 + j2 * 0.14;
        }
        const azimuthDeg = (((angle + Math.PI / 2) * 180) / Math.PI + 360) % 360;
        stars.push({
          id: node.id,
          dom,
          sectorIndex: sIdx,
          title: node.title || node.short || node.id,
          short: node.short || node.title || node.id,
          tasks,
          sources,
          angle,
          radiusNorm,
          azimuthDeg,
          size: tasks > 0 ? 2.1 + Math.min(2.4, Math.sqrt(tasks) * 0.42) : 1.7
        });
      });
    });

    // Build an interleaved spotlight rotation across all 7 disciplines (favoring task-bearing nodes).
    const playlist = [];
    const perSector = DOMAINS.map((_, sIdx) =>
      stars.map((s, i) => ({ s, i })).filter(x => x.s.sectorIndex === sIdx)
    );
    const maxLen = Math.max(0, ...perSector.map(arr => arr.length));
    for (let rank = 0; rank < Math.min(maxLen, 4); rank++) {
      for (const bucket of perSector) {
        if (bucket[rank]) playlist.push(bucket[rank].i);
      }
    }
    if (!playlist.length && stars.length) playlist.push(0);

    let playCursor = 0;
    let activeIdx = playlist.length ? playlist[0] : -1;
    let hovering = false;
    let pointerX = 0;
    let pointerY = 0;
    let width = 560;
    let height = 460;
    let dpr = 1;
    let cx = 280;
    let cy = 205;
    let dialR = 158;
    let vernierPhase = 0;
    let reticleAngle = activeIdx >= 0 ? stars[activeIdx].angle : -Math.PI / 2;
    let reticleRadiusNorm = activeIdx >= 0 ? stars[activeIdx].radiusNorm : 0.5;
    let lastTime = 0;

    function starXY(star) {
      return {
        x: cx + Math.cos(star.angle) * star.radiusNorm * dialR,
        y: cy + Math.sin(star.angle) * star.radiusNorm * dialR
      };
    }

    function syncReadout() {
      if (!readoutEl) return;
      const star = activeIdx >= 0 ? stars[activeIdx] : null;
      if (!star) {
        readoutEl.href = '#problems';
        readoutEl.removeAttribute('data-discipline');
        readoutEl.innerHTML = `
          <span class="astrolabe-readout-top mono">
            <span class="astrolabe-dot"></span>
            <span>${esc(T('astrolabeTag'))}</span>
          </span>
          <strong class="astrolabe-readout-title">${esc(T('homeExploreProblems'))}</strong>
          <span class="astrolabe-readout-meta">${esc(T('astrolabeHint'))}</span>`;
        return;
      }
      readoutEl.href = '#problem/' + encodeURIComponent(star.id);
      readoutEl.dataset.discipline = star.dom;
      const az = String(star.azimuthDeg.toFixed(1)).padStart(5, '0') + '°';
      readoutEl.innerHTML = `
        <span class="astrolabe-readout-top mono">
          <span class="astrolabe-dot"></span>
          <span>${esc(star.id)}</span>
          <span class="astrolabe-sep">·</span>
          <span>${esc(I18N.tDom(star.dom))}</span>
          <span class="astrolabe-az">AZ ${az}</span>
        </span>
        <strong class="astrolabe-readout-title">${esc(star.title)}</strong>
        <span class="astrolabe-readout-meta">
          <span>${esc(T('astrolabeMeta', star.tasks, star.sources))}</span>
          <span class="astrolabe-go">${esc(T('astrolabeOpenNode'))} →</span>
        </span>`;
    }

    function resize() {
      const rect = stageEl?.getBoundingClientRect?.();
      const targetW = rect && rect.width > 120 ? Math.round(rect.width) : 540;
      const targetH = rect && rect.height > 120 ? Math.round(rect.height) : 456;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = targetW;
      height = targetH;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      cx = width * 0.5;
      const dockReserve = width < 520 ? 124 : 106;
      const topReserve = 26;
      const usableH = Math.max(200, height - dockReserve - topReserve);
      cy = topReserve + usableH * 0.5;
      dialR = Math.max(88, Math.min(width * 0.35, usableH * 0.395));
    }

    function renderFrame(dt) {
      const light = currentTheme() === 'light';
      const palette = light ? ASTROLABE_COLORS.light : ASTROLABE_COLORS.dark;
      const teal = light ? '#007369' : '#65E5D1';
      const ink = light ? '#0F172A' : '#E2E8F0';
      const muted = light ? '#475569' : '#94A3B8';
      const ringStroke = light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.18)';
      const ringStrong = light ? 'rgba(0, 115, 105, 0.32)' : 'rgba(101, 229, 209, 0.34)';
      const activeStar = activeIdx >= 0 ? stars[activeIdx] : null;

      if (!reducedMotion) {
        vernierPhase += dt * 0.11;
      }

      if (activeStar) {
        if (reducedMotion) {
          reticleAngle = activeStar.angle;
          reticleRadiusNorm = activeStar.radiusNorm;
        } else {
          const ease = 1 - Math.exp(-dt * 8.5);
          let delta = activeStar.angle - reticleAngle;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          reticleAngle += delta * ease;
          reticleRadiusNorm += (activeStar.radiusNorm - reticleRadiusNorm) * ease;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle observatory atmospheric glow (restrained, high-craft).
      const bgGlow = ctx.createRadialGradient(cx, cy, dialR * 0.08, cx, cy, dialR * 1.38);
      if (light) {
        bgGlow.addColorStop(0, 'rgba(0, 115, 105, 0.07)');
        bgGlow.addColorStop(0.55, 'rgba(2, 132, 199, 0.035)');
        bgGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        bgGlow.addColorStop(0, 'rgba(56, 189, 248, 0.11)');
        bgGlow.addColorStop(0.55, 'rgba(101, 229, 209, 0.045)');
        bgGlow.addColorStop(1, 'rgba(8, 14, 27, 0)');
      }
      ctx.fillStyle = bgGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, dialR * 1.38, 0, Math.PI * 2);
      ctx.fill();

      // Calibrated inner dial plate.
      const plate = ctx.createRadialGradient(cx, cy, 0, cx, cy, dialR);
      plate.addColorStop(0, light ? 'rgba(255, 255, 255, 0.65)' : 'rgba(12, 22, 42, 0.68)');
      plate.addColorStop(1, light ? 'rgba(235, 242, 249, 0.40)' : 'rgba(8, 15, 30, 0.25)');
      ctx.fillStyle = plate;
      ctx.beginPath();
      ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
      ctx.fill();

      // Concentric calibrated orbits.
      const orbits = [
        { r: dialR * 0.34, dash: [] },
        { r: dialR * 0.60, dash: [2.5, 4.5] },
        { r: dialR * 0.85, dash: [] },
        { r: dialR, dash: [] },
        { r: dialR * 1.06, dash: [] }
      ];
      orbits.forEach((o, i) => {
        ctx.save();
        ctx.setLineDash(o.dash);
        ctx.beginPath();
        ctx.arc(cx, cy, o.r, 0, Math.PI * 2);
        ctx.strokeStyle = i === 3 ? ringStrong : ringStroke;
        ctx.lineWidth = i === 3 ? 1.05 : 0.75;
        ctx.stroke();
        ctx.restore();
      });

      // Classical off-center astrolabe ecliptic circle.
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx - dialR * 0.11, cy - dialR * 0.08, dialR * 0.56, 0, Math.PI * 2);
      ctx.strokeStyle = light ? 'rgba(0, 115, 105, 0.16)' : 'rgba(101, 229, 209, 0.15)';
      ctx.lineWidth = 0.75;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();

      // Slowly counter-rotating precision vernier arcs on outer bezel.
      const verniers = [
        { r: dialR * 1.11, a: vernierPhase, len: 0.72, color: teal, alpha: light ? 0.42 : 0.45 },
        { r: dialR * 1.11, a: vernierPhase + Math.PI, len: 0.48, color: muted, alpha: 0.32 },
        { r: dialR * 1.03, a: -vernierPhase * 0.75 + 0.9, len: 0.55, color: teal, alpha: 0.28 }
      ];
      for (const v of verniers) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, v.r, v.a, v.a + v.len);
        ctx.strokeStyle = v.color;
        ctx.globalAlpha = v.alpha;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        // Vernier end pip.
        const px = cx + Math.cos(v.a) * v.r;
        const py = cy + Math.sin(v.a) * v.r;
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = v.color;
        ctx.fill();
        ctx.restore();
      }

      // Degree tick marks around outer bezel (120 ticks = every 3°).
      ctx.save();
      for (let deg = 0; deg < 360; deg += 3) {
        const rad = (deg - 90) * (Math.PI / 180);
        const major = deg % 45 === 0;
        const medium = deg % 15 === 0;
        const r0 = dialR * (major ? 0.975 : 1.0);
        const r1 = dialR * (major ? 1.07 : medium ? 1.045 : 1.028);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
        ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
        ctx.strokeStyle = major ? ringStrong : ringStroke;
        ctx.lineWidth = major ? 1.1 : 0.65;
        ctx.stroke();
      }
      ctx.restore();

      // 7 Discipline sector spokes, color arcs & etched sector codes.
      ctx.save();
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      DOMAINS.forEach((dom, sIdx) => {
        const start = baseAngle + sIdx * sectorSpan;
        const mid = start + sectorSpan / 2;
        const end = start + sectorSpan;
        const color = palette[dom] || teal;
        const isCurrent = activeStar && activeStar.sectorIndex === sIdx;

        // Hairline sector divider spoke.
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(start) * dialR * 0.14, cy + Math.sin(start) * dialR * 0.14);
        ctx.lineTo(cx + Math.cos(start) * dialR, cy + Math.sin(start) * dialR);
        ctx.strokeStyle = ringStroke;
        ctx.lineWidth = 0.7;
        ctx.stroke();

        // Colored discipline rim arc.
        ctx.beginPath();
        ctx.arc(cx, cy, dialR * 0.955, start + 0.04, end - 0.04);
        ctx.strokeStyle = color;
        ctx.globalAlpha = isCurrent ? 0.92 : (light ? 0.34 : 0.28);
        ctx.lineWidth = isCurrent ? 2.4 : 1.3;
        ctx.stroke();

        // Highlight active wedge gently.
        if (isCurrent) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, dialR * 0.95, start, end);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.globalAlpha = light ? 0.055 : 0.065;
          ctx.fill();
        }

        // Etched sector code outside bezel.
        const labelR = dialR * 1.155;
        ctx.globalAlpha = isCurrent ? 0.98 : (light ? 0.62 : 0.56);
        ctx.fillStyle = isCurrent ? color : muted;
        ctx.fillText(ASTROLABE_SECTOR_CODES[dom] || '', cx + Math.cos(mid) * labelR, cy + Math.sin(mid) * labelR);
      });
      ctx.restore();

      // Delicate intra-sector constellation filaments.
      const coords = stars.map(starXY);
      ctx.save();
      for (let i = 0; i < stars.length; i++) {
        const a = stars[i];
        const pa = coords[i];
        const isActiveA = i === activeIdx;
        const color = palette[a.dom] || teal;
        for (let j = i + 1; j < stars.length; j++) {
          const b = stars[j];
          if (a.sectorIndex !== b.sectorIndex) continue;
          const pb = coords[j];
          const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
          if (dist < dialR * 0.34) {
            const highlight = isActiveA || j === activeIdx;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.strokeStyle = color;
            ctx.globalAlpha = highlight ? (light ? 0.42 : 0.46) : (light ? 0.11 : 0.10);
            ctx.lineWidth = highlight ? 1.05 : 0.6;
            ctx.stroke();
          }
        }
      }
      ctx.restore();

      // Center astrolabe 4-point star emblem echoing AtlasBench² brand mark.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = ringStrong;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, dialR * 0.11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = teal;
      ctx.globalAlpha = light ? 0.82 : 0.88;
      const cs = 7.5;
      ctx.beginPath();
      ctx.moveTo(0, -cs);
      ctx.quadraticCurveTo(0.8, -0.8, cs, 0);
      ctx.quadraticCurveTo(0.8, 0.8, 0, cs);
      ctx.quadraticCurveTo(-0.8, 0.8, -cs, 0);
      ctx.quadraticCurveTo(-0.8, -0.8, 0, -cs);
      ctx.fill();
      ctx.restore();

      // Draw all real scientific problem stars.
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const p = coords[i];
        const color = palette[s.dom] || teal;
        const isActive = i === activeIdx;

        ctx.save();
        if (s.tasks > 0) {
          // Restrained halo for task-covered problems.
          const haloR = s.size * (isActive ? 5.2 : 3.1);
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
          halo.addColorStop(0, color);
          halo.addColorStop(1, color + '00');
          ctx.globalAlpha = isActive ? 0.48 : (light ? 0.22 : 0.28);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = isActive ? 1 : 0.86;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isActive ? s.size + 0.9 : s.size, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 0.95;
          ctx.fillStyle = light ? '#FFFFFF' : '#F8FAFC';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.9, s.size * 0.42), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Hollow precision marker for unmapped frontier problems.
          ctx.globalAlpha = isActive ? 0.95 : (light ? 0.56 : 0.50);
          ctx.strokeStyle = color;
          ctx.lineWidth = isActive ? 1.5 : 1.05;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isActive ? 3.2 : 2.1, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Precision animated optical reticle locked onto active star.
      if (activeStar) {
        const rx = cx + Math.cos(reticleAngle) * reticleRadiusNorm * dialR;
        const ry = cy + Math.sin(reticleAngle) * reticleRadiusNorm * dialR;
        const activeColor = palette[activeStar.dom] || teal;

        ctx.save();
        // Azimuth sight ray from center through star to outer bezel.
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(reticleAngle) * dialR * 0.11, cy + Math.sin(reticleAngle) * dialR * 0.11);
        ctx.lineTo(cx + Math.cos(reticleAngle) * dialR * 1.06, cy + Math.sin(reticleAngle) * dialR * 1.06);
        ctx.strokeStyle = activeColor;
        ctx.globalAlpha = light ? 0.30 : 0.34;
        ctx.lineWidth = 0.85;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Bezel lock pip.
        const bx = cx + Math.cos(reticleAngle) * dialR * 1.06;
        const by = cy + Math.sin(reticleAngle) * dialR * 1.06;
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = activeColor;
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Rotating 4-bracket optical reticle around star.
        const bracketR = 13.5;
        const spin = vernierPhase * 1.3;
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 1.35;
        ctx.globalAlpha = 0.94;
        for (let k = 0; k < 4; k++) {
          const a0 = spin + k * (Math.PI / 2) + 0.22;
          ctx.beginPath();
          ctx.arc(rx, ry, bracketR, a0, a0 + 0.62);
          ctx.stroke();
        }

        // Tiny 4-way optical crosshair ticks.
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 0.85;
        const t0 = 6;
        const t1 = 10;
        ctx.beginPath();
        ctx.moveTo(rx - t1, ry); ctx.lineTo(rx - t0, ry);
        ctx.moveTo(rx + t0, ry); ctx.lineTo(rx + t1, ry);
        ctx.moveTo(rx, ry - t1); ctx.lineTo(rx, ry - t0);
        ctx.moveTo(rx, ry + t0); ctx.lineTo(rx, ry + t1);
        ctx.stroke();

        // Minimal floating node-ID tag beside reticle (auto-flips to stay within bounds).
        const onRight = rx < cx + dialR * 0.42;
        const lx = rx + (onRight ? 18 : -18);
        const ly = ry - 14;
        ctx.beginPath();
        ctx.moveTo(rx + (onRight ? 10 : -10), ry - 9);
        ctx.lineTo(lx, ly);
        ctx.lineTo(lx + (onRight ? 10 : -10), ly);
        ctx.strokeStyle = activeColor;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 0.8;
        ctx.stroke();

        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = onRight ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = ink;
        ctx.fillText(activeStar.id, lx + (onRight ? 13 : -13), ly);
        ctx.restore();
      }
    }

    function pickNearest(clientX, clientY) {
      const rect = canvas.getBoundingClientRect?.();
      if (!rect || !rect.width) return -1;
      pointerX = clientX - rect.left;
      pointerY = clientY - rect.top;
      let best = -1;
      let bestDist = 38;
      for (let i = 0; i < stars.length; i++) {
        const p = starXY(stars[i]);
        const d = Math.hypot(pointerX - p.x, pointerY - p.y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    const onPointerMove = event => {
      hovering = true;
      const found = pickNearest(event.clientX, event.clientY);
      canvas.style.cursor = found >= 0 ? 'pointer' : 'default';
      if (found >= 0 && found !== activeIdx) {
        activeIdx = found;
        syncReadout();
        if (reducedMotion) renderFrame(0);
      }
    };

    const onPointerLeave = () => {
      hovering = false;
      canvas.style.cursor = 'default';
    };

    const onClick = event => {
      const found = pickNearest(event.clientX, event.clientY);
      const target = found >= 0 ? stars[found] : (activeIdx >= 0 ? stars[activeIdx] : null);
      if (target) {
        navigate('#problem/' + encodeURIComponent(target.id));
      } else {
        navigate('#atlas');
      }
    };

    const onResize = () => {
      resize();
      renderFrame(0);
    };

    resize();
    syncReadout();
    renderFrame(0);

    canvas.addEventListener?.('pointermove', onPointerMove);
    canvas.addEventListener?.('pointerleave', onPointerLeave);
    canvas.addEventListener?.('click', onClick);
    window.addEventListener?.('resize', onResize);

    if (playlist.length > 1 && typeof setInterval === 'function') {
      ASTROLABE_RUNTIME.timerId = setInterval(() => {
        if (hovering || STATE.view !== 'home') return;
        playCursor = (playCursor + 1) % playlist.length;
        activeIdx = playlist[playCursor];
        syncReadout();
        if (reducedMotion) renderFrame(0);
      }, 4200);
    }

    if (!reducedMotion && typeof requestAnimationFrame === 'function') {
      const tick = now => {
        if (STATE.view !== 'home') {
          destroyAstrolabe();
          return;
        }
        const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
        lastTime = now;
        renderFrame(dt);
        ASTROLABE_RUNTIME.rafId = requestAnimationFrame(tick);
      };
      ASTROLABE_RUNTIME.rafId = requestAnimationFrame(tick);
    }

    ASTROLABE_RUNTIME.redraw = () => {
      resize();
      syncReadout();
      renderFrame(0);
    };

    ASTROLABE_RUNTIME.cleanup = () => {
      canvas.removeEventListener?.('pointermove', onPointerMove);
      canvas.removeEventListener?.('pointerleave', onPointerLeave);
      canvas.removeEventListener?.('click', onClick);
      window.removeEventListener?.('resize', onResize);
    };
  }

  const DOMAIN_ICONS = {
    '生命科学': '<path d="M7 3c0 11 18 15 18 26M25 3c0 11-18 15-18 26M8 6h16M11 11h10m-10 10h10M8 26h16"/>',
    '物理与天文': '<circle cx="16" cy="16" r="2" fill="currentColor"/>' +
      [0, 60, 120].map(a => `<ellipse cx="16" cy="16" rx="15" ry="5.5" transform="rotate(${a} 16 16)"/>`).join(''),
    '化学与材料': '<path d="M11 3h10m-8 0v9L5 25q-1.6 4 3 4h16q4.6 0 3-4l-8-13V3M10 17q3-2 6 0t6 0"/><circle cx="13" cy="22" r="1"/><circle cx="20" cy="25" r=".8"/>',
    '信息与计算': '<rect x="6" y="6" width="20" height="20" rx="3"/><rect x="11" y="11" width="10" height="10" rx="1"/><path d="M11 2v4m5-4v4m5-4v4M11 26v4m5-4v4m5-4v4M2 11h4m-4 5h4m-4 5h4m20-10h4m-4 5h4m-4 5h4"/>',
    '地球与气候': '<circle cx="16" cy="16" r="13"/><ellipse cx="16" cy="16" rx="6" ry="13"/><path d="M3 16h26M6 8q10 5 20 0M6 24q10-5 20 0"/>',
    '能源与工程': '<path d="M18 2L5 18h10l-1 12 13-17H17z"/>',
    '数学': '<path d="M16 16C12 9 10 9 8 9a7 7 0 0 0 0 14c6 0 10-14 16-14a7 7 0 0 1 0 14c-2 0-4 0-8-7z"/>'
  };

  function renderHome() {
    const tasks = STATE.harborTasks;
    const counts = TASK_CATALOG.disciplineCounts(tasks);
    const subjectLinks = DOMAINS.map(name => {
      const route = TASK_CATALOG.buildRoute({ discipline: name });
      return `<a class="domain-link" data-discipline="${esc(name)}" href="${esc(route)}">
        <svg viewBox="0 0 32 32" aria-hidden="true">${DOMAIN_ICONS[name]}</svg>
        <span>${esc(I18N.tDom(name))}</span>
        <small>${esc(T('homeCount', counts[name]))}</small>
      </a>`;
    }).join('');
    const examples = T('homeExamples');
    const searches = examples.filter(query => TASK_CATALOG.filterTasks(tasks, { query }, STATE.searchNodes).length)
      .map(query => `<a href="${esc(TASK_CATALOG.buildRoute({ query }))}">${esc(query)}</a>`).join('');
    const problemCount = (catalogue ? STATE.nodes.filter(n => n.kind === 'question') : STATE.nodes).length;
    $('viewMain').innerHTML = `
      <div class="home-page">
        <section class="home-hero">
          <div class="container home-layout">
            <div class="home-intro">
              <p class="home-observatory-tag mono"><span class="obs-dot" aria-hidden="true"></span><span>${esc(T('homeEyebrow', DOMAINS.length, problemCount, tasks.length))}</span></p>
              <h1 id="homeTitle">${esc(T('homeTitle'))}</h1>
              <p class="home-mission">${esc(T('homeMission'))}</p>
              <div class="home-actions">
                <a class="btn primary" href="#problems">${esc(T('homeExploreProblems'))}<span aria-hidden="true">→</span></a>
                <a class="btn" href="#case-demo">${esc(T('homeViewCase'))}</a>
              </div>
              <form class="home-search" id="homeSearch" role="search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
                <input id="homeQuery" type="search" aria-label="${esc(T('homeSearchHint'))}" placeholder="${esc(T('taskBoardSearchPh'))}" />
                <button class="btn primary" type="submit">${esc(T('homeSearch'))}<span aria-hidden="true">→</span></button>
              </form>
              ${searches ? `<div class="home-examples"><span>${esc(T('homeSuggestions'))}</span>${searches}</div>` : ''}
            </div>
            <div class="atlas-portal" id="astrolabeStage">
              <div class="astrolabe-stamp mono" aria-hidden="true">
                <span>${esc(T('astrolabeTag'))}</span>
                <span>${esc(T('astrolabeHint'))}</span>
              </div>
              <canvas id="sky" role="img" aria-label="${esc(T('astrolabeAria'))}"></canvas>
              <div class="astrolabe-dock">
                <a class="astrolabe-readout" id="astrolabeReadout" href="#problems">
                  <span class="astrolabe-readout-top mono"><span class="astrolabe-dot"></span><span>${esc(T('astrolabeTag'))}</span></span>
                  <strong class="astrolabe-readout-title">${esc(T('homeExploreProblems'))}</strong>
                  <span class="astrolabe-readout-meta">${esc(T('astrolabeHint'))}</span>
                </a>
                <a class="astrolabe-open" href="#atlas"><span>${esc(T('homeAtlas'))}</span><b aria-hidden="true">↗</b></a>
              </div>
            </div>
          </div>
        </section>
        <div class="container home-content">
          <section aria-labelledby="homeDomains">
            <div class="home-section-head">
              <h2 id="homeDomains">${esc(T('homeDomains'))}</h2>
              <span>${esc(T('homeStats', TASK_CATALOG.sources(tasks).length, tasks.length))}</span>
              <a href="#harbor-tasks">${esc(T('homeAll'))} →</a>
            </div>
            <p class="home-section-note">${esc(T('homeProblemHint'))} · <a href="#problems">${esc(T('homeExploreProblems'))}</a></p>
            <div class="domain-list">${subjectLinks}</div>
          </section>
          <section class="home-guide" aria-labelledby="homeGuide">
            <div class="home-section-head"><h2 id="homeGuide">${esc(T('homeGuide'))}</h2>
              <a href="#overview">${esc(T('navOverview'))} →</a>
            </div>
            <ol>${T('homeSteps').map(([title, desc], i) => `<li><span>0${i+1}</span><div><h3>${esc(title)}</h3><p>${esc(desc)}</p></div></li>`).join('')}</ol>
          </section>
          <footer>
            <p class="home-contribute-prompt">${esc(T('homeContributePrompt'))}</p>
            <a class="btn" href="#submit">${esc(T('homeContribute'))} →</a>
          </footer>
        </div>
      </div>`;
    $('homeSearch').onsubmit = event => {
      event.preventDefault();
      navigate(TASK_CATALOG.buildRoute({ query: $('homeQuery').value.trim() }));
    };
    initAstrolabe();
  }

  function problemTasks(nodeId) {
    return STATE.harborTasks.filter(task => (task.node_ids || []).includes(nodeId));
  }

  function problemReportCount(tasks) {
    return tasks.filter(task => Boolean(TASK_CATALOG.publicAssessment(task) || TASK_CATALOG.reportsForTask(task, STATE.submissions, REPORTS).current)).length;
  }

  function problemNode(nodeId) {
    return STATE.nodes.find(node => node.id === nodeId) || null;
  }

  function entryLinkLabel(node) {
    if (catalogue && node?.kind !== 'question') return currentLang() === 'en' ? 'View entry' : '查看条目';
    return T('problemOpen');
  }

  function updateProblemResults() {
    const query = STATE.problemQuery.trim().toLocaleLowerCase();
    const nodes = STATE.nodes.filter(node => {
      if (catalogue && node.kind !== STATE.problemLayer) return false;
      if (STATE.problemDiscipline !== 'all' && node.dom !== STATE.problemDiscipline) return false;
      if (!query) return true;
      const labels = STATE.searchNodes.filter(entry => entry.id === node.id);
      return [node.id, node.dom, I18N.tDom(node.dom), ...labels.flatMap(entry => [entry.short, entry.title, entry.what])]
        .some(value => String(value || '').toLocaleLowerCase().includes(query));
    });
    $('problemCount').textContent = catalogue ? catalogue.view(currentLang()).countLabel(STATE.problemLayer, nodes.length) : T('problemCount', nodes.length);
    $('problemCards').innerHTML = nodes.map(node => {
    const tasks = problemTasks(node.id);
    const reports = problemReportCount(tasks);
    return `<article class="problem-card">
      <div class="problem-card-meta"><span>${esc(I18N.tDom(node.dom))}</span><code class="mono">${esc(node.id)}</code></div>
      <h2><a href="#problem/${encodeURIComponent(node.id)}">${esc(node.title || node.short)}</a></h2>
      <p>${esc(node.what || T('problemNoDefinition'))}</p>
      <div class="problem-card-status">
        <span class="pill ${tasks.length ? 'accent' : 'amber'}">${esc(tasks.length ? T('problemTaskCount', tasks.length) : T('problemNoTasks'))}</span>
        <span class="pill ${reports ? 'emerald' : ''}">${esc(reports ? T('problemReportCount', reports) : T('problemNoReports'))}</span>
      </div>
      <a class="problem-card-link" href="#problem/${encodeURIComponent(node.id)}">${esc(entryLinkLabel(node))} →</a>
    </article>`;
    }).join('') || `<div class="task-board-empty"><p>${esc(T('problemNotFound'))}</p></div>`;
  }

  function renderProblems() {
    const disciplines = DOMAINS.map(name => `<button type="button" data-problem-discipline="${esc(name)}" aria-pressed="${STATE.problemDiscipline === name}">${esc(I18N.tDom(name))}</button>`).join('');
    $('viewMain').innerHTML = `
      <div class="container problem-page">
        <header class="problem-head">
          <div>
            <h1>${esc(catalogue ? (currentLang() === 'en' ? 'Atlas directory' : '星图目录') : T('problemDirTitle'))}</h1>
            <p>${esc(catalogue ? catalogue.view(currentLang()).description : T('problemDirDesc'))}</p>
          </div>
          <a class="btn" href="#atlas">${esc(T('problemViewAtlas'))} ↗</a>
        </header>
        <section class="problem-controls" aria-label="${esc(T('problemDirTitle'))}">
          ${catalogue ? catalogue.view(currentLang()).switcher(STATE.problemLayer) : ''}
          <input class="input" id="problemQuery" type="search" value="${esc(STATE.problemQuery)}" placeholder="${esc(T('problemSearchPh'))}" aria-label="${esc(T('problemSearchPh'))}" />
          <div class="problem-disciplines" id="problemDisciplines">
            <button type="button" data-problem-discipline="all" aria-pressed="${STATE.problemDiscipline === 'all'}">${esc(T('problemAllDisciplines'))}</button>
            ${disciplines}
          </div>
          <div class="problem-count" id="problemCount" aria-live="polite"></div>
        </section>
        <section class="problem-grid" id="problemCards"></section>
      </div>`;
    if (catalogue) {
      $('problemLayers').onclick = event => {
        const button = event.target.closest('[data-layer]');
        if (!button) return;
        STATE.problemLayer = button.dataset.layer;
        for (const tab of $('problemLayers').querySelectorAll('button')) {
          tab.setAttribute('aria-pressed', String(tab === button));
        }
        updateProblemResults();
      };
    }
    const input = $('problemQuery');
    const updateQuery = () => {
      STATE.problemQuery = input.value;
      updateProblemResults();
    };
    input.oninput = event => {
      if (!event.isComposing) updateQuery();
    };
    input.oncompositionend = updateQuery;
    const filters = $('problemDisciplines');
    filters.onclick = event => {
      const button = event.target.closest('[data-problem-discipline]');
      if (!button) return;
      STATE.problemDiscipline = button.dataset.problemDiscipline;
      for (const option of filters.querySelectorAll('button')) {
        option.setAttribute('aria-pressed', String(option === button));
      }
      updateProblemResults();
    };
    updateProblemResults();
  }

  function renderProblemDetail() {
    if (catalogue) {
      const view = catalogue.view(currentLang());
      const resolved = view.resolve(STATE.activeProblemId);
      if (resolved.length !== 1) {
        $('viewMain').innerHTML = view.choose(STATE.activeProblemId, resolved);
        return;
      }
      STATE.activeProblemId = resolved[0];
      STATE.problemLayer = problemNode(STATE.activeProblemId).kind;
    }
    const node = problemNode(STATE.activeProblemId);
    if (!node) {
      $('viewMain').innerHTML = `<div class="container problem-page"><div class="task-board-empty"><p>${esc(T('problemNotFound'))}</p><a class="btn" href="#problems">${esc(T('problemBack'))}</a></div></div>`;
      return;
    }
    const tasks = problemTasks(node.id);
    const reports = problemReportCount(tasks);
    const taskRoute = TASK_CATALOG.buildRoute({ node: node.id });
    $('viewMain').innerHTML = `
      <div class="container problem-page problem-detail">
        <a class="task-detail-back" href="#problems">← ${esc(T('problemBack'))}</a>
        <header class="problem-detail-head">
          <div class="problem-card-meta"><span>${esc(I18N.tDom(node.dom))}</span><code class="mono">${esc(node.id)}</code>${reports ? '' : `<span class="pill">${esc(T('problemIndexOnly'))}</span>`}</div>
          <h1>${esc(node.title || node.short)}</h1>
          ${!catalogue && node.short && node.short !== node.title ? `<p class="problem-short">${esc(node.short)}</p>` : ''}
        </header>
        <section class="problem-detail-section">
          <h2>${esc(catalogue && node.kind !== 'question' ? node.layer : T('problemDefinition'))}</h2>
          <p>${esc(node.what || T('problemNoDefinition'))}</p>
        </section>
        ${catalogue ? catalogue.view(currentLang()).evidence(node) : ''}
        <section class="problem-detail-section">
          <h2>${esc(T('problemEvidenceTitle'))}</h2>
          <div class="problem-status-grid">
            <div><strong>${tasks.length}</strong><span>${esc(T('problemTaskCount', tasks.length))}</span></div>
            <div><strong>${reports}</strong><span>${esc(reports ? T('problemReportCount', reports) : T('problemNoReports'))}</span></div>
          </div>
          <p class="problem-evidence-note">${esc(T('problemEvidenceNote'))}</p>
          ${reports ? '' : `<a class="method-link" href="#case-demo">${esc(T('homeViewCase'))} →</a>`}
        </section>
        <section class="problem-detail-section">
          <h2>${esc(T('problemUsefulLinks'))}</h2>
          <div class="problem-links">
            ${tasks.length ? `<a class="btn primary" href="${esc(taskRoute)}">${esc(T('problemViewTasks'))} →</a>` : ''}
            <a class="btn" href="#atlas/${encodeURIComponent(node.id)}">${esc(T('problemViewAtlas'))} ↗</a>
            <a class="btn" href="#submit/${encodeURIComponent(node.id)}">${esc(T('problemSuggest'))}</a>
          </div>
        </section>
      </div>`;
  }

  function renderCaseDemo() {
    const evidence = ['caseEvidenceA', 'caseEvidenceB', 'caseEvidenceC'];
    const judgments = [
      ['strong', 'caseEvidenceStrong'],
      ['partial', 'caseEvidencePartial'],
      ['needs', 'caseEvidenceNeeds']
    ];
    const list = key => T(key).map(item => `<li>${esc(item)}</li>`).join('');
    $('viewMain').innerHTML = `
      <div class="container case-page">
        <div class="case-disclaimer" role="note">${esc(T('caseDisclaimer'))}</div>
        <header class="case-head"><h1>${esc(T('caseTitle'))}</h1><p>${esc(T('caseLead'))}</p></header>
        <section class="case-section"><h2>${esc(T('caseProblem'))}</h2><p>${esc(T('caseProblemText'))}</p></section>
        <div class="case-overview">
          <section class="case-section"><h2>${esc(T('caseGiven'))}</h2><ul>${list('caseGivenItems')}</ul></section>
          <section class="case-section"><h2>${esc(T('caseChoice'))}</h2><p>${esc(T('caseChoiceText'))}</p></section>
        </div>
        <section class="case-section case-results"><h2>${esc(T('caseResult'))}</h2><ul>${list('caseResultItems')}</ul></section>
        <section class="case-section">
          <h2>${esc(T('caseEvidencePrompt'))}</h2>
          <div class="case-evidence-list">
            ${evidence.map((key, index) => {
              const selected = STATE.caseJudgments[index];
              const explanationKey = selected ? `caseExplain${index}${selected[0].toUpperCase()}${selected.slice(1)}` : '';
              return `<article class="case-evidence">
                <h3>${esc(T(key))}</h3>
                <div class="case-judgments" role="group" aria-label="${esc(T('caseYourJudgment'))} · ${esc(T(key))}">
                  ${judgments.map(item => `<button type="button" data-case-index="${index}" data-case-judgment="${item[0]}" aria-pressed="${selected === item[0]}">${esc(T(item[1]))}</button>`).join('')}
                </div>
                <p class="case-feedback" aria-live="polite">${esc(explanationKey ? T(explanationKey) : T('caseNoSelection'))}</p>
              </article>`;
            }).join('')}
          </div>
          <button type="button" class="btn" id="caseReset">${esc(T('caseReset'))}</button>
          <p class="case-local-note">${esc(T('caseLocalNote'))}</p>
        </section>
      </div>`;
    $('viewMain').querySelector('.case-evidence-list').onclick = event => {
      const button = event.target.closest('[data-case-judgment]');
      if (!button) return;
      STATE.caseJudgments[button.dataset.caseIndex] = button.dataset.caseJudgment;
      renderCaseDemo();
      $('viewMain').querySelector(`[data-case-index="${button.dataset.caseIndex}"][data-case-judgment="${button.dataset.caseJudgment}"]`)?.focus();
    };
    $('caseReset').onclick = () => {
      STATE.caseJudgments = {};
      renderCaseDemo();
      $('caseReset').focus();
    };
  }

  function renderReports() {
    const formal = REPORTS.listReports(STATE.submissions);
    const demos = REPORTS.listReports(STATE.submissions, { includeDemo: true });
    const requested = STATE.activeReport;
    const active = requested
      ? REPORTS.findReport(STATE.submissions, requested.taskUid, requested.revisionId, { includeDemo: requested.demo })
      : formal[0] || null;

    if (!requested && active) {
      history.replaceState(null, '', REPORTS.reportRoute(active, false));
    }

    if (!active) {
      $('viewMain').innerHTML = `
        <div class="container report-empty">
          <div class="eyebrow">ATLASBENCH² · TASK ANALYSIS</div>
          <h1>${esc(T('reportsTitle'))}</h1>
          <div class="report-empty-card">
            <h2>${esc(requested ? T('reportNotFound') : T('reportEmptyTitle'))}</h2>
            <p>${esc(requested ? '' : T('reportEmptyDesc'))}</p>
            <button class="btn primary" id="reportBrowseHarbor">${esc(T('browseHarbor'))}</button>
            ${demos.length ? `<div class="report-demo-examples"><strong>${esc(T('demoExamples'))}</strong>${demos.map(item => `<a href="${esc(REPORTS.reportRoute(item, true))}">${esc(T('demoExample'))} · ${esc(item.title)}</a>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
      $('reportBrowseHarbor').onclick = () => navigate('#harbor-tasks');
      return;
    }

    const showDirectory = !active.is_demo && formal.some(item => item.task_uid !== active.task_uid);
    $('viewMain').innerHTML = `
      <div class="container report-page">
        <div class="report-page-head">
          <div><div class="eyebrow">ATLASBENCH² · TASK ANALYSIS</div><h1>${esc(T('reportsTitle'))}</h1><p>${esc(T('reportsDesc'))}</p></div>
          <button class="btn" id="reportBackAtlas">${esc(T('reportBackAtlas'))}</button>
        </div>
        <div class="report-layout ${showDirectory ? 'with-directory' : ''}">
          ${showDirectory ? `
            <aside class="report-sidebar">
              <details class="report-directory" ${window.innerWidth > 900 ? 'open' : ''}>
                <summary>${esc(T('reportDirectory'))}</summary>
                <div class="report-directory-body">
                  <input class="input" id="reportSearch" type="search" value="${esc(STATE.reportSearch)}" placeholder="${esc(T('reportSearchPh'))}" />
                  <nav id="reportDirectoryList">${renderReportDirectory(formal, active)}</nav>
                </div>
              </details>
            </aside>
          ` : ''}
          <div class="report-main">${renderReportArticle(active, { items: STATE.submissions, includeDemo: Boolean(active.is_demo) })}</div>
        </div>
      </div>
    `;

    $('reportBackAtlas').onclick = () => navigate('#atlas');
    $('reportCopyLink').onclick = e => copyText(window.location.href, e.currentTarget, T('linkCopied'));
    if ($('reportSearch')) {
      $('reportSearch').oninput = e => {
        STATE.reportSearch = e.target.value;
        $('reportDirectoryList').innerHTML = renderReportDirectory(formal, active);
      };
    }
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
    const giscusConfig = giscusOn ? taskDiscussionConfig() : null;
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
          ${giscusConfig ? `<div class="giscus-shell" id="giscusContainer">${esc(T('giscusLoading'))}</div>` : ''}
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

    if (giscusConfig) {
      const box = $('giscusContainer');
      box.innerHTML = '';
      startReportDiscussion(box, task, giscusConfig);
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
    const view = catalogue?.view(currentLang());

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
      <div class="container methodology">
        <div class="hero">
          <div>
            <h1>${esc(T('ovTitle'))}</h1>
            <p>${esc(T('ovDesc'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="ovGoAtlas">${esc(T('btnBackAtlas'))}</button>
            <button class="btn primary" id="ovGoReviews">${esc(T('navReviews'))}</button>
          </div>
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

        <section class="section-block">
          <div class="section-title"><span>${esc(T('ovExpertTitle'))}</span></div>
          <div class="expert-grid">
            <div class="rubric-box"><b>${esc(T('ovExpert1Title'))}</b>${esc(T('ovExpert1Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('ovExpert2Title'))}</b>${esc(T('ovExpert2Desc'))}</div>
            <div class="rubric-box"><b>${esc(T('ovExpert3Title'))}</b>${esc(T('ovExpert3Desc'))}</div>
          </div>
          <p class="method-note">${esc(T('ovBlindNote'))}</p>
          <a class="method-link" href="#case-demo">${esc(T('homeViewCase'))} →</a>
        </section>

        <section class="section-block">
          <div class="section-title">
            <span>${esc(T('ovFunnelTitle'))}</span>
            <span class="pill accent mono">Atlas ${esc(CFG.atlasVersion || 'v0.1')} · ${esc(CFG.atlasDate || '')}</span>
          </div>
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-box accent">
              <div class="k-val">${tasks.length}</div>
              <div class="k-lbl">${esc(T('ovStep1'))}</div>
              <div class="k-sub">${esc(view ? view.coverage : T('taskCoverage', tasks.length, coveredNodes, STATE.nodes.length))}</div>
              <div class="k-sub">${esc(T('taskBoardAiTrack'))} ${aiCnt} · ${esc(T('taskBoardScienceTrack'))} ${sciCnt}</div>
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
                  <div class="bar-head"><a href="${esc(TASK_CATALOG.buildRoute({ source: name }))}">${esc(name)}</a><strong class="mono">${cnt} (${Math.round(cnt / Math.max(tasks.length, 1) * 100)}%)</strong></div>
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
                  <div class="bar-head"><a href="${esc(TASK_CATALOG.buildRoute({ discipline: dom }))}">${esc(I18N.tDom(dom))}</a><strong class="mono">${cnt}</strong></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round(cnt / maxDom * 100)}%;${dom === '待映射' ? 'background:var(--amber);' : ''}"></div></div>
                </div>
              `).join('')}
            </div>
          </section>
        </div>

        <section class="section-block">
          <div class="section-title"><span>${esc(T('atlasClassification'))}</span></div>
          <ul>
            <li><strong>L1</strong> ${esc(T('atlasLevel1'))}</li>
            <li><strong>L2</strong> ${esc(T('atlasLevel2'))}</li>
            <li><strong>L3</strong> ${esc(view ? view.description : T('atlasLevel3'))}</li>
          </ul>
        </section>
      </div>
    `;

    $('ovGoAtlas').onclick = () => navigate('#atlas');
    $('ovGoReviews').onclick = () => navigate('#harbor-tasks');
  }

  function downloadFile(text, name, type = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function isHttpUrl(value) {
    try {
      const text = String(value || '').trim();
      const url = new URL(text);
      return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && !/\s/.test(text);
    } catch (_) { return false; }
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const MATERIAL_MAX_BYTES = 64 * 1024 * 1024;
  const MATERIAL_MAX_FILES = 500;
  const MATERIAL_ZIP_NAME = 'atlasbench-materials.zip';

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipDate(date) {
    const year = Math.max(1980, date.getFullYear());
    return {
      time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
      date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
    };
  }

  function zipHeader(size, values) {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    values.forEach(([offset, width, value]) => {
      if (width === 2) view.setUint16(offset, value, true);
      else view.setUint32(offset, value, true);
    });
    return bytes;
  }

  async function buildMaterialZip(files) {
    const encoder = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const item of files) {
      const name = encoder.encode(item.path);
      const data = new Uint8Array(await item.file.arrayBuffer());
      const checksum = crc32(data);
      const stamp = zipDate(new Date(item.file.lastModified || Date.now()));
      const local = zipHeader(30, [
        [0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x0800], [8, 2, 0],
        [10, 2, stamp.time], [12, 2, stamp.date], [14, 4, checksum],
        [18, 4, data.length], [22, 4, data.length], [26, 2, name.length], [28, 2, 0]
      ]);
      parts.push(local, name, data);
      central.push(zipHeader(46, [
        [0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [10, 2, 0],
        [12, 2, stamp.time], [14, 2, stamp.date], [16, 4, checksum],
        [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [30, 2, 0],
        [32, 2, 0], [34, 2, 0], [36, 2, 0], [38, 4, 0], [42, 4, offset]
      ]), name);
      offset += local.length + name.length + data.length;
    }
    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    parts.push(...central, zipHeader(22, [
      [0, 4, 0x06054b50], [4, 2, 0], [6, 2, 0], [8, 2, files.length],
      [10, 2, files.length], [12, 4, centralSize], [16, 4, offset], [20, 2, 0]
    ]));
    return new Blob(parts, { type: 'application/zip' });
  }

  function activeMaterialSet() {
    return STATE.materialSets[submissionPath()];
  }

  function materialAttachment(mode = submissionPath()) {
    const items = STATE.materialSets[mode].items;
    if (mode === 'recommend') return null;
    if (mode === 'organize') return { kind: 'zip', name: MATERIAL_ZIP_NAME, count: items.length + 2 };
    if (!items.length) return null;
    if (items.length === 1 && !items[0].path.includes('/')) {
      return { kind: 'original', name: items[0].name, path: items[0].path };
    }
    return { kind: 'zip', name: MATERIAL_ZIP_NAME, count: items.length };
  }

  function clearMaterials() {
    const set = activeMaterialSet();
    set.nodeId = STATE.form.node_id;
    set.items = [];
    set.error = '';
    set.zip = null;
    set.zipVersion = -1;
    set.version += 1;
    touchSubmission();
    if (submissionPath() !== 'recommend') {
      STATE.form.authorization = false;
      const authorization = $('authorization');
      if (authorization) authorization.checked = false;
    }
  }

  function selectMaterials(fileList) {
    clearMaterials();
    const set = activeMaterialSet();
    const mode = submissionPath();
    if (fileList && fileList.length > MATERIAL_MAX_FILES) {
      set.error = T('materialTooMany', MATERIAL_MAX_FILES);
      return;
    }
    const files = Array.from(fileList || []);
    const issues = [];
    const seen = new Set();
    const generatedNames = new Set(['readme.md', 'instruction.md']);
    let total = 0;
    const selected = files.map(file => {
      const path = String(file.webkitRelativePath || file.name || '').replace(/\\/g, '/');
      const segments = path.split('/');
      const unsafe = !path || segments.some(segment => !segment || segment === '.' || segment === '..' || /[\u0000-\u001f]/.test(segment));
      const hidden = segments.some(segment => segment.startsWith('.') && segment !== '.gitignore');
      const sensitive = /(^|[\/_.-])(secret|credentials?|password|tokens?|private|id_rsa|answers?|solutions?|ground[_-]?truth)([\/_.-]|$)|\.(pem|key)$/i.test(path);
      const existingZip = mode === 'organize' && /\.zip$/i.test(file.name || path);
      const generatedConflict = mode === 'organize' && segments.length <= 2 &&
        generatedNames.has(segments[segments.length - 1].toLocaleLowerCase('en-US'));
      if (unsafe || hidden || sensitive) issues.push(path || file.name || '?');
      if (existingZip) set.error = T('materialExistingZip');
      else if (generatedConflict && !set.error) set.error = T('materialDocumentConflict');
      const key = path.toLocaleLowerCase('en-US');
      if (seen.has(key)) issues.push(path + ' (duplicate)');
      seen.add(key);
      total += file.size;
      return { file, name: file.name, path, size: file.size };
    });
    if (total > MATERIAL_MAX_BYTES) {
      if (!set.error) set.error = T('materialTooLarge', '64 MB');
      return;
    }
    if (set.error) return;
    if (issues.length) {
      set.error = T('materialRejected', issues.slice(0, 8).join(', ') + (issues.length > 8 ? '…' : ''));
      return;
    }
    set.items = selected;
  }

  function formatBytes(size) {
    if (size < 1024) return size + ' B';
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
    return (size / 1024 / 1024).toFixed(1) + ' MB';
  }

  function materialSummaryHtml() {
    const set = activeMaterialSet();
    if (set.error) return `<div class="form-error" role="alert">${esc(set.error)}</div>
      <button type="button" class="btn" id="btnClearMaterials">${esc(T('clearMaterials'))}</button>`;
    if (!set.items.length) return `<p class="material-empty">${esc(T('materialNone'))}</p>`;
    const total = set.items.reduce((sum, item) => sum + item.size, 0);
    const shown = set.items.slice(0, 8).map(item => `<li><code>${esc(item.path)}</code><span>${esc(formatBytes(item.size))}</span></li>`).join('');
    const more = set.items.length > 8 ? `<li>${esc(T('materialMore', set.items.length - 8))}</li>` : '';
    const action = materialAttachment().kind === 'original'
      ? `<p class="material-note">${esc(T('singleFileHint'))}</p>` : '';
    return `<div class="material-summary"><p>${esc(T('materialSelected', set.items.length, formatBytes(total)))}</p>
      <ul class="material-list">${shown}${more}</ul>${action}
      <button type="button" class="btn" id="btnClearMaterials">${esc(T('clearMaterials'))}</button></div>`;
  }

  async function downloadMaterials() {
    showMaterialError('');
    const mode = submissionPath();
    const set = STATE.materialSets[mode];
    const version = set.version;
    const documentVersion = STATE.documentVersion;
    const items = set.items.slice();
    const attachment = materialAttachment(mode);
    if (set.error) throw new Error(set.error);
    if (!attachment) return;
    const documents = mode === 'organize' ? generatedDocuments() : null;
    const snapshotMatches = () => set.version === version && STATE.documentVersion === documentVersion &&
      submissionPath() === mode && (!documents || JSON.stringify(generatedDocuments()) === JSON.stringify(documents));
    if (!snapshotMatches()) throw new Error(T('materialChanged'));
    if (attachment.kind === 'original') {
      downloadBlob(items[0].file, items[0].name);
      return;
    }
    const entries = mode === 'organize' ? generatedDocumentFiles(documents).concat(items) : items;
    const zip = await buildMaterialZip(entries);
    if (!snapshotMatches() || set.error) throw new Error(T('materialChanged'));
    downloadBlob(zip, MATERIAL_ZIP_NAME);
  }

  function showMaterialError(message) {
    const target = $('materialDownloadError');
    if (target) target.textContent = message;
  }

  function configuredSubmissionEmail() {
    const value = typeof CFG.submissionEmail === 'string' ? CFG.submissionEmail.trim() : '';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : '';
  }

  function contributionHeading() {
    return `<div class="hero contribution-head">
      <div><h1>${esc(T('subTitle'))}</h1><p>${esc(T('subDesc'))}</p></div>
      <div class="contribution-modes" role="group" aria-label="${esc(T('submissionModes'))}">
        ${['recommend', 'package'].map(mode => `<button type="button" class="btn" data-mode="${mode}" aria-pressed="${STATE.contributionMode === mode}">${esc(T(mode + 'Mode'))}</button>`).join('')}
      </div>
    </div>`;
  }

  function packageModeSwitchHtml() {
    return `<div class="package-modes" role="group" aria-label="${esc(T('packageModes'))}">
      ${['organize', 'existing'].map(mode => `<button type="button" class="btn" data-package-mode="${mode}" aria-pressed="${STATE.packageMode === mode}">${esc(T(mode + 'Mode'))}</button>`).join('')}
    </div>`;
  }

  function switchSubmissionPath(nextPath) {
    const nextMode = nextPath === 'recommend' ? 'recommend' : 'package';
    const nextPackageMode = nextMode === 'package' && nextPath !== 'package' ? nextPath : STATE.packageMode;
    if (nextMode === STATE.contributionMode && nextPackageMode === STATE.packageMode) return;
    saveDraft();
    const node = STATE.nodes.find(item => item.id === STATE.form.node_id);
    STATE.contributionMode = nextMode;
    STATE.packageMode = nextPackageMode;
    STATE.form = loadDraft(submissionPath(), node);
    if (activeMaterialSet().nodeId !== STATE.form.node_id) clearMaterials();
    touchSubmission();
    STATE.submissionPreview = null;
    history.replaceState(null, '', node ? '#submit/' + encodeURIComponent(node.id) : '#submit');
    renderSubmitWizard();
  }

  function bindContributionModes() {
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.onclick = () => switchSubmissionPath(btn.dataset.mode);
    });
    document.querySelectorAll('[data-package-mode]').forEach(btn => {
      btn.onclick = () => switchSubmissionPath(btn.dataset.packageMode);
    });
  }

  function draftControls() {
    const f = STATE.form;
    const custom = !f.node_id;
    return `<div class="draft-controls">
      <div class="field">
        <label for="submissionDirection">${esc(T('lblDirection'))} <span class="req">*</span></label>
        <select id="submissionDirection" class="select" aria-describedby="submissionDirectionHint">
          <option value="${CUSTOM_DIRECTION}" ${custom ? 'selected' : ''}>${esc(T('directionCustom'))}</option>
          ${STATE.nodes.map(node => `<option value="${esc(node.id)}" ${node.id === f.node_id ? 'selected' : ''}>${esc(I18N.tDom(node.dom))} · ${esc(node.id)} · ${esc(nodeName(node))}</option>`).join('')}
        </select>
        <small id="submissionDirectionHint">${esc(T('directionHint'))}</small>
      </div>
      ${custom ? `<div class="field"><label for="submissionCustomDirection">${esc(T('lblCustomDirection'))} <span class="req">*</span></label>
        <input class="input" id="submissionCustomDirection" maxlength="120" value="${esc(f.direction)}" placeholder="${esc(T('phCustomDirection'))}" required></div>` : ''}
    </div>`;
  }

  function clearDraftButton() {
    return `<button type="button" class="btn secondary draft-clear" id="btnClearDraft">${esc(T('btnClearDraft'))}</button>`;
  }

  function clearCurrentDraft() {
    if (!window.confirm(T('confirmClearDraft'))) return;
    const mode = submissionPath();
    const id = STATE.form.node_id || UNASSIGNED_DRAFT_ID;
    const node = STATE.nodes.find(item => item.id === STATE.form.node_id);
    try {
      localStorage.removeItem(draftStorageKey(mode, id));
      if (localStorage.getItem(draftLastKey(mode)) === id) localStorage.removeItem(draftLastKey(mode));
    } catch (_) {}
    STATE.form = loadDraft(mode, node);
    clearMaterials();
    touchSubmission();
    STATE.submissionPreview = null;
    renderSubmitWizard();
  }

  function bindDraftControls() {
    const f = STATE.form;
    $('submissionDirection').onchange = event => switchDraft(event.target.value === CUSTOM_DIRECTION ? '' : event.target.value);
    const customDirection = $('submissionCustomDirection');
    if (customDirection) customDirection.oninput = event => {
      f.direction = event.target.value;
      f.customDirection = f.direction;
      saveDraft();
      touchSubmission();
      refreshDocumentPreview();
    };
    $('btnClearDraft').onclick = clearCurrentDraft;
  }

  function markdownSection(title, value) {
    const text = String(value || '').trim();
    return text ? `## ${title}\n\n${text}\n` : '';
  }

  function generatedDocuments() {
    const f = STATE.form;
    const materials = STATE.materialSets.organize.items.map(item => '- `' + item.path + '`').join('\n');
    const readme = [`# ${f.title.trim() || T('docUntitled')}\n`,
      markdownSection(T('docDirection'), f.direction.trim()),
      markdownSection(T('docOverview'), f.summary.trim()),
      markdownSection(T('docCapabilities'), f.capabilities.trim()),
      markdownSection(T('docDataLicense'), f.dataNotes.trim()),
      markdownSection(T('docEnvironment'), f.environmentNotes.trim()),
      markdownSection(T('docEvaluation'), f.evaluationNotes.trim()),
      markdownSection(T('docLinks'), f.materialUrl.trim()),
      markdownSection(T('docFiles'), materials)
    ].filter(Boolean).join('\n').trim() + '\n';
    const instruction = [`# ${f.title.trim() || T('docUntitled')}\n`,
      markdownSection(T('docTask'), f.instructionTask.trim()),
      markdownSection(T('docInput'), f.instructionInput.trim()),
      markdownSection(T('docOutput'), f.instructionOutput.trim()),
      markdownSection(T('docConstraints'), f.instructionConstraints.trim())
    ].filter(Boolean).join('\n').trim() + '\n';
    return { readme, instruction };
  }

  function generatedDocumentFiles(documents = generatedDocuments()) {
    return [['README.md', documents.readme], ['instruction.md', documents.instruction]].map(([path, text]) => {
      const bytes = new TextEncoder().encode(text);
      return {
        name: path,
        path,
        size: bytes.length,
        file: {
          name: path,
          size: bytes.length,
          lastModified: Date.now(),
          arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        }
      };
    });
  }

  function harborGuideHtml() {
    return `<details class="harbor-guide">
      <summary>${esc(T('harborGuideTitle'))}</summary>
      <div><p>${esc(T('harborGuideIntro'))}</p>
        <ul><li>${esc(T('harborGuideReadme'))}</li><li>${esc(T('harborGuideInstruction'))}</li>
          <li>${esc(T('harborGuideTaskToml'))}</li><li>${esc(T('harborGuideEnvironment'))}</li>
          <li>${esc(T('harborGuideVerifier'))}</li></ul>
        <p>${esc(T('harborGuideCaution'))}</p>
        <a href="https://docs.harborframework.com/tasks/overview" target="_blank" rel="noopener noreferrer">${esc(T('harborGuideLink'))} ↗</a>
      </div></details>`;
  }

  function materialFieldsHtml() {
    const f = STATE.form;
    return `<div class="field"><label for="materialUrl">${esc(T('lblMaterialUrl'))}</label>
      <input class="input" type="url" id="materialUrl" maxlength="2000" placeholder="https://..." value="${esc(f.materialUrl)}">
      <small>${esc(T('materialUrlHint'))}</small></div>
      <div class="material-picker">
        <input class="visually-hidden" type="file" id="materialFiles" multiple>
        <input class="visually-hidden" type="file" id="materialFolder" webkitdirectory directory multiple>
        <button type="button" class="btn" id="btnChooseFiles">${esc(T('chooseFiles'))}</button>
        <button type="button" class="btn" id="btnChooseFolder">${esc(T('chooseFolder'))}</button>
      </div>
      <div id="materialSummary" aria-live="polite">${materialSummaryHtml()}</div>
      <div id="materialDownloadError" class="form-error" role="alert"></div>
      <p class="material-note">${esc(T('materialSafety'))}</p>
      <label class="check-confirm"><input type="checkbox" id="authorization" ${f.authorization ? 'checked' : ''}>
        <span>${esc(T('authorizationText'))} <span class="req">*</span></span></label>`;
  }

  function bindMaterialFields() {
    const f = STATE.form;
    $('materialUrl').oninput = event => {
      f.materialUrl = event.target.value;
      f.authorization = false;
      $('authorization').checked = false;
      saveDraft();
      touchSubmission();
      refreshDocumentPreview();
    };
    $('authorization').onchange = event => { f.authorization = event.target.checked; };
    $('btnChooseFiles').onclick = () => $('materialFiles').click();
    $('btnChooseFolder').onclick = () => $('materialFolder').click();
    for (const id of ['materialFiles', 'materialFolder']) {
      $(id).onchange = event => {
        selectMaterials(event.target.files);
        event.target.value = '';
        showMaterialError('');
        $('materialSummary').innerHTML = materialSummaryHtml();
        bindMaterialActions();
        refreshDocumentPreview();
      };
    }
    bindMaterialActions();
  }

  function refreshDocumentPreview() {
    const documents = generatedDocuments();
    const readme = $('readmePreview');
    const instruction = $('instructionPreview');
    if (readme) readme.textContent = documents.readme;
    if (instruction) instruction.textContent = documents.instruction;
  }

  function documentPreviewHtml() {
    const documents = generatedDocuments();
    return `<details class="document-preview">
      <summary>${esc(T('documentPreviewTitle'))}</summary>
      <div class="document-preview-grid">
        <section><h3>README.md</h3><pre id="readmePreview">${esc(documents.readme)}</pre></section>
        <section><h3>instruction.md</h3><pre id="instructionPreview">${esc(documents.instruction)}</pre></section>
      </div></details>`;
  }

  function bindTextFields(fields) {
    const f = STATE.form;
    for (const [id, key] of fields) {
      $(id).oninput = event => {
        f[key] = event.target.value;
        saveDraft();
        touchSubmission();
        refreshDocumentPreview();
      };
    }
  }

  function renderRecommendation() {
    const f = STATE.form;
    $('viewMain').innerHTML = `<div class="container">${contributionHeading()}
      <form id="recommendForm" class="form-card" novalidate>
        ${draftControls()}
        <div class="form-grid">
          <div class="field full">
            <label for="sourceUrl">${esc(T('lblSourceUrl'))} <span class="req">*</span></label>
            <input class="input" type="url" id="sourceUrl" maxlength="2000" placeholder="https://..." value="${esc(f.sourceUrl)}" required>
            <small>${esc(T('sourceUrlHint'))}</small>
          </div>
          <div class="field full">
            <label for="why">${esc(T('why'))} <span class="req">*</span></label>
            <textarea id="why" class="textarea" maxlength="4000" required placeholder="${esc(T('whyHint'))}">${esc(f.why)}</textarea>
          </div>
        </div>
        <div id="submissionError" class="form-error" role="alert"></div>
        <div class="submission-actions"><button type="submit" class="btn primary">${esc(T('generateEmail'))}</button>${clearDraftButton()}</div>
      </form></div>`;
    bindContributionModes();
    bindDraftControls();
    $('sourceUrl').oninput = event => { f.sourceUrl = event.target.value; saveDraft(); touchSubmission(); };
    $('why').oninput = event => { f.why = event.target.value; saveDraft(); touchSubmission(); };
    $('recommendForm').onsubmit = event => {
      event.preventDefault();
      const error = validateSubmission('recommend');
      if (error) { $('submissionError').textContent = error; return; }
      showSubmissionPreview('recommend');
    };
  }

  function renderOrganize() {
    const f = STATE.form;
    $('viewMain').innerHTML = `<div class="container">${contributionHeading()}
      <form id="organizeForm" class="form-card" novalidate>
        <div class="package-intro">${packageModeSwitchHtml()}<h2>${esc(T('organizeMode'))}</h2><p>${esc(T('organizeIntro'))}</p></div>
        <details class="submission-module" open>
          <summary><span>01</span>${esc(T('moduleIntroduction'))}</summary>
          <div class="module-body">${draftControls()}
            <div class="field"><label for="taskTitle">${esc(T('lblTaskTitle'))} <span class="req">*</span></label>
              <input class="input" id="taskTitle" maxlength="200" value="${esc(f.title)}" required></div>
            <div class="field"><label for="taskSummary">${esc(T('lblSummary'))} <span class="req">*</span></label>
              <textarea class="textarea" id="taskSummary" maxlength="3000" placeholder="${esc(T('phSummary'))}" required>${esc(f.summary)}</textarea></div>
            <div class="field"><label for="capabilities">${esc(T('lblCapabilities'))} <em>${esc(T('optionalLabel'))}</em></label>
              <input class="input" id="capabilities" maxlength="1000" value="${esc(f.capabilities)}"></div>
          </div>
        </details>
        <details class="submission-module" open>
          <summary><span>02</span>${esc(T('moduleInstruction'))}</summary>
          <div class="module-body">
            <div class="field"><label for="instructionTask">${esc(T('lblInstructionTask'))} <span class="req">*</span></label>
              <textarea class="textarea" id="instructionTask" maxlength="6000" placeholder="${esc(T('phInstructionTask'))}" required>${esc(f.instructionTask)}</textarea></div>
            <div class="field"><label for="instructionInput">${esc(T('lblInstructionInput'))}</label>
              <textarea class="textarea compact" id="instructionInput" maxlength="3000" placeholder="${esc(T('phInstructionInput'))}">${esc(f.instructionInput)}</textarea></div>
            <div class="field"><label for="instructionOutput">${esc(T('lblInstructionOutput'))} <span class="req">*</span></label>
              <textarea class="textarea compact" id="instructionOutput" maxlength="3000" placeholder="${esc(T('phInstructionOutput'))}" required>${esc(f.instructionOutput)}</textarea></div>
            <div class="field"><label for="instructionConstraints">${esc(T('lblInstructionConstraints'))}</label>
              <textarea class="textarea compact" id="instructionConstraints" maxlength="3000" placeholder="${esc(T('phInstructionConstraints'))}">${esc(f.instructionConstraints)}</textarea></div>
          </div>
        </details>
        <details class="submission-module">
          <summary><span>03</span>${esc(T('moduleDataEnvironment'))}<em>${esc(T('optionalLabel'))}</em></summary>
          <div class="module-body"><div class="field"><label for="dataNotes">${esc(T('lblDataNotes'))}</label>
            <textarea class="textarea compact" id="dataNotes" maxlength="4000" placeholder="${esc(T('phDataNotes'))}">${esc(f.dataNotes)}</textarea></div>
            <div class="field"><label for="environmentNotes">${esc(T('lblEnvironmentNotes'))}</label>
              <textarea class="textarea compact" id="environmentNotes" maxlength="4000" placeholder="${esc(T('phEnvironmentNotes'))}">${esc(f.environmentNotes)}</textarea></div></div>
        </details>
        <details class="submission-module" open>
          <summary><span>04</span>${esc(T('moduleEvaluationDelivery'))}</summary>
          <div class="module-body"><div class="field"><label for="evaluationNotes">${esc(T('lblEvaluationNotes'))}</label>
            <textarea class="textarea compact" id="evaluationNotes" maxlength="4000" placeholder="${esc(T('phEvaluationNotes'))}">${esc(f.evaluationNotes)}</textarea></div>
            ${materialFieldsHtml()}</div>
        </details>
        ${documentPreviewHtml()}
        ${harborGuideHtml()}
        <div id="submissionError" class="form-error" role="alert"></div>
        <div class="submission-actions"><button type="submit" class="btn primary">${esc(T('generateEmail'))}</button>${clearDraftButton()}</div>
      </form></div>`;
    bindContributionModes();
    bindDraftControls();
    bindTextFields([
      ['taskTitle', 'title'], ['taskSummary', 'summary'], ['capabilities', 'capabilities'],
      ['instructionTask', 'instructionTask'], ['instructionInput', 'instructionInput'], ['instructionOutput', 'instructionOutput'],
      ['instructionConstraints', 'instructionConstraints'], ['dataNotes', 'dataNotes'], ['environmentNotes', 'environmentNotes'],
      ['evaluationNotes', 'evaluationNotes']
    ]);
    bindMaterialFields();
    $('organizeForm').onsubmit = event => {
      event.preventDefault();
      const error = validateSubmission('organize');
      if (error) { $('submissionError').textContent = error; return; }
      showSubmissionPreview('organize');
    };
  }

  function renderExisting() {
    const f = STATE.form;
    $('viewMain').innerHTML = `<div class="container">${contributionHeading()}
      <form id="existingForm" class="form-card" novalidate>
        <div class="package-intro">${packageModeSwitchHtml()}<h2>${esc(T('existingMode'))}</h2><p>${esc(T('existingIntro'))}</p></div>
        <section class="existing-fields">${draftControls()}
          <div class="field"><label for="taskTitle">${esc(T('lblTaskTitle'))} <span class="req">*</span></label>
            <input class="input" id="taskTitle" maxlength="200" value="${esc(f.title)}" required></div>
          ${materialFieldsHtml()}
        </section>
        <p class="material-note">${esc(T('existingNoValidationNote'))}</p>
        ${harborGuideHtml()}
        <div id="submissionError" class="form-error" role="alert"></div>
        <div class="submission-actions"><button type="submit" class="btn primary">${esc(T('generateEmail'))}</button>${clearDraftButton()}</div>
      </form></div>`;
    bindContributionModes();
    bindDraftControls();
    bindTextFields([['taskTitle', 'title']]);
    bindMaterialFields();
    $('existingForm').onsubmit = event => {
      event.preventDefault();
      const error = validateSubmission('existing');
      if (error) { $('submissionError').textContent = error; return; }
      showSubmissionPreview('existing');
    };
  }

  function bindMaterialActions() {
    const clear = $('btnClearMaterials');
    if (clear) clear.onclick = () => {
      clearMaterials();
      showMaterialError('');
      $('materialSummary').innerHTML = materialSummaryHtml();
      const submissionError = $('submissionError');
      if (submissionError) submissionError.textContent = '';
      refreshDocumentPreview();
      bindMaterialActions();
    };
  }

  function validateSubmission(mode) {
    const f = STATE.form;
    if (!f.direction.trim()) return T('errDirection');
    if (mode === 'recommend') {
      if (!isHttpUrl(f.sourceUrl)) return T('errSourceUrl');
      if (!f.why.trim()) return T('errWhy');
      return '';
    }
    const set = STATE.materialSets[mode];
    if (set.error) return set.error;
    if (!f.title.trim()) return T('errTitle');
    if (mode === 'organize') {
      if (!f.summary.trim()) return T('errSummary');
      if (!f.instructionTask.trim()) return T('errInstructionTask');
      if (!f.instructionOutput.trim()) return T('errInstructionOutput');
    }
    if (f.materialUrl.trim() && !isHttpUrl(f.materialUrl)) return T('errMaterialUrl');
    if (mode === 'existing' && !f.materialUrl.trim() && !STATE.materialSets.existing.items.length) return T('errMaterials');
    if (!f.authorization) return T('errAuthorization');
    return '';
  }

  function submissionText(mode) {
    const f = STATE.form;
    const node = STATE.nodes.find(item => item.id === f.node_id);
    const attachment = materialAttachment(mode);
    const lines = [];
    if (mode === 'recommend') {
      lines.push(T('mailKindRecommend'), T('lblDirection') + ': ' + f.direction.trim(),
        T('lblSourceUrl') + ': ' + f.sourceUrl.trim(), '', T('why') + ':', f.why.trim());
    } else {
      lines.push(T(mode === 'organize' ? 'mailKindOrganize' : 'mailKindExisting'),
        T('lblDirection') + ': ' + f.direction.trim(), T('lblTaskTitle') + ': ' + f.title.trim());
      if (mode === 'organize') lines.push(T('mailDraftNote'));
      if (f.materialUrl.trim()) lines.push(T('lblMaterialUrl') + ': ' + f.materialUrl.trim());
    }
    if (node) lines.push('', T('mailNode') + ': ' + node.id + ' · ' + nodeName(node));
    if (attachment) lines.push('', T('mailAttachment', attachment.name));
    return lines.join('\n');
  }

  function showSubmissionPreview(mode) {
    const f = STATE.form;
    STATE.submissionPreview = {
      mode,
      subject: '[' + T(mode === 'recommend' ? 'recommendMode' : 'packageMode') + '] ' +
        (mode === 'recommend' ? f.direction.trim() : f.title.trim()),
      body: submissionText(mode),
      recipient: configuredSubmissionEmail(),
      attachment: materialAttachment(mode)
    };
    renderSubmitWizard();
  }

  function submissionMailto(preview) {
    return 'mailto:' + preview.recipient + '?subject=' + encodeURIComponent(preview.subject) + '&body=' + encodeURIComponent(preview.body);
  }

  function renderSubmissionPreview() {
    const preview = STATE.submissionPreview;
    const mailto = submissionMailto(preview);
    const tooLong = mailto.length > 2000;
    const canSend = Boolean(preview.recipient) && !tooLong;
    const attachment = preview.attachment;
    $('viewMain').innerHTML = `<div class="container">${contributionHeading()}
      ${preview.mode === 'recommend' ? '' : packageModeSwitchHtml()}
      <section class="form-card email-preview" aria-labelledby="emailPreviewTitle">
        <h2 id="emailPreviewTitle">${esc(T('emailPreviewTitle'))}</h2>
        <p class="manual-note">${esc(T(attachment ? 'manualAttachNote' : 'manualSendNote'))}</p>
        <div class="field"><label for="emailRecipient">${esc(T('mailRecipient'))}</label>
          <input class="input" id="emailRecipient" value="${esc(preview.recipient)}" readonly>
          ${preview.recipient ? '' : `<small class="form-error">${esc(T('emailNotConfigured'))}</small>`}</div>
        <div class="field"><label for="emailSubject">${esc(T('mailSubject'))}</label>
          <input class="input" id="emailSubject" value="${esc(preview.subject)}" readonly></div>
        <div class="field"><label for="emailBody">${esc(T('mailBody'))}</label>
          <textarea class="textarea email-body" id="emailBody" readonly>${esc(preview.body)}</textarea></div>
        ${attachment ? `<div class="attachment-box"><p>${esc(T(attachment.kind === 'zip' ? 'attachZipHint' : 'attachOriginalHint', attachment.name))}</p>
          <button type="button" class="btn" id="btnDownloadAttachment">${esc(T(attachment.kind === 'zip' ? 'downloadZip' : 'downloadOriginal'))}</button></div>` : ''}
        <div id="materialDownloadError" class="form-error" role="alert"></div>
        ${tooLong ? `<p class="form-error">${esc(T('emailTooLong'))}</p>` : ''}
        ${attachment ? `<p class="material-note">${esc(T('mailClientNote'))}</p>` : ''}
        <div class="submission-actions">
          <button type="button" class="btn primary" id="btnOpenMail" ${canSend ? '' : 'disabled'}>${esc(T('openMail'))}</button>
          <button type="button" class="btn" id="btnCopyMail">${esc(T('copyMail'))}</button>
          <button type="button" class="btn" id="btnBackEdit">${esc(T('backEdit'))}</button>
        </div>
      </section></div>`;
    bindContributionModes();
    $('btnOpenMail').onclick = () => {
      if (!canSend) return;
      window.location.href = mailto;
    };
    $('btnCopyMail').onclick = async event => {
      const copied = await copyText([
        T('mailRecipient') + ': ' + (preview.recipient || T('emailNotConfigured')),
        T('mailSubject') + ': ' + preview.subject,
        '', preview.body
      ].join('\n'), event.currentTarget, T('copied'));
      if (copied) return;
      showMaterialError(T('copyMailFailed'));
      const body = $('emailBody');
      if (body) body.select();
    };
    $('btnBackEdit').onclick = () => { STATE.submissionPreview = null; renderSubmitWizard(); };
    const download = $('btnDownloadAttachment');
    if (download) download.onclick = () => downloadMaterials().catch(error => {
      const message = error.message === T('materialChanged') ? T('materialChanged') : error.message || T('zipFailed');
      showMaterialError(message === T('materialChanged') || message === T('zipFailed') ? message : T('zipFailed'));
    });
  }

  function renderSubmitWizard() {
    if (STATE.submissionPreview) return renderSubmissionPreview();
    const node = STATE.nodes.find(item => item.id === STATE.form.node_id);
    if (node) STATE.form.direction = nodeName(node);
    if (STATE.contributionMode === 'recommend') return renderRecommendation();
    return STATE.packageMode === 'existing' ? renderExisting() : renderOrganize();
  }

  async function init() {
    I18N.setLang(currentLang());
    applyTheme(localStorage.getItem('scimodel_theme') || 'dark');
    applyStaticShellTexts();
    $('themeBtn').onclick = () => {
      const next = currentTheme() === 'light' ? 'dark' : 'light';
      applyTheme(next);
      if (STATE.view === 'home') drawSky();
    };
    const langBtn = $('langBtn');
    if (langBtn) {
      langBtn.onclick = () => {
        const next = currentLang() === 'en' ? 'zh' : 'en';
        applyLang(next, true);
      };
    }
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.tab === 'reports') {
          navigate('#harbor-tasks');
          return;
        }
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
