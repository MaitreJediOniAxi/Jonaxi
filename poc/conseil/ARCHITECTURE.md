# P0 — Architecture candidate, not deployed

## Transport
Authenticated HTTPS POST for messages and SSE for replay/live delivery. Dedicated Durable Object per private council, SQLite durable event log, server-assigned monotonically increasing sequence. Unique (actor, client message ID), reject conflicting payload; acknowledge only after transaction commit. Reconnect from last sequence; client deduplicates. No reuse of AUTH_DB for messages. Existing auth may be reused only after session and authorization review. Separate TEST namespace, no PROD hook.

## Identity and agents
Server derives actor from verified session or scoped service credential; never trust actor supplied by client. Provider adapters behind orchestrator; queue durable jobs, idempotent dispatch, bounded retries, explicit failures, prevent agent loops. Current Oni/Axi external invocation not established: API substitute must be identified as distinct, not claimed to be existing agent. No provider secrets in browser or repository.

## Memory and documents
Dedicated private object storage for original bytes; metadata and conversation references in durable database; checksum, version, provenance, validated state, access control. Search text and visual descriptions, return original authorized object, never regenerate as original. Quarantine uploads, size/type limits, malware checks before processing, short-lived authorized download. Treat document content as untrusted data. No provider upload without appropriate authorization.

## Security gates
Same-origin session, CSRF protection for mutations, per-request authorization including SSE reconnect and downloads, rate limits, no cross-user access, secrets in platform vault, redact logs, backup and restore, retention/deletion policy. No real personal data in initial TEST. Module writes via scoped adapters with idempotency and approval for consequential actions.

## Acceptance
Two authenticated clients exchange synthetic messages both ways; reconnect and restart replay exact sequence; duplicate retry and conflict; unauthorized client denied; original attachment hash matches after retrieval; cross-user download denied. Measure p95 ack and peer display separately (<1s target); agent trigger and first token separately. Verify actual agent identity and invocation before claiming real Oni/Axi communication. iPhone visual acceptance against frozen design. No PROD or purchase without approval.

## Open gates
Cloudflare authorized access, dedicated TEST resources, identity/session review, actual agent invocation mechanism, retention and provider data policy. Architecture candidate only; not security-qualified.