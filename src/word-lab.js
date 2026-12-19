import { isCorrectAnswer } from './engine.js';
import { alignSpelling, spellingDiffHTML } from './spelling-diff.js';
import { normalizeEnglish } from './dictionary.js';

const defaultEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CURATED_IRREGULAR_PLURALS = [
  ['wolf', 'wolves', 'n. 狼（以 f/fe 结尾变 ves）'],
  ['leaf', 'leaves', 'n. 叶子（以 f/fe 结尾变 ves）'],
  ['snowman', 'snowmen', 'n. 雪人（man → men）'],
  ['fisherman', 'fishermen', 'n. 渔夫（man → men）'],
  ['child', 'children', 'n. 孩子（不规则复数）'],
  ['tooth', 'teeth', 'n. 牙齿（oo → ee）'],
  ['foot', 'feet', 'n. 脚（oo → ee）'],
  ['mouse', 'mice', 'n. 老鼠（不规则复数）'],
  ['goose', 'geese', 'n. 鹅（oo → ee）'],
  ['strawberry', 'strawberries', 'n. 草莓（辅音+y 变 ies）'],
  ['diary', 'diaries', 'n. 日记（辅音+y 变 ies）'],
  ['sandwich', 'sandwiches', 'n. 三明治（ch 结尾加 es）'],
  ['dish', 'dishes', 'n. 菜肴；盘子（sh 结尾加 es）'],
  ['fox', 'foxes', 'n. 狐狸（x 结尾加 es）']
];

const CURATED_IRREGULAR_PAST = [
  ['teach', 'taught', 'v. 教'],
  ['bite', 'bit', 'v. 咬'],
  ['lay', 'laid', 'v. 下（蛋）；放置'],
  ['go', 'went', 'v. 去'],
  ['come', 'came', 'v. 来'],
  ['take', 'took', 'v. 拿；带'],
  ['make', 'made', 'v. 制作；使'],
  ['give', 'gave', 'v. 给'],
  ['see', 'saw', 'v. 看见'],
  ['eat', 'ate', 'v. 吃'],
  ['drink', 'drank', 'v. 喝'],
  ['buy', 'bought', 'v. 买'],
  ['bring', 'brought', 'v. 带来'],
  ['think', 'thought', 'v. 想；认为'],
  ['write', 'wrote', 'v. 写'],
  ['swim', 'swam', 'v. 游泳'],
  ['run', 'ran', 'v. 跑'],
  ['sing', 'sang', 'v. 唱'],
  ['speak', 'spoke', 'v. 说'],
  ['know', 'knew', 'v. 知道'],
  ['get', 'got', 'v. 得到'],
  ['have', 'had', 'v. 有'],
  ['find', 'found', 'v. 找到'],
  ['leave', 'left', 'v. 离开；留下'],
  ['keep', 'kept', 'v. 保持'],
  ['feel', 'felt', 'v. 感觉'],
  ['tell', 'told', 'v. 告诉'],
  ['say', 'said', 'v. 说'],
  ['feed', 'fed', 'v. 喂养'],
  ['hang', 'hung', 'v. 悬挂'],
  ['become', 'became', 'v. 变成；成为'],
  ['build', 'built', 'v. 建造'],
  ['understand', 'understood', 'v. 理解'],
  ['lose', 'lost', 'v. 输掉；丢失'],
  ['ride', 'rode', 'v. 骑'],
  ['hold', 'held', 'v. 拿着；抓住'],
  ['shine', 'shone', 'v. 发光；照耀'],
  ['drive', 'drove', 'v. 开车；驾驶'],
  ['lie', 'lied', 'v. 撒谎（规则过去式 lied；“躺”为 lay）']
];

