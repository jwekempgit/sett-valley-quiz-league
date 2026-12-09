import { SHEET_ID, TABS, csvUrl, parseAnswers } from '../../lib/league.js';

// GET /api/answers: matches scored question by question on the Score page, read from the sheet's Match Answers tab.
// Cached for a minute like /api/league. If the tab isn't there yet (or can't be read), the list is just empty.
export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const cacheKey = new Request(`${url.origin}/api/answers`, { method: 'GET' });
  if (!url.searchParams.has('fresh')) {
    const hit = await caches.default.match(cacheKey);
    if (hit) return hit;
  }
  let matches = [];
  try {
    const { tab, range } = TABS.answers;
    const res = await fetch(csvUrl(env.SHEET_ID || SHEET_ID, tab, range, env.SHEET_BASE_URL), { cf: { cacheTtl: 0 } });
    const text = await res.text();
    if (res.ok && !text.trimStart().startsWith('<')) matches = parseAnswers(text);
  } catch {}
  const out = new Response(JSON.stringify({ matches }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  waitUntil(caches.default.put(cacheKey, out.clone()));
  return out;
}
