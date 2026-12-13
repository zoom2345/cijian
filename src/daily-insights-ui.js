import {pageSlice,paginationHTML,bindPagination,focusPagination} from './pagination.js';
const priorityPages=new WeakMap();
/** Read-only presentation of the local daily report; navigation never grades an answer. */
const MODE_LABELS={memory:'单词记忆',meaning:'翻译辨义',listening:'听力辨义',dictation:'听写训练',spelling:'默写训练',usage:'词项运用',sentence:'句子听写',phrase:'固定搭配',context:'搭配与语境',reading:'阅读理解',cloze:'完形填空',analysis:'句子分析'};
const count=value=>Number.isFinite(value)&&value>=0?Math.floor(value):null;
const countText=value=>count(value)===null?'未记录':String(count(value));
const percent=value=>Number.isFinite(value)&&value>=0&&value<=100?`${Number(value.toFixed(1))}%`:null;

function duration(ms){
 if(!Number.isFinite(ms)||ms<0)return '未记录';
 const seconds=Math.floor(ms/1000),minutes=Math.floor(seconds/60);
 return minutes>=60?`${Math.floor(minutes/60)}小时${minutes%60}分`:`${minutes}分${seconds%60}秒`;
}
function compactDuration(ms){
 if(!Number.isFinite(ms)||ms<0)return '未记录';
 const seconds=Math.floor(ms/1000),minutes=Math.floor(seconds/60);
 if(minutes>=60)return `${Math.floor(minutes/60)}小时${minutes%60}分`;
 if(minutes>0)return `${minutes}分`;
 return `${seconds}秒`;
}
function recordedSince(value){
 if(value===null||value===undefined||value==='')return '首次使用新版时';
 const date=new Date(value);
 return Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'首次使用新版时';
}
function accuracyText(stats,available){
 if(!available)return '无法读取';
 return count(stats.independentAttempts)>0&&percent(stats.accuracy)!==null?percent(stats.accuracy):'暂无可核对首答';
}
function advice(report,available){
 if(!available)return '逐题记录暂不可用。可以先查看原复习入口；新增记录可能未保存，刷新可能丢失。';
 const attempts=count(report.independentAttempts);
 if(attempts===null)return '目前缺少可核对的首答样本，暂不判断学习表现。可以按到期安排继续练习。';
 if(attempts<5)return `目前记录了${attempts}次无提示首答，样本较少，暂不据此判断能力。继续正常练习即可。`;
 if(count(report.wrong)>0)return `已有${countText(report.wrong)}次错误作答记录，可先核对下方条目，再按原计划复习。订正完成与无提示首答分别记录。`;
 if(count(report.wrong)===0)return '已记录的作答中暂未出现错误，可继续查看到期安排；这不代表全天表现或长期掌握。';
 return '可以结合模式明细与到期安排选择下一项练习；当前统计不代表长期掌握。';
}

function formatDateTime(date = new Date()) {
 const p = n => String(n).padStart(2, '0');
 return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}
