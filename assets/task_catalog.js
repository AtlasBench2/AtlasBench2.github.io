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
    query: '',
    page: 1
  });

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function taskTitle(task, lang) {
    return text(lang === 'en' ? task.title_en : task.title_zh) || text(task.title_en) || text(task.title_zh) || text(task.task_id);
  }

  function taskBadge(task) {
    return text(task && task.title_badge);
  }

  function taskSummary(task, lang) {
    return text(lang === 'en' ? task.summary_en : task.summary_zh) || text(task.summary_en) || text(task.summary_zh);
  }

  function searchText(task) {
    return [
      task.id,
      task.task_uid,
      task.task_id,
      task.title_badge,
      task.raw_title,
      task.title_en,
      task.title_zh,
      task.summary_en,
      task.summary_zh,
      task.source_benchmark,
      task.discipline,
      ...(task.node_ids || []),
      ...((task.secondary_nodes || []).map(node => node.node_id))
    ].map(value => text(value).toLocaleLowerCase()).join(' ');
  }

  function matchesFilters(task, filters, ignored) {
    const skip = ignored || '';
    if (skip !== 'discipline' && filters.discipline !== 'all' && task.discipline !== filters.discipline) return false;
    if (skip !== 'track' && filters.track !== 'all' && task.track !== filters.track) return false;
    if (skip !== 'source' && filters.source !== 'all' && task.source_benchmark !== filters.source) return false;
    if (skip !== 'query' && text(filters.query)) {
      if (!searchText(task).includes(text(filters.query).toLocaleLowerCase())) return false;
    }
    return true;
  }

  function filterTasks(tasks, filters) {
    return (tasks || []).filter(task => matchesFilters(task, filters || DEFAULT_FILTERS));
  }

  function disciplineCounts(tasks, filters) {
    const counts = Object.fromEntries(DISCIPLINES.map(name => [name, 0]));
    (tasks || []).filter(task => matchesFilters(task, filters || DEFAULT_FILTERS, 'discipline')).forEach(task => {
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
    taskSummary,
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
