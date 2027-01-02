# Case review 026 — isolated tests only

Run INVITE_TEST=1 bash auth-local.sh from tools/lead-review with the dependencies in checks.yml. Do not apply cases-local.sql as a hosted migration. It requires the disposable TCP cluster on loopback port 56431. The dashboard also requires CASE_LAB=synthetic and the reserved invite.invalid origin. No role enabled outside this test.

| Layer | Evidence or boundary |
|---|---|
| Contract and identity | Existing contracts, documents, case_evidence and pilot actor. Only a fixture issuer supplies typed evidence. The digest covers the synthetic document bytes MOCK:uuid. This does not verify real signatures. |
| Decision | Scoped role and live session, explicit owner and legal membership, case and contract linkage. security-check and legal-check test separate revocation, limited metadata and expiry. The 896 combinations do not cover the entire case workflow. |
| Portal | Existing GoTrue TOTP sessions, injected into the loopback browser after authentication. /portal renders lab_queue through the BFF. The admin fixture represents operations. |
| Money | No movements. Full pending amount blocks opening. Closure requires matching recovery amount and later synthetic finance evidence. Real signoff remains blocked. |
| Workflow | case-journey tests 49 ordered pairs, two connections for revocation vs activation, optimistic version rejection, separate lawsuit approval, closure rollback, final state and fresh successor. No legal notices sent. |
| Screens | Read only, first 25 cases, identifiers and stage only. Transitions exercised via PostgREST. lawyer and operations screenshots at 390 and 1440. |
| Quality | PG17, restored baseline and screenshot hashes in CI. Not proof of hosted Auth, signed URL invalidation, Storage HTTP or protected external deployment. |

Discard the disposable cluster to roll back. No migration on staging, no production routing. The pre-lawsuit payment resolution path and accounting exceptions are outside this harness. No automatic legal or financial actions.

The local proof endpoint returns synthetic bytes only to the exact current appointee. Every request checks the live session and grant again. No redirects or signed URLs. Reassignment does not restore the old URL. Bytes already downloaded cannot be recalled. The second legal membership is tested using a separate AAL2 identity inside a rolled-back transaction. No extra Auth account or permanent role change. Storage access to the pilot bucket remains restricted by 020 locally. No assertion of hosted Storage parity.
