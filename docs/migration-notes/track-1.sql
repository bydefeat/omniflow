-- Track 1 (workflow engine v2) data migration for an existing database.
-- Order: run PHASE A, then apply the schema (drizzle-kit generate/migrate or push), then run PHASE B.
-- Each phase is one transaction. Fresh databases need none of this: push + seed is enough.

-- =========================================================================================
-- PHASE A — before the schema change
-- =========================================================================================
begin;

create schema if not exists track1_legacy;

create table track1_legacy.steps as
  select id, request_type_id, step_order, approver_type::text as approver_type, approver_role
  from approval_steps;

create table track1_legacy.waiting_roles as
  select id, request_id, step_order, step_name, approver_role, due_at, created_at
  from approvals
  where result = 'WAITING' and approver_role is not null;

alter type request_status rename value 'PENDING' to 'IN_REVIEW';
alter type request_status rename value 'NEEDS_INFO' to 'RETURNED';
alter type request_status add value if not exists 'COMPLETED';
alter type approval_result add value if not exists 'ESCALATED';

alter table approvals drop constraint if exists approvals_single_assignee;
drop index if exists approvals_one_waiting_per_request;
alter table requests drop constraint if exists requests_snapshot_after_submit;

commit;

-- =========================================================================================
-- (apply the Track 1 schema here)
-- =========================================================================================

-- =========================================================================================
-- PHASE B — after the schema change
-- =========================================================================================
begin;

insert into approval_step_assignees (id, step_id, sort_order, kind, role, user_id, required)
select uuidv7(), s.id, 0, s.approver_type::assignee_kind, s.approver_role, null, false
from track1_legacy.steps s
join approval_steps a on a.id = s.id;

update approval_steps a
set mode = case when s.approver_type = 'ROLE' then 'ANY'::step_mode else 'ONE'::step_mode end
from track1_legacy.steps s
where s.id = a.id;

update requests set round = 1 where status <> 'DRAFT' and round = 0;
update requests set round = greatest(round, coalesce((select max(revision) + 1 from request_revisions r where r.request_id = requests.id), 1))
where status <> 'DRAFT';

update requests
set snapshot = jsonb_set(
  snapshot,
  '{steps}',
  coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'stepOrder', (st ->> 'stepOrder')::int,
        'name', st ->> 'name',
        'mode', case when st ->> 'approverType' = 'ROLE' then 'ANY' else 'ONE' end,
        'quorum', null,
        'assignees', jsonb_build_array(jsonb_build_object(
          'kind', st ->> 'approverType',
          'role', st -> 'approverRole',
          'userId', null,
          'required', false)),
        'condition', null,
        'returnTarget', 'REQUESTER',
        'resumeFrom', 'FIRST_STEP',
        'requiresSignature', false,
        'signerTitle', null,
        'slaHours', null,
        'escalateAfterHours', null)
      order by (st ->> 'stepOrder')::int)
    from jsonb_array_elements(snapshot -> 'steps') st), '[]'::jsonb))
  || jsonb_build_object('route', '[]'::jsonb, 'allowOverBudget', false, 'requiresRequesterSignature', false)
where snapshot is not null and not (snapshot ? 'route');

insert into step_instances (id, request_id, round, step_order, name, status, config, activated_at)
select uuidv7(), a.request_id, r.round, a.step_order, a.step_name, 'ACTIVE',
  coalesce(
    (select st || jsonb_build_object('applies', true, 'reason', null, 'origin', 'CONFIG', 'candidates', '[]'::jsonb)
     from jsonb_array_elements(r.snapshot -> 'steps') st where (st ->> 'stepOrder')::int = a.step_order),
    jsonb_build_object('stepOrder', a.step_order, 'name', a.step_name, 'mode', 'ANY', 'quorum', null,
      'assignees', '[]'::jsonb, 'condition', null, 'returnTarget', 'REQUESTER', 'resumeFrom', 'FIRST_STEP',
      'requiresSignature', false, 'signerTitle', null, 'slaHours', null, 'escalateAfterHours', null,
      'applies', true, 'reason', null, 'origin', 'CONFIG', 'candidates', '[]'::jsonb)),
  min(a.created_at)
from approvals a
join requests r on r.id = a.request_id
where a.result = 'WAITING' and r.status = 'IN_REVIEW'
group by a.request_id, r.round, r.snapshot, a.step_order, a.step_name;

update approvals a
set step_instance_id = si.id, round = si.round
from step_instances si
where si.request_id = a.request_id and si.step_order = a.step_order and a.result = 'WAITING';

insert into approvals (id, request_id, step_instance_id, round, step_order, step_name, approver_id, required, result, due_at, created_at, updated_at)
select uuidv7(), w.request_id, si.id, si.round, w.step_order, w.step_name, u.id, false, 'WAITING', w.due_at, w.created_at, now()
from track1_legacy.waiting_roles w
join step_instances si on si.request_id = w.request_id and si.step_order = w.step_order
join "user" u on u.banned is not true
  and w.approver_role = any (string_to_array(replace(coalesce(u.role, ''), ' ', ''), ','))
join requests r on r.id = w.request_id and r.requester_id <> u.id;

delete from approvals where id in (select id from track1_legacy.waiting_roles);

update request_revisions set return_reason = (
  select a.comment from approvals a
  where a.request_id = request_revisions.request_id and a.result = 'RETURNED'
  order by a.decided_at desc limit 1
) where return_reason is null;

drop schema track1_legacy cascade;

commit;

-- Notes
-- * Historic decided approvals keep step_instance_id = null and are shown as "Lịch sử trước khi nâng cấp quy trình".
-- * Old request_revisions rows were snapshots taken at return time; new rows are written at every submit (revision = round).
-- * departments.head_id starts empty: set department heads in Quản trị > Phòng ban before using DEPARTMENT_HEAD steps.
-- * approval_limits starts empty, which disables limit checks until an admin adds the first row.
