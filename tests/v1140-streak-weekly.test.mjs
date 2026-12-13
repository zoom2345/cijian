import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { JSDOM } from './qa-dom.mjs';
import { createLearningLedger, buildDailyReport, buildStudyStreak, buildWeeklyReport } from '../src/daily-insights.js';
import { renderDailyInsights } from '../src/daily-insights-ui.js';
import { validateStorageRecords as validate, KNOWN_KEYS as K } from '../src/backup-validation.js';
import { fresh, schedule } from '../src/scheduler.js';
import { freshStrength, applyStrength } from '../src/mastery.js';
import { freshPhrases } from '../src/phrases.js';
import { freshPractice } from '../src/adaptive.js';
import { makeCustom } from '../src/custom-words.js';

const rootURL = new URL('../', import.meta.url);
const readText = rel => readFile(fileURLToPath(new URL(rel, rootURL)), 'utf8');
const dateStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('buildStudyStreak computes current/longest streaks, events fallback, goal progress, and 42-day Monday-Sunday calendar', () => {
  const today = new Date(2026, 11, 16, 12, 0).getTime(); // Wed Dec 16, 2026
  const d = offset => dateStr(new Date(2026, 11, 16 + offset));

  // 3 consecutive active days ending yesterday + nothing today -> current=3, todayActive=false
  const timeDays3 = { [d(-3)]: 60000, [d(-2)]: 120000, [d(-1)]: 90000 };
  const s1 = buildStudyStreak({ eventsByDay: new Map(), timeDays: timeDays3, timeAvailable: true, at: today, goalMinutes: 20 });
  assert.equal(s1.current, 3);
  assert.equal(s1.todayActive, false);
  assert.equal(s1.longest, 3);
  assert.equal(s1.calendar.length, 42);
  assert.equal(new Date(`${s1.calendar[0].day}T12:00:00`).getDay(), 1); // Monday
  assert.equal(new Date(`${s1.calendar[41].day}T12:00:00`).getDay(), 0); // Sunday
  assert.ok(s1.calendar.slice(-4).every(cell => cell.isFuture && !cell.active && !cell.goalMet && cell.timeMs === null));

  // Adding today extends current streak to 4 and meets goal (25 min >= 20 min)
  const timeDays4 = { ...timeDays3, [d(0)]: 25 * 60000 };
  const s2 = buildStudyStreak({ eventsByDay: new Map(), timeDays: timeDays4, timeAvailable: true, at: today, goalMinutes: 20 });
  assert.equal(s2.current, 4);
  assert.equal(s2.todayActive, true);
  assert.equal(s2.goalMet, true);
  assert.equal(s2.goalProgress, 1);

  // Gap breaks current streak; older 5-day run sets longest=5; invalid goal 7 -> 0
  const timeDaysGap = {
    [d(-15)]: 60000, [d(-14)]: 60000, [d(-13)]: 60000, [d(-12)]: 60000, [d(-11)]: 60000,
    [d(-2)]: 60000, [d(0)]: 600000
  };
  const s3 = buildStudyStreak({ eventsByDay: new Map(), timeDays: timeDaysGap, timeAvailable: true, at: today, goalMinutes: 7 });
  assert.equal(s3.current, 1);
  assert.equal(s3.longest, 5);
  assert.equal(s3.goalMinutes, 0);
  assert.equal(s3.goalProgress, null);

  // Events-only activity counts when timeAvailable:false
  const eventsByDay = new Map([[d(-1), [{ id: 'a' }]], [d(0), [{ id: 'b' }]]]);
  const s4 = buildStudyStreak({ eventsByDay, timeDays: { [d(-10)]: 999999 }, timeAvailable: false, at: today, goalMinutes: 20 });
  assert.equal(s4.current, 2);
  assert.equal(s4.longest, 2);
  assert.equal(s4.goalProgress, null);
});

test('buildWeeklyReport aggregates Monday-Sunday metrics, previous week, offsets, new items, and ranked mistakes', () => {
  const storage = memoryStorage();
  const baseDay = new Date(2026, 11, 16, 12, 0).getTime(); // Wed Dec 16, 2026 (Mon Dec 14 - Sun Dec 20)
  const monCurr = new Date(2026, 11, 14, 10, 0).getTime();
  const tueCurr = new Date(2026, 11, 15, 10, 0).getTime();
  const monPrev = new Date(2026, 11, 7, 10, 0).getTime();
  const startedAt = new Date(2026, 11, 1, 8, 0).getTime();
  const ledger = createLearningLedger({ storage, now: () => startedAt });

  // Previous week item 'w1' first seen in prev week, then answered wrong again this week -> NOT a new item this week
  ledger.record({ id: 'p1', at: monPrev, mode: 'meaning', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: true });
  // Current week items
  ledger.record({ id: 'c1', at: monCurr, mode: 'spelling', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: false });
  ledger.record({ id: 'c2', at: monCurr + 1000, mode: 'spelling', itemId: 'w2', label: 'banana', kind: 'answer', first: true, assisted: false, correct: false });
  ledger.record({ id: 'c3', at: tueCurr, mode: 'spelling', itemId: 'w2', label: 'banana', kind: 'answer', first: true, assisted: false, correct: false });
  ledger.record({ id: 'c4', at: tueCurr + 1000, mode: 'listening', itemId: 'w3', label: 'cherry', kind: 'answer', first: true, assisted: false, correct: true });

  const timeDays = {
    '2026-12-07': 300000,
    '2026-12-14': 180000,
    '2026-12-15': 240000,
    '2026-12-16': 120000,
    '2026-12-19': 999999 // future Sat should be ignored
  };

  const weekly = buildWeeklyReport(ledger.snapshot(), {
    at: baseDay, weekOffset: 0, timeDays, timeAvailable: true, masteredCount: 5, learnedCount: 12, totalWords: 100
  });
  assert.equal(weekly.weekStart, '2026-12-14');
  assert.equal(weekly.weekEnd, '2026-12-20');
  assert.equal(weekly.days.length, 7);
  assert.equal(weekly.days[0].weekday, '周一');
  assert.equal(weekly.days[6].weekday, '周日');
  assert.equal(weekly.days[5].isFuture, true);
  assert.equal(weekly.days[5].timeMs, null);
  assert.equal(weekly.totals.timeMs, 540000);
  assert.equal(weekly.totals.total, 4);
  assert.equal(weekly.previous.timeMs, 300000);
  assert.equal(weekly.previous.total, 1);
  assert.equal(weekly.newItems, 2); // w2 and w3; w1 started last week
  assert.equal(weekly.newItemsReliable, true);
  assert.equal(weekly.mistakes[0].itemId, 'w2');
  assert.equal(weekly.mistakes[0].wrong, 2);
  assert.equal(weekly.mistakes[1].itemId, 'w1');
  assert.equal(weekly.mistakes[1].wrong, 1);

  const prevWeek = buildWeeklyReport(ledger.snapshot(), { at: baseDay, weekOffset: 1, timeDays, timeAvailable: true });
  assert.equal(prevWeek.weekStart, '2026-12-07');
  assert.equal(prevWeek.weekEnd, '2026-12-13');
  assert.equal(prevWeek.totals.total, 1);
});

