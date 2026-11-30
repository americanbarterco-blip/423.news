CREATE OR REPLACE FUNCTION public.news_push_subscribe(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_topics text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE t text[];
BEGIN
  SELECT coalesce(array_agg(DISTINCT topic.value), '{}'::text[]) INTO t
  FROM unnest(coalesce(p_topics, '{}'::text[])) AS topic(value)
  WHERE topic.value IN ('breaking', 'claudia', 'weather')
     OR topic.value IN ('wx:all','wx:Chattanooga','wx:Cleveland','wx:Athens','wx:Knoxville','wx:Morristown','wx:Johnson City','wx:Kingsport','wx:Bristol')
     OR topic.value ~ '^utility:(all|bradley|polk|hamilton|mcminn|meigs|rhea|grundy|marion)$';
  IF coalesce(cardinality(t), 0) = 0 THEN t := ARRAY['breaking']; END IF;
  INSERT INTO public.news_push_subs (endpoint, p256dh, auth, topics)
  VALUES (p_endpoint, p_p256dh, p_auth, t)
  ON CONFLICT (endpoint) DO UPDATE
    SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, topics = EXCLUDED.topics;
END
$function$;

DO $schedule$
DECLARE existing_job record;
BEGIN
  FOR existing_job IN SELECT jobid FROM cron.job WHERE jobname = '423-news-utility-alerts'
  LOOP
    PERFORM cron.unschedule(existing_job.jobid);
  END LOOP;
  PERFORM cron.schedule(
    '423-news-utility-alerts',
    '*/5 * * * *',
    $job$
      SELECT net.http_post(
        url := 'https://kdiwehqtezlhecxsoysj.supabase.co/functions/v1/utility-alerts',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-push-secret', (SELECT v FROM public.news_push_config WHERE k = 'shared_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
      );
    $job$
  );
END
$schedule$;
