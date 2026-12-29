-- Job photos and documents, copied to Google Drive (2026-12-28). The weekly
-- backup only holds the list of them. One row per file already in Drive, so
-- each is sent once, and a restore knows where every file goes.
create table if not exists file_copies (
  bucket text not null,
  path text not null,
  drive_id text not null,
  size_bytes bigint not null default 0,
  copied_at timestamptz not null default now(),
  primary key (bucket, path)
);
alter table file_copies enable row level security;

-- Files worth keeping: not the backups themselves (they have their own
-- copy), and not the small versions of photos, which are made on demand.
create or replace function public.files_to_copy(p_limit integer)
returns table (bucket text, path text, size_bytes bigint, mime_type text)
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select o.bucket_id::text, o.name::text, coalesce((o.metadata ->> 'size')::bigint, 0), o.metadata ->> 'mimetype'
    from storage.objects o
   where o.bucket_id <> 'backups' and o.name not like 'sized/%' and o.metadata is not null
     and not exists (select 1 from public.file_copies c where c.bucket = o.bucket_id and c.path = o.name)
   order by o.created_at desc
   limit least(p_limit, 1000);
$$;

create or replace function public.file_copy_totals()
returns table (files bigint, bytes bigint, waiting bigint, waiting_bytes bigint)
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select count(*), coalesce(sum(f.size), 0)::bigint,
         count(*) filter (where not f.copied), coalesce(sum(f.size) filter (where not f.copied), 0)::bigint
    from (select coalesce((o.metadata ->> 'size')::bigint, 0) as size,
                 exists (select 1 from public.file_copies c where c.bucket = o.bucket_id and c.path = o.name) as copied
            from storage.objects o
           where o.bucket_id <> 'backups' and o.name not like 'sized/%' and o.metadata is not null) f;
$$;

revoke all on function public.files_to_copy(integer) from public, anon, authenticated;
revoke all on function public.file_copy_totals() from public, anon, authenticated;
grant execute on function public.files_to_copy(integer) to service_role;
grant execute on function public.file_copy_totals() to service_role;