function timeDeltaText(curr, prev) {
 if (!Number.isFinite(curr) || curr < 0) return '当前无法统计有效时长';
 if (!Number.isFinite(prev) || prev < 0) return '本周全模块活动估算';
 const diff = curr - prev;
 if (Math.abs(diff) < 1000) return '与上周持平';
 return diff > 0 ? `比上周多 ${compactDuration(diff)}` : `比上周少 ${compactDuration(-diff)}`;
}
function accuracyDeltaText(currStats, prevStats, available) {
 if (!available) return '逐题记录暂不可用';
 const cAcc = currStats?.accuracy, pAcc = prevStats?.accuracy;
 if (!Number.isFinite(cAcc)) return '本周暂无无提示首答';
 if (!Number.isFinite(pAcc)) return `${countText(currStats.independentCorrect)} / ${countText(currStats.independentAttempts)} 次无提示首答正确`;
 const diff = Number((cAcc - pAcc).toFixed(1));
 if (diff === 0) return '与上周持平';
 return diff > 0 ? `较上周 +${diff}%` : `较上周 ${diff}%`;
}
function renderStreakSection(streak, escape) {
 const goalOptions = [0, 10, 15, 20, 30, 45, 60];
 const goal = Number.isFinite(streak.goalMinutes) ? streak.goalMinutes : 0;
 const pct = goal > 0 && Number.isFinite(streak.goalProgress) ? Math.max(0, Math.min(100, Math.round(streak.goalProgress * 100))) : 0;
 const goalProgressHTML = goal === 0
  ? '<p class="inline-note">未设置每日目标</p>'
  : streak.goalProgress !== null
   ? `<div class="streak-goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i class="streak-goal-fill" style="width:${pct}%"></i></div><p class="streak-goal-text">今日 ${escape(compactDuration(streak.todayMs ?? 0))} / ${goal} 分钟${streak.goalMet ? ' <span class="streak-goal-badge">今日目标已完成 ✓</span>' : ''}</p>`
   : '<p class="inline-note">练习计时暂不可用</p>';
 const cells = Array.isArray(streak.calendar) ? streak.calendar : [];
 return `<section class="panel daily-streak" id="daily-streak" aria-labelledby="daily-streak-title">
  <div class="streak-stats">
   <h2 id="daily-streak-title">学习打卡</h2>
   <p class="streak-headline">连续学习 <strong id="daily-streak-current" class="streak-number">${escape(streak.current ?? 0)}</strong> 天</p>
   <p class="small muted">最长连续 ${escape(streak.longest ?? 0)} 天 · 近 30 天学习 ${escape(streak.activeDays30 ?? 0)} 天</p>
   ${!streak.todayActive ? '<p class="inline-note streak-nudge">今天还没打卡，完成 1 分钟有效练习或作答一题即可保持连续</p>' : ''}
  </div>
  <div class="streak-goal">
   <label for="daily-goal-select">每日目标 <select id="daily-goal-select">${goalOptions.map(m => `<option value="${m}"${goal === m ? ' selected' : ''}>${m === 0 ? '关闭' : `${m} 分钟`}</option>`).join('')}</select></label>
   ${goalProgressHTML}
  </div>
  <div class="streak-cal-wrap">
   <div class="streak-weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
   <div class="streak-calendar">${cells.map(cell => {
    const cls = ['streak-cell', cell.active ? 'is-active' : '', cell.goalMet ? 'is-goal' : '', cell.isToday ? 'is-today' : '', cell.isFuture ? 'is-future' : ''].filter(Boolean).join(' ');
    const tip = cell.isFuture ? '未到日期' : cell.timeMs !== null ? compactDuration(cell.timeMs) : cell.active ? '已打卡' : '未学习';
    return `<span class="${cls}" data-streak-day="${escape(cell.day)}" title="${escape(`${cell.day} · ${tip}`)}">${escape(cell.dayOfMonth)}</span>`;
   }).join('')}</div>
   <div class="streak-legend" aria-hidden="true"><span><i class="streak-dot"></i>未学习</span><span><i class="streak-dot is-active"></i>已打卡</span><span><i class="streak-dot is-goal"></i>达成目标</span></div>
  </div>
  <p class="inline-note streak-footnote">当天有效练习满 1 分钟或有作答记录即算打卡；今天尚未学习不会中断连续天数。</p>
 </section>`;
}
function renderWeeklySection({ weekly, weekOffset, escape }) {
 const prevDisabled = weekOffset >= 52 ? ' disabled' : '', nextDisabled = weekOffset <= 0 ? ' disabled' : '';
 if (!weekly || typeof weekly !== 'object') {
  return `<div class="page-heading"><div><h1 id="weekly-report-title">每周学习报告</h1><p>当前账号学习记录</p></div></div><p id="weekly-empty" class="notice">暂无可生成的周报数据。</p>`;
 }
 const available = weekly.available === true;
 const stat = value => available ? countText(value) : '无法读取';
 const totals = weekly.totals || {}, prev = weekly.previous || {};
 const days = Array.isArray(weekly.days) ? weekly.days : [];
 const knownTimes = days.filter(d => !d.isFuture && Number.isFinite(d.timeMs) && d.timeMs >= 0);
 const maxDayMs = Math.max(60000, ...knownTimes.map(d => d.timeMs));
 const modes = Array.isArray(weekly.modes) ? weekly.modes : [];
 const mistakes = available && Array.isArray(weekly.mistakes) ? weekly.mistakes : [];
 const metricCard = (id, label, value, detail, deltaCls = '') => `<section class="metric" data-weekly-metric="${escape(id)}"><span>${escape(label)}</span><strong${value === '暂无可核对首答' || value === '无法读取' || value === '未记录' ? ' class="daily-missing"' : ''}>${escape(value)}</strong><p class="daily-metric-detail${deltaCls ? ` ${deltaCls}` : ''}">${escape(detail)}</p></section>`;
 const tDiff = Number.isFinite(totals.timeMs) && Number.isFinite(prev.timeMs) ? totals.timeMs - prev.timeMs : 0;
 const tCls = tDiff > 1000 ? 'weekly-delta up' : tDiff < -1000 ? 'weekly-delta down' : '';
 const aDiff = available && Number.isFinite(totals.accuracy) && Number.isFinite(prev.accuracy) ? Number((totals.accuracy - prev.accuracy).toFixed(1)) : 0;
 const aCls = aDiff > 0 ? 'weekly-delta up' : aDiff < 0 ? 'weekly-delta down' : '';
 const newValue = !available ? '无法读取' : `${countText(weekly.newItems)} 项${weekly.newItemsReliable ? '' : '（部分记录）'}`;
 const masteredValue = count(weekly.masteredCount) !== null && count(weekly.totalWords) !== null ? `${weekly.masteredCount} / ${weekly.totalWords}` : '未记录';
 const learnedDetail = count(weekly.learnedCount) !== null ? `当前累计 · 已学 ${weekly.learnedCount} 项` : '当前累计';
 return `<div class="page-heading"><div><h1 id="weekly-report-title">每周学习报告</h1><p>${escape(weekly.rangeLabel || '')} · 当前账号学习记录</p></div><div class="button-row no-print weekly-controls"><button id="weekly-prev" type="button" class="secondary"${prevDisabled}>上一周</button><button id="weekly-next" type="button" class="secondary"${nextDisabled}>下一周</button><button id="weekly-print" type="button" class="primary">打印 / 保存为 PDF</button></div></div>
  ${!available ? '<p class="notice" role="status">逐题记录暂不可用，以下按可读取部分展示。</p>' : weekly.partial ? '<p class="coverage-label">本周起点早于本机新版启用时间，部分早期统计只覆盖已记录部分。</p>' : ''}
  <div class="metrics daily-metrics weekly-metrics">
   ${metricCard('time', '本周有效练习时长', duration(totals.timeMs), timeDeltaText(totals.timeMs, prev.timeMs), tCls)}
   ${metricCard('days', '学习天数', `${countText(totals.activeDays ?? 0)} / 7 天`, '有效练习满 1 分钟或有作答记为活跃')}
   ${metricCard('attempts', '作答题次', stat(totals.total), available ? `首答 ${countText(totals.firstAttempts)} · 订正 ${countText(totals.corrections)}` : '逐题记录暂不可用')}
   ${metricCard('accuracy', '无提示首答正确率', accuracyText(totals, available), accuracyDeltaText(totals, prev, available), aCls)}
   ${metricCard('new', '本周新练习条目', newValue, '按所有已记录事件首次出现周汇总')}
   ${metricCard('mastered', '当前已掌握词项', masteredValue, learnedDetail)}
  </div>
  <section class="panel" aria-labelledby="weekly-days-title"><div class="panel-heading"><h2 id="weekly-days-title">本周每日学习趋势</h2><span class="small muted">周一至周日</span></div>
   <div class="daily-trend-grid">${days.map(d => {
    const ratio = !d.isFuture && Number.isFinite(d.timeMs) && d.timeMs > 0 ? Math.max(8, Math.round(d.timeMs / maxDayMs * 100)) : 0;
    const acc = d.isFuture ? '—' : !available ? '无法读取' : count(d.independentAttempts) > 0 && percent(d.accuracy) !== null ? percent(d.accuracy) : '—';
    const meta = d.isFuture ? '—' : !available ? '无法读取' : `${countText(d.total)} 题`;
    const tLabel = d.isFuture ? '—' : compactDuration(d.timeMs);
    return `<div class="daily-trend-col${d.isToday ? ' is-today' : ''}${d.isFuture ? ' is-future' : ''}" data-weekly-day="${escape(d.day)}"><span class="daily-trend-time">${escape(tLabel)}</span><div class="daily-trend-bar-track" aria-hidden="true"><i class="daily-trend-bar-fill" style="height:${ratio}%"></i></div><strong class="daily-trend-acc">${escape(acc)}</strong><span class="daily-trend-meta">${escape(meta)}</span><span class="daily-trend-day">${escape(`${d.weekday} ${d.shortLabel}`)}</span></div>`;
   }).join('')}</div>
  </section>
  <section class="panel" aria-labelledby="weekly-modes-title"><div class="panel-heading"><h2 id="weekly-modes-title">本周各模式明细</h2><span class="small muted">仅显示有作答的模式</span></div>
   <div class="daily-table-scroll" role="region" aria-label="本周各模式明细" tabindex="0"><table id="weekly-mode-table"><thead><tr><th scope="col">学习模式</th><th scope="col">作答题次</th><th scope="col">无提示首答率</th><th scope="col">首答错误</th></tr></thead><tbody>
    ${modes.length ? modes.map(m => `<tr><th scope="row">${escape(m.label || MODE_LABELS[m.id] || m.id)}</th><td>${escape(stat(m.total))}</td><td><strong>${escape(accuracyText(m, available))}</strong><span class="daily-cell-note">${escape(available ? `${countText(m.independentCorrect)} / ${countText(m.independentAttempts)}` : '无法读取')}</span></td><td>${escape(stat(m.wrong))}</td></tr>`).join('') : `<tr><td colspan="4">${available ? '本周暂未记录作答明细。' : '逐题记录暂不可用。'}</td></tr>`}
   </tbody></table></div>
  </section>
  <section class="panel" id="weekly-mistakes" aria-labelledby="weekly-mistakes-title"><h2 id="weekly-mistakes-title">本周高频错题（前 10 项）</h2>
   ${mistakes.length ? `<ol class="daily-priority-list">${mistakes.map(m => `<li><div class="daily-priority-content"><h3>${escape(m.label || m.itemId)}</h3><p class="small muted">${escape(MODE_LABELS[m.mode] || m.mode)} · 错 ${escape(countText(m.wrong))} 次 · 首答 ${escape(countText(m.attempts))} 次</p></div></li>`).join('')}</ol>` : `<div class="daily-empty"><p>${available ? '本周已记录作答中没有错题。' : '逐题记录暂不可用，无法汇总错题。'}</p></div>`}
  </section>
  <p class="inline-note daily-table-footnote">按自然周（周一至周日）汇总当前账号已记录数据，仅反映已保存活动。生成时间 ${escape(formatDateTime())}</p>`;
}

