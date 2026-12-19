export const COURSE_IDS = Object.freeze(['g7a', 'g7b', 'nce1']);
export const DEFAULT_COURSE = 'g7a';
export const normalizeCourseId = id => COURSE_IDS.includes(id) ? id : DEFAULT_COURSE;

function normalizeExternalCourse(id, data, fallbackMeta) {
  const unitsRaw = Array.isArray(data?.units) ? data.units : [];
  const meta = { ...fallbackMeta, ...(data?.metadata || {}) };
  const ready = data?.ready !== false && unitsRaw.some(u => Array.isArray(u.words) && u.words.length > 0);
  const units = unitsRaw.map(unit => ({
    id: unit.id,
    label: unit.label,
    title: unit.title || '',
    lesson: unit.lesson ?? null,
    courseId: id,
    status: 'official-list',
    sourcePdfPage: unit.sourcePdfPage ?? null
  }));
  const words = unitsRaw.flatMap(unit => (Array.isArray(unit.words) ? unit.words : []).map(w => ({
    id: w.id,
    unitId: unit.id,
    groupIds: [unit.id],
    courseId: id,
    english: w.word,
    chinese: w.meaning,
    pos: w.pos || '',
    status: 'official-list',
    caseSensitive: !!w.caseSensitive,
    textbookEntry: w.textbookEntry || w.word,
    sourcePage: w.sourcePage ?? unit.sourcePdfPage ?? null,
    answers: [...new Set([w.word, ...(w.acceptedAnswers || []), ...(w.aliases || [])])],
    memory: w.memory || {
      method: id === 'g7b' ? '教材单词回忆' : '课文生词回忆',
      hint: `结合 ${unit.label}${unit.title ? `（${unit.title}）` : ''} 与中文释义回忆英文拼写。`,
      example: '',
      exampleZh: ''
    },
    hint: w.memory?.hint || `结合 ${unit.label} 与中文释义回忆英文拼写。`
  })));
  const book = {
    ...meta,
    sources: Array.isArray(meta.sources) ? meta.sources : [],
    status: ready ? 'official-list' : 'pending',
    shortLabel: meta.shortLabel || fallbackMeta.shortLabel,
    coverageLabel: meta.coverageLabel || fallbackMeta.coverageLabel || meta.shortLabel,
    totalWords: words.length,
    originalUnitWords: words.length,
    supplementalCount: 0,
    source: meta.source || '',
    sourceLabel: meta.sourceLabel || meta.shortLabel,
    checkedAt: meta.asOf || ''
  };
  return {
    id,
    label: meta.shortLabel || fallbackMeta.shortLabel,
    shortLabel: meta.shortLabel || fallbackMeta.shortLabel,
    description: meta.scope || '',
    ready,
    book,
    units,
    words
  };
}

export function buildCourseCatalog({ g7aBook, g7aUnits, g7aWords, g7bData = null, nce1Data = null }) {
  const g7a = {
    id: 'g7a',
    label: '人教版七年级上册',
    shortLabel: '人教版七年级上册',
    description: g7aBook.scope || '',
    ready: true,
    book: g7aBook,
    units: g7aUnits,
    words: g7aWords
  };
  const g7b = normalizeExternalCourse('g7b', g7bData, {
    title: '人教版七年级下册（2024审定）',
    shortLabel: '人教版七年级下册',
    coverageLabel: '全册单元词表（Unit 1–Unit 8，共 454 词条）',
    edition: '义务教育教科书·英语·七年级下册（2022年版课标修订）',
    scope: '按人教版七年级下册书后 Vocabulary in Each Unit（p.97–p.105）完整录入 Unit 1–Unit 8 全部单词与短语（排除人名）。',
    verification: '已对照全部 9 页教材原图逐条视觉核对录入并校验格式、去重与人名排除规则。'
  });
  const nce1 = normalizeExternalCourse('nce1', nce1Data, {
    title: '新概念英语第一册 · 课文生词与短语',
    shortLabel: '新概念英语第一册',
    coverageLabel: '全册课文生词与短语（Lesson 1–144）',
    edition: '朗文·外研社新概念英语（新版）1 英语初阶',
    scope: '按课提取各课「New words and expressions（生词和短语）」单词与短语。',
    verification: '已逐课核对来源 PDF 生词与短语栏并校验格式。'
  });
  const courses = { g7a, g7b, nce1 };
  const list = [g7a, g7b, nce1];
  const allWords = [...g7a.words, ...g7b.words, ...nce1.words];
  if (new Set(allWords.map(w => w.id)).size !== allWords.length) {
    throw new Error('多教材词库出现重复词项编号，原学习进度未修改。');
  }
  return { courses, list, allWords };
}
