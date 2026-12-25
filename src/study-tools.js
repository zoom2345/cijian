import { isCorrectAnswer } from './engine.js';
import { spellingDiffHTML } from './spelling-diff.js';
import { gradeSentence } from './sentence-dictation.js';

const defaultEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function selectToolWords({
  scope = 'all',
  activeWords = [],
  wrongWords = [],
  dailyMistakeWords = [],
  customWords = [],
  sentenceWords = [],
  sentenceMistakeWords = [],
  masteredFn = () => false
} = {}) {
  const singles = list => (list || []).filter(w => w && !w.customSentence);
  if (scope === 'sentences-all') return (sentenceWords || []).filter(Boolean);
  if (scope === 'sentences-mistakes') return (sentenceMistakeWords || []).filter(Boolean);
  if (scope === 'sentences-custom') return (sentenceWords || []).filter(w => w?.status === 'custom');
  if (typeof scope === 'string' && scope.startsWith('sentence-unit:')) {
    const unitId = scope.slice('sentence-unit:'.length);
    return (sentenceWords || []).filter(w => w && w.unitId === unitId);
  }
  if (scope === 'mistakes') return singles(wrongWords);
  if (scope === 'daily-mistakes') return singles(dailyMistakeWords);
  if (scope === 'custom') return singles(customWords);
  if (scope === 'unmastered') return singles(activeWords).filter(w => !masteredFn(w));
  if (scope === 'mastered') return singles(activeWords).filter(w => masteredFn(w));
  if (scope === 'all') return singles(activeWords);
  return singles(activeWords).filter(w => w.unitId === scope || (w.groupIds || []).includes(scope));
}

