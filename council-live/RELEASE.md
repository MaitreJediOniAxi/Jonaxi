# Conseil Jedi — lot Workers AI

Local candidate only. Do not copy TEST routes, bindings, sample records, temporary grants or cookies. Do not put this candidate on main before the qualification checks below. Keep the existing Conseil Notion functionality and other modules untouched.

## Before activation
- Pin the currently served official version as rollback and verify integrity of the main baseline. Keep the dedicated journal from the previous release if rolling back; no deletes or migrations of live data.
- Bind a new SQLite Durable Object to the existing owner-authenticated Worker only; no public binding to that object. The owner session adapter must establish the owner, not simply return true, and recheck session expiry.
- Confirm Workers Free in the signed-in Cloudflare account. The application limit is eight turns (at most sixteen attempted generations) per UTC day and fails closed; this does not prove that the account is free. Do not enable a paid plan or gateway.
- The model sees only the chosen Conseil message, the previous reply for Oni, and two approved rules. No tools, iCloud, Notion records, auth cookies, attachments or shared history are sent.
- Reuse the official validated visual design. Do not relabel the Workers AI services as native ChatGPT assistants, and do not link the public user to an operational test/fixture path.

## Qualification and rollback
- First test a synthetic exchange with POST limited to a clear human submit, 404 outside the owner session and on wrong origin, visibly one message and two replies, max 15 seconds, resume without duplicate or re-generation, no other app side effects.
- Stop sending on a partial pair and show a readable status; never regenerate an indeterminate request by changing its identifier. Do not make a best-case time or an API timestamp pass for real iPhone render.
- Deployment: verify the exact version is actually served and test read-only parity. If a check fails, disable the isolated live feature first; then restore the pinned official version, leaving all registers intact.

The checked-in `wrangler-additions.json` is a narrow patch, not a deployable configuration. Merge the names into the latest pinned configuration without replacing existing bindings or settings. The migration is additive. Keep the two flags off during the first release stage.

## Request lifetime
The outer Worker holds the internal invocation in its execution context after accepting the request; SQLite claims each turn once before the AI can run. Replay of a claimed turn never invokes AI again. Do not copy the disposable network recipe or its credential into the official Worker. After network qualification, require the same-origin independent owner login and a private read-only check before activation.

## Rollback gate
[Cloudflare does not allow version rollback across a Durable Object class lifecycle change](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). Create the new SQLite class on **jonaxi-council-live-store**, not on the official Worker, with public & preview URLs disabled and no routes. The official Worker only binds that external class via `script_name`. Deploy the store first by explicit config; this must not deploy or overwrite jonaxi-api or the isolated TEST. Verify the store has no triggers, then verify the official Worker before activation. The main Worker has no lifecycle migration and the store survives a revert. Never merge if the private store has not been verified.