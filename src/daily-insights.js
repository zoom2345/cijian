// Additive, device-local evidence only. Existing progress is never migrated or rewritten.
export const DAILY_META_KEY = 'word-garden.daily-insights.v1';
export const LEARNING_EVENT_PREFIX = 'word-garden.learning-event.v1:';
export const DAILY_MODES = Object.freeze([
  ['memory', '翻卡自评'], ['meaning', '翻译辨义'], ['listening', '听力辨义'],
  ['dictation', '听写'], ['spelling', '默写'], ['usage', '语境运用'],
  ['sentence', '句子听写'], ['phrase', '固定搭配'], ['context', '搭配与语境'],
  ['reading', '阅读理解'], ['cloze', '完形填空'], ['analysis', '句子讲解'],
].map(([id, label]) => Object.freeze({ id, label })));
const modes = new Set(DAILY_MODES.map(mode => mode.id));
const kinds = new Set(['answer', 'correction', 'self']);
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isTime = value => Number.isFinite(value) && value >= 0 && value <= 253402214400000;
const isText = (value, max = 600) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const dateText = (year, month, day) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const GOAL_MINUTES = new Set([0, 10, 15, 20, 30, 45, 60]);
const WEEKDAYS = Object.freeze(['周一', '周二', '周三', '周四', '周五', '周六', '周日']);
const safeGoalMinutes = value => GOAL_MINUTES.has(value) ? value : 0;
const validDayTime = (timeDays, timeAvailable, dayKey) => timeAvailable === true && isObject(timeDays)
  && Object.hasOwn(timeDays, dayKey) && Number.isFinite(timeDays[dayKey]) && timeDays[dayKey] >= 0 ? timeDays[dayKey] : null;
