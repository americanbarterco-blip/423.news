-- Private, authenticated newsroom intake for Claudia multimedia sources.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('claudia-story-intake','claudia-story-intake',false,26214400,array[
'application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
'application/msword','text/plain','text/markdown','text/csv','text/html','application/json','application/xml','text/xml','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/rtf','text/rtf','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation',
'image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/tiff','image/svg+xml',
'audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/aac','audio/ogg','audio/flac',
'video/mp4','video/webm','video/quicktime'
])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.claudia_story_intake (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid null references public.claudia_workspace_conversations(id) on delete set null,
 intake_kind text not null check (intake_kind in ('url','file')),
 source_url text null check (source_url is null or source_url ~ '^https://'),
 original_name text null check (original_name is null or char_length(original_name)<=255),
 media_type text null check (media_type is null or char_length(media_type)<=160),
 size_bytes bigint null check (size_bytes is null or size_bytes between 0 and 26214400),
 sha256 text null check (sha256 is null or char_length(sha256)=64),
 bucket text null check (bucket is null or bucket='claudia-story-intake'),
 object_path text null,
 status text not null default 'queued' check (status in ('uploading','queued','extracting','researching','needs_review','ready','published','failed')),
 lead_id uuid null references public.claudia_story_leads(id) on delete set null,
 extracted_title text null check (extracted_title is null or char_length(extracted_title)<=300),
 processed_at timestamptz null,
 extracted_text text not null default '' check (char_length(extracted_text)<=100000),
 processing_notes text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((intake_kind='url' and source_url is not null and object_path is null) or (intake_kind='file' and source_url is null and object_path is not null))
);
alter table public.claudia_story_intake enable row level security;
alter table public.claudia_story_intake force row level security;
revoke all on public.claudia_story_intake from anon,authenticated;
grant all on public.claudia_story_intake to service_role;
create index if not exists claudia_story_intake_lead on public.claudia_story_intake(lead_id);
create index if not exists claudia_story_intake_status_time on public.claudia_story_intake(status,created_at desc);
create index if not exists claudia_story_intake_conversation on public.claudia_story_intake(conversation_id,created_at desc);
