import { checkScores, answersMatch } from '../../lib/league.js';
import { loadLeague, londonToday } from './league.js';
import { markSubmitted } from './live.js';

// POST /api/submit: anyone from either team sends the final score, using the one score code the whole league
// shares (the Cloudflare secret SCORE_CODE; if it isn't set, no code is asked for). The site checks the match and the numbers, then hands it to
// the Apps Script in the Google Sheet with the League code (a Cloudflare secret), and the script writes the
// score into that week's tab. The script still wants a code, so only this site can write to the sheet.
export async function onRequestPost({ request, env }) {
  const missing = ['APPS_SCRIPT_URL', 'LEAGUE_CODE'].filter(k => !env[k]);
  if (missing.length) return json({ error: `Score sending isn’t switched on yet (the site can’t see ${missing.join(' or ')}). Please send your score to the league as usual.` }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const homeScore = Number(body.homeScore), awayScore = Number(body.awayScore);
  const wentFirst = body.wentFirst === 'Home' || body.wentFirst === 'Away' ? body.wentFirst : null;

  const bad = checkScores(homeScore, awayScore);
  if (bad) return json({ error: bad }, 400);
  if (!wentFirst) return json({ error: 'Say which team went first.' }, 400);
  // From the Score page: who got each question. Optional, but if it's sent it has to agree with the score.
  const answers = body.answers == null ? null : String(body.answers);
  if (answers !== null && !answersMatch(answers, homeScore, awayScore)) return json({ error: 'The question-by-question answers don’t add up to that score.' }, 400);
  if (env.SCORE_CODE && normCode(body.code) !== normCode(env.SCORE_CODE)) return json({ error: 'That score code isn’t right.' }, 403);

  const league = await loadLeague(env);
  const week = league.weeks.find(w => w.week === Number(body.week));
  const match = week?.matches.find(m => m.home === body.home && m.away === body.away);
  if (!match) return json({ error: 'That match isn’t in the fixtures.' }, 400);
  if (week.date > londonToday()) return json({ error: 'That match hasn’t been played yet.' }, 400);
  // Scores kept question by question (from the Score page) only count from 9pm on match night, so people can practise with it before then.
  if (answers && londonNow() < `${week.date}T21:00`) return json({ error: 'Practice run: nothing was sent. Scores can only be submitted from 9pm on match night.' }, 400);

  let result;
  try {
    const res = await fetch(String(env.APPS_SCRIPT_URL).trim(), {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ tab: week.tab, home: match.home, away: match.away, homeScore, awayScore, wentFirst, answers, code: String(env.LEAGUE_CODE).trim() }),
      redirect: 'follow',
    });
    result = await res.json();
  } catch {
    return json({ error: 'Couldn’t reach the league sheet. Please try again in a minute.' }, 502);
  }
  if (!result.ok) return json({ error: result.error || 'The sheet didn’t accept the score.' }, 400);

  // For the Live page: when this score went in. Never stops the score being sent.
  try { await markSubmitted(env, week.week, match.home, match.away, homeScore, awayScore); } catch {}

  const origin = new URL(request.url).origin;
  await caches.default.delete(new Request(`${origin}/api/league`));
  if (answers) await caches.default.delete(new Request(`${origin}/api/answers`));
  return json({ ok: true, week: week.week, home: match.home, away: match.away, homeScore, awayScore, by: result.by, answersSaved: !!result.answersSaved });
}

const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function londonNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
