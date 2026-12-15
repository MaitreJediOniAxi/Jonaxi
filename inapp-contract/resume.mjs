// Synthetic continuation contract only. Entitlement must be issued server-side
// after exact member verification, never from generic passkey-session validity alone.
export const actionId = 'ACT-RECETTE-IPHONE-CONSEIL-P0-20261215';
const origin = 'https://jonaxi-test.damiendethoor.workers.dev';
const digestPattern = /^[a-f0-9]{64}$/;
export function canResume({request, session, entitlement, now}) {
  if (!request || !session || !entitlement || !Number.isSafeInteger(now)) return false;
  if (request.origin !== origin || request.actionId !== actionId || request.method !== 'GET') return false;
  if (session.valid !== true || session.memberVerified !== true || session.memberId !== 'maitre-jedi') return false;
  if (typeof session.digest !== 'string' || !digestPattern.test(session.digest)) return false;
  return entitlement.actionId === actionId &&
    entitlement.memberId === session.memberId && entitlement.sessionDigest === session.digest &&
    entitlement.revoked === false &&
    Number.isSafeInteger(entitlement.expiresAt) && entitlement.expiresAt > now;
}
