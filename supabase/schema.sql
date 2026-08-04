create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default 'Guest',
  active_persona text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.profiles enable row level security;

create or replace function public.set_current_timestamp_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;

create trigger set_profiles_updated_at
before update on public.profiles
for each row
execute function public.set_current_timestamp_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, ''), '@', 1),
      'Guest'
    )
  )
  on conflict (id) do update
  set
    email = excluded.email,
    name = coalesce(nullif(public.profiles.name, ''), excluded.name);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

insert into public.profiles (id, email, name)
select
  users.id,
  coalesce(users.email, ''),
  coalesce(
    nullif(trim(users.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(users.email, ''), '@', 1),
    'Guest'
  )
from auth.users as users
on conflict (id) do update
set
  email = excluded.email,
  name = coalesce(nullif(public.profiles.name, ''), excluded.name);

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles
for insert
to authenticated
with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create table if not exists public.billing_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  entitlement_id text not null,
  access_level text not null default 'inactive' check (access_level in ('inactive', 'trial', 'active')),
  is_active boolean not null default false,
  trial_active boolean not null default false,
  will_renew boolean not null default false,
  product_identifier text,
  store text,
  period_type text,
  expires_at timestamptz,
  trial_ends_at timestamptz,
  latest_purchase_at timestamptz,
  original_purchase_at timestamptz,
  revenuecat_original_app_user_id text,
  -- Web billing providers. PayPlus takes all new web signups; the stripe_*
  -- columns remain only to service any pre-existing Stripe subscribers.
  payplus_recurring_uid text,
  payplus_customer_uid text,
  stripe_customer_id text,
  stripe_subscription_id text,
  sync_source text not null default 'app' check (
    sync_source in (
      'app', 'webhook', 'manual', 'app_cancel', 'app_resume', 'trial_charge', 'renewal_charge'
    )
  ),
  sync_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists billing_subscriptions_payplus_recurring_uid_idx
  on public.billing_subscriptions (payplus_recurring_uid);

alter table public.billing_subscriptions enable row level security;

drop trigger if exists set_billing_subscriptions_updated_at on public.billing_subscriptions;

create trigger set_billing_subscriptions_updated_at
before update on public.billing_subscriptions
for each row
execute function public.set_current_timestamp_updated_at();

drop policy if exists "billing_subscriptions_select_own" on public.billing_subscriptions;
create policy "billing_subscriptions_select_own"
on public.billing_subscriptions
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "billing_subscriptions_insert_own" on public.billing_subscriptions;
drop policy if exists "billing_subscriptions_update_own" on public.billing_subscriptions;

create table if not exists public.revenuecat_webhook_events (
  event_id text primary key,
  app_user_id text,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default timezone('utc', now()),
  processed_at timestamptz
);

alter table public.revenuecat_webhook_events enable row level security;

create index if not exists revenuecat_webhook_events_app_user_id_idx
on public.revenuecat_webhook_events (app_user_id, received_at desc);

create table if not exists public.web_onboarding_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current_step integer not null default 1 check (current_step >= 1 and current_step <= 20),
  primary_pain text,
  loss_count_band text,
  typed_opener text not null default '',
  goal text,
  silence_style text,
  overthinking_level text,
  texting_style text,
  selected_plan text check (selected_plan in ('monthly', 'yearly')),
  auth_provider text check (auth_provider in ('google', 'apple')),
  answers jsonb not null default '{}'::jsonb,
  completed_funnel boolean not null default false,
  completed_payment_flow boolean not null default false,
  is_subscribed boolean not null default false,
  reached_auth_at timestamptz,
  reached_paywall_at timestamptz,
  store_redirected_at timestamptz,
  last_store_target text check (last_store_target in ('ios', 'android', 'desktop')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.web_onboarding_profiles enable row level security;

drop trigger if exists set_web_onboarding_profiles_updated_at on public.web_onboarding_profiles;

create trigger set_web_onboarding_profiles_updated_at
before update on public.web_onboarding_profiles
for each row
execute function public.set_current_timestamp_updated_at();

drop policy if exists "web_onboarding_profiles_select_own" on public.web_onboarding_profiles;
create policy "web_onboarding_profiles_select_own"
on public.web_onboarding_profiles
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "web_onboarding_profiles_insert_own" on public.web_onboarding_profiles;
create policy "web_onboarding_profiles_insert_own"
on public.web_onboarding_profiles
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "web_onboarding_profiles_update_own" on public.web_onboarding_profiles;
create policy "web_onboarding_profiles_update_own"
on public.web_onboarding_profiles
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "web_onboarding_profiles_delete_own" on public.web_onboarding_profiles;
create policy "web_onboarding_profiles_delete_own"
on public.web_onboarding_profiles
for delete
to authenticated
using (auth.uid() = user_id);

create extension if not exists pgcrypto;

create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New Chat',
  source text not null default 'manual' check (source in ('manual', 'screenshot')),
  active_persona text,
  last_message_preview text,
  last_message_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.chat_threads enable row level security;

drop trigger if exists set_chat_threads_updated_at on public.chat_threads;

create trigger set_chat_threads_updated_at
before update on public.chat_threads
for each row
execute function public.set_current_timestamp_updated_at();

create index if not exists chat_threads_user_id_updated_at_idx
on public.chat_threads (user_id, updated_at desc);

drop policy if exists "chat_threads_select_own" on public.chat_threads;
create policy "chat_threads_select_own"
on public.chat_threads
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "chat_threads_insert_own" on public.chat_threads;
create policy "chat_threads_insert_own"
on public.chat_threads
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "chat_threads_update_own" on public.chat_threads;
create policy "chat_threads_update_own"
on public.chat_threads
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "chat_threads_delete_own" on public.chat_threads;
create policy "chat_threads_delete_own"
on public.chat_threads
for delete
to authenticated
using (auth.uid() = user_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('assistant', 'user')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  persona_label text,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.chat_messages
add column if not exists persona_label text;

alter table public.chat_messages enable row level security;

create index if not exists chat_messages_thread_id_created_at_idx
on public.chat_messages (thread_id, created_at);

drop policy if exists "chat_messages_select_own" on public.chat_messages;
create policy "chat_messages_select_own"
on public.chat_messages
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
on public.chat_messages
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.chat_threads
    where public.chat_threads.id = thread_id
      and public.chat_threads.user_id = auth.uid()
  )
);

drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
on public.chat_messages
for delete
to authenticated
using (auth.uid() = user_id);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'chat-screenshots',
  'chat-screenshots',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_screenshots_select_own" on storage.objects;
create policy "chat_screenshots_select_own"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'chat-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "chat_screenshots_insert_own" on storage.objects;
create policy "chat_screenshots_insert_own"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'chat-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "chat_screenshots_update_own" on storage.objects;
create policy "chat_screenshots_update_own"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'chat-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'chat-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "chat_screenshots_delete_own" on storage.objects;
create policy "chat_screenshots_delete_own"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'chat-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create table if not exists public.roster_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  score integer not null check (score >= 0 and score <= 100),
  trend text not null,
  archetype text not null,
  summary text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.roster_runs enable row level security;

drop trigger if exists set_roster_runs_updated_at on public.roster_runs;

create trigger set_roster_runs_updated_at
before update on public.roster_runs
for each row
execute function public.set_current_timestamp_updated_at();

create index if not exists roster_runs_user_id_updated_at_idx
on public.roster_runs (user_id, updated_at desc);

drop policy if exists "roster_runs_select_own" on public.roster_runs;
create policy "roster_runs_select_own"
on public.roster_runs
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "roster_runs_insert_own" on public.roster_runs;
create policy "roster_runs_insert_own"
on public.roster_runs
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "roster_runs_update_own" on public.roster_runs;
create policy "roster_runs_update_own"
on public.roster_runs
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "roster_runs_delete_own" on public.roster_runs;
create policy "roster_runs_delete_own"
on public.roster_runs
for delete
to authenticated
using (auth.uid() = user_id);

create table if not exists public.roster_people (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.roster_runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_index integer not null default 0,
  name text not null,
  insight text not null,
  screenshot_path text not null,
  screenshot_file_name text not null,
  screenshot_mime_type text not null,
  screenshot_width integer,
  screenshot_height integer,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.roster_people enable row level security;

create index if not exists roster_people_run_id_order_index_idx
on public.roster_people (run_id, order_index);

drop policy if exists "roster_people_select_own" on public.roster_people;
create policy "roster_people_select_own"
on public.roster_people
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "roster_people_insert_own" on public.roster_people;
create policy "roster_people_insert_own"
on public.roster_people
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.roster_runs
    where public.roster_runs.id = run_id
      and public.roster_runs.user_id = auth.uid()
  )
);

drop policy if exists "roster_people_update_own" on public.roster_people;
create policy "roster_people_update_own"
on public.roster_people
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "roster_people_delete_own" on public.roster_people;
create policy "roster_people_delete_own"
on public.roster_people
for delete
to authenticated
using (auth.uid() = user_id);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'roster-screenshots',
  'roster-screenshots',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "roster_screenshots_select_own" on storage.objects;
create policy "roster_screenshots_select_own"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'roster-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "roster_screenshots_insert_own" on storage.objects;
create policy "roster_screenshots_insert_own"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'roster-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "roster_screenshots_update_own" on storage.objects;
create policy "roster_screenshots_update_own"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'roster-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'roster-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "roster_screenshots_delete_own" on storage.objects;
create policy "roster_screenshots_delete_own"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'roster-screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);
