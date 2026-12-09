import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addWentFirst, buildLeague, checkScores, isoDate, parseCsv } from '../lib/league.js';

const scores = readFileSync(new URL('./fixtures/all-scores.csv', import.meta.url), 'utf8');
const questions = readFileSync(new URL('./fixtures/questions.csv', import.meta.url), 'utf8');
const league = buildLeague(scores, questions, '2026-10-08');

test('reads every week with its question setters', () => {
  assert.equal(league.weeks.length, 27);
  assert.deepEqual(league.weeks[0], {
    week: 1, date: '2026-10-01', tab: '01-10-2026', setter: 'REMS',
    matches: [
      { home: 'Sportsman', away: 'Lodgers', homeScore: 30, awayScore: 25, played: true },
      { home: 'Kinder Lodge', away: 'Shepherds', homeScore: 32, awayScore: 14, played: true },
      { home: 'Hare & Hounds', away: 'Papermill', homeScore: 21, awayScore: 30, played: true },
      { home: 'Old Hall', away: 'Malt Disley', homeScore: 19, awayScore: 29, played: true },
    ],
  });
  assert.equal(league.weeks[14].tab, '21-01-2027');
  assert.equal(league.weeks[1].matches[0].played, false);
  assert.equal(league.teams.length, 9);
});

test('table matches the sheet after week 1', () => {
  assert.deepEqual(league.table.map(r => [r.pos, r.team, r.played, r.points, r.for, r.against]), [
    [1, 'Kinder Lodge', 1, 2, 32, 14],
    [2, 'Papermill', 1, 2, 30, 21],
    [2, 'Sportsman', 1, 2, 30, 25],
    [4, 'Malt Disley', 1, 2, 29, 19],
    [5, 'Lodgers', 1, 0, 25, 30],
    [6, 'Hare & Hounds', 1, 0, 21, 30],
    [7, 'Old Hall', 1, 0, 19, 29],
    [8, 'Shepherds', 1, 0, 14, 32],
    [9, 'REMS', 0, 0, 0, 0],
  ]);
});

test('last and next game', () => {
  assert.equal(league.lastWeek, 1);
  assert.equal(league.nextWeek, 2);
  assert.equal(buildLeague(scores, questions, '2026-10-09').nextWeek, 3);
});

test('draws give a point each', () => {
  const s = scores.replace('"08/10/2026","REMS","0"', '"08/10/2026","REMS","27"').replace('"Kinder Lodge","0"', '"Kinder Lodge","27"');
  const l = buildLeague(s, questions, '2026-10-08');
  const rems = l.table.find(r => r.team === 'REMS');
  assert.equal(rems.drawn, 1); assert.equal(rems.points, 1);
  assert.equal(l.nextWeek, 2, 'week 2 is still on tonight');
  assert.equal(l.lastWeek, 1);
  assert.equal(buildLeague(s, questions, '2026-10-09').lastWeek, 2);
});

test('helpers', () => {
  assert.equal(isoDate('1/10/2026'), '2026-10-01');
  assert.deepEqual(parseCsv('"a ""b""",c\n1,"2,3"'), [['a "b"', 'c'], ['1', '2,3']]);
  assert.equal(checkScores(30, 25), null);
  assert.ok(checkScores(40, 25));
  assert.ok(checkScores(0, 0));
  assert.ok(checkScores(2.5, 3));
});

test('who went first comes from the week tab', () => {
  const l = buildLeague(scores, questions, '2026-10-08');
  const tab = '"Sportsman","30","25","Lodgers","Date","","","Away"\n"Kinder Lodge","32","14","Shepherds","","","","Home"\n"Hare & Hounds","21","30","Papermill","","","","Home or Away"\n';
  addWentFirst(l.weeks, { '01-10-2026': tab });
  assert.deepEqual(l.weeks[0].matches.map(m => m.first), ['away', 'home', undefined, undefined]);
  assert.equal(l.weeks[1].matches[0].first, undefined);
});

test('reads the Match Answers tab and checks answers against the score', async () => {
  const { parseAnswers, answersMatch } = await import('../lib/league.js');
  const a = 'h'.repeat(30) + 'a'.repeat(20) + 'x'.repeat(10);
  const csv = [
    `"10/12/2026 22:30:00","10-12-2026","Lodgers","Malt Disley","Away","${'x'.repeat(60)}","0","0"`,
    `"10/12/2026 22:40:00","10-12-2026","Lodgers","Malt Disley","Away","${a}","30","20"`,
    `"","Week 1","REMS","","","","",""`,
    `"x","10-12-2026","Old Hall","Papermill","Home","hhh","3","0"`,
  ].join('\n');
  assert.deepEqual(parseAnswers(csv), [{ tab: '10-12-2026', home: 'Lodgers', away: 'Malt Disley', first: 'Away', answers: a }]);
  assert.equal(answersMatch(a, 30, 20), true);
  assert.equal(answersMatch(a, 29, 21), false);
  assert.equal(answersMatch('hax', 1, 1), false);
});
