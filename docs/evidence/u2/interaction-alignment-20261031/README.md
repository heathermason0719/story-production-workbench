# 日常创作交互对齐实施与验收

用户已批准按[A/B/C计划](../../../superpowers/plans/2026-10-31-frontend-interaction-alignment.md)施工。本报告承接[实操调查](../interaction-20261031/README.md)及[原版真实后端补测](../interaction-20261031/real-backend-followup.md)，不重解释其中未验项。工程改动在当前工作区完成；原49529尚未整包加载本轮代码。所有素材、账号元数据、讨论回复、模型返回和PNG均明确合成，真实模型/供应商/账号缓存读取为0。

## 对照结果

| 参考或旧版已实际发生的操作 | 映间修后实际操作与结果 | 沿用与必要差异、证据 |
|---|---|---|
| 旧原型完成回复可复制、作依据、存笔记；当前`/write`没有聊天，历史右上角具体指向哪次原型仍无快照 | 完成回复可复制完整Markdown，长回复逐字与剪贴板核对；选「以此继续」只放入可取消引用，发送后冻结准确旧回复；原存笔记/作依据保留 | 复用旧工具体验；准确引用补原讨论JSON快照v2，无新对话库，不自动发。联合`short/serialReplyTools`；恢复4场景及伪造引用负例。原型实操索引见调查P01–04 |
| 参考/旧原型保存操作可见结果；原映间两个目录选项难分 | 手填路径、选择目录类型实时显示最终总目录与项目文件例子；root/vault两种方式取消、确认；保存后按实际Markdown字节/实际文件路径核对 | 示例不是承诺预占的下一文件名，同名后缀仍以实际保存回执为准。[路径截图](screenshots/notes-path.png)、`short/serialNotesAndScope` |
| 参考项目名称与模块用途分开；原映间「第一份文稿」容易被当用途 | 真页面创建作品，名称、文稿类型和想法必填明确；短片未来默认「本片 · 大纲」；保存安排不生成，取消不生成，明确确认后受控合成执行1次 | 不批量改已有人工标题；真实调用资格未验。`shortCreationConfirmedAndComplete`、[完成与返回](screenshots/short-creation-complete-return.png) |
| 参考成果可在模块里直接读；原映间完成态仍引向准备/新生成 | 完成主按钮「阅读本次成果」；从所读成果回准确本次安排，显示计划版本和本次范围；两集真实上游合成成果也可返回 | 上游两集成果由明确标注的API fixture准备，不算UI创建；短片安排/取消/开始/读稿为实际UI。`creationReturn`， [返回安排](screenshots/creation-return.png) |
| 参考模块版本就地可用；原映间新留版后制作选稿读缓存且排序不能代表最新 | 留新版本后立即打开制作选稿，最新head明确可选；旧保存提案仍引用原Revision/范围，不跟随head | 新目录只刷新只读`currentHead`，不加载替换当前方案。原UUID排序误选已由实际UI发现并修正；另有移除投影的内存变异负例，见`source-head-mutation-red.log` |
| 漫剧原版实际格式失败说明缺少`【第N集】`，并有复制错误；原版失败后会卡「创建中」 | 新识别完整行`【第1集】`/`【第一集】`及原有集标，保留Unicode/CRLF位置；普通对白提到标题不当集标。多集混稿仍报准确归属冲突 | 沿用常见格式，不照搬卡死或声音误分类。新检查不放宽归属；解析/100与101边界负例及真实页面均通过 |
| 外部编剧导出按钮实点后停在提交中，未跑通真正模型诊断/修复；漫剧行池可见未分配行并实际建镜、就地修改 | 每条检查列准确稿名/版本/集/行/引句与下一步；可查看准确旧原文、回原检查、重选范围；0集可进原建集弹窗，取消保留，再实际建一集返回原文/提案 | 不把未测模型修复宣称对齐；人工改分集需明确建立/组织分集稿，当前不自动将整篇多集稿拆成多稿。创建集后仍保留冲突，不能假PASS。`createEpisodeKeepsOriginalAndReturns` |
| 原参考行池显示原文占用；映间已有拆/合/释放/恢复能力入口分散 | 原文覆盖图可定位已有镜头；保留展开原文与画面、声音和需求编辑。P3c原页实际拆合保存、丢回执、停止续办、两集局部修改保全另一集 | 复用原行边界拆分、同来源同场相邻合并；不加任意行池/手工拆镜引擎。P3c19项，[检查截图](screenshots/short-actionable-checks.png) |
| 原映间只给容量错误，难知要改多少 | 实际显示每来源镜头105/100、声音2/100、素材需求212/100，并标超限项；可进入范围选择/镜头调整 | 三类独立计数、上限各100；合镜不承诺声音/需求同步减少。未用提高阈值规避。`short/serialChecksReturnAndRefresh` |
| 调查实际复现同宿主「回镜头准备→打开素材审阅」仍留准备态 | 显式mode每次生效；携带准确方案版本/需求，往返后能回原镜头/声音 | 不新增导航系统。改前局部红测与最终`sameHostMediaNavigation`；[往返](screenshots/media-navigation.png) |
| 漫剧原版就地编辑/预览后保留结果；映间候选原来需再进查看且缺直观缩略 | 图片候选与需求附近显示缩略、当前本次选用和查看；实际导入PNG→查看→明确本次选用→回准确镜头；独立人审仍0 | 可见卡片延迟读原bytes，离开释放Object URL；视频/声音沿原播放器，没有新封面服务或状态库。P4原页20项；[候选](screenshots/short-candidate.png) |
| 当前右上角旧入口实际为`/write`；不能与相邻旧原型4317混同 | 标「旧版写作间」并传当前作品/文稿/方向/准确版本；原页读取验证URL；非法版本明确停在选择页，不回退打开另一稿 | 保留同库旧编辑/历史/比较/另写/人审/核对路径，不删入口，不宣称4317就是`/write`。`legacyLinkRetainsContext/legacyInvalidTargetNoFallback`，[准确旧入口](screenshots/legacy-exact.png) |

