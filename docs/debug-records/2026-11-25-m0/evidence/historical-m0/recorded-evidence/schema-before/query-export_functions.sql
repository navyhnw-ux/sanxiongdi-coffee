select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) args, pg_get_userbyid(p.proowner) owner, p.prosecdef secdef, p.proconfig::text config, p.proacl::text acl,
 has_function_privilege('anon',p.oid,'EXECUTE') anon_exec, has_function_privilege('authenticated',p.oid,'EXECUTE') auth_exec, md5(pg_get_functiondef(p.oid)) def_md5, pg_get_functiondef(p.oid) def
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') order by 1,2,3
