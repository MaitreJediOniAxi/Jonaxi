import {progressDashboard} from './dashboard-progress.js';

// Callers must get approvedScopeRevision from an independent scope decision.
// A TEST marker, an estimated baseline or a prose status cannot approve scope.
export function qualifiedProgressReport(scope, evidence, options = {}) {
  const view = progressDashboard(scope, evidence, options);
  const scopeApproved = typeof options.approvedScopeRevision === 'string'
    && options.approvedScopeRevision === view.scopeRevision;
  const fullCoverage = view.coverage.definedDomains === view.coverage.plannedDomains;
  const {verifiedPercent, ...summary} = view;
  return {...summary, scopeApproved, fullCoverage,
    verifiedPercent: scopeApproved && fullCoverage ? verifiedPercent : null,
    globalStatus: !scopeApproved ? 'scope-not-approved' : !fullCoverage ? 'scope-incomplete' : 'calculated',
    domains: summary.domains.map(d => d.defined ? d : {...d, percent: null})};
}