这些改动沿原外壳、读写接缝和准确来源；没有整体UI翻新。现有服务配置的成功/取消及失败反馈、媒体无供应商时明确阻断、文字与媒体人审语义保留。设置原有合成回归包含在最终全套中，没有为本轮读取Key或做连通检查。

## 旧数据兼容的额外必要适配

新集标规则会重新解释旧提案曾当普通镜头保存的`【第1集】`。已用基线`4d25a3308ba4346e87886ff4ae163d960a6f6e25`的原始三个生产模块，在独立ESM loader进程运行真实Core和原服务，生成已完成/中断的人工v1和自动v2四份合成事实；由原`createBackup`消除会话/租约凭据后冻结为`tests/fixtures/production-legacy.json`。生成脚本原文留`legacy-fixture-seed.txt`、`legacy-fixture-loader.txt`；基线模块从该准确Git版本读取，未切换工作区或改基线文件。测试不依赖Git或再次执行旧代码。

修改前实际备份以`PRODUCTION_DRAFT_INVALID`失败，见`legacy-red-02.log`。现按受信接收版本冻结规则：新request v3、generation/conversion v2使用新识别；旧request v1/v2、generation/conversion v1及旧自动登记续办保持原规则。当前页面检查诚实显示冲突；新保存/修订不能选旧语法绕过。原JSON日志承载，无SQL迁移、正文改写、新库或转换引擎。四例核事实/字节相同、恢复、原键续办、重复无副作用、新键拒绝坏稿；另核新模型operation拒绝同一坏标题而旧operation可重验，以及通用请求不能伪造保留命名空间。

因此按AGENTS补跑P3c人工/智能生成原页及各4场景恢复、相关P4组合与恢复；旧生成候选重验也经过冻结语法，不能只修最终提案读取。

## 验证与证据

