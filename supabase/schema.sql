-- Maika admin storage. Run this once in Supabase: SQL Editor > New query > paste > Run.
-- Everything (orders, products, coupons, delivery settings, team logins) lives in this one table.
create table if not exists public.maika_store (
  collection text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

create index if not exists maika_store_delivery on public.maika_store ((data->>'deliveryDate')) where collection = 'orders';
create index if not exists maika_store_coupon on public.maika_store ((data->>'coupon')) where collection = 'orders';

-- Only the website's server (service key) may read or write. The public anon key gets nothing.
alter table public.maika_store enable row level security;
revoke all on public.maika_store from anon, authenticated;
