import { localDay } from './daily-insights.js?v=1.17.0';

export const SPELLING_MISTAKE_MODES = Object.freeze(['dictation', 'spelling']);

export function buildDailySpellingMistakes(snapshot, { at = Date.now(), modeFilter = 'all', resolveWord = null } = {}) {
  const day = localDay(at);
  const available = snapshot?.available === true && day !== null;
  const filter = ['all', 'dictation', 'spelling'].includes(modeFilter) ? modeFilter : 'all';

  const seen = new Set();
  const events = [];
  for (const raw of Array.isArray(snapshot?.events) ? snapshot.events : []) {
    if (!raw || typeof raw.id !== 'string' || seen.has(raw.id)) continue;
    seen.add(raw.id);
    if (raw.day !== day || raw.kind !== 'answer' || raw.first !== true || !SPELLING_MISTAKE_MODES.includes(raw.mode)) continue;
    events.push(raw);
  }
  events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

  const byWord = new Map();
  for (const event of events) {
    const resolved = typeof resolveWord === 'function' ? resolveWord(event.itemId) : null;
    if (typeof resolveWord === 'function' && (!resolved || resolved.customSentence === true)) continue;

    let entry = byWord.get(event.itemId);
    if (!entry) {
      entry = {
        wordId: event.itemId,
        label: resolved?.english || event.label || event.itemId,
        dictationWrong: 0,
        spellingWrong: 0,
        wrongCount: 0,
        lastWrongAt: null,
        lastDictationWrongAt: null,
        lastSpellingWrongAt: null,
        lastWrongMode: null,
        lastDictationPassAt: null
      };
      byWord.set(event.itemId, entry);
    }

    if (!event.correct) {
      entry.wrongCount++;
      entry.lastWrongAt = event.at;
      entry.lastWrongMode = event.mode;
      if (event.mode === 'dictation') {
        entry.dictationWrong++;
        entry.lastDictationWrongAt = event.at;
      } else if (event.mode === 'spelling') {
        entry.spellingWrong++;
        entry.lastSpellingWrongAt = event.at;
      }
    } else if (event.mode === 'dictation' && !event.assisted) {
      entry.lastDictationPassAt = event.at;
    }
  }

  const allEntries = [...byWord.values()].filter(e => e.wrongCount > 0);
  const allCount = allEntries.length;
  const dictationCount = allEntries.filter(e => e.dictationWrong > 0).length;
  const spellingCount = allEntries.filter(e => e.spellingWrong > 0).length;

  const items = [];
  for (const entry of allEntries) {
    let relevantWrongAt = null;
    if (filter === 'all') relevantWrongAt = entry.lastWrongAt;
    else if (filter === 'dictation' && entry.dictationWrong > 0) relevantWrongAt = entry.lastDictationWrongAt;
    else if (filter === 'spelling' && entry.spellingWrong > 0) relevantWrongAt = entry.lastSpellingWrongAt;
    else continue;

    const passedAfterWrong = entry.lastDictationPassAt !== null && relevantWrongAt !== null && entry.lastDictationPassAt > relevantWrongAt;
    items.push({ ...entry, passedAfterWrong });
  }

  items.sort((a, b) =>
    Number(a.passedAfterWrong) - Number(b.passedAfterWrong)
    || b.wrongCount - a.wrongCount
    || (b.lastWrongAt || 0) - (a.lastWrongAt || 0)
    || a.wordId.localeCompare(b.wordId)
  );

  const passedCount = items.filter(i => i.passedAfterWrong).length;
  const pendingCount = items.length - passedCount;
  return { day, available, modeFilter: filter, allCount, dictationCount, spellingCount, pendingCount, passedCount, items };
}

export function summarizeRedictationSession(snapshot, sessionId, items) {
  const uniqueWordIds = [];
  const seenIds = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const id = item?.wordId;
    if (typeof id === 'string' && !seenIds.has(id)) {
      seenIds.add(id);
      uniqueWordIds.push(id);
    }
  }

  const prefix = 'word:' + sessionId + ':';
  const wrongIds = new Set();
  const correctIds = new Set();
  for (const raw of Array.isArray(snapshot?.events) ? snapshot.events : []) {
    if (!raw || typeof raw.id !== 'string' || !raw.id.startsWith(prefix)) continue;
    if (raw.kind !== 'answer' || raw.first !== true) continue;
    if (raw.correct === true) correctIds.add(raw.itemId);
    else wrongIds.add(raw.itemId);
  }

  const passedIds = [];
  const missedIds = [];
  for (const id of uniqueWordIds) {
    if (correctIds.has(id) && !wrongIds.has(id)) passedIds.push(id);
    else missedIds.push(id);
  }

  return { total: uniqueWordIds.length, passedIds, missedIds };
}