function shuffleWith(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildMockQuiz({
  words = [],
  mode = 'spelling',
  count = 20,
  order = 'random',
  rng = Math.random
} = {}) {
  const clean = (words || []).filter(w => w && w.english && (mode === 'dictation' || w.chinese));
  const ordered = order === 'random' ? shuffleWith(clean, rng) : [...clean];
  const limit = count === 'all' ? ordered.length : Math.max(1, Math.min(ordered.length, Number(count) || 20));
  const picked = ordered.slice(0, limit);
  return {
    id: `mock-${Date.now()}-${Math.floor(rng() * 1e6)}`,
    mode: mode === 'dictation' ? 'dictation' : 'spelling',
    order: order === 'order' ? 'order' : 'random',
    createdAt: Date.now(),
    items: picked.map(w => ({
      wordId: w.id,
      english: w.english,
      chinese: w.chinese || '',
      unitId: w.unitId || '',
      customSentence: !!w.customSentence,
      acceptedAnswers: Array.isArray(w.acceptedAnswers) ? [...w.acceptedAnswers] : [],
      answers: Array.isArray(w.answers) && w.answers.length ? [...w.answers] : [w.english],
      caseSensitive: !!w.caseSensitive
    }))
  };
}

export function gradeMockQuiz(quiz, answersByWordId = {}) {
  const items = Array.isArray(quiz?.items) ? quiz.items : [];
  let correctCount = 0;
  const results = items.map(item => {
    const input = String(answersByWordId[item.wordId] ?? '');
    const trimmed = input.trim();
    const correct = trimmed.length > 0 && (item.customSentence
      ? gradeSentence({ english: item.english, acceptedAnswers: item.acceptedAnswers || [] }, input).correct === true
      : isCorrectAnswer(item, input));
    if (correct) correctCount++;
    return {
      wordId: item.wordId,
      english: item.english,
      chinese: item.chinese,
      customSentence: !!item.customSentence,
      input,
      blank: trimmed.length === 0,
      correct,
      diffWord: {
        english: item.english,
        answers: item.customSentence ? [item.english, ...(item.acceptedAnswers || [])] : item.answers,
        caseSensitive: item.caseSensitive
      }
    };
  });
  const total = items.length;
  const wrongCount = total - correctCount;
  const missedIds = results.filter(r => !r.correct).map(r => r.wordId);
  return {
    total,
    correctCount,
    wrongCount,
    accuracy: total ? Math.round((correctCount / total) * 100) : 0,
    results,
    missedIds
  };
}

export function buildPrintableSheetHTML({
  title = '词间 · 学习词单',
  subtitle = '',
  words = [],
  layout = 'bilingual',
  showAnswers = false,
  includeHint = false,
  esc = defaultEsc
} = {}) {
  const raw = (words || []).filter(Boolean);
  const isSentenceSheet = raw.some(w => w.customSentence);
  const list = raw;
  const safeLayout = ['bilingual', 'mask-en', 'mask-zh'].includes(layout) ? layout : 'bilingual';

  const rowHTML = (w, i) => {
    const hint = includeHint && w.memory?.hint ? `<div class="print-hint">${esc(w.memory.hint)}</div>` : '';
    const itemCls = w.customSentence ? 'print-item print-sentence-item' : 'print-item';
    if (safeLayout === 'mask-en') {
      return `<div class="${itemCls}"><span class="print-num">${i + 1}.</span><div class="print-body"><div class="print-zh">${esc(w.chinese || '（听音写句子）')}</div>${hint}<div class="print-blank-line" aria-label="手写英语横线"></div></div></div>`;
    }
    if (safeLayout === 'mask-zh') {
      return `<div class="${itemCls}"><span class="print-num">${i + 1}.</span><div class="print-body"><div class="print-en" lang="en">${esc(w.english)}</div>${hint}<div class="print-blank-line" aria-label="手写中文释义横线"></div></div></div>`;
    }
    return `<div class="${itemCls}"><span class="print-num">${i + 1}.</span><div class="print-body"><div class="print-en" lang="en">${esc(w.english)}</div><div class="print-zh">${esc(w.chinese || '')}</div>${hint}</div><span class="print-check" aria-hidden="true">☐</span></div>`;
  };

  const unitLabel = isSentenceSheet ? '句' : '词';
  const gridCls = isSentenceSheet ? 'print-one-col' : 'print-two-col';
  const answerSection = (showAnswers && safeLayout !== 'bilingual' && list.length)
    ? `<section class="print-answer-page"><h3>${esc(title)} · 参考答案（共 ${list.length} ${unitLabel}）</h3><div class="${gridCls}">${list.map((w, i) => `<div class="print-answer-item"><span class="print-num">${i + 1}.</span><strong lang="en">${esc(w.english)}</strong> — <span>${esc(w.chinese || '')}</span></div>`).join('')}</div></section>`
    : '';

  return `<article class="print-sheet" data-print-layout="${safeLayout}">
  <header class="print-sheet-header">
    <h2>${esc(title)}</h2>
    <p>${esc(subtitle)}${subtitle ? ' · ' : ''}共 ${list.length} ${unitLabel}</p>
    ${safeLayout === 'mask-en' ? '<div class="print-meta-line">姓名：____________　日期：____________　得分：______ / ' + list.length + '</div>' : ''}
  </header>
  ${list.length ? `<div class="${gridCls}">${list.map(rowHTML).join('')}</div>` : `<p class="muted">当前范围暂无可打印${isSentenceSheet ? '句子' : '单词'}。</p>`}
  ${answerSection}
</article>`;
}

export function createStudyToolsController({
  document,
  window: win,
  esc = defaultEsc,
  getContext,
  playWordAudio,
  stopAudio,
  onStartStudyWords,
  onStartDictationWords,
  onPrint = () => win?.print?.()
}) {
  let tab = 'quiz';
  let quizScope = 'all';
  let quizMode = 'spelling';
  let quizCount = '20';
  let quizOrder = 'random';
  let quiz = null;
  let quizAnswers = {};
  let quizResult = null;
  let quizShowPrintAnswers = true;
  let quizDictateSeq = false;
  let quizDictateIndex = 0;

  let autoScope = 'all';
  let autoRepeats = 2;
  let autoGapSec = 2;
  let autoDisplay = 'both';
  let autoLoop = true;
  let autoIndex = 0;
  let autoRepeatDone = 0;
  let autoPlaying = false;
  let autoTimer = null;
  let autoRunId = 0;

  let printScope = 'unmastered';
  let printLayout = 'bilingual';
  let printShowAnswers = true;
  let printIncludeHint = false;

  let activeContainer = null;

  const clearAutoTimer = () => {
    if (autoTimer !== null) {
      (win?.clearTimeout || clearTimeout)(autoTimer);
      autoTimer = null;
    }
  };

  function stopAutoplay({ silent = false } = {}) {
    autoRunId++;
    clearAutoTimer();
    const wasPlaying = autoPlaying || quizDictateSeq;
    autoPlaying = false;
    quizDictateSeq = false;
    if (!silent && wasPlaying && activeContainer?.isConnected) {
      const btn = activeContainer.querySelector('#auto-toggle');
      if (btn) btn.textContent = '开始连播';
      const status = activeContainer.querySelector('#auto-audio-status');
      if (status) status.textContent = '已停止播放。';
    }
  }

  function scopeOptionsHTML(selected, ctx) {
    const counts = {
      all: ctx.activeWords.filter(w => !w.customSentence).length,
      unmastered: ctx.activeWords.filter(w => !w.customSentence && !ctx.masteredFn(w)).length,
      mastered: ctx.activeWords.filter(w => !w.customSentence && ctx.masteredFn(w)).length,
      mistakes: ctx.wrongWords.length,
      'daily-mistakes': ctx.dailyMistakeWords.length,
      custom: ctx.customWords.filter(w => !w.customSentence).length
    };
    const core = [
      ['all', `当前教材全部单词（${counts.all}）`],
      ['unmastered', `未掌握词（${counts.unmastered}）`],
      ['mastered', `已掌握词（${counts.mastered}）`],
      ['mistakes', `错词本（${counts.mistakes}）`],
      ['daily-mistakes', `今日听写错词（${counts['daily-mistakes']}）`],
      ['custom', `自定义单词（${counts.custom}）`]
    ].map(([id, label]) => `<option value="${id}"${selected === id ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const units = (ctx.activeUnits || []).map(u => {
      const n = ctx.activeWords.filter(w => !w.customSentence && (w.unitId === u.id || (w.groupIds || []).includes(u.id))).length;
      return `<option value="${esc(u.id)}"${selected === u.id ? ' selected' : ''}>${esc(u.label)}${u.title ? ' · ' + esc(u.title) : ''}（${n}）</option>`;
    }).join('');
    const sAll = (ctx.sentenceWords || []).length;
    const sMis = (ctx.sentenceMistakeWords || []).length;
    const sCus = (ctx.sentenceWords || []).filter(w => w?.status === 'custom').length;
    const sGroup = sAll > 0 || sMis > 0
      ? `<optgroup label="句子听写与默写">`
        + `<option value="sentences-all"${selected === 'sentences-all' ? ' selected' : ''}>全部句子（${sAll}句）</option>`
        + `<option value="sentences-mistakes"${selected === 'sentences-mistakes' ? ' selected' : ''}>句子错题本（${sMis}句）</option>`
        + `<option value="sentences-custom"${selected === 'sentences-custom' ? ' selected' : ''}>自定义句子（${sCus}句）</option>`
        + (ctx.sentenceUnits || []).map(u => {
          const n = (ctx.sentenceWords || []).filter(w => w.unitId === u.id).length;
          return `<option value="sentence-unit:${esc(u.id)}"${selected === 'sentence-unit:' + u.id ? ' selected' : ''}>${esc(u.label)}（${n}句）</option>`;
        }).join('')
        + `</optgroup>`
      : '';
    return `<optgroup label="单词词库">${core}${units}</optgroup>${sGroup}`;
  }

  const scopeTitle = (scope, ctx) => {
    const map = {
      all: `${ctx.courseLabel} · 全部单词`,
      unmastered: `${ctx.courseLabel} · 未掌握词`,
      mastered: `${ctx.courseLabel} · 已掌握词`,
      mistakes: '错词本',
      'daily-mistakes': '今日听写错词',
      custom: '自定义单词',
      'sentences-all': '全部句子',
      'sentences-mistakes': '句子错题本',
      'sentences-custom': '自定义句子'
    };
    if (map[scope]) return map[scope];
    if (typeof scope === 'string' && scope.startsWith('sentence-unit:')) {
      const uid = scope.slice('sentence-unit:'.length);
      const su = (ctx.sentenceUnits || []).find(x => x.id === uid);
      return su ? `${su.label} · 句子` : '教材句子';
    }
    const u = (ctx.activeUnits || []).find(x => x.id === scope);
    return u ? `${ctx.courseLabel} · ${u.label}` : ctx.courseLabel;
  };

  function getAutoWords() {
    const ctx = getContext();
    return selectToolWords({ scope: autoScope, ...ctx });
  }

  function updateAutoCard(words) {
    if (!activeContainer?.isConnected) return;
    const w = words[autoIndex];
    const idxEl = activeContainer.querySelector('#auto-progress');
    const enEl = activeContainer.querySelector('#auto-word-en');
    const zhEl = activeContainer.querySelector('#auto-word-zh');
    const btnEl = activeContainer.querySelector('#auto-toggle');
    if (btnEl) btnEl.textContent = autoPlaying ? '暂停连播' : '开始连播';
    if (!w) {
      if (idxEl) idxEl.textContent = '0 / 0';
      if (enEl) enEl.textContent = '当前范围暂无单词';
      if (zhEl) zhEl.textContent = '';
      return;
    }
    if (idxEl) idxEl.textContent = `${autoIndex + 1} / ${words.length} · 第 ${Math.min(autoRepeatDone + 1, autoRepeats)} / ${autoRepeats} 遍`;
    if (enEl) {
      enEl.textContent = ['both', 'en'].includes(autoDisplay) ? w.english : '••••••';
      enEl.classList.toggle('masked', !['both', 'en'].includes(autoDisplay));
    }
    if (zhEl) {
      zhEl.textContent = ['both', 'zh'].includes(autoDisplay) ? w.chinese : '（已隐藏中文释义）';
    }
  }

  function playAutoCurrent(runId) {
    const words = getAutoWords();
    if (!words.length || runId !== autoRunId || !autoPlaying) return;
    if (autoIndex >= words.length) {
      if (autoLoop) autoIndex = 0;
      else {
        stopAutoplay();
        const status = activeContainer?.querySelector('#auto-audio-status');
        if (status) status.textContent = '整组连播已完成。';
        return;
      }
    }
    const word = words[autoIndex];
    updateAutoCard(words);
    const status = activeContainer?.querySelector('#auto-audio-status');
    const scheduleNext = () => {
      if (runId !== autoRunId || !autoPlaying) return;
      clearAutoTimer();
      autoTimer = (win?.setTimeout || setTimeout)(() => {
        if (runId !== autoRunId || !autoPlaying) return;
        autoRepeatDone++;
        if (autoRepeatDone >= autoRepeats) {
          autoRepeatDone = 0;
          autoIndex++;
          if (autoIndex >= words.length) {
            if (autoLoop) autoIndex = 0;
            else {
              autoPlaying = false;
              const btn = activeContainer?.querySelector('#auto-toggle');
              if (btn) btn.textContent = '开始连播';
              if (status) status.textContent = '整组连播已完成。';
              return;
            }
          }
        }
        playAutoCurrent(runId);
      }, autoGapSec * 1000);
    };
    playWordAudio(word, {
      onLoading: msg => { if (runId === autoRunId && status) status.textContent = msg; },
      onStart: () => { if (runId === autoRunId && status) status.textContent = `正在朗读（Kokoro 美音）：第 ${autoRepeatDone + 1} / ${autoRepeats} 遍`; },
      onComplete: () => { if (runId === autoRunId && status) status.textContent = `停顿 ${autoGapSec} 秒后继续…`; scheduleNext(); },
      onError: msg => {
        if (runId !== autoRunId) return;
        autoPlaying = false;
        const btn = activeContainer?.querySelector('#auto-toggle');
        if (btn) btn.textContent = '开始连播';
        if (status) status.textContent = msg + '（已暂停连播，可重试）';
      }
    });
  }

  function playQuizSeq(runId) {
    if (!quiz || runId !== autoRunId || !quizDictateSeq) return;
    if (quizDictateIndex >= quiz.items.length) {
      quizDictateSeq = false;
      const status = activeContainer?.querySelector('#quiz-audio-status');
      if (status) status.textContent = '已完成全部自动报词，请检查后交卷。';
      return;
    }
    const item = quiz.items[quizDictateIndex];
    const status = activeContainer?.querySelector('#quiz-audio-status');
    const rowInput = activeContainer?.querySelector(`[data-quiz-input="${item.wordId}"]`);
    rowInput?.focus?.();
    playWordAudio({ id: item.wordId, english: item.english }, {
      onLoading: msg => { if (runId === autoRunId && status) status.textContent = `第 ${quizDictateIndex + 1} 题 · ${msg}`; },
      onStart: () => { if (runId === autoRunId && status) status.textContent = `正在报第 ${quizDictateIndex + 1} / ${quiz.items.length} 题…`; },
      onComplete: () => {
        if (runId !== autoRunId || !quizDictateSeq) return;
        clearAutoTimer();
        autoTimer = (win?.setTimeout || setTimeout)(() => {
          quizDictateIndex++;
          playQuizSeq(runId);
        }, 3000);
      },
      onError: msg => {
        if (runId !== autoRunId) return;
        quizDictateSeq = false;
        if (status) status.textContent = msg;
      }
    });
  }

  function renderQuizTab(ctx) {
    const scopeWords = selectToolWords({ scope: quizScope, ...ctx });
    if (!quiz && scopeWords.length) {
      quiz = buildMockQuiz({ words: scopeWords, mode: quizMode, count: quizCount, order: quizOrder });
      quizAnswers = {};
      quizResult = null;
    }
    const controls = `<div class="panel no-print">
  <div class="toolbar">
    <label>测验范围 <select id="quiz-scope">${scopeOptionsHTML(quizScope, ctx)}</select></label>
    <label>题型 <select id="quiz-mode">
      <option value="spelling"${quizMode === 'spelling' ? ' selected' : ''}>看中文默写</option>
      <option value="dictation"${quizMode === 'dictation' ? ' selected' : ''}>听美音听写</option>
    </select></label>
    <label>题量 <select id="quiz-count">
      <option value="10"${quizCount === '10' ? ' selected' : ''}>10 题</option>
      <option value="20"${quizCount === '20' ? ' selected' : ''}>20 题</option>
      <option value="30"${quizCount === '30' ? ' selected' : ''}>30 题</option>
      <option value="all"${quizCount === 'all' ? ' selected' : ''}>全部</option>
    </select></label>
    <label>顺序 <select id="quiz-order">
      <option value="random"${quizOrder === 'random' ? ' selected' : ''}>随机抽词</option>
      <option value="order"${quizOrder === 'order' ? ' selected' : ''}>教材顺序</option>
    </select></label>
  </div>
  <div class="button-row">
    <button type="button" class="primary" id="quiz-generate"${scopeWords.length ? '' : ' disabled'}>生成新小测</button>
    ${quiz?.mode === 'dictation' ? '<button type="button" class="secondary" id="quiz-auto-dictate">按顺序自动报词</button>' : ''}
    <button type="button" class="secondary" id="quiz-print"${quiz?.items?.length ? '' : ' disabled'}>打印 / 存 PDF 默写卷</button>
    <label class="small muted"><input type="checkbox" id="quiz-print-answers"${quizShowPrintAnswers ? ' checked' : ''}> 打印附带答案页</label>
  </div>
  <p class="inline-note">模拟小测为考前自测模式：交卷统一批改，<strong>不改变</strong>原有记忆强度与艾宾浩斯复习排期；听写输入过程保持静音。</p>
  <p id="quiz-audio-status" class="inline-note" role="status"></p>
</div>`;

    if (!quiz || !quiz.items.length) {
      return controls + `<div class="empty"><h2>当前范围暂无可测单词</h2><p>请切换其他单元、错词本或自定义词范围。</p></div>`;
    }

    const isSentenceQuiz = quiz.items.some(i => i.customSentence);
    const resultSummary = quizResult ? `<section class="panel quiz-summary no-print" role="status" aria-live="polite">
  <h2>小测成绩：${quizResult.correctCount} / ${quizResult.total}（正确率 ${quizResult.accuracy}%）</h2>
  <p>本次错题 / 留空：<strong>${quizResult.wrongCount}</strong> ${isSentenceQuiz ? '句' : '词'}。</p>
  <div class="button-row">
    ${quizResult.missedIds.length ? `<button type="button" class="primary" id="quiz-study-missed">先学习本次错${isSentenceQuiz ? '句' : '词'}（${quizResult.missedIds.length}${isSentenceQuiz ? '句' : '词'}）</button><button type="button" class="secondary" id="quiz-dictate-missed">再听写本次错${isSentenceQuiz ? '句' : '词'}（${quizResult.missedIds.length}${isSentenceQuiz ? '句' : '词'}）</button>` : '<span class="badge">全部答对！</span>'}
    <button type="button" class="secondary" id="quiz-retry-new">再抽一组</button>
  </div>
</section>` : '';

    const interactiveQuiz = `<section class="panel quiz-sheet no-print">
  <div class="panel-heading">
    <h2>${quiz.mode === 'dictation' ? (isSentenceQuiz ? '模拟整句听写小测' : '模拟听写小测') : (isSentenceQuiz ? '模拟整句默写小测' : '模拟默写小测')}（${quiz.items.length} 题）</h2>
    <span class="badge">${esc(scopeTitle(quizScope, ctx))}</span>
  </div>
  <form id="quiz-form">
    <div class="quiz-list">
      ${quiz.items.map((item, idx) => {
        const res = quizResult?.results?.[idx] || null;
        return `<div class="quiz-row ${item.customSentence ? 'is-sentence-row' : ''} ${res ? (res.correct ? 'is-correct' : 'is-wrong') : ''}">
          <span class="quiz-num">${idx + 1}.</span>
          <div class="quiz-prompt">
            ${quiz.mode === 'dictation'
              ? `<button type="button" class="secondary" data-quiz-speak="${esc(item.wordId)}">◖)) 朗读第 ${idx + 1} 题</button>${res ? ` <span class="muted">${esc(item.chinese)}</span>` : ''}`
              : `<strong>${esc(item.chinese)}</strong>`}
          </div>
          <div class="quiz-input-wrap">
            ${item.customSentence
              ? `<textarea rows="2" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" data-quiz-input="${esc(item.wordId)}" placeholder="输入完整英文句子"${quizResult ? ' disabled' : ''}>${esc(quizAnswers[item.wordId] || '')}</textarea>`
              : `<input type="text" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" data-quiz-input="${esc(item.wordId)}" value="${esc(quizAnswers[item.wordId] || '')}" placeholder="输入英文"${quizResult ? ' disabled' : ''}>`}
          </div>
          ${res ? `<div class="quiz-row-feedback">${res.correct ? `<span class="badge">✓ 正确：${esc(item.english)}</span>` : (res.blank ? `<span class="badge red">未作答</span> 正确答案：<strong lang="en">${esc(item.english)}</strong>` : spellingDiffHTML(res.diffWord, res.input, esc))}</div>` : ''}
        </div>`;
      }).join('')}
    </div>
    <div class="button-row" style="margin-top:18px">
      ${quizResult ? '' : '<button type="submit" class="primary" id="quiz-submit">交卷并统一批改</button>'}
    </div>
  </form>
</section>`;

    const printableQuiz = `<div class="print-only-sheet">${buildPrintableSheetHTML({
      title: `${scopeTitle(quizScope, ctx)} · ${quiz.mode === 'dictation' ? '听写' : '默写'}模拟卷`,
      subtitle: '词间 A4 可打印默写纸',
      words: quiz.items,
      layout: 'mask-en',
      showAnswers: quizShowPrintAnswers,
      esc
    })}</div>`;

    return controls + resultSummary + interactiveQuiz + printableQuiz;
  }

  function renderAutoplayTab(ctx) {
    const words = getAutoWords();
    if (autoIndex >= words.length) autoIndex = 0;
    const w = words[autoIndex];
    return `<section class="panel no-print">
  <div class="toolbar">
    <label>连播范围 <select id="auto-scope">${scopeOptionsHTML(autoScope, ctx)}</select></label>
    <label>每词朗读 <select id="auto-repeats">
      <option value="1"${autoRepeats === 1 ? ' selected' : ''}>1 遍</option>
      <option value="2"${autoRepeats === 2 ? ' selected' : ''}>2 遍</option>
      <option value="3"${autoRepeats === 3 ? ' selected' : ''}>3 遍</option>
    </select></label>
    <label>词间停顿 <select id="auto-gap">
      <option value="1"${autoGapSec === 1 ? ' selected' : ''}>1 秒</option>
      <option value="2"${autoGapSec === 2 ? ' selected' : ''}>2 秒</option>
      <option value="3"${autoGapSec === 3 ? ' selected' : ''}>3 秒</option>
      <option value="4"${autoGapSec === 4 ? ' selected' : ''}>4 秒</option>
    </select></label>
    <label>显示方式 <select id="auto-display">
      <option value="both"${autoDisplay === 'both' ? ' selected' : ''}>显示英文 + 中文</option>
      <option value="en"${autoDisplay === 'en' ? ' selected' : ''}>仅显示英文</option>
      <option value="zh"${autoDisplay === 'zh' ? ' selected' : ''}>仅显示中文</option>
      <option value="audio-only"${autoDisplay === 'audio-only' ? ' selected' : ''}>纯盲听</option>
    </select></label>
    <label class="small muted"><input type="checkbox" id="auto-loop"${autoLoop ? ' checked' : ''}> 循环播放</label>
  </div>
  <div class="autoplay-card">
    <p class="badge" id="auto-progress">${words.length ? `${autoIndex + 1} / ${words.length} · 第 ${autoRepeatDone + 1} / ${autoRepeats} 遍` : '0 / 0'}</p>
    <div class="word" id="auto-word-en" lang="en">${w ? (['both', 'en'].includes(autoDisplay) ? esc(w.english) : '••••••') : '当前范围暂无单词'}</div>
    <div class="meaning" id="auto-word-zh">${w ? (['both', 'zh'].includes(autoDisplay) ? esc(w.chinese) : '（已隐藏中文释义）') : ''}</div>
    <p id="auto-audio-status" class="inline-note" role="status">使用全站统一 Kokoro 美音；磨耳朵为辅助收听，不修改记忆强度或复习排期。</p>
    <div class="button-row" style="justify-content:center;margin-top:16px">
      <button type="button" class="secondary" id="auto-prev"${words.length ? '' : ' disabled'}>上一词</button>
      <button type="button" class="primary" id="auto-toggle"${words.length ? '' : ' disabled'}>${autoPlaying ? '暂停连播' : '开始连播'}</button>
      <button type="button" class="secondary" id="auto-next"${words.length ? '' : ' disabled'}>下一词</button>
      <button type="button" class="secondary" id="auto-stop">停止</button>
    </div>
  </div>
</section>`;
  }

  function renderPrintTab(ctx) {
    const words = selectToolWords({ scope: printScope, ...ctx });
    return `<section class="panel no-print">
  <div class="toolbar">
    <label>词单范围 <select id="print-scope">${scopeOptionsHTML(printScope, ctx)}</select></label>
    <label>排版方式 <select id="print-layout">
      <option value="bilingual"${printLayout === 'bilingual' ? ' selected' : ''}>双栏背词单（英 + 中）</option>
      <option value="mask-en"${printLayout === 'mask-en' ? ' selected' : ''}>遮盖英文默写纸（A4）</option>
      <option value="mask-zh"${printLayout === 'mask-zh' ? ' selected' : ''}>遮盖中文自测表（A4）</option>
    </select></label>
    <label class="small muted"><input type="checkbox" id="print-answers"${printShowAnswers ? ' checked' : ''}> 附带独立答案页</label>
    <label class="small muted"><input type="checkbox" id="print-hint"${printIncludeHint ? ' checked' : ''}> 附带记忆提示</label>
  </div>
  <div class="button-row">
    <button type="button" class="primary" id="print-now"${words.length ? '' : ' disabled'}>打印 / 保存为 PDF</button>
  </div>
  <p class="inline-note">打印时会自动隐藏侧边栏与按钮，生成干净的双栏 A4 背词单或默写卷。</p>
</section>
<div class="print-preview-wrap">${buildPrintableSheetHTML({
  title: scopeTitle(printScope, ctx),
  subtitle: printLayout === 'bilingual' ? '双栏背词单' : printLayout === 'mask-en' ? '遮盖英文默写卷' : '遮盖中文自测表',
  words,
  layout: printLayout,
  showAnswers: printShowAnswers,
  includeHint: printIncludeHint,
  esc
})}</div>`;
  }

  function bindEvents(container, ctx) {
    container.querySelectorAll('[data-tools-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        stopAutoplay({ silent: true });
        stopAudio();
        tab = btn.dataset.toolsTab;
        render(container);
      });
    });

    if (tab === 'quiz') {
      const rebuild = () => {
        stopAutoplay({ silent: true });
        stopAudio();
        const words = selectToolWords({ scope: quizScope, ...ctx });
        quiz = words.length ? buildMockQuiz({ words, mode: quizMode, count: quizCount, order: quizOrder }) : null;
        quizAnswers = {};
        quizResult = null;
        render(container);
      };
      container.querySelector('#quiz-scope')?.addEventListener('change', e => { quizScope = e.target.value; rebuild(); });
      container.querySelector('#quiz-mode')?.addEventListener('change', e => { quizMode = e.target.value; rebuild(); });
      container.querySelector('#quiz-count')?.addEventListener('change', e => { quizCount = e.target.value; rebuild(); });
      container.querySelector('#quiz-order')?.addEventListener('change', e => { quizOrder = e.target.value; rebuild(); });
      container.querySelector('#quiz-generate')?.addEventListener('click', rebuild);
      container.querySelector('#quiz-retry-new')?.addEventListener('click', rebuild);
      container.querySelector('#quiz-print-answers')?.addEventListener('change', e => { quizShowPrintAnswers = e.target.checked; render(container); });
      container.querySelector('#quiz-print')?.addEventListener('click', () => onPrint());
      container.querySelectorAll('[data-quiz-input]').forEach(input => {
        input.addEventListener('input', () => { quizAnswers[input.dataset.quizInput] = input.value; });
      });
      container.querySelectorAll('[data-quiz-speak]').forEach(btn => {
        btn.addEventListener('click', () => {
          stopAutoplay({ silent: true });
          const item = quiz?.items?.find(x => x.wordId === btn.dataset.quizSpeak);
          const status = container.querySelector('#quiz-audio-status');
          if (item) playWordAudio({ id: item.wordId, english: item.english }, {
            onLoading: msg => { if (status) status.textContent = msg; },
            onStart: () => { if (status) status.textContent = `正在朗读（Kokoro 美音）…`; },
            onComplete: () => { if (status) status.textContent = '朗读完毕，请输入英文。'; },
            onError: msg => { if (status) status.textContent = msg; }
          });
        });
      });
      container.querySelector('#quiz-auto-dictate')?.addEventListener('click', () => {
        if (quizDictateSeq) { stopAutoplay(); return; }
        stopAudio();
        quizDictateSeq = true;
        quizDictateIndex = 0;
        const runId = ++autoRunId;
        playQuizSeq(runId);
      });
      container.querySelector('#quiz-form')?.addEventListener('submit', e => {
        e.preventDefault();
        if (!quiz) return;
        stopAutoplay({ silent: true });
        stopAudio();
        quizResult = gradeMockQuiz(quiz, quizAnswers);
        render(container);
      });
      container.querySelector('#quiz-study-missed')?.addEventListener('click', () => {
        if (!quizResult?.missedIds?.length) return;
        const isSent = !!quiz?.items?.some(i => i.customSentence);
        onStartStudyWords(quizResult.missedIds, isSent ? '模拟小测错句学习' : '模拟小测错词学习', { isSentence: isSent });
      });
      container.querySelector('#quiz-dictate-missed')?.addEventListener('click', () => {
        if (!quizResult?.missedIds?.length) return;
        const isSent = !!quiz?.items?.some(i => i.customSentence);
        onStartDictationWords(quizResult.missedIds, isSent ? '模拟小测错句再听写' : '模拟小测错词再听写', { isSentence: isSent });
      });
    } else if (tab === 'autoplay') {
      const words = getAutoWords();
      container.querySelector('#auto-scope')?.addEventListener('change', e => { stopAutoplay({ silent: true }); stopAudio(); autoScope = e.target.value; autoIndex = 0; autoRepeatDone = 0; render(container); });
      container.querySelector('#auto-repeats')?.addEventListener('change', e => { autoRepeats = Number(e.target.value) || 2; autoRepeatDone = 0; updateAutoCard(words); });
      container.querySelector('#auto-gap')?.addEventListener('change', e => { autoGapSec = Number(e.target.value) || 2; });
      container.querySelector('#auto-display')?.addEventListener('change', e => { autoDisplay = e.target.value; updateAutoCard(words); });
      container.querySelector('#auto-loop')?.addEventListener('change', e => { autoLoop = e.target.checked; });
      container.querySelector('#auto-toggle')?.addEventListener('click', () => {
        if (autoPlaying) {
          stopAutoplay();
          stopAudio();
        } else if (words.length) {
          stopAudio();
          autoPlaying = true;
          const runId = ++autoRunId;
          playAutoCurrent(runId);
        }
      });
      container.querySelector('#auto-stop')?.addEventListener('click', () => {
        stopAutoplay();
        stopAudio();
        autoIndex = 0;
        autoRepeatDone = 0;
        updateAutoCard(words);
      });
      container.querySelector('#auto-prev')?.addEventListener('click', () => {
        if (!words.length) return;
        autoIndex = (autoIndex - 1 + words.length) % words.length;
        autoRepeatDone = 0;
        updateAutoCard(words);
        if (autoPlaying) { stopAudio(); autoPlaying = true; playAutoCurrent(++autoRunId); }
      });
      container.querySelector('#auto-next')?.addEventListener('click', () => {
        if (!words.length) return;
        autoIndex = (autoIndex + 1) % words.length;
        autoRepeatDone = 0;
        updateAutoCard(words);
        if (autoPlaying) { stopAudio(); autoPlaying = true; playAutoCurrent(++autoRunId); }
      });
    } else {
      container.querySelector('#print-scope')?.addEventListener('change', e => { printScope = e.target.value; render(container); });
      container.querySelector('#print-layout')?.addEventListener('change', e => { printLayout = e.target.value; render(container); });
      container.querySelector('#print-answers')?.addEventListener('change', e => { printShowAnswers = e.target.checked; render(container); });
      container.querySelector('#print-hint')?.addEventListener('change', e => { printIncludeHint = e.target.checked; render(container); });
      container.querySelector('#print-now')?.addEventListener('click', () => onPrint());
    }
  }

  function render(container) {
    activeContainer = container;
    const ctx = getContext();
    const tabs = `<div class="page-heading no-print"><div><h1>模拟测与工具</h1><p>考前模拟听写/默写小测、A4 默写卷、随身磨耳朵连播与可打印背词单。</p></div></div>
<div class="tool-tabs no-print" role="tablist" aria-label="学习工具">
  <button type="button" role="tab" data-tools-tab="quiz" aria-selected="${tab === 'quiz'}" class="${tab === 'quiz' ? 'primary' : 'secondary'}">模拟小测与默写纸</button>
  <button type="button" role="tab" data-tools-tab="autoplay" aria-selected="${tab === 'autoplay'}" class="${tab === 'autoplay' ? 'primary' : 'secondary'}">随身磨耳朵连播</button>
  <button type="button" role="tab" data-tools-tab="print" aria-selected="${tab === 'print'}" class="${tab === 'print' ? 'primary' : 'secondary'}">可打印背词单</button>
</div>`;
    const body = tab === 'quiz' ? renderQuizTab(ctx) : tab === 'autoplay' ? renderAutoplayTab(ctx) : renderPrintTab(ctx);
    container.innerHTML = tabs + body;
    bindEvents(container, ctx);
  }

  return {
    render,
    stopAutoplay,
    setTab: next => { if (['quiz', 'autoplay', 'print'].includes(next)) tab = next; },
    setQuizConfig: ({ scope, mode, count } = {}) => {
      if (scope) quizScope = scope;
      if (mode === 'dictation' || mode === 'spelling') quizMode = mode;
      if (count !== undefined) quizCount = String(count);
      quiz = null;
      quizAnswers = {};
      quizResult = null;
    }
  };
}