const dayEpochNumber = dayKey => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey || '');
  return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : null;
};
export function localDay(at) {
  if (!isTime(at)) return null;
  const date = new Date(at);
  return dateText(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
function dayAtOffset(at, offset) {
  const date = new Date(at - offset * 60000);
  return dateText(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}
function eventValue(value, persisted = false) {
  if (!isObject(value) || !isText(value.id, 1000) || !isTime(value.at) || !modes.has(value.mode)
      || !isText(value.itemId, 1000) || !isText(value.label) || !kinds.has(value.kind)
      || typeof value.first !== 'boolean' || typeof value.assisted !== 'boolean' || typeof value.correct !== 'boolean'
      || (value.relatedId !== undefined && !isText(value.relatedId, 1000))
      || (value.completed !== undefined && typeof value.completed !== 'boolean')
      || (value.completed === true && (value.kind !== 'correction' || !value.correct))) return null;
  try { encodeURIComponent(value.id); } catch { return null; }
  let detail;
  if (value.detail !== undefined) {
    try {
      const json = JSON.stringify(value.detail);
      if (typeof json !== 'string' || json.length > 4000) return null;
      detail = JSON.parse(json);
    } catch { return null; }
  }
  const offset = persisted ? value.offset : new Date(value.at).getTimezoneOffset();
  const day = persisted ? value.day : localDay(value.at);
  if (persisted && (value.version !== 1 || !Number.isInteger(offset) || Math.abs(offset) > 1440
      || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day !== dayAtOffset(value.at, offset))) return null;
  return { version: 1, id: value.id, at: value.at, day, offset, mode: value.mode,
    itemId: value.itemId, label: value.label, kind: value.kind, first: value.first,
    assisted: value.assisted, correct: value.correct,
    ...(value.relatedId !== undefined ? { relatedId: value.relatedId } : {}),
    ...(value.completed !== undefined ? { completed: value.completed } : {}),
    ...(detail !== undefined ? { detail } : {}) };
}
function parseEvent(raw, key) {
  try {
    const event = eventValue(JSON.parse(raw), true);
    return event && key === LEARNING_EVENT_PREFIX + encodeURIComponent(event.id) ? event : null;
  } catch { return null; }
}

export function createLearningLedger({ storage, now = Date.now } = {}) {
  const pending = new Map(), invalidKeys = new Set();
  const rescanOnSnapshot = storage?.rescanOnSnapshot !== false;
  let cached = new Map(), startedAt = null, rejected = 0, storageFailed = false, metaUnknown = false, metaWasSaved = false;
  function scan() {
    const found = new Map();
    try {
      if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function'
          || typeof storage.key !== 'function' || !Number.isSafeInteger(storage.length) || storage.length < 0) throw Error();
      // Every answer has its own key; another tab never replaces a shared event array.
      const keys = new Set();
      for (let index = 0, length = storage.length; index < length; index++) {
        const key = storage.key(index);
        if (typeof key === 'string' && key.startsWith(LEARNING_EVENT_PREFIX)) keys.add(key);
      }
      for (const key of keys) {
        const raw = storage.getItem(key);
        if (raw === null) continue; // A concurrent clear must not manufacture an event.
        const event = parseEvent(raw, key);
        if (event) { found.set(event.id, event); invalidKeys.delete(key); }
        else invalidKeys.add(key);
      }
      cached = found;
      return true;
    } catch { storageFailed = true; return false; }
  }
  function readMeta(canInitialize = false) {
    try {
      const raw = storage?.getItem(DAILY_META_KEY);
      if (raw === null && canInitialize) {
        const at = now();
        if (!isTime(at)) { metaUnknown = true; return; }
        startedAt = at;
        storage.setItem(DAILY_META_KEY, JSON.stringify({ version: 1, startedAt }));
        metaWasSaved = true;
        return;
      }
      if (raw === null && startedAt !== null && !metaWasSaved) return; // A failed initial write remains visibly temporary.
      const meta = typeof raw === 'string' ? JSON.parse(raw) : null;
      if (!isObject(meta) || meta.version !== 1 || !isTime(meta.startedAt)) throw Error('invalid-meta');
      startedAt = meta.startedAt;
      metaWasSaved = true;
    } catch (error) {
      if (error?.message === 'invalid-meta' || error instanceof SyntaxError) {
        invalidKeys.add(DAILY_META_KEY); metaUnknown = true; startedAt = null;
      } else storageFailed = true;
    }
  }
  const initialRead = scan();
  readMeta(initialRead && cached.size === 0 && invalidKeys.size === 0);

  function record(input) {
    const event = eventValue(input);
    if (!event) { rejected++; return false; }
    const key = LEARNING_EVENT_PREFIX + encodeURIComponent(event.id);
    try {
      const raw = storage?.getItem(key);
      if (raw !== null && raw !== undefined) {
        const existing = parseEvent(raw, key);
        if (!existing) {
          invalidKeys.add(key);
          pending.set(event.id, pending.get(event.id) || event);
          return false; // Preserve corrupt bytes for recovery instead of overwriting them.
        }
        cached.set(existing.id, existing); pending.delete(existing.id);
        return true; // First persisted value wins, including across tabs and reloads.
      }
      const firstValue = pending.get(event.id) || event;
      pending.set(firstValue.id, firstValue);
      if (!storage || typeof storage.setItem !== 'function') throw Error();
      storage.setItem(key, JSON.stringify(firstValue));
      cached.set(firstValue.id, firstValue); pending.delete(firstValue.id);
      return true;
    } catch {
      storageFailed = true;
      if (!cached.has(event.id)) pending.set(event.id, pending.get(event.id) || event);
      return false;
    }
  }
  function snapshot() {
    if (rescanOnSnapshot) scan(); readMeta();
    const merged = new Map(pending);
    for (const [id, event] of cached) merged.set(id, event);
    const invalidCount = invalidKeys.size + rejected;
    const available = !storageFailed && !metaUnknown && startedAt !== null && invalidCount === 0;
    return { events: [...merged.values()].map(event => eventValue(event, true)).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)),
      startedAt, available, invalidCount, gap: !available };
  }
  return { record, snapshot };
}

