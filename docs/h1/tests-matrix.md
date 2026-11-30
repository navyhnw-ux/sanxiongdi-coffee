# H1 测试逐项矩阵（全部已运行）

PASS/FAIL 以修复后的安全目标为断言；修前 FAIL 证明可复现或缺少权限边界，不是 H1 测试工具失败。所有 case 在 Staging 合成夹具、子事务与最外层事务回滚。

| 用例 | 修前 | 修后 | 回滚 | 最后再应用 | 修前响应 | 最终响应 |
|---|---|---|---|---|---|---|
| DENY-a-manager-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-a-owner-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-a-roaster-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-a-viewer-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-accept-expired | PASS | PASS | PASS | PASS | P0001 EXPIRED | P0001 EXPIRED |
| DENY-accept-revoked | PASS | PASS | PASS | PASS | P0001 REVOKED | P0001 REVOKED |
| DENY-accept-used | PASS | PASS | PASS | PASS | P0001 USED | P0001 USED |
| DENY-b-manager-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-b-owner-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-b-roaster-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-b-viewer-read-other | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-roaster-edit-members | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-viewer-edit-members | PASS | PASS | PASS | PASS | 00000 row_match=false | 00000 row_match=false |
| DENY-viewer-writer-RPC | PASS | PASS | PASS | PASS | 42501 FORBIDDEN | 42501 FORBIDDEN |
| LEGAL-a-manager-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-a-owner-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-a-roaster-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-a-viewer-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-accept-matching-invite | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-b-manager-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-b-owner-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-b-roaster-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-b-viewer-read-own | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-manager-edit-viewer | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-manager-invite | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-manager-revoke | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-manager-RPC-and-idempotency | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-owner-edit-viewer | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-owner-invite | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-owner-revoke | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-owner-RPC-and-idempotency | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| LEGAL-roaster-RPC-and-idempotency | PASS | PASS | PASS | PASS | 00000 row_match=true | 00000 row_match=true |
| S1-self-owner-A-to-B | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 OWNER_REQUIRED |
| S13-blank-email | PASS | PASS | PASS | PASS | 42501 EMAIL_MISMATCH | 42501 EMAIL_MISMATCH |
| S13-mismatched-email | PASS | PASS | PASS | PASS | 42501 EMAIL_MISMATCH | 42501 EMAIL_MISMATCH |
| S13-null-email | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 EMAIL_MISMATCH |
| S2-manager-immutable-email | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 INVITE_BINDING_IMMUTABLE |
| S2-manager-immutable-role | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 INVITE_BINDING_IMMUTABLE |
| S2-manager-immutable-studio_id | PASS | PASS | PASS | PASS | 42501 new row violates row-level security policy for table "studio_invites" | 42501 INVITE_BINDING_IMMUTABLE |
| S2-manager-immutable-token_hash | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 INVITE_BINDING_IMMUTABLE |
| S2-recipient-update-email | PASS | PASS | PASS | PASS | 42501 new row violates row-level security policy for table "studio_invites" | 00000 row_match=false |
| S2-recipient-update-expires_at | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 00000 row_match=false |
| S2-recipient-update-revoked_at | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 00000 row_match=false |
| S2-recipient-update-role | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 00000 row_match=false |
| S2-recipient-update-studio_id | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 00000 row_match=false |
| S2-recipient-update-token_hash | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 00000 row_match=false |
| S4-anon-private.current_user_email | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.handle_new_user | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.has_studio_role | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.is_studio_member | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_apply_green_mutation | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_idempotent_get | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_idempotent_put | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_lock_balance | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_persist_balance | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-private.r82_require_writer | PASS | PASS | PASS | PASS | 42501 permission denied for schema private | 42501 permission denied for schema private |
| S4-anon-public.accept_studio_invite | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function accept_studio_invite |
| S4-anon-public.r82_finish_roast_batch | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_finish_roast_batch |
| S4-anon-public.r82_post_blend | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_post_blend |
| S4-anon-public.r82_post_goods_receipt | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_post_goods_receipt |
| S4-anon-public.r82_post_packaging | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_post_packaging |
| S4-anon-public.r82_post_shipment | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_post_shipment |
| S4-anon-public.r82_receive_return_qc | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_receive_return_qc |
| S4-anon-public.r82_release_green_quality | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_release_green_quality |
| S4-anon-public.r82_release_green_reservation | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_release_green_reservation |
| S4-anon-public.r82_reserve_finished | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_reserve_finished |
| S4-anon-public.r82_reserve_green | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_reserve_green |
| S4-anon-public.r82_resolve_return_qc | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_resolve_return_qc |
| S4-anon-public.r82_reverse_goods_receipt | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_reverse_goods_receipt |
| S4-anon-public.r82_roast_issue | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_roast_issue |
| S4-anon-public.r82_roast_return | FAIL | PASS | FAIL | PASS | 42501 UNAUTHENTICATED | 42501 permission denied for function r82_roast_return |
| S4-anon-public.rls_auto_enable | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 permission denied for function rls_auto_enable |
| S6-manager-delete-owner | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 OWNER_REQUIRED |
| S6-manager-demote-owner | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 OWNER_REQUIRED |
| S6-manager-issue-owner-invite | PASS | PASS | PASS | PASS | 23514 new row for relation "studio_invites" violates check constraint "studio_invites_role_check" | 23514 new row for relation "studio_invites" violates check constraint "studio_invites_role_check" |
| S6-manager-promote-self-owner | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 OWNER_REQUIRED |
| S6-manager-remove-owner | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 OWNER_REQUIRED |
| S6-owner-invite-not-demoted | FAIL | PASS | FAIL | PASS | 00000 row_match=false | 00000 row_match=true |
| S7-anon-select | FAIL | PASS | FAIL | PASS | 00000 row_match=true | 42501 permission denied for table studio_rpc_idempotency |
