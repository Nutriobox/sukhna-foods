-- Run once in Supabase → SQL Editor.
-- One row holding the Stock Issue validation rules for EVERY device: the master app writes it,
-- the scanning handsets read it. Before this, each device kept its own copy in app preferences,
-- so turning FIFO off on the admin phone never reached the floor.
--
-- Deliberately a single fixed row (id = 1) rather than per-device settings: these are company
-- rules, and an operator must not be able to relax them on their own handset.

create table if not exists public.stock_validation_config (
  id                smallint     primary key default 1,
  master_on         boolean      not null default true,
  enforce_fifo      boolean      not null default true,
  block_near_expiry boolean      not null default true,
  near_expiry_days  int          not null default 1,
  updated_by        text,
  updated_at        timestamptz  not null default now(),
  constraint stock_validation_config_single_row check (id = 1)
);

-- Seed the row so a GET before the first save still returns the defaults.
insert into public.stock_validation_config (id) values (1)
on conflict (id) do nothing;