export function renderDailyInsights(options){
 const {element,report={},esc,onRefresh,onNavigate,onGoalChange,tab='today',weekly=null,weekOffset=0,onTab,onWeek,onPrint}=options;
 const escape=value=>esc(String(value??'')),available=report.available===true;
 const tabsHTML=`<div class="daily-tabs no-print" role="tablist" aria-label="学情视图"><button type="button" class="daily-tab" role="tab" data-daily-tab="today" aria-selected="${tab!=='week'?'true':'false'}">今日学情</button><button type="button" class="daily-tab" role="tab" data-daily-tab="week" aria-selected="${tab==='week'?'true':'false'}">每周报告</button></div>`;
 if(tab==='week'){
  element.innerHTML=`<div class="daily-insights">${tabsHTML}${renderWeeklySection({weekly,weekOffset,escape})}</div>`;
  element.querySelectorAll('[data-daily-tab]').forEach(btn=>{btn.onclick=()=>onTab?.(btn.dataset.dailyTab);});
  const prevBtn=element.querySelector('#weekly-prev'),nextBtn=element.querySelector('#weekly-next'),printBtn=element.querySelector('#weekly-print');
  if(prevBtn)prevBtn.onclick=()=>onWeek?.(weekOffset+1);
  if(nextBtn)nextBtn.onclick=()=>onWeek?.(weekOffset-1);
  if(printBtn)printBtn.onclick=()=>onPrint?.();
  return;
 }
 const stat=value=>available?countText(value):'无法读取';
 const modes=Array.isArray(report.modes)?report.modes:[];
 const priorities=available&&Array.isArray(report.priorities)?report.priorities:[];
 const saved=priorityPages.get(element),page=pageSlice(priorities,saved?.day===report.day?saved.page:0,10),shownPriorities=page.items,pager=paginationHTML(page,{key:'daily-priorities',label:'优先检查与复习',itemLabel:'项'});
 priorityPages.set(element,{day:report.day,page:page.page});
 const navigation=(mode,label,itemId)=>{
  const destination=Object.hasOwn(MODE_LABELS,mode)||mode==='track'?mode:'track';
  return `<button type="button" class="secondary" data-daily-navigate="${escape(destination)}"${itemId?` data-daily-item="${escape(itemId)}"`:''}>${escape(label)}</button>`;
 };
 const fraction=available?`${countText(report.independentCorrect)} / ${countText(report.independentAttempts)} 次无提示首答正确`:'逐题记录暂不可用';
 const due=count(report.dueCount)===null?'无法读取':`${countText(report.dueCount)} 项`;
 const metric=(id,label,value,detail)=>`<section class="metric" data-daily-metric="${escape(id)}"><span>${escape(label)}</span><strong data-daily-value${value==='暂无可核对首答'||value==='无法读取'||value==='未记录'?' class="daily-missing"':''}>${escape(value)}</strong><p class="daily-metric-detail">${escape(detail)}</p></section>`;
 const coverage=report.partial
  ?`逐题统计从本机首次使用新版时间（${recordedSince(report.startedAt)}）开始。升级前的单词作答与订正过程无法完整还原，以下只展示已记录部分。`
  :`按本机自然日汇总已记录部分；逐题记录从${recordedSince(report.startedAt)}开始。这些统计不代表全天表现或长期掌握。`;
 const trend=Array.isArray(report.trend7d)?report.trend7d:[];
 const knownTrendTime=trend.filter(item=>Number.isFinite(item.timeMs)&&item.timeMs>=0);
 const trendTotalMs=knownTrendTime.reduce((sum,item)=>sum+item.timeMs,0);
 const maxTrendMs=Math.max(60000,...knownTrendTime.map(item=>item.timeMs));
 const activeTrendDays=trend.filter(item=>(item.timeMs||0)>0||(available&&item.total>0)).length;
 const trendSummary=knownTrendTime.length?`近 7 天累计 ${duration(trendTotalMs)} · 活跃 ${activeTrendDays} 天`:'近 7 天暂未记录有效练习时长';
 const trendSection=trend.length?`<section class="panel daily-trend" id="daily-insights-trend" aria-labelledby="daily-trend-title"><div class="panel-heading"><h2 id="daily-trend-title">近 7 天学情趋势</h2><span class="small muted">${escape(trendSummary)}</span></div><div class="daily-trend-grid">${trend.map(item=>{
  const ratio=Number.isFinite(item.timeMs)&&item.timeMs>0?Math.max(8,Math.round(item.timeMs/maxTrendMs*100)):0;
  const acc=!available?'无法读取':count(item.independentAttempts)>0&&percent(item.accuracy)!==null?percent(item.accuracy):'—';
  const attemptsText=!available?'无法读取':`${countText(item.total)} 题`;
  return `<div class="daily-trend-col${item.isToday?' is-today':''}" data-daily-trend-day="${escape(item.day)}"><span class="daily-trend-time">${escape(compactDuration(item.timeMs))}</span><div class="daily-trend-bar-track" aria-hidden="true"><i class="daily-trend-bar-fill" style="height:${ratio}%"></i></div><strong class="daily-trend-acc">${escape(acc)}</strong><span class="daily-trend-meta">${escape(attemptsText)}</span><span class="daily-trend-day">${escape(item.shortLabel)}${item.isToday?' 今天':''}</span></div>`;
 }).join('')}</div><p class="inline-note daily-table-footnote">按设备自然日汇总最近 7 天已记录的有效练习时长、作答题次与无提示首答正确率；无样本日期显示“—”，不补算历史。</p></section>`:'';
 const streakSection=report.streak&&typeof report.streak==='object'?renderStreakSection(report.streak,escape):'';
 element.innerHTML=`<div class="daily-insights">
  ${tabsHTML}
  <div class="page-heading"><div><h1 id="daily-insights-title">今日学情</h1><p>${escape(report.day||'今天')} · 当前账号学习记录</p></div><button id="daily-insights-refresh" type="button" class="secondary">刷新统计</button></div>
  ${!available?'<p id="daily-insights-availability" class="notice" role="status">逐题记录暂不可用，无法确认当前统计。新增记录可能未保存，刷新可能丢失。练习时长和到期安排按各自可读取的数据展示。</p>':''}
  <p id="daily-insights-coverage" class="coverage-label">${escape(coverage)}</p>
  ${count(report.invalidCount)>0?`<p class="notice">有 ${escape(countText(report.invalidCount))} 条格式异常的记录未纳入统计。</p>`:''}
  ${streakSection}
  <div class="metrics daily-metrics">
   ${metric('time','有效练习时长',duration(report.timeMs),'全模块活动估算；与逐题统计的采集窗口不同。')}
   ${metric('accuracy','无提示首答正确率',accuracyText(report,available),fraction)}
   ${metric('attempts','已记录作答题次',stat(report.total),'按已记录事件计数；各类作答在下表分别展示。')}
   ${metric('due','当前到期能力',due,'按当前排期计数；同一词条可能有多项到期。')}
  </div>
  <section class="panel daily-advice" aria-labelledby="daily-advice-title"><h2 id="daily-advice-title">接下来可以怎么学</h2><p id="daily-insights-advice">${escape(advice(report,available))}</p></section>
  ${trendSection}
  <section class="panel" aria-labelledby="daily-modes-title"><div class="panel-heading"><h2 id="daily-modes-title">各模式学习明细</h2><span class="small muted">时长未按模式记录</span></div>
   <p class="inline-note" id="daily-mode-note">首次作答包括提示后的首次提交；无提示首答率只看未使用提示的首答。自评与订正单独展示。</p>
   <div class="daily-table-scroll" role="region" aria-label="各模式学习明细，可横向滚动" tabindex="0"><table id="daily-insights-mode-table" aria-describedby="daily-mode-note"><thead><tr><th scope="col">学习模式</th><th scope="col">首次作答</th><th scope="col">无提示首答率</th><th scope="col">首答错误</th><th scope="col">提示后首答</th><th scope="col">自评</th><th scope="col">订正提交 / 正确</th></tr></thead><tbody>
    ${modes.length?modes.map(mode=>`<tr data-daily-mode-row="${escape(mode.id)}"><th scope="row">${escape(mode.label||MODE_LABELS[mode.id]||mode.id)}</th><td>${escape(stat(mode.firstAttempts))}</td><td><strong>${escape(accuracyText(mode,available))}</strong><span class="daily-cell-note">${escape(available?`${countText(mode.independentCorrect)} / ${countText(mode.independentAttempts)}`:'无法读取')}</span></td><td>${escape(stat(mode.wrong))}</td><td>${escape(stat(mode.assisted))}</td><td>${escape(stat(mode.self))}</td><td>${escape(stat(mode.corrections))} / ${escape(stat(mode.correctionCorrect))}</td></tr>`).join(''):`<tr><td colspan="7">${available?'暂未记录可展示的模式明细。':'逐题记录暂不可用。'}</td></tr>`}
   </tbody></table></div>
   <p class="inline-note daily-table-footnote">“订正正确”是订正提交中的正确次数；每一轮分别计数，不加入首答正确率。已记录完成订正：${escape(stat(report.correctionCompleted))} 次。</p>
  </section>
  <section class="panel" id="daily-insights-priorities" aria-labelledby="daily-priorities-title"><div class="panel-heading"><h2 id="daily-priorities-title">优先检查与复习</h2>${navigation('track','查看到期复习')}</div>
   <p class="inline-note">以下建议仅依据已记录作答。按钮打开原学习入口，不自动开始练习，也不改变成绩或覆盖未完成的小组。</p>
   ${pager}${shownPriorities.length?`<ol class="daily-priority-list" start="${page.start}">${shownPriorities.map(item=>`<li><div class="daily-priority-content"><h3>${escape(item.label||item.itemId||'未命名项目')}</h3><p>${escape(item.reason||'请回到原学习入口核对这项记录。')}</p><p class="small muted">${escape(MODE_LABELS[item.mode]||item.mode||'学习记录')} · 错误 ${escape(countText(item.wrong))} 次 · 无提示首答正确 ${escape(countText(item.independentCorrect))} 次 · 订正完成 ${escape(countText(item.correctionCompleted))} 次</p></div>${navigation(item.mode,'进入原学习入口',item.itemId)}</li>`).join('')}</ol>`:`<div id="daily-insights-empty" class="daily-empty"><p>${available?'已记录部分暂无需要优先检查的错题。可以查看当前到期安排。':'暂时无法从逐题记录生成清单。可以查看原复习入口。'}</p></div>`}${pager}
  </section>
  <details id="daily-insights-method" class="panel daily-method"><summary>这些数字是怎么统计的</summary><ul>
   <li>以设备本地日期划分自然日，统计当前登录账号的已记录学习数据，并随账号云端同步。</li>
   <li>单词与搭配按本轮题目的首次提交统计；句子与连续语境题沿用原模式的首次记录，已揭示答案的再次练习归入订正。提示辅助、自评、订正提交均不进入无提示首答正确率。</li>
   <li>无提示首答正确率 = 无提示首答正确次数 ÷ 无提示首答次数。没有可核对样本时不显示百分比；音频播放不计入正确率。</li>
   <li>三轮订正按实际提交次数和正确次数另行记录；完成订正不等于新增一次独立首答，也不据此判断长期掌握。</li>
   <li>有效练习时长沿用全模块活动估算，包含符合原计时规则的练习、音频和停留时间。它与新版逐题记录的采集窗口不同，不用于推算各模式时长。</li>
   <li>旧历史或缺少时间、分类的记录无法完整还原。未记录与无法读取不等于零；页面只说明已记录部分，不代表全天或长期掌握。</li>
  </ul></details>
 </div>`;
 bindPagination(element,{onChange:(key,nextPage)=>{priorityPages.set(element,{day:report.day,page:nextPage});renderDailyInsights(options);focusPagination(element,key);}});
 element.querySelectorAll('[data-daily-tab]').forEach(btn=>{btn.onclick=()=>onTab?.(btn.dataset.dailyTab);});
 const goalSelect=element.querySelector('#daily-goal-select');
 if(goalSelect)goalSelect.onchange=()=>onGoalChange?.(Number(goalSelect.value));
 const refreshBtn=element.querySelector('#daily-insights-refresh');
 if(refreshBtn)refreshBtn.onclick=()=>onRefresh?.();
 element.querySelectorAll('[data-daily-navigate]').forEach(button=>{button.onclick=()=>onNavigate?.(button.dataset.dailyNavigate,button.dataset.dailyItem||undefined);});
}