const CURATED_FAMILIES = [
  ['danger', 'dangerous', '名词 → 形容词（加 -ous）', 'n. 危险 → adj. 危险的'],
  ['play', 'playful', '动词/名词 → 形容词（加 -ful）', 'v. 玩 → adj. 爱玩的'],
  ['swim', 'swimmer', '动词 → 动作执行者（双写 m 加 -er）', 'v. 游泳 → n. 游泳者'],
  ['friend', 'friendly', '名词 → 形容词（加 -ly）', 'n. 朋友 → adj. 友好的'],
  ['happy', 'unhappy', '形容词反义词（前缀 un-）', 'adj. 快乐的 → adj. 不快乐的'],
  ['tidy', 'untidy', '形容词反义词（前缀 un-）', 'adj. 整洁的 → adj. 不整洁的'],
  ['quiet', 'quietly', '形容词 → 副词（加 -ly）', 'adj. 安静的 → adv. 安静地'],
  ['quick', 'quickly', '形容词 → 副词（加 -ly）', 'adj. 快速的 → adv. 快速地'],
  ['slow', 'slowly', '形容词 → 副词（加 -ly）', 'adj. 缓慢的 → adv. 缓慢地'],
  ['bright', 'brightly', '形容词 → 副词（加 -ly）', 'adj. 明亮的 → adv. 明亮地'],
  ['heavy', 'heavily', '形容词 → 副词（y 变 i 加 -ly）', 'adj. 沉重的 → adv. 大量地'],
  ['sudden', 'suddenly', '形容词 → 副词（加 -ly）', 'adj. 突然的 → adv. 突然地'],
  ['certain', 'certainly', '形容词 → 副词（加 -ly）', 'adj. 确定的 → adv. 当然'],
  ['final', 'finally', '形容词 → 副词（加 -ly）', 'adj. 最后的 → adv. 终于'],
  ['hope', 'hopefully', '动词/名词 → 副词（-ful + -ly）', 'v. 希望 → adv. 有希望地'],
  ['power', 'powerful', '名词 → 形容词（加 -ful）', 'n. 力量 → adj. 强大的'],
  ['colour', 'colourful', '名词 → 形容词（加 -ful）', 'n. 颜色 → adj. 色彩鲜艳的'],
  ['luck', 'lucky', '名词 → 形容词（加 -y）', 'n. 运气 → adj. 幸运的'],
  ['snow', 'snowy', '名词 → 形容词（加 -y）', 'n. 雪 → adj. 下雪的'],
  ['storm', 'stormy', '名词 → 形容词（加 -y）', 'n. 暴风雨 → adj. 有暴风雨的'],
  ['sleep', 'sleepy', '动词 → 形容词（加 -y）', 'v. 睡觉 → adj. 困倦的'],
  ['health', 'healthy', '名词 → 形容词（加 -y）', 'n. 健康 → adj. 健康的'],
  ['help', 'helpful', '动词/名词 → 形容词（加 -ful）', 'v. 帮助 → adj. 有帮助的'],
  ['use', 'useful', '动词/名词 → 形容词（加 -ful）', 'v. 使用 → adj. 有用的'],
  ['magic', 'magical', '名词 → 形容词（加 -al）', 'n. 魔法 → adj. 神奇的'],
  ['balance', 'balanced', '名词/动词 → 形容词（加 -d）', 'n. 平衡 → adj. 均衡的'],
  ['tour', 'tourist', '名词/动词 → 人（加 -ist）', 'n. 旅行 → n. 观光客'],
  ['art', 'artist', '名词 → 人（加 -ist）', 'n. 艺术 → n. 艺术家'],
  ['act', 'actor', '动词 → 职业（加 -or）', 'v. 表演 → n. 演员'],
  ['hunt', 'hunter', '动词 → 人（加 -er）', 'v. 打猎 → n. 猎人'],
  ['wait', 'waiter', '动词 → 职业（加 -er）', 'v. 等待 → n. （男）服务员'],
  ['wait', 'waitress', '动词 → 女服务员（-ress）', 'v. 等待 → n. 女服务员'],
  ['direct', 'direction', '动词/形容词 → 名词（加 -ion）', 'v. 指导 → n. 方向'],
  ['exhibit', 'exhibition', '动词 → 名词（加 -ion）', 'v. 展览 → n. 展览'],
  ['describe', 'description', '动词 → 名词（-be → -ption）', 'v. 描述 → n. 描述'],
  ['freeze', 'freezing', '动词 → 形容词（去 e 加 -ing）', 'v. 结冰 → adj. 极冷的'],
  ['tire', 'tiring', '动词 → 形容词（去 e 加 -ing）', 'v. 使疲倦 → adj. 累人的'],
  ['fish', 'fishing', '动词/名词 → 动名词/活动', 'n. 鱼 → n. 钓鱼'],
  ['skateboard', 'skateboarding', '名词 → 运动名称（加 -ing）', 'n. 滑板 → n. 滑板运动']
];

