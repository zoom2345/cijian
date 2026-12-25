import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from './qa-dom.mjs';
import { buildDailySentenceMistakes, collectDictationPageMistakes, collectScheduledSentenceMistakes, sentenceMistakeBadgeCount } from '../src/sentence-mistakes.js';
import { selectToolWords, buildMockQuiz, gradeMockQuiz, buildPrintableSheetHTML } from '../src/study-tools.js';
import { fresh, schedule } from '../src/scheduler.js';
import { validateStorageRecords as validate, KNOWN_KEYS as K } from '../src/backup-validation.js';
import { LEARNING_EVENT_PREFIX } from '../src/daily-insights.js';

const appURL = new URL('../src/app.js', import.meta.url);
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

async function boot({ saved = {}, hash = '#sentence-mistakes', at = new Date(2026, 11, 25, 12, 0).getTime() } = {}) {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const original = await readFile(appURL, 'utf8');
  const bindings = await appImports(original);
  const source = original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm, '').replaceAll('import.meta.url', JSON.stringify(appURL.href));
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://sentence-qa.invalid/' + hash, runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(w, bindings, { fetch: localFetch, structuredClone, __WORD_GARDEN_NOW__: at });
  w.crypto.randomUUID = () => webcrypto.randomUUID();
  w.scrollTo = () => {};
  w.confirm = () => true;
  w.setInterval = () => 1;
  w.Audio = class { async play() {} pause() {} };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  for (const [key, value] of Object.entries(saved)) w.localStorage.setItem(key, value);
  await w.eval('(async()=>{' + source + '\n})()');
  await settle();
  const element = s => { const el = w.document.querySelector(s); assert.ok(el, 'missing ' + s); return el; };
  const click = s => { const el = element(s); assert.ok(!el.disabled, 'disabled ' + s); el.click(); };
  return {
    w, errors, element, click,
    state: () => JSON.parse(w.localStorage.getItem('word-garden.workspace.v2')),
    close: () => { w.dispatchEvent(new w.Event('pagehide')); dom.window.close(); }
  };
}

test('buildDailySentenceMistakes collects wrong sentences from sentence/dictation/spelling, ignores words/other days, and tracks passedAfterWrong', () => {
  const at = new Date(2026, 11, 25, 12, 0).getTime();
  const catalog = {
    s1: { id: 's1', english: 'I am a student.', chinese: '我是一名学生。', customSentence: true },
    s2: { id: 's2', english: 'How are you?', chinese: '你好吗？', customSentence: true },
    w1: { id: 'w1', english: 'apple', chinese: '苹果', customSentence: false }
  };
  const snapshot = {
    available: true,
    events: [
      { id: 'e1', day: '2026-12-25', at: at - 5000, mode: 'sentence', itemId: 's1', label: 'I am a student.', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'e2', day: '2026-12-25', at: at - 4000, mode: 'spelling', itemId: 's2', label: 'How are you?', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'e3', day: '2026-12-25', at: at - 3000, mode: 'dictation', itemId: 's1', label: 'I am a student.', kind: 'answer', first: true, assisted: false, correct: true },
      { id: 'e4', day: '2026-12-25', at: at - 2000, mode: 'dictation', itemId: 'w1', label: 'apple', kind: 'answer', first: true, assisted: false, correct: false },
      { id: 'e5', day: '2026-12-24', at: at - 86400000, mode: 'sentence', itemId: 's2', label: 'How are you?', kind: 'answer', first: true, assisted: false, correct: false }
    ]
  };
  const all = buildDailySentenceMistakes(snapshot, { at, statusFilter: 'all', resolveSentence: id => catalog[id] || null });
  assert.equal(all.allCount, 2);
  assert.equal(all.passedCount, 1);
  assert.equal(all.pendingCount, 1);
  const s1 = all.items.find(i => i.sentenceId === 's1');
  const s2 = all.items.find(i => i.sentenceId === 's2');
  assert.equal(s1.sentenceDictationWrong, 1);
  assert.equal(s1.passedAfterWrong, true);
  assert.equal(s2.spellingWrong, 1);
  assert.equal(s2.passedAfterWrong, false);
});

test('collectDictationPageMistakes, collectScheduledSentenceMistakes, and badge count deduplicate across all 3 sources', () => {
  const sentences = [
    { id: 's1', english: 'Good morning.', chinese: '早上好。', customSentence: true },
    { id: 's2', english: 'Nice to meet you.', chinese: '很高兴认识你。', customSentence: true },
    { id: 's3', english: 'See you tomorrow.', chinese: '明天见。', customSentence: true }
  ];
  const dictationPage = collectDictationPageMistakes(sentences, {
    items: {
      s1: { attempts: 2, correctCount: 0, result: { correct: false, at: 2000 } },
      s2: { attempts: 1, correctCount: 1, result: { correct: true, at: 3000 } }
    }
  });
  assert.deepEqual(dictationPage.map(x => x.sentenceId), ['s1']);

  const records = {
    s1: { skills: { dictation: schedule(fresh(), 'again', 1000).record } },
    s3: { skills: { meaning: schedule(fresh(), 'again', 1000).record } }
  };
  const scheduled = collectScheduledSentenceMistakes(sentences, records);
  assert.equal(scheduled.length, 2);

  const badge = sentenceMistakeBadgeCount({
    dailySummary: { items: [{ sentenceId: 's1', passedAfterWrong: false }, { sentenceId: 's2', passedAfterWrong: true }] },
    scheduledMistakes: scheduled,
    dictationPageMistakes: dictationPage
  });
  assert.equal(badge, 2); // s1 (deduped) + s3; s2 already passed
});

