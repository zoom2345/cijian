import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from './qa-dom.mjs';
import { buildDailySpellingMistakes, summarizeRedictationSession } from '../src/daily-spelling-mistakes.js';
import { validateStorageRecords as validate, KNOWN_KEYS as K } from '../src/backup-validation.js';

const appURL = new URL('../src/app.js', import.meta.url);
const workspaceKey = 'word-garden.workspace.v2';
const settle = () => new Promise(resolve => setImmediate(resolve));

async function localFetch(value) {
  const requested = value instanceof URL ? value : new URL(String(value), appURL);
  assert.equal(requested.protocol, 'file:', 'integration tests must not fetch external resources');
  const text = await readFile(fileURLToPath(requested), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
}

async function appImports(source) {
  const bindings = {}, nativeFetch = globalThis.fetch;
  globalThis.fetch = localFetch;
  try {
    for (const match of source.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\r?$/gm)) {
      const module = await import(new URL(match[2], appURL));
      for (const spec of match[1].split(',')) {
        const [name, alias] = spec.trim().split(/\s+as\s+/);
        bindings[alias || name] = module[name];
        assert.notEqual(bindings[alias || name], undefined, `missing app import ${spec}`);
      }
    }
  } finally {
    globalThis.fetch = nativeFetch;
  }
  return bindings;
}

async function boot({ saved = {}, hash = '#tasks', at = new Date(2026, 11, 13, 12, 0).getTime() } = {}) {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const original = await readFile(appURL, 'utf8');
  const bindings = await appImports(original);
  const source = original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm, '').replaceAll('import.meta.url', JSON.stringify(appURL.href));
  const errors = [], media = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://daily-spelling-qa.invalid/' + hash, runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window;
  let nowOffset = 0;
  Object.assign(w, bindings, { fetch: localFetch, __WORD_GARDEN_NOW__: undefined });
  Object.defineProperty(w, '__WORD_GARDEN_NOW__', { get: () => at + nowOffset });
  w.crypto.randomUUID = () => webcrypto.randomUUID();
  w.scrollTo = () => {};
  w.confirm = () => true;
  w.setInterval = () => 1;
  w.Audio = class { constructor(src) { this.src = src; media.push(this); } async play() {} pause() {} };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  for (const [key, value] of Object.entries(saved)) w.localStorage.setItem(key, value);
  await w.eval('(async()=>{' + source + '\n})()');
  await settle();
  const element = selector => { const found = w.document.querySelector(selector); assert.ok(found, 'missing ' + selector); return found; };
  const click = selector => { const found = element(selector); assert.ok(!found.disabled, 'disabled ' + selector); found.click(); };
  const input = (selector, value) => { const found = element(selector); found.value = value; found.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const audioEnd = async () => {
    await settle();
    const playing = [...media].reverse().find(item => typeof item.onended === 'function' || typeof item.onend === 'function');
    assert.ok(playing, 'expected pending audio completion');
    (playing.onended || playing.onend)();
    await settle();
  };
  return {
    w, dom, errors, element, click, input, audioEnd,
    advanceNow: ms => { nowOffset += ms; },
    state: () => JSON.parse(w.localStorage.getItem(workspaceKey)),
    storage: () => Object.fromEntries(Array.from({ length: w.localStorage.length }, (_, i) => [w.localStorage.key(i), w.localStorage.getItem(w.localStorage.key(i))])),
    close: () => { w.dispatchEvent(new w.Event('pagehide')); dom.window.close(); }
  };
}

