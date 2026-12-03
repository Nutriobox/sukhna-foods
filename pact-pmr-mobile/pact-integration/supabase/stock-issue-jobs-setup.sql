-- Run once in Supabase → SQL Editor.
-- Queue of Stock Issue Vouchers the PACT worker drains into PACT's "Stock Issue Voucher" screen.
-- Separate from production_jobs on purpose: the PMR worker drains production_jobs, so a stock
-- issue there would be processed as a PMR.

create table if not exists public.stock_issue_jobs (
  id              bigint generated always as identity primary key,
  issue_date      date        not null,
  pmr_no          text        not null,
  job_name        text,
  bom_name        text,
  item_group      text        not null,          -- Dry Store / Cold Store (from product master category)
  created_by      text,
  -- { lines:[{materialCode,materialName,batchCode,qty,uom,category,itemGroup}] }
  payload         jsonb       not null,
  -- queued -> processing -> posted | error
  status          text        not null default 'queued',
  -- written back by the worker: { voucherNo }
  result          jsonb,
  note            text,
  -- idempotency: one voucher per PMR + challan
  dedupe_key      text        unique,
  attempts        int         not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists stock_issue_jobs_status_idx on public.stock_issue_jobs(status);
create index if not exists stock_issue_jobs_date_idx   on public.stock_issue_jobs(issue_date);