test('buildDailyReport includes streak object when goalMinutes and timeDays are passed', () => {
  const at = new Date(2026, 11, 16, 12, 0).getTime();
  const ledger = createLearningLedger({ storage: memoryStorage(), now: () => at });
  ledger.record({ id: 'd1', at, mode: 'meaning', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: true });
  const report = buildDailyReport(ledger.snapshot(), { at, timeMs: 600000, timeAvailable: true, timeDays: { '2026-12-16': 600000 }, goalMinutes: 20 });
  assert.ok(report.streak && typeof report.streak === 'object');
  assert.equal(report.streak.current, 1);
  assert.equal(report.streak.goalMinutes, 20);
  assert.equal(report.streak.calendar.length, 42);
});

test('renderDailyInsights renders streak section, goal selector, and weekly report tab controls', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="page"></div></body></html>');
  const el = dom.window.document.getElementById('page');
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = new Date(2026, 11, 16, 12, 0).getTime();
  const ledger = createLearningLedger({ storage: memoryStorage(), now: () => today - 86400000 * 7 });
  ledger.record({ id: 'x1', at: today, mode: 'spelling', itemId: 'w1', label: 'book', kind: 'answer', first: true, assisted: false, correct: false });
  const timeDays = { '2026-12-16': 600000 };
  const report = buildDailyReport(ledger.snapshot(), { at: today, timeMs: 600000, timeAvailable: true, timeDays, goalMinutes: 20 });
  const weekly = buildWeeklyReport(ledger.snapshot(), { at: today, weekOffset: 0, timeDays, timeAvailable: true, masteredCount: 3, learnedCount: 10, totalWords: 711 });

  let changedGoal = null, tabCalls = [], weekCalls = [], prints = 0;
  renderDailyInsights({
    element: el, report, esc,
    onGoalChange: g => { changedGoal = g; },
    onTab: t => tabCalls.push(t),
    onWeek: o => weekCalls.push(o),
    onPrint: () => { prints++; }
  });
  assert.ok(el.querySelector('#daily-streak'));
  assert.equal(el.querySelectorAll('[data-streak-day]').length, 42);
  const select = el.querySelector('#daily-goal-select');
  assert.equal(select.value, '20');
  select.value = '30';
  select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.equal(changedGoal, 30);

  // Without streak -> no #daily-streak
  const reportNoStreak = { ...report };
  delete reportNoStreak.streak;
  renderDailyInsights({ element: el, report: reportNoStreak, esc });
  assert.equal(el.querySelector('#daily-streak'), null);

  // Switch to weekly tab
  renderDailyInsights({
    element: el, report, esc, tab: 'week', weekly, weekOffset: 0,
    onTab: t => tabCalls.push(t), onWeek: o => weekCalls.push(o), onPrint: () => { prints++; }
  });
  assert.ok(el.querySelector('#weekly-report-title'));
  assert.equal(el.querySelectorAll('[data-weekly-day]').length, 7);
  assert.equal(el.querySelector('#weekly-next').disabled, true);
  el.querySelector('#weekly-prev').click();
  el.querySelector('#weekly-print').click();
  el.querySelector('[data-daily-tab="today"]').click();
  assert.deepEqual(weekCalls, [1]);
  assert.equal(prints, 1);
  assert.deepEqual(tabCalls, ['today']);
});

test('backup validation accepts valid dailyGoalMinutes and rejects invalid values, and styles.css defines print rules', async () => {
  const baseWorkspace = {
    version: 2,
    records: { 'starter1-001': { skills: { meaning: schedule(fresh(), 'good', 1000).record } } },
    settings: { steps: [1, 5], dailyGoalMinutes: 20 },
    memoryStrength: { 'starter1-001': applyStrength(freshStrength(), { id: 'c', skill: 'meaning', rating: 'good', at: 1000 }).state }
  };
  assert.equal(validate({ [K[0]]: baseWorkspace }), true);
  assert.throws(() => validate({ [K[0]]: { ...baseWorkspace, settings: { steps: [1, 5], dailyGoalMinutes: 7 } } }), /备份数据无效/);

  const css = await readText('styles.css');
  assert.match(css, /@media print\{/);
  assert.match(css, /@media print\{[^}]*\.topbar[^}]*\.sidebar[^}]*display:none!important/);
});
