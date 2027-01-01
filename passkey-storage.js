const now = () => Math.floor(Date.now()/1000);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,"0")).join("");
async function hash(value) {
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function initialize(db) {
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS auth_challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('registration','authentication')), expires_at INTEGER NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)")
 ]);
}
export async function saveChallenge(db,challenge,purpose) {
 const id=random();
 await db.batch([db.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?").bind(now()),db.prepare("INSERT INTO auth_challenges VALUES (?,?,?,?)").bind(id,challenge,purpose,now()+180)]);
 return id;
}
export async function consumeChallenge(db,id,purpose) {
 if(typeof id!=="string" || !/^[a-f0-9]{64}$/.test(id)) return null;
 const row=await db.prepare("DELETE FROM auth_challenges WHERE id=? AND purpose=? AND expires_at>? AND challenge NOT LIKE 'jonaxi-owner-requalify-v1:%' RETURNING challenge").bind(id,purpose,now()).first();
 return row?.challenge ?? null;
}
export async function createSession(db) {
 const token=random();
 await db.batch([db.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").bind(now()),db.prepare("INSERT INTO auth_sessions VALUES (?,?)").bind(await hash(token),now()+3600)]);
 return token;
}
export async function validSession(db,token) {
 if(typeof token!=="string" || !/^[a-f0-9]{64}$/.test(token)) return false;
 return !!await db.prepare("SELECT 1 FROM auth_sessions WHERE token_hash=? AND expires_at>?").bind(await hash(token),now()).first();
}
export async function revokeSession(db,token) {
 if(typeof token==="string" && /^[a-f0-9]{64}$/.test(token)) await db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await hash(token)).run();
}
