import json,sys,subprocess
data=json.load(open(sys.argv[1]))
order=['auth.users','auth.identities']+sorted(k for k in data if k.startswith('public.'))
sql=["set session_replication_role = replica;"]
for t in order:
    rows=data.get(t,[])
    if not rows: continue
    j=json.dumps(rows,ensure_ascii=False).replace("'","''")
    sql.append(f"insert into {t} select * from json_populate_recordset(null::{t}, '{j}'::json);")
sql.append("set session_replication_role = origin;")
open(sys.argv[2],'w').write('\n'.join(sql)+'\n')