const CURATED_CONFUSABLES = [
  {
    id: 'quite-quiet',
    note: 'quite（相当，e 在最后） vs quiet（安静的，e 在 t 前）',
    items: [
      { word: 'quite', hint: 'adv. 相当；完全' },
      { word: 'quiet', hint: 'adj. 安静的' }
    ]
  },
  {
    id: 'practice-practise',
    note: '英式英语中 practice 作名词、practise 作动词；美式英语均可写 practice。',
    items: [
      { word: 'practice', hint: 'n. 练习；实践' },
      { word: 'practise', hint: 'v. 训练；练习（英式）' }
    ]
  },
  {
    id: 'though-through-thought',
    note: '注意 r 与结尾 t：through 多 r 表“穿过”，thought 结尾 t 表“想法”。',
    items: [
      { word: 'though', hint: 'conj. 虽然；尽管' },
      { word: 'through', hint: 'prep. 穿过；凭借' },
      { word: 'thought', hint: 'n. 想法（也是 think 过去式）' }
    ]
  },
  {
    id: 'diary-dairy',
    note: 'diary（日记，i 在前） vs dairy（乳制品，a 在前）。',
    items: [
      { word: 'diary', hint: 'n. 日记；日记本' },
      { word: 'dairy', hint: 'n. 乳制品' }
    ]
  },
  {
    id: 'hard-hardly',
    note: 'hardly 不是 hard 的副词，而是“几乎不”。',
    items: [
      { word: 'hard', hint: 'adj. 困难的；努力的' },
      { word: 'hardly', hint: 'adv. 几乎不；几乎没有' }
    ]
  },
  {
    id: 'lose-loose',
    note: 'lose（丢失/输掉，单个 o） vs loose（宽松的，双 o）。',
    items: [
      { word: 'lose', hint: 'v. 输掉；丢失' },
      { word: 'loose', hint: 'adj. 松的；宽松的' }
    ]
  },
  {
    id: 'pour-poor',
    note: 'pour（倾倒，ou） vs poor（贫穷的/不好的，oo）。',
    items: [
      { word: 'pour', hint: 'v. 倾倒；倒出' },
      { word: 'poor', hint: 'adj. 不好的；贫穷的' }
    ]
  },
  {
    id: 'story-stormy',
    note: 'stormy 多了一个 m，表示“有暴风雨的”。',
    items: [
      { word: 'story', hint: 'n. 故事' },
      { word: 'stormy', hint: 'adj. 有暴风雨的' }
    ]
  },
  {
    id: 'sometime-sometimes-some-day',
    note: 'sometime（某个时候）/ sometimes（有时）/ some day（将来的某一天）。',
    items: [
      { word: 'sometime', hint: 'adv. 在某个时候' },
      { word: 'sometimes', hint: 'adv. 有时' },
      { word: 'some day', hint: '将来；有朝一日' }
    ]
  },
  {
    id: 'too-many-too-much',
    note: 'too many + 可数名词复数；too much + 不可数名词。',
    items: [
      { word: 'too many', hint: '太多（修饰可数名词复数）' },
      { word: 'too much', hint: '太多（修饰不可数名词）' }
    ]
  },
  {
    id: 'look-phrases',
    note: '注意介词搭配：look after（照顾）、look for（寻找）、look forward to（盼望）。',
    items: [
      { word: 'look after', hint: '照顾' },
      { word: 'look for', hint: '寻找' },
      { word: 'look forward to', hint: '盼望' }
    ]
  },
  {
    id: 'end-phrases',
    note: 'in the end（最终，不接 of）；at the end（在末尾，常接 of ...）。',
    items: [
      { word: 'in the end', hint: '最后；终究' },
      { word: 'at the end', hint: '最后；在末尾（常加 of）' }
    ]
  },
  {
    id: 'think-phrases',
    note: 'think of（想起/认为）；think about（思考/考虑）。',
    items: [
      { word: 'think of', hint: '考虑；想起' },
      { word: 'think about', hint: '思考；考虑' }
    ]
  },
  {
    id: 'affect-effect',
    note: 'affect 常用作动词“影响”；effect 常用作名词“效果/影响”。',
    items: [
      { word: 'affect', hint: 'v. 影响' },
      { word: 'effect', hint: 'n. 影响；效果' }
    ]
  },
  {
    id: 'leave-live',
    note: 'leave（离开，ea 长音 /iː/） vs live（居住，i 短音 /ɪ/）。',
    items: [
      { word: 'leave', hint: 'v. 离开；留下' },
      { word: 'live', hint: 'v. 居住；生活' }
    ]
  },
  {
    id: 'pair-pear',
    note: '同音异形词：pair（一双） vs pear（梨）。',
    items: [
      { word: 'pair', hint: 'n. 一双；一对' },
      { word: 'pear', hint: 'n. 梨' }
    ]
  }
];