function blankStats() {
  return { total: 0, firstAttempts: 0, independentAttempts: 0, independentCorrect: 0,
    accuracy: null, wrong: 0, assisted: 0, self: 0, corrections: 0,
    correctionCorrect: 0, correctionCompleted: 0 };
}
function summarize(events) {
  const stats = blankStats(), completed = new Set();
  for (const event of events) {
    stats.total++;
    if (event.kind === 'self') stats.self++;
    if (event.kind === 'answer' && event.first) {
      stats.firstAttempts++;
      if (!event.correct) stats.wrong++;
      if (event.assisted) stats.assisted++;
      else {
        stats.independentAttempts++;
        if (event.correct) stats.independentCorrect++;
      }
    }
    if (event.kind === 'correction') {
      stats.corrections++;
      if (event.correct) stats.correctionCorrect++;
      if (event.completed === true && event.correct) completed.add(event.relatedId || event.id);
    }
  }
  stats.correctionCompleted = completed.size;
  stats.accuracy = stats.independentAttempts ? 100 * stats.independentCorrect / stats.independentAttempts : null;
  return stats;
}
function parseSnapshotEvents(snapshot) {
  const source = isObject(snapshot) ? snapshot : {};
  const seen = new Set(), events = [], eventsByDay = new Map();
  let invalidCount = Number.isSafeInteger(source.invalidCount) && source.invalidCount >= 0 ? source.invalidCount : 1;
  if (!Array.isArray(source.events)) invalidCount++;
  for (const raw of Array.isArray(source.events) ? source.events : []) {
    const event = eventValue(raw, true);
    if (!event) { invalidCount++; continue; }
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    events.push(event);
    if (!eventsByDay.has(event.day)) eventsByDay.set(event.day, []);
    eventsByDay.get(event.day).push(event);
  }
  const startedAt = isTime(source.startedAt) ? source.startedAt : null;
  return { source, events, eventsByDay, startedAt, invalidCount, gap: source.gap === true };
}

export function buildStudyStreak({ eventsByDay = new Map(), timeDays = null, timeAvailable = true, at = Date.now(), goalMinutes = 0 } = {}) {
  const todayKey = localDay(at);
  if (todayKey === null) return null;
  const eventsMap = eventsByDay instanceof Map ? eventsByDay : new Map();
  const validGoal = safeGoalMinutes(goalMinutes), goalMs = validGoal * 60000;
  const date = new Date(at);
  const year = date.getFullYear(), month = date.getMonth(), dayNum = date.getDate();
  const keyAtOffset = delta => {
    const d = new Date(year, month, dayNum + delta);
    return { key: dateText(d.getFullYear(), d.getMonth() + 1, d.getDate()), date: d };
  };
  const isDayActive = dayKey => {
    const tMs = validDayTime(timeDays, timeAvailable, dayKey);
    return (tMs !== null && tMs >= 60000) || (eventsMap.get(dayKey)?.length || 0) > 0;
  };
  const todayActive = isDayActive(todayKey);
  let current = 0;
  for (let offset = todayActive ? 0 : -1, steps = 0; steps < 3660; offset--, steps++) {
    if (isDayActive(keyAtOffset(offset).key)) current++;
    else break;
  }
  const activeDayKeys = new Set();
  for (const [k, list] of eventsMap) {
    if (Array.isArray(list) && list.length > 0 && dayEpochNumber(k) !== null) activeDayKeys.add(k);
  }
  if (timeAvailable === true && isObject(timeDays)) {
    for (const [k, ms] of Object.entries(timeDays)) {
      if (dayEpochNumber(k) !== null && Number.isFinite(ms) && ms >= 60000) activeDayKeys.add(k);
    }
  }
  const sortedEpochs = [...activeDayKeys].map(dayEpochNumber).sort((a, b) => a - b);
  let longest = current, run = 0, prevEpoch = null;
  for (const epoch of sortedEpochs) {
    run = prevEpoch !== null && epoch === prevEpoch + 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prevEpoch = epoch;
  }
  let activeDays30 = 0;
  for (let i = 0; i < 30; i++) {
    if (isDayActive(keyAtOffset(-i).key)) activeDays30++;
  }
  const todayDow = (date.getDay() + 6) % 7;
  const calendar = [];
  for (let idx = 0; idx < 42; idx++) {
    const delta = -todayDow - 35 + idx;
    const { key: cellKey, date: cellDate } = keyAtOffset(delta);
    const isFuture = delta > 0, isToday = delta === 0;
    const cellTimeMs = isFuture ? null : validDayTime(timeDays, timeAvailable, cellKey);
    const active = !isFuture && isDayActive(cellKey);
    const goalMet = !isFuture && validGoal > 0 && cellTimeMs !== null && cellTimeMs >= goalMs;
    calendar.push({ day: cellKey, dayOfMonth: cellDate.getDate(), active, goalMet, isToday, isFuture, timeMs: cellTimeMs });
  }
  const todayMs = validDayTime(timeDays, timeAvailable, todayKey);
  const goalMet = validGoal > 0 && todayMs !== null && todayMs >= goalMs;
  const goalProgress = validGoal > 0 && timeAvailable === true ? Math.min(1, (todayMs || 0) / goalMs) : null;
  return { current, longest, activeDays30, todayActive, todayMs, goalMinutes: validGoal, goalMs, goalMet, goalProgress, calendar };
}

