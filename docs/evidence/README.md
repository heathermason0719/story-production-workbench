# 证据索引

E0～E12审计基线为2026-09-22；E13是后续P0a正式实现子集的独立验证。此目录保留可复查的历史观察，核验供体事实时按需读取；新验证应补索引，旧原始结果不改写。目标与当前状态分别见 [PROJECT](../PROJECT.md)、[CURRENT](../CURRENT.md)。从本仓根目录执行下列命令；供体原目录保持只读。不要直接在供体运行服务、安装或测试，启动/读取路径也可能触发迁移。

[分阶段实现与验证范围](implementation-history.md)和[分模块验证手册](validation-reference.md)保留各次交付的原有依据和复现条件。今天先读 [CURRENT](../CURRENT.md)。

## 从定妆照到试映

[镜头制作与播放](shot-takes-browser.mjs)在原工作台用合成作品走个人挑图和整组自动制作。首次连接从空白服务设置开始，使用本机合成账号和插画夹具。调用、授权、恢复与适配器验证见[镜头制作](../../tests/shot-take.test.mjs)和[服务传输](../../tests/shot-providers.test.mjs)。运行方法和目录见[仓库入口](../../AGENTS.md#验证与目录)。

## 前端指导校准

[2026-11-10 文档校准](u2/frontend-guidance-20261110/README.md)：正常入口规划试读、历史计划与委派保全、保障审查及文档差异检查。只验证指导，不替代真实页面验收；当前状态看 CURRENT。

## 当前本机权限增量

[P4媒体制作与统一素材审阅](p4-media/README.md)：原 `/studio` 短片/两集媒体流程、准确输入与自动/人工选用、独立人审及恢复。工程合成验证和真人/真实供应商资格分开；不包含程序化成片或 FCPX。

[U2持续会话与操作权限](u2/session-permissions-20261026/README.md)：LOCAL-01～05，合成31分钟/两天、直接人审、三媒介一次明确生成、持久撤销与八进程/故障/双模式隔离恢复。该增量替代固定到期交互要求，保留下表历史证据原结论；没有真实模型/付费调用或原作品修改。

## 证据表

| 编号 | 范围与结果 | 文件 |
|---|---|---|
| E0 | 两个无Git源码快照、249个lab文件身份；环境与代码统计 | [原始manifest](baseline/source-manifest.json)、[环境](baseline/environment.json) |
| E1 | W主要流程、持久化、CLI、文档偏差；80 JS语法通过 | [报告](writer/README.md)、[语法逐文件结果](writer/syntax-check.json) |
| E2 | W真实文件/业务函数和注册handler；正向控制C1、F1～F7离线观察；exit0 | [探针](writer/probe.cjs)、[日志](writer/probe.log) |
| E3 | V原regression 42/42、E2E A～E五场景，exit0；mock/ASGI及静态前端断言 | [报告及完整命令](visual/README.md)、[回归](visual/regression.log)、[E2E](visual/e2e.log) |
| E4 | V额外HTTP/SQLite/模拟竞态；12组问题、19项输出观察；exit0 | [探针](visual/probe.py)、[结果](visual/probe-results.json)、[日志](visual/probe.log) |
| E5 | W→JSON/MD→V解析；B01～B09：2集正向、7类缺口/规模观察；exit0 | [跨仓报告](bridge/README.md)、[Node结果](bridge/node-results.json)、[Python结果](bridge/python-results.json) |
| E6 | V承接E5真实HTTP入库2集/2镜/2需求引用，重复新建；60集1800镜纯数据冒烟 | E4中的bridge_ingest、scale条目；不代表媒体生产负载 |
| E7 | 本机Codex仅版本/help，无模型任务；官方来源核对 | [版本](baseline/codex-version.txt)、[exec](baseline/codex-exec-help.txt)、[app-server](baseline/codex-app-server-help.txt)、[迁移依据](../architecture.md#codex-的角色与迁移路径) |
| E8 | 全部源文件散列/大小/权限/mtime与清单比对、Markdown本地链接检查 | [校验脚本](verify.py)、[审计交付时校验结果](baseline/verification.json)；后续治理的最新检查读命令输出，不覆盖此历史结果 |
| E9 | 原Dreamina本地抽帧函数+真实ffmpeg9.0.1，B10提前一秒反例；exit0 | [探针](bridge/local_media_probe.py)、[结果](bridge/local-media-results.json)、[说明](bridge/README.md)；仅临时合成媒体，无供应商 |
| E10 | 审计交付时的独立文档复核、4项合同修订和P0依赖补齐；当时Markdown身份 | [复核记录](baseline/delivery-review.json) |
| E11 | 20个公开仓库固定commit筛选/重点源码审计、许可及维护样本；drama-skills 37单测与LumenX 3原方法探针 | [来源/身份](public-donors/sources.json)、[外部CI/许可补证](public-donors/external-observations.json)、[自写验证器](public-donors/checks.py)、[执行结果](public-donors/check-results.json)；比较结论归属 [audit](../audit.md#公开供体比较与建设策略) |
| E12 | A薄核心/B影策：四场景草模、原仓储9个顶层测试、2组原TS函数观察及改造面/许可映射 | [场景](feasibility/scenarios.json)、[结果](feasibility/results.json)、[源码/依赖身份](feasibility/source-map.json)、[Go日志](feasibility/canvas-results.log)、[依赖许可补证](feasibility/dependency-observations.json)；结论见 [有限比较](../audit.md#薄领域核心与影策底座可行性比较) |
| E13 | P0a身份/命令：16项测试、101断言、4项变异检查；20进程、跨项目、回滚、重开；仅本地合成数据 | [源码与环境绑定结果](p0a/results.json)、[输入fixture](p0a/fixture.json)、[验收器](p0a/verify.mjs)、[可观察示例](p0a/demo.mjs)、[初始失败证据](p0a/red.log) |

W、V行号均以E0散列对应的文件为准。R证据是本次执行观察，S证据是源码结构事实，U是未知；无需从旧README猜测。历史测试中后台worker错误、最初探针异常和mock边界已在各报告解释，不将其藏成“所有功能通过”。

## 复现最短入口

```sh
node docs/evidence/writer/probe.cjs
node docs/evidence/bridge/probe.cjs /Users/xiaobaimac/Developer/workbench-source-lab/screenwriter_workbench_v1.8.8
python3 -B docs/evidence/bridge/parse_probe.py /Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise
python3 -B docs/evidence/verify.py
```

W probe每次创建独立tmp项目，runner均为stub。bridge probe加载原始纯代码、替换child_process，合成fixture写在bridge目录；重新运行会更新该**合成证据文件**，不会修改供体或用户资产。V需要Python3.10+和依赖：严格遵循 [V隔离步骤](visual/README.md#执行范围和隔离)，先创建tmp副本再执行。其 [freeze](visual/environment-freeze.txt)记录本次环境；首次安装使用requirements下限解析，不声称是旧作者原始依赖锁。后续复现实验应优先用记录的精确版本，并保存新的环境差异。

除依赖包安装和官方文档读取外，验证不访问外部网络。未复制真实.env/config/session或用户媒体；日志中的key全部由探针定义，字符串含synthetic或short-key。隔离是针对已审查代码的VM白名单/Python audit hook，加本次受限工具环境；不宣传为适用于任意恶意代码的通用沙箱。

## 来源保全

E0记录源字节、mode和mtime，不记录文件内容；包括配置文件散列以确认未变，但不保存其内容。初始manifest之后，最终verify同时检查新增/删除文件和散列变化；没有Git仓库就不运行初始化/提交来制造历史。若供体后来变更，应新增一次明确版本的证据基线，不能把新结果套到这次快照。

E10中的 `docs/product.md` 路径与文件散列是审计交付时的历史快照；该文档已按治理职责合并迁入 `docs/PROJECT.md`。E8/E10不校验后续文档仍与旧版一致，不能为匹配新结构而重算历史散列。运行日志、fixture和源码manifest保持原记录；治理导航可按当前职责维护。

E0～E12验收边界：工程审计、能力选择与方案，不是新工作台完成证据。E13只证明P0a子集；没有修复旧系统、迁移资产或验证真实模型/供应商及浏览器体验。

## E11 公开供体复核范围

E11与E0～E10旧快照运行证据独立。公开搜索、GitHub元数据/源码和许可下载为只读网络访问；第三方源码保存在外部临时目录，未纳入本仓。sources.json记录固定commit、重点文件SHA256、最近最多30提交及明确命名规则的测试文件清单；这些清单不是测试覆盖率。Storyboarder/MoneyPrinter使用源码树+指定文件，其余固定归档提取文本并跳过大文件/媒体，不声称逐行覆盖所有源码。临时源码可能被系统清理，长期查证用固定URL和散列重新获取，不依赖临时绝对路径。

本次命令（退出码0，Python 3.9.6）：

```sh
python3 -B docs/evidence/public-donors/checks.py /private/tmp/workbench-donor-research
```

复现输入目录需按sources.json的temporary_directory_name/source放置对应commit文本。脚本先核所列输入文件散列，再执行drama-skills的tests.test_structural_validators、tests.test_voice_direction，共37项；LumenX仅抽取ComicGenPipeline的两个原方法，以合成对象验证3项边界，未导入应用或provider。环境变量清空，写入限制到新建临时目录，Python audit hook阻断socket/子进程；这是针对已审查代码的受限验证，不是任意恶意代码的通用安全沙箱。禁止直接把整仓测试发现/启动脚本加到此命令中。

本次未安装外部项目依赖、启动服务、访问用户项目或调用付费AI。影策CI单独记录为上游观察；其他候选测试主要做源码检查。没有运行完整应用/浏览器/全部上游测试，不能把37+3写成20个产品验收通过。E11新增结论只更新当前比较，不覆盖历史E8/E10或重跑旧供体。

## E12 薄核心与影策有限比较

仅E12安装了外部临时Go工具链和最小GORM/SQLite依赖。没有修改E11候选、W/V或在主仓引入第三方产品源码。主仓保留自写探针/场景和证据；候选原代码及编译产物在临时目录，完整后端和前端均未启动。

可直接执行的纯本地入口：

```sh
python3 -B docs/evidence/feasibility/thin_core_probe.py
node --disable-warning=ExperimentalWarning docs/evidence/feasibility/canvas_ui_probe.mjs /private/tmp/workbench-donor-research/ddcat-ai__open-ai-canvas/source
```

[A草模](feasibility/thin_core_probe.py)只用标准库/合成SQLite，所有数据落临时目录。[TS探针](feasibility/canvas_ui_probe.mjs)用Node v22.23.2剥离类型并在VM运行原纯函数，外部URL/category辅助函数均为无IO替身，测试代码不运行React、fetch或供应商。

[B切片准备器](feasibility/prepare_canvas_slice.py)接受候选source根与一个**不存在的外部临时目录**，按source-map核每个原文件散列再复制，拒绝覆盖已有目录；例如：

```sh
python3 -B docs/evidence/feasibility/prepare_canvas_slice.py /private/tmp/workbench-donor-research/ddcat-ai__open-ai-canvas/source /private/tmp/workbench-feasibility/reproduction-slice
```

Go 1.25.0工具链及归档校验值在source-map。最小go.mod/go.sum也在其中；编译前在外部切片下载所列依赖，之后用清空环境、临时GOPATH/GOCACHE、GOTOOLCHAIN=local、GOWORK=off、GOPROXY=off编译：`go test -c -o <temporary binary> ./internal/repository`。运行编译产物时设置FEASIBILITY_SCENARIOS为本仓场景文件的绝对路径，参数为：

```sh
<temporary binary> -test.run 'TestFeasibility|TestTaskLeaseFencesExpiredAndReclaimedWriters|TestClaimTaskProviderCancellationOnlySucceedsOnce' -test.v
```

[B自写测试](feasibility/canvas_contract_test.go)有7个顶层函数（其中一个含两个Selected策略子测试），加两个上游测试共9个顶层通过。运行环境清空凭据，只访问合成临时SQLite；测试切片没有链接app/provider/网络客户端。嵌套macOS sandbox-exec被环境拒绝，未获OS禁网保证，不把此限制藏成“强隔离全应用测试”。

本轮证据的restart指SQLite连接重开；unknown只是状态/诊断及禁止再领取，未做真实供应商对账。A没有认证、预算、outbox投递、文件媒体、完整迁移/备份或多worker崩溃测试；B的依赖为最小切片，非完整上游锁。单个检查通过仅证明对应关系/原行为；不表示P0/P4/60集生产验收完成。原型、日志和source-map的边界统一见results.json。

[候选保全清单](feasibility/candidate-preservation.json)记录E12开始时2355个已下载源文件的散列、mode和mtime_ns；结束时库存及各项一致。W/V仍由E0与verify.py检查249个文件；没有重跑或覆盖E11测试及旧审计结果。

## E13 P0a 身份与命令验收

正式源码在 [核心](../../src/core.mjs) 与 [CLI](../../src/cli.mjs)，没有复制E12草模或第三方供体代码。测试使用临时合成SQLite，纯本地，无模型/供应商/用户数据。输入含 [固定JSON fixture](p0a/fixture.json) 及 [身份测试](../../tests/core.test.mjs)、[存储/多进程测试](../../tests/storage.test.mjs) 内的合成生成器。Node版本由 `.node-version` / package.json固定，无第三方依赖锁需要安装。

从主仓根运行：

```sh
npm test
npm run check
node docs/evidence/p0a/demo.mjs
node docs/evidence/p0a/verify.mjs
python3 -B docs/evidence/verify.py
```

已保存的 [results.json](p0a/results.json) 含目标源码/测试/fixture/相关权威文档的SHA256、Node/SQLite/系统版本、完整命令及退出码、TAP测试输出、实际断言计数和示例JSON。断言数由测试断言包装器在执行时计数，不按源码静态估算。验收器检查运行前后目标字节不变；后续重跑仅向stdout输出，不覆盖历史结果。结果文件本身不进入自身散列。

初始 [red.log](p0a/red.log) 是“重开重放仍只有一个身份和事件”测试在未实现命令时的预期失败（1项，退出1）；不是全部测试都经历RED的声明。四项隔离副本变异分别移除幂等参数校验、元数据预期版本校验、事件失败回滚及父类型约束，对应测试均以实际断言失败捕获，主源码不改写。变异运行退出1是检测成功，正常测试和验收器退出0。

证据覆盖：跨项目读写/事件隔离与拷错库拒绝；相同显示编号不合并身份；20进程同键仅一个对象/事件及20个独立身份；两请求争用同一元数据版本仅一成功；SQLite触发器注入事件写入失败后业务/收据一并回滚；关闭/新进程重放保持原返回；60集身份分页；非法路径/schema/字段及P0b/执行命令拒绝。示例直观输出一项目、一集、一次重放后的同一objectId、两条事件序号。

局限：仅AC01命令/查询/路径子集、AC04命令子集及AC02元数据并发补证；不关闭完整gate。没有P0b修订/分支/采用/成员认证、P0c导入、P0d备份；没有媒体文件、worker/outbox投递、真实服务、完整崩溃矩阵或浏览器。声音对象只有身份，60行不是生产规模验收。内置SQLite仍为实验性接口，发行/打包未验；本机根目录是受信配置，不防同OS用户恶意文件系统竞态。供体249文件保全仍由独立verify.py核验，旧日志保持原样。

## E14 P0b 修订与创作者确认验收

正式实现为 [核心](../../src/core.mjs)、[修订合同](../../src/revisions.mjs)、[内容库](../../src/content-store.mjs)、[批准网关](../../src/review.mjs) 和 [本机确认终端](../../src/review-cli.mjs)。复用P0a的事务/收据/事件，不复制供体实现。所有运行使用临时合成项目，只有text/v1正文及精确依赖，没有真实媒体、AI调用、导入或用户资产。

从仓库根复现（固定Node v22.23.2、Python 3标准库，无npm依赖）：

```sh
npm test
npm run check
node docs/evidence/p0b/demo.mjs
npm run evidence:p0b
python3 -B docs/evidence/verify.py
```

[验收器](p0b/verify.mjs)仅向stdout输出；[保存结果](p0b/results.json)记录源码/测试/fixture/权威文档SHA256、环境、精确命令、退出码、完整TAP、断言数、示例JSON和临时副本变异结果，并核对运行前后目标字节不变。后续复跑不覆盖该文件；既有E13及供体历史保持原样。[固定fixture](p0b/fixture.json)用于[可观察示例](p0b/demo.mjs)，其余输入由测试内生成，成员和正文均为合成数据。示例输出“候选产生但未采用→采用第一稿→分叉→采用第二稿→回退→锁定拒绝替换”及准确修订/决定/事件。

[初始RED](p0b/red.log)保存未实现P0b命令时两项测试的预期失败，不声称所有测试都测试先行。八项隔离变异分别制造候选偷偷采用、忽略expectedHead、绕过锁定、忽略过时输入、批准过期仍可用、忽略确认期间变化、事件失败提交部分事实、取消修订不可变保护；均由实际断言失败检出，主源码不修改。

| 范围 | 可观察证据 |
|---|---|
| AC02/04修订与并发子集 | [修订测试](../../tests/revisions.test.mjs)：两进程expectedHead竞争、两成员并发采用仅一成功、A→B→A旧请求拒绝、原样重放不重复决定、同键变参拒绝 |
| AC05确认与采用子集 | [网关/存储测试](../../tests/review-storage.test.mjs)：非成员/工具自报身份/跨项目/换动作/过期/重复消费拒绝、确认中变更拒绝、采用时重验上游；批准、预览不移动采用 |
| 本机明确确认入口 | [终端测试](../../tests/terminal.test.mjs)通过[Python伪终端](../../tests/review-terminal.py)运行真实review-cli：管道拒绝、取消无决定、呈现准确内容和成员、匹配本次确认码才能批准 |
| AC06分支/引用子集 | 分叉独立、显式多父合并、跨分支采用保留原谱系且不合并head、锁定/解锁/回退、VoiceProfile→AudioCue→EditPlan精确引用与传递影响、无关对象不失效、显式保留旧基线 |
| 事务与内容保留 | 事件注入失败回滚凭据消费/决定/选择/历史/收据；重开；正文hash/复用；DB不可变保护；损坏或缺失正文拒绝；无关正文缺失不阻塞独立采用；P0a schema增量升级保留原记录 |
| P0a回归 | 原有16项身份、分页、20进程分配/重放、隔离和事务测试继续通过 |

边界：上述是P0b子集验收，不关闭完整AC01～AC15或P0。批准测试使用合成受信适配器，终端测试使用自动伪终端，不是两位真人创作者试用；本机OS账户与确认宿主受信，不能抵御同账户任意代码执行或直接DB篡改。只支持文字提案；声音和编辑对象仅建立准确引用，未验证真实媒体schema、时长/时基、播放和装配。未实施P0c/P0d、批次/预算/worker、完整崩溃矩阵、产品UI、联网/跨设备身份、AI或媒体服务。新列表无分页，未进行长项目性能验收；SQLite接口仍实验性。供体249文件保全及文档文件链接由 [治理结果](p0b/governance.log) 单独记录，不能从功能测试推导。

## E15 P0c 解析导入与来源映射验收

实现为 [纯解析器](../../src/legacy-parser.mjs)及 [导入合同](../../src/imports.mjs)，通过原Core事务/CLI接入。使用本仓 [bridge JSON](bridge/synthetic-export.json)、[围栏MD](bridge/synthetic-export.md)和测试中的合成A/B、writer字面量，不运行旧系统，不复制供体实现或读取真实用户资产。

从主仓根复现（Node v22.23.2，原P0b伪终端回归另需Python 3标准库，无npm依赖）：

```sh
npm test
npm run check
node docs/evidence/p0c/demo.mjs
npm run evidence:p0c
python3 -B docs/evidence/verify.py
```

[验收器](p0c/verify.mjs)只输出stdout；[保存结果](p0c/results.json)含稳定目标SHA256、Node/SQLite/OS、完整命令及退出码、TAP/断言计数、示例输出和六项临时副本变异。运行前后核对目标字节不变，后续复现不覆盖该历史文件。[初始RED](p0c/red.log)记录导入查询尚未接入时三项测试的预期INVALID_QUERY失败，不宣称每个测试均已保留红阶段日志。旧E13/E14不重写。

| 验收子集 | 可观察证据 |
|---|---|
| AC01项目/来源边界 | [导入测试](../../tests/imports.test.mjs)：两个项目复用同一来源命名空间仍各自分配目标；不能读取另一项目artifact；namespace绑定分支、格式和旧sourceProject；不同sourceSnapshot可分别查询 |
| AC02旧稿保留 | 含`-v1-`来源标签不参与解析；writer显式新版本创建子修订，旧正文及采用不变；同号覆盖、改集关系、本地候选head变化列冲突 |
| AC03解析/预演 | [解析测试](../../tests/legacy-parser.test.mjs)：JSON/围栏MD、A/B行序与重复对白、多行writer；非法ID、重复键/实体/别名、speaker/变体/集场关系、空镜、负时长等源位置诊断；未知字段/长对白/超旧时长规则保留原值；畸形嵌套不抛裸TypeError |
| AC04导入幂等 | 原命令重放、不同命令与8进程争用返回同一ImportReceipt；JSON/MD保留各自原文而复用实体；历史输入重放不回退当前候选；预演过时阻断 |
| 原子性/溯源 | 预演前后对象、事件、磁盘字节不变；v2预演不迁schema；注入事件失败回滚全部导入表及对象/修订；来源字节损坏/丢失拒绝；映射/收据/原文元数据不可变；重开可查 |
| 原核心回归 | P0a身份/20进程/隔离与P0b修订/确认/采用/分叉测试继续执行；schema v1/v2增量升级不改原历史事实 |

六项变异分别忽略过时预演、允许writer同版本改正文、忽略namespace绑定、忽略Document原集归属、事件失败提交部分导入、忽略原文字节散列；均要求真实测试断言捕获，不靠源码字符串存在判断通过。[示例](p0c/demo.mjs)显示初次create、导入后的reuse、同一receiptId、原文一致、全部Selection为空，以及非法speaker/负时长的拒绝预演。

范围限制：这些是P0c及原核心回归，未关闭完整P0、AC03/P3媒体合同或AC13备份恢复。结构化源的内容/集合变化仍需显式映射决定，A/B无注册表speaker保持未解析；writer current.txt/notes/分叉历史、多版本自动排序、DOCX/PDF、非UTF-8、旧视觉DB/媒体/jobs均未迁移。只验证合成文字，未做真实迁移、人审试用、AI/媒体服务、UI、生产任务、完整崩溃/恢复或规模性能；输入合计512 KiB、来源列表暂未分页。供体249文件与本地文档链接保全另见 [治理结果](p0c/governance.log)。

## E16 P0d 一致性备份与离线恢复验收

实现为 [备份/校验/恢复](../../src/backup.mjs)及 [本机CLI](../../src/backup-cli.mjs)，合同见 [P0d](../domain.md#p0d-一致性备份与新目录恢复合同)。使用当前schema，不升级源库、不操作供体、不访问真实资产。复现需要Node v22.23.2、macOS sandbox-exec及原P0b回归使用的Python 3，无npm依赖：

```sh
npm test
npm run check
node docs/evidence/p0d/demo.mjs
npm run evidence:p0d
python3 -B docs/evidence/verify.py
```

[验收器](p0d/verify.mjs)只向stdout输出。[保存结果](p0d/results.json)包含目标源码/测试/fixture/权威文档SHA256、环境、命令/退出码、完整TAP、83项测试/495次断言、8项变异及离线恢复示例，并确认运行前后目标字节不变。后续运行不要覆盖该文件或E13～E15历史证据。[初始RED](p0d/red.log)记录尚未实现createBackup时的预期失败；后续测试不宣称全部有独立保存的红阶段日志。独立只读审查发现并复现了一种遗漏的Slack token格式；增加拒绝规则和回归后通过，未以扫描器替代已知认证存储的结构化排除。

[合成fixture](../../tests/p0d-support.mjs)建立两名成员、两分支、六修订、两次writer导入、原始CRLF字节、准确依赖、A→B→A采用/锁定、尚未消费批准、未引用内容（含非UTF-8字节）及pending文件。示例对18张表的保留事实、10个内容文件逐表/逐字节比较；认证的三类散列列按合同不可登录化，其余字段及关联事实保留。[隔离子进程](../../tests/p0d-restore.mjs)在OS禁原根/禁网络环境中先证明读取和套接字均失败，再只给restore传入备份和新目录；expected.json仅用于恢复后的独立对比，不参与重建。重建后Core重开查询全部修订和导入收据。

| 验收范围 | 可观察证据 |
|---|---|
| 一致快照/完整事实 | [31项P0d测试](../../tests/backup.test.mjs)：未checkpoint WAL包含已提交事实；并发writer持锁时备份等待；全部表/序列、分支基线、采用/回退、来源映射、收据与事件恢复相等 |
| 完整字节 | 所有被引用、未采用、未引用、pending文件清单及大小/hash；非UTF-8字节保持；丢失或散列错误、符号链接及未知文件名拒绝 |
| 包与恢复边界 | DB/schema/manifest/COMPLETE及准确文件集合校验；清单删改、额外文件、未知schema、跨项目、父链错误及外部结构化引用拒绝；恢复只写新目录，原始事实和内容不变 |
| 凭据排除 | 配置、原始token和散列均不入包；fresh DB不含已删除秘密的freelist残留；旧会话/未消费批准失效，新可信会话可用；识别嵌入秘密时拒绝整包，不改正文 |
| 历史schema与回归 | v1/v2不迁移即可备份恢复，v3覆盖导入；全套P0a/P0b/P0c回归，包含原20进程和可信终端检查 |

八项变异在临时源码副本分别制造：漏备未引用/pending、忽略blob散列、忽略缺失引用、绕过嵌入凭据拒绝、放行外部引用、覆盖已有恢复目录、越过未提交writer取快照、漏掉未知media目录。每项都由实际断言失败检出，不修改主源码。

[一次失败的完整运行](p0d/regression-failure.json)原样保留：P0d检查与8项变异通过，但旧P0a的20进程同键重放失败。在`18c46d3`临时副本上，仅增加CLI错误详情和断言诊断，8次有界复现中的第8次捕获Core读取临时 `metadata.sqlite-shm` 时的ENOENT；见 [原始基线诊断](p0d/baseline-diagnostic.json)。根因是旧safePath的存在检查/lstat间文件被并发连接关闭删除。源仓未修复该范围外并发问题；最终单次全套通过不证明竞态消失。完整运行证据和这个限制应一起解读。

若在Agent外层沙箱内出现 `sandbox_apply: Operation not permitted`，是无法启动二层OS隔离器；应在允许启动sandbox-exec的宿主上下文执行同一命令。未运行隔离gate时不能报告通过，也不能为该环境限制移除拒绝规则或改产品。保存证据的运行已成功启动OS隔离器。

边界：完成的是AC13当前领域核心子集；未来图/视频/音频AssetRevision、外部本地/供应商托管文件、voice资源、交付快照和NLE依赖需要专用schema/物化/闭包验证。普通正文网址是文字，不等同已下载资源。已知认证配置与表按结构排除；任意未标记/编码秘密不可能仅靠文本扫描保证识别。包无加密/签名，不抵御同时重写整个包或同OS用户恶意竞态；备份持写锁、全表读入内存，未做真实规模、长期档案、整机断电/完整P5矩阵、真人使用或媒体服务验收。未进入P1、不commit。供体249文件及本地文档链接保全另见 [治理结果](p0d/governance.log)。

## E17 P0 组合收口与并发稳定性

本节绑定同一当前版本的P0a～P0d，不叠加历史分包通过结果代替组合验收。实际修复前基线是`3e2dae0`，已包含P0d；E13～E16及其中的旧失败原样保留。当前范围为纯本地text/v1、已知schema v1/v2/v3、显式UTF-8导入与全量内容备份，不进入P1。

```sh
node docs/evidence/p0/reproduce.mjs
node docs/evidence/p0/demo.mjs
npm run evidence:p0
python3 -B docs/evidence/verify.py
```

[修复前原始结果](p0/before.json)由 [复现器](p0/reproduce.mjs)采集：在临时git archive副本连续3轮执行新回归，查询、写命令、备份均由真实SQLite最后连接关闭删除SHM后触发ENOENT。随后保持原20进程重放/20进程分配测试强度，仅在副本添加CLI错误输出和断言诊断，26轮中3轮捕获自然SHM ENOENT。复现器上限100轮、捕获3轮自然失败提前结束；未修改原库、测试断言或调度机制。历史P0c无P0d基线的同因复现见E16。

修复将Core及备份源sidecar检查改为单次lstat，只在允许缺失的位置接受ENOENT。仍逐项检查WAL/SHM/journal；链接、悬空链接、目录、FIFO及EACCES/EIO/ENOTDIR拒绝。备份必需路径不变，Core原建项目/缺项目规则不变。[15项针对性回归](../../tests/sidecar.test.mjs)用真实SQLite关闭制造精确交错，只有时序定位和异常注入位于测试；不在产品添加测试钩子，不重试整条业务命令。该边界仍不防拥有同OS账户任意执行权限的恶意目录替换。

[组合验收器](p0/verify.mjs)与 [保存结果](p0/results.json)记录运行时/SQLite/设备、所有相关源码/测试/fixture/权威文档SHA256、准确命令、退出码、断言数、原始TAP及结果：100轮原并发测试（每轮20重放+20独立分配，共4000个并发工作进程，不含重开）、20轮sidecar回归、10轮全套98项/600次断言、3轮组合流程，以及同一版本四个分包验收器。原4+8+6+8项变异全部检出；新增4项分别移除Core/备份sidecar检查和吞掉两入口非ENOENT错误，也全部由断言检出。目标在采集期间保持不变。后续运行仅stdout输出，不覆盖已保存的before/results或历史分包证据。

| P0 gate | 同一版本的可观察证据 |
|---|---|
| AC01 | 两项目复用旧ID及source namespace仍产生不同对象；跨项目对象、原文、父引用、事件及路径拒绝；sidecar安全负例保留 |
| AC02 | 特殊`-v1-`名称、旧正文hash不变、同号源冲突、空正文拒绝、20进程分配、expectedHead竞争；两成员并发采用只有一成功 |
| AC03 | JSON/围栏MD、A/B、writer显式版本；坏JSON、重复ID/别名、speaker/变体/集场错误、空镜头、时长/长对白给可定位诊断，预演不落盘 |
| AC04 | 命令及导入收据跨进程重放保持相同映射；新版本形成子修订、旧原文及采用保留；失败事件全事务回滚 |
| AC13 | 已知schema全部事实、18张表及全部blob保全；源DB散列/关系/字节不变；禁原根/禁网络后仅用包恢复到新目录；缺失/损坏/外部引用/凭据/未知资源/覆盖目标负例拒绝 |

[组合流程](p0/demo.mjs)在一个连续合成项目串联原始writer历史、采用/回退/分支、两项目同源导入、20进程导入重放、JSON/MD复用、同号/坏JSON诊断、两作者竞争与备份。OS隔离子进程验证18张表保留事实和24个blob（含未引用和pending）逐项相等，并以Core重开全部修订及导入收据。认证散列仍按P0d合同禁用，其余事实不丢；预期文件只用于恢复后的比较，不参与恢复。单项解析/安全/恢复负例由全套测试覆盖，不把组合示例冒充每个负例的替代。

首次全套试跑仅因外层Agent沙箱拒绝嵌套sandbox_apply而未通过；正式采集在允许启动sandbox-exec的宿主上下文运行，保留OS拒绝原根读取及网络的实际断言，没有删除或跳过gate。重复次数是有界稳定性证据，不宣称数学上消除所有并发风险。P0完成不包含P1工作区UI、P2 Codex执行、P3专用媒体/声音schema与扩展迁移、P4任务/预算/供应商、P5完整崩溃/规模/交付、P6真实迁移与创作者试用。治理检查见 [本轮结果](p0/governance.log)。

## E18 P1a 创作文档与作者合同

本节只验收[delivery的P1a-01～08](../delivery.md#p1a-创作文档与作者合同)，基线为`d4729b5`已完成P0；目标由文件SHA256绑定。实现见[creation](../../src/creation.mjs)、[Core](../../src/core.mjs)与[合同](../domain.md#p1a-创作文档与作者合同)。短片和连载共用原Document/Revision/Branch，Episode可选，未接UI/AI/媒体或真实资产。

```sh
node docs/evidence/p1a/demo.mjs
npm run evidence:p1a
npm run evidence:p0
python3 -B docs/evidence/verify.py
```

[P1a验收器](p1a/verify.mjs)的[保存结果](p1a/results.json)包含环境、源码/测试/权威文档SHA256、准确命令、退出码、108项测试/717次断言的原始输出、语法检查、OS隔离示例与8项变异。新增[10项行为测试](../../tests/creation.test.mjs)覆盖用途/归属、顺序/关联独立变更及冲突、事务回滚、可信作者/会话/幂等、旧schema升级及恢复。测试先证明缺少新合同；人审历史排序回归也先复现逻辑恢复后顺序变化，再改为持久事件序号。变异分别破坏用途读取、改集关系、version检查、人工作者、会话有效期、旧数据语义保留、作者备份及历史排序，全部由实际断言检出。

[演示](p1a/demo.mjs)包含两个独立合成作品：短片0集/5文档，连载60集/64文档。两位本机受信合成成员编辑同一目标后作者不同，预览/批准/采用/锁定/解锁/回退/分叉沿用P0；修改第12集顺序与一个剧本的关联，不改其他集和文档。关闭连接重开后，短片仍无Episode或占位对象。备份分别恢复20张表、7/66个blob、13/72项正式查询；子进程由macOS sandbox-exec实际禁止原根读取与网络，恢复只获得备份路径和新目录。测试预期文件只用于恢复后比对；另由回归证明旧会话在恢复副本中不可编辑，重新签发有效成员会话后可重放本人命令。

[P0组合复验](p1a/p0-regression.json)使用原[p0验收器](p0/verify.mjs)在本轮源码运行100轮原20重放/20分配（4000个并发工作进程）、20轮sidecar回归、10轮当前全套、3轮P0组合恢复，以及四个P0分包验收器和原30项变异，全部通过。它验证本轮修改未破坏P0合同，不重写E13～E17。P0各历史验收器的范围说明保持其原分包边界；实际当前表数由输出反映（v4为20张），旧日志18表不改写。

旧v1/v2已有回归继续验证；新v3样例先恢复旧schema包、逐表核对升级前后旧数据，再显式分类。旧文档用途为unspecified、顺序为null，旧工具作者/导入来源/采用/收据/字节不变。备份增补v4白名单和新关系校验，仍拒绝缺失/损坏/未知资源/越界路径，不复制凭据。

两份验收结果采集期间目标保持不变；结果采集后只更新CURRENT及本索引的完成状态，其他绑定文件散列保持一致。治理检查见[本轮结果](p1a/governance.log)，包括供体249项身份和本地文件链接。首次完整试跑的OS gate在外层沙箱遇到sandbox_apply限制；正式验收在允许启动隔离器的宿主执行，未跳过gate。60集只是合成组织/恢复正确性，不是性能、真人创作、联网认证或AI质量验收；SQLite仍实验性，媒体闭包/完整崩溃/发行等保持后续gate。本轮没有commit、push、deploy或供体执行。
## E19 P1b 单人最小创作闭环

本节验收[delivery的P1b-01～09](../delivery.md#p1b-单人最小创作闭环)，基线`ac21034`已含P0/P1a；目标由文件SHA256绑定。实现为[本机宿主](../../src/workspace.mjs)、[实际编辑器](../../web/workspace.js)和Core同事务工作区读模型；无新schema、第二份正文或AI。

```sh
npm run workspace:demo
node docs/evidence/p1b/browser.mjs
npm run evidence:p1b
npm run evidence:p0
python3 -B docs/evidence/verify.py
```

[验收器](p1b/verify.mjs)与[保存结果](p1b/results.json)记录环境、绑定文件散列、113项/759次断言原始输出、源码/浏览器代码语法、真实Chrome版本、浏览器原始结果、P1a验收器及7项P1b隔离变异。正式采集使用`node docs/evidence/p1b/verify.mjs docs/evidence/p1b/screenshots`；截图以散列绑定，后续复验只输出stdout，截图选新目录，不覆盖历史证据。

新增[5项HTTP行为测试](../../tests/workspace.test.mjs)覆盖可信作者/幂等、保存/批准/采用分离、输入引用保留、会话失效、事务回滚、过时头、取消/事实变化、私有配置、Host/Origin/cookie/参数边界。7项变异分别将人工编辑改成tool、丢输入引用、打开审阅即批准、移除Origin校验、移除访问cookie、把候选显示成采用、把较旧审阅目标切到最新候选，均由对应断言检出。后两项运行真实浏览器，不仅检查字符串。

| Gate | 可复核观察 |
|---|---|
| 01 | [浏览器验收](p1b/browser.mjs)实际点击作品/文档，比较编辑正文与Core查询；短片无Episode |
| 02 | 保存得到新revisionId，旧候选完整查询不变，人工作者actorId正确 |
| 03 | 保存、取消、批准阶段selection始终保持原值，界面候选/采用分别核对 |
| 04 | 左右完整revisionId、正文差异可见；批准旧候选后仍选同一ID；[短片比较](p1b/screenshots/short-film-comparison.png)、[连载比较](p1b/screenshots/serial-comparison.png) |
| 05 | 对显示的准确正文输入确认短语，分别批准再采用；核对revisionId、成员及decisionId |
| 06 | 关闭标签页按原作品/文档地址重开，完整查询相同，三份历史/未采用候选保留；[短片重开](p1b/screenshots/short-film.png)、[连载重开](p1b/screenshots/serial.png) |
| 07 | 两场景走相同浏览器/HTTP/Core函数，Episode计数分别0/1，不伪造集 |
| 08 | 键入未保存内容后强制终止独立Chrome并停止/重启宿主，事实相同；重新编辑得到第四份候选，采用仍保持 |
| 09 | UI写入后两项目分别OS禁原根禁网络恢复，20表/4blob/工作区查询相等；全套、P1a和P0组合复验保留既有保证 |

[P0组合复验](p1b/p0-regression.json)使用原验收器，含100轮原20重放/20分配、20轮sidecar回归、10轮当前全套、3轮组合恢复、四个分包验收器及原30项变异。P1a原8项变异、零集/60集合成恢复及旧v1/v2/v3兼容回归也重新执行；P1b没有新迁移，不重解释旧事实。E13～E18原结果保持不变。

两份结果采集期间绑定目标保持不变；[治理结果](p1b/governance.log)检查供体249项文件身份与本地链接。嵌套sandbox-exec及Chrome在允许启动的宿主权限下执行，保留原根/网络拒绝的实际断言。全部是合成成员/文本上的实际浏览器、HTTP、SQLite及OS隔离验证，不是创作者真人可用性、媒体、任意崩溃点或完整P1验收。未保存正文无草稿持久化，30分钟成员会话需重启宿主；完整布局/导航/人审、分叉/合并、多成员及跨设备体验仍待后续P1。本轮没有Git历史操作、外部发布或供体执行。

## E20 P1c 作品组织与连续阅读

对应[delivery的P1c-01～09](../delivery.md#p1c-作品组织与连续阅读)，基线为已提交P1b的`06ccd40`。实现见[聚合读模型](../../src/organization.mjs)、[Core](../../src/core.mjs)、[本机宿主](../../src/workspace.mjs)和[浏览器工作区](../../web/workspace.js)，无新增schema或持久整本正文。

```sh
node docs/evidence/p1c/browser.mjs
npm run evidence:p1c
npm run evidence:p0
python3 -B docs/evidence/verify.py
```

[验收器](p1c/verify.mjs)保存稳定文件散列、环境、全套原始输出、源码/测试/浏览器语法、真实Chrome双场景、P1b（含P1a）复验及7项隔离变异。[行为测试](../../tests/organization.test.mjs)覆盖207文档全量发现、正式selection与候选分离、无写入阅读、重复标题/多剧本/空缺、版本/位置冲突、幂等、回滚与重开。[浏览器验证](p1c/browser.mjs)在合成短片/连载中实际定位各用途文档、修改用途/单集顺序/剧本绑定、连续阅读进入保存/比较/明确批准采用，并强制结束Chrome和重启宿主。两项目再分别在OS禁原根禁网络下恢复全部表/blob及目录/阅读/全部文档正式查询。

[P1c正式结果](p1c/results.json)为117项测试/1013次断言及7项变异全部通过，嵌套P1b原7项及P1a原8项变异通过。[P0组合复验](p1c/p0-regression.json)也通过。正式采集命令为`node docs/evidence/p1c/verify.mjs docs/evidence/p1c/accepted-screenshots`；[短片阅读](p1c/accepted-screenshots/short-film-reading.png)与[连载阅读](p1c/accepted-screenshots/serial-reading.png)由结果中的散列绑定，后续运行不能覆盖。

| 用户验收项 | 实际证据 |
|---|---|
| 1 完整发现 | 207文档覆盖全用途和旧未分类；Chrome按ID定位并打开资料/设定/大纲，完整目录与Core相等 |
| 2 正式组织 | 重名Episode依ID区分，position排序，scriptIds来自正式归属/用途；未排序/未绑定及多方案明确展示 |
| 3 局部影响 | UI将指定集12→35、指定剧本换绑，核对其余对象和所有修订/采用/正文不变；占位/过时/事务回滚及丢响应同键重试通过 |
| 4 无第二正文 | 阅读前后全表及字节相等；每片段有Document、revisionId及原Revision，无新增表 |
| 5 正式与候选 | 正式阅读仅取selection，两个分集均有正式内容；缺稿不取head，候选在比较界面可见，明确采用后重新读取变化 |
| 6 零集短片 | 同一目录/阅读/编辑路径；用途修改、关闭重开和OS恢复后仍零Episode |
| 7 P1b闭环 | 点击阅读片段进入具体文档，保留该revision比较目标；保存、比较、分别批准/采用通过，旧P1b真实Chrome场景原样复验 |
| 8 重开 | 强制结束独立Chrome并重启宿主，以阅读路由重进，完整目录/用途/归属/顺序/绑定/采用修订查询相等 |
| 9 回归恢复 | P0组合、P1a/P1b验收及新增负例；两项目分别20表、6/9blob、7/10正式查询在禁原根禁网络下恢复一致 |

[首轮结果](p1c/initial-validation.json)及其`screenshots/`保留试跑事实：功能、全套、P1b/P1a均通过，删除版本检查的变异使测试访问不存在的error字段而非断言失败，检测器因此未计通过。最终改为可选访问后产生明确断言失败，并补强跨集正式正文与丢响应重试场景；这不是产品故障或跳过gate。P0组合继续执行原100轮并发、20轮sidecar、10轮全套、3轮组合恢复及四分包原30项变异。历史E13～E19不重写。全部为合成身份/文字的本机自动验证，仍不等于真人可用性、AI或实际连载生产规模。

两份正式验收采集期间绑定文件均未改变；完成后只替换CURRENT状态及本索引的结果说明，这两个文档的散列会与采集前快照不同，其余绑定源码/脚本/合同保持相同。治理检查见[本轮结果](p1c/governance.log)，供体249项身份及本地文件链接通过。实现未commit/push/deploy，没有真实资产或AI/媒体外部调用。尚需后续P1验证真人导航/长文阅读、阅读位置保持、多方案选择、批量重排、分叉合并与多人冲突；草稿恢复、成员续期、键盘及可访问性交互继续保留。


## E21 P1d 工作草稿、版本留存与创作分叉

实现与验证入口为[drafts.mjs](../../src/drafts.mjs)、[行为测试](../../tests/drafts.test.mjs)、[HTTP回归](../../tests/workspace.test.mjs)、[真实Chrome场景](p1d/browser.mjs)及[组合验收器](p1d/verify.mjs)。仅使用临时合成文字和成员，不调用AI/媒体，不迁移真实资产。

覆盖10项用户验收：连续草稿防丢而不造版本、正常关页及强退/重启恢复、显式UUID版本留存和可信作者、展示身份独立、任意历史起点、继续与采用分离、未采用路径保全、零集短片/连载同模型、其他文档事实独立，以及旧P0～P1c与新增事实的恢复。Core每类作品30次连续草稿更新，Chrome每类8次正常自动保存，并分别注入草稿/版本/方向响应丢失后同键重试。

[首轮结果](p1d/initial-validation.json)记录124项/1143次断言、真实浏览器及P1c/P1b/P1a均通过；9项新变异中8项产生断言失败。漏草稿变异对旧v4包错误添加不存在的新表条目，被备份一致性校验拒绝，故未满足检测器的断言失败条件；已将变异限定为已有草稿表的schema，不修改产品或放宽gate。最终验收保持历史E13～E20不变。

恢复边界：服务已确认的当前草稿、方向及来源随同库备份保全，未确认输入/设备损坏/完整断电矩阵不保证。每方向一份当前草稿；不保留每次自动保存的正文历史，元数据收据/事件仍增长。真人长期编辑、自动保存节奏、版本命名/归档、长历史可用性、协作和复杂合并仍待验证。


[最终结果](p1d/results.json)由`node docs/evidence/p1d/verify.mjs docs/evidence/p1d/screenshots`采集：124项测试/1143次断言、全部语法检查、9项P1d变异通过；嵌套P1c/P1b/P1a及其7/7/8项变异全部通过。真实Chrome版本153.0.8010.53，[短片截图](p1d/screenshots/short-film-directions.png)与[连载截图](p1d/screenshots/serial-directions.png)由结果中的SHA256绑定。两类场景分别22表、8/11个blob、7/10项查询在OS拒读原根、拒绝网络的独立恢复进程中逐项一致。

| 用户验收项 | 实际可核验证据 |
|---|---|
| 1 连续编辑不造版本 | Core每类30次、Chrome每类8次草稿保存；原2个Revision及selection不变，每写法仅一行当前草稿 |
| 2 中断后恢复 | 普通关页恢复草稿；Chrome SIGKILL、宿主close后重新启动保留原/新写法的未留存草稿；未发送输入故障在P1b回归继续验证 |
| 3 显式留存 | 同一事务留存新UUID、准确父链/inputs/human作者并推进草稿基线；旧Revision完整查询相等，丢响应同键重放不多建 |
| 4 身份独立 | 不使用V序号；改文档名称/显示编号不改历史UUID/正文/父链，原触发器拒绝Revision更新/删除 |
| 5 历史新起点 | UI从非最新初稿建立命名写法，sourceRevisionId和创建者可查，原后续版本不变；创建方向自身不造Revision |
| 6 继续与采用 | 新方向连续两次显式留存期间正式selection不变；分别确认批准/采用后才指向选定版本 |
| 7 未采用保全 | 采用新方向后历史列表全等，原方向继续草稿仍可切换恢复，未采用版本来源/作者/内容可查 |
| 8 同一模型 | 零Episode短片与三Episode连载剧本使用同一草稿/版本/方向UI、HTTP、Core、schema |
| 9 文档独立 | 对所有其他文档逐项比较document/state/revisions/directions/reviews/selections相等；正式阅读只消费selection |
| 10 回归恢复 | 当前全套、P1c/P1b/P1a、旧schema回归和新增草稿/方向OS恢复；下述P0组合全通过 |

[P0组合复验](p1d/p0-regression.json)由`node docs/evidence/p0/verify.mjs`采集：100轮40进程、20轮sidecar、10轮124项/1143次断言、3轮组合恢复、四个分包原26项及sidecar 4项变异通过，没有跳过gate。两份最终证据绑定文件在采集期间均未变；采集完成后仅更新CURRENT和本索引为最终结果，因此这两个文档的散列对应采集前状态，其余绑定文件保持相同。治理结果见[governance.log](p1d/governance.log)。


## E22 P1e 小团队协作与冲突保护

实施入口：[collaboration.mjs](../../src/collaboration.mjs)、[协作行为测试](../../tests/collaboration.test.mjs)、[合成成员fixture](../../tests/collaboration-fixture.mjs)、[真实Chrome验收](p1e/browser.mjs)、[组合验收器](p1e/verify.mjs)。范围及13项合同见[P1e gates](../delivery.md#p1e-小团队协作与冲突保护)。历史E13～E21结果保持原样；旧验收脚本只适配新schema或对应断言/变异定位，不降低gate。

[首轮结果](p1e/initial-validation.json)保存129项/1303次断言、Chrome和P1d/P1c/P1b/P1a全部通过的原始输出。11项P1e变异中6项满足严格断言失败要求，其余5项先解引用错误形状而产生TypeError；已改为可空错误码及显式草稿存在断言，不放宽检测器。[P1e验收结果](p1e/results.json)已通过130项/1317次断言、11项新变异及P1d/P1c/P1b/P1a原9/7/7/8项变异。

证据须包含至少三独立浏览器配置、7成员接口验证、同基线并发、成员草稿、准确作者/来源、人审发起会话绑定、第三成员后进入、冲突正文复制后历史分叉、正常关页及浏览器/宿主重启、OS禁原根禁网络恢复。最终结果与P0组合分别保存在本目录，不覆盖历史文件。成员配置为受信本机操作者私下分发凭据，不冒充远程实名或真人长期使用；团队采用权/角色/会签、草稿分享、通知和归档规则仍未冻结。


[P0首轮组合结果](p1e/p0-initial-validation.json)记录100轮40进程、20轮sidecar、十轮130项/1317次断言、三轮组合恢复均通过；P0a/P0b/P0c原回滚变异仍定位到不执行命令写入的旧catch，未检出预期故障。已仅更新三处变异字符串以命中实际命令回滚分支，保留原有失败回滚断言及严格检测器，产品源码未变。P1e结果的源码/测试散列保持有效；它绑定的这三个旧验收脚本散列为修正前，最终P0组合结果绑定修正后的脚本。CURRENT和本索引在采集后更新状态。


[最终P0组合复验](p1e/p0-regression.json)全通过：100轮原20重放＋20分配（4000个并发子进程）、20轮sidecar、十轮全套（每轮130项/1317次断言）、三轮组合恢复、四个分包原26项与sidecar 4项变异。两份接受结果中的产品源码/行为测试散列完全相同；只有上述旧验收器定位修正及状态文档采集时点不同，未改写已保存证据。

P1e结果由`node docs/evidence/p1e/verify.mjs docs/evidence/p1e/screenshots`采集，Chrome版本153.0.8010.53。截图：[短片冲突全文](p1e/screenshots/short-film-conflict.png)、[连载冲突全文](p1e/screenshots/serial-conflict.png)、[短片准确决定](p1e/screenshots/short-film-decisions.png)、[连载准确决定](p1e/screenshots/serial-decisions.png)；字节SHA256见results.browser.stdout.screenshots。两场景各23表、5个blob、3项正式查询在OS明确拒读原根及拒绝网络后逐项相等。治理检查见[governance.log](p1e/governance.log)。

| 用户验收项 | 实际证据定位及结论 |
|---|---|
| 1 独立可信身份 | results.suite中的capabilities用例及browser：3独立Chrome配置、7成员HTTP；作者从会话派生，冒名/串号/跨成员同键重放拒绝 |
| 2 同权威作品 | shared authority用例同时请求同一host的文档/阅读，正式revision、采用、组织和历史相等 |
| 3 旧基线并发 | Promise.all两成员留存仅一成功，另一HEAD_CONFLICT；组织旧expectedVersion拒绝；无虚假线性父链 |
| 4 双方全文保全 | winner Revision不变，loser草稿及edit_conflicts全文不丢；同键重试恢复ID相同；Chrome复制后另起写法、不自动采用 |
| 5 草稿隔离 | 文档/方向/actor复合键；每成员只读自己的草稿/冲突，同成员多窗口及首次空基线冲突保留文本 |
| 6 不可变版本 | 保存结果准确UUID、author、parent/inputs；旧Revision查询及触发器回归不变 |
| 7 多人分叉 | 第三成员从非最新初稿开方向；第二成员从冲突原基线另起写法；原head/他人草稿/selection不变 |
| 8 决定准确 | browser由第三成员批准、第一成员采用第二成员恢复稿；target/action/actor可查；跨客户端confirm被拒绝 |
| 9 第三人加入 | browser.scenarios第三独立配置在前两人冲突后进入，读取共同稿、创建本人方向/Revision并审阅 |
| 10 同模型 | zero-Episode short film与serial共享UI/HTTP/Core/schema，前者episode_positions为空 |
| 11 关闭重开 | 普通关页及全部Chrome SIGKILL/host重启；取回自己的冲突正文，准确采用/作者/来源和阅读目标一致 |
| 12 备份恢复 | browser.offlineRestore逐表/字节/查询对照；shared authority恢复后重建3成员会话；populated v5保全旧草稿作者/基线/计数并拒绝关系篡改 |
| 13 原保证 | 130项当前全套、P1d/P1c/P1b/P1a及原变异通过，P0最终组合全通过；未改不可变Revision/保存采用分离/组织阅读/恢复语义 |

当前成员/会话模型及许可详见[domain](../domain.md#p1e-小团队协作与冲突保护)。最终团队采用权、会签、固定角色和复杂审批仍未冻结；跨设备登录、主动分享草稿、变更通知、冲突记录归档、会话续期、长历史与真实协作习惯待真人长期使用。保全边界为服务已确认的草稿/冲突正文；未送达输入、硬件丢失或任意断电不在合成证据结论中。


## E23 P1f P1组合验收与恢复

入口：[组合浏览器路径](p1f/browser.mjs)、[独立权威服务进程](p1f/host.mjs)、[组合验收器](p1f/verify.mjs)。合同为[13项P1f gate](../delivery.md#p1f-p1组合验收与恢复)，当前结论见[CURRENT](../CURRENT.md)。使用同一真实工作区中的零Episode短片和三Episode连载，三个独立Chrome配置；不把合成操作描述为真人长期使用。

首次失败及修正原因保存在[initial-validation](p1f/initial-validation.json)、[second-validation](p1f/second-validation.json)、[third-validation](p1f/third-validation.json)：分别为新脚本错误要求干净草稿按钮可用、错误把共享branch计数当成其他文档事实、macOS localhost沙箱允许通配绑定而导致隔离探针误判。正文/修订/成员草稿/采用隔离仍严格比较，重启/恢复仍比较完整正式查询；原P0全禁网络恢复及P1a～P1e gate不改。第三次修正用OS拒绝TEST-NET-1非回环连接的EPERM作独立探针，不发送应用数据。

组合场景先准备作品级资料与其他Episode草稿作为对照；目标操作全部经浏览器：组织、阅读进入编辑、自动保存、不可变版本、历史比较、方向继续、批准/采用、双成员并发、第三成员进入、手工取回冲突另起方向。关闭全部浏览器并SIGKILL权威服务进程后，以新进程核对全部工作区查询。备份在OS禁原根/禁全部网络下恢复全表/blob/查询；恢复服务继续禁原根且仅允许localhost连接，重新私下签发会话，再由真实浏览器编辑/保存/批准/采用新Revision，核对准确父链、成员及旧历史不变。

最终采集使用`node docs/evidence/p1f/verify.mjs docs/evidence/p1f/screenshots`；嵌套完整P1e（含P1d/P1c/P1b/P1a）和未削减的P0组合验收，绑定运行时文件散列。结果与截图使用新路径，不覆盖旧E13～E22。最终结果见下表。


[最终P1f结果](p1f/results.json)为单次组合采集，`results.passed=true`，Node v22.23.2、Chrome 153.0.8010.53。`browser.stdout`解析为两条完整场景；`p1e.stdout`解析为原P1e及嵌套P1d/P1c/P1b/P1a结果；`p0.stdout`解析为本轮P0完整组合回归。每层保留命令、退出码、stdout/stderr及源文件SHA256。运行期间所有绑定文件相同；采集后仅CURRENT及本索引更新最终状态，其余绑定文件不变。

| 用户验收项 | 本轮实际证据与结果 |
|---|---|
| 1 零Episode完整路径 | browser.scenarios[0]：资料/设定/大纲导航→阅读进入剧本→自动保存→显式版本→历史比较→从初稿分叉→沿方向两次留存→批准/采用→正常关页重开；恢复后仍0集 |
| 2 连载完整路径 | scenarios[1]：3集、8文档；顺序12→35、目标剧本绑定到位置30的Episode；阅读进入编辑/草稿/版本/方向/采用再返回阅读；其他文档的document/state/revisions/directions/conflicts/reviews/selections逐项不变，包含预置未留存草稿 |
| 3 四层分离 | 草稿后revisions精确相等；保存/新方向后selection仍原值；批准后selection不变、明确采用后才变；方向内保留未留存草稿而阅读仍取已采用Revision |
| 4 并发与分叉 | 两Chrome同基线，胜方留存后另一方旧基线失败；冲突全文与原基线持久、编辑区不丢，复制到历史方向后形成正确父链，不自动采用；作者与实际会话一致 |
| 5 第三成员 | 第三个Chrome配置在历史/方向/人审/冲突均存在后进入；读取胜方版本、从初稿创建本人方向和Revision，并批准第二成员恢复稿；没有产品固定双槽结构 |
| 6 明确阅读引用 | initialReading/finalReading/resumedReading列出每段Document/Revision；DOM正文逐字匹配Core采用Revision；每次阅读前后全部表相等，未写独立当前正文 |
| 7 关闭重开 | 普通关页恢复方向已确认草稿；三个Chrome进程强退后重新进入，各自草稿/冲突隔离，采用与方向草稿准确；全部正式查询相等 |
| 8 服务重启 | authorityProcessKilledAndRestarted：旧服务SIGKILL、新PID启动；7/10项全工作区查询数组前后相等并保存hash |
| 9 完整离线恢复 | offlineRestore：两包均OS拒读原根并拒绝所有socket；各23表，短片11/连载14个blob，7/10项完整查询逐项相等；包含成员、用途/组织、所有父链/作者、草稿、方向、冲突、人审、采用和阅读 |
| 10 恢复后继续创作 | restoredContinuation：恢复服务OS拒读原根、拒绝非回环连接；第二成员真实浏览器编辑/自动保存/留存、批准/采用新Revision，父链接恢复稿、作者与两个决定均为本人；旧历史/冲突和原项目原样 |
| 11 P0核心回归 | results.p0：100轮20重放＋20分配（4000个并发子进程）、20轮sidecar、十轮130项/1317次断言（0失败/0跳过）、三轮组合恢复、四分包26项及sidecar 4项变异全通过 |
| 12 失败不伪成功 | 新组合链的冲突/旧基线、无效cookie、伪造作者、已占用集序、损坏包恢复均明确失败，错误恢复没有项目，已有正文不丢；原套件继续覆盖过期/撤销成员会话、幂等/丢响应、事务、锁定回退和损坏恢复；三份首次失败见上方，原gate未改 |
| 13 保留未验证范围 | 仅合成成员/内容及真实浏览器工程验收；未证明真人深度创作、远程实名、任意断电、媒体备份或P2生产；最终UI及治理规则不冻结 |

P1a作者/文档合同、P1b编辑/比较/人审、P1c组织/连续阅读、P1d草稿/版本/方向、P1e独立会话/冲突分别在上述同一操作链组合成立，并原样复跑各分包。全套130项/1317次断言，P1a～P1e原8/7/7/9/11（合计42）项变异全部检出；未新增产品功能或修改产品源码/旧测试。三次失败均为新验收观察条件或OS探针误判，无需产品修复。治理与链接/供体检查见[governance.log](p1f/governance.log)。

截图：[短片冲突](p1f/screenshots/short-film-conflict.png)、[短片正式阅读](p1f/screenshots/short-film-reading.png)、[短片恢复后继续创作](p1f/screenshots/short-film-restored-continued.png)、[连载冲突](p1f/screenshots/serial-conflict.png)、[连载正式阅读](p1f/screenshots/serial-reading.png)、[连载恢复后继续创作](p1f/screenshots/serial-restored-continued.png)。字节散列在browser.stdout.screenshots。

**P1在现有本机文字创作合同内满足工程收口条件。** 已确认草稿及持久冲突可恢复；未送达输入仍不承诺。最终视觉/长正文位置保持、历史命名/清理、自动保存节奏、方向长期管理、高级合并、分享/通知、采用权/会签/固定角色/复杂权限、真人长期习惯及远程认证部署仍未冻结；AI/Agent、图像/视频/声音生产及后续制作链路不属于本次完成范围。

## E24 P2a 准确上下文与输入快照

合同：[P2a领域接口](../domain.md#p2a-准确上下文与输入快照)、[P2a-01～04](../delivery.md#p2a-准确上下文与输入快照)。实现：[context](../../src/context.mjs)、[Core](../../src/core.mjs)、[backup](../../src/backup.mjs)。复现入口：[合成fixture](../../tests/context-fixture.mjs)、[行为测试](../../tests/context.test.mjs)、[独立验收器](p2a/verify.mjs)、[离线恢复示例](p2a/demo.mjs)。本轮起点为干净`main`、`1452593ec0c023c852515bd7641082789526d018`；未执行commit/push/发布。没有读取真实资产或调用模型/媒体供应商。

[最终独立结果](p2a/results.json)及[stderr](p2a/results.stderr)由`node docs/evidence/p2a/verify.mjs`采集（等价`npm run evidence:p2a`），退出0、results.passed=true。Node v22.23.2、SQLite 3.53.4、平台/架构/OS release见environment；sourceSha256绑定产品、测试、fixture、脚本、合同及入口文件，运行期间未变化。当前全套138项/1455次断言、源码/测试/新脚本语法及15项临时副本变异全部通过。schema v7只添加context_snapshots；旧升级测试移除新空表以重建准确v1～v5 fixture，升级后版本改验7，原行为断言不削弱。

| Gate | 结果与可复现证据 |
|---|---|
| P2a-01 准确冻结 | 通过。suite的`context freezes`、demo.scenarios.request/snapshot/receipt记录Project/Document/Revision、原始导入artifact/locator/hash、实际input/inputHash、prompt/tools/outputSchema和合成contract/overrides。候选head存在时仍取原采用修订；显式探索另列。更改采用、上游候选和fixture版本后旧快照不变；每个结果均executionPermission=none。触发器禁止修改/删除，同键并发8进程只存一次，事务故障回滚 |
| P2a-02 有界材料 | 通过。suite diagnostics/bounded/unknown content及mutations检出跨项目、缺对象/错修订、未知schema、缺失/损坏blob、错误摘要来源、片段越界及预算超限；code/locator可定位。摘要绑定原inputs，Unicode码点片段与省略/依赖未展开明确标记；资料/引文/工具作者正文标untrusted-reference，不改prompt或fixture。成员草稿/冲突正文不进入输入 |
| P2a-03 同一模型 | 通过。demo零Episode短片、60集连载共用相同Core/Document/Revision/快照模型；连载只选择第12/13集及明确作品级参考。suite故意删除范围外第60集blob，局部构建仍prepared并明确省略该集；没有必须加载全剧正文的依赖。仅证明合成局部输入，不证明真实连续性质量或生产规模 |
| P2a-04 可重建与恢复 | 通过。suite在新CLI进程重建相同input/hash；demo两作品用正式包在OS拒读原根、拒绝socket后恢复24表、5/64个blob、11/129项查询，逐表/逐字节/逐查询一致，含两个不可变快照、已确认草稿、冲突正文、作者、导入及采用历史。v6带数据升级不改旧事实；v1～v5升级/旧包原回归通过。备份检出快照hash、来源关系或与原blob正文不符；认证材料继续禁用/排除 |

15项变异分别为head偷换、忽略采用匹配、跨项目放行、混入私有草稿、错误摘要来源、删除截断提示、忽略正文预算、加载范围外Episode、接受未知正文schema、放开快照更新、重建不同输入、备份丢快照、跳快照hash、跳原文比对、把快照标成执行许可。全部在临时副本中被行为断言检出；产品目录及供体未被变异。

[同源码P0/P1组合复验](p2a/p1-regression.json)及[stderr](p2a/p1-regression.stderr)由原`node docs/evidence/p1f/verify.mjs`采集，退出0、results.passed=true。P2a结果绑定的每个文件散列与该组合结果相同，运行期间不变；原验收器未改。browser为原双作品真实Chrome/三成员闭环、服务及浏览器强退、禁原根禁网络恢复与恢复后继续编辑/明确人审；p1e.stdout逐层包含P1d/P1c/P1b/P1a，原11/9/7/7/8（42）项变异全部通过。p0.stdout为原100轮40进程、20轮sidecar、十轮当前138项/1455次断言（零失败/零跳过）、三轮组合恢复及原26+4项变异全通过。本次不另采截图，原E23截图保持历史身份。

保留的首次运行及初验（均非最终稳定源码结果）如下：

| 记录 | 命令与退出码、解释 |
|---|---|
| [initial-tests.tap](p2a/initial-tests.tap) | `node --test tests/context.test.mjs`，退出1；7/8通过，范围外blob测试在根已清理后又尝试写回导致hook ENOENT。移除无必要的写回清理，没有改变范围过滤产品逻辑 |
| [initial-regression.tap](p2a/initial-regression.tap) | `npm test`，退出1；126/138通过，其余为外层Agent沙箱拒绝本地监听及嵌套sandbox_apply，非目标环境产品故障 |
| [initial-demo.json](p2a/initial-demo.json)、[stderr](p2a/initial-demo.stderr) | `node docs/evidence/p2a/demo.mjs`，退出1；子隔离器退出71，sandbox_apply不被外层沙箱允许；未跳过恢复gate |
| [host-demo.json](p2a/host-demo.json)、[stderr](p2a/host-demo.stderr) | 相同示例在允许sandbox-exec的宿主环境退出0，两种作品完整离线恢复相等 |
| [initial-validation.json](p2a/initial-validation.json)、[stderr](p2a/initial-validation.stderr) | `node docs/evidence/p2a/verify.mjs`，退出0；初验138项/1455次断言、15项变异全部通过；最终合同同步后另行采集results，不覆盖此记录 |

治理命令`python3 -B docs/evidence/verify.py`结果见[governance.json](p2a/governance.json)，退出0，249个供体文件身份及本地Markdown链接通过；不校验锚点/网络链接或产品语义。最终采集后仅CURRENT及本索引更新收口状态，产品/测试/脚本/合同散列与results仍相同。E13～E23历史记录、供体字节/权限/mtime保持原样。

本包是受信本机工程接口，不是完整Agent界面、候选接收、任务执行、真实委派/调用授权/额度管理或模型抗注入质量实验。所有合同/覆盖为明确合成fixture，历史快照不授予或延续当前执行权限；blocked输入不得提交，prepared也仍须后续现行权限核验。只覆盖text/v1与已知schema恢复，未验证真实创作质量、30～60集生产容量、任意断电、联网认证或媒体闭包。P2b接入使用createContextSnapshot收据和contextSnapshot/contextSnapshots/rebuildContext及其准确inputHash/来源/诊断，不能接管人审或采用。


## E25 P2b 受限工具与候选接收

P2b独立验收见[最终结果](p2b/results.json)及[进度stderr](p2b/results.stderr)，命令 `node docs/evidence/p2b/verify.mjs`（等价 `npm run evidence:p2b`），退出0、results.passed=true。环境为Node v22.23.2、内置SQLite，具体OS/Chrome版本和逐文件SHA256在结果中；绑定源码/测试/验收脚本/合同在运行期间保持相同字节。只用临时合成数据、独立Chrome配置及合成控制/成员，不调用模型或媒体，不读取真实用户作品或修改供体。

| Gate | 可复核证据 |
|---|---|
| P2b-01 候选闭环 | focused/suite中的准确快照→tool Revision/父链/inputs/候选来源查询；demo中的真实Chrome零集短片与三集连载，左右准确修订差异、私有草稿保全、分别批准/采用。原P1人审和选择命令保持不变 |
| P2b-02 拒绝越界 | 10项本包测试中的坏JSON/空输出/错schema/额外字段、跨项目/悬空/不符快照来源、路径/SQL/越权工具/伪造author/批准、blocked与基线不符、导入/正文/输出伪指令检查；定位错误且不制造作品事实；对应22项临时副本变异全部检出 |
| P2b-03 幂等并发 | 8独立进程同键仅1候选，2进程同旧head一accepted一conflict；冲突全文与expected/current head可重开取回，不建立假Revision或父链。候选表/收据/事件插入失败回滚，冲突收据失败也无部分记录；成员草稿与Selection逐表相等 |
| P2b-04 控制接缝 | binding/每次同步control核验包含重放；合成scope与准确快照历史依据hash核对，失效或变scope拒绝。候选持久basis与原快照来源可查询/恢复；全部executionPermission为none，不推导继续执行/采用许可 |

[验收器](p2b/verify.mjs)保存全部原始stdout/stderr/退出码；[行为测试](../../tests/candidates.test.mjs)和[合成输入fixture](../../tests/candidates-fixture.mjs)可单独运行。最终focused为10项/200次断言，全套148项/1656次断言（零失败/零跳过），覆盖直接相关的P0身份/修订/可信人审/存储/sidecar/备份、P1文档/组织/草稿/协作/工作区和P2a全部上下文回归。旧测试只更新新schema断言及构建准确旧版fixture时移除新空表，不减少既有合同。

轻量smoke独立执行五个既有用例，实际命令见results.smoke.command：`duplicate display numbers across projects`、`command replay is canonical`、`immutable content and decision history survive`、`event failure rolls back approval`、`candidate, preview, approval and adoption remain independent`，覆盖项目隔离、持久幂等、不可变正文、事务回滚、保存/批准/采用分离。没有把语法检查或完整回归称作smoke。

v8新增关系涉及Core事务分派/幂等与备份，因此升级到本包多进程竞争、后段故障和完整OS隔离恢复；没有改变旧sidecar/SQLite锁策略或出现相关新竞态，不重跑原P0百轮压力/完整P1f嵌套组合。原P0/P1组合历史仍见E17～E24，本轮不声称重新通过这些重型组合。已知v1～v6原回归及新增带P2a快照/草稿/导入/冲突/人审事实的v7升级/旧库原样备份通过；v8成功/冲突产物、原关系与全部blob保留。demo两个场景均在sandbox-exec禁原根读、禁全部网络的新进程恢复，每场景25张表、3个blob、5项查询相等，原根未变。

[真实UI及恢复示例](p2b/demo.mjs)可用 `node docs/evidence/p2b/demo.mjs [新的截图目录]` 复现。[独立宿主示例结果](p2b/host-demo.json)和[stderr](p2b/host-demo.stderr)包含准确请求/快照/basis/收据/冲突/隔离命令；截图为[短片Agent比较](p2b/screenshots/short-agent-comparison.png)、[连载Agent比较](p2b/screenshots/serial-agent-comparison.png)，已目视核对tool作者、原人类草稿和差异展示。最终results.demo为同一稳定目标的新一次双场景结果，不覆盖截图。

首次[缺失接口测试](p2b/initial-tests.tap)显示agentTools尚不存在；[开发测试](p2b/development-tests.tap)为当时9项通过。[外层沙箱回归](p2b/initial-regression.tap)唯一失败是sandbox_apply权限拒绝；[初次UI示例](p2b/initial-demo.json)与[stderr](p2b/initial-demo.stderr)为外层沙箱Chrome未启动，宿主相同流程通过，未删隔离gate。[初次整包验收](p2b/initial-validation.json)与[stderr](p2b/initial-validation.stderr)中148项全套/5项smoke/UI/恢复已通过，20/22变异命中：白名单双重守卫仅删一处仍被另一处阻挡；丢冲突正文先触发hash拒绝而非预期断言。后续只修正验收脚本的变异设计，分别移除两处守卫、构造自洽hash的正文丢失故障，最终22/22命中，产品未因这些验证设计问题改变。

独立只读审查覆盖稳定src/candidates.mjs、Core/backup差异及本包测试，未发现可操作问题；不以审查意见代替上述运行证据。局限：宿主必须只交付受限call对象；不防同OS用户任意执行/直写DB，不证明真实模型抗提示注入、真实创作质量、真人使用或任意断电矩阵。无P2c任务、P2d真实委派/额度、P2e适配器、P3视听schema或真实外部调用；所有合成依据均不是真实当前授权。

治理验证见[governance.json](p2b/governance.json)，命令 `python3 -B docs/evidence/verify.py`；只验证供体身份和Markdown本地文件链接，不验证锚点、网络链接或业务语义。后续复验仅stdout或新文件名，不覆盖本目录及旧证据。最终收口只更新CURRENT和本索引，产品/测试/验收器/合同的最终散列仍与results一致。


## E26 P2c 最小持久执行闭环与 mock 执行器

[最终结果](p2c/results.json)与[stderr](p2c/results.stderr)来自`node docs/evidence/p2c/verify.mjs`（等价`npm run evidence:p2c`），退出0、results.passed=true。Node v22.23.2、内置SQLite、OS与Chrome版本、全部绑定文件SHA256、合成输入、命令、退出码、stdout/stderr及验证局限均在结果中；targetUnchangedDuringRun=true。最后仅CURRENT与本索引收口，不改已绑定的产品/测试/脚本/领域合同。

| Gate | 成立依据与结果字段 |
|---|---|
| P2c-01 持久执行 | 通过。focused的真实产物、字节/来源校验、独立Attempt和强退测试；demo.first/second/pending保存准确快照、职责/合成控制、Run/WorkItem/Attempt、进度事件与产物。缺产物、损坏字节、伪status/exitCode不能完成；失败/未完成只有保留产物，不伪造候选 |
| P2c-02 领取收尾 | 通过。competition为20轮各双worker领取及8进程结果重放，单一有效归属/单候选；私有领取凭据不靠worker名称或可见ID，重试新Attempt/新凭据，过期与错误归属拒绝。focused的六处候选/状态/收据/事件故障、IO跨租期、耗尽对账、幂等及P2b冲突/父链/Selection回归；22项本包变异全检出 |
| P2c-03 连续工作 | 通过。demo零集短片/60集连载局部范围均由两次全新子进程完成同一有界职责，无中途人审点击；第二次工作引用前次准确candidateId/Revision和新ContextSnapshot，改版参考进入新输入，旧输入不变。第三进程读取completed后不派发。职责/材料范围未扩大，批准/正式采用不变 |
| P2c-04 事实恢复 | 通过。demo真实Chrome关页与权威宿主重开；focused SIGKILL保留未完成产物。demo.isolation在OS禁原根、禁网络下分别恢复30表、9/68个blob和9项查询，全部业务事实/字节相同，含失败和未完成产物、P0/P1/P2a/P2b作者、草稿、冲突全文、父链、批准与Selection；凭据按合同禁用。恢复后的completed mock step不写入，读取未完成事实不续派发，原执行凭据不能在恢复库写入 |

[测试](../../tests/execution.test.mjs)、[合成fixture](../../tests/execution-fixture.mjs)、[独立进程入口](../../tests/execution-worker.mjs)、[验收器](p2c/verify.mjs)与[UI/恢复示例](p2c/demo.mjs)可复现。最终本包16项/177次断言，全套164项/1838次断言，全部零失败/零跳过。suite覆盖P0身份/隔离、事务/幂等、修订/可信人审、存储/sidecar/备份，P1文档/组织/草稿/协作/工作区，P2a准确上下文和P2b全部候选行为；新带内容v8升级/旧包保全与既有v1～v7回归通过。旧测试只调整新schema断言、真实旧schema fixture移表；p0d-support对执行凭据散列像会话凭据一样单独排除业务事实比较，另有凭据禁用和原key拒绝断言。

smoke是五项现有行为测试/42次断言，具体pattern/命令在results.smoke：项目隔离、规范化幂等、不可变正文和决定、事件失败回滚批准、候选/预览/批准/采用分离。syntax仅源码/测试/新脚本语法，不冒充功能检查。results.p2b完整嵌套原`evidence:p2b`，含其全部22项变异及真实P1人审比较/独立批准采用/恢复，不删旧gate。

本包涉及lease、Core子命令/事务收尾与备份闭包，故升级到二十轮本包竞争、八路结果重放、后段故障注入、慢磁盘、SIGKILL及完整v9 OS恢复。未改变旧SQLite/sidecar/锁策略，未发现相关新竞态；没有运行旧P0百轮压力或完整P1f历史嵌套组合，不将旧结果计为本轮通过。SQLite仍有ExperimentalWarning；这些合成验收不等于任意断电矩阵或真实媒体体量。

[独立只读审查记录](p2c/review.json)保存各次稳定目标的散列与结论：首次发现归属凭据、IO后lease及失败事件校验三处缺口；复审发现新claim复用旧key和耗尽过期状态两处边界，全部补回归后修复，最终16项通过、复审无可操作发现。审查只是补充，不代替gate证据。

保留的非最终运行如下，不覆盖旧证据：

| 记录 | 命令、退出码与局限 |
|---|---|
| [initial-red.tap](p2c/initial-red.tap) | 本包首条测试，退出1，executionHost尚未实现 |
| [development-tests.tap](p2c/development-tests.tap) | 本包开发测试，退出1；100ms强退fixture在子进程存产物前lease已过期，未判产品故障，改为充分启动时间并等待实际截止点 |
| [development-tests-2.tap](p2c/development-tests-2.tap)、[review-baseline.tap](p2c/review-baseline.tap) | 当时11项测试退出0；不代表后续审查问题不存在 |
| [initial-regression.tap](p2c/initial-regression.tap) | `npm test`退出1，158/159通过；唯一失败是外层沙箱拒绝sandbox_apply。宿主最终同gate通过，未删除/弱化隔离器 |
| [host-demo.json](p2c/host-demo.json)、[stderr](p2c/host-demo.stderr) | 初版双场景Chrome/OS恢复退出0；[短片截图](p2c/screenshots/short-execution-candidate.png)与[连载截图](p2c/screenshots/serial-execution-candidate.png)记录P1候选载体，不是执行控制UI；最终恢复证据以results.demo为准 |
| [initial-validation.json](p2c/initial-validation.json)、[stderr](p2c/initial-validation.stderr) | 初验退出1；159全套、smoke、demo、原P2b、20轮并发通过，15/16变异计为检出。早完成变异导致后继缺失TypeError而非明确断言，补workItems.length断言后最终检出 |
| [review-fixes.tap](p2c/review-fixes.tap)、[review-validation.json](p2c/review-validation.json)、[stderr](p2c/review-validation.stderr) | 第一轮审查修复后14项/当时162全套、20变异全部通过；后续复审又确认两处边界，未以此提前收口 |
| [review-edge-red.tap](p2c/review-edge-red.tap)、[review-edge-green.tap](p2c/review-edge-green.tap) | 旧key复用/耗尽running两项回归先退出1捕获缺陷，修复后16项退出0。最终另由results绑定稳定源码全面复验 |

治理证据见[governance.json](p2c/governance.json)，命令`python3 -B docs/evidence/verify.py`验证供体身份与Markdown本地文件链接；不检查锚点/网络链接/设计语义。E13～E25与供体保持原样，不改写历史散列。后续复验使用stdout或新的结果路径。

可复用边界为Core.executionHost(control)、executionRun/executionRuns、准确P2a快照、P2b受限候选接收、Attempt限定progress/artifact回调和v9备份。当前只有合成控制的单目标完整文字mock，1～10次迭代、每项1～5次Attempt；不含P2d真实委派/覆盖/ProductionAuthorization/额度、P2e Codex适配、P2f完整暂停取消接管重连、P2g执行UI、媒体DAG或工业调度。无真实材料/凭据外发、真实费用、commit、push或发布；完成P2c后停止。

## E27 P2d～P2f 持久控制、真实 Codex 与介入恢复

[统一最终结果](p2f/results.json)与[stderr](p2f/results.stderr)来自 `node docs/evidence/p2f/verify.mjs`（等价 `npm run evidence:p2f`），退出0、results.passed=true、targetUnchangedDuringRun=true。结果绑定当前源码/测试/脚本/合同SHA256、Node v22.23.2、SQLite和OS环境、准确命令/退出码/stdout/stderr；最后只更新CURRENT和本索引。源码与真实记录的散列相符。完整gate映射在results.gates。

| Gate | 结论及可复现证据 |
|---|---|
| P2d-01 默认与覆盖 | 通过；focused中control/control-boundaries验证可信成员、原指令/范围/持续条件/替代关系、局部覆盖/收窄及旧控制失效 |
| P2d-02 连续自主 | 通过；execution-control在同一授权中完成两次准确候选迭代，每次重新核验输入/职责，派生仍共享cap，无逐步人审 |
| P2d-03 权限与额度 | 通过；过期/撤销、模型/输入hash/材料/输出范围拒绝，跨Run/重试共用调用/并发cap；unknown占额，非空金额硬cap拒绝 |
| P2d-04 三层分离 | 通过；默认职责、外部调用、人审批准/采用独立；Agent与资料不能自授权，草稿/Selection不变 |
| P2d-05 并发恢复 | 通过；两成员/两进程同基线保留冲突，v9升级及旧v1～v8回归、完整控制历史离线恢复，旧会话禁用 |
| P2e-01 协议 | 通过；分段UTF-8/JSONL、未知事件、异常退出、空输出/坏schema、认证/限流/能力错误fixture；真实录制时间戳误判回归 |
| P2e-02 有界资源 | 通过；生产macOS默认拒绝profile的C探针证实DB/人审/无关材料读写及shell执行拒绝；真实进程沿相同profile运行 |
| P2e-03 控制联通 | 通过；持久取消经runner传到真实Codex SIGTERM，返回unknown/cancel_requested，本地已停、远端未确认 |
| P2e-04 来源 | 通过；[真实成功](p2e/real-final.json)和[真实取消](p2e/real-cancel-final.json)绑定当前源码、CLI/模型/适配器、准确输入、Attempt、事件/输出/session/可得usage；全局关键文件未变 |
| P2f-01 介入定序 | 通过；competition十轮各自包含双成员、共享cap、介入先/启动先屏障、启动后强退和八进程结果重放；无关职责继续 |
| P2f-02 晚到保全 | 通过；完整/部分产物独立持久、late来源可查，原失败/取消终态不被覆盖，候选事务故障回滚、不写草稿/采用 |
| P2f-03 重新委派 | 通过；人工准确续写后新控制/新许可从指定Revision继续，旧队列不复活；offline含恢复后的相同路径 |
| P2f-04 故障恢复 | 通过；领取、启动后失联、产物观察/候选事务前后、提交后通知丢失、模型会话丢失均覆盖；unknown不重发、成功不重做 |
| P2f-05 离线继续 | 通过；offline两场景禁原根/禁网络，全部初始事实/字节/查询相等；接管/收窄保持，无关职责在原cap内mock继续，明确重新委派后可继续 |

本轮全套210项零失败，focused覆盖新增控制链，五项现有smoke覆盖身份/项目隔离、不可变修订、事务回滚/幂等和保存/批准/采用分离；13项新增变异全部检出。完整原P2a验收15项变异、原P2c22项变异/20轮双worker与八进程重放，以及其中嵌套的P2b22项变异/真实Chrome候选比较/人审/恢复均通过，原验收器未被削弱。修改面涉及控制、事务和备份，因此升级到这些针对性竞态/故障/恢复；没有改旧sidecar/锁策略或出现相关新竞态，未重跑旧P0百轮压力或完整P1f组合。

[领域合同](../domain.md#p2d～p2f-持久控制受控执行与介入恢复合同)说明不可变控制事实、共享提交机会与当前许可；[架构](../architecture.md#p2d～p2f-控制链与真实适配落点)说明OS隔离与提交顺序；[A17](../DECISIONS.md#a17-p2控制事实提交占额与保守恢复)保存unknown/部分产物的保守取舍。核心文件为[control](../../src/control.mjs)、[execution-control](../../src/execution-control.mjs)、[runner](../../src/controlled-runner.mjs)、[protocol](../../src/codex-protocol.mjs)、[Codex执行器](../../src/codex-executor.mjs)。新CLI探针只有显式 `node docs/evidence/p2e/real.mjs --real [--cancel]` 才调用真实账户；日常验收仅核验已存真实记录，不重复调用模型。

真实成功链：ContextSnapshot `40073bcf-70cf-4d06-aa0e-caafb2cadeeb`，inputHash `07d7284fbc597096ef8574751241b77129c30368a81129b81fff5516b298ac3a`，Attempt `f5ada0b4-4a32-4df1-ae89-dcf53a74f6d1`，Codex 0.158.0 / gpt-6-astra / adapter 1，session `01a0eddd-aaab-7e13-b888-ee728a1b5cca`，候选 `88ce4c7d-43b1-43bc-afb2-abf782152c9b`，Revision `b5682c79-264e-423c-96a8-4e39c56506cc`。实际usage为input 10166/cached 0/output 237，金额null。真实取消Attempt `a5c076f4-65b8-4d69-ba00-737c2cc1fe8a` 经SIGTERM停止，usage/金额null，仍为cancel_requested。这两份是实际调用；其他全套、并发、故障和离线继续均为合成fixture/mock，不是创作质量验收。

[只读审查记录](p2f/review.json)包含三轮稳定快照散列：四项具体问题分别为准备失败占额、晚到本地终态、旧错误文字兼容和中断部分输出；都有失败回归及修复，最终复审无可操作发现。审查补充gate，不替代运行证据。

本轮失败和开发结果保留，不覆盖：[开始时工作树散列](p2d/baseline.json)包含用户已有未提交P2c；baseline-tests的单个嵌套sandbox限制由同gate宿主复验排除。P2e real-development-1～4为CLI初始化失败，5为实际模型完成但时间戳误判，6为开发版完整成功；real-cancel-development-1为开发版真实取消。isolation-development为C探针前的Node动态库限制，后续生产profile C探针通过。P2f [review-red](p2f/review-red.tap)、[partial-red](p2f/partial-red.tap)、[legacy-reason-red](p2f/legacy-reason-red.tap)捕获审查问题；offline-development-1是验收脚本宿主配置错误，后续修正脚本通过。[initial-validation](p2f/initial-validation.json)保留全行为通过但两项变异未达标的初验（含npm原始前缀），补充持久控制分支和显式late断言后最终通过。其余开发记录仅对当时目标有效，不替代results。

[治理结果](p2f/governance-final.json)检查供体身份和Markdown本地文件链接；[收尾保全检查](p2f/preservation.json)核对190个历史证据及最终源码/真实证据散列。未改供体、未覆盖历史失败或证据、未git add/commit/push/merge/tag/deploy。当前仅本机macOS/既有账户的有界文字工程能力，不承诺原始HTTP请求/金额硬封顶、任意远端取消/退款、敌对同OS用户隔离或任意断电矩阵；P2g/P2h、远程身份、P3/P4媒体均未进入。


## E28 P2g 最小创作操作闭环

[统一最终结果](p2g/results-final.json)与[stderr](p2g/results-final.stderr)来自 `node docs/evidence/p2g/verify.mjs`（等价 `npm run evidence:p2g`），退出0、results.passed=true、四项gates全部通过、targetUnchangedDuringRun=true。结果保存Node/OS环境、绑定文件SHA256、准确命令/退出码/stdout/stderr及限制。最后仅CURRENT、本索引及非源码证据收口，不改变绑定实现/测试/脚本/合同。

| Gate | 可观察、可复现的成立依据 |
|---|---|
| P2g-01 双作品闭环 | browser.scenarios为真实Chrome零Episode短片/三Episode连载；从UI选择准确目标/输入、默认职责与独立授权，连续两次mock候选，进入P1精确比较、分别批准/采用，再人工返修、重新委派/新授权继续。连载两次ContextSnapshot准确包含目标Episode12与Episode13指定修订、排除Episode14；短片始终零Episode |
| P2g-02 实际控制 | 正在submitted的运行中，短片接管、连载收窄阻断原计划；关页与服务/Chrome强退后，页面覆盖actor、原指令、范围、结束条件与停止原因同持久事实一致。API行为覆盖权限拒绝、控制并发冲突、跨工作线保全、默认方向继承、输入边界和缺derive前置拒绝；界面另支持暂停、取消、修改方向和重新委派 |
| P2g-03 既有语义 | 第二成员在mock执行中保存，人类Revision/私有草稿和无关文档不变；专项测试另制造Agent与人类head竞争，冲突全文保留，Agent不写任何成员草稿。候选作者/准确来源、显式修订、人审批准和Selection分离；正式阅读不混入未采用候选，返修从准确人类Revision出发 |
| P2g-04 重连恢复 | 正常关页、Chrome及服务SIGKILL后从权威控制/Run/Attempt/事件恢复；已接管/收窄不回滚。新head出现后，原待审candidate按钮和实际确认对话框仍绑定原准确Revision。可信合成宿主准备failed/unknown；unknown允许2次Attempt，1秒lease过期后重启及恢复均仍只有1次提交/Attempt。两场景OS禁原根/禁网络恢复全部36表、9/10blob、各9项查询相等；恢复服务只开放localhost，继续明确新委派/新授权及mock工作，原根不变 |

[浏览器独立结果](p2g/browser-final-3.json)、[示例](p2g/demo.mjs)与[离线恢复断言](p2g/restore.mjs)可用 `node docs/evidence/p2g/demo.mjs [新的截图目录]` 复现。12张截图及SHA256见该结果；代表截图为[短片候选](p2g/screenshots-proof3/short-candidate.png)、[短片接管重连](p2g/screenshots-proof3/short-reconnected.png)、[连载收窄重连](p2g/screenshots-proof3/serial-reconnected.png)、[连载恢复后继续](p2g/screenshots-proof3/serial-restored-continued.png)。最终统一结果browser字段是同一冻结脚本的另一次独立双场景运行，不覆盖截图证据。

[工作区适配器](../../src/workspace-agent.mjs)、[12项专项测试](../../tests/workspace-agent.test.mjs)、[验收器](p2g/verify.mjs)及[可操作合成样例](p2g/workspace.mjs)均绑定最终散列。当前全套222项零失败；focused含工作区/协作、控制边界、独立进程竞态/故障与受控runner回归；原P2b真实浏览器比较/采用与原P2f离线恢复示例另行通过，旧验收器未改。五项轻量smoke及准确命令见results.smoke：`duplicate display numbers across projects`、`command replay is canonical`、`immutable content and decision history survive`、`event failure rolls back approval`、`candidate, preview, approval and adoption remain independent`。语法检查不算行为验收。

七项临时副本变异全部以退出1且ERR_ASSERTION检出：去掉Agent权限、允许真实执行器、允许跨工作线控制、同键不同请求复用、对账其他宿主Attempt、即时覆盖丢默认方向、禁止自动派生下一轮。修改仅为工作区授权/调度适配与UI，没有新schema或第二份事实库，原SQLite/sidecar/锁及备份核心未改；按风险执行控制竞态/故障、当前全套和本包实际事实OS恢复，没有运行旧P0百轮或完整P1f组合，不以历史结果充当本轮复验。

[独立只读审查](p2g/review.json)记录稳定目标与结论。恢复归属/lease、跨分支合同保全、方向继承、输入额度和derive前置检查均有回归及修复；最终产品与证据复审无可操作发现。保留[初始缺接口失败](p2g/red.tap)、[审查失败回归](p2g/review-red.tap)、[方向](p2g/direction-red.tap)、[输入边界](p2g/input-bound-red.tap)、[derive](p2g/derive-red.tap)及各开发结果。review-green/3/4中的fixture或字段误用不作为产品失败；修正后[12项通过](p2g/review-green-5.tap)。[外层沙箱回归](p2g/development-all-1.tap)两项失败为嵌套sandbox权限限制，宿主最终全套同gate通过，未移除隔离器。

[首次统一结果](p2g/results.json)及[stderr](p2g/results.stderr)完整保留：当时全部行为/浏览器/相关示例通过，但四项变异引发测试对缺失error的TypeError而非明确断言，整体passed=false。仅将新测试错误读取改为可选访问并保留严格预期，正常[12项仍通过](p2g/mutation-assertions-green.tap)，最终7/7均为明确断言检出；未弱化产品或合同。[早期浏览器结果](p2g/browser-final.json)、[第二版](p2g/browser-final-2.json)及旧截图保留，最终证据使用三项证明补强后的版本。

[治理结果](p2g/governance-complete.json)核对249个供体文件身份及Markdown本地文件链接，不验证锚点/网络/设计语义；[最终保全检查](p2g/preservation-final.json)核对252个既有证据及最终绑定文件，旧失败记录不覆盖。[首次收尾链接检查](p2g/governance-final.json)发生在保全文件生成结束前，仅报该文件暂缺；生成结束后的governance-complete通过。使用 `npm run workspace:agent-demo` 可手动进入合成样例；已有私有配置须显式授予controlAgent/executeAgent，旧配置不自动获得能力。

本结论只关闭P2g工程浏览器闭环。failed/unknown是可信合成宿主准备的持久事实；执行器始终固定mock，没有新的真实模型或媒体调用。writing面板、表单布局、迭代次数和mock额度只是验证载体，不冻结最终聊天、导演流程、团队采用权/会签或自主默认值；未证明真人真实作品质量、长期体验、最终UI或30～60集生产。P2h与后续组合须另行授权，完成本包后停止；没有全局配置/认证/审批变更、真实资产迁移或commit/push/merge/tag/deploy。


## E29 P2h 真实创作实验（deferred）

[来源与运行元数据](p2h/session-metadata.json)只保留授权原始文件散列、导入/Revision/ContextSnapshot/控制/Attempt/候选身份、模型参数、耗时和实际usage；正文与完整调用记录在Git忽略的本机私有Core中。两套源文件只读，样本B最多18、A最多12次受控机会，初始化不采用原文或候选。创作者已明确授权A探索抽象旁白的具体剧情与文字分镜；B先探索未完成结局，后续必须真人评审与准确重新委派。元数据是当前会话投影，未完成真人gate，不是最终质量验收。

[接入修复验证](p2h/engineering.json)及[32项相关行为结果](p2h/engineering-focused.tap)、[五项核心smoke](p2h/core-smoke.tap)、[语法检查](p2h/syntax.txt)绑定adapter 2。保留[High参数首次失败](p2h/preparation-red.tap)，修复后显式high进入CLI、非法档位拒绝；旧低档默认保留，通用启动指令不把真实作品称作合成。现有OS隔离探针在宿主禁网络验证通过。首次真实Attempt的嵌套sandbox启动拒绝按已知CLI前失败对账，保守保留占额；不移除隔离来适配临时环境。历史E27/E28结论保留，不能把adapter 1记录冒充当前真实验证。

[初轮阶段快照](p2h/initial-exploration.json)保留两个样本各2次真实调用成功的来源/候选链，总实际usage input 56771/output 15889/cached 0、耗时720508ms、金额null；B占额3/18、A2/12（包含[隔离启动失败](p2h/isolation-launch-failure.json)），没有人审或采用。当前[控制可见性观察](p2h/control-visibility.json)指出真实许可未进入mock专用筛选；未据此修改产品或替创作者评价。[文档保全检查](p2h/governance-initial.json)核对249个供体及本地文件链接；真人gate保持开放。

P2h当前延后，初轮实验事实保持原样，真人gate未关闭。重启条件及唯一当前状态见[CURRENT](../CURRENT.md)。

## E30 P2i 工程组合收口

[组合入口](p2i/verify.mjs)绑定当前实现及验收脚本，完整运行P1f、P2f、P2g；[新增组合](p2i/demo.mjs)及[隔离恢复](p2i/restore.mjs)在两类作品中保全草稿/冲突/候选/准确采用与全部运行事实，恢复后重新委派并独立采用。[八项对抗](p2i/adversarial.mjs)先证明原用例通过，再在临时副本逐项弱化并检查行为断言失败。[历史证据保全基线](p2i/prior-evidence.json)不包含真实作品正文。当前进度及P2h延后理由以CURRENT为准；真实CLI探针与真人质量结论分离，不允许把缺失/失效证据算作通过。

[最终稳定目标/环境](p2i/acceptance-final/target.json)、[最终聚合结果](p2i/acceptance-final/summary.json)及逐命令JSON保存准确命令、退出码、耗时与原输出散列，P2i-01～04全部工程通过。独立[组合](p2i/acceptance-final/combination.json)和[八项对抗](p2i/acceptance-final/adversarial.json)全通过，两类作品各36表、6个blob及查询在禁原根禁网络下相等；恢复后人工新稿、准确重新委派、候选、单独批准采用及重开继续成立。[P1f](p2i/acceptance-final/p1f.json)含完整P1与原P0重型验收，百轮40进程、20轮sidecar、十轮224项全套、三轮恢复及30项变异全通过。[P2g](p2i/acceptance-final/p2g.json)四gate和7变异全通过。[P2f](p2i/acceptance-final/p2f.json)14项gate全通过，含P2a/P2c/P2b全部行为/竞态/恢复和15+22+22+13项变异。所有命令退出0，目标在运行期间未变。

用户明确授权后，当前主账号CLI 0.160.0、Sol/High仅执行[生成](p2i/real-candidate.json)及[取消](p2i/real-cancel.json)两项合成Attempt；各受maxCalls=1/maxConcurrent=1约束，准确输入/输出/候选/控制/usage/来源绑定当前源码。两个命令[生成测量](p2i/real-candidate-command.json)/[取消测量](p2i/real-cancel-command.json)耗时17122ms/2389ms；生成input10243/output195/cached0，取消usage未知，金额均null。取消只确认本地停止，保留unknown/cancel_requested，不宣称远端取消。全局关键文件内容未变，不读取真实作品。

[旧CLI证据源绑定差异](p2i/inherited-cli-binding-gap.json)与[缺失当前证据时的失败聚合](p2i/acceptance/summary.json)保留，未降低原gate。补齐证据后完整复跑P2f；已通过的P1f/P0、P2g、新组合/对抗按[复用来源](p2i/acceptance-final/reuse-provenance.json)核验目标散列和输出字节后沿用，不重复P0百轮。最终状态文档在验收后更新，记录中状态文档为当时快照；实现、合同、测试和验收脚本未变。

新fixture曾错误地期待草稿冲突返回值而非异常，随后对连载参考用了未采用/漂移的exploration基线；[首次失败](p2i/development-combination.json)、[隔离权限限制](p2i/development-combination-2.json)、[相邻基线修正前](p2i/development-combination-host.json)、[参考模式修正前](p2i/development-combination-host-2.json)及[修正后](p2i/development-combination-host-3.json)全部保留。这些是验收脚本与运行环境修正，没有修改产品实现。P2h仍deferred，保留初轮历史及全部真人gate；不宣称真实创作质量/长期交互、最终UI/自主程度/团队治理、60集生产或AC15完成。P3未开始，零Episode短片Shot归属前置问题仍见delivery。

[完成审计](p2i/completion-audit.json)逐项核验原合同、嵌套回归、八类对抗、恢复事实、两次真实CLI绑定与结论边界；329项历史证据文件保持原样，唯一有意变更的旧复现脚本为P2f的显式证据路径参数。[最终治理检查](p2i/governance-complete.json)核对249个供体身份与本地Markdown文件链接。


## E31 P3a 双形态 Shot 与准确来源

[最终结果](p3a/results-final.json)是本包当前PASS入口，包含93个目标文件SHA256、Node/OS环境、实际命令/退出码/耗时/原始输出、断言计数与P3a-01～05判定；targetUnchangedDuringRun=true。对应[验收器](p3a/verify.mjs)、[合成恢复示例](p3a/demo.mjs)、[隔离恢复继续操作](p3a/restore.mjs)、[测试](../../tests/shots.test.mjs)和[fixture](../../tests/shots-fixture.mjs)。从仓库根用固定Node v22.23.2执行，后续输出用新路径，不覆盖任何本目录结果：

```sh
node --test tests/shots.test.mjs
node docs/evidence/p3a/demo.mjs
npm run evidence:p3a
npm run check
python3 -B docs/evidence/verify.py
```

最终12项P3a测试、462次计数断言；当前全套236项通过、0失败/跳过，计数断言2310（部分原测试使用原生assert，非全套总断言数）。五项既有smoke共42次断言，具体pattern和命令在结果中：基础身份/项目隔离、幂等重放、不可变正文/决定、批准事件失败回滚、候选/预览/批准/采用分离。八项临时副本变异均检出，涉及跨集、文档旧基线、片段正文/散列、Shot旧基线、无关片段影响、恢复不核原文字节、偷偷读取最新head。

schema v11保全原表并加shot_sources/shot_positions；旧测试只调整当前版本期望及构造旧库时移除新空表，原行为断言/gate未削减。实际风险对应八进程同键重放、双进程旧基线竞争、v1～v10各四进程首次升级、迁移DDL与来源/顺序/收据/事件故障回滚、整行来源/顺序丢失及元数据一致但正文伪造的备份拒绝。零Episode/连载×v10旧包/v11新包四次恢复均由macOS sandbox-exec明确拒绝原根读取及socket；恢复前后36/38表、13/14 blob及5/7项查询相等，随后继续createShot/重放/orderShot/createRevision/重开，连载另验证旧Shot首次bindShotSource。每次隔离结果含24～27次断言，源库与字节保持原样。

相关回归运行全部现有P0/P1/P2行为（含升级/备份/事务/控制与执行故障）、原P0c两集导入示例及原P2f控制链OS恢复，不调用真实模型。未改原锁/sidecar、UI或Codex适配器，未运行旧P0百轮、P1f/P2i完整阶段组合或新增真实调用，不将这些旧记录重新绑定为本轮PASS。新API仅是受信本机Core/CLI入口；旧createObject/P0c Shot仍明确legacy-unbound，不能当已解析来源使用。单Shot一个不可变来源范围，影响查询不自动推断文本差异、失效正式采用或执行任务；多来源/完整视听方案/媒体/UI仍属后续包。

[开发全套](p3a/development-all.tap)和[开发恢复](p3a/development-demo.json)保留外层沙箱阻止localhost/sandbox_apply的失败；[宿主全套](p3a/host-tests.tap)、[宿主恢复](p3a/host-demo.json)在不删gate的宿主环境通过。[首轮完整输出](p3a/initial-validation.json)含npm命令前缀，11项/235项与8项变异通过；[补强来源闭包后的结果](p3a/results.json)为12项/236项通过，最终结果再把实际使用的bridge及历史Codex协议fixture纳入散列绑定。最后一次目标散列复核、[语法](p3a/check.log)、[治理](p3a/governance.json)及差异检查用于收口。CURRENT及本索引在验收后更新，不在实现目标散列集内；旧证据、供体和Git提交状态保持原样。

## E32 P3b 最小视听准备与需求编辑

[最终统一验收](p3b/results.json)与[进度stderr](p3b/results.stderr)保存P3b-01～06全部PASS、实际命令/退出、环境、目标SHA256及运行期间不变检查。实现为[audiovisual](../../src/audiovisual.mjs)、[工作区受信适配](../../src/workspace-av.mjs)及[视听页](../../web/av.html)，字段/边界见[合同](../domain.md#p3b-最小视听提案合同)。复现：

```sh
node --test tests/audiovisual.test.mjs tests/workspace-av.test.mjs
node docs/evidence/p3b/browser.mjs <新的截图目录>
node docs/evidence/p3b/demo.mjs
npm run evidence:p3b
npm run check
python3 -B docs/evidence/verify.py
```

最终13项本包测试/214次计数断言，当前全套249项/2517次计数断言，0失败/跳过；计数不是未埋点原生assert的全量总数，含轮询的计数会随调度略变。五项既有smoke/42次断言覆盖身份/隔离、幂等、不可变历史、批准事件回滚、候选/预览/批准/采用分离，准确pattern在结果中。9项P3b临时副本变异全部检出：项目范围、准确散列、重复台词坐标、typed输入依赖、局部影响、历史返修起点、备份登记闭包、旧权限和通用Revision绕过。

真实Chrome 154.0.8037.97双作品闭环见[短片截图](p3b/screens-final/short.png)、[连载截图](p3b/screens-final/serial.png)：从准确剧本创建Shot、两方案可编辑/保存/比较、独立可信批准采用、mock候选不自动采用、关页及服务重开后继续人工返修。Codex受信配置与原prepare/launch入口通过函数fixture验证准确ContextSnapshot、固定执行器/权限与候选；在途接管不提交、局部重新委派可继续，默认合同不被覆盖。实际CLI/模型没有调用，不能把此fixture解释为真实内容联调或创作质量。

可靠性范围由v12加性schema、typed Revision/候选验证、上下文材料扩展、控制接收和备份修改确定：四进程首次升级、八进程同键、双进程旧head竞争，DDL/登记/Revision/收据/事件故障回滚，缺失登记备份拒绝。两作品各在sandbox-exec禁原根禁网络下逐表/blob/查询恢复相等，再继续Core保存及重放；另在禁原根、只允许localhost的隔离器中恢复工作区并继续编辑/批准/采用。每次39表、21 blob、4项查询；既有导入、控制、执行和P3a来源历史保持。网络全禁模式实测socket拒绝，两个模式均实测原根文件拒绝。结果逐场景保留实际profile和退出码。

原P3a完整验收嵌入最终JSON（12项/462次断言、8项变异，含当前全套、P0c导入及P2f OS控制恢复），不跳其内部gate。覆盖v1～v11旧schema/旧包保全升级及当前新闭包。旧测试只补当前schema期望/构造旧库时删除新空表；P3a示例同样显式还原准确v10/v11，旧结果保持不变。没有修改原sidecar/锁算法，不重跑P0百轮、完整P1f/P2i阶段组合，不把历史真实调用记录重新绑定本轮目标。

[首轮统一PASS](p3b/acceptance-initial.json)为12项/248项；其后补结构化数组空行明确失败和私有配置严格校验，最终为13项/249项。早期[浏览器失败](p3b/browser-initial.json)暴露cue来源按钮未随关联镜头刷新，已修复；[全套初验](p3b/development-all.tap)含旧P3a故障注入列表误加新表的一项失败，恢复原列表后通过。恢复[初验](p3b/recovery-initial.json)为SQL行对象原型与JSON期望比较问题；[第二次](p3b/recovery-2.json)定位影响查询缺排序，已改稳定UUID顺序；[第三次](p3b/recovery-3.json)及最终统一恢复通过。原始记录保留，不覆盖失败或历史证据。

最终[语法检查](p3b/check.log)、[最终治理检查](p3b/governance-final.json)及[目标散列与历史保全复核](p3b/final-audit.json)用于收口。CURRENT和本索引在产品验收后更新，不进入实现目标散列集。治理初验的缺失final-audit链接在收口文件生成后修复；供体根目录`.DS_Store`的sha256与mtime仍不同于基线，最终治理命令如实exit 1，其他248个文件匹配。本轮没有写入供体，未改基线或恢复该元数据；变动来源无法据此判断，不能宣称供体整体保全PASS。所有产品验收资料为临时合成；没有真实模型/媒体、用户素材迁移或Git发布操作。本包只有最小typed文字准备，不含完整VisualPlan生态、二进制媒体、EditPlan/播放器；视听编辑仅显式保存，30分钟会话及真人长期使用仍待Alpha。


## E33 P4a 图像媒体纵向与共用接收

[本地统一结果](p4a/results.json)绑定179个实现/合同/测试/fixture/验收脚本SHA256，P4a-01～07通过，P4a-08明确pending-explicit-real-provider-authorization；fullP4aPassed=false。准确命令、退出码、原始stdout/stderr、环境和断言均保留。入口为[验收器](p4a/verify.mjs)，限制和后续真实边界见[本包说明](p4a/README.md)。

实际运行 `npm run evidence:p4a -- docs/evidence/p4a/screens-final`，退出0。[原始stdout](p4a/local-validation.json)保留npm命令前缀；results.json只逐字节提取其JSON正文，没有改写结论。[进度stderr](p4a/results.stderr)及[收口复核](p4a/final-audit.json)记录提取散列、目标再核验和差异检查。后续复验用新路径，可直接 `node docs/evidence/p4a/verify.mjs <新截图目录>` 避免npm前缀；不覆盖本轮记录。

26项针对性/253次计数断言、275项当前全套/2771次计数断言、五项核心smoke/42次断言通过，均0失败/跳过；原生未埋点assert不计入断言统计。8项隔离变异检出PNG CRC、采用输入过时、冻结配置、内容hash、模型身份、伪造媒体Revision、恢复闭包和unknown防重发。完整P3b验收内嵌（13项及9变异），继续完整P3a及P0c/P2f隔离恢复，不删原gate；当前全套包含既有P2控制/领取/故障与P3a/P3b测试。

双worker只一次有效提交，八进程结果重放仅一候选，八进程批次重放仅一批次；合成供应商账本保存提交次数。受理后进程SIGKILL与响应丢失保留稳定request/remote identity及unknown，同一共享授权cap=1阻止后续提交，对账只查询不重发。接管/收窄阻止未提交工作，取消晚到仅保全媒体；接收/候选/收据/事件及v12升级DDL注入失败不产生宣称成功的半成品。四进程升级及已填充v12旧包恢复保全，缺失或损坏字节/接收登记拒绝完整备份。

真实Chrome 154.0.8037.99分别完成短片/连载的两目标、三PNG候选实际解码、局部重做、预览与单独批准采用、关页/宿主重开：[短片](p4a/screens-final/short.png)、[连载](p4a/screens-final/serial.png)。双作品各在禁原根禁网络、禁原根仅localhost两种OS隔离中恢复42表/15 blob与全部查询，字节/hash及succeeded/cancel_requested/unknown保持，随后继续Core或工作区图像/人审链。实测原根读取拒绝，全禁模式socket拒绝；恢复不继承旧会话/lease，使用显式新本地授权继续。

[恢复初验](p4a/development-recovery.json)发现授权查询缺稳定顺序，[浏览器初验](p4a/development-browser.json)发现新批次误继承旧复选目标；修复后[恢复](p4a/development-recovery-2.json)、[浏览器](p4a/development-browser-2.json)及最终统一验收通过。[全套初验](p4a/development-suite-initial.log)保留旧schema fixture尚未剥离新表及外层沙箱限制的失败。原始失败不覆盖；未为环境跳过Chrome/sandbox gate。未修改原SQLite锁/sidecar，不重复无关旧P0百轮或P1f/P2i完整阶段组合。

[治理检查](p4a/governance.json)仍exit 1，仅供体根`.DS_Store`散列/mtime与既有基线不同，其余248项匹配；本轮不触碰该文件、供体或历史基线，不宣称供体整体保全PASS。CURRENT和本索引为验收后状态同步，排除在实现目标散列集外。P3b既有未提交改动保留；没有真实生成调用、真实作品外发、资产迁移或commit/push/merge/tag/deploy。实际供应商费用/查询/取消/PNG兼容性未由fake证明，P4a最终gate仍开放。

## E34 P4a-09 显式本地图片接收

[新目标统一结果](p4a09/acceptance/results.json)绑定187个实现/合同/测试/脚本SHA256，运行期间不变。实际命令 `npm run evidence:p4a09 -- docs/evidence/p4a09/acceptance` 退出0；[stdout](p4a09/acceptance.stdout)与[stderr](p4a09/acceptance.stderr)保留原输出。结论严格为engineeringPassed=true、gatePassed=false、realCreativeSamples=false、pending-authorized-real-image-samples；原P4a-08仍pending，旧P0～P4a证据及脚本未重写。复现和最终材料边界见[说明](p4a09/README.md)，不以fake或截图关闭真实材料gate。

9项针对性/254次计数断言、26项P4a相关/253次、284项当前全套/3025次、五项核心smoke/42次全部通过，0失败/跳过；原生assert未计入这些计数。5项临时副本变异检出内容hash、采用基线、通用Revision伪造、备份来源闭包及拒用后未经重新批准采用。schema v14仅新增准确本地目标/接收两表，字节复用共用PNG校验和内容库，候选复用Revision，拒用沿原人审决定；导入者和原作者分开、未知null，无伪造生成身份。

可靠性验证含八进程同键接收仅一媒体/候选、双写者同head竞争、四进程首次升级、已填充v13生成采用/unknown旧包保全，目标/Revision/来源/收据/事件及文件write/fsync/rename失败不发布成功事实。回滚可保留未引用/pending字节，按既有规则备份；不误称跨文件系统/SQLite原子事务。缺失、损坏、不支持PNG、错项目/需求/过时输入及假Revision拒绝；已存字节丢失时幂等重放也不返回可用媒体成功。

真实Chrome 154.0.8037.99完成零Episode/连载局部显式文件选择、本机预览、3份合成PNG比较、拒用/分别批准采用、关页/宿主进程SIGKILL及重开后局部替换：[短片](p4a09/acceptance/screens/short.png)、[连载](p4a09/acceptance/screens/serial.png)。原P4a生成浏览器路径在新目标回归通过。双形态各在禁原根禁网络、禁原根仅localhost两种OS隔离恢复44表/19个blob及全部准确查询，succeeded/cancel_requested/unknown保持，恢复后继续同一接收/人审与原fake任务；原根读取明确拒绝，全禁模式socket拒绝。CURRENT和总索引是验收后状态同步，不纳入实现目标散列。

[初始外层沙箱失败](p4a09/development-workspace-sandbox.log)仅为127.0.0.1监听EPERM，[宿主重验](p4a09/development-workspace-host.log)通过；[新增旧库fixture初验](p4a09/development-local-2.log)保留旧图像授权不覆盖更新head而拒绝的失败，fixture按既有规则新授权后进入最终通过，未放宽产品授权。独立[浏览器初验](p4a09/development-browser.json)、[恢复初验](p4a09/development-recovery.json)、[全套初验](p4a09/development-suite.log)保留其当时目标，不替代最终记录。

[最终治理检查](p4a09/governance-final.json)退出1，仅既有供体根`.DS_Store`散列/mtime差异；其他248项一致，Markdown本地文件链接无错误。本轮不改供体、`.DS_Store`或历史基线，不宣称整体供体保全PASS。没有真实模型/媒体调用、外发/上传、用户资产迁移或commit/push/merge/tag/deploy；没有额外生成或下载图片以伪装真实样例。工程外最终仅待两份明确获准真实创作PNG及使用/来源声明，再在两种形态复现作品链与隔离恢复。

**2026-10-08真实材料补验（历史工程证据不覆盖）**：[补验JSON](p4a09/real-material-acceptance.json)独立记录用户自行以Image 2.5生成并声明许可的两份真实创作PNG。短片/连载各由真人通过`/images`完成同需求两候选、拒用、重新批准及采用，现行采用B、旧A/决定保留，两份接收字节散列与实际素材相符；短片还完成宿主重启读取。每种作品在全禁网络/禁原项目与仅localhost/禁原项目下独立恢复，各44表/13份内容逐项一致；恢复副本继续接收、批准和采用真实图片。四组隔离脚本退出0；首次隔离探针因误查存储根而非项目目录得到ENOENT，修正探针后四组重跑通过，非产品恢复故障。原A含有效`bKGD`块、当前接收器拒绝；使用仅去掉该块且IDAT字节不变的兼容副本，原文件未改，兼容性缺口留待窄修。原[工程结果](p4a09/acceptance/results.json)仍保留当时`realCreativeSamples=false/gatePassed=false`，新补验仅据独立证据令**P4a-09新gate通过**；原P4a-08付费图像provider资格继续pending，P4b/P5a及完整Alpha未成立。


## E35 P4b-01 视频最小生产纵向链

[最终统一结果](p4b01/acceptance-20261008/results.json)工程PASS，真实视频provider资格pending，Alpha未就绪。207个实际实现/测试/合同/验收脚本散列在运行期间不变；[最终审计与工具指纹](p4b01/final-audit.json)复核交付时散列、独立审查、Git HEAD与旧证据保全。[复现入口及gate](p4b01/README.md)，双作品Chrome截图见[短片](p4b01/acceptance-20261008/screens/short.png)、[连载](p4b01/acceptance-20261008/screens/serial.png)。

32项本包/381次计数断言、69项相关P2/P3/图像回归/1083次、当前全套316项/3409次、五项核心smoke/42次全部通过，0失败/跳过；六项隔离变异检出。真实H.264 MP4全帧解码拒绝伪头/PNG/空轨/损坏/截断/越界；正常、同授权重试及耗尽、双worker/八进程重放/双写者CAS、受理后SIGKILL、unknown不重发、取消晚到及各落盘/事务/DDL故障通过。schema v15只加三张媒体事实表，旧任务/额度/人审事实源不变。

双作品Chrome各完成两准确Shot需求/三候选、局部重做、预览/拒用/重新批准采用、旧采用及无关镜头保留、关页/服务重开；实际呈现首末帧像素不同。双作品×全禁网络/仅localhost四组禁原根新目录恢复各47表/26个blob，完整事实/字节/hash/准确查询一致，原图像与视频succeeded/unknown/cancel_requested/late保留，恢复后新授权继续视频及人审。原生成图像/本地图片浏览器及P4a-09/P2f恢复亦通过；没有重跑无关旧P0百轮或P1f/P2i组合。

[首次结果](p4b01/acceptance/results.json)保留实际UI刷新竞态：打开人审弹窗同时刷新候选，与确认刷新交叠可能恢复旧勾选。修复后慢媒体读取验证开弹窗不启动刷新，委派/授权/执行前后选择保持准确。[第二次结果](p4b01/acceptance-final/results.json)中局部重做已通过，但UI采样仅等seeked偶发早于帧呈现；改验收脚本等待requestVideoFrameCallback，产品不因采样限制修改。两次失败不覆盖，不伪装成最终通过记录。

[治理校验](p4b01/governance-final.json)保留既有供体根`.DS_Store`差异，其他248项一致，本地Markdown链接无错误；本轮不修改供体或历史基线，不宣称整体供体保全PASS。没有真实生成调用、真实材料外发、用户资产迁移或commit/push/merge/tag/deploy。停在P4b-01；人声、非人声素材生产、EditPlan、完整看片器和真实视频供应商验证均未包含。

## E36 P4b-02 人声与非人声最小工程链

[最终统一验收](p4b02/acceptance-final/results.json)声音工程PASS，真实人声供应商资格未验，Alpha false；233个实现/测试/合同/验收文件在运行期间不变。[复现与边界](p4b02/README.md)保留实际命令、输出、环境和先前失败。[最终审计](p4b02/final-audit.json)记录README使用说明/CURRENT/本索引收尾的文档增量及当前工具/文件指纹，不把验收后的说明文档当成重新运行过的测试。截图：[人声短片](p4b02/acceptance-final/screens/short.png)、[人声连载](p4b02/acceptance-final/screens/serial.png)、[本地声音短片](p4b02/acceptance-final/local-screens/short.png)、[本地声音连载](p4b02/acceptance-final/local-screens/serial.png)。

本包及直接AV基线56项/850次计数断言、相关P2/P3/P4a/P4b01回归97项/1417次、当前全套366项/4151次、五项既有核心smoke/42次，全部0失败/跳过；七项隔离变异检出。schema v16仅加五张声音表，固定受信媒体准备/对账/接收与来源守卫有限收敛，原图片/视频合同与事实不变。人声使用本机已安装Tingting引擎生成实际PCM16 WAV，非人声保留显式选择的原WAV/来源/许可，试听/预览/拒用/批准/采用互不代替；fake固定系统声音不证明VoiceProfile目标音色、台词读音或真人创作质量。[离线声音探针](p4b02/codec-provenance-20261008.json)与[合成人声样本](p4b02/codec-synthetic-sample.wav)保留实际字节及工具来源。

双worker/八进程重放、受理后SIGKILL/unknown不重发、确认失败重试/共享占额/取消晚到、已填充v15四进程升级、五表DDL及媒体接收/候选/收据事件回滚均通过。短片/连载×全禁网络/仅localhost共四组禁原根恢复，各52表/41个blob与准确查询全等；原生成/本地图片、视频、控制、unknown/cancel/late及人审不变，恢复后继续人声生产、本地声音接收及独立拒用/批准/采用。两个声音浏览器、原图像/视频浏览器、P4a-09及P2f恢复均通过；未机械重跑P0百轮/P1f/P2i组合。

[首次验收](p4b02/acceptance/results.json)保存全套并发项目初始化一次失败（当时断言未记录子进程详情）和一项未检出变异；增加断言诊断后[30轮240进程记录](p4b02/bootstrap-diagnostic.log)未复现，最终全套通过。根因未明，未修改锁策略，也不声称该竞态已修复。变异脚本此前替换共享接收中较早的同名报错而非候选守卫；精确定位后七项全部检出。独立审查定位合法WAV超过HTTP1MiB限制，已将audio-import与image-import明确限定23MiB、其他接口仍1MiB，6秒48kHz双声道原字节回归通过。默认沙箱Chrome失败转宿主同测；Blob fetch被CSP拒绝改同源字节验证，不放宽产品CSP。

[治理检查](p4b02/governance-final.json)只保留既有供体根`.DS_Store`差异，其余248个身份及Markdown本地链接结果可复核；本轮不改供体/旧基线，不宣称完整供体保全PASS。真实视频/人声资格、EditPlan/连续看片、真实材料与集中真人Alpha仍独立待验。没有真实付费调用、材料外发、资产迁移或commit/push/merge/tag/deploy；停在P4b-02。

## E37 P4b-03 百炼双路径离线工程与真实资格边界

**最新双路径资格（2026-10-12）**：[Wan 3.0视频 + Qwen Flash人声独立真人采用与后审恢复证据](p4b03/final-real-qualification.json)核验两次各自有效的真实生产Attempt、候选、用户批准/采用、采用后的完全断网与仅localhost隔离恢复；视频13份/人声14份Blob散列一致。私有视频/人声、原结果、后审备份与隔离恢复结果留在仓库外，公共汇总只含原/派生媒体散列及私有报告hash。历史离线/unknown/late及v1失败不覆盖；原探针providerQualified=false是当时尚未人审的事实。P4b-03所选两条真实资格已关闭，P5a组合EditPlan/看片与Alpha仍未完成；模型实际费用未核验。

[Qwen首次真实WAV兼容增量](p4b03/qwen-wav-compatibility-final/results.json)通过270项针对性、126项相关回归和5项smoke及专项并发/回滚/缺源/隔离恢复。共享两字段长度算法，Qwen HTTP完成与封装身份独立，Cosy旧合同保留，严格通用WAV及Wan不改。[既有原件接收恢复](p4b03/qwen-wav-compatibility-final/existing-qwen.json)保持首份真实unknown报告，原/派生/PCM及准确来源核验通过，原Attempt仅late、候选0；[双形态真实字节合成HTTP验证](p4b03/qwen-wav-compatibility-final/real-byte-replay.json)各候选1/人审0/Selection空，四组恢复通过，不算新真实provider资格。有效真实候选、用户批准采用和其后恢复仍pending，Ready for Final Real Call；本轮真实调用0，独立新单次仅免费授权摘要见[当前说明](p4b03/README.md#qwen首次真实wav兼容与最终调用准备)。历史结果不覆盖，私有媒体/SQLite/完整备份/日志留仓库外。


[当前Qwen Flash独立验收](p4b03/qwen-offline-final/results.json)通过216项针对性（新增60项）、117项相关回归和5项核心smoke，0失败/跳过；180份绑定文件及689份历史证据保持。HTTP非流式系统音色`xieshurou_v3.1`绑定新VoiceProfile/准确Cue，完成响应/request_id/audio.id/Token/下载来源/原WAV沿既有作品链；旧Cosy分支与Wan保留。新双形态四组OS恢复及原混合媒体/P2控制恢复通过，候选与人审/采用独立；本轮无真实调用，实际Flash兼容、真人审阅采用及其后真实恢复仍pending。未改schema/锁/lease/队列，无全套/Chrome/P0压力重复。

[官方协议与用户额度观察](p4b03/qwen-offline-final/official-contract.json)区分公开标价、用户报告的100万Token/剩71天及程序未验证状态；Cosy v3.5因无免费额度暂缓，Next不纳入。新调用须审查[准确摘要](p4b03/README.md#qwen-flash当前人声资格主线)、确认Flash用完即停已生效并单独授权；只免费、无自动重试/切换。原媒体/数据库/完整备份/日志只在仓库外私有结果根；公开只留脱敏JSON/散列，历史失败与原资格结论不覆盖。

[CosyVoice v3.5-flash独立离线验收](p4b03/cosy35-offline-final/results.json)通过156项针对性、117项相关音频/控制/备份回归及5项核心smoke，0失败/跳过；172份实现/合同/测试/脚本绑定，681份历史证据保持。文字设计创建/一次就绪查询与WS合成独立授权，准确新voice_id绑定新VoiceProfile及冻结需求；原v1配置/候选/采用不替换。新短片/连载注入探针各候选1、人审0、Selection空，四组OS隔离恢复同时保全原作品事实/音频与私有设计试听附件；原混合媒体/P2控制恢复通过。未改schema/lease/锁/Wan实现，未机械重跑全套/Chrome/P0百轮；没有真实调用或凭据读取。

[官方协议与费用核查](p4b03/cosy35-offline-final/official-contract.json)及[冻结分阶段调用清单](p4b03/README.md#cosyvoice-v35-flash文字设计迁移)区分公开规则、用户账户确认和程序未核验事实；只免费，禁止额外费用/自动重试/切换，真实设计/合成/新模型封装兼容及人审资格均pending。[v1历史核验](p4b03/cosy35-offline-final/v1-history-observation.json)保留原成功WAV散列及第二次InvalidParameter无音频结果，失败原因/模型是否下线未证实；旧unknown/late/not-qualified保持。完整新运行附件/备份/日志只在本机私有结果根，公开目录不收录媒体或私人路径。

[视频兼容与双路径最终离线验收](p4b03/video-compatibility-final/results.json)通过120项针对性、144项相关回归及5项核心smoke；无真实新调用。准确OSS加速主机无认证下载，未声明SAR需原生容器显示证据及全帧核验，原MP4/hash不变。[原视频补接收](p4b03/video-compatibility-final/existing-video.json)与[原人声复验](p4b03/video-compatibility-final/existing-audio.json)各两组OS隔离恢复通过，原任务仅late、候选/人审0。[真实字节合成协议重放](p4b03/video-compatibility-final/real-byte-replay.json)验证双模态×双形态候选及8组恢复，不作为新真实调用资格。原混合媒体/P2恢复与两条注入探针恢复通过；未机械重跑全套/Chrome/历史压力。最终视频、人声资格独立pending：仍需新增单次仅免费授权、正式候选后的可信真人审阅及其后恢复。

[证据封存清单](p4b03/sealed-history/manifest.json)记录685份原件的私有归档校验及8份另存脱敏副本，原件/hash不覆盖。以下涉及私有路径的历史原报告链接改指**带原hash的脱敏副本**，不是追溯改写旧验收；完整媒体/数据库/备份/base64输入被Git排除，仍保存在本机私有结果根。本轮完整运行输出同样保留私有，公开目录只收录适宜报告/散列及复现脚本。[最终审计](p4b03/video-compatibility-final/final-audit.json)确认163份源码绑定、664份历史文件和两份私有原输入不变；治理仅有既有供体根.DS_Store差异，791个本地文档链接无错误。

[实测WAV兼容最终专项验收](p4b03/sealed-history/wav-compatibility-final/results.json.redacted.json)93项针对性、97项相关回归、5项smoke全部通过；含新原blob写入/备份引用的八进程重放、事务故障、缺失原件及删派生说明拒绝、混合媒体/P2恢复。通用inspectAudio、原schema/lease/人审不变；只对有完整任务证据的CosyVoice实测44字节头做两长度字段显式派生。未重跑无关全套/Chrome/历史压力。

[既有真实原产物离线复用](p4b03/wav-compatibility-final/real-reuse/results.json)保留原始19,500字节与SHA256，记录派生hash和完整PCM不变的9728帧/22050Hz/单声道/441.179ms；原/派生同库blob在禁原根禁网络及仅localhost两种隔离恢复后可核验取回。未请求供应商或读取额外凭据。原任务已不活跃且租约过期，补接收只能为late：候选/人审均0、Selection不变；完整真实人声资格仍pending，原unknown/not-qualified不追溯改写。无需二次生成来修复或恢复这些字节；新真实候选验证若需要生成必须另获授权。

[首轮离线恢复失败](p4b03/wav-recovery-real-1/results.json)为验证脚本成员字段错误，非音频解码故障；[独立补验](p4b03/wav-recovery-real-2/results.json)通过。[前一轮专项结果](p4b03/sealed-history/wav-compatibility/results.json.redacted.json)92项针对性保留，最终结果增加拒绝删派生说明的断言，不覆盖任何原始/历史记录。下面费用/空间验证保留其运行时范围，不代表当前真实资格已通过。

[仅免费费用边界独立复验](p4b03/sealed-history/free-only-authorization/results.json.redacted.json)为当前探针增量证据：24项授权拒绝/声明测试、44项协议、21项相关控制及5项smoke通过，两条注入探针的完整备份/隔离恢复通过；150份实现/测试/合同/脚本绑定，276份历史文件原字节保全。旧`--accept-unknown-cost`拒绝；真实探针要求仅免费限制及两项用户控制台确认，声明来源与未验证的账户/供应商保证明确分离。未读取真实Key、未真实调用；额外付费未授权。未重跑全套、Chrome或无关压力，下述结果保留各自历史范围，旧费用命令及接受不确定费用文字不再适用于当前许可。

用户控制台已纠正Workspace ID为`ws-bbvmt4369h4054cj`（cn-beijing），此前`6969398`是API Key记录ID。[纠正后独立验收](p4b03/sealed-history/workspace-correction/results.json.redacted.json)为业务空间纠正时的离线结果：244份源码/合同/测试/脚本绑定，44项本包、156项相关、410项全套与5项smoke全部通过，5项变异检出；混合隔离恢复、原媒体浏览器、[视频探针注入](p4b03/workspace-correction/video-probe-fixture/results.json)和[人声探针注入](p4b03/workspace-correction/speech-probe-fixture/results.json)全部通过，正确空间配置进入作品事实链且无批准/采用。真实调用为0，视频/人声资格、真实兼容性和费用仍pending，Alpha false。

[历史保全](p4b03/workspace-correction/history-preservation.json)逐文件核对167份旧证据全部原字节不变。下述原验收保持历史语义：其错误空间配置不能证明当前真实接口/账户空间正确，也没有真实资格。当时的[首次联调摘要](p4b03/README.md#冻结的首次联调摘要v1历史配置)保留 v1 历史配置，不授予当前调用权限。

[原离线验收](p4b03/sealed-history/acceptance-final/results.json.redacted.json)当时工程PASS/Ready for Real Call，真实视频与真实人声分别pending，实际媒体兼容性和费用未知，Alpha false；244个实现/合同/测试/验收文件在运行期间不变，暂停恢复后的散列复核亦一致。[复核入口与冻结授权摘要](p4b03/README.md)明确北京业务空间、首次模型/两项合成输入/各一次、外发与费用边界。用户指定配置不等于批准调用；常规测试不读取真实Key或启动真实provider。

本包41项、直接相关156项、全套407项、五项既有核心smoke全部0失败/跳过；五项隔离变异检出。覆盖Wan异步提交、鉴权拒绝、原task_id查询、丢回执/超时/失败/未知不重发、恶意下载来源拒绝、完整原视频及取消晚到；Cosy认证握手、帧mask/分片/ping/关闭、准确task身份、task-started后单次提交文本、流式字节/usage、完整完成、断线/本地停止和WAV拒收。供应商数字usage存在原Attempt事件，不伪造token/金额；原schema/锁/lease与人审权限不变。

本包短片/连载×禁原根禁网络/仅localhost四组恢复，各52表/46个blob及准确查询全等，保留旧图像/视频/声音/unknown/cancel/late/人审，恢复后预览与独立合成人审通过；原P4b-02混合恢复、P2f恢复与原视频/两类声音Chrome回归通过。真实宿主入口另用[视频注入fixture](p4b03/acceptance-final/video-probe-fixture/results.json)及[人声注入fixture](p4b03/acceptance-final/speech-probe-fixture/results.json)走留存原字节、备份、离线恢复和localhost预览全路径，realCallMade/providerQualified均为false，未自动批准采用；这些原字节是合成工程证据，不能冒充真实生成材料。

[首次开发失败](p4b03/sealed-history/development-1.log.redacted.json)是新测试恢复API参数错误，后续通过；[隔离环境失败](p4b03/sealed-history/development-isolation-1.log.redacted.json)是外层拒绝sandbox_apply，[宿主同gate补验](p4b03/development-isolation-2.log)通过，未跳过隔离器或放宽产品。[第一轮完整验收](p4b03/sealed-history/acceptance-1/results.json.redacted.json)保留真实探针恢复收口补充前的目标，最终结果不覆盖它。既有供体根`.DS_Store`差异保留，其余248个文件身份与文档链接由治理检查复核；没有供体修改、真实模型调用、资产迁移或Git历史/发布操作。

## E38 P5a-01 准确 EditPlan 与连续看片

[独立验收](p5a01/acceptance/results.json)本包8项/168次断言、直接相关137项/1961次断言、当前全套644项/4312次断言、五项核心smoke/42次断言全部0失败/跳过；5项变异检出，298份绑定目标及1331份历史证据在运行中不变。[复现入口与边界](p5a01/README.md)登记唯一命令及完整原输出/环境/hash。

双形态actual Chrome：两个不同合成视频连续4秒，2秒切镜，人声从0.5秒起、第二镜头后0.25秒独立提示音实际渲染，原采样结束后归零；关页/宿主重开继续准确旧修订。已采用、未采用/已换采用、缺失/损坏、过时、错误范围及主动静帧有Core/HTTP/浏览器证据，缺视频不改图。八进程同键、双写者CAS、已填充v16四进程升级/DDL失败与六处事务失败、备份篡改拒绝均通过。两作品×断网/仅localhost四组禁原根恢复，各53表/23个Blob全等，原P4接收/候选/来源保全、旧凭据失效，继续留存/可信人审及隔离宿主供料下实际Chrome看片；原混合媒体/P2控制恢复及P4视频/声音Chrome回归通过。

[开发失败](p5a01/development.json)及其原日志保留，修正测试/fixture和旧schema期待；Chrome Unix socket受断网规则限制时沿既有P1f方式使用隔离权威宿主与独立浏览器，不放宽宿主gate。[治理结果](p5a01/governance.json)分别报告文档链接与既有供体.DS_Store差异，不把后者记为保全PASS。只关闭P5a-01；P5a-02时间调整/会话续期和P5a-03真实三模态最终组合未实施，Alpha=false，无真实供应商调用、资产迁移或Git历史/发布。


## E39 P5a-02 最小视听调整与可信连续操作

[最终独立验收](p5a02/acceptance-current/results.json)15项本包/341次断言、121项直接回归/1144次断言、全套651项/4483次断言、五项smoke/42次断言全部零失败/跳过；6项变异检出，309份目标及1353份历史证据在运行中不变。[复现命令与边界](p5a02/README.md)保持原v17/唯一作品事实，无新P4内核或供应商。

实际Chrome零Episode/明确Episode局部：4秒方案重排/帧裁为2.75秒，1.25秒切镜、声音0.25～0.75秒、源采样1000～5000及gain=0.5；实际电平比0.5007/0.4974、静音与结束位置成立。自然到期、完整可见提示、原成员受信一次性链接、未确认/丢响应重载同键恢复、只读与跨成员拒绝、本机文件恢复、CAS冲突显式另存、关闭/服务重启默认保存头及继续真实播放均有证据。实际workspace-cli/TTY r序号探针不输出链接；八新会话进程幂等、双写者CAS与会话/Revision/收据/事件故障通过。

双作品×断网/localhost禁原根四组恢复各53表/23blob全等，旧凭据拒绝，原媒体/候选/登记不变；新会话继续Core人审，恢复工作区实际看片、到期重入及未确认调整另存。原P5a-01完整Chrome和恢复回归亦通过，不机械重复P0百轮/P1f/P2i。

[开发失败与修复](p5a02/development.json)保留全部原日志及修复前代码；[首轮中止](p5a02/acceptance/aborted.json)、[可见性补gate前结果](p5a02/acceptance-final/results.json)、[最近边缘视口断言失败](p5a02/acceptance-visible/results.json)各自保留，不冒充最终目标。[治理](p5a02/governance.json)仍区分本地链接通过与既有供体.DS_Store差异。仅关闭P5a-02，标签暂存不是权威自动草稿/跨设备保证，Chrome处于隔离宿主之外，不宣称专业同步/NLE/真人评价/远程认证；P5a-03真实三模态最终组合仍pending，Alpha=false，真实调用与Git历史操作均0。


## E40 P5a-03 真实三模态最终工程组合

[独立验收](p5a03/acceptance-current/results.json)本包10项/87次断言、直接106项/1413次断言、全套661项/4573次断言、五项smoke/42次断言全部零失败/跳过；四项隔离变异检出，333份目标及1409份既有证据在运行中不变。七个Alpha前置逐项有本包组合证据，Alpha Engineering Ready=true；P2h和真人体验=false。原P4a09/P4b03资格/失败及P5a01/02历史未改写。

真实原字节Image2.5、Wan MP4、Qwen原/派生WAV及显式算法非人声cue组成短片/连载局部，原来源档案与新用途/采用分开；7→4.5秒的顺序/帧裁/声音时间及gain调整，实际RMS比0.49264/0.49299、源视频时差本轮≤55ms，关页/服务重开继续。当前Codex实际JSON入口提出候选及两轮准确后代继续，既有材料/委派冻结、次数/控制阻断可核验，没有内层模型或供应商新生成。

同一共同后台/工作区两个共同工程UUID、两独立Chrome配置完成所选图片返修/拒用/回退、成员甲另存/成员乙分别批准采用，并断言无关作品/视频/历史不变。最终双作品共同恢复禁原共同根/P4/图片根，断网和仅localhost各55表、47/48blob全部等值，旧成员/执行凭据禁用，合成unknown不重发；恢复实际双作品看片、自然到期/原成员重入、未确认增益保留并各自另存。

[复现和私有边界](p5a03/README.md)记录命令、源包散列、失败修复及停止范围。真实媒体/截图/完整源包/失败恢复副本/JSONL原记录留仓库外；版本化结果只含脱敏指标/hash与合成测试输出。历史排序/跨作品默认修订现场故障已修复；源用户原人审与新工程会话确认、工程Ready与真人质量明确区分。原供体.DS_Store差异单列，不冒称全供体保全。没有Git历史操作或进入P2h/完整P5/P6。


## E41 UX-01 统一导航与准确继续

[历史独立验收](ux01/acceptance-takeover-20261013/results.json)和[复现/失败修复索引](ux01/README.md)保留正式提交588e7f9时的12项本包/89项直接回归/五项核心smoke及实际Chrome闭环；不以UX-02a后续实现改写旧目标。

## E42 UX-02a 镜头与声音的创作者工作区

[独立验收](ux02a/acceptance-20261013/results.json)4项本包、108项直接回归、五项核心smoke全部零失败/跳过，语法通过；[真实Chrome](ux02a/acceptance-20261013/screenshots/results.json)19项命名场景及原UX-01四个会话/深链专项通过。准确短片/连载局部、同名多方案/身份、历史原文/素材、重复台词/Unicode、跨镜头和独立声音、当前素材状态、原预览/局部返修/人审/看片准确入口、未确认刷新和丢响应同键重试、只读/重启及视口/键盘均有当前证据。

[验收报告与截图](ux02a/README.md)记录失败、修复、修改面及UX-02b接缝。运行期间全部目标和既有证据不变；没有新schema、锁/lease/备份机制、真实供应商调用或真实作品改动。标签暂存不等于权威草稿/关闭标签保证，工程通过不关闭真人评价或后续UX-02b/03/04。治理仅本地链接通过，已有供体.DS_Store差异不冒称完整保全PASS。

## E43 UX-02b 统一候选比较与创作者审阅

[完整独立验收](ux02b/acceptance-20261013-01/results.json)3项本包、157项直接回归、五项既有核心smoke全部0失败/跳过，语法通过；219份实现/合同/测试/脚本和2527份既有证据运行中不变。[工程报告/Chrome实际截图](ux02b/README.md)列明19项双形态准确需求、多来源/同名/历史候选与独立采用、PNG/MP4/WAV实际预览、可读原可信人审、所选目标mock新尝试、拒用重批/两成员竞争、丢响应原命令单次核对、未确认意见恢复、异常素材/权限/实际到期和视口/键盘；原UX-02a、UX-01媒体/四会话深链专项全部通过。

无新schema、候选库、自动采用、真实provider/模型调用、外发或真实资产修改。原核心/来源/人审/Selection/EditPlan仍为唯一事实；多个查询是观察而非整体事务快照，标签暂存不是权威草稿/关闭标签恢复。任务中心/播放器改造留UX-03/04，P2h真人gate与长篇性能不由工程结果替代；本轮停在UX-02b。治理仍只报告已知供体根`.DS_Store`历史差异，不宣称全供体保全PASS。

## E44 架构解耦审计与可替换客户端证据

正文及事实图归[architecture](../architecture.md#架构解耦审计与重构设计)，取舍归DECISIONS A23，待评审工作包归delivery；没有另建报告或实施重构。[源码导航清单](architecture-decoupling/source-inventory.json)绑定7393acf上的74个src模块、269条静态导入边和唯一9模块强连通分量，导入统计只提供导航，不作为缺陷判据。

[直接行为结果](architecture-decoupling/behavior-01/results.json)为9个既有测试文件47项通过、0失败/跳过；2819份实现/测试/业务合同/历史证据运行中不变。[独立客户端最终结果](architecture-decoupling/acceptance/results.json)13组观察通过，固定Node与实际Chrome、临时合成零Episode短片/连载局部，从原HTTP完成写作/冲突正文、草稿与版本/历史方向、独立批准采用、准确码点来源Shot、PNG/MP4/WAV读取、第二图片接收比较、两个视频与两段声音连续播放、两轮原mock候选/接管、关页与服务重开、只读拒绝。原页面脚本未加载，仅可选复用原EditPlayer；[路径记录](architecture-decoupling/acceptance/http-trace.json)、[短片](architecture-decoupling/acceptance/replacement-0.png)与[连载截图](architecture-decoupling/acceptance/replacement-1.png)可复核。最终保护2818份文件，明确排除本轮维护的证据导航索引。

测试方法与局限：[探针](architecture-decoupling/replacement.mjs)通过CDP在同源空页装入[独立视图](architecture-decoupling/client.js)，没有放宽原HTTP身份/同源边界或修改产品资源；素材全部原fixture本机合成。项目创建/初始材料为受信预置，浏览器create-project不存在的事实另测NOT_FOUND；视频/人声生产通过原fixture，独立客户端本轮测试其读取/播放。模拟人审不冒充真人评价；UI模拟adapter契约、目标应用服务和统一驻留工具传输仍是设计。

[attempt-01](architecture-decoupling/attempt-01/results.json)保留外层监听EPERM；[attempt-02](architecture-decoupling/attempt-02/results.json)保留探针材料起点与期待守卫不符；[attempt-03](architecture-decoupling/attempt-03/results.json)完整通过后，最终版本将两部作品电平独立采样并刷新截图。全部失败/结果不覆盖，产品未改。复现命令登记在[AGENTS](../../AGENTS.md)；不运行全npm test、旧P0百轮/P1f/P2i组合、新隔离恢复或真实供应商。本轮证明架构判断及有限替换可行性，不重签Alpha/旧provider资格，也不自动开始AR-01。

[治理原输出](architecture-decoupling/governance-01.json)本地链接无错误，整体exit 1：原供体根`.DS_Store`的hash/mtime差异，另有现场存在而历史清单未列的`duanjugenenterprisev2.3.5.4.zip`与`编剧工作台v1.8.8.zip`。没有改供体、删除ZIP或更新基线来消除差异，不宣称全供体保全通过。

## E45 AR-01与真实Codex写作合并设计依据

这是E44之后的增量施工设计，基线`0fa6ba05ddba37151b98a672272783b7f33caba1`；不重新审计、不实施重构。[研究记录](architecture-decoupling/writing-design-01/research.json)保存20份所读源码/合同的基线hash，以及本机`codex --version/--help`、`exec --help`、`app-server --help`的原输出/退出码，CLI为0.160.1。只读帮助不启动推理；PATH alias警告保留，不能据此推定认证/模型成功或失败。

新证据定位到固定单目标JSONL直开Core、continue无请求键/内存后继绑定、落账响应丢失查询缺口、writing mock边界和作品初始化/便捷重入缺口。官方MCP、非交互和app-server文档的已核对URL及限制写入记录；没有读取凭据、启动MCP/app-server、验证Desktop或调用真实模型。20份基线hash用于定位设计依据，后续设计文档更新不改这份研究快照。

方案唯一入口为[delivery合并Goal](../delivery.md#ar-01与真实codex写作的合并goal)，[architecture](../architecture.md#ar-01真实写作接入增量设计)负责接缝选择，[domain](../domain.md#ar-01合并写作增量合同)保存合同，A23增量说明范围理由。E45当时完成的是设计，S0～S4、原AR-01 gate、新增W gate及一天真人体验均未执行；E44的47项测试/13组观察保持历史，不算本轮复验。验证仅按文档任务运行差异与本地链接/供体检查，原历史结果不覆盖。

[最终治理输出](architecture-decoupling/writing-design-01/governance-final.json)检查1106处本地文件链接，无坏链接；整体exit 1仍为供体`.DS_Store`的hash/mtime及两份ZIP未列于旧清单的差异。此次未改供体或重写历史基线，不宣称完整供体保全PASS。


## E46 AR-01与真实Codex写作工程交付

[最终封箱](ar01/s4/seal-04.json)绑定当前实现、合同、测试、验收脚本与逐项gate证据，原AR-01-01～06及W-01～08共14项工程PASS。application/creatorBridge/realWriting/recovery为PASS，experienceReady=true，humanDay=not_started；本轮停止于S4，不启动AR-02其余、AR-03/04、UX-03/04、媒体或真人质量验收。日常使用见[README](../../README.md#使用入口)，机制取舍见[A24](../DECISIONS.md#a24-真实写作采用原生工具循环与唯一受控接收)。

| 阶段 | 当前证据与覆盖 |
|---|---|
| S0 实际工具接缝 | [空head真实首稿](ar01/s0/real-02.json)、[身份及OS隔离九项负例](ar01/s0/qualification-01.json)、[首稿/接收回归](ar01/s0/review-green-02.txt)。实际CLI发起initialize/tools/list/read_context/submit_candidate/candidate_result，独立Core核同一正文/候选/来源；首稿使用持久项目合同和准确人写想法，没有伪造startRevision或放宽delegate。 |
| S1 独立应用合同 | [直接/HTTP契约测试](../../tests/workspace-application.test.mjs)、[全套714项](ar01/s4/full-02.txt)、[三项漏守卫变异](ar01/s4/local-02/mutations/results.json)。显式Context、版本化Writing/Review/WorkspaceRead、原URL兼容与同一人审；构造不启动worker，无第二库。 |
| S2 初始化与独立前端 | [八处初始化中断/重放](ar01/s2/provisioning-01.txt)、[新Chrome双形态](ar01/s4/local-02/new-frontend/results.json)、[会话/丢响应/重入](ar01/s4/local-02/lifecycle/results.json)、[最终导航定序回归](ar01/s4/navigation-green-01/results.json)。旧权限不升级，mock根隔离；正式页面仅加载新控制器/API adapter，普通动作无UUID/配置搬运。 |
| S3 真正写作 | [9次实际调用与双作品](ar01/s3/real-02/results.json)，逐次call-01～09关联CLI可执行文件/有效配置、可观测模型身份、准确快照、协议、提交requestId、原收据和独立Revision。短片大纲/人物/剧本/台词/文字分镜、接管后两轮真实返修、连载第十二集局部及准确相邻材料成立；保存/批准/采用分离，旧版另写保留，未产生Shot/AV/媒体事实。 |
| S4 工程封箱 | [全套行为](ar01/s4/full-02.txt)、[五项smoke/原UX-01四专项/UX-02b完整Chrome/新界面](ar01/s4/local-02/results.json)、[四组实际成果恢复](ar01/s4/recovery-05/results.json)、[双击入口/强退重开/停止](ar01/s4/entry-02/results.json)。双作品各55表、短片9与连载3个blob及20/9项查询恢复前全等；禁原根/禁外网的恢复服务由隔离外Chrome仅经localhost访问，后续编辑、独立人审、旧新界面交替保存通过。旧成员/桥凭据失效、私有配置不入备份，无自动模型调用。 |

实际授权为当前ChatGPT账户的本机绑定（公开只留账户hash）、Codex CLI 0.160.1、gpt-6-astra/max、仅本轮合成想法/生成文字/返修反馈；16次受管启动/并发1/每次256 KiB输入与64 KiB正文/工程交付或七天先到。实际共11次启动：S0两次（首次协议执行不完整、第二次首稿成功），S3九次有效写作。封箱逐次补录CLI实际可得totalTokens；输入/缓存/输出拆分及金额未知时为null，不将CLI内部请求数或金额称为硬封顶。私有原始协议/CLI记录与本机库保留在忽略目录；公开只含获准合成材料、必要身份/事实hash与工程截图。

原S3绑定保持原样。S4现场重开暴露busy操作期间切换作品被忽略的导航竞态，[红例](ar01/s4/navigation-red-02/results.json)与绿例验证修复。产品差分严格仅三处导航禁用状态，所有src、tests、API、真实执行、协议、控制与接收文件仍与S3相同；独立评审确认不影响已完成的九次真实生成。当前新目标已重跑完整规定Chrome合同、普通入口和四组恢复；封箱`sourceEvolution`同时保存旧/新hash及沿用理由，不声称旧S3全文件散列等于新目标，也不重发成功调用。

失败与修复均保全：S0 [real-01](ar01/s0/real-01.json)握手后缺必要code-mode-host，沿默认拒绝沙箱只放行该固定CLI同包宿主后实际工具调用成立；null协议参数和候选查询权限的评审缺陷有红/绿例。S2修复历史写法误走主写法、到期清掉未确认请求键、已有人工首稿却缺基础合同三项评审发现并独立复核。S3 [real-01](ar01/s3/real-01/results.json)首份正文已入库，但证据只取前200事件漏收据；分页核验原协议和Core后复用该成功任务，未重复生成。全套首次[full-01](ar01/s4/full-01.txt)高并行ffmpeg合成超时，独立相关回归及并发2的完整714项重跑通过，没有修改产品或跳用例。恢复[01](ar01/s4/recovery-01/results.json)/[02](ar01/s4/recovery-02/results.json)为Chrome在隔离内的Unix IPC/CDP限制；改用原有的隔离服务加外部Chrome方式，未放宽原根和IP限制。[03](ar01/s4/recovery-03/results.json)为脚本误要求未修改正文的保存按钮可用；[04](ar01/s4/recovery-04/results.json)通过后，最终UI修复再以05复验。原生[entry-01](ar01/s4/entry-01/results.json)保留导航竞态发现，entry-02通过。其余开发和首次断言失败仍留原目录，不覆盖为成功。

验证范围依据AR-01合并合同：schema/事务/锁/sidecar/lease/备份机制未改；当前全套覆盖原P1草稿/协作和媒体Review消费者，另补八进程同键、两会话CAS、重连/切目标、撤销/晚到、收据/事件失败与初始化故障。没有重复P0百轮、完整P1f/P2i，也不将其历史PASS冒充本轮已运行。工程人审是自动化成员操作，不代替真人决定；历史分叉当前只供人工编辑，Codex入口明确绑定原写法。未确认浏览器缓冲不算权威备份，远程身份/60集质量/真人长期体验保持原边界。

[本轮治理校验](ar01/s4/governance-02.json)核对本地文件链接与供体快照。既有供体根`.DS_Store`的hash/mtime及两份ZIP未列于旧清单的差异继续保留，不宣称完整供体保全通过；未修改供体或历史基线。旧E13～E45结果不改写。

## E47 AR-01动态账号模型与推理档位

本轮在main基线39cffd9直接施工，没有Git历史或发布操作。改动集中于writer-host运行时装配、writing-configuration目录/兼容性发现、writing-service按任务选择、writing-codex独立CODEX_HOME及writing-runner来源核验；executor-identity与原control/execution-control/controlled-creator增加可选完整配置校验，原schema v18、事务、锁、lease和作品/人审语义保留。前端新增三个选择器及明确另建未启动任务出口；无新npm依赖、通用provider路由或后续AR/UX施工。原因与合同分别见[A25](../DECISIONS.md#a25-写作配置按任务绑定账号与cli安装分离)、[领域增量](../domain.md#ar-01动态写作执行来源合同)、[CFG验收](../delivery.md#ar-01写作间动态账号与模型配置增量)。

[最终目录](ar01/configuration/catalog-03/results.json)来自两个账号绑定的实际Codex app-server/model/list，并逐模型/档位/default与运行目录缓存核对。主账号引用~/.codex、副账号引用~/.codex-alt；新目录跨本机已有安装探测首个兼容CLI，已存任务继续严格按原hash解析。本轮两账号均经0.162.1支持7模型：GPT-6.1-Sol、GPT-6-Astra、GPT-6-Sol、GPT-6-Luna、GPT-5.6-Sol、GPT-5.6-Terra、GPT-5.6-Luna。两款Luna为low/medium/high/xhigh/max，其他五款再含ultra；默认值取各账号目录（如Astra主medium/副low），不做手写模型名单。隐藏的gpt-reserve/codex-auto-review、内置fallback的gpt-5.5不误列。官方[协议参考](https://learn.chatgpt.com/docs/app-server#models)用于字段解释，当前实际能力以本轮运行结果为准。

[真实图形入口与截图](ar01/configuration/native-04/results.json)、[副账号选择](ar01/configuration/native-04/short-alt-seven-models.png)、[主账号选择](ar01/configuration/native-04/native-main-luna-high.png)、[窄屏](ar01/configuration/native-04/narrow-configuration.png)证明实际开始写作.command可用、重开保留选择，原作品事实及blob未变；保留旧codex-binding.json，不覆盖认证/配置/旧任务。真实入口新增的明确合成验收作品保留，不删除既有资产。

| 当前真实写作证据 | 实际启动身份与链路 |
|---|---|
| [主账号](ar01/configuration/real-main-03/results.json)、[实际交稿截图](ar01/configuration/real-main-03/delivered.png) | CLI 0.162.1 / gpt-6-luna / high；非秘密账号hash cd17ee712e… |
| [副账号](ar01/configuration/real-alt-01/results.json)、[实际交稿截图](ar01/configuration/real-alt-01/delivered.png) | CLI 0.162.1 / gpt-6.1-sol / medium；非秘密账号hash 1dc019e92f… |

两次均由真实Chrome选择进入原ProductionAuthorization、ContextSnapshot、Run/Attempt；客户端启动banner核验CLI/模型/档位，所选认证与CLI/tool-host hash按任务固定。真实模型调用MCP的read_context、submit_candidate、candidate_result，独立Core读取原候选/Revision及准确来源，均未自动批准/采用。全局两账号认证/配置/缓存内容hash不变。当前授权为仅新合成故事、最多4次启动/并发1、每次256KiB输入和64KiB正文、本Goal内有效；实际2次，内部请求次数与金额不硬封顶，usage/amount为未知。原AR-01的11/16历史额度不复用；未逐一真实调用其余五个展示模型。

[当前完整719项](ar01/configuration/full-02/results.json)、[原始TAP](ar01/configuration/full-02/stdout.txt)、[51项针对性](ar01/configuration/behavior-02/stdout.txt)零失败/取消/跳过。[原AR-01完整本地验收](ar01/configuration/local-02/results.json)覆盖五项smoke、语法、原三项守卫变异、UX-01四专项、UX-02b完整Chrome、新写作间双形态及生命周期，不跳gate。[新身份屏障](ar01/configuration/identity-gates-01/results.json)验证直接受控接收拒绝错账号/档位/二进制/CLI版本及缺配置，并检出移除接收指纹守卫与配置结构守卫的两项临时副本变异。

[双形态配置Chrome](ar01/configuration/browser-02/results.json)验证七模型实际档位、轮询/重开不清选择、运行中改选不改绑、原任务仍按原账号/档位交稿、无自动采用；配置拒绝后明确保留未启动原准备，再用新命令/选择继续。单元另验证同键原输入、错指纹、账号/CLI/tool-host变动拒绝、原准备服务重启及来源备份。旧缺完整配置的准备不自动绑定新选择，未知或已有Attempt不能借另建出口丢弃原请求。[独立审查与修复复核](ar01/configuration/review-01.json)关闭两项实际发现：旧pending锁死及不兼容新CLI连带禁用兼容安装。

[四组真实成果隔离恢复](ar01/configuration/recovery-01/results.json)覆盖主短片/副连载，每份55表、2blob逐表逐byte相等；OS禁原库、私有配置与两个账号目录，分别完全断网及仅localhost。旧成员凭据失效，localhost中旧桥凭据拒绝；离线Core准确人工续写/同键重放，新旧UI可继续保存、独立批准/采用及准确读取。原授权、Run/Attempt、候选、交稿完整configuration保留；无私有连接配置随包，无模型自动续发。

失败原样保留：[catalog-01](ar01/configuration/catalog-01/results.json)发现旧CLI内置名单与账号目录不一致；[behavior-01](ar01/configuration/behavior-01/stdout.txt)为外层loopback禁用，宿主同命令相关51项通过；[local-01](ar01/configuration/local-01/results.json)中UX02b各功能gate均成立，但当时修改源码使hash稳定门槛失败，冻结后local-02全绿。[native-01](ar01/configuration/native-01/results.json)发现旧常驻宿主未重载，停止再启动后载入新代码；[native-02](ar01/configuration/native-02/results.json)为验收reload误观察旧DOM，置reloading后[native-03](ar01/configuration/native-03/results.json)通过，审查修复后的最终目标以native-04为准。

[real-main-01](ar01/configuration/real-main-01/results.json)因合成路径128字节超过macOS Unix socket长度在宿主启动前失败，缩短至99；[real-main-02](ar01/configuration/real-main-02/results.json)prepare成功但start前报WORKSPACE_ERROR，无Attempt/实际启动。补齐目录错误码与兼容元数据核对后real-main-03成功；未把失败重写为成功，也未重新生成已成功任务。旧full-01为修复前718项历史绿，不冒充最终719项。

[治理结果](ar01/configuration/governance-02.json)验证本地文件链接；供体根.DS_Store hash/mtime与两个既有ZIP清单差异仍保留，完整供体保全不宣称PASS。本轮不改供体或旧AR-01结果，不重跑无关旧P0百轮/P1f/P2i；范围依据是共享执行来源JSON的全套回归、控制竞态/故障及新来源OS恢复，没有改DDL/锁算法。未来CLI仅在通过必要能力/目录及客户端身份检查后可用，本轮实际真实资格为0.162.1；7模型展示资格不代表七次供应商写作资格，真人一天/P2h仍not_started。工程交付后停止自动施工。


## E48 总体产品设计与独立审查

[总体产品设计书](../product-design.md)以`4916fb9`为调查基线，交付A～F：24项现状与缺口、双形态非线性动线、四空间及共享能力、七个外部产品/两供体/三组历史UX取舍、13项下一轮独立原型任务、工程依赖与CRR未来边界。[独立初稿](product-design/20261015/independent-initial.json)先于历史设计回查留存；[参考台账](product-design/20261015/references.json)区分官方帮助、营销说明和访问失败，[源码索引](product-design/20261015/source-catalog.json)绑定调查文件及所引用历史结果，不把旧PASS算成本轮产品验收。

用户明确授权独立只读Agent审查，[初审/处理/复审](product-design/20261015/review.json)关闭两项P2依赖遗漏：不可变Shot/AV/EditPlan范围与跨方案旧素材沿用，及直接影响/递归生产阻塞/旧基线可读预览的区别。补正参考操作与锚点、回退/保护场景；关闭发现不表示新增能力实现或体验获准冻结。

[创作关系图](product-design/20261015/business-v2.html)和[空间关系图](product-design/20261015/spaces-v2.html)是可独立阅读的HTML图示，非产品交互模拟；各自9/9图形检查、四档桌面尺寸及明暗截图已核查。原三泳道图的首屏溢出、沙箱Chrome启动失败及修正前图示保留，最终交付以v2及其散列收据为准。[交付核验](product-design/20261015/verification.json)逐项对应需求、文档链接/锚点、图示和起点保全；本轮仅文档/研究，不运行产品测试、真实模型或媒体，不修改供体、产品源码、既有运行结果或真实作品。

设计提案待用户评审。下一轮须另行启动丰富内容的独立高保真交互模拟，由用户操作、反馈并决定整体体验是否冻结；当前没有正式施工包、迁移或自动后续实施许可。


## E49 U1 统一工作台外壳

`/studio`以W v1.8.8实际样式与交互为基准：12份CSS及markdown-it原样复制，来源、散列与声明见[复用清单](u1/reuse.json)和[NOTICE](../../web/vendor/screenwriter-1.8.8/NOTICE.txt)。[原版/新版关键页对照](u1/comparison.html)覆盖作品入口及明暗阅读；原版在`tmp/u1`的隔离模拟副本运行，全部JS/CSS与供体相同，不启动供体后端。新版截图用真实Core上的合成资料，不能当作用户实际创作或模型质量证据。

[Chrome最终结果](u1/acceptance-20261025/results.json)18项观察通过，且所列实现/测试/脚本在运行中hash不变；[原生摘要](u1/native-summary-20261025.json)另核对本机已有8部作品、10项运行及真实正文/准确版本，排除认证会话表后的业务事实与内容字节不变。实际作品明细和截图仅在忽略的`tmp/u1/native-03/`；共享证据不含私人正文、作品标识、凭据或账户绑定。测试中的新任务均为既有兼容验收器的本地合成执行，没有真实模型调用。

5项[本包行为](u1/validation-20261025/behavior.txt)、27项[相关回归](u1/validation-20261025/regression.txt)、5项[核心smoke](u1/validation-20261025/core-smoke.txt)均零失败/跳过；[check](u1/validation-20261025/syntax.txt)仅语法检查。[旧写作间Chrome](u1/compat-write-20261025/results.json)和[UX-01中断深链接](u1/compat-navigation-20261025/results.json)保持原有完整路径。兼容证据后仅新壳会话轮询修复及本包测试/许可记录变化，未修改这两条旧路径的代码；精确差异由[封箱](u1/seal-20261025.json)记录。

独立审查指出旧会话轮询的迟到错误会覆盖已完成的可信重入，已用Chrome定序复现并加启动代次/会话/位置检查；新浏览器gate同时验证迟到报错被丢弃和当前会话自然到期仍提示。[审查记录](u1/review-20261025.json)、[定序失败](u1/development/browser-race-red.json)与其他开发失败保留，不改写历史结果。主仓原有3154份证据文件未变，证据索引正常更新；两套供体194+54文件本轮字节/权限/mtime不变。治理脚本仍有与U0完全相同的137项历史差异，无新增错误，不能将其写成完整治理PASS；详见封箱。

U1不接正文写入、人审提交、真实助手发起或制作后台；制作页为同作品上下文的接入状态与现有页面入口。默认双击仍进入`/write`，新壳从顶栏显式进入。未迁移作品、清理旧原型、修改供体或运行旧P0压力/整套P1/P2组合；验证范围按U1只读客户端修改面选择。工程验收不代替用户的实际体验接受，不自动推进U2。

## E50 U2 编剧与连续讨论本地工程

[本地验收索引](u2/local-20261025/results.json)绑定`aa855c3`提交时的源码、测试与脚本；完整行为778/778、双形态Studio13项、生命周期5项和四组OS恢复通过。新界面完成人工草稿、留存、比较、分叉、独立人审；连续讨论和受控写作使用两账号的本机实际缓存目录及合成执行器，验证固定配置、准确资料、原请求核对、晚到结果和作品/成员/账号隔离。当前证据不包含真实模型推理或目录联网刷新，完整U2真实gate仍pending，默认入口仍`/write`。

[浏览器结果与截图](u2/local-20261025/browser/results.json)、[生命周期](u2/local-20261025/lifecycle/results.json)和[恢复](u2/local-20261025/recovery/results.json)均使用明确合成作品。短片/连载各57表、5/4个blob及3轮讨论，在完全断网及仅localhost的四组恢复中全等；原凭据拒绝、原生缓存排除，恢复后能继续人工编辑、批准、采用，旧`/write`读到同一准确新稿。宽屏与390px视口截图已检查；不代替真人长期体验或真实手机验收。

[原AR-01整包](u2/local-20261025/ar01-local/results.json)包含五项smoke、语法、原守卫变异、UX-01四专项、UX-02b完整Chrome及旧写作间/生命周期，全部通过。其后唯一已有产品文件变化为`studio-editor.js`的冲突分叉初始草稿计数0→1，此模块不由上述旧路径加载；当前778项、新壳13项、生命周期及恢复已在修复后运行，索引保留准确前后散列，不改写原记录。未重跑无关旧P0百轮或P1f/P2i历史组合。

[独立审查](u2/local-20261025/review.json)及RED/GREEN证据记录原生片段误认最终回复、用户clientId核对、助手挂载缓冲、写作丢响应与冲突分叉修复。恢复脚本的引号、控件禁用期间操作和异步加载等待、生命周期夹具次序等测试问题单独记录；UX02b核对先隐藏pending而仍在读取的窗口已实测，原脚本只改为等待操作结束，未据此修改旧素材产品。所有失败原始记录仍在本轮`tmp/u2/`各独立结果目录。

[真实资格脚本的合成预演](u2/local-20261025/qualification-rehearsal/results.json)完成五次合成提交，`realQualification=false`。该快照曾拟定五次自动真实提交；用户随后取消此方案，现由本人在工作台验收，`qualification --real`已在外部交互前拒绝。历史合成预演和未获授权的事实保持，不把其改成真实PASS。两套供体194+54文件相对本轮起点字节/权限/mtime未变；3201份既有证据中仅两份验收脚本与本索引按本轮范围更新，历史结果未覆盖。治理仍是与U1相同的137项历史差异，含旧外部材料断链，不能写成完整治理PASS。

[资格结果恢复衔接](u2/recovery-qualification-20261025/results.json)补齐同一恢复入口对qualification结果的支持；保留原browser每部2线程/3轮要求，资格样例分别要求主2轮/副1轮及准确配置、候选、采用记录。两种输入各完成四组OS恢复，资格样例每部57表/3blob，禁原库、私有配置、账号与原生会话缓存后仍可读讨论并继续人工编辑/审阅。恢复全过程零模型调用；资格样例来源仍是合成预演，`realQualificationRecovery=false`。三项无效输入检查拒绝将合成标为真实、不完整提交数及过时源码；独立只读复核无发现。仅两份验收脚本和相关文档变化，原产品/测试字节未变，778项及旧AR本地证据继续适用；旧结果不重写。


[工程交接与新版专用入口](u2/handoff-20261025/results.json)按用户调整后的安排关闭本轮离线工程，真人/真实调用保持`pending_user`，默认仍`/write`。新增「打开统一工作台.command」与`studio:start`，复用原可信入口、服务及作品库；当前27项前端行为、17项宿主相关回归、5项smoke、双形态Chrome13项、生命周期5项和四组OS恢复通过，原778项/AR-01证据按明确消费边界保留。新入口真实本机准备先为8部已有作品创建并还原核验备份，再重启当前宿主并验证原业务事实/blob、配置保全及新旧选择页；只新增空讨论表。私有内容/截图不进入公共证据，Agent联网目录刷新与模型调用均0；这不证明用户实际账号/模型的当前调用资格或真人体验。完整治理仍有既有137项差异，未把工程交付写成治理全绿。

## E51 U2 真人创作体验重构

首次真人体验否定了E50界面，不能以其工程PASS维持原体验。此次实际运行隔离参考模拟页、查阅原W前端及U1已验收画面，重建文稿操作和整个助手。保留U1主题与分栏，对话、正文优先显示；配置/资料/历史按需展开，写作有清晰的进行中和交稿卡。[新旧对照页](u2/ux-20261025/comparison.html)使用同一丰富合成故事，区分原U2、当前界面与U1参考，不以真实模型质量作展示。

[最终索引](u2/ux-20261025/results.json)绑定本轮目标。[796项全套](u2/ux-20261025/behavior/full-suite.tap)全部通过、无取消/跳过；[新版Chrome](u2/ux-20261025/browser/results.json)通过10项交互及命名弹窗会话重入增查，[视觉状态](u2/ux-20261025/visual/results.json)另通过6项。42张新版截图覆盖空白、长文、多轮Markdown/表格、讨论历史、主副账号配置、写作进行中/交稿、命名/比较/分叉/人审、目录关闭、明暗主题及1440/1280/1024/390视口。所有按钮执行真实产品API，执行器与作品明确为合成；截图经过人工查看，不把自动断言或桌面窄视口当作真人接受或手机资格。

版本显示名称与稳定编号进入同库v20元数据，保存命名原子提交，重命名保留准确Revision且有CAS/权限/幂等保护。新版和旧写作间消费一致名称，准确跨文稿来源通过同一次只读查询附带名称。[命名测试](u2/ux-20261025/behavior/names-targeted.tap)及当前全套覆盖带正文迁移、备份/恢复、并发与故障回滚，不修改原不可变修订或采用语义。[独立审查](u2/ux-20261025/review.json)记录后端、前端与原生准备的范围和散列；前端两项发现及普通取消提示均已用[失败回归](u2/ux-20261025/behavior/review-red.tap)和[修复验证](u2/ux-20261025/behavior/review-green.tap)关闭。

[原U2浏览器13项](u2/ux-20261025/legacy-u2/results.json)、[生命周期5项](u2/ux-20261025/lifecycle/results.json)、[四组OS恢复](u2/ux-20261025/recovery/results.json)均通过。恢复的短片/连载各58表、5/4个blob与3轮讨论全等；禁原库/私有目录、完全断网及仅localhost后继续人工编辑/独立人审/采用，旧写作间读到同一稿件，不自动重新发起模型。[原AR-01完整本地整包](u2/ux-20261025/ar01-local/results.json)包含五项smoke、语法、三项守卫变异、UX-01四专项、UX-02b全部19项以及旧写作间/生命周期，全部通过。未重跑无关旧P0百轮或P1f/P2i历史压力组合。

运行期间真实观察到轮询重建打断长回复阅读，已保留对话DOM和滚动位置并验证；原生对话、输入、历史配置、草稿、失去响应后的原请求核对仍受原合同保护。旧验收器相应改用新可见控件/状态标记；旧写作间新增共享名称模块的允许资源记录同步。UX02b的导航后首个CDP只读求值曾超时，诊断确认后续已加载正确页面；脚本只在此准确超时下记录并再读一次，没有重做导航或任何写入，最终全部gate继续执行。恢复时Markdown末尾空白的DOM断言只忽略显示末尾换行，原Core字节全等断言保留。首次失败及诊断保留在`tmp/u2/ux-rebuild/`，索引保存其散列和说明，不覆盖为成功。

[本机准备摘要](u2/ux-20261025/native-summary.json)覆盖本轮开始交接时已有的9部作品：逐部新备份/还原核验、启动当前宿主、新旧作品选择页与当前资源通过。最终只读快照遇锁中断后，以独立只读事务续查确认全部原业务表和blob不变、新名称完整，没有重复升级/备份/重启。原脚本末尾账号文件字节比较未执行；续查只证明续查期间配置稳定，不能把它写成整个升级前后账号字节核验通过。私有明细、原失败及截图仅在忽略目录，正式备份留`workspace-data/backups/`；公开不含真实作品或凭据。

[保全核验](u2/ux-20261025/preservation.json)证明两供体194+54文件及参考模拟95文件相对本轮起点字节/权限/mtime未变。治理仍有与原交接相同的137项历史差异，无新增错误，未宣称治理全绿。新版丰富夹具不读账号；原U2兼容验收仅使用既有本地账号缓存，均无联网目录刷新或真实模型调用。最终真人UX、当前账号/模型实际资格与创作质量保持`pending_user`；默认入口仍`/write`，新版由「打开统一工作台.command」进入。没有清理旧原型、扩展U3或发布。

## U2 创作笔记（2026-10-26）

[工程证据与限制](u2/notes-20261026/README.md)记录文件／来源与宿主回归、笔记和共用编辑器浏览器闭环、原入口安全更新，以及同一授权请求重复收到同意的已核事实。只用合成 Vault，无私人笔记扫描或真实模型调用；原生目录弹窗、真人 IME 和实际 Obsidian 往返待真人验证。

## P3c 剧本到镜头与声音（2026-10-28）

[智能转换与最终工程证据](p3c/intelligent-20261028/README.md)及[源码结果索引](p3c/intelligent-20261028/results.json)覆盖普通剧本经原受控Agent链生成镜头/声音设计，后台登记真实Shot/AV、准确来源、局部智能重做、人工编辑及独立人审。实际阅读参考W/V的场次、镜头、来源与版本交互，以现有Core重实现；本地整理明确作为人工起点，自动选用不冒称人审。

稳定点全套1057项零失败，最后只读状态投影增量由63项相关测试及最终Chrome/恢复验证；完整源码清单分开保留，不将旧全套改绑。人工原页面19项、智能原页面14项及各四组OS隔离恢复通过，含无页面自动登记、原键丢回执、坏返回、共享额度、停止迟到、人工缓冲及后续改选后独立备份。智能独立审查1个P1、3个P2及状态投影问题均关闭。[前期本地基础证据](p3c/engineering-20261028/README.md)的1010/67等原口径不覆盖智能链。

真实模型、账号目录刷新、上传与付费媒体均0，合成工程不代签真人体验或模型创作质量。此前原入口命令被自动审批在执行前拒绝，历史记录保留；2026-10-29用户明确批准只更新原服务并排除备份/还原后，已通过[新授权交付](p3c/native-entry-20261029.json)在原49529加载`0a3962c`，原页面/新后端可用，9作品事实/正文/配置一致，未备份还原、未发模型或刷新目录。P4新输入生产资格另行承接；无新持久测试入口或验收包。[复验命令及隔离说明](p3c/README.md)见原AGENTS登记。既有治理136项供体快照差异和6个历史本机链接另列，不宣称全仓治理PASS。
