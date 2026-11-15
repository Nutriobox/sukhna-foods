-- Run once in Supabase → SQL Editor.
-- Queue of production day submissions the PACT worker drains into Job + PMR vouchers.
-- Mirrors the dispatch_jobs pattern (one row per submitted production day/group).

create table if not exists public.production_jobs (
  id              bigint generated always as identity primary key,
  production_date date        not null,
  group_name      text,
  created_by      text,
  -- The expanded voucher plan: { group, jobs:[...], pmrs:[...] } from buildVouchers().
  payload         jsonb       not null,
  -- queued -> processing -> posted | partial | error
  status          text        not null default 'queued',
  -- Written back by the worker: { jobs:[{bomCode,docName,jobNo}], pmrs:[{batchNo,bomCode,pmrNo}] }
  result          jsonb,
  note            text,
  -- idempotency: a hash of (production_date + bom codes + batches) so the same day
  -- isn't queued/posted twice unless forced.
  dedupe_key      text        unique,
  forced          boolean     not null default false,
  attempts        int         not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists production_jobs_status_idx on public.production_jobs(status);
create index if not exists production_jobs_date_idx   on public.production_jobs(production_date);

-- keep updated_at fresh
create or replace function public.touch_production_jobs() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;

drop trigger if exists production_jobs_touch on public.production_jobs;
create trigger production_jobs_touch before update on public.production_jobs
  for each row execute function public.touch_production_jobs();

-- The app reaches these only through the API routes (service key, server-side),
-- same as dispatch_jobs, so RLS stays on with no public policies.
alter table public.production_jobs enable row level security;
