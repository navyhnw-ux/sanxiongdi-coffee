# SECURITY DEFINER 权限审查（已运行：pg_proc / has_function_privilege）

目标 Staging dcxnzyylpzjnalqdpwpt；最终快照见 snapshots/state-final.json。

| 函数 | owner | search_path/config | anon EXECUTE 修前→修后 | authenticated EXECUTE（最终 ACL） | 允许或例外原因 |
|---|---|---|---|---|---|
| `private.current_user_email()` | postgres | `{"search_path=\"\""}` | False → False | True | RLS/授权辅助依赖，保留 authenticated EXECUTE |
| `private.h1_guard_invite()` | postgres | `{"search_path=\"\""}` | 新增 → False | False | 仅触发器调用，无客户端 EXECUTE |
| `private.h1_guard_membership()` | postgres | `{"search_path=\"\""}` | 新增 → False | False | 仅触发器调用，无客户端 EXECUTE |
| `private.handle_new_user()` | postgres | `{"search_path=\"\""}` | False → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.has_studio_role(p_studio_id uuid, p_roles text[])` | postgres | `{"search_path=\"\""}` | False → False | True | RLS/授权辅助依赖，保留 authenticated EXECUTE |
| `private.is_studio_member(p_studio_id uuid)` | postgres | `{"search_path=\"\""}` | False → False | True | RLS/授权辅助依赖，保留 authenticated EXECUTE |
| `private.r82_apply_green_mutation(p_balance inventory_balances, p_kind text, p_qty integer, p_quality text)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.r82_idempotent_get(p_studio_id uuid, p_op text, p_key text)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.r82_idempotent_put(p_studio_id uuid, p_op text, p_key text, p_result jsonb)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.r82_lock_balance(p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.r82_persist_balance(p_balance inventory_balances)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `private.r82_require_writer(p_studio_id uuid)` | postgres | `{"search_path=\"\""}` | True → False | False | 仅 definer/trigger 内部调用；无直接客户端需要（函数定义未改） |
| `public.accept_studio_invite(p_token_hash text)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录接受邀请 RPC；邮箱/有效性/角色保护已实测 |
| `public.r82_finish_roast_batch(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_post_blend(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_post_goods_receipt(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_post_packaging(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_post_shipment(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_receive_return_qc(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_release_green_quality(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_release_green_reservation(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_reserve_finished(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_reserve_green(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_resolve_return_qc(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_reverse_goods_receipt(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_roast_issue(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.r82_roast_return(p_studio_id uuid, p_payload jsonb)` | postgres | `{"search_path=\"\""}` | True → False | True | 有意的登录业务 RPC；内部 require_writer 校验（抽样三写角色 RPC 已实测） |
| `public.rls_auto_enable()` | postgres | `{search_path=pg_catalog}` | True → False | True | 保留原 authenticated 显式授权，仅撤 anon/PUBLIC；event_trigger 非常规 RPC，函数体未改 |

注意：未修改任何函数 owner 或 search_path；原有函数的 body 仅 accept_studio_invite 改动。新 guard 为 postgres/空 search_path。authenticated 警告保留是已记录兼容例外，不代表所有业务路径已做 Web 回归。