export function extractTextbookInflections(allWords = []) {
  const results = [];
  const seen = new Set();
  for (const w of allWords) {
    const entry = String(w.textbookEntry || '');
    const plural = /^([A-Za-z]+)\s*\(pl\.\s*([A-Za-z]+)\)/.exec(entry);
    if (plural) {
      const key = `plural:${plural[1].toLowerCase()}:${plural[2].toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          category: 'plural',
          base: plural[1],
          target: plural[2],
          label: '不规则复数',
          explanationZh: `${plural[1]}（${w.chinese}）的复数形式是 ${plural[2]}（教材词表标注）。`,
          source: '教材词表'
        });
      }
      continue;
    }
    const past = /^([A-Za-z]+)\s*\(([a-z]+)\)$/.exec(entry);
    if (past && !['doubles', 'pl'].includes(past[2].toLowerCase())) {
      const key = `past:${past[1].toLowerCase()}:${past[2].toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          category: 'past',
          base: past[1],
          target: past[2],
          label: '不规则过去式',
          explanationZh: `${past[1]}（${w.chinese}）的过去式是 ${past[2]}（教材词表标注）。`,
          source: '教材词表'
        });
      }
    }
  }
  return results;
}

export function wordMorphologyHints(word, allWords = []) {
  if (!word?.english) return [];
  const key = normalizeEnglish(word.english);
  const hints = [];
  const seen = new Set();
  const push = item => {
    const k = `${item.label}:${item.text}`;
    if (!seen.has(k)) { seen.add(k); hints.push(item); }
  };

  for (const inf of extractTextbookInflections(allWords)) {
    if (normalizeEnglish(inf.base) === key) {
      push({ label: inf.label, text: `${inf.base} → ${inf.target}` });
    }
  }
  for (const [b, t] of CURATED_IRREGULAR_PLURALS) {
    if (b === key) push({ label: '复数变形', text: `${b} → ${t}` });
    else if (t === key) push({ label: '单数原形', text: `${t} ← ${b}` });
  }
  for (const [b, t] of CURATED_IRREGULAR_PAST) {
    if (b === key) push({ label: '过去式', text: `${b} → ${t}` });
    else if (t === key) push({ label: '动词原形', text: `${t} ← ${b}` });
  }
  for (const [b, d, rule] of CURATED_FAMILIES) {
    if (b === key) push({ label: '同族派生', text: `${b} → ${d}（${rule}）` });
    else if (d === key) push({ label: '词根/原词', text: `${d} ← ${b}（${rule}）` });
  }
  return hints;
}

