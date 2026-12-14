// Pure policy prototype. Caller MUST verify session/service credential before constructing principal.
const roles = Object.freeze({master:['read','message','upload','download','approve'],agent:['read','message','download'],orchestrator:['read','dispatch']});
export function authorize(principal, resource, action, now=Date.now()) {
  if (!principal || principal.verified !== true || !resource || !Number.isFinite(principal.expiresAt) || principal.expiresAt <= now) return false;
  if (typeof principal.councilId !== 'string' || !principal.councilId || principal.councilId !== resource.councilId) return false;
  if (!Object.hasOwn(roles,principal.role) || !roles[principal.role].includes(action)) return false;
  if (!Array.isArray(principal.scopes) || !principal.scopes.includes(action)) return false;
  if (action === 'download' && resource.scanStatus !== 'clean') return false;
  return true;
}
export function checkMutationOrigin(origin, expectedOrigin) {
  return typeof origin === 'string' && typeof expectedOrigin === 'string' && expectedOrigin.startsWith('https://') && origin === expectedOrigin;
}
