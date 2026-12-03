-- Public referral link stats for the website's /stats page.
-- Reads the existing public.tracking_link_stats view (code, label, active, share_url, play_url,
-- installs_android, installs_ios, signups_android, signups_ios, created_at).
-- Run once in the SQL Editor of the same Supabase project.
--
-- The view itself stays closed to the publishable key. This function runs as its owner
-- (security definer) and returns only the per-link counts listed below - no user-level data -
-- so it is safe for anyone, signed in or not, to call.
begin;

create or replace function public.minzo_tracking_link_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'generated_at', now(),
    'links', coalesce(jsonb_agg(jsonb_build_object(
      'code', s.code,
      'label', btrim(coalesce(s.label, s.code)),
      'active', s.active,
      'share_url', s.share_url,
      'play_url', s.play_url,
      'installs_android', coalesce(s.installs_android, 0),
      'installs_ios', coalesce(s.installs_ios, 0),
      'signups_android', coalesce(s.signups_android, 0),
      'signups_ios', coalesce(s.signups_ios, 0),
      'created_at', s.created_at
    ) order by s.created_at), '[]'::jsonb)
  )
  from public.tracking_link_stats s;
$$;
revoke all on function public.minzo_tracking_link_stats() from public;
grant execute on function public.minzo_tracking_link_stats() to anon, authenticated;

commit;