export function buildMorphologyQuestions({ allWords = [], category = 'all' } = {}) {
  const items = [];
  const seen = new Set();
  const add = item => {
    const k = `${item.category}:${item.base.toLowerCase()}:${item.target.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    items.push({ id: k, ...item });
  };

  for (const inf of extractTextbookInflections(allWords)) {
    add({
      category: inf.category,
      base: inf.base,
      target: inf.target,
      prompt: inf.category === 'plural'
        ? `写出「${inf.base}」的复数形式`
        : `写出「${inf.base}」的过去式`,
      explanationZh: inf.explanationZh
    });
  }
  for (const [base, target, zh] of CURATED_IRREGULAR_PLURALS) {
    add({
      category: 'plural',
      base,
      target,
      prompt: `写出「${base}」的复数形式（${zh}）`,
      explanationZh: `${base} 的复数是 ${target}。`
    });
  }
  for (const [base, target, zh] of CURATED_IRREGULAR_PAST) {
    add({
      category: 'past',
      base,
      target,
      prompt: `写出「${base}」的过去式（${zh}）`,
      explanationZh: `${base} 的过去式是 ${target}。`
    });
  }
  for (const [base, target, rule, zh] of CURATED_FAMILIES) {
    add({
      category: 'family',
      base,
      target,
      prompt: `根据「${base}」写出对应派生词（${rule}）`,
      explanationZh: `${base} → ${target}（${zh}）。`
    });
  }

  return category === 'all' ? items : items.filter(x => x.category === category);
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

export function classifyWordStructureTags(english = '') {
  const s = String(english || '').trim();
  const tags = [];
  if (/(.)\1/i.test(s)) tags.push('含双写字母');
  if (/\s/.test(s)) tags.push('多词短语');
  if (/[A-Za-z]-/.test(s)) tags.push('含连字符');
  if (/(?:ough|augh|igh|kn|wr|mb|tion|sion|ie|ei)/i.test(s)) tags.push('含易漏/易混字母组合');
  if (/(?:our|ise|re|grey)$/i.test(s)) tags.push('英美拼写易混');
  return tags;
}

export function diagnoseSpellingPatterns(snapshot, { resolveWord = () => null, state = null } = {}) {
  const patterns = new Map([
    ['double-letter', { id: 'double-letter', label: '双写字母漏写/多写', count: 0, examples: [] }],
    ['transpose', { id: 'transpose', label: '相邻字母颠倒（如 ie/ei）', count: 0, examples: [] }],
    ['vowel', { id: 'vowel', label: '元音字母混淆（a/e/i/o/u）', count: 0, examples: [] }],
    ['missing', { id: 'missing', label: '漏写字母', count: 0, examples: [] }],
    ['extra', { id: 'extra', label: '多写字母', count: 0, examples: [] }],
    ['consonant', { id: 'consonant', label: '辅音字母误写', count: 0, examples: [] }]
  ]);

  const bumpPattern = (id, example) => {
    const p = patterns.get(id);
    if (!p) return;
    p.count++;
    if (example && p.examples.length < 4 && !p.examples.includes(example)) p.examples.push(example);
  };

  const wordCounts = new Map();
  let totalWrong = 0;
  let analyzedInputs = 0;

  const inspectInput = (expected, entered) => {
    if (!expected || !entered || !String(entered).trim()) return;
    const exp = normalizeEnglish(expected);
    const ent = normalizeEnglish(entered);
    if (!exp || !ent || exp === ent) return;
    analyzedInputs++;
    const { columns } = alignSpelling(exp, ent);
    const exText = `${ent} → ${exp}`;
    const hitTranspose = columns.some(c => c.kind === 'transpose');
    if (hitTranspose) bumpPattern('transpose', exText);
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      if (c.kind === 'missing') {
        const prev = i > 0 ? columns[i - 1].expected : null;
        const next = i < columns.length - 1 ? columns[i + 1].expected : null;
        if (c.expected && (c.expected === prev || c.expected === next)) bumpPattern('double-letter', exText);
        else bumpPattern('missing', exText);
      } else if (c.kind === 'extra') {
        const prev = i > 0 ? columns[i - 1].entered : null;
        const next = i < columns.length - 1 ? columns[i + 1].entered : null;
        if (c.entered && (c.entered === prev || c.entered === next)) bumpPattern('double-letter', exText);
        else bumpPattern('extra', exText);
      } else if (c.kind === 'replace') {
        if (VOWELS.has(c.expected) && VOWELS.has(c.entered)) bumpPattern('vowel', exText);
        else bumpPattern('consonant', exText);
      }
    }
  };

  const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
  for (const ev of events) {
    if (!ev || ev.correct !== false || !['dictation', 'spelling'].includes(ev.mode)) continue;
    totalWrong++;
    const word = resolveWord(ev.itemId);
    const english = word?.english || ev.label || ev.itemId;
    const entry = wordCounts.get(ev.itemId) || {
      wordId: ev.itemId,
      english,
      chinese: word?.chinese || '',
      count: 0,
      tags: classifyWordStructureTags(english)
    };
    entry.count++;
    wordCounts.set(ev.itemId, entry);

    const typed = ev.detail && typeof ev.detail === 'object' ? ev.detail.input : null;
    if (typed) inspectInput(english, typed);
  }

  // Also include active remediation initialInput if present
  const rem = state?.session?.remediation;
  if (rem?.wordId && rem.initialInput) {
    const word = resolveWord(rem.wordId);
    if (word?.english && !events.some(e => e.itemId === rem.wordId && e.detail?.input === rem.initialInput)) {
      inspectInput(word.english, rem.initialInput);
    }
  }

  const rankedPatterns = [...patterns.values()].filter(p => p.count > 0).sort((a, b) => b.count - a.count);
  const topMistakeWords = [...wordCounts.values()].sort((a, b) => b.count - a.count).slice(0, 12);

  return {
    totalWrong,
    analyzedInputs,
    rankedPatterns,
    topMistakeWords
  };
}

export function buildConfusableGroups(allWords = []) {
  const byEn = new Map();
  for (const w of allWords) {
    const key = normalizeEnglish(w.english);
    if (key && !byEn.has(key)) byEn.set(key, w);
  }
  return CURATED_CONFUSABLES.map(group => ({
    ...group,
    items: group.items.map(item => {
      const matched = byEn.get(normalizeEnglish(item.word)) || null;
      return {
        ...item,
        wordId: matched?.id || null,
        chinese: matched?.chinese || item.hint
      };
    })
  }));
}

export function createWordLabController({
  document,
  esc = defaultEsc,
  getContext,
  playWordAudio,
  onStartStudyWords,
  onStartDictationWords
}) {
  let tab = 'morphology';
  let morphCategory = 'all';
  let morphIndex = 0;
  let morphInput = '';
  let morphResult = null;

  let confusableIndex = 0;
  let confusableTargetIdx = 0;
  let confusableResult = null;

  function renderMorphologyTab(ctx) {
    const list = buildMorphologyQuestions({ allWords: ctx.allWords, category: morphCategory });
    if (morphIndex >= list.length) morphIndex = 0;
    const q = list[morphIndex];
    const cats = [
      ['all', '全部变形'],
      ['plural', '不规则复数'],
      ['past', '不规则过去式'],
      ['family', '词性派生']
    ];
    return `<section class="panel">
  <div class="toolbar">
    <div class="button-row">${cats.map(([id, label]) => `<button type="button" data-morph-cat="${id}" class="${morphCategory === id ? 'primary' : 'secondary'}">${label}</button>`).join('')}</div>
    <span class="badge">${list.length} 组考点</span>
  </div>
  ${q ? `<div class="learning-card morph-practice-card">
    <div class="card-meta"><span>变形练习 · ${morphIndex + 1} / ${list.length}</span><span class="badge blue">${q.category === 'plural' ? '不规则复数' : q.category === 'past' ? '不规则过去式' : '词性派生'}</span></div>
    <h3>${esc(q.prompt)}</h3>
    <div class="button-row">
      <button type="button" class="secondary" data-lab-speak="${esc(q.base)}">◖)) 朗读原词 ${esc(q.base)}</button>
      ${morphResult ? `<button type="button" class="secondary" data-lab-speak="${esc(q.target)}">◖)) 朗读变形 ${esc(q.target)}</button>` : ''}
    </div>
    <p id="lab-audio-status" class="inline-note" role="status"></p>
    <form id="morph-form" class="spell-form">
      <label for="morph-input">输入变形后的英文</label>
      <input id="morph-input" type="text" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(morphInput)}"${morphResult ? ' disabled' : ''}>
      ${morphResult ? '' : '<button type="submit" class="primary">核对变形</button>'}
    </form>
    ${morphResult ? (morphResult.correct
      ? `<div class="feedback"><strong class="feedback-title">回答正确：${esc(q.target)}</strong><p>${esc(q.explanationZh)}</p></div>`
      : spellingDiffHTML({ english: q.target, answers: [q.target], caseSensitive: false }, morphResult.input, esc) + `<p class="inline-note">${esc(q.explanationZh)}</p>`) : ''}
    <div class="session-actions">
      <button type="button" class="secondary" id="morph-prev">上一题</button>
      <button type="button" class="primary" id="morph-next">下一题</button>
    </div>
  </div>` : '<p class="muted">当前分类暂无题目。</p>'}
