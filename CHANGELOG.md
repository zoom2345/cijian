# Changelog

## 1.15.5 (2026-12-19)

- **恢复全站免费自然 Kokoro-82M 美音（移除机械有道发音）**：排查确认项目原本使用的免费自然美音即开源 **Kokoro-82M v1.0**（`af_heart` 女声 / `am_michael` 男声，Apache-2.0）。本次彻底移除 `1.15.4` 引入的有道在线发音接口（`dict.youdao.com/dictvoice`），全面恢复 Kokoro 美音播放：
  - 711 条七上预录制教材词及 325 条七下/新概念重合词条直接在线播放项目托管的 Kokoro MP3（无需下载模型）。
  - 自定义单词、句子及尚未预录制的 920 条七下/新概念独有词条使用同款免费本机 Kokoro 模型生成（首次下载后缓存复用），并新增 `cleanSpokenEnglish()` 自动清理教材短语中的省略号与 `sb`/`sth` 缩写，避免念出多余符号。

## 1.15.4 (2026-12-19)

- **#1 随手查词栏（`src/quick-lookup.js`）**：顶栏新增「查词」入口（支持 `Ctrl+K` / `Cmd+K` 随时呼出），查询教材词库（七上/七下/新概念一册/自定义词）与离线 ECDICT 通用词典，显示所属教材单元、提供 Kokoro 美音朗读；未收录词可一键加入自定义单词，已收录词可立即进入练习。
- **#2 模拟听写/默写小测与 A4 默写纸（`src/study-tools.js`）**：新增侧边栏「模拟测与工具」模块，支持按范围/题型（看中文默写 / 听美音听写）/题量（10/20/30/全部）/顺序生成考前模拟小测，听写支持顺序自动报词且输入保持静音，交卷统一批改并附拼写差异对照，支持一键先学或再听写本次错词，同时支持打印/保存为 A4 默写卷与独立答案页。模拟小测不改动记忆强度与艾宾浩斯排期。
- **#3 随身磨耳朵 / 单元连播（`src/study-tools.js`）**：支持按单元、未掌握词、错词本或今日错词自动连播 Kokoro 美音，可调节每词朗读次数（1–3 遍）、词间停顿（1–4 秒）、显示模式（英+中/仅英/仅中/纯盲听）与循环播放；切页、暂停或切后台自动停止，不影响原有排期。
- **#4 词形变化与不规则变形专项（`src/word-lab.js`）**：新增侧边栏「词形与错因」模块，自动提取教材词表标注的不规则复数与过去式（如 `wolf → wolves`、`leaf → leaves`、`snowman → snowmen`、`fisherman → fishermen`、`teach → taught`、`bite → bit`、`lay → laid`）并整理常用初中不规则变化与派生词族；在单词学习页同步展示已核对词形提示，并提供分类型练习与 Kokoro 速查表。
- **#5 高频错拼模式诊断与易混词对比练（`src/word-lab.js`、`src/app.js`）**：听写/默写提交时向逐题账本记录 `detail: { rating, input }`（完全兼容 `BACKUP_VERSION = 1`），自动归纳双写字母、相邻字母颠倒、元音混淆、漏写/多写与辅音误写等错拼模式及高频错词结构标签；内置初中易混词对比辨析练与朗读卡片。
- **#7 可打印背词单与遮盖自测表（`src/study-tools.js`、`styles.css`）**：复用打印样式，支持导出双栏背词单、遮盖英文默写纸与遮盖中文自测表（可选独立答案页与记忆提示）。
- **语音路由调整（`src/audio.js`、`src/app.js`）**：按用户要求，全部内置教材单词（七上、七下、新概念第一册，含查词/小测/磨耳朵/词形）统一使用联网在线美音接口（`https://dict.youdao.com/dictvoice?audio=...&type=2`，直连播放避免 CORS）；自定义单词与句子继续保留浏览器本机 Kokoro AI 合成美音（首次下载模型后本地缓存）；内置 50 句整句听写与语境例句录音保留预生成美音文件。
- 按用户要求，本次**未实现**原建议第 6 项（桌面端 `1/2/3/4`、`Space`、`Alt+H` 答题快捷键及快捷键速查卡）。

## 1.15.3 (2026-12-19)

- **版本号规范修正**：按用户指示将版本号统一修正为 **1.15.3**（包含人教版七年级下册 Unit 1–Unit 8 共 454 词条、新概念英语第一册 115 课共 906 词条、多教材切换及全部既有功能），后续版本严格按每次 `+0.0.1` 递增（`1.15.4`、`1.15.5`……）。
- 以下旧版本小节 `1.16.0` / `1.17.0` 仅作为历史操作记录原样保留，当前线上与备份版本均为 **1.15.3**。

## 1.17.0 (2026-12-19)