- 联合原页：[browser.json](browser.json)，19项；两种作品各2线程3轮，复制、取消引用、准确发送、笔记磁盘、留版、检查与返回、范围重建、保存、PNG、选用、导航、旧链接、明暗/700px。固定回复仅测试工具交互，不证明模型质量。
- 引用独立恢复：[reply-recovery.json](reply-recovery.json)，短片/连载各完全断网和仅localhost，共4场景；禁原库/私有配置/账号缓存，事实/字节、引用全文/hash相同，原页继续另写/保存/独立批准采用，执行事实不变。
- 制作原页：[production-browser.json](production-browser.json)，19项；[production-recovery.json](production-recovery.json)，4场景。
- 智能转换受控合成原页：[generation-browser.json](generation-browser.json)，14项；[generation-recovery.json](generation-recovery.json)，4场景。生成由原Run/Attempt执行，但返回均固定合成，不是真模型通过。
- 媒体原页：[media-browser.json](media-browser.json)，20项；恢复及最终全套摘要见下方收口记录。
- 本轮运行命令：`npm run build:editor`（笔记和文件文案经bundle交付，LICENSE完整不变）、`npm run check`、`node --test --test-concurrency=2 tests/*.test.mjs`、AGENTS已登记联合/恢复及原P3c/P4命令。完整私有运行日志保留`tmp/u2/i31/`；公开日志副本仅清理行尾空白与末尾空行，原日志不改；最终来源清单`compat-source.json`，页面结果另含全src/web及相关脚本散列。
- 视觉检查实际看过检查/候选/暗色窄窗；[dark-narrow.png](screenshots/dark-narrow.png)。截图索引为`browser.json.screenshots`，同名PNG在`screenshots/`。不是所有动作都有单独截图，动作/读回断言以脚本与结果为准。

失败记录未覆盖：早期UI脚本有配置fixture、坐标等待、Tiptap序列化和候选需明确点查看等假设错误，分别修验收脚本后重跑；实际目录head问题另有产品回归。`restore-01`是旧textarea验收器不适用于Tiptap，后续恢复用真实富文本输入与完整实际版本/非空Markdown行核对，并保留独立事实字节检查。`i31-compat-generation`只在setup因本机Unix socket路径过长失败，短路径`i31g`成功；未替换产品事件/原生对话框或用HTTP结果冒充UI。前几轮全套1223只代表当时目标，最终改动以后重新全套，不能混用旧PASS。

## 未验与本轮边界

外部参考的真实模型转换、诊断修复、下载/批量生成成功链，原生confirm后台工具阻塞，真人IME/系统文件弹窗/Obsidian及实际模型质量继续未验。工程中使用CDP合成文件选择、受控返回和故障注入，均不代签真人或供应商资格。本轮无新依赖、无真实调用、无push/部署/新分支worktree；自动拆全文成分集稿、旧方案整套迁移与任意行池新算法未纳入。当前准确来源页面可读旧原文；修订必须明确编辑/留版/重选，而不会改写旧方案。

原49529 PID8762未重启，原作品/设置未作为测试读取或写入。注意原宿主按请求读取工作区静态文件，用户刷新可能看见新前端；进程内后端仍为原已加载版本，故**尚未完成原入口整包更新或真人交付验收**，须由父级按单独授权加载，不能把「进程没重启」说成页面字节完全没变化。

先前已批准的参考依赖仍仅在忽略目录：`tmp/u2/c31/real/w/node_modules`（express/ws/chokidar/mammoth/pdfjs-dist及传递依赖111包，80MiB）；`tmp/u2/c31/real/v/venv`（requirements11项及传递依赖，174MiB，内含imageio-ffmpeg约73MiB）。总安装占用约254MiB，没有模型权重；下载/共享缓存增量未测。具体版本见[安装清单](../interaction-20261031/python-freeze.txt)与[安装报告](../interaction-20261031/real-backend-followup.md#安装与隔离)。本实施没有新增安装。

## 最终收口

[verification.json](verification.json)：最终全套 **1229/1229**，0失败/跳过（348.98秒），`check`与编辑器构建成功；源码与开测快照完全相同。媒体[media-recovery.json](media-recovery.json)4场景通过，加上述三组共16场景；恢复不续发模型。最终全套日志见[full-suite.log](full-suite.log)。所有最终脚本进程退出码0；自建宿主和独立Chrome均在finally关闭，无持久预览入口。原49529仍为PID8762；先前参考57151/4310–4312/17431–17433已关闭，本轮不重新启动供体。最终本地提交号由交付回复提供，不push。
