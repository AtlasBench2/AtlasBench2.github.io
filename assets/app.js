(() => {
  'use strict';

  const CFG = window.SCIMODEL_CONFIG || {};
  const $ = id => document.getElementById(id);

  const STATE = {
    nodes: [],
    submissions: [],
    view: 'atlas', // atlas | reviews | detail | submit | guide
    activeTaskId: null,
    filterDom: 'all',
    filterStatus: 'all',
    searchQ: '',
    wizardStep: 1,
    form: {
      discipline: '生命科学',
      node_id: 'LF-BIO-08',
      title: '',
      scope: '',
      scientific_value: '',
      m1_ok: false,
      code_license: 'Apache-2.0',
      data_license: 'MIT（或写明第三方原始数据许可）',
      leakage_control: '公开仓库仅包含脱敏迷你样例与评测逻辑，留出测试集真值存放于私有存储供内网沙箱挂载。',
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
    }
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isRepoConfigured() {
    return Boolean(CFG.repoOwner && CFG.repoName && !String(CFG.repoOwner).includes('YOUR_GITHUB'));
  }

  function repoBaseUrl() {
    return `https://github.com/${CFG.repoOwner}/${CFG.repoName}`;
  }

  // Load live JSON on GitHub Pages, fallback cleanly on local file:// preview
  async function loadData() {
    const fb = window.__SCIMODEL_FALLBACK__ || { nodes: [], submissions: { items: [] } };
    try {
      const [rNodes, rSubs] = await Promise.all([
        fetch('./data/atlas_nodes_index.json', { cache: 'no-cache' }),
        fetch('./data/submissions.json', { cache: 'no-cache' })
      ]);
      if (rNodes.ok && rSubs.ok) {
        STATE.nodes = await rNodes.json();
        const subData = await rSubs.json();
        STATE.submissions = subData.items || [];
        return;
      }
    } catch (e) {
      // Local file:// fallback
    }
    STATE.nodes = fb.nodes || [];
    STATE.submissions = (fb.submissions && fb.submissions.items) || [];
  }

  // Theme management
  function applyTheme(theme) {
    document.body.classList.toggle('light', theme === 'light');
    localStorage.setItem('scimodel_theme', theme);
    const btn = $('themeBtn');
    if (btn) btn.textContent = theme === 'light' ? '🌙 深色' : '☀️ 浅色';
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
    $('viewAtlas').classList.toggle('hidden', STATE.view !== 'atlas');
    $('viewMain').classList.toggle('hidden', STATE.view === 'atlas');

    if (STATE.view === 'atlas') {
      return;
    }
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

  // ==================== VIEW 2: OpenReview Task List ====================
  function renderReviewsList() {
    const items = STATE.submissions;
    const passedCnt = items.filter(x => x.status === 'sandbox_passed').length;
    const pendingCnt = items.filter(x => x.status === 'pending_review').length;
    const frozenCnt = items.filter(x => x.status === 'frozen').length;

    const filtered = items.filter(x => {
      if (STATE.filterDom !== 'all' && x.discipline !== STATE.filterDom) return false;
      if (STATE.filterStatus !== 'all' && x.status !== STATE.filterStatus) return false;
      if (STATE.searchQ.trim()) {
        const q = STATE.searchQ.trim().toLowerCase();
        const hay = `${x.id} ${x.title} ${x.node_id} ${x.node_short} ${x.discipline} ${x.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const domains = ['生命科学', '物理与天文', '化学与材料', '信息与计算', '地球与气候', '能源与工程', '数学'];

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">OPENREVIEW-STYLE PEER REVIEW HUB</div>
            <h1>SciModel 任务审议台</h1>
            <p>集中展示各学科专家提交的 Harbor 任务包、内网沙箱自动实跑的关键 Step 与实验结论，供同行专家公开审议。PR 合并冻结后将自动点亮对应星图节点。</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="btnBackAtlas">🌌 查看星图缺口</button>
            <button class="btn primary" id="btnGoSubmit">📦 上传新任务包</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-box accent"><div class="k-val">${items.length}</div><div class="k-lbl">审议台任务包总数</div></div>
          <div class="kpi-box emerald"><div class="k-val">${passedCnt}</div><div class="k-lbl">沙箱冒烟通过 · 待审议</div></div>
          <div class="kpi-box amber"><div class="k-val">${pendingCnt}</div><div class="k-lbl">静态核验通过 · 待实跑</div></div>
          <div class="kpi-box"><div class="k-val">${frozenCnt}</div><div class="k-lbl">已冻结入库（点亮星图）</div></div>
        </div>

        <div class="filter-bar">
          <input class="input" id="revSearch" type="text" placeholder="搜索任务编号、名称、绑定节点（如 LF-BIO-08、TG-CHEM-01A）…" value="${esc(STATE.searchQ)}" />
          <select class="select" id="revDom">
            <option value="all">全部 7 大学科</option>
            ${domains.map(d => `<option value="${esc(d)}" ${STATE.filterDom === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
          </select>
          <select class="select" id="revStatus">
            <option value="all" ${STATE.filterStatus === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="sandbox_passed" ${STATE.filterStatus === 'sandbox_passed' ? 'selected' : ''}>🧪 沙箱实跑通过</option>
            <option value="pending_review" ${STATE.filterStatus === 'pending_review' ? 'selected' : ''}>📝 待实跑/初审</option>
            <option value="frozen" ${STATE.filterStatus === 'frozen' ? 'selected' : ''}>🔒 已冻结入库</option>
          </select>
        </div>

        <div class="sub-list">
          ${filtered.length === 0 ? `<div class="banner">没有符合筛选条件的任务包。你可以点击右上角 <strong>上传新任务包</strong> 提交首个真实任务。</div>` : filtered.map(t => {
            const stClass = t.status === 'sandbox_passed' ? 'emerald' : (t.status === 'frozen' ? 'violet' : 'amber');
            const rep = t.eval_report || {};
            const oc = rep.oracle_check || {};
            const nc = rep.noop_check || {};
            return `
              <article class="sub-card" data-open-task="${esc(t.id)}">
                <div class="sub-card-top">
                  <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
                    <span class="pill accent mono">${esc(t.id)}</span>
                    <span class="pill">${esc(t.discipline)} · <span class="mono">${esc(t.node_id)}</span> ${esc(t.node_short)}</span>
                    ${t.is_demo ? `<span class="pill amber">演示样本 · Demo</span>` : ''}
                  </div>
                  <span class="pill ${stClass}">${esc(t.status_label)}</span>
                </div>
                <h3>${esc(t.title)}</h3>
                <p>${esc(t.summary)}</p>
                <div class="sub-meta-row">
                  <span>👤 ${esc(t.submitted_by)}</span>
                  <span>· 📅 ${esc(t.submitted_at)}</span>
                  <span>· Oracle: <strong>${oc.passed === true ? '✅ ' + esc(oc.score) : '⏳ 待运行'}</strong></span>
                  <span>· No-op防作弊: <strong>${nc.passed === true ? '✅ 通过' : '⏳ 待运行'}</strong></span>
                  <span style="margin-left:auto;color:var(--accent);font-weight:600;">进入 OpenReview 审议页 →</span>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    $('btnBackAtlas').onclick = () => navigate('#atlas');
    $('btnGoSubmit').onclick = () => navigate('#submit');
    $('revSearch').oninput = e => { STATE.searchQ = e.target.value; renderReviewsList(); };
    $('revDom').onchange = e => { STATE.filterDom = e.target.value; renderReviewsList(); };
    $('revStatus').onchange = e => { STATE.filterStatus = e.target.value; renderReviewsList(); };
    document.querySelectorAll('[data-open-task]').forEach(el => {
      el.onclick = () => navigate('#review/' + encodeURIComponent(el.dataset.openTask));
    });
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
      `1. **科学相关性与覆盖边界**（是否真实评测该节点核心能力，有无夸大覆盖范围）：`,
      `   - `,
      `2. **数据与真值防泄露严谨性**（是否存在训练数据污染或刷分捷径）：`,
      `   - `,
      `3. **评分指标与实跑步骤合理性**（Oracle/No-op 与关键 Step 是否可信）：`,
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
          <div class="banner amber">未找到编号为 <strong class="mono">${esc(taskId)}</strong> 的任务包。</div>
          <button class="btn" id="backListBtn">← 返回任务审议台</button>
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
    const stClass = task.status === 'sandbox_passed' ? 'emerald' : (task.status === 'frozen' ? 'violet' : 'amber');
    const repoOk = isRepoConfigured();
    const giscusOn = Boolean(CFG.giscus && CFG.giscus.enabled && CFG.giscus.repoId && CFG.giscus.categoryId);

    $('viewMain').innerHTML = `
      <div class="container">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap;">
          <button class="btn sm" id="backListBtn">← 返回任务审议台</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${repoOk ? `<a class="btn sm" href="${esc(repoBaseUrl() + '/pulls')}" target="_blank" rel="noopener">查看 GitHub PR ↗</a>` : ''}
            <button class="btn sm emerald" id="btnJumpReviewAnchor">💬 直达同行评审区</button>
          </div>
        </div>

        ${task.is_demo ? `<div class="banner amber">🧪 <strong>当前条目为初版演示样本（Demo）：</strong>展示 V9.8 候选任务上线后的 OpenReview 审议页面形态与服务器 Step 回放格式，不代表已完成真实容器冒烟验收。真实投稿并经内网 Runner 跑通后会自动替换/追加到 <code class="mono">data/submissions.json</code>。</div>` : ''}

        <div class="detail-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span class="pill accent mono">${esc(task.id)}</span>
            <span class="pill">${esc(task.discipline)} · <span class="mono">${esc(task.node_id)}</span> ${esc(task.node_short)}</span>
            <span class="pill ${stClass}">${esc(task.status_label)}</span>
          </div>
          <h1>${esc(task.title)}</h1>
          <p style="color:var(--text-muted);font-size:13.5px;margin-bottom:12px;">${esc(task.summary)}</p>
          <div class="sub-meta-row">
            <span>👤 投稿来源：${esc(task.submitted_by)}</span>
            <span>· 📅 提交日期：${esc(task.submitted_at)}</span>
            <span>· 🔖 Commit：<code class="mono">${esc(task.commit_sha)}</code></span>
          </div>
        </div>

        <!-- 4 Modular Confirmation Cards -->
        <section class="section-block">
          <div class="section-title">
            <span>📋 任务包四模块逐项确认清单</span>
            <span class="pill emerald">4 / 4 模块已填报</span>
          </div>
          <div class="mod-grid">
            <div class="mod-card">
              <div class="mod-card-head">
                <span>模块 1 · 科学归属与覆盖边界</span>
                <span class="pill emerald">✓ 已确认</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>绑定星图节点</strong><span class="mono">${esc(m.m1_science?.node_id || task.node_id)}</span></div>
                <div class="kv-item"><strong>覆盖边界声明</strong><span>${esc(m.m1_science?.scope || '—')}</span></div>
                <div class="kv-item"><strong>核心科学价值</strong><span>${esc(m.m1_science?.scientific_value || '—')}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>模块 2 · 数据许可与防泄露划分</span>
                <span class="pill emerald">✓ 已确认</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>基准代码许可</strong><span>${esc(m.m2_data_license?.code_license || '—')}</span></div>
                <div class="kv-item"><strong>配套工具/数据许可</strong><span>${esc(m.m2_data_license?.data_license || '—')}</span></div>
                <div class="kv-item"><strong>防泄露隔离方案</strong><span>${esc(m.m2_data_license?.leakage_control || '—')}</span></div>
                <div class="kv-item"><strong>Manifest SHA-256</strong><span class="mono">${esc(m.m2_data_license?.manifest_sha256 || '—')}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>模块 3 · 评测协议与容器资源</span>
                <span class="pill emerald">✓ 已确认</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>输入输出规范</strong><span>${esc(m.m3_eval_env?.io_spec || '—')}</span></div>
                <div class="kv-item"><strong>主指标 / 辅助指标</strong><span>${esc(m.m3_eval_env?.primary_metric || '—')} ｜ ${esc(m.m3_eval_env?.secondary_metrics || '—')}</span></div>
                <div class="kv-item"><strong>硬件与隔离约束</strong><span>${esc(m.m3_eval_env?.hardware || '—')}</span></div>
              </div>
            </div>

            <div class="mod-card">
              <div class="mod-card-head">
                <span>模块 4 · 可执行文件与 Harbor 版本</span>
                <span class="pill emerald">✓ 已确认</span>
              </div>
              <div class="kv">
                <div class="kv-item"><strong>目标 Harbor 版本</strong><span class="mono">${esc(m.m4_artifacts?.harbor_version || '—')}</span></div>
                <div class="kv-item"><strong>任务包文件清单</strong><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">${(m.m4_artifacts?.files || []).map(fn => `<span class="pill mono">${esc(fn)}</span>`).join('')}</div></div>
              </div>
            </div>
          </div>
        </section>

        <!-- Server Auto-Run Report & Key Steps -->
        <section class="section-block">
          <div class="section-title">
            <span>🧪 服务器自动实跑结论与关键 Step 回放</span>
            <span class="pill mono">${esc(rep.runner_env || '待执行')} · 耗时 ${rep.total_duration_sec ? rep.total_duration_sec + 's' : '—'}</span>
          </div>

          <div class="eval-kpi-row">
            <div class="eval-kpi ${oc.passed === true ? 'pass' : 'wait'}">
              <div class="ek-title">Oracle 标准解验证</div>
              <div class="ek-val">${oc.passed === true ? '✅ PASS · ' : '⏳ '}${esc(oc.score || '待运行')}</div>
              <div class="ek-sub">${esc(oc.note || '')}</div>
            </div>
            <div class="eval-kpi ${nc.passed === true ? 'pass' : 'wait'}">
              <div class="ek-title">No-op 空跑防作弊</div>
              <div class="ek-val">${nc.passed === true ? '✅ PASS · ' : '⏳ '}${esc(nc.score || '待运行')}</div>
              <div class="ek-sub">${esc(nc.note || '')}</div>
            </div>
            <div class="eval-kpi ${bc.passed === true ? 'pass' : 'wait'}">
              <div class="ek-title">参考基线试跑（${esc(bc.model || '待配置')}）</div>
              <div class="ek-val">${esc(bc.score || '—')}</div>
              <div class="ek-sub">用于检验任务难度区分度与指标稳定性</div>
            </div>
          </div>

          <div class="banner accent" style="margin-bottom:14px;">
            <strong>📌 实验结论摘要（供专家审议）：</strong>${esc(rep.conclusion || '尚无实跑结论。')}
          </div>

          <div class="step-list">
            ${(rep.steps || []).map((st, idx) => `
              <details class="step-item" ${idx >= (rep.steps.length - 2) ? 'open' : ''}>
                <summary>
                  <span><span class="pill ${st.status === 'passed' ? 'emerald' : 'amber'} mono" style="margin-right:8px;">STEP ${st.step}</span>${esc(st.name)}</span>
                  <span class="mono" style="font-size:12px;color:var(--text-muted);">${st.status === 'passed' ? '✅ 通过' : '⏳ 等待'} · ${esc(st.duration)}</span>
                </summary>
                <div class="step-body">
                  <div class="step-cmd">$ ${esc(st.cmd)}</div>
                  <pre class="step-out">${esc(st.output)}</pre>
                </div>
              </details>
            `).join('')}
          </div>
        </section>

        <!-- OpenReview Peer Review & Giscus -->
        <section class="section-block" id="peerReviewSection">
          <div class="section-title">
            <span>💬 OpenReview 同行专家评审区</span>
            <a class="btn sm emerald" id="ghReviewBtn" href="${repoOk ? esc(buildReviewIssueUrl(task)) : '#guide'}" ${repoOk ? 'target="_blank" rel="noopener"' : ''}>
              ${repoOk ? '去 GitHub 发起结构化评审 Issue ↗' : '先在 config.js 填入仓库名以开启 GitHub 跳转 →'}
            </a>
          </div>

          <div class="rubric-grid">
            <div class="rubric-box"><b>1. 科学相关性</b>任务是否真实评测所绑星图节点核心能力，边界声明是否克制准确？</div>
            <div class="rubric-box"><b>2. 防泄露严谨性</b>公开样例与留出真值是否分离，No-op 空跑是否归零，有无刷分捷径？</div>
            <div class="rubric-box"><b>3. 指标与实跑可信度</b>主次指标是否符合学科公认标准，Oracle 轨迹与基线区分度是否合理？</div>
            <div class="rubric-box"><b>4. 许可与复现边界</b>代码/数据许可是否分列清楚，GPU/离线/API 条件是否明确标注？</div>
          </div>

          <div class="giscus-shell" id="giscusContainer">
            ${giscusOn ? `<div style="color:var(--text-muted);font-size:12.5px;">正在加载 GitHub Discussions 实时评论区…</div>` : `
              <div style="font-size:13px;color:var(--text-2);">
                <strong>🔌 网页内嵌评论区（Giscus）待开启</strong>
                <p style="color:var(--text-muted);margin-top:6px;">
                  只需 2 分钟：在你的 GitHub 仓库 <code>Settings → General → Features</code> 勾选 <strong>Discussions</strong>，然后打开
                  <a href="https://giscus.app/zh-CN" target="_blank" rel="noopener">giscus.app</a> 复制 <code>repoId</code> 和 <code>categoryId</code>
                  填入站点根目录的 <code class="mono">config.js</code> 并把 <code>enabled</code> 改为 <code>true</code>，此处就会自动变成可实时发帖的 OpenReview 评论区！
                </p>
              </div>
            `}
          </div>
        </section>
      </div>
    `;

    $('backListBtn').onclick = () => navigate('#reviews');
    $('btnJumpReviewAnchor').onclick = () => $('peerReviewSection').scrollIntoView({ behavior: 'smooth' });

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
      s.setAttribute('data-theme', document.body.classList.contains('light') ? 'light' : 'dark_dimmed');
      s.setAttribute('data-lang', CFG.giscus.lang || 'zh-CN');
      box.appendChild(s);
    }
  }

  // ==================== VIEW 3: 4-Step Modular Task Submission Wizard ====================
  function buildManifestObject() {
    const f = STATE.form;
    const node = STATE.nodes.find(n => n.id === f.node_id) || {};
    return {
      schema_version: 'scimodel-task-v0.1',
      submitted_at: new Date().toISOString().slice(0, 10),
      submitter: f.submitter || 'Anonymous Expert',
      target_atlas_version: CFG.atlasVersion || 'V9.8',
      modules: {
        m1_science: {
          confirmed: f.m1_ok,
          discipline: node.dom || f.discipline,
          node_id: f.node_id,
          node_short: node.short || '',
          task_title: f.title,
          coverage_scope_and_limits: f.scope,
          scientific_value: f.scientific_value
        },
        m2_data_license: {
          confirmed: f.m2_ok,
          code_license: f.code_license,
          data_or_companion_license: f.data_license,
          leakage_control: f.leakage_control,
          manifest_sha256: f.manifest_sha256 || 'pending_compute_on_upload'
        },
        m3_eval_env: {
          confirmed: f.m3_ok,
          io_spec: f.io_spec,
          primary_metric: f.primary_metric,
          secondary_metrics: f.secondary_metrics,
          harbor_version: f.harbor_version,
          hardware_and_isolation: f.hardware,
          oracle_expectation: f.oracle_expectation,
          noop_expectation: f.noop_expectation
        },
        m4_artifacts: {
          confirmed: f.m4_ok,
          external_dataset_url: f.data_url,
          dockerfile_inline: f.dockerfile,
          eval_script_inline: f.eval_script
        }
      }
    };
  }

  function validateStep(step) {
    const f = STATE.form;
    if (step === 1) {
      if (!f.node_id) return '请选择要绑定的 AI4Sci 星图节点';
      if (!f.title.trim()) return '请填写任务包名称';
      if (!f.scope.trim()) return '请填写覆盖边界声明（说明测什么、不测什么）';
      if (!f.m1_ok) return '请勾选确认模块 1 核验项';
    } else if (step === 2) {
      if (!f.code_license.trim() || !f.data_license.trim()) return '请分别填写基准代码许可与数据/配套许可';
      if (!f.leakage_control.trim()) return '请说明公开样例与隐藏真值的防泄露划分';
      if (!f.m2_ok) return '请勾选确认模块 2 核验项';
    } else if (step === 3) {
      if (!f.io_spec.trim() || !f.primary_metric.trim()) return '请填写输入输出规范与核心主指标';
      if (!f.m3_ok) return '请勾选确认模块 3 核验项';
    } else if (step === 4) {
      if (!f.submitter.trim()) return '请填写提交专家姓名与单位';
      if (!f.m4_ok) return '请勾选确认模块 4 核验项';
    }
    return null;
  }

  function renderSubmitWizard() {
    const f = STATE.form;
    const domains = ['生命科学', '物理与天文', '化学与材料', '信息与计算', '地球与气候', '能源与工程', '数学'];
    const domNodes = STATE.nodes.filter(n => n.dom === f.discipline);
    if (domNodes.length && !domNodes.some(n => n.id === f.node_id)) {
      f.node_id = domNodes[0].id;
    }
    const selNode = STATE.nodes.find(n => n.id === f.node_id);
    const hasApi = Boolean(CFG.submitApiUrl && CFG.submitApiUrl.trim());
    const repoOk = isRepoConfigured();

    const stepDone = [
      Boolean(f.m1_ok && f.title.trim() && f.scope.trim()),
      Boolean(f.m2_ok && f.code_license.trim() && f.data_license.trim()),
      Boolean(f.m3_ok && f.io_spec.trim() && f.primary_metric.trim()),
      Boolean(f.m4_ok && f.submitter.trim())
    ];

    let stepHtml = '';
    if (STATE.wizardStep === 1) {
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>所属学科<span class="req">*</span></label>
            <select class="select" id="fDom">
              ${domains.map(d => `<option value="${esc(d)}" ${f.discipline === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>绑定 V9.8 星图节点（共 ${STATE.nodes.length} 节点）<span class="req">*</span></label>
            <select class="select" id="fNode">
              ${domNodes.map(n => `<option value="${esc(n.id)}" ${f.node_id === n.id ? 'selected' : ''}>${esc(n.id)} · ${esc(n.short)} [${esc(n.prio)}]</option>`).join('')}
            </select>
          </div>
          ${selNode ? `
            <div class="field full">
              <div class="node-preview">
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px;">
                  <span class="pill accent mono">${esc(selNode.id)}</span>
                  <span class="pill">${esc(selNode.layer)}</span>
                  <span class="pill">${esc(selNode.status)}</span>
                  <span class="pill">排期 ${esc(selNode.prio)}</span>
                </div>
                <strong>${esc(selNode.title)}</strong>
                <div style="color:var(--text-muted);margin-top:4px;">${esc(selNode.what)}</div>
              </div>
            </div>
          ` : ''}
          <div class="field full">
            <label>任务包标题<span class="req">*</span></label>
            <input class="input" id="fTitle" value="${esc(f.title)}" placeholder="例如：ProteinGym DMS 单点替换零样本适应度预测（B-032 切片）" />
          </div>
          <div class="field full">
            <label>覆盖范围与边界声明（明确测什么、不测什么）<span class="req">*</span></label>
            <textarea class="textarea" id="fScope" placeholder="例如：仅覆盖单点替换子集，不含多点上位性组合与插删变体；不替代湿实验新酶设计。">${esc(f.scope)}</textarea>
          </div>
          <div class="field full">
            <label>科学意义与评测区分度说明</label>
            <textarea class="textarea" id="fVal" placeholder="简述该任务包能衡量 AI 模型的哪项关键科学能力。">${esc(f.scientific_value)}</textarea>
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM1Ok" ${f.m1_ok ? 'checked' : ''} />
          <span><strong>模块 1 确认：</strong>我已核对星图节点定位与覆盖边界声明，未将局部子任务夸大为整个科学母问题已解决。</span>
        </label>
      `;
    } else if (STATE.wizardStep === 2) {
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>基准代码 / 评测脚本许可<span class="req">*</span></label>
            <input class="input" id="fCodeLic" value="${esc(f.code_license)}" placeholder="例如：Apache-2.0 / MIT" />
            <small>遵循双层许可规范：代码许可与数据/配套工具库许可须分开填写。</small>
          </div>
          <div class="field">
            <label>数据集 / 配套工具库许可<span class="req">*</span></label>
            <input class="input" id="fDataLic" value="${esc(f.data_license)}" placeholder="例如：CC BY 4.0 / 配套工具 MIT / 第三方数据按单表核对" />
          </div>
          <div class="field full">
            <label>防数据污染与真值隔离方案<span class="req">*</span></label>
            <textarea class="textarea" id="fLeak">${esc(f.leakage_control)}</textarea>
            <small>公开 GitHub 仓库禁止提交大型原始数据（&gt;100MB）和留出测试集真值，真值将由内网 Runner 隔离挂载。</small>
          </div>
          <div class="field full">
            <label>数据集 Manifest SHA-256（可选，后续可由外网机自动计算回填）</label>
            <input class="input mono" id="fSha" value="${esc(f.manifest_sha256)}" placeholder="留空则标记为 pending_compute_on_upload" />
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM2Ok" ${f.m2_ok ? 'checked' : ''} />
          <span><strong>模块 2 确认：</strong>我已核实代码与数据许可合规可公开或受控复用，且公开样例不含测试集真值泄露。</span>
        </label>
      `;
    } else if (STATE.wizardStep === 3) {
      stepHtml = `
        <div class="form-grid">
          <div class="field full">
            <label>输入输出规范（I/O Contract）<span class="req">*</span></label>
            <input class="input" id="fIO" value="${esc(f.io_spec)}" placeholder="例如：输入野生型与突变序列 CSV → 输出预测得分 CSV" />
          </div>
          <div class="field">
            <label>核心主评分指标<span class="req">*</span></label>
            <input class="input" id="fPrimary" value="${esc(f.primary_metric)}" placeholder="例如：Spearman ρ / 未见外推测试集 R² / Pass@1" />
          </div>
          <div class="field">
            <label>辅助诊断指标</label>
            <input class="input" id="fSecondary" value="${esc(f.secondary_metrics)}" placeholder="例如：NDCG、NMSE/NMAE、物理合理性检查率" />
          </div>
          <div class="field">
            <label>目标 Harbor 框架版本</label>
            <input class="input mono" id="fHarborVer" value="${esc(f.harbor_version)}" />
          </div>
          <div class="field">
            <label>沙箱硬件与断网约束</label>
            <input class="input" id="fHardware" value="${esc(f.hardware)}" />
          </div>
          <div class="field">
            <label>Oracle 标准解预期结果</label>
            <input class="input" id="fOracleExp" value="${esc(f.oracle_expectation)}" />
          </div>
          <div class="field">
            <label>No-op 空跑预期结果（防作弊）</label>
            <input class="input" id="fNoopExp" value="${esc(f.noop_expectation)}" />
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM3Ok" ${f.m3_ok ? 'checked' : ''} />
          <span><strong>模块 3 确认：</strong>评测脚本为确定性自动打分，支持断网沙箱（<code>--network=none</code>）并在单次超时预算内完成 Oracle 与 No-op 验证。</span>
        </label>
      `;
    } else {
      const manifestJson = JSON.stringify(buildManifestObject(), null, 2);
      stepHtml = `
        <div class="form-grid">
          <div class="field">
            <label>提交专家姓名与机构<span class="req">*</span></label>
            <input class="input" id="fSub" value="${esc(f.submitter)}" placeholder="例如：张三（XX大学计算生物学实验室）" />
          </div>
          <div class="field">
            <label>专家白名单邀请码（直投外网机自动实跑时必填）</label>
            <input class="input mono" id="fInvite" type="password" value="${esc(f.invite_code)}" placeholder="${hasApi ? '请输入专家邀请码' : '当前未接外网机 API，留空即可导出/跳转 GitHub'}" />
          </div>
          <div class="field full">
            <label>外部私有数据 / 真值包地址（Hugging Face Gated / 对象存储链接，可选）</label>
            <input class="input" id="fDataUrl" value="${esc(f.data_url)}" placeholder="https://huggingface.co/datasets/..." />
          </div>
          <div class="field">
            <label>Dockerfile 配置草稿</label>
            <textarea class="textarea mono" id="fDocker" style="min-height:130px;font-size:12px;">${esc(f.dockerfile)}</textarea>
          </div>
          <div class="field">
            <label>评分脚本（eval_script.py）草稿</label>
            <textarea class="textarea mono" id="fEval" style="min-height:130px;font-size:12px;">${esc(f.eval_script)}</textarea>
          </div>
          <div class="field full">
            <label>实时生成的标准任务包 JSON 预览（<code class="mono">manifest.json</code>）</label>
            <pre class="code-preview" id="manifestPreview">${esc(manifestJson)}</pre>
          </div>
        </div>
        <label class="check-confirm">
          <input type="checkbox" id="fM4Ok" ${f.m4_ok ? 'checked' : ''} />
          <span><strong>模块 4 最终确认：</strong>以上四个模块信息准确完整，同意将公开规范、沙箱实跑关键 Step 及实验结论展示于 SciModel OpenReview 审议台。</span>
        </label>
        <div id="submitFeedback" style="margin-top:12px;"></div>
      `;
    }

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">MODULAR HARBOR TASK SUBMISSION</div>
            <h1>专家模块化上传任务包</h1>
            <p>将 Harbor 任务包拆分为 4 个清晰模块逐项确认。校验通过后可一键下载标准任务包、跳转预填 GitHub 提交，或在外网机 API 接通后直接触发内网算力机自动实跑。</p>
          </div>
          <span class="pill ${hasApi ? 'emerald' : 'amber'}">${hasApi ? '🚀 已连接外网机自动提交通道' : '📦 当前模式：静态校验 + 导出/GitHub 预填'}</span>
        </div>

        <div class="stepper">
          ${[
            [1, '模块 1 · 科学归属', '绑定星图节点与边界'],
            [2, '模块 2 · 数据许可', '双层许可与防泄露'],
            [3, '模块 3 · 评测协议', '指标与沙箱资源'],
            [4, '模块 4 · 附件提交', '脚本预览与提交触发']
          ].map(([n, t, s]) => `
            <button class="step-pill ${STATE.wizardStep === n ? 'active' : ''} ${stepDone[n - 1] ? 'done' : ''}" data-go-step="${n}">
              <span class="step-num">${stepDone[n - 1] ? '✓' : n}</span>
              <span><b>${t}</b><small>${s}</small></span>
            </button>
          `).join('')}
        </div>

        <div class="form-card">
          ${stepHtml}
          <div id="stepErr" style="color:var(--rose);font-size:13px;font-weight:600;margin-top:10px;"></div>
          <div class="wizard-footer">
            <button class="btn" id="btnPrev" ${STATE.wizardStep === 1 ? 'disabled' : ''}>← 上一步</button>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${STATE.wizardStep < 4 ? `
                <button class="btn primary" id="btnNext">确认本模块并进入下一步 →</button>
              ` : `
                <button class="btn" id="btnDownloadJson">⬇ 下载 manifest.json</button>
                <button class="btn emerald" id="btnGithubSubmit">${repoOk ? '去 GitHub 一键创建投稿 Issue ↗' : '去配置仓库名以开启 GitHub 提交'}</button>
                <button class="btn primary" id="btnApiSubmit" ${hasApi ? '' : 'title="请先在 config.js 填入外网机 HTTPS submitApiUrl"'}>🚀 直投外网机自动实跑</button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;

    // Bind stepper jumps
    document.querySelectorAll('[data-go-step]').forEach(btn => {
      btn.onclick = () => {
        STATE.wizardStep = Number(btn.dataset.goStep);
        renderSubmitWizard();
      };
    });

    // Bind field events per step
    if (STATE.wizardStep === 1) {
      $('fDom').onchange = e => { f.discipline = e.target.value; renderSubmitWizard(); };
      $('fNode').onchange = e => { f.node_id = e.target.value; renderSubmitWizard(); };
      $('fTitle').oninput = e => { f.title = e.target.value; };
      $('fScope').oninput = e => { f.scope = e.target.value; };
      $('fVal').oninput = e => { f.scientific_value = e.target.value; };
      $('fM1Ok').onchange = e => { f.m1_ok = e.target.checked; };
    } else if (STATE.wizardStep === 2) {
      $('fCodeLic').oninput = e => { f.code_license = e.target.value; };
      $('fDataLic').oninput = e => { f.data_license = e.target.value; };
      $('fLeak').oninput = e => { f.leakage_control = e.target.value; };
      $('fSha').oninput = e => { f.manifest_sha256 = e.target.value; };
      $('fM2Ok').onchange = e => { f.m2_ok = e.target.checked; };
    } else if (STATE.wizardStep === 3) {
      $('fIO').oninput = e => { f.io_spec = e.target.value; };
      $('fPrimary').oninput = e => { f.primary_metric = e.target.value; };
      $('fSecondary').oninput = e => { f.secondary_metrics = e.target.value; };
      $('fHarborVer').oninput = e => { f.harbor_version = e.target.value; };
      $('fHardware').oninput = e => { f.hardware = e.target.value; };
      $('fOracleExp').oninput = e => { f.oracle_expectation = e.target.value; };
      $('fNoopExp').oninput = e => { f.noop_expectation = e.target.value; };
      $('fM3Ok').onchange = e => { f.m3_ok = e.target.checked; };
    } else {
      const refreshPrev = () => {
        const pre = $('manifestPreview');
        if (pre) pre.textContent = JSON.stringify(buildManifestObject(), null, 2);
      };
      $('fSub').oninput = e => { f.submitter = e.target.value; refreshPrev(); };
      $('fInvite').oninput = e => { f.invite_code = e.target.value; };
      $('fDataUrl').oninput = e => { f.data_url = e.target.value; refreshPrev(); };
      $('fDocker').oninput = e => { f.dockerfile = e.target.value; refreshPrev(); };
      $('fEval').oninput = e => { f.eval_script = e.target.value; refreshPrev(); };
      $('fM4Ok').onchange = e => { f.m4_ok = e.target.checked; refreshPrev(); };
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
          if (err) { $('stepErr').textContent = `⚠️ 模块 ${s} 未完成：${err}`; return false; }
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
        $('submitFeedback').innerHTML = `<div class="banner emerald">✅ 已导出标准任务包配置文件 <code class="mono">scimodel_task_${esc(f.node_id.toLowerCase())}.json</code>，可直接随 Dockerfile 与评分脚本提交 PR。</div>`;
      };

      $('btnGithubSubmit').onclick = () => {
        if (!repoOk) { navigate('#guide'); return; }
        if (!checkAll()) return;
        const obj = buildManifestObject();
        const title = `[任务投稿] ${f.node_id} · ${f.title}`;
        const body = [
          `## 绑定节点与提交信息`,
          `- **星图节点**: \`${f.node_id}\` (${obj.modules.m1_science.discipline})`,
          `- **提交专家**: ${f.submitter}`,
          `- **代码许可**: ${f.code_license}`,
          `- **数据/配套许可**: ${f.data_license}`,
          `- **主评分指标**: ${f.primary_metric}`,
          `- **硬件与隔离**: ${f.hardware}`,
          ``,
          `## 覆盖边界声明`,
          f.scope,
          ``,
          `## 防泄露划分`,
          f.leakage_control,
          ``,
          `## 完整模块化 Manifest`,
          '```json',
          JSON.stringify(obj, null, 2).slice(0, 3500),
          '```'
        ].join('\n');
        const url = `${repoBaseUrl()}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
        window.open(url, '_blank', 'noopener');
      };

      $('btnApiSubmit').onclick = async () => {
        if (!hasApi) {
          $('submitFeedback').innerHTML = `<div class="banner amber">ℹ️ 尚未配置外网机提交接口。二期部署好外网机 FastAPI（配 HTTPS）后，将接口地址填入 <code class="mono">config.js</code> 中的 <code>submitApiUrl</code>，即可一键直投自动建 PR 并触发内网算力机实跑。当前请先使用左侧两个按钮！</div>`;
          return;
        }
        if (!checkAll()) return;
        if (!f.invite_code.trim()) {
          $('stepErr').textContent = '⚠️ 直投外网机自动实跑需填写专家邀请码';
          return;
        }
        $('submitFeedback').innerHTML = `<div class="banner accent">⏳ 正在加密提交至外网机网关并创建 GitHub PR…</div>`;
        try {
          const resp = await fetch(CFG.submitApiUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Expert-Invite': f.invite_code.trim()
            },
            body: JSON.stringify(buildManifestObject())
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.detail || resp.statusText);
          $('submitFeedback').innerHTML = `<div class="banner emerald">✅ 提交成功！已自动创建 PR ${data.pr_url ? `<a href="${esc(data.pr_url)}" target="_blank" rel="noopener">${esc(data.pr_url)}</a>` : ''}，内网算力机 Runner 将自动拉取并在断网容器内执行冒烟实跑，完成后推送飞书通知并刷新审议台。</div>`;
        } catch (err) {
          $('submitFeedback').innerHTML = `<div class="banner amber">❌ 提交失败：${esc(err.message)}（请确认外网机 HTTPS 证书与 CORS 白名单已放行本域名）。</div>`;
        }
      };
    }
  }

  // ==================== VIEW 4: Architecture & Setup Self-Check ====================
  function renderGuide() {
    const repoOk = isRepoConfigured();
    const giscusOn = Boolean(CFG.giscus && CFG.giscus.enabled && CFG.giscus.repoId && CFG.giscus.categoryId);
    const apiOn = Boolean(CFG.submitApiUrl && CFG.submitApiUrl.trim());

    $('viewMain').innerHTML = `
      <div class="container">
        <div class="hero">
          <div>
            <div class="eyebrow">ARCHITECTURE &amp; DEPLOYMENT STATUS</div>
            <h1>SciModel 平台接入状态与审稿规范</h1>
            <p>本站点完全运行在纯静态 GitHub Pages 上，所有配置集中在根目录 <code class="mono">config.js</code> 中；V9.8 星图底座保持只读，待任务 PR 合并后自动挂载点亮。</p>
          </div>
        </div>

        <section class="section-block">
          <div class="section-title"><span>🚦 当前站点配置自检（读取自 config.js）</span></div>
          <div class="checklist">
            <div class="check-row">
              <div><strong>1. V9.8 AI4Sci 星图底座（7 学科 · 101 节点 · 34 外部 Bench）</strong><div style="font-size:12px;color:var(--text-muted);">atlas.html 与 data/atlas_base.json 已内置，零回归即开即用</div></div>
              <span class="pill emerald">✅ 已就绪</span>
            </div>
            <div class="check-row">
              <div><strong>2. 绑定你的 GitHub 仓库（repoOwner / repoName）</strong><div style="font-size:12px;color:var(--text-muted);">当前值：<code class="mono">${esc(CFG.repoOwner)}/${esc(CFG.repoName)}</code></div></div>
              <span class="pill ${repoOk ? 'emerald' : 'amber'}">${repoOk ? '✅ 已配置' : '⚠️ 待修改 config.js'}</span>
            </div>
            <div class="check-row">
              <div><strong>3. OpenReview 网页内嵌评论区（Giscus / GitHub Discussions）</strong><div style="font-size:12px;color:var(--text-muted);">仓库开启 Discussions 后，在 giscus.app 获取 repoId / categoryId 填入 config.js</div></div>
              <span class="pill ${giscusOn ? 'emerald' : 'amber'}">${giscusOn ? '✅ 已开启' : '⏳ 待开启（可先用 GitHub Issue 跳转）'}</span>
            </div>
            <div class="check-row">
              <div><strong>4. 外网机直投接口 + 内网算力机 Runner 闭环</strong><div style="font-size:12px;color:var(--text-muted);">二期将外网机 FastAPI HTTPS 地址填入 config.js 的 submitApiUrl 即可无缝切换</div></div>
              <span class="pill ${apiOn ? 'emerald' : 'accent'}">${apiOn ? '✅ 已连接' : '📦 一期静态模式（导出 + GitHub 预填）'}</span>
            </div>
          </div>
        </section>

        <section class="section-block">
          <div class="section-title"><span>🔄 任务包状态流转与星图自动挂载规则</span></div>
          <div class="rubric-grid">
            <div class="rubric-box"><b>① 模块化投稿</b>专家按 4 模块确认并生成 PR，仅提交规范、脚本与脱敏样例。</div>
            <div class="rubric-box"><b>② 沙箱自动实跑</b>内网 Runner 断网执行 Oracle / No-op 与基线，回传关键 Step 至审议台。</div>
            <div class="rubric-box"><b>③ 同行公开审议</b>飞书群推送卡片，专家在网页 Giscus 按四维 Rubric 公开评审。</div>
            <div class="rubric-box"><b>④ 合并冻结入库</b>PR 合并锁定 commit 与 manifest，自动更新星图节点覆盖徽章。</div>
          </div>
        </section>
      </div>
    `;
  }

  // Bootstrap
  async function init() {
    applyTheme(localStorage.getItem('scimodel_theme') || 'dark');
    $('themeBtn').onclick = () => {
      const next = document.body.classList.contains('light') ? 'dark' : 'light';
      applyTheme(next);
      if (STATE.view === 'detail') renderTaskDetail(STATE.activeTaskId);
    };
    $('brandHome').onclick = () => navigate('#atlas');
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.onclick = () => navigate('#' + btn.dataset.tab);
    });
    $('atlasQuickSubmit').onclick = () => navigate('#submit');

    await loadData();
    window.addEventListener('hashchange', handleRoute);
    handleRoute();
  }

  init();
})();
