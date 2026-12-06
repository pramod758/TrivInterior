create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'customer' check (role in ('customer', 'staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  location text,
  status text not null default 'Consultation'
    check (status in ('Consultation', 'Design', 'Approval', 'Procurement', 'Execution', 'Completed')),
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);

create index if not exists projects_customer_id_idx on public.projects (customer_id);
create index if not exists case_messages_project_created_idx on public.case_messages (project_id, created_at);

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'staff'
  );
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

create or replace function public.set_project_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update on auth.users
for each row execute function public.handle_new_auth_user();

drop trigger if exists projects_updated_at on public.projects;
create trigger projects_updated_at
before update on public.projects
for each row execute function public.set_project_updated_at();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.case_messages enable row level security;

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert on public.case_messages to authenticated;

drop policy if exists "Users read own profile and staff read all profiles" on public.profiles;
create policy "Users read own profile and staff read all profiles"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "Customers and staff read assigned projects" on public.projects;
create policy "Customers and staff read assigned projects"
on public.projects for select to authenticated
using (customer_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "Staff create projects" on public.projects;
create policy "Staff create projects"
on public.projects for insert to authenticated
with check ((select public.is_staff()));

drop policy if exists "Staff update projects" on public.projects;
create policy "Staff update projects"
on public.projects for update to authenticated
using ((select public.is_staff()))
with check ((select public.is_staff()));

drop policy if exists "Staff delete projects" on public.projects;
create policy "Staff delete projects"
on public.projects for delete to authenticated
using ((select public.is_staff()));

drop policy if exists "Project participants read messages" on public.case_messages;
create policy "Project participants read messages"
on public.case_messages for select to authenticated
using (
  (select public.is_staff())
  or exists (
    select 1
    from public.projects
    where projects.id = case_messages.project_id
      and projects.customer_id = (select auth.uid())
  )
);

drop policy if exists "Project participants send messages" on public.case_messages;
create policy "Project participants send messages"
on public.case_messages for insert to authenticated
with check (
  author_id = (select auth.uid())
  and (
    (select public.is_staff())
    or exists (
      select 1
      from public.projects
      where projects.id = case_messages.project_id
        and projects.customer_id = (select auth.uid())
    )
  )
);