- **完整导入人教版七年级下册（`g7b`）单元词表**：对照书后 *Vocabulary in Each Unit*（p.97–p.105）全部 9 页教材原图逐条视觉核对录入 Unit 1–Unit 8 共 **454** 个单词与短语（Unit 1：47、Unit 2：55、Unit 3：54、Unit 4：60、Unit 5：62、Unit 6：60、Unit 7：52、Unit 8：64）；按用户要求严格排除全部 11 个人名（`Malee`、`Mary`、`Tony`、`Anne`、`Eric`、`Steve`、`Adam`、`Beth`、`Anna`、`John`、`Hans Christian Andersen`），保留地名/节日/菜名/机构等专有名词，并支持常见可接受拼写变体（如 `not at all`、`practice`、`gray`、`neighbor`、`theater` 等）。
- **七下教材界面与元数据完善**：`src/courses.js` 支持词条级 `sourcePage` 与七下专属提示方式（「教材单词回忆」），并更新七下默认元数据；`src/app.js` 为 `g7b-vocabulary.json` 增加 `?v=1.17.0` 缓存破除参数，并将 `g7b-u1`–`g7b-u8` 在任务中心、单元单项选择页与单元循环标题中统一显示为「教材单词」。
- **测试更新**：新增七下词表完整性测试（校验 8 单元数量、454 词条格式与唯一 ID、11 个人名排除及可接受答案）并更新多教材切换集成测试，验证七上 / 七下 / 新概念一册完整切换且进度不丢失。

## 1.16.0 (2026-12-19)

- **新增多教材切换（设置与来源 → 学习教材）**：支持在 **人教版七年级上册**（`g7a`，711 词项）、**人教版七年级下册**（`g7b`，入口已就绪待导入未加密词表）与 **新概念英语第一册**（`nce1`，906 条课文生词与短语）之间切换；新增可选字段 `settings.course`（默认 `g7a`，向后兼容，`BACKUP_VERSION = 1` 不变），各册词项编号独立、互不覆盖进度。
- **完整导入新概念英语第一册生词与短语**：从 `14797329 (1).pdf` 逐页提取全部 115 课含「New words and expressions（生词和短语）」栏的高清拼版并视觉核对录入 906 个词条（其余 29 课为纯练习无生词栏），支持按课程范围（`Lesson 1–36` 等）筛选浏览，并复用七上已预录制的 Kokoro 同词美音 MP3（其余词走本机 Kokoro 合成）。
- **七年级下册占位入口**：因所提供 `.edupdf` 文件为加密容器且不进行破解，先保留 `g7b` 独立切换入口与待导入提示，待提供未加密 PDF 或词表后直接填充上线。

## 1.15.0 (2026-12-13)

- **新增「今日听写错词」板块**（`#daily-spelling-mistakes`）：
  - 自动从当日逐题记录中归集在**听写训练**与**默写训练**拼写出错的词项（支持筛选“全部拼写错误 / 仅听写出错 / 仅默写出错”，保留句型排除，完全复用现有账本数据与 `BACKUP_VERSION = 1`）。
  - 支持**先只学习今日错词**（`study` 复习页，不打乱原词排期），学完后一键进入**只针对这批词的再次听写**；再次听写完成后展示通过/仍错统计，支持一键继续学习或直接再听写仍错的词，并在列表记录「今日已再次听写通过 ✓」或「待巩固」状态。

## 1.14.0 (2026-12-12)

- **连续学习打卡与每日目标**：在「今日学情」新增学习打卡区，展示连续学习天数、最长连续天数、近 30 天活跃天数及 6 周周一至周日打卡日历；支持设置每日练习时长目标（默认 20 分钟，可选关闭或 10–60 分钟），提供进度条与达成时一次性完成提示；新增可选字段 `settings.dailyGoalMinutes`（向后兼容，`BACKUP_VERSION` 保持 `1` 不变）。
- **每周学习报告与打印导出**：在「今日学情」顶部新增「每周报告」标签页，支持按自然周（周一至周日）切换最近 52 周报告，汇总本周有效练习时长（含与上周对比）、学习天数、作答题次、无提示首答正确率（含较上周对比）、本周新练习条目、当前已掌握词项、每日柱状趋势、各模式明细及高频错题前 10 项；新增「打印 / 保存为 PDF」入口及 `@media print` 排版样式。

## 1.13.12 (2026-12-12)

- 恢复明显可见且轻量的页面切换过场动画：保留零 `cloneNode` 克隆设计，将 `createPageTransitions` 的进入动画由 `70ms` 微弱透明渐变增强为 `190ms` GPU 位移+淡入（`opacity: 0.35 -> 1`、`translateY(10px) -> 0`），同时继续尊重 `prefers-reduced-motion: reduce`。

## 1.13.11 (2026-12-12)

