// /api/live: where each match on the Score page has got to, for the (unlisted) Live page.
// Stored in Cloudflare KV (binding LIVE), one key per match: "<week>|<home>|<away>".
// POST: the Score page sends its progress (who went first, answers so far) every so often while scoring.
// GET ?k=<key>&k=<key>…: the progress for those matches (the Live page asks for the week's fixtures).
// No KV binding means live scores aren't switched on: GET says so and POST quietly does nothing.

const KEEP = 60 * 60 * 24 * 21; // three weeks

export async function onRequestPost({ request, env }) {
  if (!env.LIVE) return json({ ok: false, off: true });
  let b;
  try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const week = Number(b.week), home = String(b.home || ''), away = String(b.away || '');
  const answers = String(b.answers || '');
  if (!Number.isInteger(week) || week < 1 || week > 99 || !home || !away || home.length > 60 || away.length > 60 || !/^[hax-]{60}$/.test(answers)) return json({ error: 'Bad request.' }, 400);
  const first = b.first === 'Home' || b.first === 'Away' ? b.first : null;
  const key = liveKey(week, home, away);
  const old = await getJson(env, key);
  await env.LIVE.put(key, JSON.stringify({ ...old, first, started: !!b.started, answers, updated: new Date().toISOString() }), { expirationTtl: KEEP });
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  if (!env.LIVE) return json({ off: true, matches: {} });
  const keys = new URL(request.url).searchParams.getAll('k').slice(0, 12);
  const vals = await Promise.all(keys.map(k => getJson(env, k)));
  return json({ matches: Object.fromEntries(keys.map((k, i) => [k, vals[i]]).filter(([, v]) => v)), now: new Date().toISOString() });
}

// Called by /api/submit once a score is in the sheet, so the Live page can show when it was sent.
export async function markSubmitted(env, week, home, away, homeScore, awayScore) {
  if (!env.LIVE) return;
  const key = liveKey(week, home, away);
  const old = await getJson(env, key);
  await env.LIVE.put(key, JSON.stringify({ ...old, submitted: new Date().toISOString(), homeScore, awayScore }), { expirationTtl: KEEP });
}

export const liveKey = (week, home, away) => `${week}|${home}|${away}`;

async function getJson(env, key) {
  try { return JSON.parse(await env.LIVE.get(key)) || null; } catch { return null; }
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
