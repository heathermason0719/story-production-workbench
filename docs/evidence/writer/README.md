# 编剧供体事实审计

审计时间：2026-09-22。目标：为两位创作者、30–60 集创作到视觉工作台提供供体事实；本报告不作整体架构决策。

源码根：`/Users/xiaobaimac/Developer/workbench-source-lab/screenwriter_workbench_v1.8.8`。下文源码路径均相对此根，并给出行号或符号。源码、真实配置、真实项目数据和 Git 状态均未修改；未读取真实 `workbench.config.json` 内容，只读 example；未执行 npm install/postinstall、应用启动、Claude/Gemini 子进程或外部 API。

## 结论

这是一个有实质工作流实现的、本机单服务文件型编剧工具。可借鉴的是原创/改编阶段链、人格与渠道分离、版本阅读编辑、人工定稿、多评委和分段生成交互。不能将它当作已有可靠协作、持久队列、不可变版本、严格质量闸门的基础：版本名歧义可清空稿件，工作流名可覆写项目配置，空产出可以自动定稿，失败评委可以被排除后仍判全票通过。这些是本次离线复现结果，不能由历史“已全面审计”说明替代。

## 当前真实入口与工作流

| 用户动作 | 当前实现证据 | 事实边界 |
|---|---|---|
| 开始/切换项目 | `client/js/main.js:84` 注册 hash 路由；`client/js/views/project-picker.js`；`server/project-api.js:45` | 原生浏览器全局脚本 + Express；无前端编译器、组件框架、数据库 |
| 项目约束 | `server/project-api.js:75` 的 `core_constraints`；`client/js/views/modules.js:48` 设置弹窗 | channel、orientation、total_episodes（默认 60）、episode_duration_sec（默认 90）、genre、原创/改编类型；服务端未建立集数/时长范围 schema |
| 原创链 | `server/module-engine.js:30` `UPSTREAM_CHAIN`；`client/js/views/workbench.js:172` | 创意 → 设定与总纲 → 分集大纲 → 剧本；每个阶段是整体 Markdown 文档 |
| 改编链 | `server/module-engine.js:36`；`client/js/views/workbench.js:167` | 原始文件 → 设定与总纲 → 分集大纲 → 剧本；不是独立结构化 Episode/Scene/Character 数据模型 |
| 阅读/编辑/选中改 | `client/js/components/reader.js:578` `save`；`client/js/views/versioned-module.js:126`；`server/project-file-api.js:115` | 渲染态与 Markdown 源码态；800ms 自动保存、手动保存、文本选区派 agent；文件树还可直开文件 |
| 生成/迭代 | `server/module-engine.js:197` `generateVersion`；`client/js/views/versioned-module.js:474`、`:683` | 先建空版本占位，再启动 agent。首次生成注入上游 current 内容；指定 base_version 时只注入该正文，不自动注入上游（`:238`） |
| 人工定稿 | `server/version-store.js:261`；`client/js/views/versioned-module.js:335` | current.txt 指向某版本；“定稿”只改变指针，正文仍可编辑，没有发布冻结 |
| 评审 | `server/review-engine.js:261`、`:435`；`client/js/components/review-runner.js` | 成员 × 渠道并行；1–5 轮顺序重复评审；解析文字/emoji 裁定；可汇总报告；不会给所有评委注入上游（`:298`） |
| 讨论会 | `server/deliberation-team.js:30` `spawnLead`、`:81` `assembleKickoff`；`client/js/components/room-runner.js` | Claude 原生实验性 agent teams；主持、席位人格、可选顾问；禁读写/执行等工具，靠显式上下文；非独立通用工作流引擎 |
| 自动化 | `server/workflow-engine.js:84`、`:145`；`client/js/views/automation.js` | 步骤逐个生成，可评审→反馈重写，超过轮次按 proceed/stop；默认 proceed 可把未通过的版本定稿 |
| 分段生成 | `server/segment-engine.js:78` `startSegment`；`client/js/views/versioned-module.js:762` | 每段 N 集写临时 Markdown，服务器拼接；可自动续跑；集范围只在 prompt 中约束，没有正文集数/重集/缺集解析验收 |
| 分集专用流水线 | `server/outline-pipeline.js:77`；`client/js/views/versioned-module.js:505` | 全局规划→审规划→逐集详写/审查→拼接；最多轮数仍未过闸也继续；末尾只创建版本，不设 current |
| 视频脚本衔接 | `client/js/views/versioned-module.js:558`；`server/index.js:211`；`server/video-export-api.js` | 这里仅标记入口，导出合同由主审计另审 |

