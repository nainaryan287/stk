-- Run once in Supabase > SQL Editor (after schema.sql).
create table public.journal (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table public.journal enable row level security;
create policy own on public.journal for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger j after insert or update or delete on public.journal for each row execute function public.stk_audit();
grant select, insert, update, delete on public.journal to authenticated;
