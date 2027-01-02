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