test('study-tools supports sentence scopes, contraction-tolerant mock grading, and single-column printable sentence sheets', () => {
  const sentenceWords = [
    { id: 's1', unitId: 'starter1', english: "I'm a student.", chinese: '我是一名学生。', customSentence: true, status: 'sentence', acceptedAnswers: [] },
    { id: 'custom-sentence-1', unitId: 'custom', english: "It's sunny today.", chinese: '今天晴天。', customSentence: true, status: 'custom', acceptedAnswers: [] }
  ];
  assert.equal(selectToolWords({ scope: 'sentences-all', sentenceWords }).length, 2);
  assert.equal(selectToolWords({ scope: 'sentences-custom', sentenceWords }).length, 1);
  assert.equal(selectToolWords({ scope: 'sentence-unit:starter1', sentenceWords }).length, 1);

  const quiz = buildMockQuiz({ words: sentenceWords, mode: 'dictation', count: 'all', order: 'order' });
  const graded = gradeMockQuiz(quiz, { s1: 'i am a student', 'custom-sentence-1': 'it rainy today' });
  assert.equal(graded.total, 2);
  assert.equal(graded.correctCount, 1);
  assert.equal(graded.wrongCount, 1);
  assert.deepEqual(graded.missedIds, ['custom-sentence-1']);

  const sheet = buildPrintableSheetHTML({ title: '句子默写卷', words: sentenceWords, layout: 'mask-en', showAnswers: true });
  assert.ok(sheet.includes('print-one-col') && sheet.includes('print-sentence-item') && sheet.includes('共 2 句'));
});

test('Full app integration: #sentence-mistakes surfaces dictation errors, launches study->redictation loop, links from #mistakes & #sentence-center, and #study-tools handles sentence mock quiz', async () => {
  const at = new Date(2026, 11, 25, 12, 0).getTime();
  const sId = 'sentence-starter1-listening-01';
  const evId = 'sentence:run1:1';
  const saved = {
    [K[0]]: JSON.stringify({
      version: 2,
      records: {},
      settings: { steps: [1, 5] },
      sentenceDictation: {
        items: {
          [sId]: { draft: 'wrong text', attempts: 1, correctCount: 0, independentCorrect: 0, result: { correct: false, at }, revealed: true }
        }
      }
    }),
    [LEARNING_EVENT_PREFIX + encodeURIComponent(evId)]: JSON.stringify({
      version: 1, id: evId, at, day: '2026-12-25', offset: new Date(at).getTimezoneOffset(),
      mode: 'sentence', itemId: sId, label: 'Good morning!', kind: 'answer', first: true, assisted: false, correct: false
    })
  };
  assert.equal(validate(Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, JSON.parse(v)]))), true);

  const t = await boot({ saved, hash: '#sentence-mistakes', at });
  try {
    assert.ok(t.element('[data-view="sentence-mistakes"]'));
    assert.ok(t.element('#daily-sentence-mistakes-table'));
    assert.ok(t.element(`[data-daily-sentence-mistake="${sId}"]`));

    // First step: study today's wrong sentences -> completion -> launch redictation
    t.click('[data-action="sentence-mistakes-daily-study"]');
    assert.equal(t.state().session.kind, 'sentence-mistakes-study');
    t.click('[data-action="next-item"]');
    assert.ok(t.element('#page').textContent.includes('已完成 1 句错句学习'));
    t.click('[data-action="sentence-mistakes-after-study"]');
    assert.equal(t.state().session.kind, 'sentence-mistakes-dictation');

    // Navigate to #mistakes -> button to jump to sentence mistakes exists
    t.click('[data-view="mistakes"]');
    assert.ok(t.element('[data-action="go-sentence-mistakes"]'));

    // Navigate to #sentence-center -> card 03 & mock quiz button exist
    t.click('[data-view="sentence-center"]');
    assert.ok(t.element('#page').textContent.includes('错句专项复习'));
    t.click('[data-action="go-sentence-mock-quiz"]');
    assert.equal(t.element('#quiz-scope').value, 'sentences-all');
    assert.equal(t.element('#quiz-mode').value, 'dictation');
    assert.ok(t.element('.is-sentence-row textarea'));

    assert.deepEqual(t.errors, []);
  } finally {
    t.close();
  }
});
