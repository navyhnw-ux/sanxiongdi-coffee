-- STAGING-ONLY synthetic seed (ref dcxnzyylpzjnalqdpwpt). No production data. Password placeholder replaced at run time; never committed.
do $$
declare
  pw text := '__PASSWORD__';
  u record;
begin
  for u in select * from (values
    ('a0000000-0000-4000-8000-000000000001'::uuid,'a.owner@staging.threebro.test','Synthetic Tenant A 工作室','A-owner'),
    ('a0000000-0000-4000-8000-000000000002'::uuid,'a.manager@staging.threebro.test',null,'A-manager'),
    ('a0000000-0000-4000-8000-000000000003'::uuid,'a.roaster@staging.threebro.test',null,'A-roaster'),
    ('a0000000-0000-4000-8000-000000000004'::uuid,'a.viewer@staging.threebro.test',null,'A-viewer'),
    ('b0000000-0000-4000-8000-000000000001'::uuid,'b.owner@staging.threebro.test','Synthetic Tenant B 工作室','B-owner'),
    ('b0000000-0000-4000-8000-000000000002'::uuid,'b.manager@staging.threebro.test',null,'B-manager'),
    ('b0000000-0000-4000-8000-000000000003'::uuid,'b.roaster@staging.threebro.test',null,'B-roaster'),
    ('b0000000-0000-4000-8000-000000000004'::uuid,'b.viewer@staging.threebro.test',null,'B-viewer')
  ) as t(id,email,studio,display)
  loop
    insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,reauthentication_token,phone_change,phone_change_token)
    values ('00000000-0000-0000-0000-000000000000',u.id,'authenticated','authenticated',u.email,extensions.crypt(pw,extensions.gen_salt('bf')),now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_strip_nulls(jsonb_build_object('display_name',u.display,'studio_name',u.studio,'synthetic',true)),now(),now(),'','','','','','','','');
    insert into auth.identities (id,user_id,provider_id,provider,identity_data,last_sign_in_at,created_at,updated_at)
    values (gen_random_uuid(),u.id,u.id::text,'email',jsonb_build_object('sub',u.id::text,'email',u.email,'email_verified',true),now(),now(),now());
  end loop;
end $$;

-- memberships: add non-owner roles into the owner's auto-created studio (Workspace A / B)
insert into public.studio_members (studio_id,user_id,role,status)
select s.id, m.uid, m.role, 'active'
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000002'::uuid,'manager'),
  ('a0000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000003'::uuid,'roaster'),
  ('a0000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000004'::uuid,'viewer'),
  ('b0000000-0000-4000-8000-000000000001'::uuid,'b0000000-0000-4000-8000-000000000002'::uuid,'manager'),
  ('b0000000-0000-4000-8000-000000000001'::uuid,'b0000000-0000-4000-8000-000000000003'::uuid,'roaster'),
  ('b0000000-0000-4000-8000-000000000001'::uuid,'b0000000-0000-4000-8000-000000000004'::uuid,'viewer')
) as m(owner,uid,role)
join public.studios s on s.created_by=m.owner;

-- minimal synthetic business rows per workspace (for backup/restore row-count checks)
insert into public.suppliers (id,owner_id,name,contact_note,studio_id)
select 'syn-sup-'||left(s.created_by::text,1), s.created_by, 'Synthetic Supplier '||upper(left(s.created_by::text,1)), 'synthetic', s.id
from public.studios s where s.created_by in ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001');
insert into public.green_bean_profiles (id,owner_id,origin_country,name,notes,studio_id)
select 'syn-gbp-'||left(s.created_by::text,1), s.created_by, 'Synthetica', 'Synthetic Bean '||upper(left(s.created_by::text,1)), 'synthetic', s.id
from public.studios s where s.created_by in ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001');

select s.name, m.role, u.email from public.studio_members m join public.studios s on s.id=m.studio_id join auth.users u on u.id=m.user_id order by s.name, m.role;
