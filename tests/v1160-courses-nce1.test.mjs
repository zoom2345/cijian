import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from './qa-dom.mjs';
import { buildCourseCatalog, COURSE_IDS, DEFAULT_COURSE, normalizeCourseId } from '../src/courses.js';
import { validateStorageRecords as validate, KNOWN_KEYS as K } from '../src/backup-validation.js';
import { fresh, schedule } from '../src/scheduler.js';
import { freshStrength, applyStrength } from '../src/mastery.js';

const appURL = new URL('../src/app.js', import.meta.url);
const rootURL = new URL('../', import.meta.url);
const readJson = async rel => JSON.parse(await readFile(fileURLToPath(new URL(rel, rootURL)), 'utf8'));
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

async function boot({ saved = {}, hash = '#tasks', at = new Date(2026, 11, 19, 12, 0).getTime() } = {}) {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const original = await readFile(appURL, 'utf8');
  const bindings = await appImports(original);
  const source = original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm, '').replaceAll('import.meta.url', JSON.stringify(appURL.href));
  const errors = [], media = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'https://course-qa.invalid/' + hash, runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(w, bindings, { fetch: localFetch, __WORD_GARDEN_NOW__: at });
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
  return {
    w, errors, element, click,
    state: () => JSON.parse(w.localStorage.getItem('word-garden.workspace.v2')),
    close: () => { w.dispatchEvent(new w.Event('pagehide')); dom.window.close(); }
  };
}

test('nce1-vocabulary.json has 115 complete lessons, valid English/Chinese entries, and required Lesson 1 items', async () => {
  const nce1 = await readJson('src/nce1-vocabulary.json');
  assert.equal(nce1.schemaVersion, 1);
  assert.equal(nce1.courseId, 'nce1');
  assert.equal(nce1.ready, true);
  assert.equal(nce1.units.length, 115);

  const ids = new Set();
  let count = 0;
  for (const unit of nce1.units) {
    assert.ok(Array.isArray(unit.words) && unit.words.length > 0, unit.id);
    for (const w of unit.words) {
      assert.ok(!ids.has(w.id), `duplicate id ${w.id}`);
      ids.add(w.id);
      assert.ok(typeof w.word === 'string' && /[A-Za-z]/.test(w.word) && !/[\/\[\]\uFFFD\u0000]/.test(w.word), w.id);
      assert.ok(typeof w.meaning === 'string' && /[\u3400-\u9fff]/u.test(w.meaning) && !/[\uFFFD\u0000]/.test(w.meaning), w.id);
      count++;
    }
  }
  assert.equal(count, nce1.metadata.totalWords);

  const l1 = nce1.units.find(u => u.lesson === 1);
  assert.ok(l1);
  const l1Words = l1.words.map(w => w.word.toLowerCase());
  for (const req of ['excuse', 'me', 'yes', 'is', 'this', 'your', 'handbag', 'pardon', 'it', 'thank you', 'very much']) {
    assert.ok(l1Words.includes(req), `Lesson 1 missing ${req}`);
  }
});

test('buildCourseCatalog builds g7a/g7b/nce1 with zero duplicate word IDs and backup-validation enforces settings.course', async () => {
  assert.deepEqual(COURSE_IDS, ['g7a', 'g7b', 'nce1']);
  assert.equal(normalizeCourseId('nce1'), 'nce1');
  assert.equal(normalizeCourseId('unknown'), DEFAULT_COURSE);

  const g7b = await readJson('src/g7b-vocabulary.json');
  const nce1 = await readJson('src/nce1-vocabulary.json');
  const catalog = buildCourseCatalog({
    g7aBook: { title: 'g7a', scope: 's' },
    g7aUnits: [{ id: 'starter1', label: '教材起始单元1', title: 'Hello!' }],
    g7aWords: [{ id: 'starter1-001', unitId: 'starter1', groupIds: ['starter1'], english: 'unit', chinese: '单元' }],
    g7bData: g7b,
    nce1Data: nce1
  });
  assert.equal(catalog.courses.g7a.ready, true);
  assert.equal(catalog.courses.g7b.ready, false);
  assert.equal(catalog.courses.nce1.ready, true);
  assert.equal(catalog.allWords.length, 1 + nce1.metadata.totalWords);

  const ws = {
    version: 2,
    records: { 'starter1-001': { skills: { meaning: schedule(fresh(), 'good', 1000).record } } },
    settings: { steps: [1, 5], course: 'nce1' },
    memoryStrength: { 'starter1-001': applyStrength(freshStrength(), { id: 'c', skill: 'meaning', rating: 'good', at: 1000 }).state }
  };
  assert.equal(validate({ [K[0]]: ws }), true);
  assert.throws(() => validate({ [K[0]]: { ...ws, settings: { steps: [1, 5], course: 'invalid' } } }), /备份数据无效/);
});

test('settings switches cleanly between g7a, nce1, and g7b without losing progress', async () => {
  const t = await boot();
  try {
    // Starts on g7a
    assert.ok(t.element('.top-context').textContent.includes('人教版七年级上册'));

    // Open settings and switch to nce1
    t.click('#settings-button');
    const select = t.element('#course-select');
    select.value = 'nce1';
    t.element('#course-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    assert.equal(t.state().settings.course, 'nce1');
    assert.ok(t.element('.top-context').textContent.includes('新概念英语第一册'));
    assert.ok(t.element('#page').textContent.includes('Lesson 1'));
    assert.ok(t.element('#course-unit-range'));

    // Start Lesson 1 practice way -> study
    t.click('[data-unit-id="nce1-l001"][data-unit-part="core"]');
    t.click('[data-action="unit-single-start"][data-mode="memory"]');
    assert.equal(t.state().session.items[0].wordId, 'nce1-l001-001');
    const nce1Session = t.state().session;

    // Switch to g7b -> honest pending UI
    t.click('#settings-button');
    t.element('#course-select').value = 'g7b';
    t.element('#course-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    assert.ok(t.element('#page').textContent.includes('待导入'));

    // Quick-switch back to g7a
    t.click('[data-switch-course="g7a"]');
    assert.equal(t.state().settings.course, 'g7a');
    assert.ok(t.element('.top-context').textContent.includes('人教版七年级上册'));
    // Saved nce1 session remains intact and resolvable
    assert.equal(t.state().session.id, nce1Session.id);

    assert.deepEqual(t.errors, []);
  } finally {
    t.close();
  }
});
