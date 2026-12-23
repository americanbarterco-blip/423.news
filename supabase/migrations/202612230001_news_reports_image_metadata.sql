-- Keep the public Live Wire row in sync with the approved original image
-- stored on the corresponding published news_posts article.
alter table public.news_reports
  add column if not exists image_url text,
  add column if not exists image_source text,
  add column if not exists image_credit text,
  add column if not exists image_alt text;

comment on column public.news_reports.image_url is 'Approved original image URL mirrored from the linked Claudia news_posts article.';
comment on column public.news_reports.image_source is 'Publisher page or original source URL for the approved report image.';
comment on column public.news_reports.image_credit is 'Photographer or publisher credit for the approved report image.';
comment on column public.news_reports.image_alt is 'Descriptive alt text for the approved report image.';