export function buildDailyReport(snapshot, { at = Date.now(), timeMs = null, timeAvailable = true, timeDays = null, dueCount = 0, goalMinutes = 0 } = {}) {
  const day = localDay(at);
  const { source, eventsByDay, startedAt, invalidCount } = parseSnapshotEvents(snapshot);
  const today = day === null ? [] : (eventsByDay.get(day) || []);
  const available = source.available === true && startedAt !== null && invalidCount === 0 && day !== null;
  const date = day === null ? null : new Date(at);
  const dayStart = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() : null;
  const trend7d = date ? Array.from({ length: 7 }, (_, index) => {
    const offset = 6 - index;
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
    const dKey = dateText(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const dayEvents = eventsByDay.get(dKey) || [];
    const knownTime = validDayTime(timeDays, timeAvailable, dKey);
    const dayTimeMs = knownTime !== null ? knownTime
      : offset === 0 && timeAvailable === true && Number.isFinite(timeMs) && timeMs >= 0 ? timeMs : null;
    return { day: dKey, shortLabel: `${d.getMonth() + 1}/${d.getDate()}`, isToday: offset === 0, timeMs: dayTimeMs, ...summarize(dayEvents) };
  }) : [];
  const streak = day === null ? null : buildStudyStreak({ eventsByDay, timeDays, timeAvailable, at, goalMinutes });
  const priorities = new Map();
  for (const event of today) {
    if (event.kind !== 'answer' || !event.first) continue;
    const key = JSON.stringify([event.mode, event.itemId]);
    const item = priorities.get(key) || { mode: event.mode, itemId: event.itemId, label: event.label,
      wrong: 0, independentCorrect: 0, correctionCompleted: 0, samples: 0, errors: new Set(), completed: new Set() };
    item.samples++;
    if (!event.correct) { item.wrong++; item.errors.add(event.id); }
    else if (!event.assisted) item.independentCorrect++;
    priorities.set(key, item);
  }
  for (const event of today) {
    if (event.kind !== 'correction' || !event.correct || event.completed !== true || !event.relatedId) continue;
    const item = priorities.get(JSON.stringify([event.mode, event.itemId]));
    if (item?.errors.has(event.relatedId)) item.completed.add(event.relatedId);
  }
  const ranked = [...priorities.values()].filter(item => item.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || a.mode.localeCompare(b.mode) || a.itemId.localeCompare(b.itemId))
    .map(item => ({ mode: item.mode, itemId: item.itemId, label: item.label,
      wrong: item.wrong, independentCorrect: item.independentCorrect, correctionCompleted: item.completed.size,
      reason: `今日已记录${item.samples}次首答，${item.wrong}次答错，${item.independentCorrect}次独立答对；${item.completed.size}项对应错误完成订正。样本仅代表这些作答，完成订正不等于已经掌握。` }));
  return { day, startedAt, available, invalidCount,
    partial: !available || source.gap === true || startedAt === null || dayStart === null || startedAt >= dayStart,
    timeMs: timeAvailable === true && Number.isFinite(timeMs) && timeMs >= 0 ? timeMs : null,
    dueCount: Number.isSafeInteger(dueCount) && dueCount >= 0 ? dueCount : null,
    ...summarize(today), modes: DAILY_MODES.map(mode => ({ ...mode, ...summarize(today.filter(event => event.mode === mode.id)) })),
    trend7d,
    streak,
    priorities: ranked };
}

function summarizeWeekRange(startDate, { todayMidnight, eventsByDay, timeDays, timeAvailable }) {
  const days = [], weekEvents = [];
  let activeDays = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const dKey = dateText(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const msMidnight = d.getTime();
    const isToday = msMidnight === todayMidnight;
    const isFuture = msMidnight > todayMidnight;
    const dayEvents = isFuture ? [] : (eventsByDay.get(dKey) || []);
    const dayTimeMs = isFuture ? null : validDayTime(timeDays, timeAvailable, dKey);
    const active = !isFuture && ((dayTimeMs !== null && dayTimeMs >= 60000) || dayEvents.length > 0);
    if (active) activeDays++;
    if (!isFuture) weekEvents.push(...dayEvents);
    days.push({
      day: dKey, weekday: WEEKDAYS[i], shortLabel: `${d.getMonth() + 1}/${d.getDate()}`,
      isToday, isFuture, timeMs: dayTimeMs, active, ...summarize(dayEvents)
    });
  }
  const timeMs = timeAvailable === true
    ? days.filter(x => !x.isFuture && x.timeMs !== null).reduce((sum, x) => sum + x.timeMs, 0)
    : null;
  return { days, weekEvents, totals: { ...summarize(weekEvents), timeMs, activeDays } };
}

export function buildWeeklyReport(snapshot, { at = Date.now(), weekOffset = 0, timeDays = null, timeAvailable = true, masteredCount = null, learnedCount = null, totalWords = null } = {}) {
  const safeAt = isTime(at) ? at : Date.now();
  const safeOffset = Number.isFinite(weekOffset) ? Math.max(0, Math.min(52, Math.trunc(weekOffset))) : 0;
  const { source, events, eventsByDay, startedAt, invalidCount, gap } = parseSnapshotEvents(snapshot);
  const available = source.available === true && startedAt !== null && invalidCount === 0;
  const d0 = new Date(safeAt);
  const dow = (d0.getDay() + 6) % 7;
  const todayMidnight = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime();
  const weekStartDate = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - dow - 7 * safeOffset);
  const weekEndDate = new Date(weekStartDate.getFullYear(), weekStartDate.getMonth(), weekStartDate.getDate() + 6);
  const prevStartDate = new Date(weekStartDate.getFullYear(), weekStartDate.getMonth(), weekStartDate.getDate() - 7);
  const weekStartMs = weekStartDate.getTime();
  const weekStart = dateText(weekStartDate.getFullYear(), weekStartDate.getMonth() + 1, weekStartDate.getDate());
  const weekEnd = dateText(weekEndDate.getFullYear(), weekEndDate.getMonth() + 1, weekEndDate.getDate());
  const rangeLabel = `${weekStartDate.getMonth() + 1}月${weekStartDate.getDate()}日 – ${weekEndDate.getMonth() + 1}月${weekEndDate.getDate()}日`;

  const current = summarizeWeekRange(weekStartDate, { todayMidnight, eventsByDay, timeDays, timeAvailable });
  const prev = summarizeWeekRange(prevStartDate, { todayMidnight, eventsByDay, timeDays, timeAvailable });

  const modes = DAILY_MODES
    .map(mode => ({ ...mode, ...summarize(current.weekEvents.filter(event => event.mode === mode.id)) }))
    .filter(mode => mode.total > 0);

  const firstEventByItem = new Map();
  for (const event of events) {
    const existing = firstEventByItem.get(event.itemId);
    if (!existing || event.at < existing.at) firstEventByItem.set(event.itemId, event);
  }
  const weekDaySet = new Set(current.days.filter(d => !d.isFuture).map(d => d.day));
  let newItems = 0;
  for (const firstEvent of firstEventByItem.values()) {
    if (weekDaySet.has(firstEvent.day)) newItems++;
  }
  const newItemsReliable = available && startedAt !== null && startedAt <= weekStartMs;

  const mistakeMap = new Map();
  for (const event of current.weekEvents) {
    if (event.kind !== 'answer' || !event.first) continue;
    const key = JSON.stringify([event.mode, event.itemId]);
    const entry = mistakeMap.get(key) || { mode: event.mode, itemId: event.itemId, label: event.label, wrong: 0, attempts: 0 };
    entry.attempts++;
    if (!event.correct) entry.wrong++;
    mistakeMap.set(key, entry);
  }
  const mistakes = [...mistakeMap.values()]
    .filter(item => item.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || a.mode.localeCompare(b.mode) || a.itemId.localeCompare(b.itemId))
    .slice(0, 10);

  const safeInt = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const partial = !available || gap || startedAt === null || startedAt > weekStartMs;
  return {
    weekOffset: safeOffset,
    weekStart,
    weekEnd,
    rangeLabel,
    available,
    invalidCount,
    partial,
    days: current.days,
    totals: current.totals,
    previous: prev.totals,
    modes,
    newItems,
    newItemsReliable,
    mistakes,
    masteredCount: safeInt(masteredCount),
    learnedCount: safeInt(learnedCount),
    totalWords: safeInt(totalWords),
  };
}
