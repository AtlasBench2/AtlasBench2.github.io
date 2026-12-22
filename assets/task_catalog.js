(function (root) {
  'use strict';

  const DISCIPLINES = Object.freeze([
    '生命科学',
    '物理与天文',
    '化学与材料',
    '信息与计算',
    '地球与气候',
    '能源与工程',
    '数学'
  ]);
  const DEFAULT_FILTERS = Object.freeze({
    discipline: 'all',
    track: 'all',
    source: 'all',
    node: '',
    query: '',
    page: 1
  });

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  const HAN_RE = /\p{Script=Han}/u;
  // Upstream placeholder names such as "Task 12", "task_012", "node: Task-7", or "科学方向 · task_012".
  const PLACEHOLDER_TASK_RE = /(?:^|[:：|/–—·]\s*)task(?=[\s_-]+\d)/i;
  // Directory slugs such as "battery-degradation" or "single_cell_rna".
  const SLUG_TITLE_RE = /^[a-z0-9]+(?:[_-][a-z0-9]+)+$/;
  const TITLE_SEPARATOR = ' · ';
  const TRUNCATED_LABEL_RE = /(?:…|\.\.\.)$/;

  function normalizedToken(value) {
    return text(value).toLocaleLowerCase().replace(/[\s_-]+/g, '');
  }

  function titleLangFits(title, lang) {
    return lang === 'en' ? !HAN_RE.test(title) : HAN_RE.test(title);
  }

  function generatedTitleNode(value, task) {
    const title = text(value);
    const index = title.lastIndexOf(TITLE_SEPARATOR);
    if (index <= 0) return '';
    const nodeLabel = title.slice(0, index).trim();
    const suffix = title.slice(index + TITLE_SEPARATOR.length).trim();
    const ids = [text(task.task_id), text(task.id)].filter(Boolean);
    return nodeLabel && ids.includes(suffix) ? nodeLabel : '';
  }

  function isPlaceholderOrSlug(value, task, allowUpstreamShortName = false) {
    const title = text(value);
    if (!title) return true;
    if (PLACEHOLDER_TASK_RE.test(title)) return true;
    const normalized = normalizedToken(title);
    const siteId = normalizedToken(task.id);
    if (siteId && normalized === siteId) return true;
    const upstreamNames = [task.task_id].map(normalizedToken).filter(Boolean);
    const pathBase = text(task.upstream_path).split('/').filter(Boolean).pop() || '';
    const pathToken = pathBase && normalizedToken(pathBase);
    if (pathToken) upstreamNames.push(pathToken);
    if (!allowUpstreamShortName && upstreamNames.includes(normalized)) return true;
    return SLUG_TITLE_RE.test(title);
  }

  // The counterpart language title is independent when it is human-written Chinese:
  // it contains Han characters and is neither a generated "node · id" composite nor a placeholder.
  function counterpartIndependent(value, task) {
    const title = text(value);
    if (!title || !HAN_RE.test(title) || generatedTitleNode(title, task)) return false;
    return !isPlaceholderOrSlug(title, task);
  }

  // An English title with real word spacing may legitimately normalize to the upstream short
  // name, but only when its Chinese counterpart is an independent readable title. Site IDs and
  // pure slugs still count as placeholders.
  function allowsUpstreamShortName(title, lang, task) {
    return lang === 'en' && /\s/.test(text(title)) && counterpartIndependent(task.title_zh, task);
  }

  function readableTitle(value, lang, task) {
    const title = text(value);
    if (!title) return '';
    if (isPlaceholderOrSlug(title, task, allowsUpstreamShortName(title, lang, task))) return '';
    return titleLangFits(title, lang) ? title : '';
  }

  function taskTitle(task, lang, topicLabel = '') {
    const en = lang === 'en';
    const raw = en ? task.title_en : task.title_zh;
    const generated = generatedTitleNode(raw, task);
    if (generated && titleLangFits(generated, lang) && !isPlaceholderOrSlug(generated, task, allowsUpstreamShortName(generated, lang, task))) {
      const topic = text(topicLabel);
      const taskIds = [text(task.task_id), text(task.id)].filter(Boolean);
      // "Node… · task_id" carries a truncated node name: reuse the full current-language topic label.
      if (TRUNCATED_LABEL_RE.test(generated) && topic && titleLangFits(topic, lang) && !taskIds.includes(topic)) return topic;
      return generated;
    }
    const title = readableTitle(raw, lang, task);
    if (title) return title;
    const topic = text(topicLabel);
    const taskIds = [text(task.task_id), text(task.id)].filter(Boolean);
    if (topic && titleLangFits(topic, lang) && !taskIds.includes(topic)) return topic;
    return en ? 'Scientific task' : '科学任务';
  }

  // Shared by the task detail view and the Atlas source and task cards.
  function rightsHtml(item, lang) {
    const en = lang === 'en';
    const esc = value => text(value).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
    const link = (url, label) => /^https:\/\//i.test(text(url))
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : '';
    const license = esc(item.license);
    const credit = esc(item.attribution);
    const publicSource = link(item.url, en ? 'Pinned public source' : '固定版本的公开来源');
    if (!license && !credit && !publicSource && !item.canary) return '';
    const terms = link(item.license_url, en ? 'License or usage conditions' : '许可或使用条件');
    const additionalTerms = item.terms_url !== item.license_url && link(item.terms_url, en ? 'Additional terms' : '补充条款');
    const notice = esc(item.modification_notice);
    const marker = esc(item.canary);
    return `<div class="rights-note">
      ${publicSource ? `<p>${publicSource}</p>` : ''}
      ${credit ? `<p>${credit}</p>` : ''}
      ${license ? `<p>${license}</p>` : ''}
      ${terms || additionalTerms ? `<p>${[terms, additionalTerms].filter(Boolean).join(' · ')}</p>` : ''}
      ${notice ? `<p>${notice}</p>` : ''}
      ${marker ? `<details class="rights-canary"><summary>${en ? 'Contamination warning' : '防污染标记'}</summary><p><code>${marker}</code></p></details>` : ''}
    </div>`;
  }

  function taskBadge(task) {
    return text(task && task.title_badge);
  }

  function taskSummary(task, lang) {
    const synopsis = task.insights?.synopsis;
    if (synopsis) return text(synopsis[lang]) || text(synopsis.en) || text(synopsis.zh);
    return text(lang === 'en' ? task.summary_en : task.summary_zh) || text(task.summary_en) || text(task.summary_zh);
  }

  function publicAssessment(task) {
    const data = task.insights?.assessment;
    return data?.blind_stage === 'revealed' && data.ratings ? data : null;
  }

  function assessmentHtml(task, lang) {
    const data = publicAssessment(task);
    if (!data) return '';
    const en = lang === 'en';
    const axes = en
      ? ['Scientific validity', 'Research value', 'Measurement fit', 'Declared readiness', 'Estimated difficulty']
      : ['科学有效性', '研究价值', '测量匹配', '声明的运行准备度', '预估科学难度'];
    const verbs = en
      ? {read:'Read files', search:'Search', write:'Edit files', compute:'Compute', execute:'Run a command', submit:'Submit', tool:'Use a tool', message:'Agent message'}
      : {read:'读取文件', search:'检索', write:'编辑文件', compute:'计算', execute:'执行命令', submit:'提交结果', tool:'调用工具', message:'模型发言'};
    const rows = Array.from('SVMRD', (key, i) => {
      const score = data.ratings[key];
      const value = Number.isInteger(score) && score >= 1 && score <= 5 ? score + '/5' : '—';
      const status = [1, 2, 3, 4, 5].map(n => data.checks?.[key + n]);
      const checked = status.filter(x => ['pass', 'warn', 'fail'].includes(x)).length;
      const passed = status.filter(x => x === 'pass').length;
      const note = en ? `${passed} passed out of ${checked} assessed checks` : `已判断 ${checked} 项，${passed} 项通过`;
      return `<dt>${key} · ${axes[i]}</dt><dd><strong>${value}</strong> · ${note}</dd>`;
    }).join('');
    const milestones = (data.milestones || []).filter(m => Number.isSafeInteger(m.step)).map(m => {
      const actions = m.actions.filter(k => Object.hasOwn(verbs, k)).map(k => verbs[k]);
      return `<li>${en ? 'Step ' + m.step : '第 ' + m.step + ' 步'} · ${actions.join(en ? ', ' : '、')}</li>`;
    }).join('');
    return `<h3>${en ? 'AI assessment of task design' : 'AI 题目设计评估'}</h3>
      <p>${en ? 'Each dimension is scored independently. A dash marks unavailable or inapplicable scores.' : '五个维度分别评分。横线表示证据不足或不适用。'}</p>
      <dl>${rows}</dl>
      ${milestones ? `<h3>${en ? 'Selected agent actions' : 'AI 实跑关键步骤'}</h3><ul>${milestones}</ul>` : ''}`;
  }

  function searchText(task, nodeIds) {
    return [
      task.id,
      task.task_uid,
      task.task_id,
      task.title_badge,
      task.raw_title,
      task.title_en,
      task.title_zh,
      task.insights?.synopsis?.zh,
      task.insights?.synopsis?.en,
      task.summary_en,
      task.summary_zh,
      task.source_benchmark,
      task.discipline,
      ...nodeIds
    ].map(value => text(value).toLocaleLowerCase()).join(' ');
  }

  function filterTasks(tasks, filters, nodes) {
    const { discipline, track, source, node, query } = { ...DEFAULT_FILTERS, ...filters };
    const term = text(query).toLocaleLowerCase();
    // Resolve displayed labels once per query. A bilingual index can have two rows per ID.
    const matchingIds = new Set();
    if (term) {
      for (const entry of nodes || []) {
        if ([entry.short, entry.title].some(label => text(label).toLocaleLowerCase().includes(term))) {
          matchingIds.add(entry.id);
        }
      }
    }
    return (tasks || []).filter(task => {
      if (discipline !== 'all' && task.discipline !== discipline) return false;
      if (track !== 'all' && task.track !== track) return false;
      if (source !== 'all' && task.source_benchmark !== source) return false;
      // A node link must agree with the Atlas count. Free text also finds related nodes.
      const primary = task.node_ids || [];
      if (node && !primary.includes(node)) return false;
      if (!term) return true;
      const nodeIds = [...primary, ...(task.secondary_nodes || []).map(item => item.node_id)];
      return nodeIds.some(id => matchingIds.has(id)) || searchText(task, nodeIds).includes(term);
    });
  }

  function disciplineCounts(tasks, filters, nodes) {
    const counts = Object.fromEntries(DISCIPLINES.map(name => [name, 0]));
    filterTasks(tasks, { ...filters, discipline: 'all' }, nodes).forEach(task => {
      if (Object.prototype.hasOwnProperty.call(counts, task.discipline)) counts[task.discipline] += 1;
    });
    return counts;
  }

  function sources(tasks) {
    return Array.from(new Set((tasks || []).map(task => text(task.source_benchmark)).filter(Boolean)))
      .sort((left, right) => left.localeCompare(right));
  }

  function pageCount(total, pageSize) {
    return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  }

  function pageItems(items, page, pageSize) {
    const start = (Math.max(1, page) - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }

  function decode(value) {
    try { return decodeURIComponent(value); } catch (_) { return value; }
  }

  function parseRoute(hash) {
    const raw = text(hash).replace(/^#/, '');
    const match = /^(harbor-tasks|tasks)(?:\/([^?]*))?(?:\?(.*))?$/.exec(raw);
    if (!match) return null;
    const params = new URLSearchParams(match[3] || '');
    const page = Number.parseInt(params.get('page') || '1', 10);
    return {
      alias: match[1],
      detailId: match[2] ? decode(match[2]) : '',
      discipline: params.get('discipline') || DEFAULT_FILTERS.discipline,
      track: params.get('track') || DEFAULT_FILTERS.track,
      source: params.get('source') || DEFAULT_FILTERS.source,
      node: params.get('node') || DEFAULT_FILTERS.node,
      query: params.get('q') || '',
      page: Number.isFinite(page) && page > 0 ? page : 1
    };
  }

  function buildRoute(filters, detailId, alias) {
    const values = Object.assign({}, DEFAULT_FILTERS, filters || {});
    const params = new URLSearchParams();
    if (values.discipline !== DEFAULT_FILTERS.discipline) params.set('discipline', values.discipline);
    if (values.track !== DEFAULT_FILTERS.track) params.set('track', values.track);
    if (values.source !== DEFAULT_FILTERS.source) params.set('source', values.source);
    if (text(values.node)) params.set('node', text(values.node));
    if (text(values.query)) params.set('q', text(values.query));
    if (Number(values.page) > 1) params.set('page', String(Number(values.page)));
    const base = alias === 'tasks' ? '#tasks' : '#harbor-tasks';
    const detail = detailId ? '/' + encodeURIComponent(detailId) : '';
    const query = params.toString();
    return base + detail + (query ? '?' + query : '');
  }

  function reportsForTask(task, submissions, reportsApi) {
    const formal = reportsApi.listReports(submissions || []);
    const current = formal.find(item => item.task_uid === task.task_uid && item.revision_id === task.revision_id) || null;
    const history = formal.filter(item => item.task_uid === task.task_uid && item.revision_id !== task.revision_id);
    return { current, history };
  }

  const api = {
    DISCIPLINES,
    DEFAULT_FILTERS,
    taskTitle,
    taskBadge,
    rightsHtml,
    taskSummary,
    publicAssessment,
    assessmentHtml,
    filterTasks,
    disciplineCounts,
    sources,
    pageCount,
    pageItems,
    parseRoute,
    buildRoute,
    reportsForTask
  };

  root.SCIMODEL_TASK_CATALOG = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
