# story-production-workbench 工作规则

## 前端工作必读：当前目标与历史适用范围

先读 [CURRENT 当前状态](docs/CURRENT.md) 和 [PROJECT 当前前端目标](docs/PROJECT.md#当前前端目标与约束)。讨论写作页和导航地图，再读 [故事地图与专注写作](docs/product-design.md#故事地图与专注写作)；讨论验收，再看 [后续体验验收](docs/delivery.md#前端指导校准与后续体验验收)。本次任务决定是讨论、设计还是施工；具体页面布局和交互与用户确认后再施工。

以下 U1/U2/P3c/P4 等段落记录各历史包的实现与检查命令，不是必须复刻其布局、操作步骤或复用旧编辑器审阅表面的要求。“保存/批准/采用分离”要求事实与权限真实独立，不要求每份稿件依次点击这些按钮。先设计完整创作路径，再核验所需能力；不以后台每个命令都有入口当作体验完成。

产品行为测试及旧验收脚本当前保留。未来变更应将领域不变量与旧UI路径分开：保护性断言保留，旧布局断言按经确认的新体验替换，不能删测换绿。历史计划只能解释当时决定，不赋予本轮施工权限；具体冲突登记在 [delivery](docs/delivery.md#旧验收与历史计划的处理)。

## 统一工作台当前前端路线

正式方向以[PROJECT](docs/PROJECT.md)和[DECISIONS A26](docs/DECISIONS.md#a26-统一工作台与参考软件驱动的前端重建)为准：编剧工作台v1.8.8为主要UI/UX基准，整合短剧生成工作台v2.3.5.4制作功能，保留同一领域核心与现有业务能力。需要核对已有能力、数据保障和相关回归时，按需查[功能接入地图](docs/product-design.md#统一工作台功能接入地图)和[U1/U2 历史交付与验收](docs/delivery.md#统一工作台-u-施工路线)。它们不是写作页或故事地图的布局指令。旧四空间原型不作为前置。

历史 U0/U1 已完成；U1 当时增加 `/studio` 只读外壳并保留 `/write` 默认入口，当前加载状态以 CURRENT 为准。U2及后续按当前任务授权逐包接入，允许有依据的最小后端增量，不破坏作品/版本/人审/授权语义。不得改写旧工程结论或沿用历史真实调用额度。U路线运行物统一在`tmp/u1/`、`tmp/u2/`等对应父目录，可共享验收在`docs/evidence/u1/`、`docs/evidence/u2/`新结果目录；U0检查放`tmp/u0/`。拟新增脚本须实际实现后登记命令，不把计划里的命令称为已可运行。

## U2 故事地图与独立 AI 草稿验证

原 `/studio` 采用专注写作、按需地图／助手；合同见[故事路线](docs/domain.md#u2-故事路线与独立-ai-草稿)及[SM 验收](docs/delivery.md#u2-故事地图与专注写作验收)。同库 v23 仅增路线、方向、计划／讨论和 AI 来源关联，正文、成员草稿、人审与执行沿原权威。带上旧参考不改变其他路线选稿；单稿生成独立写法，多稿安排先解析所属路线全部可写方向。文件导入直接保存到所选路线；作品文件按原导航登记类型做轻量读取，回收仍作用于整篇普通文字文稿。默认路线恢复旧浏览器输入与未确认原封包，其他路线不能读取；准备和开始分别核对原命令受理状态。

```sh
npm run build:editor
node --test tests/story-*.test.mjs tests/studio-map.test.mjs tests/studio-story-draft.test.mjs tests/studio-creation-compat.test.mjs tests/studio-assistant.test.mjs tests/workspace-navigation.test.mjs
node docs/evidence/u2/story-map-browser.mjs <tmp/u2/sm/内的新短路径目录> [--smoke|--single-only]
node docs/evidence/u2/story-map-scale.mjs <tmp/u2/sm/scale/内的新目录> --current [--fixture=<同一合成规模夹具目录>]
node docs/evidence/u2/story-map-scale.mjs <tmp/u2/sm/scale/内的新目录> --baseline [--fixture=<同一合成规模夹具目录>]
node docs/evidence/u2/story-map-recovery.mjs <本轮完整成功browser结果.json> <tmp/u2/sm/recovery/内的新短路径目录>
```

browser 完整模式从原页面建 B 两集安排，实际受控生成四稿、人工改选后生成三个准确后继并交制作；另验人工稿取回、Unicode 选段、参考分离、原键、unknown／迟到、地图跨路线操作、笔记、文件、回收、明暗窄窗及编辑器状态。部分模式不能代替完整闭环。scale 核 60 集／300 稿／6000 版，沿真实文件树切稿并记录时间／请求／字节／空白帧；baseline 必须有本轮冻结且与脚本登记 Git blob 相同的 `before-source`，不切换 Git 或用改后代码伪造前测。recovery 只收当前源码绑定的完整成功结果；短片为明确标注的零 Episode 服务夹具，连载来自浏览器，分别完全断网／仅 localhost 禁原根和账号目录恢复，独立核所有表、字节与原收据，继续人工保存／人审并拒绝重封装损坏副本。恢复不生成。

全部运行物在 `tmp/u2/sm/`，只用合成账号／执行器和自建宿主、独立 Chrome，结束关闭。Chrome、localhost 与 sandbox-exec 需宿主权限；不读真实账号、不发模型、不重启原服务、不新增体验入口。编辑器 bundle 与完整 LICENSE 一起保全；check 不替代行为、全回归、页面、规模或恢复。真人输入法、原生文件弹窗及真实模型质量仍由用户验收，不能以合成事件代签。

## U1 外壳的复用与验证

`web/vendor/screenwriter-1.8.8/`保存原样CSS及markdown-it；来源与散列见`docs/evidence/u1/reuse.json`，许可声明见该目录`NOTICE.txt`。视觉适配放`web/studio.css`，不修改供体或vendor副本。`studio-api.js`只组合既有读取；不使用`readWritingState`或模型目录刷新。偏好仅保存成员隔离的布局与准确位置，正文不入localStorage。制作对象按导航登记类型识别。

```sh
node --test tests/studio-state.test.mjs tests/studio-api.test.mjs
node docs/evidence/u1/browser.mjs <新的结果目录>
python3 -B docs/evidence/u1/reference-server.py <tmp/u1/内的新运行目录>
node docs/evidence/u1/reference.mjs <上条输出的本机URL> <新的结果目录> <同一运行目录>
node docs/evidence/u1/native.mjs <tmp/u1/内的新私有结果目录> --native [--open]
```

browser使用临时合成Core和独立Chrome，故障注入覆盖慢响应、会话重入与隔离，不调用模型；reference-server只复制已隔离模拟器和原版前端到新目录，不启动供体后端。native须当前授权，读取本机既有作品、正文和运行状态并核对事实/字节不变；截图与明细仅写忽略的`tmp/u1/`，`--open`另在真实Chrome打开已有工作台并保留服务。新增script不授权真实调用、新建作品或将私有明细提交。Chrome宿主权限要求同既有验收；check仅增加三份新客户端模块语法检查。相关回归与smoke依U1合同，不重复无关旧组合压力。

## U2 富文本编辑器局部构建与验收

编辑器源码在 `web/rich-editor.js`、`web/editor-format.js`，本地 Tiptap/ProseMirror 依赖由 `package-lock.json` 锁定。修改这两份源码后运行构建；`web/editor.bundle.js` 与完整 `web/editor.LICENSE.txt` 一起交付，运行不使用 CDN。供体 vendor 不改。下列浏览器验收只用隔离合成作品与内存执行器，运行目录必须是 `tmp/u2/editor/` 下的新目录；Chrome/localhost 需要宿主权限。粘贴及 composition 事件回归不等于真人输入法验收。

```sh
npm run build:editor
node --test tests/editor-format.test.mjs tests/studio-editor.test.mjs tests/writing-client.test.mjs
node docs/evidence/u2/editor-browser.mjs <tmp/u2/editor/内的新结果目录>
node docs/evidence/u2/reader-layout-browser.mjs <tmp/u2/editor/内的新短路径目录>
node --test tests/document-files.test.mjs tests/document-files-client.test.mjs
node docs/evidence/u2/file-conversion.mjs <tmp/u2/editor/内的新结果目录>
node docs/evidence/u2/file-browser.mjs <tmp/u2/内的新短路径结果目录>
```

`reader-layout-browser` 在隔离的合成作品中从原 `/studio` 的项目文件打开连续性检查和创作简报，验证暗色下保存版本的可见正文。它按实际阅读容器覆盖 1554 和 2048 px，另测 390 px 窄窗，记录逐行字数和截图。夹具用原应用保存中文稿和创作安排，全程不启动生成。

文件转换源码在 `web/document-files*.js`，同样纳入 `build:editor`。`file-conversion` 检查合成 OOXML 与独立构造的 Word 结构，`file-browser` 实际选择合成文件、取消/确认导入和下载准确草稿/历史版本；只用临时库与内存执行器。短路径用于 macOS Unix socket 长度限制，仍全部位于仓库 `tmp/u2/`。自动测试结束关闭自建服务和 Chrome，不新增持久体验包、预览入口或启动器；用户统一从原工作台验收。`check` 增查三个转换模块语法，仍不代替构建和浏览器验证。

## U2 编剧与双模式助手的验证

本机权限现按[持续会话合同](docs/domain.md#u2-本机持续会话与操作权限)执行：可信会话无固定到期，人工人审不领取短期批准凭据；明确生成冻结本次范围和额度，不因成员有权限就允许Agent自行消费。`setMemberPermissions`只由受信宿主维护，撤销持久保存，不能暴露为HTTP/Agent工具。旧期限/重入证据保留历史结论，当前持续会话gate取代原定时踢出要求。 原`browser/lifecycle`及其他历史验收器的固定到期专项不是当前持续会话gate，复验本次权限改动使用`session-permissions.mjs`，不把旧定时踢出预期强加给新模型。

U2在同一`/studio`外壳接入人工编辑、版本、人审和原受控写作；上节U1只读说明是原交付边界。共享缓冲/原请求身份在`web/writing-client.js`，新视图在`studio-editor.js`和`studio-assistant.js`。连续讨论由`src/discussion.mjs`、`discussion-service.mjs`、`discussion-codex.mjs`提供；同项目SQLite v19保存成员私有的线程、全文、准确参考及冻结配置，不能修改文稿或人审。无第二作品库，原生缓存不进备份；未知请求只核对，不重发。

```sh
node --test tests/discussion.test.mjs tests/discussion-service.test.mjs tests/discussion-codex.test.mjs
node --test tests/studio-*.test.mjs tests/writing-client.test.mjs
node docs/evidence/u2/browser.mjs <新的结果目录>
node docs/evidence/u2/lifecycle.mjs <新的结果目录>
node docs/evidence/u2/recovery.mjs <当前成功browser或qualification结果.json> <新的结果目录>
node docs/evidence/u2/qualification.mjs --synthetic --out=<新的结果目录>
node docs/evidence/u2/catalog.mjs <新的结果目录>
node docs/evidence/u2/native-entry.mjs <tmp/u2/内的新私有结果目录> --native
node docs/evidence/u2/ux-preview.mjs <tmp/u2/ux-rebuild/preview/内的新目录> [--baseline]
node docs/evidence/u2/ux-browser.mjs <tmp/u2/ux-rebuild/内的新结果目录>
node docs/evidence/u2/ux-visual.mjs <tmp/u2/ux-rebuild/内的新结果目录>
node --test tests/revision-names.test.mjs tests/studio-editor.test.mjs
node --test tests/session-reentry.test.mjs tests/session-permissions-media.test.mjs
node docs/evidence/u2/session-permissions.mjs <tmp/u2/内的新结果目录>
npm run studio:start
```

browser/lifecycle/qualification的synthetic模式使用当前本机账号缓存及合成执行器，无联网目录刷新或推理，不证明实际模型资格。recovery接受当前成功browser或qualification结果，按来源分别核对讨论轮数和配置；在禁原库、禁私有配置/账号及原生缓存下分别完全断网及仅localhost恢复并继续人工编辑/人审。资格脚本的合成预演只能证明恢复衔接，不能关闭真实gate。全部运行物归`tmp/u2/`；公开证据只放明确合成内容。Chrome与sandbox-exec宿主条件同原验收，不能跳gate。

用户已取消由Agent自动执行五次真实讨论/写作的方案，改由本人在新版工作台验收；`qualification --real` 在创建运行目录/账本或外部交互之前拒绝。工程完成与真人/真实资格分别记录，未经真人测试保持pending，不代发调用以取得PASS。catalog只调用initialize/model/list，但Agent运行仍须当前真实账号联网目录读取许可；此前自动审批拒绝不由命令登记解除。旧AR/CFG额度不沿用。

UX重构的版本名由同库v20 `revision_names`持久保存，人工改名不修改Revision身份、正文或人审；跨稿来源名称也从准确引用投影。`ux-preview/ux-browser/ux-visual`仅用内存合成账号与执行器，不读真实账号缓存；分别提供丰富样例、交互gate及明暗主题/运行状态补拍，不能关闭真人或真实资格。`--baseline`须事先有本轮冻结的`tmp/u2/ux-rebuild/before-source/`，不会修改或切换Git。运行物集中在`tmp/u2/ux-rebuild/`，可共享合成证据在`docs/evidence/u2/ux-20261025/`。旧验收共用`ui-actions.mjs`操作新版命名与助手面板；源码绑定须包含该脚本。

`打开统一工作台.command` / `studio:start` 只选择`/studio`，原`开始写作.command`仍进入`/write`；默认入口切换须单独明确授权。native-entry须本轮明确的本机交付准备授权，先检查无活跃任务，停旧宿主，为每个原作品创建并还原核验备份，再启动当前代码，只查看新旧作品选择页。v20核验原事实/字节保全和完整合法的名称元数据。它不打开文稿、不刷新账号目录、不发起模型；私有截图/详情留`tmp/u2/`，正式备份留`workspace-data/backups/`，公开只保存聚合结果。失败不覆盖备份或自动重跑未知副作用。

## 日常交互对齐的联合验收

`discussion`的可选replyReference沿原JSON快照形成v2，旧请求/v1、原键与独立备份语义保留；引用不能跨成员/作品/Branch/对象/线程或引用未完成、未来轮次。回归在原讨论三套测试，备份独立核原回复全文/hash。制作新选稿用现有只读目录的currentHead投影，不改冻结方案；常见集标题识别保留原文字节与码点。新 request v3、generation/conversion v2 冻结新语法；旧版本恢复及续办保留旧语法，`tests/production-legacy.test.mjs`使用实际旧模块产生的合成快照。改此分支须复验P3c人工/生成原页与恢复及相关P4组合，不用新版解析重解释历史。候选缩略复用准确bytes及原人审，不生成或自动选用。

```sh
node docs/evidence/u2/interaction-alignment-browser.mjs <tmp/u2/i31/下的新短路径目录> [--navigation-only|--help-only]
node docs/evidence/u2/recovery.mjs <本轮成功联合results.json> <tmp/u2/i31/下的新恢复目录>
```

联合脚本只用内存合成账号/固定合成回复、隔离Core、原页面、合成笔记目录和PNG；显式登记的上游fixture API准备不算UI创建。正常模式实际创建短片/连载作品（连载先建第1集）；两集制作由显式标注的上游fixture接入，验证回复工具、笔记落点、留版、检查处理返回、改选准确新稿、制作保存、候选查看/本次选用和旧入口；navigation-only仅跑原同页往返回归，不能作为整体验收。结果绑定当前源码与脚本，关闭自建Chrome和宿主；不读原账号、真实Key、不调用模型/供应商或重启原服务。原生窗口/IME、参考confirm及真实转换修复成功链仍未验。恢复显式接收u2-interaction-browser/v1，核2作品各2线程/3轮与至少一条准确回复引用，沿既有断网/仅localhost四场景，不用新schema伪装旧证据。studio-notes经editor.bundle交付，修改后同样运行build:editor并保全LICENSE。

`--help-only`仅验顶栏操作说明、手动/自动两版、滚动/键盘/关闭、草稿/讨论输入/制作缓冲保全、暗色390px及帮助资源缺失时原编辑继续，不是完整A/B/C或恢复gate。正文单一来源在`web/studio-help.js`，只做本地DOM呈现，无业务API/配置/模型接缝；宿主仅登记它的静态资源。说明打开不调用guard/flush或导航，关闭不替换原工作区；不为说明新增教程状态。check包含该模块语法，仍须实际页面验证。

## U2 文稿回收站与切稿性能

前端设计与实现须同时考虑普通创作者看得懂、操作顺畅；代码可运行、数据安全和测试要求保持不变。`notice-layout-browser` 使用合成作品/故障，逐帧核区域坐标、选区/焦点/滚动及错误重试，关闭自建资源，不调用真实模型。

文稿标题旁“移到回收站”与项目文件区“回收站”只处理普通文字文稿，保留全部身份、正文、草稿、版本与引用，无永久删除。原同库事件/收据保存生命周期，确认以完整相关状态做事务内核对；活动/未知生成拒绝移入，恢复不复活旧授权。原计划引用回收稿时须明确恢复，不能补建同名空壳。正常导航按轻量状态过滤，准确旧链接仍可读。

```sh
node --test tests/document-trash.test.mjs tests/studio-trash.test.mjs tests/studio-state.test.mjs tests/studio-api.test.mjs tests/studio-editor.test.mjs tests/studio-assistant.test.mjs
node docs/evidence/u2/trash-browser.mjs <tmp/u2/内的新短路径目录>
node docs/evidence/u2/document-trash-recovery.mjs <tmp/u2/内的新短路径目录>
node docs/evidence/u2/navigation-browser.mjs <tmp/u2/内的新短路径目录> [--baseline]
node docs/evidence/u2/notice-layout-browser.mjs <tmp/u2/内的新短路径目录> [--baseline]
```

两个浏览器脚本只建合成作品和内存账号，不生成、不读真实账号。回收站检查取消/确认、计划关联、恢复、预览后新增草稿冲突、原键核对与旧链接只读；恢复脚本在禁原根和私有配置的完全断网/仅localhost环境中核全部事实与正文，再继续恢复、编辑和回收；不会生成。导航按原侧栏点击测时，保留API延迟与请求数量、树/正文空白帧，并验证快速连点、保存、输入法组合事件及失败重试。基线须在改前代码运行，不以改后结果伪造前测；合成IME事件不替代真人输入法验收。自建服务与独立Chrome结束关闭，不新建体验入口。新增两个模块语法已纳入check。

## U2 创作笔记验证

笔记通过同一受信宿主读取用户明确绑定的“工作台笔记”目录，仅访问成员关联文件；不扫描私人 Vault、不自动迁移原型笔记、不发起模型或把笔记自动加入材料。当前正文只有 Markdown 文件，本机私有元数据和未确认输入缓冲不构成第二份正文权威。按项目与随手灵感分目录，保存前核对外部修改；不承诺双端实时协作。测试新建文件仅在仓库 `tmp/u2/notes/`，用完关闭测试宿主与独立 Chrome，不提供持久测试入口。

```sh
node --test tests/notes.test.mjs tests/note-source.test.mjs tests/workspace-notes.test.mjs
node docs/evidence/u2/notes-browser.mjs <tmp/u2/notes/内的新结果目录>
```

`notes-browser` 使用内存合成账号、持久合成讨论及独立合成 Vault，目录选择返回值在该自动测试中注入取消/失败/合成路径；不能据此宣称原生系统弹窗、真人输入法或实际 Obsidian 应用已验收。原生弹窗与真人体验另记结果。`check` 包含笔记模块语法检查，仍不是 lint 或行为验证。相关编辑/助手/权限与轻量核心 smoke 按本次改动选择，不重复无关历史压力。

## P2j 准确材料与人工来源

新写作请求显式 `writing-request/v2` / `context-request/v2`，材料分别核当前采用、探索 head 和固定旧稿；旧请求原解释不变。空白目标沿 `delegate-empty/v1` 局部委派，完整准备意图先按原键记录；部分失败先核对，不自动改键/改配置或复活撤权。人工来源在同库 v21 草稿/冲突中与正文共用 CAS，最终仍落原 Revision.inputs；旧客户端省略字段保留继承/已确认选择。来源及独立备份闭包在 `src/writing-sources.mjs`，不改供体。

```sh
node --test tests/writing-materials.test.mjs tests/draft-sources.test.mjs tests/writing-sources-reliability.test.mjs
node docs/evidence/p2j/browser.mjs <tmp/u2/p2j/内的新短路径结果目录>
node docs/evidence/p2j/recovery.mjs <本轮成功browser结果.json> <tmp/u2/p2j/内的新短路径结果目录>
```

browser只建合成作品、用内存账号和受控合成执行器，在原 `/studio` 验证双形态来源选择/同文改源/准确来稿/人审和重开；recovery按源码绑定，在禁原库/私有配置/账号缓存及完全断网、仅localhost下核全部事实/字节并继续人工留版/人审。不真实调用，不启动原用户服务；结果与截图留忽略目录，公开证据仅明确合成内容。自建宿主与Chrome均关闭；不另提供体验入口。check增查来源模块语法，仍不代替行为/迁移/恢复 gate。

## P2k/l 创作安排与有界连续写作

原 `/studio` 助手内“本次创作”组织已有依据、可选集、已有稿复用和交付终点；明确选取的想法/讨论/笔记先预览再保存为原文稿。v22同库保存不可变计划、准确选用、交接、原执行关联与问题记录，正文仍在Revision，执行仍用原Run/WorkItem/Attempt。一次明确生成冻结计划版本、模型和共享总调用上限；自动选用不是人工批准/采用。另写及接手只处理实际后继，unknown先核对。宿主显式启动才恢复仍有效的授权，备份恢复自身不生成。

```sh
node --test tests/creation-plan.test.mjs tests/creation-service.test.mjs tests/creation-coordinator.test.mjs tests/studio-creation.test.mjs
node docs/evidence/p2k/browser.mjs <tmp/u2/p2k/内的新短路径结果目录> [--manual]
node docs/evidence/p2k/recovery.mjs <本轮成功continuous-creation结果.json> <tmp/u2/p2k/内的新短路径结果目录>
```

browser只用合成初始作品、内存账号及受控执行器，在原页面组织目标、生成/接手/另写再委派/重开，不预搭目标图。manual只证明人工链，不代替连续执行恢复。recovery核源绑定，在禁原库、私有配置与账号缓存、完全断网或仅localhost四场景核所有事实/字节后继续人工保存/挂稿/人审；不会自动生成。Chrome/localhost和sandbox-exec须宿主权限，自建资源结束关闭；运行物全在忽略目录。check新增创作模块及页面语法，不代替行为、并发、迁移或恢复。

## P2m 上下文、连续性与编剧交接验证

“生成有来源摘要、人物时间与伏笔资料，检查并局部返修后复查”沿原创作安排显式选择。`creation-sequence`只组织同库文稿/关系，`creation-text`校验准确码点引文、结构化检查与局部补丁；原Run/Attempt保留原返回，显式Candidate v2关联确定性可读Revision及散列，旧Candidate不重解释。摘要/片段只在v3计划许可内实际执行，目标完整起点、原文/摘要双引用、共享调用和真实撤权守卫保留。机器复查不签人审；未解决问题和额度/上下文阻断诚实交回。

```sh
node --test tests/creation-text.test.mjs tests/creation-continuity.test.mjs tests/screenplay-output.test.mjs
node docs/evidence/p2m/browser.mjs <tmp/u2/p2m/内的新短路径目录> [--auto-only|--partial-organize|--partial-attach]
node docs/evidence/p2m/recovery.mjs <本轮成功完整M浏览器结果.json> <tmp/u2/p2m/内的新短路径目录>
node docs/evidence/p2m/audit-browser.mjs <tmp/u2/p2m/内的新短路径目录>
node docs/evidence/p2m/audit-recovery.mjs <tmp/u2/p2m/内的新短路径目录>
node docs/evidence/p2m/feedback-browser.mjs <tmp/u2/p2m/内的新短路径目录>
```

默认browser验证完整合成自动/人工改事实后再委派、实际来源回查与问题处理；auto-only只证明自动子链，两个partial模式分别注入组织/另写挂稿普通部分失败，不能冒充完整M恢复。受控执行器从实际snapshot构造返回，所有摘要、资料、检查、返修和复查真实占原共享额度。recovery独立核原始返回、可读稿、原文/摘要/片段、非空问题/处理/复查及交接查询，禁原根、私有配置和账号缓存，分别完全断网/仅localhost；恢复本身不生成。新增素材及源关系负例不借生产realizer作为独立oracle。脚本仅合成内容，自建宿主与Chrome结束关闭；不触发真实模型/付费媒体或原库，不新增体验入口。

`audit-browser`仅复验生成后部分挂稿续办、并发改选、affected主按钮重委派及新旧额度显示；`audit-recovery`将生成后部分失败、空/非空前任CAS、新池首/末调用在途分别完全断网和仅localhost恢复，独立核冻结前任/方向/控制范围并拒绝三类损坏。两者仍只用合成作品/执行器，不替代完整M链或真人资格，自建资源结束关闭。

`feedback-browser`只用合成短片复刻真人反馈：保存安排但未开始、清楚的开始/确认/取消、提交中禁重复、开始前普通错误及原键续办、完整7步受控生成与准确正文阅读、过程资料折叠及同名人工稿保全；不代替真实模型试写。失败运行保留，自建服务与Chrome结束关闭。

`readScreenplayOutput`/`readScreenplaySource`是原应用内只读投影，按准确绑定读取原文、冻结范围、输入与独立人审；限定源闭包和码点范围，不建立交接库或授予制作权。旧绑定/旧范围在换稿、改名和重组织后保持可读。check仅增加四个当前模块语法，不替代行为/迁移/故障/浏览器与恢复；工程与真人质量分别判断。

## P3c 剧本到镜头与声音的交接验证

制作页沿原 `/studio`，以参考工作台的场次/镜头清单、展开编辑和来源查看组织操作。`production-draft`仅做明确标注的本地整理及独立覆盖检查，不调用模型；人工保存稿与当前获准自动成果均按准确版本/码点范围输入。`production-service`登记原Shot、AV、Revision及独立人审，来源称呼/别名是本稿映射，不隐式改写共享人物资料。新增类型关系复用同库v22不可变请求日志，无第二正文/任务库。

```sh
node --test tests/production-draft.test.mjs tests/production-service.test.mjs tests/studio-production.test.mjs
node docs/evidence/p3c/browser.mjs <tmp/u2/p3c/内的新短路径目录>
node docs/evidence/p3c/recovery.mjs <本轮成功browser结果.json> <tmp/u2/p3c/内的新短路径目录>
node --test tests/production-model.test.mjs tests/production-generation.test.mjs tests/studio-production-generation.test.mjs
node docs/evidence/p3c/generation-browser.mjs <tmp/u2/p3c/内的新短路径目录>
node docs/evidence/p3c/generation-recovery.mjs <本轮成功generation-browser结果.json> <tmp/u2/p3c/内的新短路径目录>
node --test tests/native-entry-preflight.test.mjs
node docs/evidence/p3c/native-entry.mjs <tmp/u2/p3c/内的新私有目录> --native [--open] [--no-backup]
```

browser使用合成零Episode短片和两集剧本、内存账号及原受控执行器的合成返回，从真实页面验证选稿/片段、自动成果、本地整理、镜头/声音、检查改编、局部修改、历史、人审、重复/丢回执/部分失败后重开与布局。只写隔离目录，原用户服务与作品不动，不读取真实账号或调用模型。recovery按成功浏览器的源码绑定备份全部事实和字节，在操作系统禁原根、私有配置及账号缓存下分别完全断网/仅localhost恢复，再继续局部修改和独立人审；恢复不续发模型。Chrome/localhost与sandbox-exec使用宿主条件，自建资源结束关闭，无持久测试入口或验收包。工程与真人创作质量分开，不能以合成通过替代真人体验。

智能转换沿`production-generation`组合原创作安排和执行链，`production-model`校验真实返回并产生可读Candidate v2，受信协调器自动登记原Shot/AV。普通制作页只读状态；模型配置仅用户明确进入设置时沿原配置机制读取，原catalog可能初始化并联网读取目录，不能称为离线缓存。Agent验收仍只注入内存合成runtime。`generation-browser`使用普通叙述短片与两集受控合成剧本，核无页面自动保存、原键、局部重做、拒绝坏输出、停止迟到、人工缓冲、人审和共享额度；`generation-recovery`独立核模型原始返回/可读稿/准确源/方案及停止事实，在断网和仅localhost四场景继续人工修改、人审，不启动模型。

`native-entry`只限当前明确的原入口交付授权：只读预检活动/未知执行与每份旧授权的实际恢复路径。允许在任何恢复写入前由回收状态阻断，或冻结范围的全部目标已有同授权准确自动成果、当前定义一致，且真实协调器在只读能力端口中确认不调用执行器、不产生新写入；问题同步只允许成员与完整命令指纹均匹配的已有回执重放。不能凭界面“完成”、撤权或额度耗尽放行；任何未完成、来源/定义不一致、缺少/冲突回执、未能证明无副作用的恢复路径仍停止交付。生产转换回调、媒体恢复尚未单独核定的原生任务保持阻断，不以空回调冒充无写入。配套合成测试覆盖完成后的问题同步、额度耗尽/撤权及活动/未知状态，不改变业务恢复、授权或成果。通过原启动器停止空闲旧宿主，为每个原作品备份并还原核对，在原端口启动当前后端，仅查看作品选择页、空生成记录及本地操作说明两版。原业务事实、正文与私有配置必须相同；结果和截图仅留忽略目录。`--open`通过原入口在真实Chrome重新进入，不打开正文或刷新模型目录。未知启动/停止结果不自动重试；不得用该脚本另获真实调用或改写旧授权。 用户本轮明确要求不备份/不还原时才使用`--no-backup`，跳过全部备份与还原，仍核活动任务、恢复写入、原事实/正文/配置和原端口，并核备份目录未新增；2026-10-29按该明确授权完成原入口交付，未使用`--open`。

P3c的`createShot.productionOrigin`只允许同成员已受理的准确请求/镜头在来源后来改名或重新组织后续办，仍使用原冻结范围与旧字节；普通Shot原守卫不变，撤销编辑权仍阻断。涉及此来源分支、请求CAS/幂等和独立备份的修改，须复验相关Shot/AV/创建计划/权限与备份负例。声音需求显式绑定cue，拆镜不能按名称猜测；已受理保存的停止使用同库类型记录，保全部分结果。新请求捕获原AV head，冲突后另建AV而不覆盖外部修改；停止、原键及冻结head纳入浏览器/备份复验。`check`包含七个生产模块的语法检查，不能代替上述行为gate。P4当前新输入资格尚未接通时继续明确阻断真实生产，不删旧采用守卫。

## P4 媒体制作与统一素材审阅验证

原 `/studio` 的影视制作和素材页通过 `studio-media` 接入同一媒体应用，按准确方案/镜头或分集批次准备、执行、导入、比较、选用和独立人审。`media-input` 的显式新模式只在原同库不可变请求表登记准确范围、分组、停止和本次选用；原 Run/WorkItem/Attempt、控制与内容库不变。旧请求仍按原采用合同解释。自动选用不写人的 ReviewDecision/Selection；图像、视频、人声、本地 PNG/非人声 PCM WAV 和受信复用共用准确输入与来源校验。

`media-service` 由原应用和宿主装配，普通读取不派发、不读取密钥或联网。宿主默认没有真实供应商能力，也不启动旧合成媒体轮询器。实际启动可按受信宿主显式配置启用现有 OpenAI/Wan/Qwen 适配；网页不能注入执行器、URL 或密钥。OpenAI 配置和合成 transport 测试不证明真实调用、账户/API 赠额或供应商资格。Agent 不因本地启动或代码中存在开关就获得凭据读取、外发作品或付费调用许可。

```sh
node --test tests/media-input.test.mjs tests/media-input-modalities.test.mjs tests/media-input-groups.test.mjs
node --test tests/media-runtime.test.mjs tests/media-service.test.mjs tests/media-host.test.mjs tests/studio-media.test.mjs tests/studio-media-recovery.test.mjs
node --test tests/openai-image-config.test.mjs tests/openai-image-adapter.test.mjs tests/image-adapter.test.mjs
node --test tests/media-evidence-oracle.test.mjs
node docs/evidence/p4-media/browser.mjs <tmp/u2/p4-media/内的新短路径目录>
node docs/evidence/p4-media/recovery.mjs <本轮成功browser结果.json> <tmp/u2/p4-media/内的新兄弟目录>
```

browser 只用合成短片/两集作品、内存写作账号和注入的合成媒体供应商；生成及导入均检查实际 PNG/MP4/WAV 字节，不能冒充创作质量或真实云端资格。原 `/studio` 验证原键、关页后台执行、候选比较、独立人审、文件选择/取消/追加、失败续办、停止迟到、明暗主题与窄窗布局。输入法和原生文件弹窗仍须真人体验，CDP 选择合成文件不代签。运行结束关闭自建宿主与 Chrome，不新增持久测试入口。

recovery 要求成功且当前源码绑定的完整 browser 结果；恢复目录与源运行目录分开。独立 oracle 从原表和字节重建关系，不调用生产校验器充当真值；损坏副本重算外层封装后再核语义拒绝。短片/连载分别在操作系统禁原根、私有配置及账号目录、完全断网或仅 localhost 的四场景核全部事实/字节，再继续人工选用和独立人审；禁用媒体 runtime，恢复自身不续发。运行物留忽略的 `tmp/u2/p4-media/`，公开证据只保留明确合成内容。涉及新输入、原授权领取、CAS 或备份的改动须复验对应旧模式、并发/故障及恢复，不把单元通过当组合交付。

## R2 素材语义与有限装配验证

六类已支持素材的解释由所属领域声明端口，`material-reader`组合准确来源、当前head/Selection、审阅与用途；AV/素材/导航/EditPlan读取共用。`material-sources`、`media-dispatch`、`revision-guards`只做受信固定装配，缺装/重复失败关闭。共享读取不授予生产权，媒体任务选用仍明确未支持，旧写入、人审及独立备份守卫保留。

```sh
node --test tests/material-semantics.test.mjs
node docs/evidence/r2/browser.mjs <tmp/u2/r2/内的新结果目录>
node docs/evidence/r2/playback.mjs <tmp/u2/r2/内的新结果目录>
node docs/evidence/r2/recovery.mjs <tmp/u2/r2/内的新结果目录>
```

上述脚本仅合成作品/fake媒体及必要真实文件字节，浏览器使用原页面，恢复禁原根/账号缓存并区分断网和仅localhost。关闭自建宿主及Chrome，无新体验入口、真实调用或原资产改动。源码语法已纳入check；MAT工程结果与整阶段最终组合分别核验。

## AR-01 写作入口与验证

日常入口为根目录 `开始写作.command` / `停止写作.command`，启动既有 Node v22.23.2，动态发现已安装兼容 Codex CLI，Chrome 打开 `/write`；创作者在界面选择主/副账号、实际模型目录及推理档位。持久作品库在忽略的 `workspace-data/library/`；本机成员、启动 socket、账户绑定与客户端状态在 `workspace-data/private/`，备份在 `workspace-data/backups/`。不把这些私有配置或内容提交到 Git。合成验收运行物统一在 `tmp/ar01/`，可共享的脚本、结果及截图在 `docs/evidence/ar01/s0/`～`s4/`，失败记录不覆盖。

```sh
node docs/evidence/ar01/configuration/seal.mjs <新的封箱.json>
node docs/evidence/ar01/configuration/identity-gates.mjs <新的结果目录>
node docs/evidence/ar01/configuration/regression.mjs <新的结果目录>
node docs/evidence/ar01/configuration/recovery.mjs <本轮主账号真实结果.json> <本轮副账号真实结果.json> <新的结果目录>
node docs/evidence/ar01/configuration/real.mjs --real --account=<main或alt> --out=<新的结果目录>
node docs/evidence/ar01/configuration/browser.mjs <新的结果目录> [--native]
node --test tests/writing-configuration.test.mjs
node docs/evidence/ar01/configuration/catalog.mjs <新的结果目录> [--offline]
npm run writing:start
npm run writing:stop
node --test tests/workspace-application.test.mjs tests/project-provisioning.test.mjs tests/workspace-provisioning.test.mjs tests/writer-host.test.mjs tests/creator-bridge.test.mjs tests/controlled-creator.test.mjs tests/writing-service.test.mjs tests/writing-reliability.test.mjs
node --test --test-concurrency=2 tests/*.test.mjs
npm run evidence:ar01 -- <新的结果目录>
node docs/evidence/ar01/s1/mutations.mjs <新的结果目录>
node docs/evidence/ar01/s2/browser.mjs <新的结果目录>
node docs/evidence/ar01/s2/lifecycle.mjs <新的结果目录>
node docs/evidence/ar01/s2/navigation-busy.mjs <有效真实结果.json> <新的结果目录>
node docs/evidence/ar01/s0/real.mjs --real --out=<新的结果.json>
node docs/evidence/ar01/s0/qualification.mjs <本机私有CLI结果.json> <准确项目ID> <新的结果.json>
node docs/evidence/ar01/s3/real.mjs --real --out=<新的结果目录>
node docs/evidence/ar01/s4/recovery.mjs <有效真实结果.json> <新的结果目录>
node docs/evidence/ar01/s4/entry.mjs <有效真实结果.json> <新的结果目录>
node docs/evidence/ar01/s4/seal.mjs <真实结果.json> <本地验收.json> <恢复结果.json> <启动结果.json> <新封箱.json>
```

本轮动态配置证据在 `docs/evidence/ar01/configuration/`。catalog 只读现有认证并在独立运行目录执行 initialize/model/list，可联网刷新模型元数据，不启动推理；browser 默认用临时合成作品及合成执行器，`--native` 通过真实图形入口新增明确合成作品并核对原作品未变，不点击真实写作。real 必须当前明确授权且显式 `--real`，本轮仅主账号 Luna/High 与副账号 6.1-Sol/Medium、总计最多4次/并发1，账本在忽略的 `tmp/ar01/cfg/starts/`，不沿用旧16次许可。新任务授权/policy与交稿 provenance 保存非秘密账号hash、CLI/tool-host hash及档位；旧 `codex-binding.json` 原样保全，不把缺少完整配置的旧准备任务改绑到新选择。普通测试不会自动调用模型，恢复也不续发。

常规测试和 `evidence:ar01` 不启动真实模型，含完整原 UX-01 四专项、UX-02b Chrome 和新界面双形态/生命周期；需已有 Chrome 与宿主隔离器权限。`check` 增加新适配器和界面语法检查，仍不是 lint/build。全套可按并发2运行全部用例，避免合成 ffmpeg 同时竞争触发时限，不跳过用例。

真实探针仅在当前明确账户/模型/材料/次数授权且显式 `--real` 时运行；当前工程额度在私有目录单独累计，不是供应商金额硬封顶。`--resume` 只复用相同产品源码、原协议及已落账候选，不重新调用成功任务；未知结果不得自动重发。常规工作区没有固定工程调用额度，但每次用户点击都沿原合同、准确快照、单次 ProductionAuthorization 和 P2 Run；Agent 不得把启动工作区视为使用用户故事或继续真实写作的授权。恢复校验不启动模型，备份不包含成员/桥凭据或私有启动配置。

## 必须遵循的信息导航

处理任何非平凡任务前，**必须先读取 `docs/PROJECT.md` 和 `docs/CURRENT.md`**，无需用户重复提示。前者是目标与边界，后者是已成立、进行中和待验证状态；不要从旧任务总结或供体README推断当前项目状态。

仅在修改/推翻已有架构、技术选型、产品边界或数据策略，用户追问“为什么这样做/能否换成”，或拟议改动明显偏离已有方案时，再读取 `docs/DECISIONS.md`。其余文档按下面的任务信号读取，不要求每次通读全部文档。

## 权威文档职责与更新

| 文档/目录 | 唯一职责、谁需要读 | 更新条件 |
|---|---|---|
| `README.md` | 面向使用者的稳定入口、可用能力和使用方式 | 实质能力或使用方式稳定改变时；不写日常进度 |
| `AGENTS.md` | Agent约束、导航、目录和命令 | 工作规则、导航或验证命令改变时 |
| `docs/PROJECT.md` | 项目目标、产品范围、核心流程和成立条件 | 目标/范围/核心需求改变时；方向性转向还须记录DECISIONS |
| `docs/CURRENT.md` | 当前实现/验证状态、阻塞、下一步、未决问题Q1～Q9 | 状态实质变化时替换相关内容；不追加开发日记 |
| `docs/product-design.md` | 现行统一工作台体验基线与功能接入地图；保留历史总体设计/原型研究；前端接入工作读 | 产品决定或体验反馈实质改变方案时；目标由PROJECT负责，分包由delivery负责，不自行授权施工 |
| `docs/DECISIONS.md` | 重要长期决策的原因、替代方案和影响 | 新的重要决策或替代旧决策时；保留被取代原因 |
| `docs/audit.md` | 旧快照事实/风险/46项去留及公开供体源码、许可、复用层级比较；选型/抽取/迁移时读 | 新证据或继承评估改变时；不是新产品完成状态 |
| `docs/domain.md` | 对象、数据责任、修订/状态/命令不变量；数据/API/任务工作读 | 业务合同改变时，同时更新相应验收gate |
| `docs/architecture.md` | 模块、存储、执行与Codex适配方案；技术实现时读 | 技术边界或机制改变时；理由由DECISIONS保存 |
| `docs/delivery.md` | P0～P6、UX/AR/U分包依赖与AC01～AC15及对应gate；施工/验收时读 | 拆分、依赖、验收要求改变时；不记录当前进度或重复未决清单 |
| `docs/evidence/` | 可追溯的源码清单、合成fixture、探针及历史运行结果；查证时读 | 有必要的新验证时补证据索引；不将旧日志覆盖成新结果 |

产品语义以PROJECT和domain为准，技术落实由architecture负责，执行验收由delivery负责。审计事实与目标方案必须区分；实现是否完成只看CURRENT及对应目标的有效证据。文档与代码/配置/测试冲突时先核实真实状态；不因历史文档存在更久就推定其正确。

## 仓库边界与风险

- 主目录 `story-production-workbench` 是目标仓。相邻 `workbench-source-lab` 中两个旧工作台是供体，只读取证；不修改其源码、配置、文档、用户数据或Git状态。
- 供体启动、安装、测试甚至部分GET/读取函数可能迁移或改写数据。复现必须使用临时副本/合成数据，并先审查副作用。不能只靠旧 `MOCK_MODE` 阻断费用：审计已证实部分LLM路径绕开它。
- 不因文档中列出P0～P6、供应商适配、迁移或部署方案就认为已获执行授权。当前任务只做用户要求及必要工作；普通实现细节自主决定，真实目标/范围/权限缺口才需询问。
- 付费AI、图像/视频、远端素材上传、发布、用户资产迁移及破坏性清理需相应授权；不删除或原地覆盖旧资产。普通开发不自动授权commit、push、merge、rebase、tag或deploy。
- 凭据不得进入版本控制、文档、导出或共享日志；保留的审计日志只包含合成数据。允许正常读取使用任务所需信息，安全判断以信息去向为准。
- A7整套应用栈仍未冻结；P0a/P0b/P0c/P0d/P1a/P1b/P1c/P1d/P1e局部实现使用固定Node v22.23.2与内置SQLite，提供本地身份、text/v1修订、可信确认及备份恢复合同。P2c另提供本机合成mock持久执行内核；不得扩称为联网认证、媒体装配、真实模型执行或完整应用。新增build/test/lint命令须在本文件登记。

## 回归选择与升级原则

验证范围由本轮修改面、现场故障信号和[delivery](docs/delivery.md)中本包合同共同决定。下节列出的是可用命令及各验收器的执行范围，不是每轮必跑清单；历史工作包曾完成全套组合/压力验收，不自动要求后续普通包重复全部历史验证。

| 场景 | 必须采用的验证范围 |
|---|---|
| 普通工作包 | 本包针对性测试与验收＋与修改面直接相关的既有P0/P1/P2回归＋轻量核心smoke。smoke从现有行为用例选取有界集合，至少覆盖基础身份/项目隔离、不可变修订、事务回滚/幂等、保存/批准/采用分离；记录实际用例与命令，不能以语法检查代替，也不把完整历史组合或高轮次压力包装为smoke |
| 修改面相关的专项重型验证 | 有可靠性风险依据时，针对受影响机制升级并发、故障注入、恢复或压力验证；影响跨模块整体保证时扩大到完整组合。范围与强度须能对应具体风险，不自动连带运行无关历史压力测试 |
| 阶段组合收口 | 按该阶段合同运行完整组合验收；例如P2i仍须满足P2i-02的当前全套、原P0/P1组合及P2各分包故障gate，不能用普通包smoke替代 |

以下情况应评估并升级到相应重型验证，工程依据证据自主选择范围，无需逐项请求确认：

- 直接修改事务、幂等、SQLite/存储、锁或lease、并发控制、路径安全、备份恢复等可靠性核心。
- 出现新的并发、恢复、竞态或低概率故障信号，需要定序复现、故障注入或压力验证确认修复。
- schema或核心架构发生足以影响既有整体保证的重大变化。
- 本包针对性测试、相关回归或smoke出现异常，需要扩大验证范围。

P0针对既有SQLite/sidecar竞态建立的100轮压力验证保留，但不再是普通包默认必跑项；是否重跑由相关改动、故障信号或明确组合合同决定。不采用“每N个包跑一次”的固定周期。验证选择及升级依据在本包既有证据或最终说明中交代，未运行的重型检查不得表述为本轮已通过。

本规则不降低任何已定义的工作包gate，也不更改历史验收结论。当前包合同明确要求的并发、恢复、故障注入、压力或完整组合证据必须执行；例如P2c的双worker/原子领取及恢复gate仍必跑，但不因此自动重跑无关的旧P0 100轮压力。历史包的组合要求保留在其所属验收范围内，不向所有后续包机械继承；调用已有整包验收器时，不为加速而跳过其内部gate。

纯文档/仓库治理修改只运行匹配修改面的文档校验与差异检查；未涉及产品行为时，不要求产品smoke或完整P0/P1压力验收。具体文档校验命令及供体保全边界见下节。

## 验证命令

工作目录为主仓根。P0a/P0b/P0c/P0d/P1a/P1b/P1c/P1d/P1e使用 `.node-version` 指定的Node v22.23.2，无第三方npm依赖，无需安装。P0b的合成伪终端测试另用Python 3标准库，P0d隔离验收另用macOS sandbox-exec。源码在 `src/`，行为测试在 `tests/`，历史/当前证据分别在 `docs/evidence/p0a/`、`docs/evidence/p0b/`、`docs/evidence/p0c/`、`docs/evidence/p0d/`：

```sh
npm test
npm run check
node docs/evidence/p0a/demo.mjs
npm run evidence:p0a
node docs/evidence/p0b/demo.mjs
npm run evidence:p0b
node docs/evidence/p0c/demo.mjs
npm run evidence:p0c
node docs/evidence/p0d/demo.mjs
npm run evidence:p0d
node docs/evidence/p0/reproduce.mjs
node docs/evidence/p0/demo.mjs
npm run evidence:p0
node docs/evidence/p1a/demo.mjs
npm run evidence:p1a
npm run workspace -- <受信数据根> <私有工作区配置.json>
npm run workspace:demo
node docs/evidence/p1b/browser.mjs
npm run evidence:p1b
node docs/evidence/p1c/browser.mjs
npm run evidence:p1c
node docs/evidence/p1d/browser.mjs
npm run evidence:p1d
node docs/evidence/p1e/browser.mjs
npm run evidence:p1e
node docs/evidence/p1f/browser.mjs
npm run evidence:p1f
node docs/evidence/p2a/demo.mjs
npm run evidence:p2a
node --test tests/candidates.test.mjs
node docs/evidence/p2b/demo.mjs
npm run evidence:p2b
node --test tests/execution.test.mjs
node docs/evidence/p2c/demo.mjs
npm run evidence:p2c
node --test tests/control*.test.mjs tests/execution-control.test.mjs tests/codex-*.test.mjs
node docs/evidence/p2f/demo.mjs
npm run evidence:p2f
node docs/evidence/p2e/real.mjs --real
node docs/evidence/p2e/real.mjs --real --cancel
node --test tests/workspace-agent.test.mjs
node --test tests/codex-preparation.test.mjs tests/codex-protocol.test.mjs tests/controlled-runner.test.mjs tests/control-boundaries.test.mjs tests/control.test.mjs tests/execution-control.test.mjs
node docs/evidence/p2g/demo.mjs
npm run evidence:p2g
npm run workspace:agent-demo
node docs/evidence/p2i/demo.mjs
node docs/evidence/p2i/adversarial.mjs
npm run evidence:p2i -- <新的结果目录> [--local]
node --test tests/shots.test.mjs
node docs/evidence/p3a/demo.mjs
npm run evidence:p3a
npm run evidence:p2i -- <同一结果目录> --resume
node docs/evidence/p2i/real.mjs --real [--cancel]
```

`check`仅检查语法，不是lint/build；`evidence:p0a`运行测试、示例及临时副本的四项变异检查，并向stdout输出环境、文件散列、断言数与原始结果。测试只用临时合成SQLite；不会更新已保存证据，后续运行不要覆盖 `docs/evidence/p0a/results.json`。内置SQLite在此Node版本仍有ExperimentalWarning，发行与完整崩溃验证未完成。JSON CLI是受限本机工程入口，不能签发人审批准；独立终端确认宿主与配置边界见 [P0b合同](docs/domain.md#p0b-本地修订与创作者确认合同)。不得将Core的受信confirm配置或review-cli暴露为Codex工具。

`evidence:p0b`运行完整当前测试、源码语法、合成采用/回退示例及八项隔离变异检查，只向stdout输出；不要覆盖已保存的 `docs/evidence/p0b/results.json`。P0a证据保持历史快照，P0b的新结果不重写E13。两种验收器都只访问临时合成项目；不会运行真实AI或媒体任务。

`evidence:p0c`运行全部当前测试、源码语法、bridge导入预演/重放示例和六项隔离变异检查，只向stdout输出。不要覆盖已保存的 `docs/evidence/p0c/results.json`；P0a/P0b保留历史快照。P0c仅处理显式提供的UTF-8合成文字，不扫描供体/真实资产目录，不运行旧系统或接入AI/媒体；详见 [P0c合同](docs/domain.md#p0c-本地解析与导入合同)。导入不会签发批准、改变采用，也不提供P0d备份恢复。

`evidence:p0d`执行全套回归、语法检查、操作系统隔离恢复示例及八项临时副本变异，只输出stdout；不要覆盖已保存的 `docs/evidence/p0d/results.json`。P0d验收需macOS `/usr/bin/sandbox-exec`，其profile禁网络并禁读原合成内容根；若外层Agent沙箱不允许嵌套sandbox_apply，需在允许启动该隔离器的宿主环境运行相同命令，不删除或跳过隔离gate、不据此修改产品。旧E13～E15证据保持历史快照。备份API/CLI仅为本机工程入口，详见 [P0d合同](docs/domain.md#p0d-一致性备份与新目录恢复合同)，不能用于迁移真实资产或接入后续媒体服务。

`evidence:p0`是P0a～P0d组合验收：100轮原20进程重放/20进程分配、20轮sidecar定序/安全回归、10轮全套测试、3轮组合恢复、四个现有分包验收器及4项新增隔离变异；只输出stdout，进度到stderr。需要与P0d相同的宿主隔离器权限，不跳过sandbox-exec。`p0/reproduce.mjs`只在临时git archive副本复现`3e2dae0`旧竞态，3轮真实SQLite定序关闭及最多100轮原并发测试，仅增加CLI/断言诊断；不切换主仓、不改供体。`p0/demo.mjs`以同一合成项目串联导入/竞争/备份及禁原根禁网络恢复。新证据在 `docs/evidence/p0/`；不要覆盖已保存的 `before.json`、`results.json`，后续运行保留独立结果，E13～E16不改写。

`evidence:p1a`运行全部当前测试、源码/测试/验收脚本语法、零集短片及60集合成连载的OS隔离恢复和8项临时副本变异，只向stdout输出。需要与P0d相同的sandbox-exec宿主权限。新增合同/脚本在 `src/creation.mjs`、`tests/creation.test.mjs` 和 `docs/evidence/p1a/`；不要覆盖已保存的 `results.json`、`p0-regression.json`。`p0-regression.json`是本轮相同源码的P0组合复验，旧E13～E17保持历史快照。P1a不含工作区UI、联网认证或AI；人工编辑只使用经验证的P0成员会话，不将会话签发/宿主配置暴露为Codex工具。

P1b工作区代码在 `src/workspace.mjs`、`src/workspace-cli.mjs` 与 `web/`，通过既有Core读写，无新数据库或npm依赖。`workspace`只监听本机127.0.0.1，私有配置确定成员及已有作品/工作线；不暴露任意命令、文件路径或作者参数。启动URL含临时访问密钥，不保存到证据、文档或版本控制。`workspace:demo`只建临时合成数据，停止后保留供再次进入；不是迁移真实资产。

`evidence:p1b`包含当前全套、真实Chrome双作品闭环、异常关闭/服务重启、UI写入后的OS禁原根/禁网络恢复、P1a验收器及7项临时副本变异。Chrome默认使用 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，可由 `WORKBENCH_CHROME` 指定已有可执行文件；使用独立临时浏览器配置，不访问用户日常浏览器数据。需要与P0d相同的宿主隔离器权限；不因临时环境不能启动Chrome或sandbox-exec而改产品或跳过gate。`node docs/evidence/p1b/browser.mjs [新的截图目录]`可保存浏览器截图；不覆盖已有截图。证据在 `docs/evidence/p1b/`，后续复验不覆盖已保存的results/p0-regression或截图。P1b只验证单人成员和固定工作线，不宣称完整UI定稿、联网认证、真人使用或P1d/P1e完成。

P1c作品组织/连续阅读查询在 `src/organization.mjs`，无新schema。`evidence:p1c`运行全套、语法、真实Chrome零集短片/多集组织与阅读闭环、重启及OS禁原根禁网络恢复，嵌套P1b（含P1a）验收及7项P1c隔离变异。环境权限要求同P1b。`node docs/evidence/p1c/browser.mjs [新的截图目录]`可保存新截图；结果在 `docs/evidence/p1c/`，不要覆盖已保存results/p0-regression/截图，后续复验只输出stdout或用新结果路径。P1c不引入主剧本选择、候选混排、批量重排、P1d/P1e或AI；组织跨分支共享，阅读仅消费明确正式修订。

P1d工作草稿/文档新写法在 `src/drafts.mjs`，schema v5使用同库可更新草稿与准确历史来源；工作区自动保存不创建Revision，显式保存版本及正式采用分离。`evidence:p1d`运行当前全套、语法、真实Chrome短片/连载自动保存/留存/分叉/采用、正常关页/强退重开、三种丢响应重试、OS禁原根禁网络恢复、嵌套P1c（含P1b/P1a）及9项隔离变异。权限要求同P1c；`node docs/evidence/p1d/browser.mjs [新的截图目录]`保存新截图。新证据在 `docs/evidence/p1d/`，不覆盖已保存results/initial-validation/p0-regression或截图。草稿恢复仅保证服务已确认持久化的文本，未确认输入需自行保留；不宣称P1e、多设备、复杂合并或P2完成。

P1e协作合同在 `src/collaboration.mjs`、`tests/collaboration.test.mjs` 和 `docs/evidence/p1e/`。schema v6按成员隔离草稿，保存不可变冲突正文；启动器为每个已配置成员发放独立访问链接，多人动作许可必须显式配置。不得把本机凭据交付说成远程实名认证，不将成员/会话签发暴露为浏览器或Codex工具。成员数量没有两槽或五人上限；最终角色/采用权/会签制度仍未冻结。

`evidence:p1e`运行当前全套、语法、三独立Chrome配置的短片/连载协作、第三成员后加入、冲突全文取回/人工分叉、关页及强退/宿主重启、OS禁原根禁网络恢复，嵌套P1d（含P1c/P1b/P1a）及11项P1e隔离变异；接口另验证7成员、只读许可、跨成员确认拒绝和v5带正文升级。权限要求同P1d。`node docs/evidence/p1e/browser.mjs [新的截图目录]`保存新截图；后续不要覆盖已保存results/initial-validation/p0-regression/截图。冲突响应已确认保留的正文纳入恢复；未送达输入、自动合并、远程访问、真人长期协作或P2不在本轮验收结论内。

P1f为P1a～P1e组合收口，脚本在 `docs/evidence/p1f/`。`evidence:p1f`运行真实Chrome零Episode短片/三Episode连载、三成员冲突与历史分叉、正常关页/浏览器及权威服务进程强退重启、OS禁原根禁网络恢复、恢复服务在禁原根/仅localhost网络下继续草稿/保存/明确批准采用，并嵌套完整P1e（含P1d/P1c/P1b/P1a）及原P0组合验收。权限要求同P1e，不跳过任何gate；`node docs/evidence/p1f/browser.mjs [新的截图目录]`可单独运行组合路径。只用临时合成数据和独立Chrome配置；不覆盖已保存的失败记录、results或截图，后续复验使用新路径或stdout。不把工程收口解释为真人长期使用、最终治理制度、远程登录或P2完成。

P2a上下文合同在 `src/context.mjs`、`tests/context.test.mjs` 与 `docs/evidence/p2a/`。schema v7仅新增不可变ContextSnapshot表；Core `createContextSnapshot`及三个查询沿唯一命令/事实源，旧v1～v6保全升级。输入仅取显式选择的准确Document/Revision，可选Episode过滤；不默认读取私有草稿或以head替换采用。合同/覆盖只接受明确标识的合成fixture，快照历史不构成当前执行许可，不暴露为真实授权入口。

`evidence:p2a`执行当前全套、源码/测试/新脚本语法、零Episode短片及60集局部范围的OS禁原根禁网络恢复、15项临时副本变异。权限要求同P0d；仅用临时合成资料，不调用模型、不扫描供体。结果只到stdout，进度到stderr；不覆盖 `docs/evidence/p2a/` 已保存的初验、失败或最终结果。P0/P1组合复验使用原 `evidence:p1f`（含P1a～P1e及原P0），输出到新的P2a证据路径；不改旧验收器或历史证据。`check`增查context源码，仍仅语法检查。不得将prepared或rebuild结果当作外部调用、真实委派或采用许可。

P2b受限工具与候选合同在 `src/candidates.mjs`、`tests/candidates.test.mjs` 和 `docs/evidence/p2b/`。schema v8新增不可变候选/冲突记录；受信宿主构造 `Core.agentTools(binding, control)`，只把返回的call接口交给未来执行器/适配器，不暴露Core、控制回调、存储根或人审宿主。当前控制依据只允许明确标识的合成fixture，不构成P2d真实委派或继续执行许可。Agent不写成员草稿、不签发批准、不移动正式采用。

`evidence:p2b`运行本包测试、当前全套、五项现有核心smoke、源码/测试/新脚本语法、真实Chrome零集短片/三集连载比较和独立批准/采用、OS禁原根禁网络恢复及22项隔离变异；结果stdout、进度stderr。新增schema/事务接缝重点验证八进程同键重放、两进程旧head竞争、候选/收据/事件失败回滚、已知v1～v7升级和v8完整恢复；没有修改sidecar/锁策略，不自动重跑旧P0百轮或完整P1f组合。环境要求同P1b；不得跳过Chrome或sandbox-exec。`node docs/evidence/p2b/demo.mjs [新的截图目录]`单独复现UI及恢复；不覆盖已保存initial/development/host/results/governance和截图。供体与历史证据保持原样，check仍仅语法检查。本包不含P2c/P2d/P2e或真实外部调用。

P2c执行合同在 `src/execution.mjs`、`src/mock-executor.mjs`、`tests/execution*.mjs` 与 `docs/evidence/p2c/`。schema v9复用同库Run/WorkItem/Attempt/产物/事件；受信 `Core.executionHost(control)` 不能交给Agent、浏览器或普通JSON CLI，mock只得到准确输入和Attempt限定回调。控制仅接受明确合成依据，不是真实委派、外部调用许可或额度账本；领取私有leaseKey不入查询/收据/日志，备份禁用执行凭据；不写成员草稿、批准或Selection。

`evidence:p2c`运行本包测试、当前全套、五项现有核心smoke、源码/测试/新脚本语法、真实Chrome零Episode/60集局部范围的两次独立进程迭代与关页/服务重开、OS禁原根禁网络恢复、原P2b完整验收、二十轮本包双worker与八进程结果重放、隔离变异。结果stdout、进度stderr。环境要求同P1b；不跳过Chrome/sandbox-exec。`node docs/evidence/p2c/demo.mjs [新的截图目录]`单独复现；不覆盖本包已保存的red/development/initial-validation/host/results/governance、截图或旧证据。测试涉及lease与事务，针对性并发/故障/恢复必跑；没有改旧sidecar/锁策略，不自动重跑旧P0百轮或完整P1f组合。check仍仅语法检查。本包没有P2d真实控制、P2e Codex适配或P2f完整介入恢复。

P2d～P2f控制链源码在 `src/control.mjs`、`src/execution-control.mjs`、`src/controlled-runner.mjs`、`src/codex-protocol.mjs`、`src/codex-executor.mjs`。schema v10同库保存可信合同/覆盖/授权、共享额度、外部运行投影/事件及晚到产物。`controlHost`与`controlledExecutionHost`只给受信本机宿主，不交给Agent/浏览器/普通JSON CLI；模型进程不持Core、lease或人审能力。旧合成接缝继续用于历史验收，不是当前真实许可。

`evidence:p2f`统一验收P2d-01～05/P2e-01～04/P2f-01～05，执行本轮针对性/全套行为、五项smoke、语法、独立进程竞态/故障、OS禁原根禁网络恢复与mock继续、原P2a/P2c完整验收（P2c含P2b）及本轮隔离变异；检查真实Codex证据与源码绑定，常规命令不触发真实模型。源码变动后，先按影响确认实际联调证据是否仍有效，不能拿旧记录冒充新目标。结果只输出stdout、进度stderr；`p2d/p2e/p2f`内所有初验/失败/最终结果保持历史，不覆盖。

真实探针只有显式 `node docs/evidence/p2e/real.mjs --real [--cancel]` 才发起，必须有当前任务对现有账户/合成输入/有限调用的相应授权；脚本使用探测到的CLI及明确授权模型，不换账户/模型/提供方，不改全局Codex配置/代理/凭据。需要macOS sandbox-exec，不能移除隔离来迁就环境。安装标识的已存在有效文件因CLI实现须允许可写打开；探针核对全局关键文件内容未变。硬额度单位是受控提交机会/并发/输入输出字节，CLI内部HTTP重试和金额不伪装为可硬封顶；未知usage/金额为null。取消只证实本地停止，远端未确认保持unknown/cancel_requested。凭据、私有lease和宿主配置不进项目证据/备份。

本轮未修改旧sidecar/SQLite锁策略；对同库控制/事务和备份的风险运行针对性竞态/故障与完整相关P2回归，不机械重跑旧P0百轮或完整P1f组合。P2g界面、P2h质量与P3/P4不在本轮范围。`check`增加五个新源码的语法检查，仍不是lint/build。

P2g工作区适配在 `src/workspace-agent.mjs`、`src/workspace.mjs` 与 `web/`，无新schema或第二事实源。私有配置须显式授予 `controlAgent` / `executeAgent`；旧配置不自动升级权限。HTTP只能运行固定本机mock，不允许传入真实执行器、路径、Core、lease或作者。`workspace:agent-demo`只建临时合成资料并保留供重开，不读取真实资产。

`evidence:p2g`独立验证P2g-01～04：本包接口/真实Chrome短片及多集局部闭环、第二成员并发、接管/收窄/重新委派、准确比较/单独批准采用、关页/浏览器及服务强退重开、v10实际事实禁原根禁网络恢复与恢复后继续；同时运行当前全套、五项核心smoke、相关控制故障/竞态和本包变异。源码/输入绑定且结果只输出stdout，进度stderr；需已有Chrome与macOS sandbox-exec宿主能力，不能跳gate。`node docs/evidence/p2g/demo.mjs [新的截图目录]`可单独复现；本目录初验/失败/最终结果和截图不覆盖。没有修改旧SQLite/sidecar策略，不机械重跑旧P0百轮或P1f整套；不触发真实Codex，不把工程操作结论扩称P2h质量/UI定稿。`check`增查适配器，仍仅语法检查。

治理/文档修改使用Python 3标准库验证：

```sh
python3 -B docs/evidence/verify.py
```

该命令检查全部供体文件身份及Markdown本地文件链接，不验证锚点、网络链接、设计语义或产品功能；无供体快照时不能宣称保全通过。不要把新输出重定向覆盖历史 `docs/evidence/baseline/verification.json`。

只有需要复核相应旧行为时才执行：

```sh
node docs/evidence/writer/probe.cjs
node docs/evidence/bridge/probe.cjs ../workbench-source-lab/screenwriter_workbench_v1.8.8
python3 -B docs/evidence/bridge/parse_probe.py ../workbench-source-lab/duanju-gen-enterprise
```

W/bridge历史Node环境为v22.23.2；parser探针已在Python3.9.6运行。bridge会刷新其合成输出文件，先确认是否确需重跑。视觉原测试需要Python3.10+及临时依赖、清空凭据/禁网络和子进程的隔离设置，**必须先读 `docs/evidence/visual/README.md` 的步骤**，不能在原目录直接跑。文档任务不机械重复供体测试，只有目标/输入/环境变化或新疑点才补对应验证。

## 文档维护纪律

不为一次任务另建报告、handoff或平行版本。新增长期文档前检查现有责任归属，确有独立职责才新增并补此表。状态变更更新CURRENT即可，不联动重写README；更改范围/技术决策/数据合同则按责任表同步。历史 `delivery-review.json` 的文件路径与散列指审计交付时快照，不能为匹配后续治理而重写历史。

预览/临时QA异常不能单独判为产品故障；只有目标环境可复现或有实际可用性受损证据时才修复。范围外问题先报告，不擅自顺手修改。

P2i工程组合入口在 `docs/evidence/p2i/`：`verify.mjs` 运行新增双作品组合/八项对抗、原完整P1f（含P1a～P1e及P0百轮）、P2g及P2f（含P2a/P2c/P2b），不跳过嵌套gate。必须提供新的结果目录；`--local`先执行无需真实联调记录的部分，`--resume`只在实现/合同/测试/验收脚本及环境完全同一散列时复用已完成命令。结果文件不覆盖。P2f可通过 `--real-candidate <路径> --real-cancel <路径>`选择新真实证据，仍逐文件严格绑定当前源码，不放松原成功/取消gate。P2i真实探针固定现有账户Sol/High、每次仅一项合成Attempt，只有当前明确授权且显式`--real`才允许调用；两个模式共需相应授权。常规验收不会发起模型调用。P2h保持deferred与原真人gate，不把P2i工程结果称为完整P2或P3施工许可。


P3a双形态Shot在 `src/shots.mjs`、`tests/shots*.mjs` 与 `docs/evidence/p3a/`。schema v11仅加来源/顺序表，复用Core事务与对象版本；专用createShot支持显式项目级/所选Episode，旧createObject/导入Shot保留Episode及未绑定来源状态。来源绑定准确剧本Revision/blob/Unicode码点范围，不跟head或当前组织漂移；不扩Agent工具、浏览器权限或媒体执行。

`evidence:p3a`运行本包测试、当前全套（含相关P0/P1/P2故障及升级）、五项既有核心smoke、语法、原P0c示例/P2f隔离恢复、本包八项临时副本变异。新增可靠性验证包含八进程重放、双写者CAS、v1～v10各四进程首次升级、DDL/来源/顺序/收据/事件故障，以及零Episode/连载的v10旧包和v11新包禁原根禁网络恢复并继续Core操作。需macOS sandbox-exec宿主权限；不跳gate、不运行真实模型或媒体。结果stdout、进度stderr，后续复验使用新结果路径，不覆盖本目录development/host/results/governance。原锁/sidecar未变，不机械重跑P0百轮或P1f/P2i全组合；check只新增shots语法，仍不是lint/build。


P3b最小视听合同在 `src/audiovisual.mjs`、受信适配在 `src/workspace-av.mjs`、界面在 `web/av.html` / `web/av.js`。schema v12只新增不可变Document类型/范围登记，结构化av-plan/v1正文沿原text/v1 Revision、候选、人审和Selection；不从JSON自动注册类型或采用。ContextSnapshot加性接受准确人物/地点/造型/声音文字材料，执行目标仍是Document。

```sh
node --test tests/audiovisual.test.mjs tests/workspace-av.test.mjs
node docs/evidence/p3b/browser.mjs [新的截图目录]
node docs/evidence/p3b/demo.mjs
npm run evidence:p3b
```

`evidence:p3b`运行本包/当前全套、五项既有核心smoke、语法、双作品真实Chrome方案/人审/mock/重开、OS禁原根禁网络恢复及仅localhost恢复工作区继续、原P3a完整验收（含P0c/P2f恢复回归）和本包隔离变异。需已有Chrome和sandbox-exec宿主权限，不跳gate。针对v12迁移/事务/控制补四进程升级、八进程重放、两进程CAS、DDL/登记/Revision/收据/事件回滚、在途接管及重新委派；不机械重跑P0百轮或P1f/P2i组合。只用临时合成数据；结果stdout、进度stderr，不覆盖p3b已有开发/失败/最终结果或截图。`check`增加相关源码和web脚本，仍只是语法检查。

工作区默认mock；私有项目配置显式 `avCodex:{model,version,reasoningEffort}` 才接现有受信Codex宿主，还须controlAgent/executeAgent和准确单次ProductionAuthorization。常规验收只注入受信fixture，不启动真实CLI/模型。任务未另获明确授权时，不配置真实调用或发送材料；浏览器不接受执行器/模型/路径/作者参数，Agent不能取得人审能力。该页显式保存，无自动草稿；历史返修/保留旧输入人审为显式动作。P3b不代表完整VisualPlan、二进制Asset、媒体执行、播放器、真人创作质量或Alpha就绪。


P4a图像工程在 `src/media.mjs`、`src/image-codec.mjs`、`src/image-runner.mjs`、`src/fake-image-provider.mjs`、`src/workspace-images.mjs` 与 `web/images.*`。schema v13仅加不可变批次/需求目标/媒体收据；typed Document清单复用原Revision、AgentCandidate及人审Selection，PNG原字节沿既有内容库。Run/WorkItem/Attempt、共享授权/占额、unknown与取消仍只有原P2事实源。

```sh
node --test tests/media.test.mjs tests/media-reliability.test.mjs tests/image-adapter.test.mjs tests/workspace-images.test.mjs
node docs/evidence/p4a/browser.mjs [新的截图目录]
node docs/evidence/p4a/demo.mjs
npm run evidence:p4a
node docs/evidence/p4a/real.mjs
node docs/evidence/p4a/real.mjs --real --accept-unknown-cost
```

`evidence:p4a`运行本包/当前全套、五项既有smoke、语法、本包双作品Chrome及OS禁原根禁网络/仅localhost恢复继续、原P3b完整验收（含P3a/P0c/P2f恢复）、本包隔离变异。双worker/八进程接收重放、受理后SIGKILL、cap=1未知占额、v12四进程升级、DDL/批次/落盘接收/候选/收据事件故障按实际风险验证；不机械重跑旧P0百轮或P1f/P2i。结果stdout、进度stderr；只能用新证据路径，不覆盖本包development/results/governance或旧结果。需要已有Chrome与macOS sandbox-exec，不跳gate；check仍仅语法。

工作区图像入口固定fake，不接受远端配置或凭据。`real.mjs`无flag只打印待授权边界，不读凭据、不外发；两个显式flag仍须当前任务另有真实调用授权，并由宿主私有环境提供对应账户的OPENAI_API_KEY，不自动探测/切换账户。真实接缝不自动重试，HTTP失联或查询不支持保持unknown，取消仅本地。常规验收只能注入合成transport；不得把本地PASS表述为P4a-08或Alpha完成。

P4a-09显式本地图片入口在 `src/local-images.mjs`、既有 `workspace-images` 与 `/images`。schema v14加性登记本地准确目标及接收事实，保留v13生成三表与原任务链；Core `receiveLocalImage(command, memberSession, bytes)` 仅给受信本机宿主。浏览器只选显式文件并送同源loopback，来源与许可声明不得冒充provider生成事实；Agent/普通JSON CLI不能接收此私有字节能力。`rejectRevision`沿原可信确认并保留旧采用，再次采用已拒用候选须重新批准。

```sh
node --test tests/local-images.test.mjs tests/workspace-local-images.test.mjs
node docs/evidence/p4a09/browser.mjs <新的截图目录>
node docs/evidence/p4a09/demo.mjs
npm run evidence:p4a09 -- <新的结果目录>
```

`evidence:p4a09`运行本包、相关P4a及当前全套（含P2/P3）、五项既有核心smoke、语法、双形态真实Chrome文件选择/候选/人审/宿主进程强退重开、OS禁原根禁网络及仅localhost恢复并继续原接收/人审和旧fake任务，以及本包隔离变异。需要已有Chrome、loopback与macOS sandbox-exec宿主权限，不跳gate。升级fixture剥离新增v14空表以保留其原旧库语义；旧P0～P4a证据/验收脚本不覆盖或重绑定。v13首次升级/DDL、八进程接收重放、双写者CAS、文件写入/fsync/rename、目标/Revision/来源/收据/事件及缺失损坏闭包按实际风险验证；未改变旧锁/sidecar，不机械重跑旧P0百轮/P1f/P2i组合。`check`加查local-images，仍只检查语法。

本包自动验收仅使用明确合成PNG，输出区分工程PASS与真实样例pending。禁止把这些图片或浏览器截图当作真实创作样例；没有两份明确获准材料时完成独立工程验证并保留最终材料gate，不自行寻找、下载或生成替代素材。真实服务始终不调用，原P4a-08保持其历史pending。新结果目录必须不存在；已保存的结果/失败日志/截图不覆盖。

P4b-01 视频在 `src/video.mjs`、`src/video-codec.mjs`、`src/video-runner.mjs`、`src/fake-video-provider.mjs`、`src/workspace-videos.mjs` 与 `web/videos.*`。schema v15 仅加不可变视频目标/批次/接收，原 Run/WorkItem/Attempt/额度/unknown/取消/人审与内容库保持唯一事实源。

```sh
node --test tests/video*.test.mjs tests/workspace-videos.test.mjs
node docs/evidence/p4b01/browser.mjs [新的截图目录]
node docs/evidence/p4b01/demo.mjs
npm run evidence:p4b01 -- <新的结果目录>
```

视频需要已有本机 ffmpeg/ffprobe（受信 PATH，或 WORKBENCH_FFMPEG/WORKBENCH_FFPROBE），缺失明确报错，不安装或用伪文件头降级。首版仅静音单流 MP4/H.264/yuv420p、2～640 偶数宽高、1～30 fps、1～300 帧、最长10秒/16 MiB；工作区固定 fake 的两秒小视频。无图片生成前置，未支持图片参考策略，不接受路径/URL/真实 provider/凭据注入。

`evidence:p4b01` 在新目录记录本包、相关 P2/P3/P4a/P4a-09、当前全套、五项核心 smoke、语法、双形态真实 Chrome 比较/拒用/批准采用/重开、混合图像与视频事实的禁原根禁网络/仅localhost恢复，以及临时副本变异。需要 Chrome 和 macOS sandbox-exec 宿主能力，不跳 gate。覆盖双 worker、八进程结果/批次重放、同 head 竞争、受理后 SIGKILL、同授权重试/cap、媒体落盘/事务/DDL 和已填充 v14 四进程升级；未改旧锁/sidecar，不机械重跑 P0 百轮/P1f/P2i。check 新增视频源码/web 语法，仍不是 lint/build。历史验收脚本/日志不覆盖，旧版本测试夹具只剥离新增空表以保持其原版本语义。

视频生成字节为合成工程 fixture，验收分列工程 PASS、真实视频 provider 资格 pending 和 Alpha 未完成。不启用真实服务、不外发作品、不自动继续人声或 P4b-02；真实路径及材料/费用须另获授权。恢复不复制合成供应商账本/凭据，不让 unknown 自动重发；新操作由新本机宿主显式委派/授权。

P4b-02声音在 `src/audio-basis.mjs`、`src/audio.mjs`、`src/audio-codec.mjs`、`src/audio-runner.mjs`、`src/fake-audio-provider.mjs`、`src/local-audio.mjs`、`src/workspace-audio.mjs` 与 `web/audio.*`。schema v16加声音五表，复用原执行/候选/人审/内容/恢复；`media-runner`与`media-reception`收敛固定受信共用接缝。生成沿准确对白/旁白Cue；本地入口仅music/effect/ambience，来源许可不冒充provider。Agent/普通JSON不可获得私有字节接收能力。

```sh
node --test tests/audio*.test.mjs tests/local-audio.test.mjs tests/workspace-audio.test.mjs tests/workspace-local-audio.test.mjs
node docs/evidence/p4b02/browser.mjs [新的截图目录]
node docs/evidence/p4b02/local-browser.mjs [新的截图目录]
node docs/evidence/p4b02/demo.mjs
npm run evidence:p4b02 -- <新的结果目录>
```

验收运行本包、相关P2/P3/P4a/P4b01、当前全套、五项既有smoke、双worker/八进程/已填充v15四进程升级/DDL及媒体事务故障、两形态混合媒体OS隔离恢复和本包变异。原图像/视频浏览器及P2控制恢复仍执行；不机械重跑P0百轮/P1f/P2i。需已有Chrome、ffmpeg/ffprobe、macOS sandbox-exec及已安装`/usr/bin/say`/Tingting。缺少宿主能力不跳gate，不修改产品迁就临时环境。只用合成声音/资料，严禁据此宣称真实TTS资格或Alpha。`check`新增声音及共用代码的语法检查，仍不是lint/build。不覆盖本包development/host/acceptance或旧证据。真实模型/人声/媒体调用与外发仍须另授权；本包停止在P4b-02。

P4b-03百炼适配在 `src/bailian-{contract,transport,wan-adapter,cosy-adapter}.mjs`，沿schema v16与原控制/媒体事实，不加队列。工作区仍固定fake；真实provider默认禁用。北京业务空间ws-bbvmt4369h4054cj，首次冻结wan3.0-video及cosyvoice-v1/longxiaobai仅为资格验证，不是永久生产模型。

```sh
node --test tests/bailian.test.mjs tests/bailian-transport.test.mjs tests/bailian-probe-authorization.test.mjs
node docs/evidence/p4b03/demo.mjs
npm run evidence:p4b03 -- <不存在的新结果目录>
node docs/evidence/p4b03/verify-free-only.mjs <不存在的新结果目录>
node docs/evidence/p4b03/real.mjs
node docs/evidence/p4b03/real.mjs --fixture --video --output <新合成结果目录>
node docs/evidence/p4b03/real.mjs --fixture --speech --output <另一新合成结果目录>
node docs/evidence/p4b03/real.mjs --real --video --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --output <新结果目录>
node docs/evidence/p4b03/real.mjs --real --speech --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --output <另一新结果目录>
```

本包验收覆盖本包协议/故障、真实探针的两条注入fixture全路径（含隔离恢复/预览且不批准采用）、直接P2/P3/P4a/P4b及全套、五项核心smoke、原视频/声音Chrome、混合媒体OS禁原根禁网络/localhost恢复、P2f恢复和隔离变异；需要已有宿主能力，不跳gate。不改原锁/lease/SQLite schema，不重跑无关P0百轮/P1f/P2i。每次新目录，历史失败结果不覆盖，check仍仅语法。

首次真实调用必须先给用户具体地域/业务空间/模型/接口、两项合成输入/参数、最多各1次、费用及额度风险、私有凭据入口/外发范围摘要并取得明确批准。无flag仅打印边界且不读取Key；两个真实命令仍须当前授权，单个命令只做一种模态且不自动重试/换模型。凭据只由用户设置的DASHSCOPE_API_KEY提供，禁止读取或复制mammoth-brain密钥；签名URL、Key、私有目录不写共享日志。媒体原字节保留，格式不兼容不静默转换。工程Ready不等于两个真实资格PASS，完整本包后停止，不进入P5a或Git历史/发布。

P4b-03当前费用授权仅免费；真实探针须`--free-only`及两项`--user-confirm-*`控制台确认，旧`--accept-unknown-cost`一律拒绝。确认只作为用户声明，不等于程序核验或供应商零费用保证；条件未确认不取Key、不联网、不生成。`verify-free-only.mjs`仅执行费用边界窄修的针对性/相关授权/smoke及两条注入探针隔离恢复，不替代原完整验收器；每次新目录，普通验证不读取真实Key。

P4b-03实测WAV窄兼容在`src/cosy-wav.mjs`；通用`inspectAudio`保持严格，只有持久完成/原流hash证据匹配的CosyVoice v1固定占位头可生成显式派生。接收/备份同时验证原始与派生blob；旧Attempt过期离线接收只保留late，不扩人审或lease能力。

```sh
node --test tests/cosy-wav.test.mjs
node docs/evidence/p4b03/recover-wav.mjs <用户明确指定的既有真实结果目录> <不存在的新结果目录>
node docs/evidence/p4b03/verify-wav.mjs <用户明确指定的既有真实结果目录> <不存在的新结果目录>
```

两个脚本仅离线读取指定原产物/备份，不读取凭据或启动网络生成。需宿主sandbox-exec；恢复检查禁原目录/禁网络及仅localhost读取。只读原结果，输出不得覆盖，私有输入路径不进入共享证据。verify-wav按音频接收/备份新增原blob风险运行并发、故障、相关回归、smoke和混合/真实字节隔离恢复；不重跑无关阶段组合。


P4b-03真实视频窄兼容与封存复验（只读显式本机原产物；无凭据/生成）：

```sh
node --test tests/video-display.test.mjs tests/wan-download.test.mjs
node docs/evidence/p4b03/recover-video.mjs <既有私有视频目录> <新私有输出目录>
node docs/evidence/p4b03/replay-media.mjs <既有视频目录> <既有人声目录> <新私有输出目录>
node docs/evidence/p4b03/verify-video.mjs <既有视频目录> <既有人声目录> <新私有运行目录> <新公开证据目录>
node docs/evidence/p4b03/seal.mjs <新私有归档目录> <新公开脱敏目录>
```

verify-video须宿主sandbox-exec；运行相关codec/域名/授权拒绝、控制媒体故障、smoke及混合/真实字节隔离恢复，无新schema/lease/队列，不机械重跑无关全套/Chrome/P0压力。replay-media是合成协议加真实字节，不是新真实调用资格；两份旧Attempt保持late。seal保全原件并校验私有副本，公开只放hash、脱敏历史及复现脚本，Git排除完整媒体/备份和私有路径原报告；不自动add/commit。真实探针只报告生产技术链，最终资格须独立真人审阅及其后恢复；自动代码不得代签。


P4b-03 CosyVoice文字声音设计迁移使用独立`real-cosy35.mjs`；无参数仅输出冻结清单。默认provider禁用，常规验证只注入transport；不读取真实凭据，不上传录音。新增复核命令：

```sh
node --test tests/cosy35.test.mjs tests/cosy35-authorization.test.mjs
node docs/evidence/p4b03/real-cosy35.mjs
node docs/evidence/p4b03/real-cosy35.mjs --fixture --design --output <新私有设计目录>
node docs/evidence/p4b03/real-cosy35.mjs --fixture --speech [--serial] --voice-result <该设计结果JSON> --voice-id cosyvoice-v3.5-flash-vd-p4b03vd-synthetic --output <新私有合成目录>
node docs/evidence/p4b03/verify-cosy35.mjs <新私有结果目录> <新公开证据目录> <用户明确给出的原v1失败JSON>
```

验收器要求Node v22.23.2和macOS sandbox-exec宿主能力，执行文字设计/WS/免费授权拒绝、相关音频/P2/P3/备份回归、五项核心smoke、原混合媒体/控制恢复及新短片/连载四组隔离恢复；不跳内部gate，不机械重跑全套/Chrome/P0百轮。完整试听/音频/SQLite/备份/日志只留私有新目录，公开证据仅适宜结果/散列。音色创建与合成是两份授权，具体参数和只免费确认见[P4b-03](docs/evidence/p4b03/README.md#cosyvoice-v35-flash文字设计迁移)；flag不代替当前会话许可。check增查设计适配和合同，仍只语法。


P4b-03当前人声主线为Qwen Flash系统音色HTTP，CosyVoice v3.5设计工程保留但因用户账户无免费额度暂缓。新增命令：

```sh
node --test tests/qwen-speech.test.mjs tests/qwen-authorization.test.mjs
node docs/evidence/p4b03/real-qwen.mjs
node docs/evidence/p4b03/real-qwen.mjs --fixture [--serial] --output <新私有目录>
node docs/evidence/p4b03/verify-qwen.mjs <新私有结果目录> <新公开证据目录> <用户明确给出的原v1失败JSON>
```

Qwen验收器运行本包HTTP/原字节/Token/身份/拒绝/仅免费授权和旧Cosy相关协议、117项所选音频/P2/P3/备份回归、五项核心smoke、双形态候选四组OS恢复、原混合媒体/P2控制恢复；需要sandbox-exec宿主能力，不删gate。默认不联网、不读Key；无参数仅输出冻结摘要。真实命令须先另获当前明确授权及本模型免费余额有效足够/用完即停生效确认，见[当前摘要](docs/evidence/p4b03/README.md#qwen-flash当前人声资格主线)。一次POST，下载不带Key、不盲目重新生成，成功停止等真人审阅；禁止自动人审/采用。check增查Qwen两个源码，仍只语法。


P4b-03 Qwen实测WAV长度兼容复用`src/wav-lengths.mjs`，Cosy/Qwen封装与完成证据分别保留。窄增量验证命令：

```sh
node --test tests/qwen-wav.test.mjs tests/cosy-wav.test.mjs tests/qwen-speech.test.mjs
node docs/evidence/p4b03/recover-qwen-wav.mjs <用户指定原Qwen结果目录> <新私有输出目录>
node docs/evidence/p4b03/replay-qwen-wav.mjs <用户指定原Qwen结果目录> <新私有输出目录>
node docs/evidence/p4b03/verify-qwen-wav.mjs <用户指定原Qwen结果目录> <新私有结果目录> <新公开证据目录>
```

均只读显式原件/备份，不取Key、不真实生成；需宿主sandbox-exec完成禁原根/禁网络及仅localhost恢复。原Attempt只能补late，真实字节合成协议候选不得称真实资格。验收器运行Qwen/Cosy/v3.5/Wan针对性、相关音频/P2/P3/备份回归、五项smoke、8进程重放/回滚/缺源与真实字节恢复；不机械重跑无关压力。新增check覆盖共享算法及Qwen封装。完整媒体/数据库/备份/日志只能写仓库外新私有目录，公开只存结果/hash/脚本；历史不覆盖，真实调用需新的单次仅免费授权。

P5a-01准确EditPlan在 `src/edit-plan.mjs`，初始装配在 `src/edit-compose.mjs`，受信工作区在 `src/workspace-edit.mjs` 和 `web/edit*`。schema v17仅增加不可变类型/范围登记，沿原Document/Revision/Selection；P4接收、执行、provider与SQLite锁/sidecar不改。`/edit`读取计划固定的原素材，正式看片与候选/旧基线预览区分，不将缺视频替为图片。

```sh
node --test tests/edit-plan.test.mjs tests/edit-reliability.test.mjs tests/workspace-edit.test.mjs
node docs/evidence/p5a01/browser.mjs [新的截图目录]
node docs/evidence/p5a01/demo.mjs
npm run evidence:p5a01 -- <新结果目录>
```

验收运行本包、当前全套、直接修订/备份/P3/P4/控制回归、五项既有核心smoke、双形态Chrome实际时间及声音、禁原根断网/仅localhost恢复和临时副本变异。新增v17风险验八进程创建重放、双写者CAS、已填充v16四进程升级/DDL失败及登记/Revision/收据/事件回滚。需既有Chrome/sandbox-exec宿主能力；localhost恢复采用隔离宿主和独立Chrome，不能为Chrome私有socket放宽宿主网络gate。结果必须新目录，不覆盖development/acceptance/历史失败和截图；不真实生成/外发、不机械重跑旧P0百轮/P1f/P2i。check增查三个源码及两web脚本，仍仅语法检查。P5a-02时间调整/会话续期与P5a-03真实三模态组合留后续，本包PASS不等于Alpha。


P5a-02调整算术在`src/edit-adjust.mjs`，工作区`web/edit.js`的未确认缓冲沿原EditPlan/CAS保存，`review/core/workspace/workspace-cli`增加受信有期限重新进入，无新schema或Agent权限。TTY启动器输入`r 成员序号`获取5分钟一次性原成员链接；HTTP只能消费，不能签发/换成员或扩大actions。凭据和重新进入链接不得进证据；恢复仍禁旧凭据。未确认标签暂存/本机下载不当作权威Revision，显式保存与人审采用分开。

```sh
node --test tests/edit-adjust.test.mjs tests/edit-adjust-reliability.test.mjs tests/session-reentry.test.mjs
node docs/evidence/p5a02/browser.mjs [新的截图目录]
node docs/evidence/p5a02/demo.mjs
node docs/evidence/p5a02/terminal.mjs
npm run evidence:p5a02 -- <新结果目录>
```

验收仅隔离合成媒体，运行本包及原EditPlan、成员/修订/备份/工作区直接回归、当前全套、五项核心smoke、实际Chrome调整时间/声音及实际短期限到期重入、八新会话进程重放/双写者CAS、事务故障和双形态四组隔离恢复。宿主可以缩短测试期限但不得超过原30分钟/5分钟；不得伪造时钟或修改到期行替代真实到期gate。需原Chrome/媒体工具/macOS sandbox-exec，不跳gate；不机械重跑旧P0百轮/P1f/P2i。check新增adjust语法仍非lint/build。所有结果写新目录，保留P5a-01与本包失败证据；无真实调用、真实资产修改、Git历史或P5a-03施工。


P5a-03新增准确复用在 `src/media-reuse.mjs` / `src/media-reuse-source.mjs`，工作区 `src/workspace-reuse.mjs` / `web/reuse.*`，当前Codex接缝 `src/creator-tools*.mjs`。schema18加两张不可变用途表，沿原Core/Revision/Selection/内容库；源包档案不是第二套在线作品，源SQLite只能只读，不能通过Core查询升级原源库。CoreBackup须校验所有源blob/表/清单hash及新用途关系。原P4执行/接收/锁/lease不改。

```sh
node --test tests/media-reuse.test.mjs tests/creator-tools.test.mjs tests/edit-history.test.mjs
npm run creator:tools -- <owner-only固定范围配置.json>
node docs/evidence/p5a03/browser.mjs <私有来源配置.json>
node docs/evidence/p5a03/common.mjs <同一私有配置.json> <新suffix>
node docs/evidence/p5a03/recover-pair.mjs <私有配置.json> <私有共同作品index文件名> <新suffix>
node docs/evidence/p5a03/verify.mjs <新公开结果目录> <私有已完成组合目录>
```

浏览器/恢复只复用显式指定已获准原件及采用后证据，不触发真实提供方；私有配置、素材、截图、原报告、完整源包与新备份留仓库外，公开结果仅脱敏摘要/hash。索引见 `docs/evidence/p5a03/README.md`，不得覆盖任何开发失败/恢复目录/旧结果。双作品共同工程成员是合成工程身份，实际会话/操作可核验，不冒充源用户的人审或真人体验。

新事务/备份/主控权限风险须运行八接收进程重放、双写者CAS、v17四进程升级、DDL/Revision/接收/收据/事件回滚、来源闭包异常/权限与限额、共同后台完全断网及仅localhost恢复；当前全套、五项smoke及直接P5a02浏览器/恢复另跑。现场恢复排序/跨作品旧下拉值有定序和真实Chrome修复证据；原锁/lease/sidecar不改，不机械重复旧P0百轮/P1f/P2i。check增加新源码，仅语法；不将原资格旧PASS或mock代替P5a03真实组合gate。


UX-01统一导航在 `src/workspace-navigation.mjs`、`web/navigation-state.js`、`web/navigation.js` 和 `web/overview.*`，原七个页面通过适配共享作品/成员/Episode/准确对象版本。`/api/navigation`是只读聚合，没有新schema或写入事实源；位置偏好只含按成员隔离的标识，不持正文/凭据或扩大许可。

```sh
node --test tests/navigation-state.test.mjs tests/workspace-navigation.test.mjs
node docs/evidence/ux01/browser.mjs <新的截图与结果目录>
node docs/evidence/ux01/browser.mjs --initial-expiry <新的结果目录>
node docs/evidence/ux01/browser.mjs --pending-expiry <新的结果目录>
node docs/evidence/ux01/browser.mjs --story-reentry <新的结果目录>
node docs/evidence/ux01/browser.mjs --interrupted-deeplink <新的结果目录>
node docs/evidence/ux01/media.mjs <新的结果目录>
npm run evidence:ux01 -- <新的结果目录>
```

`evidence:ux01`运行本包及直接工作区/草稿/会话/控制/候选/主控接口回归、五项既有核心smoke、语法、真实Chrome双形态/空作品/同名/权限/七路由/深链/异常/原操作和自然到期重新进入。全程临时合成资料与独立Chrome配置，不调用真实provider或读取真实资产；没有schema/锁/lease/备份变更，不自动重复旧P0百轮/P1f/P2i。需要已有Chrome和媒体fixture所需本机工具；不能为临时环境异常删gate或改产品。每次提供新目录，旧基线、失败、源码快照及截图不覆盖。check增加导航源码，仅语法检查。工程PASS不替代真人评价；第二位真人按本轮明确授权留P2h，不阻塞UX-01。


UX-02a阅读投影在`src/workspace-av-browse.mjs`和`web/av-browser.js`，码点工具在`web/source-range.js`；/av保留原编辑/人审，原故事/媒体/看片入口只适配准确来源和返回。无新schema、数据库、任务/人审事实源或执行许可。

```sh
node --test tests/workspace-av-browse.test.mjs
node docs/evidence/ux02a/browser.mjs <新截图与结果目录>
npm run evidence:ux02a -- <新结果目录>
```

验收为本包行为、直接AV/来源/导航/修订/工作区/媒体/看片/控制/会话回归、五项既有核心smoke、语法、实际Chrome双形态/局部/历史/同名/跨镜头/重复台词/缺失过时素材/权限/来源和准确返回/未确认刷新同键重试，以及原UX-01重入与深链专项。使用临时合成资料、独立Chrome和原本机媒体工具；外层沙箱禁loopback时在允许的宿主跑相同命令，不改产品/跳gate。所有结果写新目录，旧证据与供体不覆盖；check仍仅语法。未改存储/事务/锁/lease，不机械运行P0百轮/P1f/P2i；本包不启动真实供应商或后续UX-02b/03/04。AV的sessionStorage只作绑定成员/作品/准确版本的未确认标签缓冲，不是权威草稿或跨设备/关闭标签保证。

UX-02b统一审阅在`src/workspace-materials.mjs`和`web/materials.*`，聚合原登记/候选/可信决定/Selection及准确旧计划；无新schema、候选库、provider或自动采用。原review可携commandId，失联只读核对原事件/准确成员决定，未落账需再次可信确认。意见与原请求的本标签暂存不保存确认凭据，不成为生成参数或作品草稿。

```sh
node --test tests/workspace-materials.test.mjs
node docs/evidence/ux02b/browser.mjs <新截图与结果目录>
npm run evidence:ux02b -- <新结果目录>
```

验收仅本机合成双形态/局部素材、独立Chrome配置，运行本包/原媒体接收/候选/人审/采用/看片及导航/会话/控制直接回归、五项既有smoke、语法、真实Chrome多来源/同名/旧方案/实际预览与比较、单目标mock返修、拒用重批、两成员定序冲突、失联原请求核对与自然到期重入、异常字节/权限及准确返回/重开。原UX-02a Chrome和原UX-01深链/重入专项保持完整gate。需要原Chrome与本机媒体工具；沙箱禁loopback时在宿主运行同一命令。新目录不覆盖旧失败/截图/证据，check仅增加相关语法检查；未改schema/事务/锁/lease/备份，不机械重跑P0百轮/P1f/P2i。无真实模型/媒体调用或材料外发，停在UX-02b，不扩称UX-03/04或P2h真人验收。

架构解耦审计正文与事实图在 `docs/architecture.md` 的“架构解耦审计与重构设计”，理由在DECISIONS A23，待评审工作包在delivery AR路线；不新增平行报告。当前只有审计与设计，AR编号不构成施工授权。证据在 `docs/evidence/architecture-decoupling/`：

```sh
node docs/evidence/architecture-decoupling/inventory.mjs
node docs/evidence/architecture-decoupling/checks.mjs <新的结果目录>
node docs/evidence/architecture-decoupling/replacement.mjs <新的结果目录>
node --check docs/evidence/architecture-decoupling/inventory.mjs
node --check docs/evidence/architecture-decoupling/checks.mjs
node --check docs/evidence/architecture-decoupling/replacement.mjs
node --check docs/evidence/architecture-decoupling/client.js
```

inventory只读输出静态导入/公开符号/路由字面量和文件hash，不等于调用图或完整API规范；不要覆盖已保存source-inventory.json。checks仅运行九个审计相关行为测试文件，不冒充当前全套或阶段收口。replacement用原临时合成fixture、原loopback工作区和独立Chrome，通过CDP在同源空页安装审计视图；不加载旧页面控制器，只复用EditPlayer。需已有Chrome/ffmpeg/ffprobe/macOS本机合成声音及宿主loopback能力；不访问真实素材/凭据、不真实调用、不改产品。探针与受保护基线不一致须重新审计并保存新基线/新脚本及新结果，不覆盖旧结果或跳过断言；明确维护的证据索引不算历史结果。AR未来施工的重型/真实/恢复gate在delivery单独定义，本轮有限证据不能代替它们。

## 统一服务配置与两家图片协议验证

原宿主通过 `service-settings-application` 管理成员私有配置，Key只在后端加密存储；不得用真实 Key 做 Agent 测试、把秘密写证据或读真实私有配置。新准备必须当前启用修订；已受理任务固定历史服务/密钥修订，停用/移除不改绑。OpenAI 检查不验证图片资格，百炼目前仅本地配置检查。单张试生成复用原作品准确需求和媒体授权/候选链。

```sh
node --test tests/service-credentials.test.mjs tests/service-registry.test.mjs tests/service-settings-application.test.mjs tests/media-service-runtime.test.mjs tests/image-provider-config.test.mjs tests/bailian-image-adapter.test.mjs tests/studio-settings.test.mjs
node docs/evidence/service-settings/browser.mjs <tmp/u2/ss/内的新短路径目录>
```

browser只使用合成作品、账号元数据/密钥及内存供应商传输，在原 `/studio` 验配置、原键恢复、明暗/窄窗与实际PNG候选。短路径避开macOS socket长度限制；自建宿主与Chrome结束关闭，不提供新体验入口。真实供应商/账户/费用/质量及真人体验仍需用户验收。
