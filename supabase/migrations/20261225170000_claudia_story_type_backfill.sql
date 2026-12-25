ALTER TABLE public.news_posts
  DROP CONSTRAINT IF EXISTS news_posts_story_type_check;

ALTER TABLE public.news_posts
  ADD CONSTRAINT news_posts_story_type_check
  CHECK (story_type IN (
    'general','claudia_report','breaking','traffic','weather',
    'public_safety','community','education','sports','outdoors','government','business'
  ));

UPDATE public.news_posts
SET story_type = CASE
  WHEN lower(coalesce(topic,'')) = 'weather' THEN 'weather'
  WHEN lower(coalesce(topic,'')) = 'traffic' THEN 'traffic'
  WHEN lower(coalesce(topic,'')) IN ('public_safety','public-safety') THEN 'public_safety'
  WHEN lower(coalesce(topic,'')) = 'business' THEN 'business'
  WHEN lower(coalesce(section,'')) = 'sports' OR lower(coalesce(topic,'')) = 'sports' THEN 'sports'
  WHEN lower(coalesce(section,'')) = 'outdoors' OR lower(coalesce(topic,'')) = 'outdoors' THEN 'outdoors'
  WHEN lower(coalesce(section,'')) = 'government' OR lower(coalesce(topic,'')) = 'government' THEN 'government'
  WHEN lower(coalesce(section,'')) = 'schools' OR lower(coalesce(topic,'')) = 'education' THEN 'education'
  WHEN lower(coalesce(section,'')) = 'community' OR lower(coalesce(topic,'')) = 'community' THEN 'community'
  ELSE 'general'
END;
