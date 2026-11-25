<!-- 来源：生产 pg_proc；类型：已运行（只读 SQL，经 Supabase MCP）；导出时间 2026-11-24 约 18:10 (UTC+8)；不含个人信息 -->
# 生产函数权限快照（public + private，共 29 个）

| 函数 | owner | SECURITY DEFINER | search_path/config | anon 可执行 | authenticated 可执行 | ACL |
|---|---|---|---|---|---|---|
| private.current_user_email() | postgres | True | {"search_path=\"\""} | False | True | `{postgres=X/postgres,authenticated=X/postgres}` |
| private.handle_new_user() | postgres | True | {"search_path=\"\""} | False | False | `{postgres=X/postgres}` |
| private.has_studio_role(p_studio_id uuid, p_roles text[]) | postgres | True | {"search_path=\"\""} | False | True | `{postgres=X/postgres,authenticated=X/postgres}` |
| private.is_studio_member(p_studio_id uuid) | postgres | True | {"search_path=\"\""} | False | True | `{postgres=X/postgres,authenticated=X/postgres}` |
| private.r82_apply_green_mutation(p_balance inventory_balances, p_kind text, p_qty integer, p_quality text) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| private.r82_idempotent_get(p_studio_id uuid, p_op text, p_key text) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| private.r82_idempotent_put(p_studio_id uuid, p_op text, p_key text, p_result jsonb) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| private.r82_lock_balance(p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| private.r82_persist_balance(p_balance inventory_balances) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| private.r82_require_writer(p_studio_id uuid) | postgres | True | {"search_path=\"\""} | True | True | `None` |
| public.accept_studio_invite(p_token_hash text) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.deny_finished_lot_movement_mutation() | postgres | False | {search_path=public} | True | True | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.deny_inventory_movement_mutation() | postgres | False | {search_path=public} | True | True | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.is_owner(p_owner uuid) | postgres | False | {search_path=public} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_finish_roast_batch(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_post_blend(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_post_goods_receipt(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_post_packaging(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_post_shipment(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_receive_return_qc(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_release_green_quality(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_release_green_reservation(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_reserve_finished(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_reserve_green(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_resolve_return_qc(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_reverse_goods_receipt(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_roast_issue(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.r82_roast_return(p_studio_id uuid, p_payload jsonb) | postgres | True | {"search_path=\"\""} | True | True | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| public.rls_auto_enable() | postgres | True | {search_path=pg_catalog} | True | True | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |

汇总：SECURITY DEFINER 26 个；其中 anon 可执行 22 个；全部函数中 anon 可执行 25 个。
