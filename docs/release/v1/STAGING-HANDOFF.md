# V1.0 Staging handoff

## Release baseline

PR #29 was merged into unified RC PR #28 at `d32d924981b4462405aea74bad074edd0e8d5cd8`. [Handoff](https://github.com/navyhnw-ux/sanxiongdi-coffee/pull/28#issuecomment-7667583681) · [Green CI](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/49077840511).

The hosted PostgreSQL 17.12 staging database was checked before changes. The stored Authentication V2 SQL matched the repository after normalizing the hosted lock-timeout setting. The five upgrade migrations passed one hosted transaction followed by rollback before their separate installation.

| Canonical migration | Hosted history entry |
| --- | --- |
| workspace_membership | 20261213064332 |
| authentication_v3 | 20261213064337 |
| roast_analysis_entity_key | 20261213064342 |
| release_finished_lot | 20261213064346 |
| atomic_counter_stock | 20261213064352 |

The existing active Owner and studio were retained. Internal Business is active with no expiry and core write, counter and storefront access. Eleven identified fixtures were banned and their sessions removed. The cleanup and grant have separate database audit events. Staging `mp-gateway` v13 is active.

## Observed results

| Environment | Check | Result |
| --- | --- | --- |
| Hosted Staging | Active studios / active members / platform admins | 1 / 1 / 1 |
| Hosted Staging | Disabled fixture accounts / remaining fixture sessions | 11 / 0 |
| Hosted Staging | Storage buckets / public buckets / published Realtime business tables | 0 / 0 / 0 |
| Hosted Staging | Temporary confirmed user signs in over HTTPS through GoTrue | Passed, fixture removed |
| Hosted Staging | PostgREST anonymous and authenticated nonmember reads | Empty result sets |
| Hosted Staging | Nonmember inventory reservation RPC | HTTP 403 |
| Hosted Staging | Nonmember application list | Empty result set |
| Hosted Staging | Edge request for an unknown storefront | Rejected |
| Isolated PostgreSQL 16 | Custom-format dump, clean restore, Authentication V3 SQL checks | Passed |
| Local branch validation | Migration history check and PR #29 regressions | 28 canonical entries and 6 passing regressions |

[Last-bag evidence](evidence/last-bag.log) records actual PostgreSQL concurrency through iPad HTTP and the Mini Program Edge handler in the isolated stack. For browser, simulator and hardware coverage see [evidence](evidence/README.md) and [device acceptance](DEVICE-ACCEPTANCE.md).

## Release and recovery

The dump/restore rehearsal used isolated PostgreSQL. Provider-managed backup retention, point-in-time recovery and restoration to a separate hosted target require operator verification before production approval. The staging rollback rehearsal exercised the SQL upgrade transaction before deployment. Follow the [production approval and rollback runbook](PRODUCTION-APPROVAL.md) for migration recovery after commit, and review the previous staging Edge version (v12) before any gateway-only rollback. The status above applies to Staging. The production backup, write, deployment and real-device gates remain open.
