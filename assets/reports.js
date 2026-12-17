(function (root) {
  'use strict';

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function isPublishedReport(item) {
    return Boolean(item && !item.is_demo && item.quality_report && item.quality_report.published === true);
  }

  function reportKey(item) {
    return `${item.task_uid || ''}\u0000${item.revision_id || ''}`;
  }

  function reportRoute(item, demo) {
    const prefix = demo ? '#report-demo/' : '#report/';
    return prefix + encodeURIComponent(item.task_uid || '') + '/' + encodeURIComponent(item.revision_id || '');
  }

  function reportTime(item) {
    const report = item.quality_report || {};
    return text(report.updated_at) || text(report.published_at) || text(item.submitted_at) || '';
  }

  function sortReports(items) {
    return items.slice().sort((left, right) => {
      const byTime = reportTime(right).localeCompare(reportTime(left));
      if (byTime) return byTime;
      return reportKey(right).localeCompare(reportKey(left));
    });
  }

  function listReports(items, options) {
    const includeDemo = Boolean(options && options.includeDemo);
    return sortReports((items || []).filter(item => includeDemo ? Boolean(item && item.is_demo) : isPublishedReport(item)));
  }

  function findReport(items, taskUid, revisionId, options) {
    return listReports(items, options).find(item =>
      item.task_uid === taskUid && item.revision_id === revisionId) || null;
  }

  function historyFor(items, taskUid, options) {
    return listReports(items, options).filter(item => item.task_uid === taskUid);
  }

  function searchReports(items, query) {
    const normalized = text(query).toLocaleLowerCase();
    if (!normalized) return items.slice();
    return items.filter(item => {
      const report = item.quality_report || {};
      const haystack = [
        item.task_uid, item.revision_id, item.title, item.node_id, item.node_short,
        item.discipline, report.overview
      ].map(value => text(value).toLocaleLowerCase()).join(' ');
      return haystack.includes(normalized);
    });
  }

  function checkFact(kind, title, statement, evidence) {
    return { kind, title, statement, evidence: evidence.filter(Boolean) };
  }

  function measuredFacts(item) {
    const report = item.eval_report || {};
    const science = (item.modules || {}).m1_science || {};
    const oracle = report.oracle_check || {};
    const attack = report.attack_suite || report.noop_check || {};
    const facts = [];

    if (text(science.scope)) {
      facts.push(checkFact('scope', 'scope', science.scope, [item.node_id]));
    }
    if (report.invalid_run === true) {
      facts.push(checkFact('environment', 'environmentFailure',
        'The recorded run is marked INVALID_RUN. It does not establish task validity or agent performance.',
        [report.run_id, report.full_log_ref]));
    } else if (oracle.passed === true && attack.passed === true) {
      facts.push(checkFact('control', 'reliableControls',
        'The reference solution and the recorded anti-shortcut controls both completed successfully for this fixed revision.',
        [oracle.score, oracle.note, attack.score, attack.note, report.run_id]));
    } else if (oracle.passed === false || attack.passed === false) {
      facts.push(checkFact('control', 'failedControl',
        'At least one recorded reference or anti-shortcut control failed for this fixed revision.',
        [oracle.score, oracle.note, attack.score, attack.note, report.run_id]));
    } else {
      facts.push(checkFact('insufficient_evidence', 'insufficientEvidence',
        'The public record does not contain enough completed control evidence to support a validity conclusion.',
        [report.run_id, report.full_log_ref]));
    }

    (item.quality_report?.measured_findings || []).forEach(finding => {
      facts.push(checkFact(finding.kind, finding.title, finding.statement, finding.evidence || []));
    });
    return facts;
  }

  function publicReviews(item) {
    if (!item || item.ai_audit?.blind_stage !== 'revealed') return [];
    return (item.human_reviews || []).filter(review => review && review.frozen === true &&
      review.revision_id === item.revision_id);
  }

  function publicDecision(item) {
    if (!item || item.ai_audit?.blind_stage !== 'revealed') return null;
    const decision = item.decision || {};
    return decision.rationale || decision.verdict ? decision : null;
  }

  const api = {
    isPublishedReport,
    reportKey,
    reportRoute,
    reportTime,
    listReports,
    findReport,
    historyFor,
    searchReports,
    measuredFacts,
    publicReviews,
    publicDecision
  };

  root.SCIMODEL_REPORTS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
