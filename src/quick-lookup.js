import { normalizeEnglish, sameWord } from './dictionary.js';

export function findWordMatchesInCourses(query, courseCatalog, customWords = []) {
  const key = normalizeEnglish(query);
  if (!key) return { inCourses: [], inCustom: null };

  const inCourses = [];
  for (const course of (courseCatalog?.list || [])) {
    const unitMap = new Map((course.units || []).map(u => [u.id, u.label || u.title || u.id]));
    for (const word of (course.words || [])) {
      const target = { english: query, caseSensitive: false };
      if (sameWord(word, target) || normalizeEnglish(word.english) === key) {
        inCourses.push({
          courseId: course.id,
          courseLabel: course.label,
          unitLabel: unitMap.get(word.unitId) || word.unitId || '',
          word
        });
        break;
      }
    }
  }

  let inCustom = null;
  for (const word of (customWords || [])) {
    if (word.customSentence) continue;
    if (normalizeEnglish(word.english) === key) {
      inCustom = word;
      break;
    }
  }

  return { inCourses, inCustom };
}

export function openQuickLookupDialog({
  dialog,
  lookupEnglish,
  courseCatalog,
  getActiveWords = () => [],
  getCustomWords = () => [],
  onSpeak = () => {},
  onAddWord = () => ({ error: '暂不支持添加。' }),
  onPracticeWord = () => {},
  esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}) {
  if (!dialog) return;
  let version = 0;
  let timer = null;

  dialog.innerHTML = `<div class="dialog-heading"><h2 id="quick-lookup-title">随手查词 · 离线词典与词库</h2><button type="button" class="close" data-quick-close aria-label="关闭">×</button></div>
<form id="quick-lookup-form" class="quick-lookup-form">
  <label for="quick-lookup-input" class="small muted">输入英文单词或短语（支持 Ctrl+K 随时呼出，优先查教材词库与内置离线 ECDICT 词典）</label>
  <div class="quick-lookup-bar">
    <input id="quick-lookup-input" type="search" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" placeholder="例如：penguin、look forward to、curious">
    <button type="submit" class="primary" id="quick-lookup-submit">查词</button>
  </div>
</form>
<div id="quick-lookup-result" class="quick-lookup-result" role="status" aria-live="polite">
  <p class="muted">输入英文后自动查询中文释义、所属教材与 Kokoro 美音。</p>
</div>`;

  if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
  const input = dialog.querySelector('#quick-lookup-input');
  const form = dialog.querySelector('#quick-lookup-form');
  const resultEl = dialog.querySelector('#quick-lookup-result');
  const closeBtn = dialog.querySelector('[data-quick-close]');

  const close = () => {
    clearTimeout(timer);
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
  };
  closeBtn?.addEventListener('click', close);
  dialog.addEventListener('close', () => clearTimeout(timer), { once: true });

  const renderResult = async (rawQuery) => {
    const query = String(rawQuery || '').trim();
    const token = ++version;
    if (!query) {
      resultEl.innerHTML = '<p class="muted">输入英文后自动查询中文释义、所属教材与 Kokoro 美音。</p>';
      return;
    }
    resultEl.innerHTML = '<p class="muted">正在查询词库与离线词典…</p>';

    const matches = findWordMatchesInCourses(query, courseCatalog, getCustomWords());
    const found = await lookupEnglish(query);
    if (token !== version || !dialog.open) return;

    const activeWords = getActiveWords();
    const key = normalizeEnglish(query);
    const activeMatch = activeWords.find(w => !w.customSentence && normalizeEnglish(w.english) === key) || matches.inCustom || null;
    const displayWord = found.found ? (found.matched || query) : query;
    const existingForAudio = activeMatch || matches.inCourses[0]?.word || null;
    const badges = matches.inCourses.map(m => `<span class="badge blue">${esc(m.courseLabel)} · ${esc(m.unitLabel)}</span>`).join('');
    const customBadge = matches.inCustom ? '<span class="badge">已在自定义单词中</span>' : '';
    const notInActiveBadge = (!activeMatch && matches.inCourses.length === 0) ? '<span class="badge">未在教材词库中</span>' : '';

    if (found.found) {
      resultEl.innerHTML = `<div class="quick-lookup-card">
  <div class="quick-lookup-head">
    <strong class="word-en" lang="en">${esc(displayWord)}</strong>
    <span class="badge">${esc(found.source)}</span>
  </div>
  <p class="quick-lookup-meaning">${esc(found.fullChinese || found.chinese)}</p>
  <div class="lookup-badges">${badges}${customBadge}${notInActiveBadge}</div>
  <div class="button-row" style="margin-top:12px">
    <button type="button" class="secondary" id="quick-lookup-speak">◖)) Kokoro 美音朗读</button>
    ${activeMatch ? '<button type="button" class="primary" id="quick-lookup-practice">立即练习这个词</button>' : ''}
  </div>
  <p id="quick-lookup-audio-status" class="inline-note" role="status"></p>
  ${activeMatch ? '' : `<form id="quick-lookup-add-form" class="quick-lookup-add-form">
    <h3>一键收录到自定义单词</h3>
    <div class="form-grid">
      <label>中文释义（可修改）<input name="chinese" maxlength="200" required value="${esc(found.chinese)}"></label>
      <label>分组<input name="group" maxlength="40" value="随手查词"></label>
    </div>
    <div id="quick-lookup-add-status" class="inline-note" role="status"></div>
    <div class="button-row"><button type="submit" class="primary" id="quick-lookup-add-btn">一键收录到自定义单词</button></div>
  </form>`}
</div>`;
    } else {
      const tip = found.status === 'unavailable'
        ? '离线词典暂时未能加载，仍可手动填写释义并收录。'
        : '教材词库与离线 ECDICT 词典暂未查到此词条，可检查拼写或手动填写释义收录。';
      resultEl.innerHTML = `<div class="quick-lookup-card">
  <div class="quick-lookup-head">
    <strong class="word-en" lang="en">${esc(query)}</strong>
    <span class="badge">${found.status === 'unavailable' ? '词典暂不可用' : '未查到释义'}</span>
  </div>
  <p class="inline-note">${esc(tip)}</p>
  <div class="lookup-badges">${badges}${customBadge}</div>
  <div class="button-row" style="margin-top:10px">
    <button type="button" class="secondary" id="quick-lookup-speak">◖)) Kokoro 美音朗读</button>
    ${activeMatch ? '<button type="button" class="primary" id="quick-lookup-practice">立即练习这个词</button>' : ''}
  </div>
  <p id="quick-lookup-audio-status" class="inline-note" role="status"></p>
  ${activeMatch ? '' : `<form id="quick-lookup-add-form" class="quick-lookup-add-form">
    <h3>手动收录到自定义单词</h3>
    <div class="form-grid">
      <label>中文释义 *<input name="chinese" maxlength="200" required placeholder="输入中文释义"></label>
      <label>分组<input name="group" maxlength="40" value="随手查词"></label>
    </div>
    <div id="quick-lookup-add-status" class="inline-note" role="status"></div>
    <div class="button-row"><button type="submit" class="primary" id="quick-lookup-add-btn">手动收录到自定义单词</button></div>
  </form>`}
</div>`;
    }

    resultEl.querySelector('#quick-lookup-speak')?.addEventListener('click', () => {
      const statusEl = resultEl.querySelector('#quick-lookup-audio-status');
      onSpeak(existingForAudio || { english: displayWord }, statusEl);
    });

    resultEl.querySelector('#quick-lookup-practice')?.addEventListener('click', () => {
      if (activeMatch) {
        close();
        onPracticeWord(activeMatch);
      }
    });

    resultEl.querySelector('#quick-lookup-add-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const statusEl = resultEl.querySelector('#quick-lookup-add-status');
      const res = onAddWord({
        english: displayWord,
        chinese: String(e.target.elements?.chinese?.value || '').trim(),
        group: String(e.target.elements?.group?.value || '').trim() || '随手查词'
      });
      if (res?.error) {
        if (statusEl) {
          statusEl.textContent = res.error;
          statusEl.className = 'notice error';
        }
        return;
      }
      renderResult(displayWord);
    });
  };

  form?.addEventListener('submit', e => {
    e.preventDefault();
    clearTimeout(timer);
    renderResult(input.value);
  });

  input?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => renderResult(input.value), 260);
  });

  input?.focus();
}
