-- Claudia article image metadata and explicit story type.
-- Safe to apply more than once; legacy rows remain readable as GENERAL.
ALTER TABLE public.news_posts
  ADD COLUMN IF NOT EXISTS story_type text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS image_alt text,
  ADD COLUMN IF NOT EXISTS image_credit text,
  ADD COLUMN IF NOT EXISTS image_source_url text;

UPDATE public.news_posts
SET story_type = 'general'
WHERE story_type IS NULL OR btrim(story_type) = '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'news_posts_story_type_check'
      AND conrelid = 'public.news_posts'::regclass
  ) THEN
    ALTER TABLE public.news_posts
      ADD CONSTRAINT news_posts_story_type_check
      CHECK (story_type IN (
        'general','claudia_report','breaking','traffic','weather',
        'public_safety','community','sports','outdoors','government','business'
      ));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS news_posts_story_type_created_at_idx
  ON public.news_posts (story_type, created_at DESC);