主工作区实为三栏：文件树、中间模块、主 agent；底部子任务抽屉。项目 tabs 含概览、各阶段、自动化、Agent 配置、评审会（`client/js/views/workbench.js:55`、`:158`）。全局资料学习/文档库/模板在首页路由；README 中“左侧必读文件”已不是现有 tab（`workbench.js:180` 明确取消）。主 agent 派单现有 MCP 提案→用户确认接口（`server/main-agent-dispatch.js:20`、`:43`），不能根据旧设计文档的 DISPATCH 文本自动派发叙述重建入口。

## 领域对象、版本及持久化

| 对象 | 磁盘/内存事实 | 证据 |
|---|---|---|
| Project | `data/projects/{name}/.workbench/project.json`；路径名即身份，rename 改目录/JSON，并移除主 session 句柄 | `server/project-api.js:16`、`:75`、`:157` |
| ModuleVersion | `{scope}/{module}/{project}-{module}-vN-{author}.md`；兼容 `vN.md`；当前指针 `current.txt` | `server/version-store.js:28`、`:42`、`:70` |
| 版本元信息 | 标题/mtime/作者从现存文件推导；notes 在 `.workbench/version-notes/{scope}/{module}.json`；没有 immutable ID、内容 hash、base revision 字段 | `server/version-store.js:116` |
| 版本写保护 | 单 Node 进程 per-module Promise 锁；临时文件 rename 原子写；老文 >200 字符且新文显著变短返回 409；不存在的版本写入返回 VERSION_GONE；备份失败仍继续写 | `server/version-store.js:90`、`:225`；`server/safe-path.js:55` |
| 删除/编号 | current 删除后回退最新存活；删最高版后下一次复用旧编号；删除还清该版本备份、评审、notes、分段状态 | `server/version-store.js:205`、`:279` |
| Agent | 项目 `.workbench/agents` 覆盖 `data/global-agents`；文件按 name，运行时扫描 id/name；模板另存 `data/templates/agents` | `server/agent-api.js:8`、`:71`；`server/sub-agent-runner.js:110` |
| 必读/提示词 | `.workbench/required-reads/*.json` 可 inline/internal/external；公共 library/资料学习；人格 prompt；data/prompts 每次现读、缺失回硬编码 | `server/context-injector.js:13`、`:100`、`:276`；`server/prompt-loader.js:21` |
| Review | 配置 `.workbench/reviews`；历史 `.workbench/review-history/{scope}/{module}/{version}.json`；报告 `评审记录/` | `server/review-engine.js:81`、`:435`、`:456` |
| Workflow | 定义 `.workbench/workflows/{name}.json`；运行时 Map；只在 finally 写 `.workbench/workflow-runs/{run_id}.json` | `server/workflow-engine.js:34`、`:82`、`:131` |
| SegmentState | total / written_so_far / segment_size / auto_run / updated_at；当前段临时文件；完成后删除状态文件 | `server/segment-state-api.js:33`；`server/segment-engine.js:211` |
| 主会话 | `.workbench/main-agent/session.txt` + display.jsonl；Claude 原生 cache 会话同步到项目 `session.jsonl` | `server/main-agent.js:44`；`server/main-agent-session-sync.js` 的 `syncToProject`/`syncFromProject` |
| 子任务会话 | Claude/Gemini/external 分别用 activeRuns Map；交互态为等待输入；外部 messages 与 creds 常驻内存 | `server/sub-agent-runner.js:12`；`server/gemini-cli-runner.js:33`；`server/external-agent-runner.js:628` |

