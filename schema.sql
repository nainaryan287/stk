-- STK phase 1. Run once in Supabase > SQL Editor.
create table public.activities (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 80),
  emoji text, category text, unit text,
  rules jsonb not null, -- [{from,mode,target,days}] keeps historical rules
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create table public.logs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  activity_id uuid not null,
  day date not null,
  value numeric not null default 1 check (value >= 0),
  kind text not null default 'log' check (kind in ('log','skip')),
  created_at timestamptz not null default now(),
  foreign key (activity_id, user_id) references public.activities (id, user_id) on delete cascade
);
create index on public.logs (user_id, activity_id, day);
create table public.audit (
  id bigint generated always as identity primary key,
  user_id uuid not null, table_name text, action text, row_data jsonb,
  at timestamptz not null default now()
);
alter table public.activities enable row level security;
alter table public.logs enable row level security;
alter table public.audit enable row level security;
create policy own on public.activities for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on public.logs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_read on public.audit for select to authenticated using (user_id = auth.uid());
create function public.stk_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  insert into audit (user_id, table_name, action, row_data) values (r.user_id, tg_table_name, tg_op, to_jsonb(r));
  return r;
end $$;
create trigger a after insert or update or delete on public.activities for each row execute function public.stk_audit();
create trigger l after insert or update or delete on public.logs for each row execute function public.stk_audit();
grant select, insert, update, delete on public.activities, public.logs to authenticated;
grant select on public.audit to authenticated;