test('buildDailySpellingMistakes aggregates today dictation/spelling errors, ignores sentences/other days, and tracks passedAfterWrong', () => {
  const today = new Date(2026, 11, 13, 12, 0).getTime();
  const yest = today - 86400000;
  const words = {
    w1: { id: 'w1', english: 'apple' },
    w2: { id: 'w2', english: 'book' },
    w3: { id: 'w3', english: 'cat' },
    sent1: { id: 'sent1', english: 'I like apples.', customSentence: true }
  };
  const snapshot = {
    available: true,
    events: [
      { id: 'y1', at: yest, day: '2026-12-12', mode: 'dictation', itemId: 'w3', label: 'cat', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'm1', at: today - 5000, day: '2026-12-13', mode: 'meaning', itemId: 'w3', label: 'cat', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 's1', at: today - 4500, day: '2026-12-13', mode: 'dictation', itemId: 'sent1', label: 'I like apples.', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'e1', at: today - 4000, day: '2026-12-13', mode: 'dictation', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'c1', at: today - 3500, day: '2026-12-13', mode: 'dictation', itemId: 'w1', label: 'apple', kind: 'correction', first: false, assisted: true, correct: true },
      { id: 'e2', at: today - 3000, day: '2026-12-13', mode: 'spelling', itemId: 'w2', label: 'book', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'e3', at: today - 2000, day: '2026-12-13', mode: 'spelling', itemId: 'w2', label: 'book', kind: 'answer', first: true, assisted: false, correct: false },
      // Independent pass on w1 after wrong -> marks w1 passedAfterWrong=true
      { id: 'p1', at: today - 1000, day: '2026-12-13', mode: 'dictation', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: true },
      // Assisted pass on w2 should NOT mark passedAfterWrong
      { id: 'p2', at: today - 500, day: '2026-12-13', mode: 'dictation', itemId: 'w2', label: 'book', kind: 'answer', first: true, assisted: true, correct: true }
    ]
  };

  const all = buildDailySpellingMistakes(snapshot, { at: today, modeFilter: 'all', resolveWord: id => words[id] });
  assert.equal(all.available, true);
  assert.equal(all.allCount, 2);
  assert.equal(all.dictationCount, 1);
  assert.equal(all.spellingCount, 1);
  assert.equal(all.pendingCount, 1);
  assert.equal(all.passedCount, 1);
  assert.deepEqual(all.items.map(i => i.wordId), ['w2', 'w1']); // pending first, then passed
  assert.equal(all.items[0].wrongCount, 2);
  assert.equal(all.items[0].passedAfterWrong, false);
  assert.equal(all.items[1].passedAfterWrong, true);

  const dictOnly = buildDailySpellingMistakes(snapshot, { at: today, modeFilter: 'dictation', resolveWord: id => words[id] });
  assert.deepEqual(dictOnly.items.map(i => i.wordId), ['w1']);
  assert.equal(dictOnly.items[0].passedAfterWrong, true);

  // If w1 is misspelled again after passing, passedAfterWrong resets to false
  const regressed = {
    ...snapshot,
    events: [...snapshot.events, { id: 'e4', at: today - 100, day: '2026-12-13', mode: 'dictation', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: false }]
  };
  const afterFail = buildDailySpellingMistakes(regressed, { at: today, modeFilter: 'all', resolveWord: id => words[id] });
  assert.equal(afterFail.pendingCount, 2);
  assert.equal(afterFail.items.find(i => i.wordId === 'w1').passedAfterWrong, false);
});

test('summarizeRedictationSession separates independently passed words from wrong or skipped words', () => {
  const sessionId = 'sess-123';
  const items = [{ wordId: 'w1', skill: 'dictation' }, { wordId: 'w2', skill: 'dictation' }, { wordId: 'w3', skill: 'dictation' }];
  const snapshot = {
    available: true,
    events: [
      { id: `word:${sessionId}:0:0`, kind: 'answer', first: true, itemId: 'w1', correct: true },
      { id: `word:${sessionId}:1:0`, kind: 'answer', first: true, itemId: 'w2', correct: false }
      // w3 skipped (no answer event)
    ]
  };
  const summary = summarizeRedictationSession(snapshot, sessionId, items);
  assert.equal(summary.total, 3);
  assert.deepEqual(summary.passedIds, ['w1']);
  assert.deepEqual(summary.missedIds, ['w2', 'w3']);
});

