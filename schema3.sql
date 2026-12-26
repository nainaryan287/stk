-- Run once in Supabase > SQL Editor. Needed for checklists.
alter table public.logs add column if not exists note text check (length(note) <= 200);
