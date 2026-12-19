import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from './qa-dom.mjs';
import { findWordMatchesInCourses, openQuickLookupDialog } from '../src/quick-lookup.js';
import { selectToolWords, buildMockQuiz, gradeMockQuiz, buildPrintableSheetHTML, createStudyToolsController } from '../src/study-tools.js';
import { extractTextbookInflections, wordMorphologyHints, buildMorphologyQuestions, diagnoseSpellingPatterns, buildConfusableGroups, createWordLabController } from '../src/word-lab.js';
import { validateStorageRecords as validate, KNOWN_KEYS as K } from '../src/backup-validation.js';
import { DAILY_MODES, LEARNING_EVENT_PREFIX } from '../src/daily-insights.js';
import { onlineUSAudioUrl, createAudioController } from '../src/audio.js';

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

async function boot({ hash = '#tasks', at = new Date(2026, 11, 19, 12, 0).getTime() } = {}) {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const original = await readFile(appURL, 'utf8');
  const bindings = await appImports(original);
  const source = original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm, '').replaceAll('import.meta.url', JSON.stringify(appURL.href));
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://suite-qa.invalid/' + hash, runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(w, bindings, { fetch: localFetch, structuredClone, __WORD_GARDEN_NOW__: at });
  w.crypto.randomUUID = () => webcrypto.randomUUID();
  w.scrollTo = () => {};
  w.confirm = () => true;
  w.setInterval = () => 1;
  w.Audio = class { async play() {} pause() {} };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  await w.eval('(async()=>{' + source + '\n})()');
  await settle();
  const element = s => { const el = w.document.querySelector(s); assert.ok(el, 'missing ' + s); return el; };
  const click = s => { const el = element(s); assert.ok(!el.disabled, 'disabled ' + s); el.click(); };
  return {
    w, errors, element, click,
    custom: () => JSON.parse(w.localStorage.getItem('word-garden.custom.v1') || '{"words":[]}'),
    state: () => JSON.parse(w.localStorage.getItem('word-garden.workspace.v2')),
    close: () => { w.dispatchEvent(new w.Event('pagehide')); dom.window.close(); }
  };
}

test('Feature #1: findWordMatchesInCourses finds course & custom matches cleanly', () => {
  const catalog = {
    list: [
      { id: 'g7a', label: '七上', units: [{ id: 'u1', label: '第1单元' }], words: [{ id: 'g7a-1', unitId: 'u1', english: 'hello', chinese: '你好' }] },
      { id: 'g7b', label: '七下', units: [{ id: 'g7b-u1', label: '第1单元' }], words: [{ id: 'g7b-1', unitId: 'g7b-u1', english: 'penguin', chinese: '企鹅' }] }
    ]
  };
  const custom = [{ id: 'custom-1', english: 'curious', chinese: '好奇的' }];
  const m1 = findWordMatchesInCourses('Penguin', catalog, custom);
  assert.equal(m1.inCourses.length, 1);
  assert.equal(m1.inCourses[0].courseId, 'g7b');
  assert.equal(m1.inCustom, null);

  const m2 = findWordMatchesInCourses('curious', catalog, custom);
  assert.equal(m2.inCourses.length, 0);
  assert.equal(m2.inCustom.id, 'custom-1');
});

