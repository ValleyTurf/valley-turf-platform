-- Documents for the books (Ryan, 2026-12-24): QuickBooks reports, bank
-- statements, tax forms. Kept in a private bucket: files only open through
-- a short-lived link made for someone with access to Financials.
insert into storage.buckets (id, name, public)
values ('books-documents', 'books-documents', false)
on conflict (id) do nothing;

create table if not exists books_documents (
  id uuid primary key default gen_random_uuid(),
  year integer not null,
  name text not null,
  path text not null unique,
  size_bytes bigint not null default 0,
  uploaded_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists books_documents_year_idx on books_documents (year);
alter table books_documents enable row level security;