针对双人协作的静态事实：无用户/权限/作者身份模型，author 是 agent 名称或“用户”；无基于 ETag/hash/revision 的冲突检查。reader 发送新正文，服务端直接覆写；模块锁只串行化写入，不能识别第二位作者基于旧正文保存导致的覆盖（`reader.js:630`、`version-store.js:225`）。UI 文件树通路还能绕过模块存储的 VERSION_GONE 检查直接重建文件（`project-file-api.js:115`）。这不是已完成协作能力。

## AI / Claude / Gemini 运行时

| 通路 | 实现 | 对复用的限制 |
|---|---|---|
| 渠道统一层 | `server/channels.js:37` 派生列表；`:66` 未识别 id 回退 Claude；`:81` 与 `:115` 分发 | 同一人格可换渠道，但未知/失效选择不报错，会静默转默认；列表里的模型名只是代码常量，本次未验证远端可用性 |
| Claude 子任务 | `sub-agent-runner.js:190` 支持 batch `-p` / stream-json 双向；`:243` spawn 到项目目录；`--model`/`--effort`；permission mode 配置 | CLI 进程直接拥有本机文件工具；不是业务存储边界内的事务型生成器。batch 可用 resume 续聊；流式可 interrupt/permission response |
| Claude 重试 | `sub-agent-runner.js:508` 首轮瞬时错误按计数退避重 spawn 原 prompt | 重试清内存输出/tool 记录但不撤销已写文件；有写入后再重试可能重复副作用，静态风险，未真实 CLI 验证 |
| Gemini CLI | `gemini-cli-runner.js:113` invoke；`:218` ACP JSON-RPC；`:313` initialize→session/new→session/prompt | ACP read/write 委托、thought/tool 更新；评审禁止写；交互 session 只在本进程；`:321` 瞬时错误最多两次同 session 退避重发 |
| Gemini 文件写 | `gemini-cli-runner.js:233` 的 fs/write_text_file | 词法目录边界，直接 writeFileSync；没有 version-store 备份/缩水/已删除版本保护，未验证 symlink 场景 |
| 外部 API | `external-agent-runner.js:192`、`:199`：OpenAI compatible / Anthropic / Google；`:664` `_runTurn` | generate 有工具循环，正文通过 persistFn 落档；其他 task kind 不必有工具；messages 为内存态，没有重启续聊持久化 |
| 外部工具 | `external-tools.js:13`、`:42`、`:54`、`:78` | read/write/edit/list/grep/bash；写文件直接 writeFile；Bash 仅黑名单+cwd+超时，代码自身也注明不是绝对沙箱；不可把它宣传为系统级隔离 |
| 主 agent | `main-agent.js:86` chat；`:168` runtime_mode；`:22` busyProjects | 固定 Claude 原生 session；项目级互斥；prompt/历史与 subagent 上下文分开；并非三渠道均等的主协调器 |
| 健康检查 | `agent-supervisor.js:86`、`:130` | 3 秒采样 CPU/TCP/idle，输出 ok/suspect/stuck/zombie/waiting；只诊断，不自动杀掉或恢复卡住任务 |

生成上下文含人格、语言、项目核心约束、选配必读、调用方传入的上游、附件和任务（`context-injector.js:276`）。首次普通整篇生成自动注入上游；**分段生成与分集流水线不是同一合同**：`segment-engine.js:271` 调 channels 不传 upstream_context，`outline-pipeline.js:33` 调 subAgentRunner 不传 upstream_context。它们只能靠任务文字、agent 必读配置或自行读文件获得其他上游，不能把“所有生成必含上游定稿”当事实。评审则有意不注入上游，仅评 target；分集流水线闸乙自己把规划和本集拼进 target。

## 自动化、30–60 集及恢复边界

