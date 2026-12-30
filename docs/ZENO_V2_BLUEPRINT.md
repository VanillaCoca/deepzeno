# ZENO v2.0 终局重构方案母本（Design Thinking 驱动 · 极简深做版）

> **文档状态**：经多视角蜂群（用户民族志 / 冷酷红队 / 深度交互架构 / 2026 系统与经济架构）两轮对抗辩论与全票收敛后的**唯一终局母本**。取代早期草案 [zeno_v2_master_design.md](file:///home/antigravity/upload/288898f0-1ae4-4c2e-86b7-24aa053181e7/zeno_v2_master_design.md) 与过渡批判稿 [zeno_v2_research_and_critique.md](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/bcb35f89-be9d-468f-bdf8-280dd853376c/zeno_v2_research_and_critique.md)。
>
> **核心铁律**：**宁可只做 4 个功能，但每个都做到 10/10 深度**；每一个像素、每一张表、每一个接口都必须直接对应一个不可替代的真实人类痛苦场景。代码量目标较现版 [`deepzeno`](file:///home/antigravity/VanillaCoca/deepzeno)（63,833 LOC）削减 **~90%**，控制在 **5,000–7,000 LOC**。

---

## 一、第一性原理：Zeno v2.0 是什么，以及坚决不是什么

### 1.1 一句话定义
Zeno 是面向 **2–5 人分工型 AI 创业小团队**的 **「决策 Git（Ratified Decision Ledger & Drift Guard）」**——它**不建聊天框、不逼用户搬家**，而是把创始人在 Claude / ChatGPT / 微信 / 会议 / Cursor 里散落的推演与拍板，经由高精归约与双速红线审阅，沉淀为一张**10 秒扫清全盘的一页纸决策底牌**，并通过 **Remote MCP + 确定性 IDE Hooks** 实时注入每个联创的 AI 与编码终端，拦截“重踩旧坑”与“隔夜代码漂移”。

### 1.2 诚实回答最致命的问题：为什么不用 Git 里的 `DECISIONS.md` + `CLAUDE.md` + 免费 MCP 文件夹？
我们先承认对手真正赢的地方：如果团队只有 2 个全栈工程师、决策少于 15 条，手写 `DECISIONS.md` + `CLAUDE.md`（零成本、离线、Git 原生）确实够用；如果只是共享普通文档，HQforwork（`$0` 席位费）和 Notion MCP 也能读。

**Git / Markdown / Notion 真正溃败、且团队愿意掏钱解决的窄切口只有三个**：
1. **非技术联创与 Git 的断层**：产品/商业联创活在 Claude.ai、微信语音、Zoom 客户访谈里，他们**永远不会开 GitHub PR 去维护 `DECISIONS.md`**；反过来，技术联创的 Claude Code / Cursor **永远不会在写代码前稳定地去翻一份臃肿的 Notion 文档**。
2. **手动提炼摩擦导致第 10 天必腐烂**：没人会在凌晨 12 点聊完 30 轮商业推演后，手动整理出规范的「结论 / 因果理由 / 重启阈值 / 原话锚点 / 冲突比对」。缺少高精度的 **“杂乱上下文 → 针对现有底牌的外科手术式 Diff”**，静态文档两周内必过时。
3. **被动坟场 vs 主动拦截**：把 30 条否决历史堆进 `CLAUDE.md` 只会污染上下文被模型忽略。团队真正付费买单的，是系统在**两个昂贵瞬间主动伸手拦住你**：① 编程 Agent 正要基于昨天已否决的前提写 4,000 行代码；② 三周后你头脑发热，正要重新跳进第一周亲手填平的坑。

> **关键发现**：解决以上三个真痛点，**一条都不需要 Zeno 自建聊天客户端、不需要多模型群聊、不需要蜘蛛网图谱、也不需要后台爬虫巡检**。

---

## 二、Design Thinking：真实用户、5 大痛苦现场与底层 `Needs`

### 2.1 精准锚定的核心切口（Beachhead Persona Pair）
* **林（产品 / 商业联创，28–36 岁）**：主战场在 Claude Max（`$100–$200/月`，Web + Desktop + iOS 语音）、ChatGPT Deep Research、微信/Slack（深夜 50 秒语音）、Zoom 客户访谈笔记。痛恨 Git PR 与复杂表单。*情绪底色*：怕做错方向、愧疚频繁打断技术搭档、厌倦一遍遍重复“我们为什么不做 X”。
* **陈（技术 / 工程联创，26–35 岁）**：70% 时间在 Claude Code (CLI) / Cursor + GitHub + Linear。极度保护心流、对 PM 看板过敏。*情绪底色*：2026 年 AI 让单人写代码快了 5 倍，也把**“前提漂移的破坏力”放大了 5 倍**——以前理解错白写 200 行，现在 Claude Code 一晚上能对着过期前提写出 28 个文件。
* **次级自然扩散客群**：同时操盘 2–4 个长线项目的 AI 工作室主理人 / 独立顾问（核心痛点同构：*三周前的自己* vs *今天的自己*）。

### 2.2 真实 4 周生命周期中的 5 个“精确到分钟”痛苦现场

| 真实场景现场 | 背后真实的人类底层 `Need` | 30 秒必弃用的致命摩擦 |
| :--- | :--- | :--- |
| **现场 1 · 第 1 周周二 23:20（深夜发散螺旋）**<br>林在 Claude.ai 纠结切独立站还是亚马逊聊了 28 轮，期间多次扮演反方试探，00:05 终于拍板：“先打年销 `$2M–$20M` Shopify 品牌；除非 50 封冷开发回复率 `<2%`，否则不碰亚马逊。”精疲力竭发了条语音给陈就睡了。 | **零作业闭环 + 安全探索权**：在不审查自己胡思乱想的前提下，5 秒内把今晚换来的清晰度锁进团队事实源。 | 逼林离开 Claude.ai 来 Zeno 聊天；或要求填 6 栏表单；或 AI 把她随口一句反方试探错提成正式结论、甩出 9 张垃圾卡让她清理。 |
| **现场 2 · 第 2 周周三 22:15（隔夜代码漂移）**<br>下午 3 点林聊完 2 个客户后砍掉了免费档和按量计费，改为 `$299` 一口价诊断。晚 10 点陈打开 Claude Code：“做 onboarding 和计费模块。”Agent 读到旧代码假设，通宵写了 14 个免费额度计数器文件。 | **终端内无感边界守护**：陈不想写代码前先去翻网页看板，他要编码 Agent 在写第 1 行代码前**确定性地**拿到今日最新底线，并顺手把技术取舍推回给林。 | 要求陈先打开 Web 看板再写代码；MCP 需要手传 UUID；或自动往仓库 `main` 分支 push `DECISIONS.md` 触发 CI 和本地 `git pull` 冲突。 |
| **现场 3 · 第 3 周周四 16:10（大单多巴胺诱惑）**<br>熟人介绍一个 `$12k` 定制私有化单子。现金流诱惑上头，林新开 Claude 窗口：“帮我起草一个 `$12k` 私有化方案。”普通 AI 顺着猛夸，林白耗 2 小时并在周五例会上和陈大吵——忘了第 1 周自己定死“年付低于 `$50k` 绝不碰私有化”。 | **在情绪失忆的瞬间，递上一面清醒过去的镜子**：用**自己当年的原话**和**自己定下的数字阈值**（`$12k` vs `$50k`）把自己拉回现实。 | AI 像班主任一样说教（“请停止聊天！”）；或只冷冰冰标个 `已否决`，看不见当年为什么否、什么条件下可以重启。 |
| **现场 4 · 第 3 周周六 11:00（推翻搭档已定前提）**<br>陈调试双语扫描 PDF 发现必须临时加密缓存 24 小时，直接违背林已对 3 个意向客户承诺的“零落盘无状态穿透”规则。 | **高显著透明，但绝不卡死推进速度**：静默覆盖会让林周一当客户面撒谎；硬性 PR 审批锁则会把周六正在干活的陈卡死到林睡醒，逼陈绕开 Zeno。 | 静默覆盖无告警；或者把联创当外包一样卡在审批流里动弹不得。 |
| **现场 5 · 第 4 周周一 09:05（离场 10 天冷重入）**<br>林出差跑完展会带回 14 条零散客户原话笔记，期间陈在代码里合入了 3 条技术决策。周一早上喝着咖啡冷启动。 | **10 秒确定性驾驶舱加载 + 一键灌入现实反馈**：立刻看清“我离开期间谁动了底牌、哪条等我看”，并把原始访谈笔记一丢就自动更新验证状态。 | 一大段油腻 AI 散文总结（“欢迎回来，过去两周进展顺利……”）；38 个节点的蜘蛛网图；或手动逐张改 6 张卡片。 |

---

## 三、5 个核心战略分岔口的终局裁决（零妥协、零回弹）

| 决策项 | 终局裁决 | 决定性依据（Design Thinking + 2026 工程与经济真相） |
| :--- | :--- | :--- |
| **Q1 · 主入口形态** | **Headless 总线优先 + 一页纸 Web 审阅控制台。v2.0 彻底砍掉内置多轮 Web 聊天框、War Room 与 `@SecondOpinion`。** | 1. 创始人绝不会放弃已付 `$100–$200/月` 的 Claude Max / ChatGPT Pro（语音、Deep Research、手机端、文档分析）搬进一个简化网页聊天框；且 2026 年底 Claude.ai / Desktop / ChatGPT / Cursor / Claude Code **全部原生支持 Remote MCP（OAuth 2.1）**。<br>2. 砍掉内置聊天直接触发 **4 重复合红利**：① 代码量锐减 ~55%（无 SSE 流、无 `threads/turns`、无四区缓存编译器）；② 彻底绕开 **`Claude Sonnet 5.6`（2026-12-21 发布）强制思考链 + 历史修改即抛 HTTP 400** 的复杂状态泥潭；③ 单团队月均 LLM 成本从 `$6–$22/席位` 暴降至 **`$0.68–$1.20/整支团队`**；④ **彻底消灭首日 BYOK 填 Key 劝退墙**！<br>3. 冷启动、场景 3 与深度探讨用不到 150 行无状态代码全部优雅闭环：`⌘V` 一键粘贴归约 + `⌘K` 单次「拿想法撞底牌」检测 + 一键「复制卡片上下文进 Claude/Cursor」+ 卡片 1 行人类评论。 |
| **Q2 · 联创治理** | **软护栏默认（30 秒红线知情裁决 + 不阻塞合入 + 搭档强感知告警 + 一键前向回滚）+ 次要按钮「请求搭档共签」。** | 2–5 人联创是利益共同体，敌人是**无意静默漂移**而非内部破坏。硬锁 PR 审批会在周六晚上卡死研发，导致团队绕开 Zeno；软护栏把摩擦精准放在**“修改已拍板规则 / 重启已否决路线”的 30 秒知情确认瞬间**（红线 Diff + 受影响卡 + 原话对照），既保住速度，又通过搭档端置顶 `Unreviewed Overturn` 横幅与 1 键 `Revert` 守住信任。 |
| **Q3 · 满三进一范围** | **全项目硬上限 3 条 `Active Bet` + 独立 `Settled` 全局规则带 + 审阅抽屉内「一步原子换槽（Swap-In）」。绝不拆 3+3 商业/技术双轨。** | 1. 已拍板的规则（用 Postgres、不做免费档）归入无上限的 `Settled` 规则带，不再与未验证假设抢槽位，彻底修复 v2.0 原稿中 `confirmed` 无处渲染的架构 Bug。<br>2. 拆商业 3 条 + 技术 3 条 = 6 条并行赌注，既超出 3 人团队认知带宽，又人为割裂产品与研发视角（比如 OCR 延迟本身就是商业赌注）。<br>3. 软提醒第 3 周必烂成 `7/3`；而**一步原子换槽**在抽屉内提供 3 个零阻力的 1 键出口（晋升旧假设为已拍板 / 暂停旧假设并预填重启条件 / 将新项降为待验证），把阻力变成战略聚焦的爽感。 |
| **Q4 · L2 联网调研 / L3 巡检** | **L2 与 L3 永久彻底砍除（不留到 v2.1）。** | L3 Watchtower 已在现版 [zeno-cost-model-v1.md](file:///home/antigravity/VanillaCoca/deepzeno/docs/zeno-cost-model-v1.md#L193-L211) 被真实生产数据证伪（55/55 误报、成本发散）。L2 已被 Claude / Perplexity Deep Research 彻底商品化，更致命的是**它诱导创始人用“点按钮搜网页”替代“打真实客户电话”**，直接违背产品价值观。用户如需案头调研，用自己订阅的 Deep Research 查完经 MCP 或粘贴回流实证即可。 |
| **Q5 · 第 0 周验证策略** | **写业务代码前，先跑 7 天双轨生死闸门（2 天离线双语评测集 + 5 天 3–5 组非熟人真实联创礼宾验证）。** | 只跑离线模型评测很容易陷入“精准但没人用”的工程师自嗨。必须同时验证**技术生死线**（双语含反方试探/防注入精确率 `≥93%`）与**人类真实拉动力**（非熟人联创在零催促下连续 5 天真实喂入上下文并命中漂移拦截）。 |

---

## 四、极简深做：仅保留这 4 个核心功能（每个做到 10/10 深度）

### 功能 1 · 一页纸 4 区 5 态决策底牌（SuperMap）+ 5 秒直接手写

* **彻底砍除 `idea` 第 6 态**（v1 用 `idea` 是为了兜住 5 个嘈杂生产者的垃圾；v2 由归约器的话语行为闸门在入口直接过滤，宁空不噪）。
* **数据库 5 个正式主干状态（+ `archived`）映射到 4 个永不位移的视觉区域**，无论第 1 周 5 张卡还是第 4 个月 40 张卡，**10 秒内扫清全盘**：

| 数据库状态 | 界面人话名称 | 硬约束与数据库必填字段 | 对 AI / Agent 的语义权重 |
| :--- | :--- | :--- | :--- |
| `confirmed` | **Settled（已拍板）** | 无数量上限（`≤6` 条全展，`>6` 条默认展最高频/最近 6 条 + 显式 `Show all N` 与 `Product\|Tech\|GTM` 过滤）；必填 `title`(主谓宾 `≤90` 字)、`rationale` | **硬边界律法**：所有 AI 必须遵守，触犯必拦截 |
| `active` | **Active Bets（主攻假设）** | **全项目硬上限 3 条**（超出触发一步原子换槽）；必填 `title`、`rationale` | **当前主线焦点**：决定当下冲刺优先级 |
| `validating` | **Reality Checks（待验证）** | 软建议 `≤5` 条；必填 `validation_action`（最小现实动作 + 判别标准）；可挂 `parent_bet_id` 关联主攻假设；显示客观事实标签 **`0 evidence · Open 14d`**（彻底砍除说教式空转黄灯！） | **未结实证债**：提示现实推进缺口 |
| `deferred` | **Not Doing · Parked（条件暂缓）** | 必填 `scope` + **`revisit_trigger`（AI 自动预填、1 键可改，绝不弹空白必填表单卡人）** | **带唤醒阈值的边界**：未达阈值拦住，实证达标主动唤醒 |
| `rejected` | **Not Doing · Ruled Out（已否决）** | 必填 `rationale`；经 `mcp`/`paste` 归约时强制必填 **`source_quote`（拍板原话）**，人类手写 `manual` 可选；可选 `revisit_trigger` | **硬负面护栏**：防止情绪失忆重踩旧坑 |

* **一页纸全幅面布局（100% 宽度归底牌，绝无常驻右侧聊天栏挤压，审阅抽屉与卡片详情滑出覆盖、底层零位移）**：

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Zeno · v15 (History ▾)     [Lin ✓] [Chen · 1 behind]      [⌘K Check / + Add]  [Review(2)]│
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ BAND 1 · SETTLED GROUND（顶部核心前提 [版本化可回滚] + 已拍板规则带）                      │
│ Premise (v15 · 9h ago): 专注服务 2–5 人分工型 AI 创业团队，以 Headless MCP/Hooks +       │
│ 一页纸审阅底牌解决联创与编码 Agent 间的决策漂移。免首日 BYOK 摩擦，MVP 不做移动端。        │
│                                                                                          │
│ SETTLED (12)  [仅 >6 条时显示: All · Product(4) · Tech(5) · GTM(3)]               [+ Add] │
│  ▪ 单库 Supabase Postgres 16，彻底不引入 Neo4j   ▪ 团队一口价 $29/月(5人)，免拉人席位税    │
│  ▪ 软护栏默认 + 1键回滚，绝不硬锁周六联创        ▪ 本地 Hook 拉取 .zeno/DECISIONS.md     │
│  ▪ 永久砍除 Watchtower 巡检与内置 L2 搜网页     ▪ 大陆个人期走 Creem MoR + Vercel Pro   │
│  └─ Show all 12 settled rules ▾                                                          │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ BAND 2 · THE ACTIVE BATTLEGROUND（固定三栏，首屏完整可见）                                 │
│                                                                                          │
│ ACTIVE BETS (3 / 3)      [+]| REALITY CHECKS (3)       [+]| NOT DOING (9)            [+]│
│ ─────────────────────────── | ─────────────────────────── | ─────────────────────────── │
│ 1. MCP + SessionStart Hook  | • 招募 5 组非熟人联创盲测    | PARKED · 条件暂缓 (4)       │
│    留住进入编码期的研发团队  |   判据: 5天内双方各用 ≥3次  | ▫ 企业私有化定制支持         │
│    依据: 内部双人零漂移，   |   0 evidence · Open 4d      |   唤醒: ≥3家年付>$15k卡点   │
│    外部陌生团队待证。       |   [+ Log result]            | ▫ X / LinkedIn 付费投流     │
│    ↳ 2 checks               |                             |   唤醒: 自然转化≥8% & LTV>$300│
│                             | • 验证 5 秒粘贴归约采纳率    |                             │
│ 2. 免聊天框 + 一键粘贴归约  |   判据: ≥65% 提案直接合入   | RULED OUT · 已否决 (5)      │
│    打通产品联创零迁移冷启动 |   0 evidence · Open 11d     | × 自建内置多轮 Web 聊天框    │
│    ↳ 1 check                |   [+ Log result]            |   理由: 抢不过 Claude Max，  │
│                             |                             |   COGS 贵20倍且撞 5.6 思考雷│
│ 3. 软护栏红线告警足以建立   | • 实测 Haiku 5.5 归约精确率 | × Graphiti + Neo4j 图库     │
│    联创信任而不牺牲速度     |   判据: 双语 ≥93% / 0 注入  |   理由: 12s 延迟+双库运维   │
│                             |   [+ Log result]            | └─ Show 5 more ▾            │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

* **两个直击人性的 10/10 细节**：
  1. **5 秒直接手写（零 AI 仪式感）**：每栏顶部 `[+]`、`⌘K`、CLI `zeno add` 与 MCP 均支持人类直接录入/修改（经同一 `commit_direct_node` 原子事务进版本日志，`$0` 模型费）。空白新项目首屏提供 3 个零门槛起点卡：`[⌘V 粘贴现有聊天/纪要 5 秒建盘]` / `[手写 2 句前提 + 首条赌注]` / `[一键接入 Claude/Cursor]`。
  2. **满三进一「一步原子换槽（Swap-In）」**：尝试合入第 4 条 `Active Bet` 时，审阅抽屉原地展开 1 步选择器（`把旧项晋升为 Settled` / `把旧项暂停为 Parked（已预填唤醒条件）` / `将新项降级放入 Reality Checks`），单事务原子落库，绝不弹死胡同报错！

---

### 功能 2 · 零迁移三路采集 + 两阶段硬 JSON 防投毒归约器

* **三路无摩擦采集**（彻底践行铁律 6，不逼任何人搬家）：
  1. **Remote MCP（OAuth 2.1）**：产品联创直接在自己付费的 **Claude.ai / Claude Desktop / ChatGPT** 中接入 Zeno；技术联创在 **Claude Code / Cursor / Codex** 中接入。
  2. **`⌘V` 粘贴归约（Day-1 零配置杀手锏）**：在 SuperMap 任意位置按 `⌘V` 粘贴微信长聊、Zoom 访谈纪要、Apple Notes 或外部聊天记录（最高 40K 字符），4 秒内产出 `0–3` 张干净的提案 Diff 卡。
  3. **`⌘K` 单次「拿想法撞底牌」检测（`POST /api/check`，`$0.001`/次）**：不建多轮聊天，但在任意时刻敲 `⌘K` 输入念头（如“有客户出 `$8k` 要私有化部署”），2 秒直接对照主干返回冲突原话与阈值差距（现场 3 即刻闭环！）。
* **两阶段话语行为归约器（彻底解决 2026-12 模型 API 暗坑）**：
  * **为什么不用 `claude-sonnet-5-6` 做主归约器**：2026 年 12 月实测证实，`claude-sonnet-5-6` 的 Structured Outputs v2 **取消了硬 JSON 语法保证**（会返回 `stop_reason: "schema_enforcement_failed"` 且照常计费！）且 `nullable: true` 直接 400 报错；而 **`claude-haiku-5-5`（`$0.10/$0.50`，`~168 tok/s`）与 `claude-sonnet-5-5`（`$2/$10`）均保留硬语法约束 JSON 保证**！
  * **双层分级级联路由**：默认走 **`claude-haiku-5-5 (effort: medium)`**（单次粘贴仅 `$0.0018`，1.4–2.2s），仅当命中“与既有 `confirmed`/`rejected` 冲突”或“话语置信度模糊”的 ~15% 切片时，自动升级到 **`claude-sonnet-5-5 (effort: low)`**（`$0.035`）复核；混合成本低至 **`$0.006/次`**（每百轮仅 `$0.05`）！*(若第 0 周评测显示 Haiku 在中文反讽场景精确率 `<93%`，无缝切纯 `Sonnet 5.5 low`，成本仍仅 `$0.035/次`。)*
  * **防投毒 + 零图谱爆破半径**：
    * 继承现版 [`lib/ir/sweep.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/ir/sweep.ts#L316-L341) 防注入护栏：反方试探、开放提问、AI 单方建议未获人类确认、粘贴的 Prompt/Spec 模板 → **一律不得生成 `confirmed`/`deferred`/`rejected` 提案**（宁输出空数组 `[]`）。
    * **Hybrid 4B 零维护爆炸半径**：归约器输入本来就携带完整主干（`<2K tokens`），对每条高风险提案直接输出 `impacted_nodes: [{ node_id, short_id, reason }]`，入库前由服务端按 `WHERE project_id = $1 AND status <> 'archived'` 严格过滤校验（最多 5 条）——既不需要人类维护 `depends_on` 边表，又能零幻觉揪出跨领域隐性连锁反应（如“取消零落盘”会击穿“医疗合规试点假设”）。
* **零爬虫的「重启条件自动唤醒（Interaction C3）」**：每当用户通过 Web `[+ Log result]`、粘贴访谈笔记或 MCP `log_reality_evidence` 录入一条现实验证结果时，后台顺带跑一次 **`$0.0005` 的 Haiku 5.5 匹配**，将该实证对照全部 `deferred` 节点的 `revisit_trigger`——一旦达标，立刻弹出庆祝式唤醒卡：`你当年设定的重启条件已触发（实测 11.4% 转化 > 8% 阈值）→ [转入待验证] / [换入主攻假设] / [继续暂缓]`！彻底替代高成本、全误报的 Watchtower！

---

### 功能 3 · 双速知情审阅（5 秒 vs 30 秒红线）+ 水位线双端重入

* **严格废除“一键全部通过”**（继承现版宪法：确认是稀缺资源，绝不沦为 Cookie Consent）。根据变更后果由代码确定性分流（不靠模型瞎猜）：
  * **快车道 · 5 秒合入（`fast_5s`）**：仅限纯增量无冲突项（新增待验证、新增未满 3 槽的主攻假设、追加实证、补充非颠覆性依据）且**不触碰 `confirmed`/`deferred`/`rejected`/`core_premise` 或搭档拍板的卡片**。展示：来源细线 + 标题 + 2 行理由 + 1 行原话 → `[Commit]`(`Enter`) / `[Edit]` / `[Dismiss]`(`⌫`)。
  * **慎行车道 · 30 秒红线裁决（`deliberate_30s`）**：凡涉及修改/推翻 `confirmed` 或 `core_premise`、重启 `rejected`/`deferred`、命中冲突或触发满三换槽，必须展开三块内联证据后才可拍板：
    1. **逐句红线 Diff**（直接移植现版纯函数 [`lib/ir/redline.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/ir/redline.ts)）：`- 旧前提` / `+ 新前提`。
    2. **点名受影响卡片（Impact Preview）**：合并确定性 `parent_bet_id` 子项 + 经校验的 `impacted_nodes`，点名列出每张将被标上 `Needs Review` 的卡片与 1 句原因。
    3. **今昔原话对照（Then vs Now）**：当年拍板原话与今日新依据上下并排。
    * **协作动作**：默认 **`[Commit & Notify Co-founder]`**（软护栏：立即可用 + 推 Webhook/Slack/邮件 + 置顶对方重入告警 + 一键 `Revert`）；次要按钮 **`[Ask Co-founder to Co-sign First]`**（停留在 `awaiting_cosign`）；提案内支持 **PR 式 1 行纯文本人类评论** + **`[Copy Conflict Brief → Open in Claude]`**（一键生成 300-token 结构化辩论包贴进自己的 Claude Max）。
* **双端水位线重入（零大模型废话、确定性二段序）**：
  * 基于 `project_members.last_seen_trunk_version` 精确计算增量，**绝不用 AI 编造“过去两周进展总结”**，也砍掉无聊天框时 99% 为空的 `unfinished_intent` 虚构段。
  * **Web 端（零位移浮动层）**：严格按「① 等我拍板 / 共签的提案 & 搭档推翻我规则的置顶告警（`OVERTURNED YOUR RULE` 附 `[Acknowledge]` 与 `[Revert]`）→ ② 我离开期间搭档/Agent 合入的其他变更」呈现。
  * **终端 / IDE 端（`SessionStart` Hook，`<250ms`，0 Token）**：陈早上打开 Claude Code / Cursor 时，在静默加载最新 `v15` 底牌的同时，于终端打印 8 行高信噪比变更框（且**终端打印不推进水位线**，必须执行 `zeno ack` 调 `/api/projects/[slug]/ack` 或关闭 Web 浮层才视为已读！）：

```text
┌─ ZENO SYNC · v14 → v15 (1 overturn since your last session) ─────────────────┐
│ ⚠ OVERTURNED YOUR RULE (by Lin · 9h ago · was v11):                          │
│   - Offer self-serve free tier with metered Stripe credits                   │
│   + Flat $299 paid audit only; kill free tier until 20 paid customers        │
│   Why: "2 Shopify calls confirmed free signups attract tire-kickers."        │
│   Impacts: [D-9] Onboarding billing flow · [D-11] Free-tier paywall check    │
│ ● CO-SIGN REQUESTED: Switch Phase-1 billing to Creem MoR (Lin)               │
│ Agent context locked to v15.  [zeno ack]  [zeno revert v15]  [Open Web ↗]    │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

### 功能 4 · 确定性外部代理总线（Stateless MCP `2026-07-28` + IDE Hooks 插件）

* **单进程极简部署**：直接使用 **`@modelcontextprotocol/server` v2** 的 `createMcpHandler` 嵌在 Next.js 16 路由 `/api/mcp/[slug]` 中，支持 **`2026-07-28` 无状态 Streamable HTTP**（无 `Mcp-Session-Id`，零 Redis，自动向下兼容 `2025-11-25`）。
* **零成本双鉴权**：交互客户端（Claude.ai / Desktop / ChatGPT / Cursor / Claude Code）走 **Supabase Auth 原生 OAuth 2.1 Server（`$0`）** + RFC 9728 §3.1 路径元数据 `/.well-known/oauth-protected-resource/api/mcp/[slug]`；本地 Hook / CI 走 SHA-256 哈希 `zn_...` 项目密钥。（*关键避坑*：Supabase OAuth 忽略 RFC 8707 `resource` 且发 `aal1` Token，因此项目隔离严格通过 URL `[slug]` + `project_members` RLS 强制校验，不依赖 `aud` 或 `aal2`。）
* **零 UUID 的极简 MCP 契约（全部改用人类/Agent 友好的 `short_id` 如 `D-14`）**：
  * **2 个 Resource**：`zeno://project/{slug}/trunk.md`（`<2KB`，带 `ETag: "v15"`）与 `zeno://project/{slug}/delta?since={v}`。
  * **4 个 Tool**：
    1. `get_decision_brief({ project_slug?, since_version? })` — 拉取当前主干与增量变更；
    2. `check_constraint_conflict({ proposed_idea, domain?, project_slug? })` — 先 `<3ms` 中英词法检索，再由 `$0.0005` Haiku 5.5 扫完整 `<2K`-token 主干捕获零字面重叠的跨语种语义冲突（无需维护 `pgvector`！），返回 `clear | caution | conflict` + 当年原话与重启阈值；
    3. `stage_decision_proposal({ operation, target_short_id?, target_status, title, rationale, source_quote, scope?, revisit_trigger?, validation_action?, code_anchor? })` — 按 `content_hash` 幂等写入 `decision_proposals`（永不直写主干），自动标记冲突并返回 `review_url`；
    4. `log_reality_evidence({ target_short_id, evidence_summary, source_ref? })` — 录入现实实证并顺带检测全部 `deferred` 的重启阈值（触发 C3）。
* **一键安装的跨端确定性插件（`npx @zeno/init`）**：
  * 同时生成 Claude Code（`.claude-plugin/` + `hooks/hooks.json` + `/zeno-sync` Skill）与 Cursor（`.cursor/hooks.json` + `.cursor/rules/zeno.mdc`）配置，内置单一 Node 20+ CLI `zeno-hook` **自动归一化 Claude Code（PascalCase `tool_name`/`tool_input`）与 Cursor（camelCase `toolName`/`input`）的 JSON 载荷**（解决 2026 年 9 月 Cursor 导入 Claude Code Hook 静默放行的真实 Bug）。
  * **诚实的双层拦截分工**：
    * **`SessionStart`（`<250ms`，断网降级本地缓存）—— 承接现场 2（商业/产品逻辑防漂移的主力防线）**：带 `If-None-Match: "vN"` 校验拉取，刷新 gitignored 的 `.zeno/DECISIONS.md` 与 `.zeno/constraints.json`，并在 `CLAUDE.md`/`AGENTS.md` 自动追加一行 `@.zeno/DECISIONS.md`，同时在终端打出醒目的 Overturn 变更框——**0 主干 commit 污染、0 CI 浪费、100% 兼容分支保护**！
    * **`PreToolUse`（`<5ms` 本地快路径，99% 编辑零网络延迟）—— 专守技术选型/依赖/Schema/部署硬边界**：仅监听高杠杆动作（装包 `npm/pnpm/pip/cargo add`、改 `package.json`/`Dockerfile`/`migrations/*`/`schema.*`），先与本地 `.zeno/constraints.json` 做关键词快筛，**命中后才调 `check_constraint_conflict`**，向 Agent 返回 `{ permissionDecision: "ask", additionalContext: "⚠️ Zeno Guardrail [D-2]..." }` 暂停越界操作！
    * **`/zeno-sync` Skill + 轻量 `Stop` 提示**：检测到架构文件变动时温和提示 1 行，运行 `/zeno-sync` 即把本轮编码会话的技术决策提炼为 `0–2` 张带原话的提案推回 Zeno。

---

### 明确砍除清单（v2.0 写 0 行代码，严防膨胀回潮）

> [!CAUTION]
> 以下所有能力在 v2.0 阶段一律**禁止编写**（只有在付费团队用真金白银和真实使用数据反向拉动时，才可在 v2.1+ 单独评审立项）：

1. **内置多轮 Web 聊天框、常驻右侧对话栏、滑动 War Room**（连带砍除 `threads`/`turns`、SSE 流式对话、4 区缓存编译器与 Sonnet 5.6 思考链持久化）。
2. **跨模型 `@SecondOpinion`（`@GPT` / `@Gemini`）**（宪法修订案 №1 §5 早就证伪的 Council 形态复辟）。
3. **独立 `decision_links` 图关系表与 BFS 算法、`pgvector`/向量异步管线、ELK/SVG 蜘蛛网图谱、全屏独立 `/timeline` 页面**。
4. **`idea` 第 6 态、`validation_type` 字段、`unfinished_intent` 空壳段、机械或语义“空转黄灯说教熔断”**。
5. **L2 联网调研（“帮我查实证”）与 L3 Watchtower 定时网页巡检**。
6. **自动往 GitHub `main` 分支 push `DECISIONS.md`、硬性 PR 共签阻塞锁、批量“一键全部确认”按钮**。
7. **首日 BYOK 配置界面**（保留服务端加密库待命，绝不在新用户注册链路要求贴 API Key）。

---

## 五、2026-12 生产级极简技术架构（1 应用 + 1 数据库 + 8 张精简表）

```mermaid
flowchart LR
    subgraph Inputs["零迁移输入面"]
        IDE["Claude Code / Cursor / Codex\n(npx @zeno/init: SessionStart + <5ms PreToolUse)"]
        Chat["Claude.ai / Desktop / ChatGPT\n(Remote MCP OAuth 2.1)"]
        WebIn["Zeno Web\n(⌘V 粘贴归约 / ⌘K 冲突检测 / 5秒手写)"]
    end

    subgraph App["单一 Next.js 16 应用 (~5–7k LOC)"]
        MCP["Stateless MCP 2026-07-28\n(/api/mcp/[slug])"]
        Reducer["双层硬JSON归约器\n(Haiku 5.5 + 15% Sonnet 5.5 low)"]
        Review["双速审阅 & 红线引擎\n(redline.ts + 原子 Swap-In)"]
    end

    subgraph DB["单一 Supabase Postgres 16 (8 张精简表 · 零向量库/图库)"]
        T1["subscriptions (账号级套餐) + projects + project_members (水位线)"]
        T2["decision_nodes (5态主干 + 同项目复合FK)"]
        T3["decision_proposals (并发提案 + 评论 + 校验后影响面)"]
        T4["decision_events (不可变事件流) + api_keys + usage_ledger (账号池)"]
    end

    IDE --> MCP
    Chat --> MCP
    WebIn --> Reducer
    MCP --> Reducer
    Reducer --> T3
    T3 --> Review
    Review -->|"乐观锁原子 RPC (trunk_version+1)"| T2
    Review --> T4
    T2 -->|"ETag 本地拉取 .zeno/DECISIONS.md"| IDE
    T2 -->|"MCP Resource / Tools"| Chat
```

### 5.1 完整生产级 8 表 Schema（PostgreSQL 16 / Supabase · 已通过租户安全与并发审计）

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
-- 不启用 pgvector：<50 节点 (<2K token) 主干直接由 $0.0005 Haiku 做全主干跨语种语义比对，零异步向量管线运维

-- 1. 账号级订阅与配额池表（修复“无限项目 × 多次扣池”漏洞，精准承接 Creem MoR Webhook）
CREATE TABLE subscriptions (
  owner_user_id          UUID PRIMARY KEY,
  plan_tier              TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'trial', 'team', 'studio')),
  trial_ends_at          TIMESTAMPTZ, -- 新用户 14 天免卡团队试用期
  creem_customer_id      TEXT UNIQUE,
  creem_subscription_id  TEXT UNIQUE,
  status                 TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled')),
  monthly_ai_cap_usd     NUMERIC(8, 2) NOT NULL DEFAULT 0.30, -- free $0.30 / trial&team $4.00 / studio $12.00
  max_members_per_proj   INT NOT NULL DEFAULT 5,              -- 试用/Team=5, 过期降级Solo Free=1, Studio=15
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. 项目主表（trunk_version 乐观锁 + MCP ETag；next_node_seq 分配 D-14 短编号；webhook_url 经 url-guard SSRF 校验）
CREATE TABLE projects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name            TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  core_premise    TEXT NOT NULL DEFAULT '' CHECK (length(core_premise) <= 600),
  trunk_version   BIGINT NOT NULL DEFAULT 1,
  next_node_seq   INT NOT NULL DEFAULT 1,
  billing_owner_id UUID NOT NULL, -- 指向 subscriptions.owner_user_id，全员共享同一套团队池
  webhook_url     TEXT,           -- 写入与发送前均经移植的 lib/research/url-guard.ts 防 RFC1918/metadata SSRF
  created_by      UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. 项目成员与水位线表（支撑确定性二段重入与多联创隔离）
CREATE TABLE project_members (
  project_id               UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL,
  role                     TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  display_name             TEXT NOT NULL DEFAULT '',
  last_seen_trunk_version  BIGINT NOT NULL DEFAULT 0,
  last_seen_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  joined_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_project_members_user ON project_members(user_id);

-- 4. 正式主干决策节点表（绝不混存 staged 提案！复合外键杜绝跨项目租户泄漏）
CREATE TABLE decision_nodes (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id            UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  short_id              TEXT NOT NULL, -- 'D-1', 'D-14'（全端与 MCP 零 UUID）
  status                TEXT NOT NULL CHECK (status IN (
                          'confirmed', 'active', 'validating', 'deferred', 'rejected', 'archived'
                        )),
  domain                TEXT NOT NULL DEFAULT 'product' CHECK (domain IN ('product', 'tech', 'gtm')),
  parent_bet_id         UUID, -- validating -> active 确定性关联（同项目复合外键见下）
  supersedes_id         UUID, -- 推翻演进链（同项目复合外键见下）
  title                 TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  rationale             TEXT NOT NULL CHECK (length(trim(rationale)) BETWEEN 1 AND 1200),
  scope                 TEXT CHECK (scope IS NULL OR length(scope) <= 280),
  revisit_trigger       TEXT CHECK (revisit_trigger IS NULL OR length(revisit_trigger) <= 400),
  validation_action     TEXT CHECK (validation_action IS NULL OR length(validation_action) <= 400),
  source_quote          TEXT CHECK (source_quote IS NULL OR length(source_quote) <= 800),
  source_surface        TEXT NOT NULL DEFAULT 'manual' CHECK (source_surface IN ('mcp', 'paste', 'manual')),
  source_ref            JSONB, -- { client, session_id, file, commit_sha }
  evidence_count        INT NOT NULL DEFAULT 0,
  last_evidence_at      TIMESTAMPTZ,
  needs_review_flag     BOOLEAN NOT NULL DEFAULT false, -- 上游被推翻时自动点亮，提醒联创复查
  committed_by          UUID NOT NULL,
  committed_at_version  BIGINT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 中英双语极速检索列（English FTS + pg_trgm + CJK 二字词子串匹配，<3ms）
  search_text           TEXT GENERATED ALWAYS AS (
                          title || ' ' || rationale || ' ' || COALESCE(scope, '') || ' ' || COALESCE(revisit_trigger, '')
                        ) STORED,
  search_tsv            TSVECTOR GENERATED ALWAYS AS (
                          to_tsvector('english', title || ' ' || rationale || ' ' || COALESCE(scope, '') || ' ' || COALESCE(revisit_trigger, ''))
                        ) STORED,
  UNIQUE (project_id, id),
  UNIQUE (project_id, short_id),
  FOREIGN KEY (project_id, parent_bet_id) REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (parent_bet_id),
  FOREIGN KEY (project_id, supersedes_id) REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (supersedes_id),
  CONSTRAINT chk_no_self_ref        CHECK (parent_bet_id IS DISTINCT FROM id AND supersedes_id IS DISTINCT FROM id),
  CONSTRAINT chk_deferred_trigger   CHECK (status <> 'deferred'   OR length(trim(COALESCE(revisit_trigger, ''))) > 0),
  CONSTRAINT chk_rejected_quote     CHECK (status <> 'rejected'   OR source_surface = 'manual' OR length(trim(COALESCE(source_quote, ''))) > 0),
  CONSTRAINT chk_validating_action  CHECK (status <> 'validating' OR length(trim(COALESCE(validation_action, ''))) > 0)
);
CREATE INDEX idx_nodes_project_status ON decision_nodes(project_id, status);
CREATE INDEX idx_nodes_project_active ON decision_nodes(project_id) WHERE status = 'active';
CREATE INDEX idx_nodes_parent_bet     ON decision_nodes(project_id, parent_bet_id) WHERE parent_bet_id IS NOT NULL;
CREATE INDEX idx_nodes_search_tsv     ON decision_nodes USING GIN (search_tsv);
CREATE INDEX idx_nodes_search_trgm    ON decision_nodes USING GIN (search_text gin_trgm_ops);

-- 5. 独立并发提案审阅队列（同项目复合 FK、服务端 ID 校验后的影响面、原子追加 1 行人类评论与幂等去重）
CREATE TABLE decision_proposals (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id              UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  operation               TEXT NOT NULL CHECK (operation IN (
                            'CREATE', 'UPDATE', 'TRANSITION', 'OVERTURN', 'LOG_EVIDENCE', 'UPDATE_PREMISE'
                          )),
  target_node_id          UUID,
  proposed_target_status  TEXT CHECK (proposed_target_status IS NULL OR proposed_target_status IN (
                            'confirmed', 'active', 'validating', 'deferred', 'rejected', 'archived'
                          )),
  proposed_patch          JSONB NOT NULL, -- { title, rationale, scope, revisit_trigger, validation_action, domain, parent_bet_id, core_premise }
  source_quote            TEXT NOT NULL CHECK (length(trim(source_quote)) BETWEEN 1 AND 1200),
  source_surface          TEXT NOT NULL CHECK (source_surface IN ('mcp', 'paste', 'manual')),
  source_ref              JSONB,
  conflict_node_ids       UUID[] NOT NULL DEFAULT '{}',
  impacted_nodes          JSONB NOT NULL DEFAULT '[]', -- 入库前经服务端 DB ID 校验 (≤5条) 的 [{ node_id, short_id, reason }]
  comments                JSONB NOT NULL DEFAULT '[]', -- 原子追加 `comments || jsonb_build_array($1)` 防并发丢评
  review_tier             TEXT NOT NULL DEFAULT 'fast_5s' CHECK (review_tier IN ('fast_5s', 'deliberate_30s')),
  review_status           TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN (
                            'pending', 'awaiting_cosign', 'accepted', 'dismissed', 'superseded'
                          )),
  base_trunk_version      BIGINT NOT NULL,
  content_hash            TEXT NOT NULL, -- SHA-256 防 MCP 重试重复写
  proposed_by_user_id     UUID,
  reviewed_by_user_id     UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at             TIMESTAMPTZ,
  FOREIGN KEY (project_id, target_node_id) REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (target_node_id)
);
CREATE INDEX idx_proposals_open ON decision_proposals(project_id, created_at DESC)
  WHERE review_status IN ('pending', 'awaiting_cosign');
CREATE UNIQUE INDEX idx_proposals_dedup ON decision_proposals(project_id, content_hash)
  WHERE review_status IN ('pending', 'awaiting_cosign');

-- 6. 不可变决策演化事件日志（涵盖节点与 core_premise；RLS 仅允许 SELECT，写入全走 RPC）
CREATE TABLE decision_events (
  id                  BIGSERIAL PRIMARY KEY,
  project_id          UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entity_type         TEXT NOT NULL CHECK (entity_type IN ('node', 'premise')),
  node_id             UUID REFERENCES decision_nodes(id) ON DELETE SET NULL,
  proposal_id         UUID REFERENCES decision_proposals(id) ON DELETE SET NULL,
  trunk_version       BIGINT NOT NULL,
  event_type          TEXT NOT NULL CHECK (event_type IN (
                        'COMMITTED_NEW', 'STATUS_TRANSITIONED', 'CONTENT_REFINED',
                        'OVERTURNED', 'EVIDENCE_LOGGED', 'REOPENED_BY_TRIGGER',
                        'PREMISE_UPDATED', 'ROLLED_BACK'
                      )),
  before_state        JSONB,
  after_state         JSONB NOT NULL,
  change_summary      TEXT NOT NULL CHECK (length(change_summary) <= 280),
  is_overturn         BOOLEAN NOT NULL DEFAULT false,
  overturned_user_id  UUID,
  actor_user_id       UUID NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_event_entity CHECK (
    (entity_type = 'premise' AND node_id IS NULL) OR (entity_type = 'node' AND node_id IS NOT NULL)
  )
);
CREATE INDEX idx_events_project_ver ON decision_events(project_id, trunk_version DESC);
CREATE INDEX idx_events_node_hist   ON decision_events(node_id, id DESC) WHERE node_id IS NOT NULL;

-- 7. 项目级 API 密钥（本地 SessionStart Hook 与 CI 鉴权）
CREATE TABLE api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL,
  key_hash      TEXT NOT NULL UNIQUE,
  key_prefix    TEXT NOT NULL,
  label         TEXT,
  last_used_at  TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. 追加式美元账本（按 billing_owner_id 聚合全账号/全团队唯一配额池，精准追踪缓存读写）
CREATE TABLE usage_ledger (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_owner_id      UUID NOT NULL, -- 归属账号级唯一配额池，全项目全成员统一扣减
  actor_user_id         UUID NOT NULL,
  project_id            UUID REFERENCES projects(id) ON DELETE SET NULL,
  kind                  TEXT NOT NULL CHECK (kind IN ('reduce', 'paste', 'conflict_check', 'trigger_match', 'impact_scan')),
  funding_source        TEXT NOT NULL DEFAULT 'platform' CHECK (funding_source IN ('platform', 'byok')),
  billing_period        TEXT NOT NULL, -- 'YYYY-MM' UTC
  model_id              TEXT NOT NULL,
  input_tokens          BIGINT NOT NULL DEFAULT 0,
  cache_read_tokens     BIGINT NOT NULL DEFAULT 0,
  cache_write_5m_tokens BIGINT NOT NULL DEFAULT 0,
  cache_write_1h_tokens BIGINT NOT NULL DEFAULT 0,
  output_tokens         BIGINT NOT NULL DEFAULT 0,
  metered_usd           NUMERIC(12, 6) NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_usage_owner_period ON usage_ledger(billing_owner_id, billing_period, funding_source);
```

* **三大原子数据库 RPC（`SECURITY DEFINER` + 行级锁 `projects FOR UPDATE`）**：
  1. `commit_decision_proposal(proposal_id, expected_trunk_ver, actor, override_patch?, displace_node_id?, displace_to_status?, displace_reason?, request_cosign_only?)`：校验乐观锁 `trunk_version`（防并发覆盖）→ 若合入第 4 条 `active` 原子执行 Swap-In 并记两条事件 → 写入 `decision_nodes` 与 `decision_events`（若为推翻，自动将 `parent_bet_id` 子项 ∪ 校验过的 `impacted_nodes` 标记 `needs_review_flag = true`）→ 仅当操作者原本已同步时推进其自身水位线。提案 1 行人类评论走独立原子更新 `SET comments = comments || jsonb_build_array($1)` 防并发丢评。
  2. `commit_direct_node(project_id, expected_trunk_ver, actor, op, payload, displace_...?)`：供 Web `+ Add` / `⌘K` / CLI `zeno add` 实现 5 秒无 AI 手写，走完全一致的乐观锁、满三换槽与事件留痕。
  3. `rollback_trunk_event(event_id, expected_trunk_ver, actor, displace_node_id?, displace_to_status?, displace_reason?)`：前向补偿式 `git revert`（若回滚 `COMMITTED_NEW` 则将节点置 `archived` 绝不物理 `DELETE`；若回滚恢复某节点为 `active` 且当前已满 3 条，同样执行 `ACTIVE_SLOTS_FULL` / 原子 Swap-In 校验；`trunk_version + 1` 并追加 `ROLLED_BACK` 事件）。
* **RLS 无递归策略**：用 `SECURITY DEFINER` 函数 `is_project_member(project_id)` 统一拦截全部项目租户表（兼容 Supabase OAuth 2.1 `aal1` Token），`decision_events` 仅开放 `SELECT`，`subscriptions` 仅允许 `owner_user_id = auth.uid()` 读取。
* **LLM SDK 裁决**：**彻底放弃 Vercel AI SDK 6**，后端直接使用原生 **`@anthropic-ai/sdk`**（+ 可选 `openai` 备灾 `gpt-6.1-terra`）配 ~250 行薄适配层，原生读取 `stop_reason` 与 4 项缓存 Token 计数，零抽象泄漏。

### 5.2 推荐精简仓库结构（~5,000–7,000 LOC）

```text
zeno-v2/
├── apps/web/                         # 单一 Next.js 16 App Router（UI + Stateless MCP + API）
│   ├── app/(workspace)/[slug]/       # 一页纸 SuperMap + 重入浮层 + 双速审阅抽屉 + ⌘K/⌘V
│   ├── app/.well-known/oauth-protected-resource/api/mcp/[slug]/route.ts  # RFC 9728 §3.1 路径元数据
│   └── app/api/
│       ├── mcp/[slug]/route.ts       # @modelcontextprotocol/server v2 (Stateless 2026-07-28)
│       ├── projects/[slug]/ack/route.ts # 支撑终端 `zeno ack` 与 Web 显式推进水位线
│       ├── reduce/route.ts           # ⌘V 粘贴归约（Haiku 5.5 -> 15% Sonnet 5.5 low）
│       ├── check/route.ts            # ⌘K 单次「拿想法撞底牌」冲突检测
│       ├── commit/route.ts           # 调 commit_decision_proposal / commit_direct_node / rollback
│       └── webhooks/creem/route.ts   # Phase 2 接 Creem MoR 更新 subscriptions
├── packages/core/                    # 纯 TypeScript 领域内核（全单测覆盖）
│   ├── reducer/                      # 两阶段话语防注入归约 + 严格 JSON Schema 清洗器 + 影响面 ID 校验
│   ├── redline/                      # 移植自 deepzeno lib/ir/redline.ts（中英逐句红线）
│   ├── re-entry/                     # 移植自 re-entry-overlay-core.ts（水位线二段排序）
│   ├── search/                       # 中英混合检索（English FTS + pg_trgm + CJK 子串）
│   ├── markdown/                     # 确定性 <2KB DECISIONS.md & constraints.json 编译器
│   ├── security/                     # 移植自 deepzeno lib/research/url-guard.ts（Webhook SSRF 拦截）
│   └── billing/                      # 移植自 deepzeno lib/billing/*（账号级美元池账本与限额判定）
├── packages/agent-hook/              # npm 包 @zeno/init（Claude Code + Cursor Hooks CLI）
│   └── src/                          # zeno-hook（载荷归一化 + SessionStart + <5ms PreToolUse + zeno add/ack）
└── evals/                            # 第 0 周离线双语评测集（20 组真实+防注入样本）
```

### 5.3 从现版 `deepzeno`（63,833 LOC）的精确移植清单

* **直接移植（~1,900 LOC 黄金纯逻辑）**：[`lib/ir/redline.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/ir/redline.ts)（**注意：严禁移植与 ProseMirror 强耦合的 `lib/editor/diff.js`**）、[`lib/research/url-guard.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/research/url-guard.ts)（Webhook SSRF 护栏 + 现成单测）、[`lib/billing/crypto.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/billing/crypto.ts)（备选 BYOK 加密）、[`lib/ai/provider-failure-core.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/ai/provider-failure-core.ts)、[`tests/fixtures/prompt-injection.ts`](file:///home/antigravity/VanillaCoca/deepzeno/tests/fixtures/prompt-injection.ts)、[`components/ui/`](file:///home/antigravity/VanillaCoca/deepzeno/components/ui)、[`lib/supabase/`](file:///home/antigravity/VanillaCoca/deepzeno/lib/supabase)。
* **适配精简移植（~1,100 LOC）**：[`lib/billing/cost-core.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/billing/cost-core.ts) & `plan-core.ts`（删除 Watchtower、更新 2026-12 价目与账号级池限额）、[`lib/workspace/re-entry-overlay-core.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/workspace/re-entry-overlay-core.ts)（精简为二段水位线排序）、[`lib/mcp/api-keys.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/mcp/api-keys.ts)（切至 `project_members`）、[`lib/ir/sweep.ts`](file:///home/antigravity/VanillaCoca/deepzeno/lib/ir/sweep.ts#L316-L341) 防注入 Prompt 护栏。
* **彻底丢弃（~60,000+ LOC，占 95% 历史包袱）**：Vercel Chatbot 双写表与富文本编辑器、ELK/SVG Truth Graph 与 Truth Tree、Watchtower & L2 调研引擎、旧 16 工具 UUID MCP 路由、Vercel AI SDK 6、Redis、`inbox-core.ts` 多跳 BFS、遗留 `decisions`/`topics`/`ir_nodes`。

---

## 六、商业化、团队一口价定价与合规落地

### 6.1 为什么改用「团队一口价」彻底优于原稿 `$19/席位/月`？
按席位收 `$19/人/月` 有两个致命伤：① 3–5 人团队月付 `$57–$95`，远超 Linear/Notion，立遭“不如用 Git”反杀；② **按席位计费惩罚拉非技术联创入群**，直接自毁 Zeno 最核心的裂变与留存闭环！

砍掉内置聊天后，整支 3 人团队月均 LLM 成本低至 **`$0.68–$1.20`**（基建在 Vercel Pro `$20` + Supabase Pro `$25` = `$45/月`，分摊约 `$1.43/团队`），完美解锁**零摩擦团队一口价**：

| 档位 | 定价 | 包含权益 | 单位经济与毛利核算（Creem MoR `3.9%+$0.40`） |
| :--- | :--- | :--- | :--- |
| **Free + 14 天免卡团队试用** | **`$0 / 月`** | **新注册即享 14 天免信用卡团队试用（最多 5 人，让双人先亲身体验隔夜拦截再决定付费）**；期满无痛降回 1 项目、1 成员 Solo Free，完整 MCP + Hooks + `⌘V` 粘贴归约（**按美元计量 `$0.30/月` 额度** ≈ 50 次 Haiku 级联或 ~10 次 Sonnet，**免填 BYOK 零门槛**） | 美元硬顶彻底杜绝纯 Sonnet 场景免费薅穿；单人月成本 `<$0.18`，依靠团队 14 天内真实撞见“省下两天返工”完成自然转化 |
| **Team Flat 团队核心档** | **`$29 / 月`**（年付 `$24/月`） | 无限项目、**含最多 5 名联创成员（拉人边际费用 `$0`）**、双速红线协同、Slack/Webhook 推翻告警、完整版本回滚、**账号级 `$4/月` 托管 AI 池**（名下所有项目与成员共享，超额平滑切 BYOK 或加购） | 扣 Creem 手续费净收 `$27.47`；正常用量（LLM `$1.00` + 基建 `$1.43`）**混合毛利 ~91%**；极端打满 `$4` 上限**最坏毛利 80.2%**；**2 个付费团队即覆盖全部固定云账单**！ |
| **Studio 工作室档** | **`$79 / 月`** | 最多 15 成员、多项目跨客户隔离、账号级 `$12/月` AI 池 | 最坏毛利 `≥82%` |

### 6.2 合规与托管路径（严格遵守现版 [zeno-cost-model-v1.md](file:///home/antigravity/VanillaCoca/deepzeno/docs/zeno-cost-model-v1.md#L47-L70) 核实结果）
* **验证与内测期（0 收入）**：Vercel Hobby（`$0`）+ Supabase Free（`$0`，含 OAuth 2.1 Server），**严禁放置任何收款或捐赠入口**（避免违反 Vercel Fair Use 条款被封）。
* **开启收费首日**：升 Vercel Pro（`$20/月`）+ Supabase Pro（`$25/月`），收款接入 **Creem MoR**（合法处理全球 VAT 与大陆个人本地银行打款，薄接口隔离以便后续月收过 `$5K` 注册美企后无痛切 Stripe）。`next.config.ts` 从第 1 天保留 `output: "standalone"` Dockerfile，随时可 1 天切 Google Cloud Run 避开 Vercel 席位税。

---

## 七、第 0 周至第 8 周铁血执行与止损计划

| 阶段 | 时间 | 唯一目标与研发边界 | 硬性通关门槛（不达标严禁进入下一阶段） |
| :--- | :--- | :--- | :--- |
| **第 0 周 · 双轨生死闸门** | **7 天**（写 0 行 v2 业务代码） | **轨 A（2 天）**：跑通 `evals/run_eval.ts` 20 组中英双语样本（含 30% 反方试探、20% 冲突、5 组现版防注入用例），实测锁定 `Haiku 5.5 + 15% Sonnet 5.5` vs 纯 `Sonnet 5.5 low`。<br>**轨 B（5 天）**：招募 **3–5 组非熟人 2–3 人分工联创**，用一份共享 4 区底牌文档 + 50 行本地 `SessionStart` Hook 礼宾模式运行 5 天（他们丢原始聊天/会议记录，我们跑归约返回 Diff，他们回 `Y/Edit/N`）。 | **轨 A**：`confirmed/deferred/rejected` 精确率 `≥93%`、召回 `≥78%`、冲突检出 `≥85%`、注入误报 `0%`、原话子串匹配 `≥98%`、`schema_enforcement_failed` 逃逸 `0`。<br>**轨 B**：`≥3/5` 组团队在**零催促**下双方共产生 `≥3` 次真实采集或拦截、Diff 采纳率 `≥65%`、出现 `≥2` 次真实“帮我们省掉 1 天以上返工”时刻，并口头确认愿付 `$29/月`。 |
| **第 1 阶段 · 极简核武器构建** | **第 1–3 周** | 搭干净 Monorepo（8 张精简表 + 3 原子 RPC + 一页纸 4 区 SuperMap + 双速红线审阅抽屉 + `⌘V`/`⌘K`/`+ Add` + Stateless MCP + `npx @zeno/init` Hooks 插件），总代码严控在 **5–7k LOC**；内部团队全职狗粮自用 10 天。 | 提案直接合入率 `≥70%`；`SessionStart` `<250ms`、`PreToolUse` 本地快路径 `<5ms`；真实端到端打通 Claude.ai + Claude Code + Cursor。 |
| **第 2 阶段 · 外部留存大考** | **第 4–6 周** | 招募 **15 组外部真实长线团队**（至少 8 组非熟人 2–4 人分工联创），开放 14 天免卡团队试用，重点观察跨三周真实复利。 | **Day-21 跨三周团队重返率 `≥40%`**（双方均有读取或写入）；`≥55%` 回归会话触发审阅/拦截/实证录入动作；真实发生并记录 `≥10` 次可讲成案例的“漂移/旧坑拦截”。 |
| **第 3 阶段 · 收费闭环与克制演进** | **第 7–8 周** | 升 Vercel Pro + Supabase Pro，接 Creem MoR 上线 `$29/月` Team Flat。 | 首批活跃种子团队转化 **`≥5` 支真实付费团队**；单团队月均全包成本稳定 `<$2.50`（毛利 `>85%`）。**仅当付费用户真实需求拉动时**，才在 v2.1 考虑：滚动防抖 GitHub PR 同步 / 卡片锚定单模型 War Room / 独立历史时间线。 |

---

## 八、不可妥协的 6 条新宪法（精简自 v1 + v2 精华）

1. **草稿归外部，主干归 Zeno**：拥抱创始人已有的 Claude / ChatGPT / Cursor，不抢聊天入口，只守人类背书的唯一事实源。
2. **确认是稀缺资源，分速不降格**：常规增量 5 秒过，推翻旧前提必看 30 秒红线 Diff 与影响面；永不做“一键全通过”，永不让 AI 静默写主干。
3. **软护栏保速度，强告警守信任**：绝不卡死深夜干活的联创，但任何越界改写必须第一时间高亮拍在搭档面前，且永远 1 键可回滚。
4. **满三进一，用原子换槽代替说教**：已拍板的律法进 `Settled`，当下赌注永远只留 3 席，换槽 1 键完成。
5. **没有原话和唤醒阈值的否决是无效记忆**：记住“为什么说不”与“何时重来”，在情绪上头和实证达标的两个瞬间精准出手。
6. **客观事实大于 AI 班主任说教**：展示 `0 evidence · Open 14d` 而不弹黄灯训人；每个新增功能若不能在 14 天内加速一次“省下两天返工的真实拦截”，一律不写。
