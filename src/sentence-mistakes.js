import { localDay } from './daily-insights.js?v=1.15.6';
import { mistakeItems } from './scheduler.js';

export const SENTENCE_MISTAKE_MODES = Object.freeze(['sentence', 'dictation', 'spelling']);

export function buildDailySentenceMistakes(snapshot, { at = Date.now(), statusFilter = 'all', resolveSentence = null } = {}) {
  const day = localDay(at);
  const available = snapshot?.available === true && day !== null;
  const filter = ['all', 'pending', 'passed'].includes(statusFilter) ? statusFilter : 'all';

  const seen = new Set();
  const events = [];
  for (const raw of Array.isArray(snapshot?.events) ? snapshot.events : []) {
    if (!raw || typeof raw.id !== 'string' || seen.has(raw.id)) continue;
    seen.add(raw.id);
    if (raw.day !== day || raw.kind !== 'answer' || raw.first !== true || !SENTENCE_MISTAKE_MODES.includes(raw.mode)) continue;
    events.push(raw);
  }
  events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

  const bySentence = new Map();
  for (const event of events) {
    const resolved = typeof resolveSentence === 'function' ? resolveSentence(event.itemId) : null;
    if (event.mode !== 'sentence') {
      if (typeof resolveSentence !== 'function' || !resolved || resolved.customSentence !== true) continue;
    } else if (typeof resolveSentence === 'function' && !resolved) {
      continue;
    }

    let entry = bySentence.get(event.itemId);
    if (!entry) {
      entry = {
        sentenceId: event.itemId,
        label: resolved?.english || event.label || event.itemId,
        sentenceDictationWrong: 0,
        dictationWrong: 0,
        spellingWrong: 0,
        wrongCount: 0,
        lastWrongAt: null,
        lastPassAt: null
      };
      bySentence.set(event.itemId, entry);
    }

    if (!event.correct) {
      entry.wrongCount++;
      entry.lastWrongAt = event.at;
      if (event.mode === 'sentence') entry.sentenceDictationWrong++;
      else if (event.mode === 'dictation') entry.dictationWrong++;
      else if (event.mode === 'spelling') entry.spellingWrong++;
    } else if ((event.mode === 'sentence' || event.mode === 'dictation') && !event.assisted) {
      entry.lastPassAt = event.at;
    }
  }

  const allEntries = [...bySentence.values()].filter(e => e.wrongCount > 0).map(entry => ({
    ...entry,
    passedAfterWrong: entry.lastPassAt !== null && entry.lastWrongAt !== null && entry.lastPassAt > entry.lastWrongAt
  }));

  allEntries.sort((a, b) =>
    Number(a.passedAfterWrong) - Number(b.passedAfterWrong)
    || b.wrongCount - a.wrongCount
    || (b.lastWrongAt || 0) - (a.lastWrongAt || 0)
    || a.sentenceId.localeCompare(b.sentenceId)
  );

  const allCount = allEntries.length;
  const passedCount = allEntries.filter(i => i.passedAfterWrong).length;
  const pendingCount = allCount - passedCount;
  const items = filter === 'all'
    ? allEntries
    : filter === 'pending'
      ? allEntries.filter(i => !i.passedAfterWrong)
      : allEntries.filter(i => i.passedAfterWrong);

  return { day, available, statusFilter: filter, allCount, pendingCount, passedCount, items };
}

export function collectDictationPageMistakes(sentences = [], sentenceDictationRoot = null) {
  const progressMap = sentenceDictationRoot?.items;
  if (!progressMap || typeof progressMap !== 'object') return [];

  const list = [];
  for (const s of Array.isArray(sentences) ? sentences : []) {
    if (!s?.id) continue;
    const p = progressMap[s.id];
    if (!p || typeof p !== 'object') continue;
    const latestWrong = p.result?.correct === false;
    const neverPassed = (p.attempts || 0) > 0 && (p.correctCount || 0) === 0;
    if (!latestWrong && !neverPassed) continue;
    list.push({
      sentenceId: s.id,
      english: s.english || '',
      chinese: s.chinese || '',
      attempts: p.attempts || 0,
      wrongCount: Math.max(1, (p.attempts || 0) - (p.correctCount || 0)),
      lastAt: p.result?.at || null
    });
  }

  list.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0) || b.wrongCount - a.wrongCount || a.sentenceId.localeCompare(b.sentenceId));
  return list;
}

export function collectScheduledSentenceMistakes(sentences = [], records = {}, skill = undefined, masteredFn = () => false) {
  const filtered = (Array.isArray(sentences) ? sentences : []).filter(s => s && !masteredFn(s));
  return mistakeItems(filtered, records, skill).filter(item => item.skill !== 'usage');
}

export function sentenceMistakeBadgeCount({ dailySummary = null, scheduledMistakes = [], dictationPageMistakes = [] } = {}) {
  const ids = new Set();
  for (const item of dailySummary?.items || []) {
    if (!item.passedAfterWrong && item.sentenceId) ids.add(item.sentenceId);
  }
  for (const item of scheduledMistakes || []) {
    if (item?.wordId) ids.add(item.wordId);
  }
  for (const item of dictationPageMistakes || []) {
    if (item?.sentenceId) ids.add(item.sentenceId);
  }
  return ids.size;
}