test('Feature #1: openQuickLookupDialog looks up offline word, invokes Kokoro speak, and supports one-click add', async () => {
  const dom = new JSDOM('<dialog id="d"></dialog>');
  const d = dom.window.document.querySelector('#d');
  d.showModal = function () { this.open = true; };
  d.close = function () { this.open = false; };
  const added = [];
  const spoken = [];
  openQuickLookupDialog({
    dialog: d,
    lookupEnglish: async q => q === 'curious' ? { found: true, chinese: 'adj. 好奇的', fullChinese: 'adj. 好奇的', source: 'ECDICT 通用词典', matched: 'curious' } : { found: false, status: 'unknown' },
    courseCatalog: { list: [] },
    getActiveWords: () => added,
    getCustomWords: () => added,
    onSpeak: w => spoken.push(w.english),
    onAddWord: item => { const w = { id: 'custom-1', ...item }; added.push(w); return { word: w }; },
    onPracticeWord: () => {}
  });
  d.querySelector('#quick-lookup-input').value = 'curious';
  d.querySelector('#quick-lookup-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  await settle();
  assert.ok(d.querySelector('#quick-lookup-result').textContent.includes('好奇的'));
  d.querySelector('#quick-lookup-speak').click();
  assert.deepEqual(spoken, ['curious']);
  d.querySelector('#quick-lookup-add-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(added.length, 1);
  assert.equal(added[0].english, 'curious');
  assert.equal(added[0].group, '随手查词');
});

test('Features #2 & #7: mock quiz building, grading, and A4 printable sheets work cleanly', () => {
  const words = [
    { id: 'w1', unitId: 'u1', english: 'wolf', chinese: '狼', answers: ['wolf'], memory: { hint: 'f→ves' } },
    { id: 'w2', unitId: 'u1', english: 'penguin', chinese: '企鹅', answers: ['penguin'] },
    { id: 'w3', unitId: 'u2', english: 'practise', chinese: '练习', answers: ['practise', 'practice'] }
  ];
  assert.equal(selectToolWords({ scope: 'u1', activeWords: words }).length, 2);
  const quiz = buildMockQuiz({ words, mode: 'spelling', count: 2, order: 'order' });
  assert.equal(quiz.items.length, 2);
  const graded = gradeMockQuiz(quiz, { w1: 'wolf', w2: 'pengiun' });
  assert.equal(graded.total, 2);
  assert.equal(graded.correctCount, 1);
  assert.equal(graded.wrongCount, 1);
  assert.equal(graded.accuracy, 50);
  assert.deepEqual(graded.missedIds, ['w2']);

  const bi = buildPrintableSheetHTML({ title: '测试词单', words, layout: 'bilingual', includeHint: true });
  assert.ok(bi.includes('wolf') && bi.includes('企鹅') && bi.includes('f→ves'));
  const maskEn = buildPrintableSheetHTML({ title: 'A4默写卷', words, layout: 'mask-en', showAnswers: true });
  assert.ok(maskEn.includes('print-blank-line') && maskEn.includes('print-answer-page'));
  const maskZh = buildPrintableSheetHTML({ title: '遮中文', words, layout: 'mask-zh', showAnswers: false });
  assert.ok(maskZh.includes('print-blank-line') && !maskZh.includes('print-answer-page'));
});

test('Feature #3: autoplay controller cycles repeats and stops cleanly without mutating state', () => {
  const dom = new JSDOM('<div id="c"></div>');
  const container = dom.window.document.querySelector('#c');
  const played = [];
  let savedOnComplete = null;
  const timers = [];
  const fakeWin = {
    setTimeout: fn => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    print: () => {}
  };
  const ctrl = createStudyToolsController({
    document: dom.window.document,
    window: fakeWin,
    getContext: () => ({
      courseLabel: '七下',
      activeWords: [
        { id: 'w1', unitId: 'u1', english: 'fox', chinese: '狐狸' },
        { id: 'w2', unitId: 'u1', english: 'snake', chinese: '蛇' }
      ],
      activeUnits: [{ id: 'u1', label: '第1单元', title: 'Unit 1' }],
      wrongWords: [],
      dailyMistakeWords: [],
      customWords: [],
      masteredFn: () => false
    }),
    playWordAudio: (word, opts) => { played.push(word.english); savedOnComplete = opts.onComplete; },
    stopAudio: () => {},
    onStartStudyWords: () => {},
    onStartDictationWords: () => {}
  });
  ctrl.setTab('autoplay');
  ctrl.render(container);
  container.querySelector('#auto-toggle').click();
  assert.deepEqual(played, ['fox']);
  savedOnComplete();
  timers.shift()();
  assert.deepEqual(played, ['fox', 'fox']);
  savedOnComplete();
  timers.shift()();
  assert.deepEqual(played, ['fox', 'fox', 'snake']);
  ctrl.stopAutoplay();
  assert.equal(container.querySelector('#auto-toggle').textContent, '开始连播');
});

test('Features #4 & #5: morphology extraction, spelling diagnosis, and confusable groups work accurately', () => {
  const sampleWords = [
    { id: 'a1', english: 'wolf', chinese: 'n. 狼', textbookEntry: 'wolf (pl. wolves)' },
    { id: 'a2', english: 'teach', chinese: 'v. 教', textbookEntry: 'teach (taught)' },
    { id: 'a3', english: 'leaf', chinese: 'n. 叶', textbookEntry: 'leaf (pl. leaves)' },
    { id: 'a4', english: 'quite', chinese: 'adv. 相当' },
    { id: 'a5', english: 'quiet', chinese: 'adj. 安静的' }
  ];
  const infs = extractTextbookInflections(sampleWords);
  assert.ok(infs.some(x => x.base === 'wolf' && x.target === 'wolves' && x.category === 'plural'));
  assert.ok(infs.some(x => x.base === 'teach' && x.target === 'taught' && x.category === 'past'));
  assert.ok(wordMorphologyHints({ english: 'wolf' }, sampleWords).some(h => h.text.includes('wolves')));
  assert.ok(buildMorphologyQuestions({ allWords: sampleWords, category: 'plural' }).length >= 5);

  const diag = diagnoseSpellingPatterns({
    events: [
      { mode: 'dictation', itemId: 'w1', label: 'swim', correct: false, detail: { rating: 'again', input: 'swimer' } },
      { mode: 'spelling', itemId: 'w2', label: 'friend', correct: false, detail: { rating: 'again', input: 'freind' } },
      { mode: 'dictation', itemId: 'w3', label: 'snake', correct: false, detail: 'again' }
    ]
  }, {
    resolveWord: id => ({ w1: { id: 'w1', english: 'swimmer', chinese: '游泳者' }, w2: { id: 'w2', english: 'friend', chinese: '朋友' }, w3: { id: 'w3', english: 'snake', chinese: '蛇' } }[id])
  });
  assert.equal(diag.totalWrong, 3);
  assert.equal(diag.analyzedInputs, 2);
  assert.ok(diag.rankedPatterns.some(p => p.id === 'double-letter' && p.count >= 1));
  assert.ok(diag.rankedPatterns.some(p => p.id === 'transpose' && p.count >= 1));
  assert.equal(diag.topMistakeWords.length, 3);

  const groups = buildConfusableGroups(sampleWords);
  assert.ok(groups.some(g => g.id === 'quite-quiet' && g.items[0].wordId === 'a4'));

  // Verify ledger detail with { rating, input } passes BACKUP_VERSION = 1 validation
  const id = 'word:s1:0:0';
  const at = Date.UTC(2026, 11, 19, 4, 0, 0);
  assert.equal(validate({
    [LEARNING_EVENT_PREFIX + encodeURIComponent(id)]: {
      version: 1, id, at, day: '2026-12-19', offset: -480,
      mode: 'dictation', itemId: 'starter1-001', label: 'hello',
      kind: 'answer', first: true, assisted: false, correct: false,
      detail: { rating: 'again', input: 'helo' }
    }
  }), true);
});

test('Full app integration: Ctrl+K lookup, #study-tools, #word-lab render cleanly, and NO Feature #6 shortcuts exist', async () => {
  const t = await boot();
  try {
    assert.ok(t.element('#quick-lookup-button'));
    assert.ok(t.element('[data-view="study-tools"]'));
    assert.ok(t.element('[data-view="word-lab"]'));

    // Ctrl+K opens quick lookup dialog
    t.w.document.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    assert.equal(t.element('#quick-lookup-dialog').open, true);
    t.element('#quick-lookup-dialog').close();

    // Navigate to study-tools and switch tabs
    t.click('[data-view="study-tools"]');
    assert.ok(t.element('#page').textContent.includes('模拟小测与默写纸'));
    t.click('[data-tools-tab="autoplay"]');
    assert.ok(t.element('#auto-toggle'));
    t.click('[data-tools-tab="print"]');
    assert.ok(t.element('.print-sheet'));

    // Navigate to word-lab and switch tabs
    t.click('[data-view="word-lab"]');
    assert.ok(t.element('#page').textContent.includes('词形变化与不规则变形'));
    t.click('[data-lab-tab="diagnosis"]');
    assert.ok(t.element('#page').textContent.includes('高频错拼模式诊断'));
    assert.ok(t.element('#page').textContent.includes('易混词对比辨析练'));

    // Verify NO Feature #6 shortcut cheat sheet / 1-4 / Space / Alt+H bindings in app.js
    const appSrc = await readFile(appURL, 'utf8');
    assert.ok(!appSrc.includes('快捷键速查'), 'Feature #6 cheat sheet must not exist');
    assert.ok(!appSrc.includes("e.altKey&&e.key.toLowerCase()==='h'"), 'Feature #6 Alt+H hint shortcut must not exist');

    assert.deepEqual(t.errors, []);
  } finally {
    t.close();
  }
});

test('Audio routing: onlineUSAudioUrl normalizes phrases, direct playback skips fetch, builtin words use online US audio and custom words use local Kokoro', async () => {
  assert.equal(onlineUSAudioUrl('penguin'), 'https://dict.youdao.com/dictvoice?audio=penguin&type=2');
  assert.equal(onlineUSAudioUrl('not ... at all'), 'https://dict.youdao.com/dictvoice?audio=not%20at%20all&type=2');
  assert.equal(onlineUSAudioUrl("to sb's surprise"), "https://dict.youdao.com/dictvoice?audio=to%20one's%20surprise&type=2");
  assert.equal(onlineUSAudioUrl('   '), null);

  let fetched = 0;
  const srcs = [];
  class FakeAudio { constructor(src) { this.src = src; srcs.push(src); } async play() {} pause() {} }
  const player = createAudioController({
    AudioCtor: FakeAudio,
    fetchImpl: () => { fetched++; throw new Error('direct online audio must not call fetch'); },
    urlAPI: URL
  });
  const ok = await player.playFile('https://dict.youdao.com/dictvoice?audio=penguin&type=2', { direct: true });
  assert.equal(ok, true);
  assert.equal(fetched, 0);
  assert.equal(srcs[0], 'https://dict.youdao.com/dictvoice?audio=penguin&type=2');

  const appSrc = await readFile(appURL, 'utf8');
  assert.match(appSrc, /onlineUSAudioUrl\(w\.english\)/);
  assert.match(appSrc, /w\.status==='custom'\)customKokoro\.play/);
});