test('daily-spelling-mistakes UI collects misspelled dictation word, studies only it, re-dictates only it, and validates backup state', async () => {
  const t = await boot();
  try {
    // Empty state on first open
    t.click('[data-view="daily-spelling-mistakes"]');
    assert.ok(t.element('h1').textContent.includes('今日听写错词'));
    assert.equal(t.element('[data-action="daily-spelling-study"]').disabled, true);
    assert.equal(t.element('[data-action="daily-spelling-dictation"]').disabled, true);

    // Go to dictation, pick a word, answer wrong, finish 3-step remediation
    t.click('[data-view="dictation"]');
    t.input('#word-search', 'make friends');
    t.click('[data-practice="unit1-001"]');
    await t.audioEnd();
    t.input('#spell-input', 'make friend');
    t.click('#check-answer');

    // Complete 3-step remediation
    for (let step = 0; step < 3; step++) {
      if (step > 0) {
        t.click('[data-correction=next]');
        await t.audioEnd();
      }
      t.input('#correction-input', 'make friends');
      t.click('#correction-submit');
    }
    t.click('[data-correction="complete"]');

    // Check sidebar badge and open daily-spelling-mistakes
    assert.equal(t.element('[data-view="daily-spelling-mistakes"] .nav-count').textContent, '1');
    t.click('[data-view="daily-spelling-mistakes"]');
    const row = t.element('[data-daily-spelling-word="unit1-001"]');
    assert.ok(row.textContent.includes('make friends'));
    assert.ok(row.textContent.includes('待巩固'));

    // Step 1: Study ONLY today's misspelled words
    t.click('[data-action="daily-spelling-study"]');
    assert.equal(t.state().session.kind, 'daily-spelling-study');
    assert.deepEqual(t.state().session.items, [{ wordId: 'unit1-001', skill: 'study' }]);
    assert.equal(t.state().session.manual, true);
    // Validate active study session in backup-validation
    assert.equal(validate({ [K[0]]: t.state() }), true);

    // Complete study -> completion screen offers one-click re-dictation
    t.advanceNow(1000);
    t.click('[data-action="next-item"]');
    const afterStudyBtn = t.element('[data-action="daily-spelling-after-study"]');
    assert.ok(afterStudyBtn.textContent.includes('1 个词'));

    // Step 2: Launch re-dictation ONLY for those studied misspelled words
    afterStudyBtn.click();
    assert.equal(t.state().session.kind, 'daily-spelling-dictation');
    assert.deepEqual(t.state().session.items, [{ wordId: 'unit1-001', skill: 'dictation' }]);
    assert.equal(validate({ [K[0]]: t.state() }), true);

    await t.audioEnd();
    t.advanceNow(1000);
    t.input('#spell-input', 'make friends');
    t.click('#check-answer');
    t.click('[data-action="next-item"]');

    // Re-dictation completion summary shows 1 passed, 0 missed
    assert.ok(t.element('#page').textContent.includes('独立通过 1 词，仍需巩固 0 词'));

    // Return to daily-spelling-mistakes -> status updated to passed!
    t.click('[data-action="back-parent"]');
    assert.ok(t.element('[data-daily-spelling-word="unit1-001"]').textContent.includes('今日已再次听写通过 ✓'));

    // Also verify failing during re-dictation offers study-missed / re-dictate-missed buttons
    t.click('[data-action="daily-spelling-dictation"]');
    await t.audioEnd();
    t.advanceNow(1000);
    t.input('#spell-input', 'wrong again');
    t.click('#check-answer');
    for (let step = 0; step < 3; step++) {
      if (step > 0) {
        t.click('[data-correction=next]');
        await t.audioEnd();
      }
      t.input('#correction-input', 'make friends');
      t.click('#correction-submit');
    }
    t.click('[data-correction="complete"]');
    assert.ok(t.element('#page').textContent.includes('独立通过 1 词，仍需巩固 1 词') === false);
    assert.ok(t.element('#page').textContent.includes('独立通过 0 词，仍需巩固 1 词'));
    assert.ok(t.element('[data-action="daily-spelling-study-missed"]'));
    assert.ok(t.element('[data-action="daily-spelling-dictation-missed"]'));

    assert.deepEqual(t.errors, []);
  } finally {
    t.close();
  }
});
