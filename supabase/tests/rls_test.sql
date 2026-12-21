-- Run after the stub, the migration and the seed. Every check prints PASS or raises.
\set ON_ERROR_STOP on
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001','pup@x.test','{"name":"Pat Pup","business":"Pat''s Cafe","business_type":"hosp"}'),
 ('00000000-0000-0000-0000-000000000002','herder@x.test','{"name":"Hana Herder"}'),
 ('00000000-0000-0000-0000-000000000003','admin@x.test','{"name":"Admin"}'),
 ('00000000-0000-0000-0000-000000000004','nosub@x.test','{}');
update public.subscriptions set tier=1,status='active' where user_id='00000000-0000-0000-0000-000000000001';
update public.subscriptions set tier=2,status='trialing' where user_id='00000000-0000-0000-0000-000000000002';
update public.profiles set role='admin' where id='00000000-0000-0000-0000-000000000003';

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as
 $$ begin if not c then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create function pg_temp.as_user(u text) returns void language plpgsql as
 $$ begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;

-- profile created from sign-up details
select pg_temp.ok((select business_type from public.profiles where id='00000000-0000-0000-0000-000000000001')='hosp','sign-up creates profile');

-- Pup
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*) from public.resources)=12,'Pup reads only 12 Pup resources');
select pg_temp.ok((select count(*) from public.resource_catalog)=32,'Pup sees all 32 in the catalogue preview');
select pg_temp.ok((select count(*) from public.courses)=6,'Pup sees 6 courses');
select pg_temp.ok((select count(*) from public.lessons where course_id='pixel')=0,'Pup cannot read Top Dog lessons');
select pg_temp.ok((public.guide_quota()->>'allowance')::int=0,'Pup has no Guide allowance');
do $$ begin insert into public.guide_requests(type,business,want) values('x','y','z'); raise exception 'FAIL: Pup inserted a request';
 exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: Pup Guide request refused'; end $$;
do $$ begin update public.profiles set role='admin' where id=auth.uid(); raise exception 'FAIL: role changed';
 exception when insufficient_privilege then raise notice 'PASS: member cannot make themselves admin'; end $$;
do $$ begin update public.subscriptions set tier=3; raise exception 'FAIL: tier changed';
 exception when insufficient_privilege then raise notice 'PASS: member cannot change their own tier'; end $$;
update public.profiles set name='Pat P' where id=auth.uid();
select pg_temp.ok((select name from public.profiles where id=auth.uid())='Pat P','member edits own name');
select pg_temp.ok((select count(*) from public.profiles)=1,'member sees only own profile');
update public.member_state set saved='["gbp"]' where user_id=auth.uid();
select pg_temp.ok((select count(*) from public.member_state)=1,'member sees only own state');
reset role;

-- Herder (trialing counts as active)
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.ok((select count(*) from public.resources)=23,'Herder reads 23 resources');
select pg_temp.ok((select count(*) from public.courses)=13,'Herder sees 13 courses');
insert into public.guide_requests(type,business,want,status,reply,user_id) values('Rewrite my website homepage','Hana Co','Say we are fast','done','spoofed','00000000-0000-0000-0000-000000000001');
insert into public.guide_requests(type,business,want) values('Build me a marketing plan','Hana Co','Help');
select pg_temp.ok((select count(*) from public.guide_requests where status='new' and reply='' and user_id=auth.uid())=2,'trigger overrides spoofed status, reply and owner');
do $$ begin insert into public.guide_requests(type,business,want) values('x','y','z'); raise exception 'FAIL: third request allowed';
 exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: Herder third request this month refused'; end $$;
update public.guide_requests set status='done';
select pg_temp.ok((select count(*) from public.guide_requests where status='done')=0,'member cannot change request status');
select pg_temp.ok((select count(*) from public.member_state)=1 and (select saved from public.member_state)='[]','Herder cannot see Pup''s state');
reset role;

-- No subscription
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.ok((select count(*) from public.resources)=0,'unpaid account reads no resources');
reset role;