</section>
<section class="panel" style="margin-top:20px">
  <div class="panel-heading"><h2>词形变化速查表</h2><span class="muted small">点击即可用 Kokoro 美音朗读</span></div>
  <div class="table-wrap">
    <table>
      <thead><tr><th>原词</th><th>变形</th><th>类型</th><th>说明</th><th>朗读</th></tr></thead>
      <tbody>${list.slice(0, 40).map(item => `<tr>
        <td class="word-en">${esc(item.base)}</td>
        <td class="word-en"><strong>${esc(item.target)}</strong></td>
        <td><span class="badge">${item.category === 'plural' ? '复数' : item.category === 'past' ? '过去式' : '派生'}</span></td>
        <td>${esc(item.explanationZh)}</td>
        <td><button type="button" class="text-button" data-lab-speak="${esc(item.target)}">朗读</button></td>
      </tr>`).join('')}</tbody>
    </table>
  </div>
</section>`;
  }

  function renderDiagnosisTab(ctx) {
    const diag = diagnoseSpellingPatterns(ctx.ledgerSnapshot, {
      resolveWord: ctx.resolveWord,
      state: ctx.state
    });
    const groups = buildConfusableGroups(ctx.allWords);
    if (confusableIndex >= groups.length) confusableIndex = 0;
    const g = groups[confusableIndex];
    if (confusableTargetIdx >= g.items.length) confusableTargetIdx = 0;
    const target = g.items[confusableTargetIdx];

    return `<section class="panel">
  <div class="panel-heading"><h2>高频错拼模式诊断</h2><span class="badge">累计拼错 ${diag.totalWrong} 次</span></div>
  ${diag.analyzedInputs > 0
    ? `<p class="inline-note">已根据 ${diag.analyzedInputs} 次真实拼写输入自动归纳错误类型：</p>
       <div class="pattern-grid">${diag.rankedPatterns.map(p => `<article class="pattern-card"><strong>${esc(p.label)}</strong><span class="big">${p.count}</span><p class="small muted">${p.examples.length ? '示例：' + p.examples.map(esc).join('、') : ''}</p></article>`).join('')}</div>`
    : `<p class="inline-note">从 1.15.4 起，新产生的听写/默写错题会自动记录错误输入并在此归纳双写、元音、颠倒等具体错因。下方已先列出你历史记录中的高频错词及易错结构标签。</p>`}
  ${diag.topMistakeWords.length ? `<div style="margin-top:16px">
    <div class="button-row" style="margin-bottom:12px">
      <button type="button" class="primary" id="diag-study-top">先学高频错词（${diag.topMistakeWords.length}词）</button>
      <button type="button" class="secondary" id="diag-dictate-top">再听写高频错词（${diag.topMistakeWords.length}词）</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>高频错词</th><th>错拼次数</th><th>结构提示</th><th>朗读</th></tr></thead><tbody>
      ${diag.topMistakeWords.map(w => `<tr><td class="word-en">${esc(w.english)}<p class="small muted">${esc(w.chinese)}</p></td><td>${w.count} 次</td><td>${w.tags.map(t => `<span class="badge blue">${esc(t)}</span>`).join(' ') || '<span class="muted small">常规拼写</span>'}</td><td><button type="button" class="text-button" data-lab-speak="${esc(w.english)}">朗读</button></td></tr>`).join('')}
    </tbody></table></div>
  </div>` : '<p class="muted" style="margin-top:12px">暂无听写或默写错误记录，继续保持！</p>'}