- 普通 Workflow 为单进程顺序循环，没有持久队列、重启 checkpoint、任务租约、幂等键。运行中只在 Map；终态才写历史。探针 F4 确认运行中不存在运行记录文件。取消只设状态，当前步可以继续定稿，见 F5（`workflow-engine.js:82`、`:131`、`:259`）。
- 分段可跨页面刷新：成功写正文后记录已写集数，前端读 state 显示续写。不是正文与进度的原子提交：正文写入→删 tmp→写 state，中断窗口可能正文已拼但进度旧，重试会再拼（`segment-engine.js:209`）；inFlightSegments/autoRunCancel 是内存 Set。自动进程恢复未实现。剩余 auto_run=true 只是元数据，服务器重启没有扫描恢复逻辑。
- 分段每次把全部 alreadyWritten 塞进 prompt（`segment-engine.js:48`），30–60 集后期输入随正文增长；当前并无按 episode 提取/窗口管理。advance=segEnd，不验证输出实际包含多少集（`:215`）。
- 分集流水线每集至少一次设计+一次检查，另全局规划+检查；最少约 `2 + 2N` 次基础调用，N=30/60 为 62/122，重试另增。相同项目固定 `plan.md`/`ep-N.md`，不是每 run 独占目录；无单飞锁、cancel 或中间 checkpoint 重载（`outline-pipeline.js:91`、`:112`）。并发运行可能互相删/写暂存文件，属静态风险。
- 分集“闸”超过轮次仍推进；最后写新版本未设 current（`outline-pipeline.js:107`、`:134`、`:140`）。前一集承接用 `.slice(0,1500)`，变量名 prevTail 实际取开头而非结尾（`:115`）。
- WebSocket 断线重连会重新拉 active run 并 reload reader（`client/js/main.js:28`、`client/js/lib/run-tracker.js:36`），这恢复的是同一服务仍活着的 UI 状态，不等于重启后恢复执行。
- 服务启动会自动迁移原始文件，而且读取项目/版本状态也可能迁移目录或修复 current（`server/index.js:567`、`project-api.js:114`、`version-store.js:128`）。因此本次不在供体目录启动服务，也不以“GET 必只读”作为审计前提。

## 已复现结果（离线、合成输入）

| ID | 等级与性质 | 复现事实 | 源码根因与影响 |
|---|---|---|---|
| F1 | 高，确定数据破坏 | 合法项目名 `Story-v1-demo`，连续 allocate 返回 v1、v2、v2；第三次把已有 v2 文件清成空，列表只识别 v1 | `version-store.js:51` 非贪婪前缀匹配到项目名中的 `-v1-`；`:205` 错算 max；`:193` 无条件空占位覆写。人工项目名可触发 |
| F2 | 中，确定删除不完整 | 新式 `duplicate-剧本-v1-作者.md` 与 legacy `v1.md` 同存，deleteVersion(v1) 返回 true，重新 list 仍有 v1 | `version-store.js:42` 同号仅收第一个；`:289` 只删 Map 命中文件，与“删所有同号”注释不符。迁移/导入重复文件场景 |
| F3 | 高，确定越界写 | 调真实 POST `/api/workflows` handler，workflow.name=`../project`，返回成功且 `.workbench/project.json` 被工作流 JSON 覆写 | `workflow-engine.js:34` 只判 name 非空，`:38` 直接 path.join；`:315` 请求体原样传递。探针仅覆写 tmp 合成项目 |
| F4 | 高，确定逻辑缺口 | 真实 module+workflow，mock runner success 但不写正文，workflow final=success，current=v1，正文 0 字节 | `module-engine.js:228` 先占位；`:405` 空产出只告警；`workflow-engine.js:188` 仅看 genComplete.success，`:200` setCurrent。并非断言某个真实模型必然这样输出 |
| F5 | 行为实证，取消语义风险 | 生成中 cancel 返回 true；mock 任务完成后 workflow final=cancelled，但 current 仍被设 v1 | `workflow-engine.js:259` 只设旗标，`:200` 无取消复核。若新产品要求“停下后不提交”，此行为不能复用；不宣称现 UI 承诺即时中断 |
| F6 | API 边界实证 | 两集全部写完后 state 被删；对该 version 再发 startSegment，segment_start=1 | `segment-engine.js:123` 无 state 视作首段，`:219` 完成删 state。当前 UI 通常不再显示续写按钮，因此不夸大为常规按钮缺陷 |
| F7 | 高，质量闸语义实证 | 两评委：一位 approve、一位失败；真实 runReview 输出 all_approved=true、incomplete=true、failed=1 | `review-engine.js:381` 排除失败/unclear 后算全票；`workflow-engine.js:230` 只看 all_approved，不看 incomplete。缺席评委可被当“全票通过”推进 |