-- Admin
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.ok((select count(*) from public.resources)=32,'admin reads everything');
select pg_temp.ok((select count(*) from public.guide_requests)=2,'admin sees every request');
update public.guide_requests set status='done', reply='Here is your plan' where business='Hana Co' and type like 'Build%';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.ok((select reply from public.guide_requests where type like 'Build%')='Here is your plan','member sees the admin reply');
reset role;
-- Free trial is Herder only: a trial switched to Top Dog stays at Herder until paid
insert into auth.users (id,email) values ('00000000-0000-0000-0000-000000000005','swap@x.test');
update public.subscriptions set tier=3,status='trialing' where user_id='00000000-0000-0000-0000-000000000005';
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.ok(public.current_tier()=2 and (select count(*) from public.resources)=23,'Top Dog on trial gets Herder access only');
reset role;
update public.subscriptions set status='active' where user_id='00000000-0000-0000-0000-000000000005';
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.ok(public.current_tier()=3 and (select count(*) from public.resources)=32,'Top Dog unlocks once paid');
reset role;
-- Admin centre: only the admin manages content; hidden items vanish for members
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin insert into public.resources(id,title,category,format,tier,time_label,summary,steps) values('x','x','x','x',1,'1 hr','x','["a"]');
 raise exception 'FAIL: member added a resource';
 exception when insufficient_privilege then raise notice 'PASS: member cannot add content'; end $$;
update public.resources set title='hacked';
select pg_temp.ok((select count(*) from public.resources where title='hacked')=0,'member cannot edit content');
delete from public.courses;
reset role;
select pg_temp.ok((select count(*) from public.courses)=16,'member cannot delete courses');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
insert into public.resources(id,title,category,format,tier,time_label,summary,steps) values('n-tiktok','TikTok starter kit','Social media','Playbook',1,'3 hrs','Post five videos.','["Set up","Post"]');
update public.resources set hidden=true where id='homepage';
insert into public.courses(id,section,tier,title,summary) values('n-gbp','web',1,'GBP posts','Post updates.');
insert into public.lessons(course_id,idx,title,minutes,steps) values('n-gbp',0,'First post',10,'["Open"]');
update public.courses set hidden=true where id='mbs-setup';
select pg_temp.ok((select count(*) from public.resources)=33 and (select count(*) from public.courses)=17,'admin adds content and still sees hidden items');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*) from public.resources)=12,'Pup sees the new resource but not the hidden one');
select pg_temp.ok(not exists(select 1 from public.resource_catalog where id='homepage') and (select count(*) from public.resource_catalog)=32,'hidden resource leaves the catalogue');
select pg_temp.ok(not exists(select 1 from public.courses where id='mbs-setup') and not exists(select 1 from public.lessons where course_id='mbs-setup'),'hidden course and its lessons are gone for members');
select pg_temp.ok((select count(*) from public.lessons where course_id='n-gbp')=1,'member sees the new course''s lessons');
reset role;
-- Resource files: the admin attaches them; locked previews only say a download exists
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
update public.resources set file_path='rhythm/calendar.pdf', file_name='calendar.pdf', file_type='application/pdf', file_size=1024 where id='rhythm';
update public.resources set file_link='https://example.com/template' where id='year-plan';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.ok((select file_name from public.resources where id='rhythm')='calendar.pdf','Pup sees the file on an unlocked resource');
select pg_temp.ok(not exists(select 1 from public.resources where id='year-plan') and (select has_download from public.resource_catalog where id='year-plan'),'locked resource only shows that a download exists');
update public.resources set file_path='evil' where id='rhythm';
reset role;
select pg_temp.ok((select file_path from public.resources where id='rhythm')='rhythm/calendar.pdf','member cannot change a file');
do $$ begin update public.resources set file_link='http://not-secure' where id='rhythm'; raise exception 'FAIL: http link allowed';
 exception when check_violation then raise notice 'PASS: file links must be https'; end $$;
select 'ALL RLS TESTS PASSED';