- **修复云端保存状态闪烁 Bug**：`src/cloud-storage.js` 忽略 `vocabulary.effective-practice.v1` 中仅变更 `lease` 的写入（不触发 `revision++` 或 `pending`）；小于 30 秒的纯计时器背景跳动静默纳入 5 分钟自动批量保存与 `flushCloud()`，避免点击顶部保存按钮后 1 秒内闪回“云端待保存”；点击保存按钮即时显示 `云端保存中…` 并给出明确状态提示。
- **启动与切页性能优化**：
  - `src/vocabulary.js` 与 `src/app.js` 将 12 个基础词库/音频清单/题库 JSON 改为 `Promise.all` 并行拉取；
  - `index.html` 添加核心 ES Module `modulepreload` 预加载；
  - `src/app.js` 新增词条/音频/音节 `Map` 索引与自定义词签名缓存，将 `renderTasks` / `renderTrack` 的多次 `due()` 全表扫描收敛为单次计算；
  - `src/interactions.js` 移除整页 `cloneNode` 过渡副本，改为轻量透明度渐显；
  - 新增 `_headers` 并在 `build-static.mjs` 纳入 `dist/`，为 `/audio/*`、`/dictionary/*`、`/vendor/*` 配置长效不可变缓存。
- **今日学情新增“近 7 天学情趋势”**：`src/daily-insights.js`、`src/daily-insights-ui.js`、`styles.css` 与 `src/app.js` 新增连续 7 天每日练习时长柱状图、作答题次与无提示首答正确率展示（严格区分无记录/无法读取）。
- **回归测试扩展**：新增 `tests/v11311-perf-trend.test.mjs`（5 项测试，总测试数增至 393 项）。

## 1.13.10 (2026-12-12)

- **站内修改密码入口**：在“设置与来源 → 账户与云端进度”新增可折叠“修改登录密码”表单，提供中文校验并调用 `supabase.auth.updateUser({ password })` 在线更新密码。
- **永久回归测试覆盖**：新增 `tests/v1139-regressions.test.mjs`（9 项集成与单元测试，总测试数增至 388 项），固化 1.13.9 全部 12 项修复与改密校验逻辑。
- **文案统一清理**：移除 `src/custom-sentences.js` 残留的“手动选择设备后备”及 `src/backup-ui.js` 残留的“本浏览器”过时描述，同步更新对应测试断言。
- **CI/CD 升级**：将 `.github/workflows/deploy-pages.yml` 升级至 `actions/checkout@v7`、`actions/setup-node@v7`、`actions/upload-pages-artifact@v5`、`actions/deploy-pages@v5`，消除 Node 20 弃用警告。
- **Supabase 后台加固**：收敛 `public.learning_backups` 的 `anon` 表级权限，并将三条 `authenticated` RLS 策略优化为 `(SELECT auth.uid()) = user_id`。

## 1.13.9 (2026-12-11)

- **合并 1.13.8**：合入 `#unit-practice` 单元练习方式选择页及 `vendor/supabase/supabase.js`（`@supabase/supabase-js` 2.119.0 UMD）。
- **修复 12 项实测问题**：
  1. 三轮纠错拦截改为站内确认弹窗 `#confirm-dialog`，提供“继续三轮纠错”与“结束纠错并开始新练习”。
  2. `#session` 右上角会话计时改用 `practiceTimer` 累计活跃毫秒数 `activeMs`（空闲 60 秒或切后台暂停），不再因墙钟跨天出现虚高分钟数。
  3. 听写/默写提交答案前点击“查看提示”时，自动将记忆提示和例句中的目标词及常见屈折变化替换为 `______`，提交后恢复完整显示。
  4. `practiceSummary` 的 `excluded` 改为仅统计未完成且关联词已掌握的题目，消除与 `completed` 重叠；记忆追踪卡片改为“已排期：短间隔 X项 · 跨天 Y项”。
  5. 顶栏 `#cloud-save-state` 改为可点击按钮，点击立即执行 `flushCloud()`，保存后显示 `云端已保存 HH:MM`。
  6. 统一清理 `src/app.js`、`src/adaptive-ui.js`、`src/phrases-ui.js`、`src/custom-sentences.js`、`src/daily-insights-ui.js` 中“仅保存在此浏览器”等过期文案，清空按钮改为“清空当前账号学习进度”。
  7. 侧边栏听写训练/默写训练图标替换为 `听` / `默`，避免缺字方框。
  8. 桌面端侧边栏加宽至 `248px`（中屏 `224px`），`.nav-button` 增加 `white-space: nowrap`，避免“句子记忆追踪”折行。
  9. 自定义单词表格 `.word-en` 改为 `overflow-wrap: break-word; word-break: normal` 并设置最小宽度 `140px`，避免英文单词硬断词。
  10. `#custom-sentences` 隐藏右上角重复返回按钮，`.page-heading` 按钮禁止折行。
  11. `src/answer-focus.js` 移除自动聚焦时的 `scrollIntoView`，`go()` 切入新视图统一 `window.scrollTo(0, 0)`。
  12. 修正登录页 `.auth-brand` Logo 居中偏移；登录表单增加 `novalidate` 与中文必填/格式校验提示。
- **部署与测试同步**：新增 `.github/workflows/deploy-pages.yml` 自动部署 GitHub Pages，同步适配 `tests/unit-cycle-integration.test.mjs`。

## 1.13.8

- 新增单元练习方式选择页（单项巩固与全部进行），补充 `vendor/supabase/supabase.js`。

## 1.13.7

- 完整校验备份版本，含 711 词项、50 内置句、512 专项题、1,049 个音频与 379 项自动化测试。
