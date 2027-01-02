# Owner evidence · local review only

Base b158ecb (PR43). Keep the public site on its own branch. No deployment or staging migration. The local harness uses GoTrue and PostgREST, a disposable PostgreSQL cluster, the 019 local policy overlay and a loopback self-signed HTTPS adapter for the Worker. The adapter maps the loopback origin to the test origin. Cloudflare limits are injected, not measured.

| Layer | Evidence and boundary |
|---|---|
| Sources | [020](apps/invite/020-owner.sql) reads existing invoker leases (unit aliases property_id) and ledger statements. No separate balances or new identities. |
| Authorization | [Matrix](tools/lead-review/owner-matrix.mjs) owner.read only. Eight actors × two AAL × two membership states × two invitation states × two contracts = 128 row assertions, two visible. 32 PostgREST comparisons with live membership and invitation. Reasons are expected categories, RLS returns no reason. No general approval engine or case delegation certified. |
| Portal | [Auth](tools/lead-review/auth-local.mjs) invite generation and activation through existing admission test adapter, [enrollment](tools/lead-review/invite-test.mjs) through Auth API, [browser](tools/lead-review/owner-test.mjs) from password + TOTP to statement and logout. 404 other portfolio, 401 replay. No public signup. Browser activation, unified onboarding and business read audit pending. |
| Money | [Fixture](tools/lead-review/owner-test.mjs) 500000 due, 200000 synthetic payment, 300000 outstanding in fils. Read only, no transfer. [Race suite](apps/erp/database/concurrency.mjs) separate from this evidence. |
| Workflow | [018](tools/state-review/018_review.sql) remains isolated. No new legal or insurance actions. |
| Workspace | [Owner](apps/invite/owner.mjs) scoped detail, keyset, portfolio totals and lifetime contract balance. Other roles checked for isolation only. No finalized monthly document. |
| Quality | [Workflow](.github/workflows/checks.yml) run lead-review auth-local.sh with INVITE_TEST=1 and prerequisites in workflow. Six PNGs in synthetic-owner, widths 360/390/1440. [Cold restore](tools/lead-review/auth-local.sh) checks counts only. No hosted performance or cloud recovery claim. |

Rollback by discarding this review worktree and temporary cluster. No cloud DDL. External release remains gated on HTTPS with Access, protected alternate routes, real revocation checks, privacy approval and separate release review.

## Additional checks

The legacy pilot exposed contract IDs to management. A negative browser-handler assertion failed before 020 restrictions. With 020, legal and admin get a locked page and no rows across five direct REST views each. No per-case delegation is enabled. The review also disables access to preview-bucket drafts and decision/request writes. Storage HTTP was not tested. Existing audit_events has no payload column.

Run [race.sh](tools/lead-review/race.sh) from tools/lead-review after installing the dependencies pinned in CI. This supersedes the old interactive concurrency command for this branch. Local PostgreSQL 17.12, two clients, observed lock waits and P0001 with specific messages for over-allocation, closure and conflicting split. Synthetic only. CI verifies six files and prints hashes. Screenshots delivered separately.

[021](apps/invite/021-allocated.sql) blocks reversing a charge or replacement with a live payment on that contract/version/due date. It relies on the existing contract lock and reversal validation. Tested the missing rejection before the fix, then P0001 REVERSE_ALLOCATIONS_FIRST and a valid unallocated reversal under rollback. Same PostgreSQL test checks 5 + 5 fils at a fixture rate of 1000 bp gives successive fee increments 1 and 0. No default pricing. This does not authorize real bank activity.

## Browser enrollment and audit · 022

[Enrollment](apps/invite/enroll.mjs) is disabled unless ENROLLMENTS exists on the server. Synthetic-only entries contain id, email, SHA-256 fingerprint of an Auth invite token_hash and until. Do not put entries in version control. The test administrator generates the invite without delivering email. Two Chromium sessions (390 and 1440) open the entry form, activate, set passwords and verify TOTP. Setup cookie is HttpOnly and removed after logout. No screenshot of enrollment. Invite reuse, mismatched and expired allowlist entries and setup session access fail. Browser console and requested URLs are checked for sensitive values, not external provider logs. The harness simulates the distinct administrative step of binding verified factors to approved membership. Only then can the owner sign in. No unattended public enrollment.

[022](apps/invite/022-audit.sql) records scoped requests with generated event ID, actor, optional contract and DB time. RLS protects inserts and prevents reading the audit trail. It records requests only, cannot prove delivery, and does not audit direct table reads. [Matrix](tools/lead-review/owner-matrix.mjs) adds 128 lease decisions and 128 scoped audit calls (42501 plus exact RLS message on denied inserts), plus 64 denials on a local Storage table fixture. No Storage HTTP claim. Legal stays locked. [Restore](tools/lead-review/restore.mjs) compares six table digests and asserts ledger values and no sessions. No cloud changes.