</section>
<section class="panel" style="margin-top:20px">
  <div class="panel-heading"><h2>易混词对比辨析练</h2><span class="badge">${confusableIndex + 1} / ${groups.length}</span></div>
  <div class="learning-card">
    <p class="muted small">根据中文释义选出对应的正确英文：</p>
    <h3>${esc(target.chinese || target.hint)}</h3>
    <div class="choices">${g.items.map((item, idx) => `<button type="button" class="choice ${confusableResult ? (idx === confusableTargetIdx ? 'correct' : (confusableResult.picked === idx ? 'incorrect' : '')) : ''}" data-confusable-choice="${idx}"${confusableResult ? ' disabled' : ''}>${esc(item.word)}</button>`).join('')}</div>
    ${confusableResult ? `<div class="feedback ${confusableResult.correct ? '' : 'wrong'}"><strong class="feedback-title">${confusableResult.correct ? '辨析正确！' : '再仔细对比一下：'}</strong><p>${esc(g.note)}</p></div>` : ''}
    <div class="session-actions">
      <button type="button" class="secondary" id="confusable-prev">上一组</button>
      <button type="button" class="primary" id="confusable-next">下一组</button>
    </div>
  </div>
  <div class="confusable-grid" style="margin-top:18px">
    ${groups.map(group => `<article class="confusable-card">
      <div class="button-row">${group.items.map(it => `<button type="button" class="text-button word-en" data-lab-speak="${esc(it.word)}">◖)) ${esc(it.word)}</button>`).join('')}</div>
      <p class="small">${esc(group.note)}</p>
    </article>`).join('')}
  </div>
