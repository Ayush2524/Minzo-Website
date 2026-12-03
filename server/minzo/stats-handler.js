import { createClient } from '@supabase/supabase-js';
import { HttpError, settings, json, rateLimit, clientIp } from './auth.js';

// Public referral link stats (public.tracking_link_stats) for the /stats page. No sign-in is
// required: the database function returns only per-link counts, and responses are cached briefly
// at the CDN so page views don't each reach Supabase.
const CACHE = 'public, max-age=30, s-maxage=60, stale-while-revalidate=300';
const num = value => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : 0);
const str = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export function shapeLinks(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    code: str(row?.code, 120),
    label: str(row?.label, 120) || str(row?.code, 120),
    active: row?.active !== false,
    share_url: str(row?.share_url),
    play_url: str(row?.play_url),
    installs_android: num(row?.installs_android),
    installs_ios: num(row?.installs_ios),
    signups_android: num(row?.signups_android),
    signups_ios: num(row?.signups_ios),
    created_at: str(row?.created_at, 40) || null
  })).filter(row => row.code);
}
// A cookie-free client: the stats never depend on who is asking.
export function publicClient(env = process.env) {
  const config = settings(env);
  return createClient(config.supabaseUrl, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export function createStatsHandler({ getClient = publicClient, env = process.env } = {}) {
  return async function stats(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return json(res, 405, { error: 'Method not allowed.' }); }
    try {
      rateLimit(`stats:${clientIp(req)}`, 120, 60000);
      const { data, error } = await getClient(env).rpc('minzo_tracking_link_stats');
      if (error) {
        // PGRST202: function not in the schema cache; 42P01/42883: view or function missing.
        if (['PGRST202', '42P01', '42883'].includes(error.code)) throw new HttpError(503, 'Stats aren’t set up yet. Run supabase/tracking-link-stats.sql in Supabase.', 'stats_not_installed');
        console.warn('Minzo stats unavailable:', error.code || 'unknown');
        throw new HttpError(503, 'Stats are temporarily unavailable. Please try again.', 'stats_unavailable');
      }
      const body = JSON.stringify({ generated_at: str(data?.generated_at, 40) || new Date().toISOString(), links: shapeLinks(data?.links) });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', CACHE);
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      res.setHeader('Cache-Control', 'no-store');
      const status = error instanceof HttpError ? error.status : 503;
      if (status === 429) res.setHeader('Retry-After', '60');
      return json(res, status, { error: error instanceof HttpError ? error.message : 'Stats are temporarily unavailable. Please try again.', code: error.code || 'stats_unavailable' });
    }
  };
}
export default createStatsHandler();