通过的控制项 C1：20 个并发 allocate 均不同号；缩水保护生效；删 current 回退；写已删版本返回 VERSION_GONE；最高号删除后重用符合当前真实实现。保护是真实存在的，但其覆盖范围不能泛化到 AI 直接文件写、文件树直写和跨进程操作。

## 静态风险与文档冲突（未当作已复现故障）

1. **双人覆盖/版本可变**：没有 stale-write 比较、协作者身份或不可变版本；见上述持久化表。已有备份降低损失，不会阻止覆盖。
2. **上游回滚**：module-engine 的快照始于启动；Bash 使用时全量 SHA 比对后直接 writeFile 还原，可能覆盖期间其他人的合法编辑，而且未走 per-module 锁（`module-engine.js:372`、`:393`）。这点代码注释已承认窗口，未做真实并发 AI 复现。
3. **本地服务暴露范围**：`server/index.js:548` `server.listen(p)` 没指定 loopback host；`/api/config` 返回完整 provider api_key（`:124`）；路由和 WS 没登录门槛（`server/ws-hub.js`）。实际网络可达性取决于 OS/防火墙，本次未监听端口或探测网络。不能直接用于两人 LAN 共享。
4. **旧文档的“每次写盘自动备份”过强**：README.md:56；Gemini delegated write、external write/edit 直接 fs 写入，未走版本备份（`gemini-cli-runner.js:249`、`external-tools.js:56`、`:65`）。
5. **版本号冲突说明**：`module-engine.js:144` 仍说单调且永不复用；`version-store.js:201` 明确删后复用，C1 已验证。版本号不是长期稳定引用。
6. **README/设计版本滞后**：README 首行 v1.7.6，而 package/VERSION 是 1.8.8；DESIGN_v1.0.md:411–414 仍把业务引擎列作待做，当前已实现；DESIGN_v1.0.md:38 的自动摘要记忆已被 Claude 原生 session 取代（`main-agent.js:1`）。
7. **data_root 配置并未统一使用**：example 允许 data_root；index.js:75 用它创建目录，project-api.js:19/23 固定 `data/projects`；不能据 example 判断自定义数据目录受支持。
8. **作者查找与运行加载不一致**：`module-engine.js:215` 查询 `data/agents/{id}.json` 和项目 `{id}.json`；真实 agent 文件按 name 且全局 `data/global-agents`（`agent-api.js:8`、`:51`，`sub-agent-runner.js:110`），会把 id 当 author。未单独动态复现，程度低于 F1。

## 测试与复现材料

- package.json:7 仅 start/dev/postinstall/setup，没有 test/lint/check 脚本；全仓 `rg --files` 未发现测试文件或测试框架配置。本次没有宣称“原项目测试通过”。
- `node --check <each JS file>`：server、client/js、scripts 共 80 个 JS，全部退出 0。逐文件日志：[syntax-check.json](./syntax-check.json)。这是语法验证，不证明浏览器/API/AI 功能可用。
- `node docs/evidence/writer/probe.cjs`：Node v22.23.2，退出 0。原样复制白名单源码到 `/private/tmp/writer-audit-*` 后在 VM 执行，require 白名单仅 fs/path/crypto 和审查过的业务模块；runner/logger/ws 用 stub，无 http/net/child_process 引入。只写合成 tmp 项目。代码：[probe.cjs](./probe.cjs)；命令结果、source SHA-256、fixture 路径：[probe.log](./probe.log)。
- 最终探针 tmp：`/private/tmp/writer-audit-xtlGgU`。可重新执行，脚本每次新建独立 tmp 根，不复用旧 fixture。未复制 `.env`、真实 config、session 或项目数据。
- 覆盖局限：未安装/运行真实 Express 服务、未用浏览器逐页点击、未调用真实 CLI/付费模型、未测 Windows 环境、未判断文学产出质量、未做全文安全审计。API 探针通过捕获 register 注册的真实 handler 调用，证明 handler 行为，不冒称真实 HTTP E2E。F1/F2/F3 为真实文件逻辑；F4/F5/F7 使用 mock 模型完成信号；F6 使用合成分段产出。
