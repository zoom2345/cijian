# 词间 · 英语学习中心

当前版本：**1.15.6**（后续版本按 `+0.0.1` 递增：`1.15.7`、`1.15.8`……）。

- Cloudflare Pages（唯一正式主站，后续所有更新统一发布至此）：https://cijian-english.pages.dev/（项目名：`cijian-english`，生产分支：`main`）
- GitHub 源码备份仓库：https://github.com/zoom2345/cijian （源自历史基准仓库 https://github.com/ABOOAI/cijian ；原 `ZOOM2364/cijian` 已停用）
- 历史备份：`backups/1.11.3/`、`backups/1.13.7/`
- 版本变更记录见 [CHANGELOG.md](CHANGELOG.md)

## 1.15.6 主要能力

- 必须登录账户；每个账号使用独立的 Supabase 云端学习记录。
- 随手查词栏（顶栏「查词」/ `Ctrl+K`）：实时检索教材词库与离线 ECDICT 通用词典，支持 Kokoro 美音朗读、显示所属教材单元并一键收录至自定义单词。
- 模拟测与工具（`#study-tools`）：考前模拟听写/默写小测（交卷统一批改并支持 A4 可打印默写卷与答案纸，不改变记忆强度或排期）、随身磨耳朵连播（可调遍数/停顿/显示方式/循环）、可打印双栏背词单与遮盖自测表。
- 词形与错因（`#word-lab`）：不规则复数/过去式/词性派生专项练习（并在单词学习卡展示已核对词形提示）、高频错拼模式诊断（自动归类双写、颠倒、元音、漏多写等错因）与易混词对比辨析练。
- 多教材切换（「设置与来源 → 学习教材」）：支持 **人教版七年级上册**（711 词项）、**人教版七年级下册**（Unit 1–Unit 8，共 454 词条，已排除人名）、**新概念英语第一册**（115 课有生词栏，共 906 条生词与短语）；各册词项编号与学习进度完全独立，切换教材不丢失历史记录。
- 711 个内置词项：289 个教材单元词项，422 个小学词汇、数词、月份和星期词项。
- 单词记忆、翻译辨义、听力辨义、听写、默写、固定搭配与双层间隔复习。
- 任务中心单元支持选择练习方式（单项巩固 / 全部进行），小学词汇与教材词分开练习。
- 句子中心、50 句内置句子、自定义句子、句子记忆追踪、**句子错题本**（`#sentence-mistakes`，与单词错词本一样支持今日听写错句先学再听写闭环复习及按能力艾宾浩斯排期复习）和句子五种练习；模拟测与工具同时支持整句听写/默写小测与 A4 默写纸。
- 搭配与语境、阅读理解、完形填空、句子讲解各 128 道题，共 512 道。
- 掌握词四项自主复习、单元循环学习、今日听写错词（归集当日听写与默写拼错单词，支持定向先学习再听写闭环）、今日学情（含连续学习打卡、每日时长目标、近 7 天学情趋势与每周学习报告打印/存 PDF）、分页和完成后再学一遍。
- JSON 学习备份导出、合并或覆盖恢复；包含自定义内容、进度、排期、掌握状态、错题、学情、设置和未完成练习。
- 语音方案：全站恢复免费开源 **Kokoro-82M v1.0** 美音（`af_heart` 女声 / `am_michael` 男声，Apache-2.0），移除有道机械发音接口；711 条预录制教材词及 325 条七下/新概念重合词直接在线播放托管 MP3，自定义单词、句子及尚未预录制的七下/新概念词条由本机 Kokoro 模型生成并本地缓存复用。

## 仓库内容

- `src/`：应用、账号、云端存储、JSON 备份、学习逻辑与题库。
- `audio/`：1,049 个预生成 MP3 与许可说明。
- `vendor/`：本机 Kokoro 运行库、模型分片、声音与 `@supabase/supabase-js` UMD 运行库。
- `dictionary/`：ECDICT 分片与许可。
- `tests/`：416 项自动测试所需源码。
- `.github/workflows/deploy-pages.yml`：推送 `main` 分支后自动测试、构建 `dist/` 并部署至 GitHub Pages。
- `SITE_SOURCE_HISTORY.md` / `SOURCE_HISTORY.md`：历史源码记录。

## 本地验证与静态部署

建议使用 Node.js 22 LTS 或更新的受支持版本：

```bash
npm ci
npm test
npm run build
npm start
```

本地预览地址：`http://127.0.0.1:4173`。构建结果写入 `dist/`（不纳入 Git 备份）。后续统一使用 Cloudflare Pages 主站发布更新：先执行 `npm run build` 生成 `dist/`，再执行 `wrangler pages deploy dist --project-name cijian-english --branch main` 直接推送上线至 `https://cijian-english.pages.dev/`。

## 数据边界

本仓库备份应用源码、静态资源、测试和本机 Kokoro 模型，不包含任何用户密码、会话、服务端密钥或个人学习记录。浏览器端 Supabase 配置只有公开项目地址与 publishable key；授权依赖 Supabase Row Level Security。

个人学习数据应在应用设置中使用“导出学习备份”另行保存。恢复代码不会自动恢复 Supabase Auth 用户或云端 `learning_backups` 表中的实时数据。

完整恢复与校验步骤见 [BACKUP_RESTORE.md](BACKUP_RESTORE.md)。