</section>`;
  }

  function render(container) {
    const ctx = getContext();
    const header = `<div class="page-heading"><div><h1>词形与错因</h1><p>专攻不规则复数、过去式与词性派生；自动诊断高频错拼模式并对比易混词。</p></div></div>
<div class="tool-tabs" role="tablist" aria-label="词形与错因">
  <button type="button" role="tab" data-lab-tab="morphology" aria-selected="${tab === 'morphology'}" class="${tab === 'morphology' ? 'primary' : 'secondary'}">词形变化与不规则变形</button>
  <button type="button" role="tab" data-lab-tab="diagnosis" aria-selected="${tab === 'diagnosis'}" class="${tab === 'diagnosis' ? 'primary' : 'secondary'}">错拼诊断与易混词</button>
</div>`;
    const body = tab === 'morphology' ? renderMorphologyTab(ctx) : renderDiagnosisTab(ctx);
    container.innerHTML = header + body;

    container.querySelectorAll('[data-lab-tab]').forEach(btn => {
      btn.addEventListener('click', () => { tab = btn.dataset.labTab; render(container); });
    });

    container.querySelectorAll('[data-lab-speak]').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.dataset.labSpeak;
        const status = container.querySelector('#lab-audio-status');
        playWordAudio({ english: text }, {
          onLoading: msg => { if (status) status.textContent = msg; },
          onStart: () => { if (status) status.textContent = `正在朗读 ${text}…`; },
          onComplete: () => { if (status) status.textContent = ''; },
          onError: msg => { if (status) status.textContent = msg; }
        });
      });
    });

    if (tab === 'morphology') {
      const list = buildMorphologyQuestions({ allWords: ctx.allWords, category: morphCategory });
      const q = list[morphIndex];
      container.querySelectorAll('[data-morph-cat]').forEach(btn => {
        btn.addEventListener('click', () => { morphCategory = btn.dataset.morphCat; morphIndex = 0; morphInput = ''; morphResult = null; render(container); });
      });
      container.querySelector('#morph-input')?.addEventListener('input', e => { morphInput = e.target.value; });
      container.querySelector('#morph-form')?.addEventListener('submit', e => {
        e.preventDefault();
        if (!q || morphResult) return;
        const val = String(morphInput || '');
        if (!val.trim()) return;
        morphResult = { input: val, correct: isCorrectAnswer({ english: q.target, answers: [q.target], caseSensitive: false }, val) };
        render(container);
      });
      container.querySelector('#morph-prev')?.addEventListener('click', () => {
        if (!list.length) return;
        morphIndex = (morphIndex - 1 + list.length) % list.length;
        morphInput = ''; morphResult = null; render(container);
      });
      container.querySelector('#morph-next')?.addEventListener('click', () => {
        if (!list.length) return;
        morphIndex = (morphIndex + 1) % list.length;
        morphInput = ''; morphResult = null; render(container);
      });
    } else {
      const diag = diagnoseSpellingPatterns(ctx.ledgerSnapshot, { resolveWord: ctx.resolveWord, state: ctx.state });
      const groups = buildConfusableGroups(ctx.allWords);
      container.querySelector('#diag-study-top')?.addEventListener('click', () => {
        onStartStudyWords(diag.topMistakeWords.map(w => w.wordId), '高频错词学习');
      });
      container.querySelector('#diag-dictate-top')?.addEventListener('click', () => {
        onStartDictationWords(diag.topMistakeWords.map(w => w.wordId), '高频错词再听写');
      });
      container.querySelectorAll('[data-confusable-choice]').forEach(btn => {
        btn.addEventListener('click', () => {
          const picked = Number(btn.dataset.confusableChoice);
          confusableResult = { picked, correct: picked === confusableTargetIdx };
          render(container);
        });
      });
      container.querySelector('#confusable-prev')?.addEventListener('click', () => {
        confusableIndex = (confusableIndex - 1 + groups.length) % groups.length;
        confusableTargetIdx = confusableIndex % groups[confusableIndex].items.length;
        confusableResult = null; render(container);
      });
      container.querySelector('#confusable-next')?.addEventListener('click', () => {
        confusableIndex = (confusableIndex + 1) % groups.length;
        confusableTargetIdx = confusableIndex % groups[confusableIndex].items.length;
        confusableResult = null; render(container);
      });
    }
  }

  return {
    render,
    setTab: next => { if (['morphology', 'diagnosis'].includes(next)) tab = next; }
  };
}
