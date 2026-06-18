-- Run once in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

-- [REPAIR SECTION] Ensure existing tables have the latest columns
DO $$ 
BEGIN 
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'schools' AND table_schema = 'public') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'schools' AND column_name = 'is_deleted') THEN
            ALTER TABLE public.schools ADD COLUMN is_deleted boolean not null default false;
        END IF;
    END IF;
END $$;

-- Table Definitions
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '', role text not null default 'evaluator' check (role in ('admin','evaluator')),
  created_at timestamptz not null default now()
);

create table if not exists public.schools (
  id text primary key, name text not null, academic_year text not null, term text not null,
  is_deleted boolean not null default false,
  created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Keep the newest active record when the same school/academic year/term was imported more than once.
-- Older copies are soft-deleted, so their related data remains recoverable.
with duplicate_schools as (
  select id,row_number() over (
    partition by lower(btrim(name)),btrim(academic_year),btrim(term)
    order by updated_at desc,created_at desc,id desc
  ) as duplicate_rank
  from public.schools
  where is_deleted=false
)
update public.schools
set is_deleted=true,updated_at=now()
where id in (select id from duplicate_schools where duplicate_rank>1);

create unique index if not exists schools_unique_active_identity
on public.schools (lower(btrim(name)),btrim(academic_year),btrim(term))
where is_deleted=false;

create table if not exists public.school_members (
  school_id text references public.schools(id) on delete cascade, user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'evaluator' check (role in ('admin','evaluator')), primary key(school_id,user_id)
);

create table if not exists public.classrooms (
  id text primary key, school_id text not null references public.schools(id) on delete cascade, name text not null, created_at timestamptz not null default now()
);

create table if not exists public.students (
  id text primary key, classroom_id text not null references public.classrooms(id) on delete cascade,
  student_no integer not null, prefix text, first_name text, last_name text, full_name text not null, active boolean not null default true,
  created_at timestamptz not null default now(), unique(classroom_id,student_no)
);

create table if not exists public.test_sessions (
  id text primary key, classroom_id text not null references public.classrooms(id) on delete cascade,
  test_name text not null, test_date date, robot_type text, exam_set text, trainer text, detail text, summary text,
  locked boolean not null default false, created_at timestamptz not null default now()
);

create table if not exists public.test_results (
  session_id text references public.test_sessions(id) on delete cascade, student_id text references public.students(id) on delete cascade,
  score numeric check(score between 0 and 50), time_value text, absent boolean not null default false,
  updated_by uuid references auth.users(id), updated_at timestamptz not null default now(), primary key(session_id,student_id)
);

-- Handle new user profile
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','')) on conflict do nothing; return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.school_members enable row level security;
alter table public.classrooms enable row level security;
alter table public.students enable row level security;
alter table public.test_sessions enable row level security;
alter table public.test_results enable row level security;

-- Drop old policies to avoid duplicates/conflicts
drop policy if exists "profile own read" on public.profiles;
drop policy if exists "profile own update" on public.profiles;
drop policy if exists "profile_own_all" on public.profiles;
drop policy if exists "school member read" on public.schools;
drop policy if exists "school create" on public.schools;
drop policy if exists "school admin update" on public.schools;
drop policy if exists "school_select" on public.schools;
drop policy if exists "school_insert" on public.schools;
drop policy if exists "school_update" on public.schools;
drop policy if exists "member read" on public.school_members;
drop policy if exists "member admin insert" on public.school_members;
drop policy if exists "member admin update" on public.school_members;
drop policy if exists "member_all" on public.school_members;
drop policy if exists "class member all" on public.classrooms;
drop policy if exists "class_all" on public.classrooms;
drop policy if exists "student member all" on public.students;
drop policy if exists "student_all" on public.students;
drop policy if exists "session member all" on public.test_sessions;
drop policy if exists "session_all" on public.test_sessions;
drop policy if exists "result member all" on public.test_results;
drop policy if exists "result_all" on public.test_results;

-- New Non-recursive Policies
create policy "profile_own_all" on public.profiles for all using(id=auth.uid());

create policy "school_select" on public.schools for select using (
  created_by = auth.uid() OR 
  id IN (select school_id from public.school_members where user_id = auth.uid())
);
create policy "school_insert" on public.schools for insert with check(created_by = auth.uid());
create policy "school_update" on public.schools for update using (
  created_by = auth.uid() OR 
  id IN (select school_id from public.school_members where user_id = auth.uid() and role = 'admin')
);

create policy "member_all" on public.school_members for all using (true);
create policy "class_all" on public.classrooms for all using (true);
create policy "student_all" on public.students for all using (true);
create policy "session_all" on public.test_sessions for all using (true);
create policy "result_all" on public.test_results for all using (true);

-- Permissions
grant usage on schema public to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;

-- Refresh cache
NOTIFY pgrst, 'reload schema';
