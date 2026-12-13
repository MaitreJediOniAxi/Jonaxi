export function splitMailFollowup(items, confirmedIds) {
  const received = new Set(confirmedIds || []);
  const rows = new Map();
  for (const item of items || []) {
    if (typeof item.text !== "string" || !item.text.startsWith("MAIL-ACTION | ")) continue;
    const fields = item.text.split(" | ");
    if (fields.length === 7 && fields[1]) rows.set(fields[1], fields);
  }
  const attention = [], followup = [];
  for (const fields of rows.values()) {
    if (["Terminé", "Clos", "Traité", "Exécuté"].includes(fields[2])) continue;
    if (received.has(fields[1])) followup.push(fields.map((value, i) => i === 2 ? "Consigne transmise" : value));
    else if (["À traiter", "À valider", "À vérifier", "À revoir"].includes(fields[2])) attention.push(fields);
    else followup.push(fields);
  }
  return {attention, followup};
}

export async function confirmedMailReceipts(items, db) {
  const candidates = new Map();
  for (const item of items || []) {
    if (item.type !== "paragraph" || typeof item.text !== "string") continue;
    const m = /^Maître Jedi → Axicron \| (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) \| (?:À traiter|En cours|Terminé|Bloqué) \| MAIL-ACTION ([A-Za-z0-9_-]{20,250}) : [\s\S]+ \[ref:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]$/u.exec(item.text);
    if (!m) continue;
    if (!candidates.has(m[3])) candidates.set(m[3], []);
    candidates.get(m[3]).push({mailId:m[2], when:Date.parse(m[1])});
  }
  const unique = [...candidates].filter(([, values]) => values.length === 1).slice(-100);
  if (!unique.length) return {ids:[], partial:false};
  const verified = await db.batch(unique.map(([id]) => db.prepare("SELECT created_at FROM council_instruction_locks WHERE id = ?").bind(id)));
  if (verified.length !== unique.length || verified.some(row => row?.success === false || !Array.isArray(row?.results))) throw Error("Vérification des transmissions indisponible");
  const ids = [];
  for (const [i, [, [{mailId, when}]]] of unique.entries()) {
    const timestamp = verified[i].results[0]?.created_at;
    // The authenticated server writes the lock immediately before the Council record.
    if (typeof timestamp === "number" && when >= timestamp && when - timestamp <= 600000) ids.push(mailId);
  }
  return {ids:[...new Set(ids)],partial:candidates.size > 100};
}
