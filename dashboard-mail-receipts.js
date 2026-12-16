const paris = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const receipt = /^AXI-MAIL-RUN \| (\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):45 Europe\/Paris \| ([^|]+?) \| (.*)$/u;
const enqueued = /^(?:Déclenchement programmé|Créneau) ([01]\d|2[0-3]) h 45 Paris\s*;/u;
const startPattern = /(?:notification reçue|démarrage planificateur relevé|démarrage planificateur) à ([01]\d|2[0-3])\s*(?:h\s*|:)([0-5]\d)\b/u;
const endPattern = /fin(?: du contrôle)? à ([01]\d|2[0-3])\s*(?:h\s*|:)([0-5]\d)\b/iu;

function timeAt(day, hh, mm) {
  const local = day + ' ' + hh + ':' + mm;
  const utcGuess = Date.parse(day + 'T' + hh + ':' + mm + ':00Z');
  if (!Number.isFinite(utcGuess)) return null;
  const matches = [1, 2].map(n => utcGuess - n * 3600000).filter(ms => paris.format(ms) === local);
  return matches.length === 1 ? matches[0] : null;
}

// Input is the paginated, read-only Council journal, not arbitrary Dialogue or mail text.
// Only return neutral display metadata; never return source text or award dashboard points.
export function latestConfirmedMailReceipt(lines, now) {
  if (!Array.isArray(lines) || !Number.isFinite(now)) return null;
  const seen = new Map();
  for (const raw of lines) {
    if (typeof raw !== 'string') continue;
    const m = receipt.exec(raw.replaceAll(' \\| ', ' | '));
    if (!m) continue;
    const [, day, hour, status, detail] = m;
    const key = day + ' ' + hour + ':45';
    if (seen.has(key)) { seen.set(key, null); continue; }
    seen.set(key, null);
    if (status !== 'VÉRIFIÉ' || enqueued.exec(detail)?.[1] !== hour) continue;
    const start = startPattern.exec(detail);
    const end = endPattern.exec(detail);
    if (!start || !end) continue;
    const scheduled = timeAt(day, hour, '45');
    const started = timeAt(day, start[1], start[2]);
    const finished = timeAt(day, end[1], end[2]);
    if ([scheduled, started, finished].includes(null)) continue;
    if (started < scheduled - 120000 || started > scheduled + 600000 ||
        finished < Math.max(started, scheduled) || finished > scheduled + 840000 || finished > now) continue;
    seen.set(key, {slotParis: key, at: new Date(finished).toISOString()});
  }
  return [...seen.values()].filter(Boolean).sort((a,b) => b.at.localeCompare(a.at))[0] ?? null;
}

const stepMarker = 'PROJECT-REQUEST-STEP-V1 | ';
const mailStep = 'routine-axi-mail';
const proofRef = 'AXI-SUIVI-ROUTINE-MAIL';

// Read only the single existing Routines step already available in Projets.
// The producer projects two times from a verified Council receipt; no new API access.
export function readProjectedMailReceipt(lines, now) {
  const matches = [];
  for (const raw of lines) {
    if (typeof raw !== 'string' || !raw.startsWith(stepMarker)) continue;
    try {
      const row = JSON.parse(raw.slice(stepMarker.length));
      if (row?.requestId === mailStep && row.stepId === 'MAIL') matches.push(row);
    } catch { if(raw.includes(mailStep)) return null; }
  }
  if(matches.length !== 1 || !Number.isFinite(now)) return null;
  const row=matches[0];
  const r=row.mailReceipt;
  if(row.owner !== 'Axicron' || row.status !== 'Vérifié' || row.ref !== proofRef ||
     !r || r.version !== 1 || typeof r.slotParis !== 'string' ||
     typeof r.at !== 'string') return null;
  const key=/^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):45$/u.exec(r.slotParis);
  if(!key) return null;
  const scheduled=timeAt(key[1],key[2],'45');
  const end=Date.parse(r.at);
  if(scheduled===null || !Number.isFinite(end) || new Date(end).toISOString()!==r.at ||
     end < scheduled || end > scheduled+840000 || end > now) return null;
  return {slotParis:r.slotParis, at:r.at};
}
