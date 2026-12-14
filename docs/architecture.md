# 架构与 Codex 接入

本文件定义目标技术方案：模块边界、存储与执行机制、Codex接入。架构与实现人员按需阅读；方案或接口边界变化时更新。选择该方案的原因与替代方案由 [DECISIONS](DECISIONS.md)负责，实施状态由 [CURRENT](CURRENT.md)负责；不得削弱 [领域不变量](domain.md)。

自动到指定成果的目标增量见[连续创作设计](#连续创作与素材语义的承接设计)。下文原P3/P4/P5实现及审计中的采用前置保留其版本含义；新模式须兼容演进，不能把旧实现描述当成永久的人审关卡或现已支持自动成片的证明。

## 镜头制作的衔接

`web/studio-takes.js` 从分镜、素材和试映打开同一制作现场。`studio-take-form.js` 按镜头整理拍法与用量，`studio-take-results.js` 处理选帧与播放。未提交的调整只按成员、作品与分镜版本暂留页面内存。首页和试映页按镜号、导演要求与进度显示摘要，详情按需读取。制作窗口收起后停止详情查询。可见的进度提示只跟进进行中的任务，等选图、结果待查、完成、翻离视野或页面隐藏时停止查询。

`shot-take-plan` 定义范围、参考图、拍法、服务与步骤。`shot-take-records` 用 v24 原 `creation_requests` 登记不可变委派和停止记录，步骤以原命令号派生固定子请求、选帧和剪辑身份。子项由 `media-input` 按范围、材料和权限逐一核对，备份另核原来源、字节、时序和父子绑定。没有第二个作品库或独立任务队列。仅明确开始、创作者选图、原步骤结束、核对原任务或宿主恢复有效授权可推进 `shot-take-service`。既有 Run 和 Attempt 限每步一次，`shot-screening` 落原 EditPlan。见[使用合同](domain.md#镜头制作与试映)。

`shot-visual` 在受信发送时读取本人所选图像，核对其字节散列。请求日志不留图像 Base64，传输只用文字、图像数据和生成参数。在 [OpenAI 图片编辑接口](https://developers.openai.com/api/reference/resources/images/methods/edit)使用 `images`，在[千问图像](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference)及[万相图像](https://help.aliyun.com/zh/model-studio/wan-image-generation-and-editing-api-reference)中按顺序放入图文消息。[万相视频](https://help.aliyun.com/zh/model-studio/wan3-video-generation-api-reference)用 `input.media` 标明参考图或首尾帧。透明图只在传给视频服务的副本上衬白。v1 原时长与画幅校验保留。v2 依配置接收无声 H.264 MP4，最长 30 秒、最大 64 MiB，核对帧数、时长和画幅。按散列与解码条件短暂复用已核对的媒体信息，备份另行完整解码。

异步服务按原任务号查询，不用提交代替查询。原宿主在 `private/shot-leases` 暂留领取时的私有凭据，限原成员、作品和任务，原时效与撤权仍有效。收到确定结果后清理。作品、备份、前端和供应商都不带该凭据。备份还原本身不继续调用。未确认结果不重发。

## 本机持续会话与直接操作

[A29](DECISIONS.md#a29-本机可信持续会话与统一操作权限)及[当前合同](domain.md#u2-本机持续会话与操作权限)替代本文件历史章节中的固定会话到期及短期批准机制。`review.mjs`保持原成员/会话表，新会话无期限，旧期限不再终止本机会话。`workspace-application`仍验证不可伪造Context，按当前持久权限构造配置过的`humanReviewHost`；预览只保存命令/视图hash，确认时在原事务内直接落账，既不释放批准token，也不延长或刷新凭据。

`setMemberPermissions`复用不可变`control_records`，只有受信宿主专有`permissions`能力能执行。配置限定上限，应用读取和事务内人工写入/人审、讨论claim及生产提交再次检查当前权限；撤销会持久阻断旧生成并保留已提交取消意图，权限变更不依赖页面轮询。生产仍复用原Run/Attempt和占额，不重建lease或unknown恢复。`expiresAt:null`只取消人为请求截止，不移除调用/模型/材料/费用条件。三种媒体页一次明确生成在内部登记准确有界请求；历史合成入口使用固定假服务。正式工作台按[成员服务设置](#统一服务设置装配2026-10-30)连接获授权的服务。

保留v20及旧审计外键，直接决定的approval_grants行使用非凭据标记且出生即消费，不为解除短期token而重建历史表。备份仍禁用认证散列并保全所有事实；恢复重新交付本机连接。统一工作台不设会话到期定时器，返回窗口或持续操作时核对连接和权限，未确认缓冲沿原成员隔离。

## 总体形态与取舍

目标方案是**统一工作台前端 + 同一本地权威作品后台 + 受控Codex与可替换媒体执行器**，统一工作台沿用 A26，体验方向见 [A35](DECISIONS.md#a35-全流程作品地图与可调整的创作体验)。工作台承载连续创作交互，Codex / Harness承担文本推理和工具循环；模块化单体负责唯一命令/查询、事务、控制、候选、人审及持久执行与恢复。创作助手能力和会话上下文保持可用，界面按需展开，不要求常驻占据写作空间；复用已有受控接缝，不另建作品库或模型规划内核。重媒体操作仍放在受控worker中；具体栈、工具传输及制作步骤按实际用例和证据选择。

建议新应用服务用 TypeScript/Node，便于复用编剧端纯逻辑并接入本机 Codex；SQLite保存每项目元数据，媒体/正文按内容寻址保存文件。Python解析或媒体工具只通过明确适配接口抽取，是否保留Python运行时由 P0/P3移植成本实验决定；**不同时保留两个旧单体各自管理项目、版本和任务**。技术栈提案的状态与依据见 [A7](DECISIONS.md#a7-应用技术栈提案)。

一个全局索引只保存项目ID、路径、名称、schema版本与最近打开信息；每项目一个SQLite及素材目录。一个应用进程串行化同项目关键写操作，SQLite事务加预期修订检查应对多个创作者竞争。首版不共享网络文件系统上的可写数据库，不要求分布式锁、微服务、消息中间件或外部向量库。

```mermaid
flowchart TB
  UI[统一工作台 / 创作与人审] --> CMD[领域命令与查询]
  CX[Codex 受控执行 / 兼容工具入口] --> TOOL[受限 MCP / 本地工具接口]
  CX --> HAR[Codex / Harness 文本 provider 能力]
  TOOL --> CMD
  CMD --> CR[创作与修订]
  CMD --> CO[连续性与资产目录]
  CMD --> VP[视觉方案与采用]
  CMD --> OR[批次与任务编排]
  CR --> DB[(项目 SQLite + 不可变内容库)]
  CO --> DB
  VP --> DB
  OR --> DB
  OR --> RUN[执行器接口]
  RUN --> CA[Codex 有界任务适配器]
  RUN --> PA[可替换图像 / 视频 / 声音适配器]
  PIC[显式真实图片来源] --> IN[受信接收与来源校验]
  IN --> CMD
  RUN --> LOCAL[解析 / ffmpeg / 导出 worker]
  RUN --> OUT[校验产物 / 保存候选]
  OUT --> DB
```

## 统一前端的接入边界

**设计约束。** 保持模块化，让同一项创作能力能从不同位置进入。地图组合各模块提供的作品内容与动作，负责查看和返回。编辑器、分镜、声音和素材各自保留输入与工作位置。换布局、改名或更换入口不应改变哪个版本正在使用，也不要求按页面顺序调用其他模块。浏览和真正切换要能区分，取回旧稿、保存失败或迟到响应不得覆盖现场。

当前由 `web/studio.js` 把创作动作交给各模块。`studio-film-map.js` 负责打开、按阶段查看和返回，`studio-film-pages.js` 与 `studio-film-versions.js` 分别呈现各页与按需展开的旧稿。`studio-film-session.js` 仅在打开期间读取当前故事、分镜索引和实际查看的文稿，`studio-film-model.js` 处理当前稿、来源与内容选择。按需加载、请求过期及缓存释放由这次打开负责。关闭后不持有正文副本。作品位置与文稿用途偏好沿 `studio-state.js` 和原成员隔离存储管理。

地图临时保留原工作区，编辑器自行维护选区、滚动和撤销，普通输入框恢复光标与选区。真正进入另一处创作才走原切换保护。分镜模块持有按作品和故事隔离的修改及已保存镜头位置，`studio-shot-focus.js` 与整组视图共用同一份分镜。地图预览复用分镜模块按需读取的画面与声音，不改变素材选择。助手、媒体和分镜分别负责发起请求和核对结果。

`web/studio-views.js` 是浏览器构建入口，独立导出编辑器、地图和单镜视图。它们通过已有的 `editor.bundle.js` 和许可证文件交付，视图由工作台装配，分镜模块无需引入编辑器。新增或调整视图不要求改变存储、注册新页面或建立另一套作品库。

U1/U2 当时的接入与验收合同见[delivery](delivery.md#统一工作台-u-施工路线)。写作已由`workspace-application`经`/api/v1`提供`workbench/writing/v1`；`workspace-navigation`及AV、媒体、EditPlan仍有旧HTTP适配。U1复用现存只读接口和静态资源宿主，U2将写作/审阅交互接入同一外壳；新增讨论按A27扩展同库v19，不更换Core，也不预先提取全部AR-02端口。技术路径沿当前原生ES模块即可起步，不代表冻结完整A7应用栈。

`web/studio.js`持常驻DOM，`studio-state.js`以请求代次淘汰晚到结果，`studio-api.js`调用同一成员应用接口及导航读取。`studio-editor.js`与`studio-assistant.js`分别挂载编辑/人审和两种助手模式；`writing-client.js`抽取与旧`/write`共用的成员缓冲及原请求重试。`workspace.mjs`用固定资源表提供`/studio`及逐项登记的vendor文件；不放宽路径或HTTP权限。供体CSS原样归档、交互适配另存，Markdown禁原始HTML及远端图片加载。

新壳位置/布局状态不持权威正文，不能把聚合查询当原子快照或业务授权。实际产品需要新的写入行为、持久讨论/批注、跨稿来源等时，在对应包扩应用与领域合同并补验收；不能靠前端状态模拟，也不以“后端不能改”为由牺牲已明确的创作需求。旧页面的能力在等价接入前保持可用，旧源码与历史证据不因重建被清理。

### 连续创作与素材语义的承接设计

2026-10-27规划修订后正在实施；P2j/k/l与R2已有工程切片，P2m必需能力和编剧侧交接已有当前实现，阶段收口资格由CURRENT及对应证据维护。依据[校准报告](evidence/route-calibration-20261027.md)第4/10节和[A32](DECISIONS.md#a32-能力承接与素材规则收敛)。分包/最迟节点只在[delivery](delivery.md#校准后的连续创作施工承接)维护，领域语义见[连续创作规划合同](domain.md#连续创作与材料来源的规划合同)。既有Core版本/采用事实已统一，问题不是缺一个全能Core注册中心，而是应用接缝和规则归属仍分散。

**编剧链。** P2j在现有Writing/Creation应用边界传递材料语义与人工来源，分别处理目标CAS、参考新鲜度和人审依据；不先改全体Revision守卫或schema目录。P2k由工作台/Agent根据创作目标组织同库计划关系，连接Document/Revision与明确转交的讨论/笔记；不把目标/技术依赖的逐项配置推给用户。正文不复制到计划，保存/读取没有隐式推理。P2l由受信应用协调计划激活、准确选用及子快照，原Run/WorkItem/Attempt、控制/授权/占额及接收仍是执行事实源；宿主显式启动worker。模型可建议关系及候选，受信代码只落实原目标/未来输出许可内的组织与执行，不给任意建项目、扩权或人审能力。具体表/模块、同Run或子Run由实现证明，不能另建队列、前端循环或放宽单目标binding绕过合同。

当前实现以`creation-plan`维护同库v22不可变关系，`creation-service`组织成员明确目标及准确作品交接，`creation-coordinator`把有界计划逐项冻结为原Context/Run并接收原Candidate。协调器只持有进程内等待句柄；持久恢复以原执行/授权和计划关联重建，没有第二任务队列。`creation-authorization`核旧许可之外的显式未来成果范围；人工/自动选用同一绑定，状态由原任务和控制投影。原`writer-host`显式启动后恢复仍有效的创作授权；备份及应用构造不启动worker。原助手内`studio-creation`组织目标、复用已有稿、接手与另写再委派，未改变默认启动入口。

`creation-sequence`按显式连续性选项组织摘要/连续性资料与局部检查链；`creation-text`核结构化原返回、准确引文和补丁，Candidate v2单独保全raw outputHash与可读Revision hash，旧Candidate不扩义。上下文v3保留原文/摘要双引用与声明片段，原目标完整保存起点继续必需。`creation-impact`按准确inputs及未完项关系传播改选影响，控制先围住实际消费者再写绑定，Core核最新绑定及原生产者；自己的明确改写父稿不被误当作新上游材料。阻断为原请求中的不可变解释记录，原Run/控制/额度仍是状态权威。挂稿请求另捕获原前任及方向payload，接手日志捕获原目标定义，重试读取原控制/方向收据，不以新版本或新binding重造子意图；独立备份validator用事件序重核这些冻结引用。页面默认调用数与调度共用`creationGeneration`；停因按当前待完成目标的相关授权投影，历史blocks另列，计数满但仍在途不冒充停止。`screenplay-output`只读投影及其受限来源闭包进入原应用，不增加制作写权。机器问题和新版复查逐项绑定实际Candidate，恢复独立核raw/realized关系，不调用模型重建历史。

**已复现的控制接缝。** `writing-service`空目标prepare通过重写项目合同登记规则，`control`把contractId计入各目标委派身份；新增B即使保留A规则，也可能使A的ready资格失效、reserved取消、submitted进入取消意图，B准备失败仍可能留下该影响。证据见[独立复核](evidence/pro-revisions-independent-review-20261027.md)第三节。当前P2j以空目标局部委派及准备意图落账修复无关A/B串扰，P2l在同一控制上增加计划空后继的显式再委派。不删当前委派/撤权/起点检查，不自动续权，不造首稿；原全局合同更替与局部覆盖的历史语义须分别保全。

最小问题记录随P2l进入，来源化摘要与连续性资料在P2m深化；它们消费准确文本、可选Episode及现有依赖，不等待完整视觉资产目录。人工保存与Agent交稿共同形成Revision/inputs，人工接手不会被降为没有来源的一条旁路；所选另写方向必须进入明确绑定，不能借宿主主Branch暗中写回主线。

**从授权选用到制作交付。** [A33](DECISIONS.md#a33-自动推进到指定成果与人审认可分离)不让自动流程调用humanReviewHost冒签认可。沿[领域合同](domain.md#授权选用与人工认可的合同演进)，本次选用就是计划/子快照/派生inputs所需的准确绑定，附选择来源、用途、许可与替换历史；Selection保持人的正式采用含义。各消费者投影同一绑定，不另存一个自动current或复制版本/任务事实。

| 现有接缝与限制 | 对应增量及责任 |
|---|---|
| P2全文/单目标及准确材料许可 | P2l完成正常入口组织、总纲到新分集大纲再到剧本、未来成果按用途入后继；在指定文字成果返回 |
| P3c及P4已接入准确授权选用，旧请求保留Selection资格 | P3c保留准确Shot/AV/实体/声音映射并传递输入模式；P4的media/video/audio、local/reuse及audio-basis相关入口和接收按已实现的显式模式核验准确绑定、字节、范围与当前许可，旧请求仍按原采用条件处理，不补造人审 |
| P5a预览可读未采用素材，但正式看片/人审有采用前置 | P5在原EditPlan/媒体读取及合成/交换出口消费准确授权绑定，完成可看、可下载交付；缺人审不单独阻断自动模式，真实字节、时基、来源与范围检查保留 |

[镜头制作](#镜头制作的衔接)现已支持自动保存并播放带人声的工作剪辑，完整成片输出与后期交换仍待实现。此表保留原 P3c/P4 与 P5 规划的先后关系，不再将新输入模式统称为待实施。P4工程资格见CURRENT及媒体输入合同，不等于真实供应商或完整成片资格。后续变化必须贯穿对应准备、提交、接收、读取、人审、装配与恢复；只让某个页面跳过采用判断不能关闭gate。新输入模式用版本化合同兼容旧指纹/事实，范围内续接共用原预算，unknown/late不重新取得执行资格。复杂后期和具体provider选择仍在原阶段，不将它们提前为P2前置。

**素材链的规则归属。** R2/C4由AR-02a共享语义读取与AR-03有限静态装配共同解决；仅抽一个遍历helper不能完成以下分工：

| 层次 | 唯一责任和允许协作 |
|---|---|
| 所属领域 | 解释自身生成/本地接收/复用登记，给出准确计划修订、需求、目标、媒介、产物及原来源；维护该类型写入/接收/人审条件。共用不变量可共享，调用入口必要校验不能删 |
| 应用素材读取 | 通过声明端口组合来源、准确Revision、独立Selection/决定及已交付的任务选用绑定，分别解释人工认可、本次选用、可读性/缺失/过时和实际用途。AV/material/navigation与EditPlan读取消费同一语义，不各自重推归属或输入资格；无页面path、中文标签或第二素材库 |
| 受信有限装配 | 固定列出已支持来源/类型的读取与媒体分派；必要typed守卫通过明确端口组合，通用Revision和图片域不再负责新增来源的业务分支。检查重复/缺装和未知类型，失败关闭；不让浏览器或Agent动态注册，不要求简单对象操作也绕字符串服务定位 |
| 视图与传输 | 选择显示字段、分页/位置与已知页面路由，维护自身交互；新增专用操作可以增适配，新增素材来源不要求每页再写归属算法。原URL和新壳调用同一应用实现 |
| 写入、人审、恢复 | 事务内复核准确来源、当前权限/CAS/采用，恢复独立验证历史关系与字节。共享查询不是共同写权限、事务锁定快照或备份oracle，不把必要重复验证当冗余 |

R2已由领域声明端口、`material-reader`共享投影及`material-sources`/`media-dispatch`/`revision-guards`固定装配落地，原消费者已替换；独立恢复继续调用各领域闭包而不复用读模型作为oracle。原R2交付时媒体任务选用尚未支持；本轮P4由六类正式素材领域端口声明准确任务选用，未声明的新来源仍明确不支持。共享读取不授予生成权，至少表达Project/Branch、准确PlanRevision/Requirement/target/medium、来源种类与原身份、准确产物引用、当前head/Selection与审阅决定、已实现的任务选用关系、可读性/诊断。区分“准确版本存在/被使用”“本次获准选用”“人已正式采用”，缺人审不直接推成所有模式下不可使用。聚合观察语义须明示，写操作仍在原事务核验；不长时间持写锁或复制“当前采用”缓存。P5后继资格仍由其领域合同实现，不由读取层授予执行权。

从`workspace-av-browse.mjs`、`workspace-materials.mjs`、`workspace-navigation.mjs`的重复登记与匹配规则出发，和`editMaterials`/EditPlan消费者核对等价性；相同来源的归属算法迁回领域与共享查询，不能留两套兜底。随后用隔离新增来源试验证明只改所属领域及固定装配即可被通用视图理解。若消费端仍需枚举新来源或重写plan/requirement匹配，本切片未完成。类型守卫/媒体总分派的其他依赖按AR-03逐片迁移，不能以查询helper结案整个AR-03。

C6中页面读模型、creator策略、公共事务协调、schema装配是不同职责：读模型按上述应用边界迁移；额度等策略仍在原事务；固定有序schema目录由AR-04在事务接口稳定后处理，备份共享DDL但保留独立语义/闭包校验。新增编剧关系当包完成升级/恢复，不以等AR-04为由延期，也不能因为当包可恢复就取消AR-04跨域收口。

### 冗余候选的保留与复查

R1是`creator-tools.mjs`末尾不可达的`fail('TOOL_NOT_ALLOWED')`及相邻重复条件：前面的非`mediaStatus`拒绝与剩余分支返回使其当前不可达。**用户决定先保留，本轮不清理。** 原意是A22/P5a-03受限工具默认拒绝，不能误当作某个尚未实现业务开关。将来修改该函数前置工具白名单、提前返回/抛错、`mediaStatus`分派或加入新工具时，必须复查可达性及默认拒绝语义：未经授权工具仍拒绝，新获准路径不能意外落入兜底；用对应负例/正例验证再决定去留。不因这段代码一直未触发就长期忽略，也不为它单开重构包。

R2按素材语义切片有明确结束条件。R3旧`/write`控制器在新壳覆盖、真人验收及默认入口切换决定之后再核退役；R4 Cosy/voice-design保留工程与历史解释用途，待相应provider需求决定；R5其他相似逻辑先核实际调用、动态装配及早期合同，未知用途列待确认。原清单和证据见报告第10节；本规划不授权删除模块、历史快照或旧入口，也不声称全仓已完成死代码审计。

### U2 创作界面与版本名称

`studio-presentation.js`统一名称、账号与档位显示、安全Markdown和命名弹窗；日常界面显示文稿名称、版本名称及创作状态，准确内部标识放在可展开的来源明细。助手由独立滚动的对话/来稿区、固定输入区及按需打开的历史/设置/资料层组成；轮询沿稳定内容签名更新，不替换未变化的对话DOM或抢走阅读滚动位置。Command/Ctrl+Return与按钮共用一次发送入口，普通Return换行，输入法组合期间不发送。

`revision-names.mjs`提供同项目schema v20的最小显示元数据；创建Revision时登记稳定编号，人工留存/重命名沿原命令事务及成员许可，应用读取加性投影名称。名称变化不更新不可变Revision或人审来源。迁移、并发改名和备份校验详见[名称合同](domain.md#u2-版本名称与稳定显示编号)。讨论列表标题/轮数与写作要求分别由现有service读取原事实后投影，不新增另一套任务或会话存储。

### U2 富文本编辑技术设计

以下为[A30](DECISIONS.md#a30-富文本编辑采用开源组件与本地文稿转换)批准路线的技术边界。Tiptap/ProseMirror 只持当前编辑内存状态；持久化仍是现有字符串草稿与 `text/v1`，不把 HTML/编辑器 JSON 塞入 text 字段，不改数据库 schema、版本身份、会话权限或 Agent 接口。`studio-editor.js` 通过小型编辑器适配器接 `writing-client.js` 原缓冲、保存与同键核对；异步保存回执不得重新 setContent、清撤销栈或覆盖新输入。挂载/载入用非用户编辑事务，只有真实内容变更才序列化并进入草稿链；输入法组合期间不得重建编辑器或用保存回执替换文档。

Markdown 转换优先复用成熟 parser/serializer，`prosemirror-markdown` 与 `markdown-it` 是起始接法；若无法可靠保全本轮支持内容，施工者可调整转换实现，不必死守预指定序列化方案，也不自研完整编辑内核。解析不能被当作用户修改；未经真实内容编辑，继续使用原始字符串，旧稿兼容性按[产品设计](product-design.md#u2-富文本编辑与文稿文件进出)处理。必须验证局部编辑后的其他对白、段落、行序与换行保全，而不只是未编辑零写入或转换器自身往返稳定。用户编辑后不要求 Markdown 字节完全不变，但文字、换行语义和支持结构不能丢失；正常对白、空行及基础 Markdown 不能用只读降级逃避支持。保持 `text/v1` 和原数据库 schema，具体模块划分、内部函数及转换细节由施工者决定。

同一内容的正常阅读、版本比较与批准/拒用/正式采用预览需适配清晰排版；保留现有准确文本比较、修订来源和人审机制，以可读内容与可辨差异呈现，不新增完整富文本差异编辑器。展示转换不得改变保存版本原文或混入当前草稿。准确引用始终绑定保存版本，编辑器坐标不能充当原文码点偏移。无法安全编辑的旧稿保留原文只读，并支持复制、历史查看及无损导出；不提供额外兼容编辑器或引导旧页面编辑。

DOCX 导入沿 Mammoth `convertToHtml`、DOMPurify 清洗和支持结构映射的本地路线；禁远端资源获取及默认图片内嵌，不使用 `extractRawText` 冒充结构导入。在清洗/丢弃前检测超范围内容，将转换限制表达为可理解的提示；无法可靠转换时不能假装完整导入，不新增降级副本流程。导出沿 `docx` 生成标准包，从文档结构映射，不经 HTML 改扩展名或付费云服务。转换只读用户明确选择的文件，不上传、不原地改文件；失败不提交文稿写入。文件大小/解压资源及现有正文上限做有界检查，超限拒绝且原文件保留。MD/TXT/DOCX 接入继续属于本轮范围，安排在基础编辑器可试写后，不作为第一次试写交付前置。

前端继续原生 ES 模块；局部构建服务编辑器和转换依赖，沿现有固定资源边界交付，具体文件拆分由施工者决定。运行时不依赖 CDN、npm 安装或联网转换。新 CSS 放适配层，供体 vendor 原样保留；实测当前 CSP，不全局放宽策略。沿 Node v22.23.2 保留依赖锁定、包完整性、许可证及必要构建验证；不把多环境或两份干净目录的字节级复建设为关卡，也不让这类工作推迟基础编辑器试写。原 `check` 仍只检查语法，不能代替必要构建与实际运行验证。

| 拟用直接依赖 | 用途 | 上游许可与边界（2026-10-26 核对） |
|---|---|---|
| `@tiptap/core`、`@tiptap/pm`、`@tiptap/starter-kit`，按需基础扩展 | 编辑事务、格式/列表、输入快捷、撤销与计数 | [MIT 开源基础](https://tiptap.dev/docs/editor/getting-started/overview)；不使用收费 Import/Export、AI、协作或闭源扩展 |
| `prosemirror-markdown`、`markdown-it`（起始候选，可按保全验证调整） | 字符串与文档结构转换 | [前者 MIT](https://github.com/ProseMirror/prosemirror-markdown)、[后者 MIT](https://github.com/markdown-it/markdown-it/blob/master/LICENSE)；无需依赖 Beta Markdown 扩展；已有只读 vendor 不改 |
| `mammoth` | 本地 DOCX 结构导入 | [BSD-2-Clause](https://github.com/mwilliamson/mammoth.js)；输出本身不提供安全清洗 |
| `docx` | 本地 DOCX 生成 | [MIT](https://github.com/dolanmiu/docx) |
| `dompurify` | 导入/粘贴 HTML 清洗 | [Apache-2.0 OR MPL-2.0](https://github.com/cure53/DOMPurify/blob/main/LICENSE)，本包选择 Apache-2.0 条款保留声明 |
| `jszip` | DOCX 包结构与有界展开检查 | [MIT OR GPL-3.0-or-later](https://github.com/Stuk/jszip/blob/main/LICENSE.markdown)，本包选择 MIT |
| `esbuild`（开发依赖） | 局部前端打包 | [MIT](https://github.com/evanw/esbuild/blob/main/LICENSE.md) |

实际安装清单见[当前编辑与文件转换依赖](evidence/u2/editor-files-20261026/dependencies.json)，完整已安装依赖许可见[许可证汇总](../web/editor.LICENSE.txt)。文件转换由 `document-files.js` 本地处理，`document-files-client.js` 沿成员隔离缓冲保留同一次创建/保存请求，`document-files-ui.js` 提供确认前预览与准确来源导出；没有新后端接口或正文 schema。接入组件时选择兼容 Node 的稳定包、锁定实际使用版本并核实开源许可，保留相应声明；随着后续文件转换依赖接入补齐清单，不把尚未使用依赖的整包审计作为首次试写前置。最终交付记录全部实际直接/传递许可证，不能推定顶层 MIT 覆盖全部依赖。转换实现或依赖调整时同步清单与声明，不另起选型阶段。目录、文件限制提示、保存状态等本包缺口可做薄层适配，不以“自研开源之外能力”为由扩建商业功能全集。

### U2 笔记文件接入

对应[笔记产品设计](product-design.md#u2-创作笔记与-obsidian-目录)，已接入原工作台；验证范围见 CURRENT。复用原型 `story-workbench-prototype/lib/note-files.mjs`、`vault-picker.mjs` 的有界文件服务和本机选择机制，接当前受信宿主与成员权限；不整体搬入原型 store、迁移、笔记版本历史或原生 Codex 历史读取。笔记向创意资料汇入复用`previewCreationSource`/`transferCreationSource`和原Draft/Revision；collection来源范围在写入及备份还原时校验，未新增文稿库或笔记版本库。浏览器不能通过笔记接口任意读写路径；笔记动作不初始化账号目录、不启动模型，不改变文稿 `text/v1`、草稿/版本/人审、数据库 schema 或持续会话合同。

当前标题与正文只从关联 Markdown 文件读取；成员私有本机元数据仅存 Vault/总目录绑定、项目/笔记身份与相对路径、时间、来源及幂等核对信息，不保存另一份当前正文。随手灵感归当前成员、独立于项目；项目笔记另校验项目访问，同一路径不能被另一成员的绑定自动接管。历史摘录只保留必要片段和准确来源，不复制整段聊天。轻量文件标记或关联元数据负责身份，未知 Markdown 元信息须保全，不能要求用户管理技术字段。未提交缓冲及短暂写入恢复材料按成员隔离，完成后清理本次暂存。Core 项目备份不自动包含外部 Vault，笔记位置须明确可见。

确认绑定后才创建目录；复用并验证路径规范化、穿越/符号链接拒绝、唯一创建不覆盖、原子替换、同请求重试及中断恢复。只访问总目录中准确关联的文件，重新定位须核对原身份，不扫描 Vault 或自动迁移。人可读名称与稳定关联分开，重名和项目改名按产品约定处理。写入串行并在提交前复核磁盘基线，变化即拒绝并保留输入；原型检查后替换存在外部并发写入窗口，不能称为跨应用原子比较交换，本包按单编辑端边界验证，不宣称双端协作安全。

聊天来源取当前成员有权读取的持久讨论记录，绑定准确线程、轮次和消息正文。渲染后的 DOM 坐标不能直接当 Markdown 原文位置；整条保留原 Markdown，选段用一致的渲染文本映射或等效方法核对文本及范围，重复文字不得猜匹配。不能可靠映射时保留选择并说明可保存整条，不保存错段；基础格式消息的正常摘录仍是必达行为。回查重验原对话权限，目标目录不改变来源身份。富文本复用现有 Tiptap 适配及保全规则，保存接独立笔记文件服务，不触发文稿 Revision 或 Agent 材料选择；模块划分与内部函数由实施者决定。

### U2 讨论装配

`discussion.mjs`由Core持有同库v19线程/轮次，负责成员/scope、固定输入、原子claim、观测状态及备份语义；`discussion-service.mjs`装配现有账号目录，复核当前会话和原配置后调度一次发送。内存active表只是当前进程的句柄索引，持久claim才是单次提交依据，重启不靠内存猜测成功或补发。

回复复用沿同一讨论装配：`discussion-service`接受可选准确回复定位，`discussion.mjs`在同一prepare事务读取所属线程的完成回复，冻结v2快照；无新表、第二回复库或原生缓存依赖。`publicTurn`加性投影原引用，`validateDiscussionFacts`同时核旧v1和新v2的引用闭包；原生客户端仍只序列化冻结snapshot，不另拼接浏览器正文。

`discussion-codex.mjs`是薄app-server协议客户端：每线程私有CODEX_HOME、只读引用选定认证，固定CLI及tool-host hash；操作系统default-deny隔离仅允许客户端运行目录与必需的认证/运行文件。初始化及账号/线程响应核实际身份、模型、档位、只读sandbox；禁用工具/插件/浏览器/技能，收到工具或审批RPC立即拒绝并终止。thread/start或resume沿原配置，turn/start使用本地turnId作为clientUserMessageId，通知按准确native thread/turn绑定。完整终态优先取明确完成item，缺失时通过分页thread/turns/list与thread/items/list核原请求；不会把流式片段当成最终回复，不截断为最近500轮。

重入只读Core历史；明确“核对原结果”才读取原生历史，且不调用thread/start、resume或turn/start。私有原生缓存位于客户端stage/discussions，随本机账号可用性决定能否续聊，不能作为备份的依赖。旧prototype只参考原生协议机制，不读取/搬迁其用户资料或复制第二套业务store。真实资格仍须当前授权及浏览器证据，transport fixture仅证明受测协议行为。

## 模块边界

| 模块 | 提供 | 不承担 |
|---|---|---|
| project-access | 项目身份、成员、访问上下文、设置与路径边界 | 从裸整数ID猜项目、将秘钥放进项目返回值 |
| revisions | 不可变正文、分支、diff、选择历史、乐观并发 | 按文件名解析版本号、让agent直接改正式文件 |
| story | 创作方式、集/场/源位置、剧本编辑与评审任务 | 图片/视频供应商字段 |
| continuity | 人物/地点/道具、别名、造型修订、来源和依赖 | 凭同名自动跨项目合并 |
| visual-planning | 剧本到镜头提案、素材需求、覆盖校验、omni/fcfe策略 | 自动批准剧本、把镜头的实际生成状态混入创作内容 |
| audio / edit-planning | 版本化声音身份、对白/音乐/音效/环境声cue、时间关系、视听编辑计划及看片/试听 | 自动把最新声音当采用、用渲染器状态代替领域修订、建设完整NLE |
| assets | 内容库存储、候选、采用、来源、缺失/损坏检测 | 返回任意磁盘文件、暴露DB与凭据 |
| orchestration | 核验Codex等获授权主控提出的动作及项目委派/即时覆盖，冻结工作项、授权、预算、领取与恢复；P4扩展媒体依赖DAG | 代替创作者决定、执行越界的自主计划或冻结全局制作步骤 |
| executors | Codex、供应商、本地工具的submit/query/cancel/reconcile | 独立修改Selection、捕获异常后伪报成功 |
| exchange | 旧格式只读导入、预览、收据、导出、备份恢复 | 原地清空旧项目、自动发布 |
| application/UI | 命令边界、人审身份、进度投影、比较与修复入口 | 将WS事件或浏览器localStorage作为事实源 |

新模块无需和表一一对应，但写入责任必须唯一。未来工业化工作台可以复用同一命令、编排与适配器；当前不实现多租户计费、伪造无人值守人审批准或分布式调度。有界自动推进与准确选用按A33承接，不受这条禁止假批准的边界误阻。

公开供体建议见 [A9](DECISIONS.md#a9-公开供体策略建议)：LumenX/drama-skills/影策等按独立能力评估，不能让外部组件另立项目、采用或任务事实源。FFmpeg可承担媒体处理，OTIO优先作为时间线交换库；二者不能替代EditPlan的领域责任，实际构建许可、目标剪辑软件适配及往返损失仍待验。OpenCut classic只作为可选UI/时间线命令供体，未决定嵌入编辑器。

## 持久化与任务恢复

### 最小核心施工边界

[E12有限比较](audit.md#薄领域核心与影策底座可行性比较)支持自有薄核心。初始核心只集中五项写入责任，而非把上表每个模块都完整实现：

| 责任 | 最小合同 | 外部复用/后续能力 |
|---|---|---|
| 版本化作品事实 | 稳定对象ID、不可变修订、父/来源/依赖边、分支基线与影响查询；图像/声音同样有精确输入版本 | 编辑器、解析/验证器及供体业务规则通过命令适配 |
| 创作者决定 | Candidate、Selection/Decision、预期版本、锁定/回退及可信操作；生成接收不改采用 | 预览、对比、波形等UI组件不自行管理正式采用 |
| 受限执行记录 | 合同/覆盖依据、冻结批次范围、WorkItem/Attempt、远端ID/unknown、取消意图、幂等结果接收与晚到候选 | P2实现有界文字执行所需的领取/限流/额度/恢复；P4复用并扩展媒体执行，不建立第二套任务事实源 |
| 媒体/编辑引用 | 内容身份/散列/来源、Voice/Cue/EditPlan必要关系、冻结导出/备份清单 | FFmpeg处理字节，OTIO处理交换，专业后期留在外部工具 |
| 唯一命令/查询 | createRevision、inspectImpact、proposeBatch、recordResult、创作者采用等入口及投影；身份由可信边界派生 | UI和Codex或其他获授权执行器共用合同，不把现有Agent会话或画布JSON当事实源 |

表中名称是接口草模，不冻结表结构、技术栈、制作顺序或审批节点。原型中的可信测试调用也不是完成了人审认证。影策现成的租约/版本结构有复用价值，但其默认Selected、当前卡声音读取和取消后丢弃结果不能成为此核心的合同；不通过再加一套权威数据库与之并行来修补。

无需重写SQLite、媒体编解码/混音、OTIO格式或基础编辑/绘图组件。若选择Go原代码抽取，须接受Go宿主/适配成本；若最终采用其他运行时，可复用测试意图和机制，不因供体语言引入第二个完整服务。影策可选tldraw及其他依赖需按真实分发边界核许可；默认Excalidraw不等于承接所有历史画布都无需转换。

### P0a 局部实现

[领域核心](../src/core.mjs)使用Node v22.23.2原生ES模块和内置 `node:sqlite`，无需第三方依赖；命令/查询与 [CLI](../src/cli.mjs)共享入口。该版本的SQLite接口仍为实验性，本机驱动证据见 [E13](evidence/README.md#e13-p0a-身份与命令验收)。这是A7的P0a工程落点，不冻结后续TypeScript/UI/worker/打包方案。

受信配置指定一个本地存储根，每个UUID项目目录中保存 `metadata.sqlite`；项目显示名不参与路径。暂不建立全局项目索引或任意文件访问接口。打开数据库时校验schema版本与库内项目ID，拒绝项目目录、数据库及sidecar符号链接。路径类型通过单次lstat观察，缺失按原有建项目/打开规则处理，避免SQLite关闭连接删除sidecar时存在检查与类型检查之间的ENOENT竞态；仍拒绝悬空链接、非预期类型及非ENOENT错误，不宣称防御同OS用户恶意改目录的竞态。失败的建项目可能留下空schema文件，只有项目记录/收据/事件一起提交才算建立业务项目，不自动清理文件。

schema v1含projects、objects、receipts、events四表。SQLite启用外键、WAL、FULL同步和5秒busy timeout，关键写入使用 `BEGIN IMMEDIATE`；事务内完成预期版本检查、业务写入、幂等收据及事件。每次请求关闭连接，结果重开可查。事件表是后续outbox机制的持久基础，没有派发器/租约。JSON输入拒绝未知字段；P0a命令仍只管理身份元数据，P0b扩展见下节。P0a本身不接任务、媒体或备份；备份由下节P0d负责。

### P0b 局部实现

P0b继续使用固定Node/SQLite，无新增npm依赖。[revisions](../src/revisions.mjs)负责修订/分支/采用，[review](../src/review.mjs)负责会话及批准消费，[content-store](../src/content-store.mjs)负责正文blob；共享事务仍由Core独占。查询在一致性读事务中读取分支、准确引用和影响。实现合同及受信终端用法见 [P0b领域合同](domain.md#p0b-本地修订与创作者确认合同)。

schema v2在v1上增添branches、revisions、branch_objects、review_members、review_sessions、approval_grants、decisions和selection_history；只对本产品v1库事务性升级，先核库内项目ID，不更改既有对象、收据和事件。这不是供体导入或P0c。元数据version、候选head、采用selectionVersion各有独立职责。分叉复制当前分支状态并保存不可变起点，修订/决定/选择历史有禁止更新和删除的SQLite触发器。没有任务表、worker或费用表。

正文是规范化JSON的SHA256内容寻址文件，位于项目 `blobs/<hash>`。持有写事务时先独占创建临时文件、同步、原子改名并同步目录，再登记修订；读取和批准校验字节散列。正文重复只复用blob，不复用业务修订身份。事务中止可能留下未引用blob或临时文件，保留不自动清理；完整扫描/备份/恢复由下节P0d负责，完整断电矩阵属P5。SQLite关系约束和文件散列本身不能替代恢复验收。

确认宿主与JSON工具入口分离：[review-cli](../src/review-cli.mjs)仅接受当前OS账户拥有的私有成员配置和交互终端；确认期间不持有写锁，签发和消费均重新核对审阅快照。会话和批准只持久化散列，批准绑定完整意图与可见状态，有期限、成员核验和一次性消费。Core构造参数的确认适配器是受信代码能力，不是可暴露给工具的API；合成测试适配器不是真人人审。该本机边界不抵御同账户任意代码执行，不能直接升级为联网服务的认证方案。

影响查询沿准确修订依赖计算直接和传递影响；不扫描无关正文文件。采用变更把影响结果与决定一起记入原项目事件表，查询保留stale事实及显式旧基线决定。没有自动重绑、付费重做、事件投递或后续批次调度。当前只支持text/v1文字提案，声音及EditPlan可建立精确修订引用，但媒体、台词schema、时基及装配验证仍属P3。

### P0c 局部实现

[legacy-parser](../src/legacy-parser.mjs)是纯UTF-8文字兼容层，接收显式格式、来源命名空间和文件内容，不启动或复制供体实现；[imports](../src/imports.mjs)规划差异和保存来源。沿用固定Node/SQLite，无新增依赖。详细请求与限制见 [P0c合同](domain.md#p0c-本地解析与导入合同)。

schema v3在本产品v2上增加import_namespaces、source_artifacts、import_receipts、import_entities和import_mappings；source_artifacts、收据和逐次映射有禁止更新/删除的触发器。import_entities是可更新的最近导入索引，历史依据仍为不可变收据／映射／修订。升级前验证项目归属，事务升级不改旧收据与正文；v1仍先经过v2。dryRunImport和来源查询使用只读连接，不触发schema升级；v1没有分支时拒绝预演，v2可直接预演并在命令执行时升级。

Core独占写事务：重新解析并核planHash→保存原文字节blob→登记对象和P0b text/v1候选与准确引用→导入收据/映射→原命令收据与事件一起提交。原文blob与JSON正文共享按字节SHA256寻址的内容库，读取原文校验散列但不JSON解码。失败可能留下未引用blob，仍按既有规则保留；P0d全量备份这些内容，不自动清理。新格式导入不写Selection、批准或生产任务。

JSON/A/B的场次先保存为带semanticType与来源的Document候选，镜头保留Shot身份及准确输入；没有新增完整StoryScene/VisualPlan/SourceSpan媒体模型。没有稳定源ID的结构变化阻塞自动重映射；writer新版本只在既有对象归属和候选head仍匹配时接入修订链。source namespace显式绑定目标分支、格式与旧项目标签，快照标签随artifact和收据保留，不推断旧项目或跨项目fallback。来源查询暂未分页，512 KiB限制是本阶段输入边界，不代表长项目生产容量。

### P0d 局部实现

[backup](../src/backup.mjs)复用固定Node与内置SQLite，无新增依赖；备份/恢复本身不迁移源schema。对准确匹配的v1/v2/v3/v4/v5 schema，在 `BEGIN IMMEDIATE` 下读取全部表/序列并扫描全部blob；锁保持到复制/复核结束，同项目Core写入等待。WAL中已提交事务通过SQLite读取，不能直接复制打开的metadata.sqlite。先验证源关系/内容，转换认证关联散列，再以本地已知schema重建新DB，避免空闲页或WAL带出历史凭据。决定、人、grant身份、收据、事件和所有创作内容保持；认证标识的精确转换见 [P0d合同](domain.md#p0d-一致性备份与新目录恢复合同)。该取舍及代价见 [A10](DECISIONS.md#a10-p0d-逻辑快照与认证材料隔离)。

备份源的可选WAL/SHM/journal也以单次lstat验证，只有sidecar允许ENOENT；源根、项目目录、数据库及包内必需文件仍必须存在并符合原路径边界。

包独占创建于新目录，数据文件/目录同步，最后写manifest与完成校验标识；校验严格检查文件集合、逐文件SHA256、schema、逐表规范化摘要、SQLite完整性/外键及领域关系。恢复通过同一验收器，复制DB及所有内容后再次检查目标。它是有界本机目录包，不执行包内SQL、不依赖原路径或网络、不覆盖现有目标。包校验不提供来源认证/签名或加密，不防受信OS账户恶意竞态；长时间写锁和全表内存读取是当前小核心取舍，尚无长项目媒体体量性能结论。

[合成恢复示例](evidence/p0d/demo.mjs)由macOS sandbox-exec明确拒绝原根读取与网络套接字；独立子进程只向restore传备份和新目录，在恢复后用测试预期逐表及逐字节对比，并通过Core读取修订与导入收据。不以重命名源路径代替访问隔离。P0d只封闭当前存储模型，未知schema/资源目录/外部结构化引用拒绝完整声明；未来媒体、交付包、外部资源类型仍须专用物化与验证，完整崩溃矩阵仍属P5。

### 持久执行机制

应用命令在同一事务内登记业务改变及待派发事件（outbox）；worker在数据库中原子领取ready工作项，检查受影响行数并记录lease/token。进程内计数只能优化，不能决定是否已经领取。失败、重试、启动恢复均走同一领取和限流入口，不能绕过cap。

供应商调用分为 `准备 → 提交 → 已知远端ID → 查询 → 下载校验 → 登记候选`。将request fingerprint、Attempt ID和已知远端ID持久化。供应商不支持幂等且“受理后本地失联”时，进入unknown等待对账/人工决定；不承诺不可实现的通用exactly-once外部副作用。

事件有项目内单调序号；UI启动/重连先查询当前快照，再从游标读取增量。通知丢失不丢任务；取消意图是独立持久状态，收尾更新需要匹配lease/Attempt与状态条件。程序重启恢复业务工作项，而不是重新从第1集启动提示词。

正文和媒体写入采用临时文件、散列校验、原子移动，再由数据库事务引用。备份在一致性快照上生成，包含DB、schema版本、内容清单及校验和；恢复到新目录校验，明确报告缺失文件。仅复制打开中的DB文件或保留旧`current.txt`不算完整备份。暂不自动清理blob。

完整备份还必须包含清单覆盖的**所有blob字节**：原始SourceArtifact、所有保留修订/分支、已采用及未采用候选、项目拥有的图片/视频/声音、交付快照及恢复所需事件。不以只备当前采用素材冒充完整项目备份。外部引用尚未复制进项目时要么纳入备份，要么明确标为不完整并阻止“完整备份”验收；凭据不随备份导出。恢复测试禁用原内容根与网络，只使用备份包，在新目录验证全部在范围内的字节和关系。

### P1a 局部实现

[creation](../src/creation.mjs)在同一Core命令/查询边界加入文档用途和可选分集组织，继续使用原objects身份及Revision/Branch内核。schema v4只增添document_purposes（对象到显式用途）和episode_positions（对象到项目内唯一正整数顺序）；不复制project_id或Episode父关系，归属仍取原objects。组织写入与原对象version、收据和事件在同一BEGIN IMMEDIATE事务；只改指定对象，不做隐式重排或跨分支正文更新。

Core在首次可写打开旧v3时检查库内项目归属并事务性增添两张空表；v1/v2仍依次经过原升级路径。P0c只读预演不迁移；备份支持旧schema原样恢复。旧文档/集通过查询显式呈现unspecified/null，直到用户提交分类/排序命令；不从标题、显示编号或source semanticType回填。

executeHumanRevision与普通execute共享私有事务执行器；前者只接受createRevision，在事务内验证review_sessions与review_members，从会话构造作者快照，验证先于幂等收据读取。指纹绑定人工模式和稳定actorId，允许同成员刷新会话后重放；凭据本身不进收据/事件。普通工具及导入路径继续保持原作者语义；人审确认、一次性批准及采用不受人工保存替代。成员签发及同OS账户信任边界沿用P0，不建设联网服务或UI。

备份schema白名单扩展至v4，验证新表对应的对象种类、分集及人工作者成员引用；逻辑快照全量保存新增事实，认证材料仍禁用。reviewHistory按既有事件序号而非隐式rowid排序，维持逻辑重建前后的查询次序。[合成示例](evidence/p1a/demo.mjs)对零集短片与60集连载分别重开查询，并在禁原根/禁网络后逐表、逐字节及逐查询比较。详细API/兼容合同见[domain](domain.md#p1a-创作文档与作者合同)，不冻结最终工作区、AI、媒体schema、任务或完整A7技术栈。

## Codex 的角色与迁移路径

统一工作台的创作助手优先复用现有Codex受控接缝，桌面端 / CLI工具入口继续保留；Codex负责理解意图、组织上下文、提出创作和返修方案、调用受限领域工具；工作台确定性服务负责唯一版本、身份、控制、人审、任务和产物事实，人负责关键创作决定。Codex会话ID只用于追踪，不用作Project、Revision或Batch主键。现有P2/P3的ContextSnapshot、工具候选、Run/Attempt和工作区宿主均保留；它们支持不同交互入口，不要求再由工作台内部发起一次文本推理才接受当前Codex环境的候选。

文本扩展优先复用Codex / Harness的provider能力。默认使用当前获授权环境；需要DeepSeek等其他兼容provider时由用户在该层选择，具体版本、协议和受控入口可用性届时验证。工作台只接收必要的实际模型/执行器/适配器版本、准确输入输出和可得用量等provenance；现有执行授权、Attempt request、dispatch事件及产物来源可表达的内容直接复用，不预建文本provider表或通用路由器。当前Codex适配器配置不是所有provider已经兼容的证明；无法观测的来源不得伪造，必要身份无法核验时拒绝依赖该身份的新调用。只有明确文本需求不能由Codex / Harness承载，才评估独立adapter。

图中工具接口、图片来源入口表示目标技术边界，不声明已有完整桌面MCP集成或图片导入实现；当前可执行合同以下方局部实现及CURRENT为准。新增受信桥接必须复用现有控制/候选/人审边界，不能把Core、lease、控制宿主或人审签发直接开放给模型。

### 项目委派与介入控制

按[领域合同](domain.md#项目创作合同与即时覆盖)，一个权威服务保存项目默认合同、用户覆盖及控制历史。受信入口从成员会话派生指令人，将明确指令的范围/持续条件落实为可查询控制状态；Agent只可提议，不自行修改许可。ContextSnapshot携带所据合同/覆盖与准确内容，工作项固定该次执行依据。运行时继续检查最新控制状态，不能以“快照已冻结”为由忽略后到用户指令。

连续工作由Agent在已委派职责内提出后继动作，服务验证其范围、准确来源和额度后才入队/提交。合同可授权有界的候选迭代，派生子计划共用原额度；不预设导演必须走注册表、切集、分镜或评审等固定节点。执行授权、创作委派与人审采用分开核验；普通技术步骤不再逐个询问。

介入命令与提交入口使用同一持久控制版本定序，领取/提交/重试检查旧版本是否仍适用；已接管职责拒绝新提交，无关职责继续。结果收存与继续执行分离：过期worker不能收尾覆盖，受信接收器仍可幂等保全已提交任务的晚到产物，记录旧依据并阻止触发失效后继。远端已经受理的取消和unknown仍按实际状态对账。

重连先查询当前委派、控制状态、候选和任务，再按事件游标追增量。模型会话恢复只作优化；重建上下文保留旧Attempt和介入事实，重新委派生成新的控制依据。schema升级/备份白名单在引入各类事实的工作包内同步，不等到组合验收才补。具体表结构、传输协议与界面由工程验证，不新增全局配置或独立Agent事实库。

### 工具与执行器适配

统一前端优先复用已实现的AR-01成员应用接口和受控Codex工具循环；外部Codex桌面端 / CLI继续可通过受限MCP/本地工具参与。工具提供准确上下文并接收候选，前端承担连续创作、比较、人审、资产和进度；不为更换外壳新造Agent内核。工具候选包括read_context、propose_revision、propose_visual_plan、inspect_batch、propose_batch、read_results；采用和费用授权必须带可核验的用户操作记录。可写工具不得接受任意绝对路径或原始SQL。

工具调用身份与创作者会话分离。当前本机人审按A29由可信会话直接核动作权限，actorId从服务端推导；旧一次性凭据保留历史兼容，MCP不能赋权或签人审。生产核对ProductionAuthorization、声明的输入模式/准确基线与共享额度；仅在原许可内推进。A33新模式的准确任务选用不等于人工采用，也不以每阶段补人审为前置；原请求仍按旧合同检查，具体技术增量见上方连续创作设计。

需要后台托管的整集/批次自动AI阶段可通过 `AgentExecutor` 执行有界WorkItem：输入ContextSnapshot与输出schema；输出为候选及来源映射。该能力与外部Codex主控工具入口互补，不强制每次对话启动嵌套模型。原适配路线优先采用 `codex exec --json --output-schema` 适配器/等价SDK封装；会话恢复是优化，按快照重建上下文仍可继续。初始并发为保守可配置值，通过Q3/Q4实验确定，不把旧并发4写死为产品容量。凭据沿用获授权的Codex登录方式，不要求复制Claude会话文件或将用户token写进项目。

| 旧路径 | 目标处理 |
|---|---|
| Claude CLI进程、stream-json解析、resume/session目录、tmux/Terminal启动 | 丢弃进程/会话实现，映射到AgentExecutor生命周期；先mock，再获授权的真实小任务验证 |
| Main-agent dispatch/MCP、sub-agent人格、必读文件 | 继承“工具化委派+任务上下文”概念；提示模板去掉Claude工具名/路径和绕审批指令，角色不固定绑定某模型 |
| Gemini stdout转文件、目录名承载provider/model、静默fallback | 改为显式执行器配置和typed候选；失败不自动换成可能不同费用/行为的供应商 |
| 编剧review/deliberation/outline gate | AI评审保存建议、来源与不确定性；不得代替G1/G2/G3人审 |
| 剧本JSON导出中的多次Claude调用 | 注册表提案、边界确认、逐集转换可作为按需动作；由项目委派/即时指令选择组合，绑定准确输入、持久检查点和人工接管入口，不固定制作顺序 |
| 视觉LLM设计提示词/拆镜/解说等OpenAI兼容调用 | 创作推理优先由Codex / Harness承担，后台托管任务可复用Codex执行器；供应商独有技术调用须显式标记和独立授权 |
| 图像生成/导入、视频/人声、受信素材上传、Dreamina CLI | 图片允许显式导入、本地/免费、订阅内或获授权付费来源，共用字节接收；实际选用图像生成provider前实测其资格。视频/人声继续独立MediaProvider，先mock再获授权真实路径，不以文本推理或图片导入冒充 |

审计基线（2026-09-22）仅运行本机帮助命令，版本为 `codex-cli 0.155.0-alpha.9.2`，未发起模型任务。官方文档确认非交互模式有JSON事件和schema输出、SDK可程序化控制本地会话；应用级会话/审批/流事件可用app-server。该次核对的官方说明app-server命令/部分传输存在实验性限制，且会话历史格式的恢复支持存在边界。因此首版不把直接嵌入app-server及任意会话恢复作为数据可靠性的前提；如需要深度内嵌聊天，先做版本固定的能力实验。

核对来源（2026-09-22读取）：[非交互模式](https://learn.chatgpt.com/docs/non-interactive-mode)、[Codex SDK](https://learn.chatgpt.com/docs/codex-sdk)、[App Server](https://learn.chatgpt.com/docs/app-server)。本机证据：[版本](evidence/baseline/codex-version.txt)、[exec帮助](evidence/baseline/codex-exec-help.txt)、[app-server帮助](evidence/baseline/codex-app-server-help.txt)。以上API可用性不证明编剧质量、账户额度或媒体生成能力，真实验证在P2/P4。

## 访问与凭据边界

供应商秘钥保存在应用外的凭据存储，以secret reference关联配置；不进导出包、日志或DB静态下载。服务默认loopback且验证请求来源；一旦要让第二台设备连接，应先完成身份验证、授权及访问边界测试。旧端发现的具体风险见审计，不在本阶段修改供体。
### P1b 局部实现

`src/workspace.mjs`使用Node内置HTTP提供单机成员宿主，`workspace-cli.mjs`只接收受信数据根和私有配置；`web/`原生HTML/CSS/JavaScript是实际操作载体。无npm依赖、第二权威存储、框架或完整A7栈冻结。项目/文档入口共享同一个编辑器和Core，Episode不是路由父级。

Core新增单事务`workspaceDocument`读模型；所有写入复用`executeHumanRevision`、`confirmReview`及`execute`，没有通用HTTP命令网关。私有配置固定OS成员与每作品工作线；临时片段密钥换取cookie，严格Host/Origin检查、CSP、no-store及纯文本DOM输出限制本机浏览器边界。`/api/review`用等待Promise连接原可信confirm回调，`/api/confirm`只恢复该待决回调，随后由Core签发/消费批准；客户端拿不到session/approval token，也不能更改冻结命令。

P1b原实现的编辑状态只在页面内存，页面URL仅保存对象身份；P1d下节以同库可更新草稿扩展此边界。保存复用同一commandId处理页面存续期间的网络重试；冲突保留输入并要求重新读取。审阅ID五分钟失效，成员会话三十分钟后须重启宿主；无自动草稿、自动续期或后台自动采用。停机/重开重新读取Core，内存待确认不重放。比较绑定明确ID，逐行位置高亮，不承担合并。

真实Chrome以独立临时配置驱动本机HTTP/UI，底层查询独立核对修订、作者、采用及重开事实；强制终止浏览器后重启宿主验证未保存内容不入库，UI产生的数据再用原P0隔离器恢复。[E19](evidence/README.md#e19-p1b-单人最小创作闭环)区分自动浏览器验证与尚未进行的真人可用性验证，选择理由见[A12](DECISIONS.md#a12-p1b-本机最小工作区适配器)。

### P1c 局部实现

[organization.mjs](../src/organization.mjs)是Core已有SQLite读事务内的聚合查询，不创建服务、数据库、schema或第二份正文。它调用既有创作/修订查询，以Document.purpose/episodeId和Episode.position形成目录及分集剧本绑定，以Branch对象selection读取准确Revision。全量目录覆盖全部用途及旧unspecified文档，连续阅读保留空缺和多方案，旧未排序集显式提示。

本机宿主新增四条固定路由；组织写入复用已有organizeDocument/orderEpisode事务、版本检查和幂等收据。浏览器目录按用途分组并支持名称/用途/ID定位，分集操作呈现稳定ID和当前位置；连续阅读只显示正式采用快照及准确文档/修订入口，手动刷新重新查询Core。浏览器无持久阅读正文、采用指针或新存储，响应不确定时组织操作保留原请求重试。UI仅为当前验证载体，未冻结最终导航或布局。

验证包括207文档完整发现、同名分集/文档、多个剧本方案、缺稿、零集短片、真实Chrome修改组织并从阅读进入P1b闭环、浏览器/宿主重启和OS禁原根禁网络恢复。[E20](evidence/README.md#e20-p1c-作品组织与连续阅读)保存原始结果、文件散列与截图；最终交互与长篇真实性能仍需后续P1/P5验证。


### P1d 局部实现

[drafts.mjs](../src/drafts.mjs)在原Core写事务中承载草稿与文档方向，无新数据库、npm依赖或服务。schema v5新增working_drafts（branch/object复合主键、base revision、正文、CAS计数、human作者）和creative_directions（独立branch到home branch/document/source revision及作者）。v4升级只建空表，先检查项目身份。草稿文本直接存SQLite，随FULL同步事务提交；不为防丢更新写不可变blob，也不积累可回看的草稿正文历史。收据和事件仅保存本次草稿元数据。

显式留存事务在同一连接读取草稿、核对计数和准确头、调用原executeRevision分配UUID和内容寻址blob，再更新草稿起点；原Core事务统一提交Revision/头/草稿/收据/事件，失败一并回滚。blob写入失败或事务回滚遗留的未引用字节沿P0策略保留，不擅自清理。新增方向在事务中创建空baseline Branch、单文档head以及来源草稿，不复制全作品状态或采用。

workspaceDocument读事务返回所有文档方向和草稿；工作区三条受限路由`/api/draft`、`/api/save-version`、`/api/direction`固定home branch并校验文档方向作用域。旧`/api/save`保留原显式保存合同用于兼容，当前UI使用新路由。浏览器对草稿顺序发送、保留未确认请求的commandId；留存/建方向响应丢失时可同键重试。URL只携带稳定项目/文档/方向ID，不承载正文或身份凭据。后台保存期间允许继续输入，导航与人审等动作等候保存结束；未确认内容不声称已恢复。

采用和连续阅读继续使用受信配置中的正式工作线，当前编辑方向只控制草稿与版本留存的目标。历史比较仍引用准确UUID。备份白名单扩至v5并校验草稿/方向来源和作者，全部事实由原逻辑快照保存；零集短片/多集剧本共用同一链路。验收入口见[P1d gates](delivery.md#p1d-工作草稿版本留存与创作分叉)，决策理由见[A13](DECISIONS.md#a13-p1d-可更新草稿与文档级创作方向)。


### P1e 局部实现

[collaboration.mjs](../src/collaboration.mjs)提供v5→v6草稿成员键迁移、不可变冲突记录和查询；[drafts.mjs](../src/drafts.mjs)按成员读取/更新草稿。Core在原BEGIN IMMEDIATE事务核验会话，正常编辑与冲突保全都使用原收据/事件，冲突结果提交后返回原错误码及恢复ID。普通无权限/格式/IO错误仍回滚，冲突记录不执行revision或采用写入。原revision CAS、不可变触发器及父链不变。

[workspace.mjs](../src/workspace.mjs)以Map保存任意数量成员的独立凭据→身份→项目许可映射，共用同一个HTTP服务和数据根；新连接cookie具有独立access，pending review绑定发起access。多成员配置的动作许可显式校验，Core作者及组织operator由已有成员会话派生。`queryForMember`在同一读事务返回成员草稿/冲突和共同正式事实；浏览器仅保存正在编辑的缓冲，冲突正文在SQLite。该loopback宿主仍由当前OS账户启动并私下分发成员链接，不提供远程认证或双端数据库同步。

UI区分我的草稿起点与共同head，冲突后追加只读全文恢复面板，不用冲突响应重置编辑区。用户沿既有历史分叉入口人工复制继续；自动保存、留存和采用语义保持。无新npm依赖、独立事实库、角色层级或自动合并。备份精确schema增加v6，验证冲突/成员/收据关系并继续排除凭据。运行限制及13项gate见[P1e合同](domain.md#p1e-小团队协作与冲突保护)与[delivery](delivery.md#p1e-小团队协作与冲突保护)，选择理由见[A14](DECISIONS.md#a14-p1e-小团队成员会话与冲突保全)。

### P2a 局部实现

[context.mjs](../src/context.mjs)在现有Core写事务内解析显式Document/Revision，核对本项目、工作线selection和可选Episode过滤，按版本化规则形成输入并冻结；没有独立服务或模型调用。正文/导入来源仍取既有内容库和revision/import关系，成员草稿与冲突表不在上下文读取路径中。正式基线必须给出准确revision并匹配selection；探索候选用另一明确标签，不按最新head推断。摘要必须沿原inputs绑定准确来源，片段按Unicode码点，未展开依赖与省略/截断/错误均进入诊断。

schema v7使用一张不可变context_snapshots表，在同一事务与幂等收据/事件提交。payload保存冻结的请求、来源、实际材料、诊断、规范化输入及散列；可变名称/组织/采用只保留当时值。输入直接保存在SQLite，避免引入新blob类别；原blob仍是Revision/SourceArtifact的唯一原文来源。快照ID与输入内容hash分别表达业务身份和字节身份。query/rebuild不依赖进程内缓存或模型会话；渲染版本固定为agent-input/v1，未知快照格式拒绝，不用新版规则静默重写旧输入。

renderContext将参考文本统一放在untrusted-reference数据数组，prompt/tools定义与合成历史依据独立；fixture被明确标识为synthetic，所有结果固定executionPermission=none。prepared只说明本地准备条件和字节预算成立，后续P2b/P2c消费snapshotId、inputHash、来源及诊断，执行时仍须接入未来P2d的现行委派/调用授权；本包不生成有效控制状态、授权额度或任务表。

备份精确schema白名单扩到v7，现有逻辑一致性快照完整保留新表；额外校验payload与input散列、来源/摘要/采用历史/收据关系及冻结正文和原blob相等，不与今日selection比较。可识别凭据与未物化资源继续拒绝进入完整包。已知v1～v6原样备份/恢复及加性升级受原回归与新增带草稿/冲突/导入/采用的v6 fixture保护。独立验收在禁原根/禁网络的新进程中核对全部表、blob与快照/重建及原创作查询；完整原P1f（含P0）复验不削减旧gate。字段与预算边界由[P2a领域合同](domain.md#p2a-准确上下文与输入快照)负责。

### P2b 局部实现

[candidates.mjs](../src/candidates.mjs)提供工具协议验证、准确上下文/控制核验、统一候选接收和来源查询。`Core.agentTools`捕获宿主给出的准确binding和同步control回调，返回只含call的能力对象。Agent无法传作者/路径/SQL/批准或替换控制依据，工具白名单独立于所有资料文本；将Core或回调本身暴露给Agent不在此边界内。没有新增网络入口、供应商、子进程执行或Codex配置。

Core在原BEGIN IMMEDIATE中先核验本次合成控制，再检查绑定请求指纹的幂等收据；新候选验证快照、schema、来源及旧head，经原Revision命令写入tool作者/父链/inputs。旧head竞争只登记不可变冲突产物；既有草稿冲突表不混入Agent记录。保存、批准和采用接口保持分离。读上下文/结果也在一致性读事务核验控制。当前回调只支持明确标识的synthetic-control/v1，供P2d未来替换为真实有效职责检查；P2c/P2e可消费相同call和接收收据，不必改变来源身份或绕开领域写入。

schema v8仅加agent_candidates及不可变触发器，payload与Revision由相同收据/事件事务关联；v1～v7旧事实保全，旧库备份不自动升级。备份白名单/关系校验同时扩展至v8，成功和冲突正文、历史合成控制依据均纳入禁原根禁网络恢复。新接缝不改变SQLite锁/sidecar策略，验证按风险覆盖多进程同键/旧head竞争、候选/收据/事件后段故障、已知schema升级、旧回归和实际Chrome人审闭环；不机械继承P0百轮压力。可执行协议、诊断与局限见[P2b领域合同](domain.md#p2b-受限工具与候选接收)，证据见[E25](evidence/README.md#e25-p2b-受限工具与候选接收)。


### P2c 局部实现

[execution.mjs](../src/execution.mjs)由Core受信executionHost调用，在现有BEGIN IMMEDIATE事务中保存schema v9的execution_runs、execution_work_items、execution_attempts、execution_artifacts、execution_events。Run的职责/范围/边界、WorkItem准确快照与前序、Attempt执行归属不可变；状态为查询投影，事件/收据保留变化依据。running部分唯一索引与写事务领取序列化竞争，收尾CAS同时检查Attempt、WorkItem与当前lease，不将旧Attempt重新置为running。每次领取签发私有leaseKey，库内只存散列，所有Attempt写入（含收据重放）核验归属；同名worker不能接管。产物IO后再次检查lease，凭据只在宿主限定回调里使用。

Core内部子命令分派只允许P2a新快照和P2b候选，复用原验证、领域函数与收据/事件结构；与父执行命令同一事务提交，没有第二套候选接收路径。stage先在原内容库持久化规范化text/v1字节，complete重新读取并核散列，再登记候选与成功事实。失败不提交状态/候选/事件碎片；未引用blob按原备份规则保留。没有改SQLite/sidecar/锁策略。

[mock-executor.mjs](../src/mock-executor.mjs)的prepare/submit只拿准确输入和Attempt限定progress/artifact回调。受信runMockStep负责从DB读当前项、按固定材料策略建下一快照、原子领取与领域收尾；一次调用至多执行一项。新进程重复调用即可继续，UI、模型会话与进程内队列均不是事实源。能力描述明确query在宿主、cancel不支持、reconcile仅本地过期Attempt；真实适配器/用户暂停取消恢复仍分别属于P2e/P2f。

[backup.mjs](../src/backup.mjs)白名单加入v9和五张表，内容清单包含execution_artifacts引用及原全部blob，验证执行/候选/快照/事件/收据闭包。v9备份除禁用旧会话/批准散列外也禁用lease散列；恢复只物化和验证，不运行调度入口，不延续旧执行权。P2c自身用双worker竞争、八进程重复结果、二十轮有限竞争、阶段故障注入、真实Chrome关页/服务重开与SIGKILL、OS禁原根禁网络恢复验证；不机械重复旧P0百轮压力。可执行合同及稳定接口见[domain](domain.md#p2c-最小持久执行与-mock-合同)。

## P2d～P2f 控制链与真实适配落点

`src/control.mjs` 负责 v10 控制历史、可信成员命令、局部有效控制、授权与共享占额；Core 沿既有唯一命令入口调用。`src/execution-control.mjs` 负责提交意图/启动事务、运行投影、原始观察、晚到接收、取消/unknown 和备份关系检查。P2c 原 Run/WorkItem/Attempt 与 P2b 候选继续承担执行/作品事实，不另建任务数据库。runtime 投影区分外部状态；已结算失败/取消/晚到同步关闭本地 Attempt/WorkItem，unknown/cancel_requested 则保留待对账状态，不能据此推断远端仍在运行或允许重试。

`src/controlled-runner.mjs` 是持有 Core/lease 的受信本机协调器，执行器不可取得这些能力。它提交后监听事件、查询持久取消意图、校验到期并发送取消，随后先持久观察再接收候选。业务恢复读取同库事实和已持久产物；模型 thread/session ID 仅为来源及诊断，不是恢复前提。

`src/codex-protocol.mjs` 增量解析 UTF-8 JSONL，保留实际事件、会话、输出及可得 usage；异常/空输出/坏 schema/认证/限流/未知事件明确诊断。`src/codex-executor.mjs` 每次探测当前 CLI 版本/帮助，固定授权中的模型与适配器版本，使用既有用户登录。exec 使用 ephemeral、read-only、never 审批、禁用额外 shell/应用/插件/浏览器/子 Agent 能力，输出仅 text/v1。它不会静默更换账户/模型/提供方或恢复旧会话。

P2h接入检查发现旧适配器固定Low及合成改写指令，不能代表获授权的真实创作。adapter 2允许受信宿主通过 `prepareCodex` 明确指定 `reasoningEffort`（low/medium/high，兼容默认low），通用入口按准确快照prompt执行，不再预设材料是合成或任务必为改写。P2h宿主固定gpt-6.1-sol/high并保存实际调用参数与来源；浏览器仍只支持原mock执行，不借该选项获得真实模型能力。历史adapter 1真实记录仅对应原源码快照，不能作为adapter 2联调证据。

外层 macOS sandbox-exec 默认拒绝文件/进程访问；执行器只可执行探测到的 CLI，读取准确暂存输入、系统运行库和既有 CLI 认证文件，写临时运行目录。权威 DB、成员草稿、人审凭据和无关素材不在白名单，shell 执行拒绝。CLI 0.158 的启动依赖包括根目录本身的 openat 根句柄、全局规则读取、Codex 托管偏好/通知共享内存只读，以及已存在有效 installation_id 的可写打开；该标识须已有效且权限正常，适配器不修复/创建它。全局配置/代理/凭据不开放写入，真实证据验证内容未变化。安装标识访问不代表允许修改 Codex 配置。平台能力不匹配时明确失败，不降为无隔离执行。

当前硬 cap 作用于受控执行器提交、并发槽及准确输入/输出字节；CLI 的隐式协议开销、传输内部重试与账户计费不具备相同粒度的硬约束。未知费用保持未知。真实进程取消只保证本地有界停止；在远端状态不确定时继续保留占额和取消意图。真实试验须显式 `--real`，常规验收只用 fixture/mock，并检查真实试验的独立记录。


## P2g 工作区适配

本节保留已有工作区适配器的实际边界；首版Codex主控不撤销此能力，也不要求把它扩为独立聊天/Agent产品。其他主控入口消费同一后台事实并接受同等控制核验。

[workspace-agent.mjs](../src/workspace-agent.mjs) 是既有本机工作区的受信 HTTP/调度适配器；[workspace.mjs](../src/workspace.mjs) 继续承担同源、私有成员配置和会话边界。UI 只接收裁定后的查询事实及指定动作，不取得 Core、控制宿主或 lease。无 schema 变动，持久事实仍全在 v10 原表及内容库。

调度器定期读取已有 Run，policy 从原创建事件恢复。每次推进使用 `controlledExecutionHost` 和 `runControlledStep`，固定本机 mock，控制/输入/额度再由原事务校验。活动句柄仅用于本宿主生命周期，页面关闭无影响；宿主消失后 submitted 显示待核对，不能靠浏览器内存或模型会话继续。请求重放以原命令 ID、冻结快照中的完整请求及原 Run 关联校验，不形成第二份任务状态。共享额度视图从全项目 dispatch 计算。

现有比较与人审不重写。UI 轮询只更新控制/执行区域；明确点击准确候选才刷新文档并定位指定 Revision，保留未提交编辑的离开保护。重连重新查询默认/覆盖/授权/事件/候选；人审批发挑战需重新生成。备份沿现有 v10 保全全部新增记录，无新格式或恢复迁移。P2g 的 mock 与后续真实执行器入口分离，本轮没有扩展真实模型调用权限。


## P3c 制作交接的当前实现

集标题语法由原不可变请求/operation 版本冻结：新 request v3、generation v2、conversion v2；旧 request v1/v2、generation/conversion v1 保留旧检查语法，含候选确定性重验、部分续办及备份闭包。页面当前检查与历史合法性分别读取，不以新版解析破坏旧成果恢复。版本只在原 JSON 日志内，无 SQL 迁移或新库。

`production-draft.mjs`为无存储、无模型调用的纯转换与检查模块；`production-service.mjs`在原应用合同内组合准确来源、登记、局部修订、历史、检查和安全日志。`production.mjs`归属类型关系及独立备份闭包，复用v22不可变请求日志的保留命名空间。原`recordCreationRequest`不能伪写此命名空间；制作命令只经原受信成员编辑接缝。源稿、AV正文、实体资料、任务执行仍各在原Core所属对象中。

`production-model.mjs`承接显式模型结构与准确片段合同，并沿原Candidate v2保留原始返回/可读稿。智能生成服务组合原创作安排和`creation-coordinator`，使用原Run/Attempt、受控工具及共享ProductionAuthorization；协调器的受信完成回调执行生成登记，普通只读轮询不触发生成或写入。模型产物必须经过来源、独立覆盖、声音与素材关系检查，核心事务在每个登记步骤重新核验原候选授权。生成及停止事实继续在同库类型请求中，不设第二模型循环、任务队列或可独立编辑正文。历史闭包按原稳定receipt定位原v1与准确绑定，当前写入另核现行计划/绑定；避免用户后续合法改选破坏旧方案备份。模型边界在访问字段前校验对象与嵌套数组，坏返回产生明确领域阻断，保留原观察且不重发。

保存先冻结完整请求，再按稳定子命令建立原实体/Shot/AV。完成关系以版本CAS收口，失败可从已有收据继续；同一方案有未完成操作时不会用新键并发覆盖。元数据只保存局部映射及准确引用，读取从原AV Revision解码描述、声音与需求。声音需求持久保存明确的局部cue关联，最终AV落原cueId。请求在事务内捕获原AV head；冲突续办可以经同一日志明确停止，旧请求与部分结果保留。新请求发现外部head已变化时新建AV，不能覆盖其他编辑或改写原重试基线。独立恢复校验按事件重建每次捕获值。原`createShot`新增有来源证明的`productionOrigin`兼容分支，限定同成员已受理请求中的准确镜头，解决源文稿重新组织后部分续办；既有普通绑定合同不扩义。

`studio-production.js`与独立样式接入当前中间区域，复用原`writing-client`的成员隔离与应用调用。缓冲、当前范围及展开状态留页面内存；请求身份可记录用于重开核对，正文不存浏览器偏好。常规状态只更新固定区域，编辑和在途回执有独立代际守卫。侧栏与制作区窄窗布局共同约束可阅读空间；技术定位号只出现在专门日志中。`studio-production-generation.js`复用原应用API和成员隔离请求存储，提供准确范围/模型/额度确认、生成记录、原键核对及停止；自动结果安装与显式慢读取均核对编辑代际。普通制作页只读生成状态，配置选项只在用户打开设置时读取，不能把原runtime目录机制声称为纯离线缓存。人工和自动剧本均可智能生成或本地整理，P4生产资格另行承接。新模块使用动态加载；已运行旧宿主缺少新静态路由时，原文字创作与旧制作入口仍可用，不以客户端更新暗中重启用户服务。

## P3a 双形态 Shot 最小实现

[shots.mjs](../src/shots.mjs)经原Core命令/查询分派，在原SQLite事务内校验明确Episode或项目级归属、Document组织版本、准确剧本Revision/blob与码点选段。新建Shot可无父Episode；旧createObject/导入的Episode限制保持兼容。没有新服务、事实源、依赖库、Agent权限或媒体执行器。

v11增加不可变shot_sources（Shot/Revision索引、延期核验的收据外键、冻结source payload）及shot_positions。对象版本复用原objects.version，使改名/编号/排序/首次绑定共享CAS；位置允许并列，不用编号或位置制造身份。来源引用不可变Revision，不受head/selection/文档重新组织影响。inspectShotImpact按准确Revision索引和可选原坐标区间读取，不改原修订影响API。选择单一不可变来源范围是本包最小实现，不提前冻结VisualPlan或多源映射设计。

v10→v11在BEGIN IMMEDIATE中核项目身份和锁后版本，仅加空结构；旧版本沿已支持升级链进入。备份精确白名单扩至v11，同时校验历史来源与收据/事件和实际blob片段；不以当前Document用途/父关系重解释历史。恢复先保全旧schema与事实，Core首次打开再升级；会话/批准/执行lease禁用规则保持。验收覆盖v1～v10原包、四进程首次升级、八进程同键重放、双写者旧基线竞争、DDL及写入后段故障，以及两形态v10/v11的OS隔离恢复后继续Core操作。未修改原锁/sidecar、P2控制或执行算法。

## P3b 最小视听准备实现

[audiovisual.mjs](../src/audiovisual.mjs)提供范围登记、严格av-plan/v1验证、保存和查询。v12唯一新增表av_documents以既有Document UUID为键，冻结Episode/Shot集合和创建收据；方案正文、准确inputs、父链、人审和Selection复用原Revision域。所有创建/保存仍在Core同一事务执行，无第二正文或采用状态。通用Revision与Agent候选在写入前共用typed验证，冲突候选也不能跳过；备份独立按闭包重新验证。查询影响从历史结构派生，不额外维护可漂移依赖表；UUID排序保证恢复后结果稳定。

[workspace-av.mjs](../src/workspace-av.mjs)是原工作区受信适配器，[av.html](../web/av.html)/[av.js](../web/av.js)提供显式保存、并列方案、准确来源和独立人审界面。该页共享工作区会话与HTTP控制边界，没有自动草稿或新认证。历史返修记录实际起点；UI不把本地编辑或比较选择当作品事实。成员控制规则与普通文字Agent职责分开，局部覆盖保全项目已有默认合同。

最小引用使用既有Character/Location/Variant/VoiceProfile及text/v1；ContextSnapshot材料解析加性支持这些种类，仍校验准确Revision/基线/委派范围，目标继续为Document。工作区从方案准确inputs构造快照与一次执行授权；原Run/WorkItem/Attempt、额度和结果候选链保持权威。可信私有avCodex配置接现有probe/prepare/launch，默认mock，浏览器没有执行器选择参数。适配器测试仅由startWorkspace的受信进程注入函数fixture；私有JSON策略和HTTP不能注入函数、Core或任意命令。模型格式错误转换为已观察的失败结果，保留原始产物而不建立正式方案。

v11→v12沿原BEGIN IMMEDIATE及锁后版本复核，只加空表，旧schema恢复先不升级。新登记、方案/引用历史、控制/候选及全部旧事实进入原备份闭包；恢复后用新宿主会话继续编辑/批准采用。专项验证为DDL/登记/修订/收据/事件故障、四进程升级、八进程同键、双进程CAS、工作区在途接管、双形态OS禁原根禁网络恢复，以及仅localhost恢复工作区继续。未修改旧sidecar/锁策略，不引入通用媒体目录、二进制接收、媒体任务或播放器。


## 真实图片接收与生成适配的分工

Alpha图片路径可从显式文件或实际可用的本地/免费/订阅/付费生成能力获得字节。来源入口只负责在授权范围内取得文件和真实来源说明；共用媒体接收负责有界解码、类型/尺寸/hash、准确目标/输入、不可变候选与事务接缝；比较、人审和恢复继续消费同一项目事实。生成provider的凭据、协议、request/remote ID、查询/取消和费用局限属于其adapter，不成为所有图像资产的必填假事实。

最窄补充优先采用显式本地图片接收：不依赖网络或额外生成费用，且无需完整导入器/资产库。后续施工只扩展该入口实际需要的来源区分和兼容校验；不得给导入图片伪造一次fake供应商生成、远端身份或模型参数来迁就现有清单。需要本地处理任务时复用原执行内核，纯接收也须原幂等/事务/人审/恢复合同。源文件只读，项目拥有的实际字节进入内容寻址库与备份；格式不支持时明确拒绝，不能静默转码后丢原始来源。

下面P4a v13生成路径保持原行为；本地来源的最小API/schema增量见下文P4a-09。OpenAI Images adapter继续保留且默认禁用；其真实资格验证在决定正式使用该provider前进行，不是Alpha额外付费的必要门槛。原P4a-08 pending不因替代图片入口改变。视频与人声的P4b真实适配及P5a看片汇合仍按[delivery](delivery.md#最短工作包与依赖)。

## P4 媒体制作与统一审阅装配

统一入口沿原 `/studio` 的影视制作与素材页。`studio-media` 负责准确方案/镜头范围、批量确认、候选预览比较、本地接收和独立审阅；`media-service` 只组合现有领域、受控执行、素材读取与人审接口。生成目标、原字节、候选和决定仍分别属于原媒体域、内容库、Candidate、ReviewDecision 与 Selection；客户端缓冲和宿主回调表不成为作品或任务事实源。

新输入模式由 `media-input` 的显式请求冻结准确 AV 修订、递归输入、需求、配置、材料外发许可和调用条件。跨集一次操作沿同库类型化的不可变分组及停止记录组织确定性的子请求，总额度与并发在原执行领取事务中核验，不能通过重放或恢复重置。各媒体仍使用原 ProductionAuthorization、Run/WorkItem/Attempt、提交屏障和媒体接收器；原请求不带新模式时保持旧采用守卫。读取页面不执行，明确开始和完成回调推进仍有效的工作；恢复资料本身不续发。停止、未知和迟到沿原执行事实与明确的停止记录解释。自动模式只有准确候选及本次选用均已登记才完成；收到文件但选用写入失败时，原键续办或宿主明确恢复只补齐选用，不新建授权、任务或供应商调用，人工改选仍优先。

`media-runtime` 是受信宿主的固定供应商装配：图片沿 OpenAI 图像适配器，视频和人声沿既有 Wan/Qwen 契约。普通 HTTP 请求不能注入执行器、端点、凭据路径或密钥。默认配置不可生成；只读能力/选项查询不读取凭据或联网。原 `writer-host` 使用这个运行时，禁止旧固定 fake 媒体轮询器与它竞争同一任务；独立历史合成工作区保留其明确的旧验证路径。合成供应商只由测试宿主注入，仍经过真实的执行和字节接收链。

OpenAI 日常配置与历史探针分别登记，选项来自已核对的官方图像合同；固定模型快照、画幅、质量、背景与输出上限共同冻结，返回按真实 PNG 字节及准确远端请求校验。调用次数上限不冒充金额封顶；响应丢失或取消不冒充远端退款或失败。生图代码与离线测试不证明账户可用性、赠额资格或真实创作质量。

本轮实施安排和组合 gate 见 [P4 媒体制作接入](delivery.md#p4-媒体制作与统一素材审阅接入实施安排2026-10-29)；实现与真人验收状态仍由 CURRENT 和有效证据分别记录。程序化成片、FCPX、FCFE/尾帧链与后续供应商不随此次前端接入成立。

## P4a 图像媒体局部实现

[media.mjs](../src/media.mjs)提供v13不可变批次/目标登记及共用字节接收；目标Document的typed清单复用原Revision/AgentCandidate/ReviewDecision/Selection。没有新队列或状态机：批次通过目标关联原Run，原WorkItem/Attempt、execution_dispatches及事件承载状态、取消、unknown与额度；跨目标共享原ProductionAuthorization。`validateMediaBinding`在原执行事务核准确配置、材料范围及当前采用，旧文字行为保持兼容。

[image-codec.mjs](../src/image-codec.mjs)使用Node内置zlib验证有界PNG并重建RGB/RGBA像素，不添加第三方依赖。媒体和文字沿同一内容寻址库，PNG通过`readBytes/writeBytes`访问，不交给JSON解析器。受信observeMedia在原观察事务内核字节、持久化内容、登记media_receipts；候选接收沿原controlled result和Agent候选子事务，typed校验阻止普通正文路径绕过。备份白名单和闭包增加v13/媒体引用，既有未知schema、凭据禁用、路径与sidecar策略不变。

[image-runner.mjs](../src/image-runner.mjs)承担准确快照准备及只查询不重提交的对账；[fake-image-provider.mjs](../src/fake-image-provider.mjs)用独立合成供应商账本模拟服务受理、回执丢失和取消后晚到。该账本不属于作品DB或备份，只用于观察提交次数及模拟远端；恢复项目本身不依赖它。真实供应商按同一prepare/launch/query能力接缝替换；[OpenAI接缝](../src/openai-image-adapter.mjs)固定官方端点、单张PNG参数、一次HTTP请求、无自动重试/重定向，凭据为私有闭包。查询未提供的能力明确返回unknown，取消仅停止本地等待。常规验收只注入fixture transport，不启动网络。

[workspace-images.mjs](../src/workspace-images.mjs)与[/images](../web/images.html)沿已有本机会话、动作许可及人审确认提供批次/共享授权/候选图片比较/局部重做/接管/取消/重开。浏览器通过已授权同源接口取PNG并用Blob URL展示，不依赖外链；新增CSP仅允许img的blob，不放宽脚本或网络域。工作区不提供真实供应商开关。新批次无授权，HTTP委派按所选目标局部覆盖，不改现有项目默认职责；调度仅推进ready，未知任务须显式查询。

## P4a-09 本地图片入口

`src/local-images.mjs` 实现v14加性schema、准确目标/来源/接收验证与查询。Core新增受信 `receiveLocalImage` 方法，将会话成员和私有Buffer接入既有事务、幂等、Revision及事件；命令本身仅携带内容hash，不把原文件路径或字节塞进日志。只在接收事务内部短暂允许Revision写入登记目标，其他写入口仍拒绝。没有新增队列、生成adapter或Agent权限。

`workspace-images` 的 `image-import` 需要已有edit权限，只接收准确项目/方案/需求/head、来源声明和显式文件base64；branch及receiver由宿主确定。该单一路由的JSON上限为23 MiB以容纳16 MiB原始PNG，其他路由保留1 MiB限制；解码须canonical base64并通过共用inspectPNG。浏览器文件预览只用本机Blob URL；发送后以持久接收事实渲染比较，待重试请求保留同一命令和冻结输入，刷新后先核对已有候选。`image-local-bytes / image-local-preview` 有项目/分支/目标核验；人审沿原review/confirm，不接受浏览器作者、模型、供应商或路径。

内容仍落同一 `blobs/<sha256>`，原字节不转换。本地清单与生成清单使用不同schema及来源表示，均复用text/v1 Revision、决定和Selection。工作区分列本地图片候选与原fake生成批次，不声称已有通用Asset管理或跨生产来源的统一选片器。`rejectRevision`复用既有可信确认和decisions，无新状态表；采用检查最后一次批准/拒用，拒用不撤销既有Selection。

backup按v14精确schema封装两表及其content_hash闭包，接收关系/字节验证在创建、核验和恢复均执行；v1～v13旧包仍按自身schema恢复，首次可写Core打开增量升级。文件先落盘、业务后提交，沿用未引用/pending内容保全规则，不声称文件系统和SQLite是单一事务。验证范围见[delivery](delivery.md#p4a-真实图片入口与provider资格)，结果状态只由CURRENT及新目标证据说明。

## P4b-01 视频最小实现

[video.mjs](../src/video.mjs)增加 v15 冻结批次/需求目标/接收三表。Core 命令与查询分派加性接入；原 `media.mjs` 的绑定、提交输入、字节接收、Revision 与人审校验接缝按已登记目标分派视频。视频专用配置/清单与 PNG 合同隔离，底层内容库、事务、幂等、候选和采用仍共用。`reconcileVideoSubmission` 复用原 controlled dispatch/event/lease/额度，仅核对应模态；图像命令和历史事件保留原名及语义。

[video-codec.mjs](../src/video-codec.mjs)调用现有本机 ffprobe/ffmpeg，使用私有临时字节文件、固定 mov demuxer、file 协议白名单、关闭外部 data reference、无 shell、15 秒进程超时与有界输出。先验证顶层 MP4 box 完整性，再读单流信息，最后严格解码全部帧并校验 framehash 的尺寸/时间戳/帧数；只保存原字节与探测事实，不把转换后的文件冒充原视频。Node 不缓存解码帧，hash 输出有界；本机 synthetic 生成器编码真实变化的 RGB 帧，供应商 fixture 中不造假 MP4 文件头。工具由受信宿主 PATH 或 WORKBENCH_FFMPEG/WORKBENCH_FFPROBE 选择，不从请求取路径；发行打包未冻结，验收记录实际版本/可执行文件 hash，不新增 npm 包。

[video-runner.mjs](../src/video-runner.mjs)准备准确 ContextSnapshot/有界 Run 和只查询的对账；[fake-video-provider.mjs](../src/fake-video-provider.mjs)以独立合成供应商账本模拟受理、丢回执、查询、取消与晚到。只有受信宿主持 Core/授权/lease，执行器仅得冻结输入。账本是测试远端，不在项目备份内，也不承载项目任务状态。没有真实网络实现或真实 provider 资格声明。

[workspace-videos.mjs](../src/workspace-videos.mjs)与 [/videos](../web/videos.html)使用既有本机会话及 controlAgent/executeAgent 权限；准确需求选择、局部授权/重做、单候选 HTML video 播放、比较与人审均消费原 Core。媒体以同源接收的字节构造 Blob URL，CSP 仅额外允许 media-src blob，不允许远端视频下载。该页是候选检查入口，不承担连续看片、声音、时间线或 EditPlan。

backup 精确 schema 白名单扩至 v15，视频 content_hash 沿原全部 blob 闭包；新旧控制/任务/图像/视频/人审事实和字节逐项验证。迁移在原 BEGIN IMMEDIATE、项目身份及锁后版本复核中只增加空结构，不修改旧锁/sidecar。可靠性覆盖领取竞争/结果重放、同 head 冲突、受理后进程死亡、文件及数据库故障、v14 已填充图片/unknown 升级、双形态 OS 隔离恢复后继续视频与人审；不机械重跑无关原 P0 百轮/P1f/P2i。

## P4b-02 声音与有限媒体复用

[audio-basis.mjs](../src/audio-basis.mjs)冻结并重建准确Cue、直接依赖和采样时间关系；[audio.mjs](../src/audio.mjs)登记三张生成事实表，[local-audio.mjs](../src/local-audio.mjs)登记两张显式非人声接收表。v15→v16沿原BEGIN IMMEDIATE、项目身份与锁后版本复核加空结构，不新增任务、额度、资产或人审事实源。Revision/候选/人审接缝核登记类型；备份精确白名单和原blob闭包扩至v16，重建方案/Shot/Voice/来源/时间及观察关系。

[media-runner.mjs](../src/media-runner.mjs)收敛已稳定的准确材料/ContextSnapshot准备、原Run启动和只查询对账；图像、视频、声音wrapper仍保留原工具身份、提示词、执行职责及对账命令。[media-reception.mjs](../src/media-reception.mjs)收敛绑定材料、provider/remote来源、hash与实际探测信息对比、内容落盘/不可变接收及候选/人审来源校验。固定受信模块参数决定表名和校验器，不能由HTTP或模型注册。PNG像素验证、MP4全帧验证、PCM样本验证及各自领域配置保持独立；本地图片/非人声的来源许可与成员接收继续独立，不伪装生成。原图像/视频持久字段和命令名不变，相关行为、浏览器及混合恢复提供回归证据。

[audio-codec.mjs](../src/audio-codec.mjs)直接解码原PCM16样本，验证RIFF与有界元数据，不引入通用转码依赖。[fake-audio-provider.mjs](../src/fake-audio-provider.mjs)用已安装`/usr/bin/say`离线合成人声；文字在私有临时文件中传给固定可执行文件，30秒超时，输出实际WAV后完整验证。现场仅22050Hz本机合成稳定，其他采样率仅接收，不尝试有崩溃/截断证据的本机输出设置。合成供应商call账本只用于模拟外部受理和计数，不入项目备份、不成为作品状态源。实际供应商接缝仍为prepare/launch/query，未实现真实网络TTS。

[workspace-audio.mjs](../src/workspace-audio.mjs)与[/audio](../web/audio.html)沿原会话/权限提供准确需求、起点/预期时长、mock授权执行、试听比较、拒用/批准/采用和显式本地WAV接收。生成固定本机fake；导入需edit，生成需controlAgent/executeAgent，人审走原review/confirm。浏览器使用同源字节及audio Blob播放，CSP不开放远端音频；`audio-import`和`image-import`各允许23MiB JSON以容纳16MiB原文件的base64，其余接口仍1MiB。来源/许可必填，时间、原始byte/hash和变化诊断可见；该页不是混音器或连续播放器。

专项风险验证包含五表DDL失败、已填充v15四进程升级、双worker/八进程重放、受理后SIGKILL、落盘/接收/候选/事件事务失败、cap=1未知占额、双形态混合媒体全库及字节OS隔离恢复后继续。没有修改旧SQLite/sidecar算法，普通包不重跑无关P0百轮/P1f/P2i组合。工程验收不关闭实际TTS/视频资格、真人质量或Alpha门槛。

## P4b-03 百炼受信适配

[bailian-contract](../src/bailian-contract.mjs)定义本包冻结的native参数/北京业务空间及协议事实白名单；旧视频/声音config与清单保持兼容。原runner新增白名单事件映射与对账上下文传递，不改schema、lease、锁或人审。状态/请求ID/供应商数字usage存在原Attempt事件内，临时URL和原始供应商JSON不持久化；无第二任务或资产事实源。

[Wan adapter](../src/bailian-wan-adapter.mjs)只提交一次POST；prepare/launch、按原事件task_id的GET查询、原字节观察/候选接收分开。下载限北京OSS HTTPS及已实测的准确主机dashscope-a717.oss-accelerate.aliyuncs.com（不放开其他加速域名）、不随重定向，不向下载URL转交认证头。[Cosy adapter](../src/bailian-cosy-adapter.mjs)按run-task→task-started→continue/finish→binary/task-finished实现一次双向会话，无自动重连、查询或远端取消声明。[transport](../src/bailian-transport.mjs)用Node内置fetch/https/crypto实现有界HTTP及认证RFC6455握手、mask、fragment、ping/close、UTF-8/消息/流限制；注入transport仅供合成测试，不启用真实网络默认值，不新增依赖。

真实宿主入口在[P4b-03证据](evidence/p4b03/README.md)；没有flag时不取环境凭据，受信显式allowNetwork才允许内置transport。只使用用户指定的DASHSCOPE_API_KEY，不读取其他仓库/全局账户配置。真实探针保存原媒体与原作品备份，无自动第二次提交或模型降级；真实输出不符旧解码profile时先留存事实。工作区原/videos与/audio可读取已接收媒体并沿原可信人审入口审阅，但生产入口仍固定fake，不向HTTP开放真实provider配置。

P4b-03探针先以`probe-authorization.mjs`检查仅免费模式与受信用户对余额/用完即停生效的两项声明，再读取环境凭据。确认只记录用户来源，账户状态/供应商零费用保证的程序验证保持false；旧付费风险开关拒绝。未新增供应商账户查询、费用估算器或共享授权核心。

P4b-03实测CosyVoice流式WAV长度兼容在[cosy-wav.mjs](../src/cosy-wav.mjs)：仅完整成功流的固定44字节头、两个实测占位字可修正；inspectAudio仍严格。适配器先保留/记录原字节，再输出带packaging的派生清单；audio接收在同事务内复核持久完成事件、逆向重建原字节并核hash后保存独立blob。backup内容引用增加原流hash，恢复必须验证原/派生/PCM与事件链。复用既有observeMedia字节入口，无新schema、队列、lease或人审能力。原Attempt失效后的离线恢复只有late，不新增候选或伪造新调用。

P4b-03视频未声明SAR的窄兼容由video-codec中的nativeVideoDisplay复核：单avc1样本项、编码/样本/轨道原生尺寸一致、movie/track矩阵均单位矩阵，无pasp/clap/track aperture或未知样本扩展，再检查每帧尺寸/像素格式/SAR且完整严格解码。不补写SAR、不转码，旧manifest及原MP4/hash不变；只有这组正面容器证据可以接受未声明SAR，其他未知比例继续拒绝。


P4b-03文字设计迁移在`cosy-design-contract.mjs`冻结设计输入和回执，在`bailian-voice-design.mjs`提供默认禁用网络的受信单次HTTP创建/就绪核验。`bailian-cosy-adapter.mjs`按显式已校验config选择旧v1或新v3.5，不路由/推荐/自动切换。新的`real-cosy35.mjs`将创建和合成拆成两个进程入口，各自私有意图/结果；合成先核验明确提供的完整同模式设计回执、实际试听hash和voice_id，再读环境凭据。来源回执进入原VoiceProfile/冻结请求，既有音频库保存最终合成原字节；设计试听附件独立存放和隔离恢复，不新增数据库、媒体类别、队列或人审权限。新入口只用于受信宿主，不向浏览器/Agent提供创建音色或签发人审能力；原Wan实现不变。


Qwen Flash的最小HTTP适配在`bailian-qwen-speech.mjs`与`qwen-speech-contract.mjs`，复用既有受信HTTP transport、音频runner和媒体接收；不是Cosy协议换名，也不新增路由器、队列或schema。`bailian-contract`只加Qwen有界事件/Token白名单；audio加系统音色配置/准确VoiceProfile及完成证据守卫，旧Cosy分支保持。`real-qwen.mjs`单次生成、无认证下载、原字节留存和双模式隔离恢复后停止于人审；复用只免费声明守卫，浏览器仍无真实provider/凭据配置入口。私有工作区人审policy只允许批准/采用，不由探针调用。原始产物/完整运行备份保留仓库外；公开只存脱敏事实/hash，临时下载URL不落共享事件。


Qwen实测WAV兼容复用`wav-lengths.mjs`的两个长度字算法，`cosy-wav.mjs`和`qwen-wav.mjs`只保留各自封装身份；Qwen helper在HTTP完成/原件留存后生成派生，audio用Qwen持久HTTP证据而非Cosy WS证据核验。原blob使用既有同事务接收和备份引用，未改变存储/事务算法。原有效配置仍adapterVersion 1，新增packaging schema及本轮源码散列区分增量；历史版本不迁移或重写。`recover-qwen-wav.mjs`只恢复原备份的新副本并追加late；`replay-qwen-wav.mjs`明确使用真实字节和合成HTTP验证新候选，原真实身份独立记于origin，合成Attempt/remote ID不冒充真实来源事件。私有原件、完整恢复包与公开结果分离。

## P5a-01 编辑计划与连续播放器

[edit-plan.mjs](../src/edit-plan.mjs)实现v17类型登记、严格edit-plan/v1验证、准确P4素材解析及状态/闭包检查。Core在既有事务、身份校验、幂等收据和事件内分派创建/保存/查询；Revision和reviewView接入类型与素材校验，backup扩展精确schema及内容关系验证。原SQLite锁、sidecar、lease、P4接收/执行与provider不变。该登记不是新的Asset库或执行系统。

[edit-compose.mjs](../src/edit-compose.mjs)是浏览器和合成fixture共用的纯初始装配：只消费明确选定的素材Revision，视频完整源帧、主动静帧两秒、声音完整采样及既有锚点偏移，输出待验证提案。Core从准确方案/需求/接收/候选重新校验，浏览器JSON不具有事实权限。素材catalog的采用状态不替代提案中的准确引用；同镜头的图片不会自动填补视频。

[workspace-edit.mjs](../src/workspace-edit.mjs)和[/edit](../web/edit.html)复用loopback成员会话、edit动作许可、原review/confirm挑战及同源字节入口；创建、历史留存、人审、正式看片和候选/旧基线预览各自可见。UI不接受任意branch/作者/路径/provider，未配置真实供应商，不扩Agent工具。显式留存支持关闭重开；调整和可信重新进入由下述P5a-02增量提供。

[edit-player.js](../web/edit-player.js)预读并解码计划固定的原MP4/PNG/WAV，通过Blob URL显示画面、Web Audio BufferSource独立调度声音。Web Audio currentTime为单一播放时钟，requestAnimationFrame切换画面并限制视频漂移；每Cue有独立增益节点和准确采样入出点。画面切换、Cue起止、当前秒数和实际渲染电平可观察，原媒体不转码或覆写。每次播放从头开始，停止/换修订/换项目销毁旧播放节点；浏览器解码或play失败明确停止。CSP沿原self/blob边界，不增加远端网络权限。初期验收界限是前台Chrome小范围连续看片，非离线成片渲染、专业同步精度或大体量性能承诺。

本包证据独立绑定实现、合同、测试和脚本；覆盖v16四进程升级、八进程创建重放、双写者CAS、DDL/登记/Revision/收据/事件故障、双形态Chrome时间轨迹及禁原根/断网和仅localhost恢复。仅localhost恢复复用P1f的隔离权威宿主加独立Chrome，媒体仍仅由受限宿主提供；不为Chrome Unix socket放宽宿主网络规则。


## P5a-02 调整缓冲与成员重新进入

[edit-adjust.mjs](../src/edit-adjust.mjs)是纯提案算术，和浏览器共同使用准确catalog的帧/采样时基；没有存储或采用权。[/edit](../web/edit.js)维护绑定历史Revision及CAS基线的未确认缓冲，表单提供重排、裁切与独立声音时间/长度/增益，显式保存后仍沿workspace-edit/Core/Revision查询与原播放器执行。dirty状态阻止切项目/历史、人审及读取旧播放器；刷新不重置，冲突仅显式改CAS基线。sessionStorage和下载文件只作未确认恢复载体，不新增作品数据库或自动写入。

[review](../src/review.mjs)在原review_sessions中新增受信重新进入及到期状态读取，不改schema、会话原行或批准事实。reenter只插入新的有期限会话并核验active/OS绑定；插入失败回滚，旧批准不能转给新会话。[workspace](../src/workspace.mjs)的issueReentry closure只返回给启动宿主；[启动器](../src/workspace-cli.mjs)仅在真实TTY接受固定r+成员序号操作。HTTP connect消费短期成员key，拒绝现有cookie跨成员、撤销同成员旧访问和未确认挑战；session状态接口只返回cookie绑定成员、已配项目/actions和期限，不返回任何session token或签发能力。

浏览器轮询状态并按实际期限定时检查，停止到期播放，显式展示重新进入/未确认防丢；持有到期cookie本身不授予新会话。宿主可缩短会话/链接有效期供合成验证，上限仍是30分钟/5分钟，外部HTTP无期限参数。备份闭包和恢复去凭据机制沿v17；新隔离验收覆盖调整历史、同键多进程新会话、CAS/失败回滚、到期/成员/旧挑战及恢复工作区继续。原P4接收/供应商、SQLite锁/sidecar/lease与播放器时钟未重建。

## P5a-03 来源证据与受限主控接缝

`media-reuse-source`以固定hash读取原禁用凭据备份，`media-reuse`保存本地用途登记、准确Revision及来源归档闭包；复用Core事务、内容库、人审、Selection和备份，不改P4执行器/共用接收/lease/锁。原源包进入blob档案，不能变为第二套在线项目状态。每次读取仍检查原字节SHA256/可访问性；仅对已按字节hash检验的解码元数据使用最多16项进程缓存，不能用缓存掩盖缺失/损坏或替换新素材。backup支持v1～v18的准确schema及复用关系/全部源blob校验。

`workspace-reuse`/`web/reuse.*`展示明确来源、当前许可/unknown/待审，并接收为独立候选；首次来源由受信启动器第三个私有配置参数给出，恢复后从Core档案重建，不需原P4目录。浏览器只提交来源hash和固定项目用途，不能传入文件路径/执行器/模型/作者。已有images/audio/edit页面承担文件选择、人审、连续看片及调整。

`creator-tools-cli`读取owner-only配置并提供JSONL固定工具；当前Codex直接提案，复用persistent-control授权而不调用另一个模型。continue只自动更新同一目标的获授权后代，固定其余来源；Proposal限额沿Core同一事务/候选事实计数，无新队列或额度表。工程预置之后可持续调用这些工具和工作区动作，不手改数据库。

最终组合使用新隔离副本把短片/连载放入同一根和工作区，两共同工程成员独立Chrome配置；已有历史作者不改名或合并为新身份。原媒体/源库/私有备份均保留，真实截图/完整包不进入Git。共同后台的完整双作品备份在禁原共同根/P4/图片根的完全断网与仅loopback宿主恢复后继续；Chrome仍独立于宿主sandbox，页面CSP保持self/blob。专业时间线、远程认证、真人体验与新供应商调用不在这个接缝里。

## UX-01 统一位置与只读总览

[workspace-navigation.mjs](../src/workspace-navigation.mjs)在既有受信工作区会话内提供固定 `/api/navigation` 聚合，消费现有Core查询，返回作品/成员/工作线、Episode、对象类型与准确Revision元数据、已保存入口、待审候选和异常执行记录。不增加schema、写命令、授权或任务状态；各项是读取时观察，不宣称多个独立查询构成同一事务快照。媒体按原登记路由，其他工作线登记的媒体不混入普通剧本。

[navigation-state.js](../web/navigation-state.js)负责位置解析与编码，[navigation.js](../web/navigation.js)在 `/overview` 和原七个页面显示同一作品、成员、范围与对象位置。显式URL优先；缺省位置可读取按成员隔离的本机标识偏好，首次无可靠位置则显示作品选择。跨页链接继承准确作品与范围，并按页面记住对象/版本；错误位置保留原URL并解释，不改选第一部作品或最新版本。后台刷新只更新总览元数据，不重新加载编辑正文。普通剧本与类型登记对象进入各自原能力页面。

各页面适配器继续管理自己的草稿、显式保存及原请求重试。共享导航等待可确认的草稿保存，或阻断仍未确认的请求/表单；关闭标签使用浏览器离开提示。可信重新进入沿原宿主一次性链接：首次到期加载走完整初始化，已打开页面保留缓冲及原commandId。位置偏好不含正文/凭据，不是作品事实；EditPlan原标签暂存仍按原合同绑定成员/作品/准确来源。无远程认证、自动续期、新执行器或内部聊天。


## UX-02a 准确镜头与声音投影

[workspace-av-browse.mjs](../src/workspace-av-browse.mjs)经既有workspaceAV固定路由只读聚合；浏览器不能传入branch、执行器、路径或成员。素材来自原生成/本地接收/复用登记与editMaterials字节核验，人审状态按原reviewHistory事件序列；准确方案版本的归属与旧版本素材分开。多个Core读取是观察，未宣称跨查询的事务快照；没有schema、存储、锁、lease、备份或第二事实源。

[av-browser.js](../web/av-browser.js)将保存方案阅读与显式编辑分开，镜头列表/详情及独立声音同页；[source-range.js](../web/source-range.js)处理Unicode码点高亮和正文划选，写入仍经过原Core验证。共享位置增加方案内shot/cue、原文start/end、准确素材需求/看片准备及同作品`from`返回定位；参数只识别位置，不授予访问或执行权。返回限固定`/av`本机路径，拒绝外域、跨作品、嵌套返回和无效参数。故事/原媒体/看片页面仅适配准确定位与返回；已有能力和播放器保持。

AV标签缓冲沿原明确Revision及CAS基线保留正文/表单/原请求；后台总览轮询不重载正文。导航保留工程和权限关键事实，其余原编辑/来源创建/身份版本/委派表单按需展开。浏览聚合是UX-02b可复用的准确需求与来源接缝，未提供新的统一比较、人审确认或批量采用。

## UX-02b 统一素材观察与可信审阅

[workspace-materials.mjs](../src/workspace-materials.mjs)在既有受信工作区提供固定material-state/bytes/review-result路由，从原生成/本地/复用登记与editMaterials、reviewHistory、EditPlan读取。候选保持原对象/修订身份，独立采用不合并；准确方案、需求、目标及媒介决定关联，旧版本单列。原codec/原字节能力核验，单候选异常不猜测替代。多个Core查询是观察，不宣称整体事务快照；不增加schema或第二事实源。

[materials.js](../web/materials.js)与[/materials](../web/materials.html)复用UX-01壳和来源返回，按准确位置保留两个比较槽；同源Blob预览与原review/confirm消费原成员动作许可。review仅加可选commandId，原可信快照、批准签发和采用事务不变；review-result只在原事件的decisionId及当前成员/Branch/对象/Revision均匹配时返回是否落账，不发凭据或新命令。失联暂存原意图，核对后未落账必须重新看过与确认，不盲目重放旧批准。

意见/请求仅在本标签按成员/作品/准确位置暂存，确认码和凭据不保存；前端导航守卫保留未确认输入，原会话到期/重入停止媒体并恢复缓冲。返修到原接收或固定mock生产目标，上游修订到原准确方案，EditPlan来源仍固定。无需引入新事务、provider、播放时钟、远端权限或任务中心；验收按本包人审并发/失联及直接P3/P4/P5a回归选择。

## 架构解耦审计与重构设计

**评审结论：保留当前权威领域内核，优先建立独立于页面的应用服务合同，再定点调整修订校验、媒体分派和存储装配。前端整体替换可行；当前还没有覆盖全部能力、统一身份语义且承诺兼容的应用 API。无需全仓重写，也无需微服务。** 本节是独立审计和待评审设计，不是已实施架构或施工授权。取舍理由集中在[A23](DECISIONS.md#a23-应用边界优先的架构解耦建议)，分包/gate集中在[AR路线](delivery.md#架构解耦待评审施工路线)。Astra完整交互原型只提供体验参考，不预设框架、组件、路由或状态实现必须移植。

### 审计依据与证据强度

基线为 `7393acf975c4c1ed587339fdc62ca2d14f31973c` 的干净工作树；读取PROJECT、CURRENT、DECISIONS及当前合同后，以源码校正判断。原Alpha、UX-01/02a/02b验收有各自散列和范围；不将它们改名为本轮全仓复验。现行事实是schema v18、原生ES模块、固定Node v22.23.2、每项目SQLite与内容库；上文“目标模块”图中的通用资产目录、完整MCP和任务DAG不能视为全部已经实现。

证据入口：

| 编号 | 本轮证据 | 能证明什么及限制 |
|---|---|---|
| S1 | [源码/接口导航清单](evidence/architecture-decoupling/source-inventory.json)，[生成器](evidence/architecture-decoupling/inventory.mjs) | 74个src模块、269条静态本地导入边；Core直接组合23个本地模块。记录逐文件hash、导出、路由字面量和唯一9模块强连通分量。静态字面量不是完整接口规范，依赖数量和环本身不构成缺陷 |
| B1 | [47项既有行为测试](evidence/architecture-decoupling/behavior-01/results.json)，[原输出](evidence/architecture-decoupling/behavior-01/behavior.stdout.txt) | 9个相关测试文件，47通过、0失败/跳过；覆盖项目隔离、事务/重放、不可变修订、人审、候选、当前creator工具和工作区投影。包含既有五类核心行为，但未另跑整套历史压力或全npm test |
| F1 | [独立客户端探针](evidence/architecture-decoupling/replacement.mjs)，[客户端](evidence/architecture-decoupling/client.js)，[最终结果](evidence/architecture-decoupling/acceptance/results.json)，[HTTP路径记录](evidence/architecture-decoupling/acceptance/http-trace.json) | 真实Chrome与临时合成短片/连载，独立视图消费原HTTP；原页面控制器均未加载，只复用可分离的EditPlayer。13组观察验证当前前端替换接缝，不证明新目标架构已实施、真人创作质量或长篇性能 |
| F2 | [短片截图](evidence/architecture-decoupling/acceptance/replacement-0.png)、[连载截图](evidence/architecture-decoupling/acceptance/replacement-1.png) | 展示独立视图及原后台返回的保存/采用身份；播放事件及各作品独立声音电平断言以F1结果为准。这是审计界面，不是正式UX方案 |

F1在同源空白错误页中通过CDP装入独立视图，避免修改产品静态资源白名单；请求仍经过原Host/Origin、cookie、成员、动作许可及Core。没有代理改写鉴权，没有直接给浏览器DB/Core/成员token或批准token。生产部署新前端时仍需将新静态资源接入受信宿主，这是传输装配工作，不能由本探针冒称已经交付。

失败记录保留：[首次外层沙箱拒绝loopback](evidence/architecture-decoupling/attempt-01/results.json)；[第二次探针错误期待](evidence/architecture-decoupling/attempt-02/results.json)在接管请求材料未匹配准确起点时，先收到`REDELEGATION_START_REQUIRED`，未到期待的控制守卫。改的是探针，未改产品。[第三次完整通过](evidence/architecture-decoupling/attempt-03/results.json)后，最终版本进一步独立清空两作品播放采样并刷新截图状态。B1运行期间2819份受保护文件不变；最终F1保护2818份实现、测试、业务合同及历史证据，排除本轮要更新的证据导航索引。未操作真实作品、旧数据库或供体，未调用真实模型/媒体、迁移资产或操作Git历史。

[治理原输出](evidence/architecture-decoupling/governance-01.json)的本地链接无错误，但总命令exit 1：供体根`.DS_Store`的hash/mtime与旧基线不同，且根下`duanjugenenterprisev2.3.5.4.zip`、`编剧工作台v1.8.8.zip`存在于现场而不在历史清单。本轮不改供体或重写基线，完整供体保全不记PASS；这与主仓实现/历史结果未改及本轮行为验证分别判断。

### 当前架构事实图

以下箭头表示实际调用/依赖，虚线表示必要的交叉校验；不是上文目标模块名的复述。

```mermaid
flowchart TB
  UI[web 原页面或替换客户端] --> HTTP[workspace HTTP 会话 同源 人审握手]
  HTTP --> APP[workspace-* 用例与读取投影]
  APP --> CORE[Core 命令 查询 可信能力 事务 分派]
  CLI[creator-tools-cli 固定私有绑定] --> CT[creatorTools 受限提案与继续]
  CT --> CORE
  JSON[普通工程 JSON CLI] --> CORE
  CORE --> REV[revisions review drafts collaboration]
  CORE --> DOM[creation shots audiovisual media video audio edit-plan reuse]
  CORE --> EXEC[context candidates control execution execution-control]
  REV -. 类型登记校验 .-> DOM
  DOM -. 准确修订与采用状态 .-> REV
  APP --> HOST[应用内 tick 与受信 runner]
  HOST --> CORE
  HOST --> AD[Codex 或媒体 adapter 固定 fake 接缝]
  AD --> HOST
  REV --> DB[(同一项目 SQLite 与内容库)]
  DOM --> DB
  EXEC --> DB
  BACK[独立 backup 工程入口] --> DB
```

图中DB连接由Core创建并传入领域函数；领域函数直接使用同一连接SQL，不各自提交。backup另开受控连接做冻结/重建。fake provider的独立SQLite记录模拟供应商受理，不能作为作品任务/采用事实；它是合成执行外部系统的测试账本，不应误判为已建立第二作品库。

| 边界 | 当前公开能力与源码定位 | 事实判断 |
|---|---|---|
| Core/存储装配 | [core](../src/core.mjs#L155) `#open/#execute/#query`；会话、人审、human edit、controlHost、controlledExecutionHost、agentTools、私有字节接收 | 同一项目事务、身份核验、幂等收据/事件及能力入口已有实质边界。Core也承担schema链、领域分派、creator额度SQL及workspaceDocument聚合，职责已超出公共内核 |
| 修订与可信审阅 | [revisions](../src/revisions.mjs#L117)、[review](../src/review.mjs)、[drafts](../src/drafts.mjs)、[collaboration](../src/collaboration.mjs) | head/preview/Selection、工作草稿、稳定Revision、批准及采用分别维护；冲突正文与收据原子保全。此分工应保留 |
| 创作与视听领域 | [creation](../src/creation.mjs)、[shots](../src/shots.mjs)、[audiovisual](../src/audiovisual.mjs) | Document/可选Episode、准确剧本码点来源、登记AV方案与严格正文/引用校验已独立；无需照目标名再建一层同义模型 |
| 媒体与编辑 | [media](../src/media.mjs#L51)、[video](../src/video.mjs)、[audio](../src/audio.mjs)、[local-images](../src/local-images.mjs)、[local-audio](../src/local-audio.mjs)、[media-reuse](../src/media-reuse.mjs)、[edit-plan](../src/edit-plan.mjs) | 生成、导入、复用来源不混淆；计划与媒体沿Revision/Selection。media同时是图片域和跨模态入口，是需要调整的历史接缝 |
| 执行与控制 | [control](../src/control.mjs)、[execution](../src/execution.mjs)、[execution-control](../src/execution-control.mjs)、[controlled-runner](../src/controlled-runner.mjs) | 持久委派/授权/占额/Attempt/观察与接收统一；runner持Core及lease，executor只获准确输入/回调，拆层已有价值 |
| 页面应用适配 | [workspace](../src/workspace.mjs#L78)、[workspace-agent](../src/workspace-agent.mjs)、[workspace-av](../src/workspace-av.mjs)、[workspace-images](../src/workspace-images.mjs)及video/audio/edit/reuse适配 | 有固定JSON路由和服务端规则，前端并未直接持久作品；但`.api(path,p,e)`混合传输、用例、策略、展示文字及调度生命周期，尚非稳定通用应用服务 |
| 只读投影 | [workspace-navigation](../src/workspace-navigation.mjs)、[workspace-av-browse](../src/workspace-av-browse.mjs)、[workspace-materials](../src/workspace-materials.mjs) | 可注入只含query的对象，不必依赖Core类；不写事实。但返回页面path、中文状态、重复媒体登记聚合；多次Core读取不是全局一致快照 |
| 外部主控 | [creator-tools-cli](../src/creator-tools-cli.mjs)、[creatorTools](../src/creator-tools.mjs) | 固定readContext/submitCandidate/candidateResult/status/mediaStatus/continue；工具权限明显窄于人类应用。CLI自行`new Core(root)`，不通过正在运行的workspace HTTP |
| 内容与备份 | [content-store](../src/content-store.mjs)、[backup](../src/backup.mjs#L307) | 不可变hash字节、同步/原子落盘、逻辑备份及去凭据闭包已有独立职责；数据库连接到blob根的WeakMap绑定是内部隐式依赖，不是客户端可用存储接口 |

**唯一权威数据不等于已经只有一个进程入口。** 目前workspace、creator工具、工程CLI及backup可以分别打开同一项目库，靠同一Core合同/SQLite锁协调；已有多进程验证支持这种本机模式。目标中的“同一后台”目前在事实和命令内核层成立，在统一驻留应用服务/传输层尚未完全成立。不能直接把全Core暴露为HTTP/MCP来补此缺口。

五条关键调用路径可逐步复核：

1. 人工保存：`web → /api/save → entry/scope/allow(edit) → executeHumanRevision → #execute`，事务内先核成员及指纹再查收据，随后`executeRevision → typed guards → writeContent → revisions/head → receipt/event → COMMIT`。[HTTP构造](../src/workspace.mjs#L164)、[事务](../src/core.mjs#L433)、[修订](../src/revisions.mjs#L136)。`/api/draft`只写草稿，`/api/save-version`显式建Revision。
2. 人审：`/api/review → confirmReview → prepareReview`冻结视图，异步等待时释放DB锁；`/api/confirm`按连接绑定回答，`grantReview`再验视图，`execute → consumeGrant → reviewView → decision/selection`在写事务完成。批准不移动采用。[握手](../src/workspace.mjs#L173)、[冻结](../src/core.mjs#L334)、[守卫](../src/revisions.mjs#L117)。浏览器回传的是挑战答案，批准token始终在宿主。
3. Agent候选：`creatorTools → agentTools → authorizeAgent/authorizePersistentAgent → executeCandidate → executeRevision`；受控执行另经`execution-control`的dispatch在**同一事务**建立子快照/候选收据。不能把内部分派改成多个独立HTTP提交。[工具](../src/creator-tools.mjs)、[子分派](../src/core.mjs#L516)、[候选](../src/candidates.mjs)。
4. 媒体：工作区显式委派/授权→`mediaRunner.prepareRun`→原Run/WorkItem→`runControlledStep`→原子领取/提交意图→adapter→持久观察→接收；`media`按登记分流，`media-reception`核remote身份/原字节，再经同一候选链。unknown、取消及late不能由页面状态替代。[共用准备](../src/media-runner.mjs)、[收存](../src/media-reception.mjs)、[受控运行](../src/controlled-runner.mjs)。
5. 看片：`/api/edit-playback → queryEdit/playback`返回准确EditPlan、固定素材与诊断，`/api/edit-bytes`再次核计划及素材范围；独立播放器只按时基消费字节，不写Selection。[应用适配](../src/workspace-edit.mjs)、[计划读取](../src/edit-plan.mjs#L105)、[播放器](../web/edit-player.js)。

### 耦合、传播路径与改造判断

本表区分已观察到的结构问题和未被证实的后果；没有将导入环解释成已发生的运行故障。

| 问题 | 可核实传播路径/影响 | 判断与处理 |
|---|---|---|
| C1 应用用例寄居在HTTP宿主 | 改人工保存/人审需碰workspace内部api及pending/session闭包；换页面路由会碰资源白名单。creator CLI又为一个私有文件读取函数导入workspace全组合 | **现在优先改。** 提取成员应用服务及可信配置读取；HTTP保留同源/解析/凭据连接。不是前端换框架必然要求改DB，而是当前复用用例必须依赖页面适配器 |
| C2 通用Revision反向依赖上层类型 | revisions直接import六组领域守卫；media/audio/edit/local/reuse又读取state/inputStatus。S1的9模块环由这些实际调用形成；新typed内容需同时检查通用创建、人审、候选冲突前校验和备份 | **值得定点改。** 将修订读取原语与写服务分开，装配受信类型策略。业务上必须校验准确类型，问题是策略装配方向及接入遗漏风险；目前没有证明发生ESM初始化故障 |
| C3 图片域充当媒体总入口 | execution/candidates/execution-control依赖media；media的validateMediaBinding/Revision/Review、mediaSubmission、receiveMedia再委托video/audio | **值得改。** 新模态不应改图片实现。独立固定媒体分派/端口，保留各模态合同与共用media-reception；不合并来源事实或另造Asset库 |
| C4 页面投影重复解释素材关系 | av-browse和materials各枚举生成/本地/复用目标，按计划/需求/目标/媒介关联并读reviewHistory/editMaterials；navigation和EditPlan也解析相关登记 | **按现行素材语义切片兑现。** 领域归属、共享读取与有限静态装配共同收敛，实际替换消费者，不只抽helper；准确引用与两个目标的独立Selection保留。F1原13次Core query只证明接缝，未证明性能瓶颈；最迟节点与gate见delivery MAT-01～05 |
| C5 HTTP组件持有worker生命周期和固定策略 | startWorkspace构造image/video/audio/av/agent适配器即启动tick；workspaceImages通过公开core.root创建fake provider。AV还内置prompt、一次调用额度与Codex/fake选择 | **拆宿主装配。** 查询/应用服务构造应无派发副作用；bootstrap显式注入executor及启动worker。保留权限、提交占额、lease等在原事务中，UI不能配置任意provider |
| C6 Core聚合过多不同层职责 | 原审计#open保存v1～18迁移链；validate/execute/query多处分派；creatorBudget与creatorDirect写路径直接计候选；workspaceDocument在Core拼UI读模型 | **分层迁移，不建万能注册中心。** 保留事务协调及兼容门面；读模型随AR-02a/相关编剧合同、类型/领域策略随AR-03、全版本存储装配随AR-04；计次仍在同一事务。简单rename/createObject不要求注册。施工版本范围含当前v20及新增事实 |
| C7 schema/备份知识分散 | Core构造迁移串，backup.sqlFor又构造版本串，并维护各域关系/内容检查；一种新登记须更新多处 | **可靠性收益明确，后于应用边界单独施工。** 提取固定有序schema目录；备份仍独立校验精确schema、全部事实和字节。共享DDL不能代替独立恢复oracle |
| C8 执行通用层知道特定供应商 | controlled-runner与media-runner导入bailianEvent；audio/video内按Qwen/Cosy/Wan配置和封装分支验证 | 事件规范化可在受信adapter边界收敛；媒体域仍须核验已登记provenance和可逆派生。**按下一次provider变化再抽特有校验**，不现在建通用插件市场或删旧WAV完成证据 |

跨领域但应保留的协作包括：Shot固定剧本Revision；AV引用人物/地点/VoiceProfile；媒体冻结准确AV需求与采用前提；EditPlan固定准确媒体与采样/帧；批准核输入、可读字节及预期采用版本；接收与候选/收据/事件同事务；备份覆盖所有保留历史和字节。这些关系不能为了消除导入箭头改成最终一致、模型承诺或多个数据库。

不建议重写的模块：contracts的基础校验/规范化/hash，content-store的落盘与路径机制，legacy-parser的显式文字兼容，shots/audiovisual的业务规则，review的可信快照/一次性消费，context/candidates/control/execution的既有持久语义，codec的真实解码，以及可独立使用的EditPlayer/edit-compose/edit-adjust。后几者可以随着UX替换表现层；其存在不构成必须继承原页面或框架的理由。`edit-compose/adjust`只是提案算术，最终Core复核，前端复用它们不产生第二事实源。

### 推荐目标边界

仍为一个本机模块化单体和一套项目事实。目录名仅为职责示意，保留原ES模块即可；本次不决定TypeScript迁移、UI框架、打包或远程部署。

```mermaid
flowchart TB
  FE[任意正式前端] --> TR[本机 HTTP 传输]
  CX[Codex 固定工具 CLI 或未来桥接] --> TA[受限工具传输]
  TR --> MA[成员应用服务与查询合同]
  TA --> AA[Agent 应用服务与限权合同]
  BOOT[受信 bootstrap 身份 配置 固定装配] --> MA
  BOOT --> AA
  BOOT --> WORK[受信 worker 与执行 adapter]
  MA --> USE[创作 AV 媒体 编辑 控制用例]
  AA --> USE
  WORK --> USE
  USE --> REV[修订与人审公共能力]
  USE --> DOM[领域规则与固定类型策略]
  USE --> UOW[项目事务执行器]
  REV --> UOW
  DOM --> UOW
  UOW --> STORE[(同一 SQLite 内容库 与有序schema)]
  BACK[备份协调与独立闭包验证] --> STORE
```

具体责任：

- **前端**：呈现、输入、提案算术、未确认缓冲、位置与播放。显示保存/批准/采用的独立结果；不判当前授权、不计算正式采用、不将本地缓存转成候选库。实现与框架可整体替换。
- **传输层**：HTTP/JSONL解析、版本协商、错误映射、同源/体积限制、受信连接到调用上下文；只分派白名单用例。原URL作兼容适配，不把`api(path,...)`向领域层传递。静态资源与页面路由由宿主/前端装配。
- **应用服务**：用作品语义定义读取、保存、比较、委派、明确执行、人审和播放；固定Project/Branch/成员能力来自受信上下文。编排已有领域命令，声明哪些是一笔事务、哪些有持久中间结果。请求和响应可供不同UI/测试实现使用；不把中文提示、页面path或模态选择器当权威字段。
- **Core**：对外可保留兼容facade；内部保留项目定位/归属、命令规范化与指纹、认证先于重放、事务执行、公共收据/事件、错误及内容边界协调。身份、修订、人审是明确公共模块，不必全部藏在Core类中。Core不再亲自实现媒体策略、creator额度SQL、页面读取投影或定时调度。
- **领域能力**：自治维护自身规则和SQL，调用显式RevisionRead/RevisionWrite、MediaRead或ControlPolicy端口。事务内协作用同一`tx`，不能经外层Core再次开连接/提交。无需给每张表制造repository；端口只在已证实的跨域接缝建立。
- **执行器**：受信runner持有调度能力、Core内部接口与lease；模型/provider只得到准确输入和受限事件/产物回调。provider事件先白名单规范化再入原execution事件；不能回传任意函数或自行写Selection。worker的进程数量/驻留方式是宿主选择，不是新增队列。
- **存储和恢复**：固定版本迁移目录、事务连接与内容访问能力只在内部。备份仍是受信管理能力；格式/凭据排除/恢复到新根不改变。模型与浏览器不能获取根路径、原始连接或backup管理入口。

采用**静态显式组合为主、必要的类型策略注入为辅**。启动代码按已知模块装配依赖，重复命令名、缺失typed守卫或已知schema缺恢复校验时启动/验证失败。可保留有限switch或固定表；不要求所有调用经过通用服务定位器。类型登记依据同库不可变登记，不依据传入JSON自报schema。初次重构保持所有匹配守卫及执行顺序，覆盖普通写入、草稿留存、导入、Agent成功/冲突、媒体接收、人审和恢复；不能把未注册策略默默按普通text处理。

一个用例只能由一个事务协调者提交。现有`execution-control → child dispatch → candidate/context → receipt`仍是一笔事务；observe与receive两笔持久事务、异步人审不持写锁的边界也必须原样保留。依赖注入改变代码可见性，不改变这些原子性边界。

### 应用合同与前端替换覆盖

下表的“目标应用名”是设计建议，不宣称这些方法已存在。现有严格payload、错误、大小限制、准确ID和CAS条件继续有效；业务合同仍以domain为准。

| 创作能力 | 已有可用接缝 | 需要调整与目标应用名 |
|---|---|---|
| 创建作品/集/文档 | Core的createProject/createBranch/createEpisode/createDocument及工程CLI；workspace只能列私有配置中的作品 | **浏览器缺入口。** `ProjectProvisioning.initialize`由宿主操作员能力调用，明确身份配置和作品接入；不能从已有edit许可推导建项目/签发会话权。`Creation.createDocument`另按可信项目许可开放 |
| 剧本写作、留存、历史/分叉 | /api/documents、document、save、draft、save-version、direction；workspaceDocument含准确历史及成员草稿 | 提取`Writing.readDocument/saveDraft/retainVersion/forkFromRevision`。保留服务端作者、原inputs、expectedHead/expectedDraftVersion和冲突正文；不要求新UI复制这些规则 |
| 分镜、AV与文字材料 | /api/av-shot、av-create/save/reference、av-browse；Core严格Shot/AV验证 | `Planning.createShot/saveProposal/readPlan`；让新UI只提交准确来源/提案。scope和类型登记留后台，模型结构化输出也进同一守卫 |
| 图片/视频/声音 | image/video/audio的固定state/create/delegate/authorize/start/bytes；图片/非人声显式import及reuse | `Media.createTargets/receiveLocal/readCandidates/readBytes`与`Production.delegate/authorize/start/reconcile`分开。provider配置只由受信宿主解析；local/reuse/generated的provenance不扁平化。当前浏览器生产为fake，真实adapter不是HTTP任选供应商 |
| 比较、人审、采用/回退 | material-state/bytes、review/confirm、material-review-result；每个对象有独立Selection | `Review.prepare/answer/outcome`与`Materials.compare`；将读落账结果推广到准确审阅对象，仍查原事件/decisions而不另存流程。不同UI复用同一可信握手，不让Agent调用 |
| Agent委派与连续创作 | agent-control/start/state/recover；受信creatorTools固定六工具；AV独立单次路径 | `AgentControl`与限权`Creator`合同共用领域服务。共享后台不等于共享全部权限；当前Codex外部提案不强制套一个虚构Run或再调一次模型 |
| 连续看片/调整/重开 | edit-state/materials/create/save/playback/bytes、EditPlayer及纯提案算术 | `Editing.savePlan/readPlayback/readMedia`；返回准确Revision/时基/诊断，播放器可复用或替换，既存EditPlan不自动改用最新素材 |

建议按能力发布有版本的应用DTO/错误合同，例如`workbench.application/v1`；不新建一套领域状态枚举。新客户端通过同源client adapter调用具名方法，旧`/api/*`继续兼容。首轮定义以下稳定信息：

| 合同面 | 必须固定的内容 |
|---|---|
| 可信调用上下文 | 宿主派生member/tool身份、允许项目及工作线、动作能力；外部请求不能自报actor、session、root、SQL、executor或lease |
| 准确目标 | Project/Object/Revision及需要时的Branch/Episode/PlanRevision/Requirement/Shot或Cue；名字仅展示，缺目标返回明确错误 |
| 命令 | 调用方保留commandId和原payload；expectedHead、expectedDraftVersion、expectedSelection或控制version按用例独立传递，不能统称一个version |
| 结果/错误 | 保留领域稳定code与恢复信息（currentHead、recoveryId、缺失/过时明细）；区分冲突已保全、确定拒绝、连接丢响应、未知远端结果；中文由展示层选择 |
| 读取 | 返回原事实ID及来源，标明事务快照或多次观察；投影DTO引用逻辑目标，不携`/images`等页面路由。人审快照和最终写入必须重新核验，普通总览无需为原子视图长期锁住解码 |
| 字节 | 根据准确、已授权媒体引用获取，禁止磁盘路径和远端URL；先保留现有base64合同，二进制/Range仅在真实体量证明必要时加版本，原hash/范围校验不变 |
| 兼容 | 加性字段明确可忽略，未知写字段仍拒绝；改变行为/含义须新版本或显式适配。旧命令指纹、收据和事件不追溯重新序列化；兼容期两种前端调用同一实现 |

代表性保存时序是：新UI读取`DocumentView`→保留准确head和commandId提交文本→服务从旧Revision提取inputs并验证成员/CAS→返回新Revision→UI再明确准备批准/采用。客户端不重新实现输入继承、冲突保全或审批规则。跨前端只读核对丢响应命令，已提交不能因换UI而产生第二修订；未提交的人审必须重新呈现和确认。

F1实际在两种作品上验证了上述保存、幂等/错指纹、冲突全文、草稿与版本分离、历史分叉、批准与采用分离、准确Unicode来源建镜头；读取PNG/MP4/WAV及hash、显式接收第二个PNG候选并保留旧采用；复用播放器连续两个视频和两段声音；两轮原持久mock候选、接管后阻断、只读成员拒绝和服务/客户端重开。脚本从独立Core重新读取同一Revision与Selection，证明结果回到了同一权威库，而非客户端内存。

证据边界同样明确：作品/初始领域材料由原受信fixture预置；`/api/create-project`实际返回NOT_FOUND。视频/人声生产材料来自本机fake执行，F1经新客户端读取/播放，没有另测新客户端发起这两类生产；其路由判断来自源码和既有接口合同。真实剧本创作使用的身份/修订合同已验证，但本轮不调用真实模型或评价内容质量。B1的creator工具测试补足同库提案、后代继续、控制阻断及无采用权，不是完整桌面桥接实测。

**UX模拟环境**：前端只依赖应用端口，启动时明确选mock adapter或real adapter；mock用独立命名空间及完全合成数据，不持真实会话/凭据、不连接真实host，也不把模拟批准/采用/执行成功导入正式库。两者共享请求/响应schema、错误和场景契约测试；真实授权、并发、来源、事务/恢复仍由real测试证明。切换环境须清掉不属于目标环境的缓存与未确认请求，禁止拿mock commandId/Revision续写真实作品。若需将设计文字作为真实创作输入，必须由人显式提交成新的普通提案。此处是待实施合同，不冒称现有mock provider等于已完成前端mock adapter。

### 可靠性迁移与收口策略

优先做**无schema变化的结构重构**。保留旧Core及HTTP兼容入口，通过同一应用/领域实现服务；不得为比较新旧架构在同一真实项目双写，也不得在正式库做回滚演示。用临时合成副本或另获授权的只读备份，在新目录执行迁移/恢复验证；不覆盖原始包和已保存证据。

| 必须保全 | 验证办法与现有定位 | 改造时的升级依据 |
|---|---|---|
| 项目/成员/权限 | 原core、workspace、session-reentry及creator-tools测试；新/旧UI互换、跨项目/成员/只读/伪造字段拒绝，工具仍不能签发或采用 | AR-01/02必须做HTTP与应用直调的同一权限场景，应用层不能信任调用方伪造Context |
| 不可变历史与准确来源 | 旧所有Revision/inputs/parents/作者/Selection/决定与blob逐项相同；shots/AV/typed媒体/编辑计划的错误来源、Unicode、旧组织和损坏字节均拒绝 | typed策略调整后普通createRevision、草稿、导入、Agent成功/冲突、接收和人审各有绕过负例；漏装策略必须检出 |
| 人审与冲突 | prepare→等待期间并发修改→grant/consume复核；批准/采用分开、拒用后重批、旧token/跨成员、丢confirm响应只读核对、冲突全文持久化 | 不能把确认移到前端条件判断；重入改新凭据但重放身份仍按actor绑定 |
| 事务、幂等及调度 | 原core/review-storage/candidates/execution/control故障测试；八进程同键、两写者CAS、双worker、控制介入先后、提交后SIGKILL、观察后接收失败、unknown占额及late | 子分派、认证/重放顺序、共享事务和worker装配受影响时跑完整相关gate，不能仅mock领域函数返回PASS |
| v1～v18历史/升级 | 固定DDL/trigger金样、各已支持版本的填充fixture；同库四进程首次升级、每步DDL及收据/事件失败；原有事实和字节不被回填新意义 | 抽schema/打开连接是可靠性核心改动。备份继续支持旧schema并严格拒绝未知结构，不让共享目录把校验退化为自证 |
| 备份/恢复 | 原包→新目录；禁原根完全断网、仅localhost恢复后继续；全表规范化hash/全部blob、未引用/pending、来源档案和旧凭据失效逐项验证 | 新备份器读旧包、新包用独立oracle验证；原数据/schema未变时再验证旧实现能读新包。版本变化不得承诺旧程序可回读 |
| 真实接缝证据 | 对照原真实记录逐文件绑定，区分仅传输/展示变化与实际绑定文件变化 | 绑定变化则按原资格gate补新的获授权联调；不能改hash清单、放松验收或拿旧PASS充当前。无当前真实许可时只完成本地部分，相关资格明确pending |

旧、新适配器差分用同一操作序列在**两个临时副本**执行：已有事实/字节严格相同，新增随机ID建立一一对应后比较父链、对象/项目归属、事件次序、状态与错误，不能通过删除来源、作者、版本或采用字段来“归一化”差异。禁止在真实库影子执行写命令。每包保存运行前后源码hash、命令/退出码、失败记录及目标环境；新测试要能通过故障注入或变异检出关键守卫缺失。

应用层提取可用小范围行为与Chrome组合验收；触及全体Revision守卫、迁移目录或事务分派则扩大到对应完整跨域组合。具体必须命令与各包收口门槛在[AR路线](delivery.md#架构解耦待评审施工路线)，原P0/P1/P2及媒体gate不降低。本轮是审计，未重跑这些迁移压力/隔离恢复，未来可靠性由该矩阵验证，不能从本轮47项测试推导全体保证已重新成立。

### 改造优先级与结束条件

以下保留A23原审计推荐顺序与结束条件；“首包AR-01”是当时结论，不是现在的新任务。现行依赖、素材规则交付节点及编剧/制作汇合以[校准后的施工承接](delivery.md#校准后的连续创作施工承接)为准，原历史事实图、测试和真实记录不改写。

现在值得投入的是AR-01应用边界、随后AR-02现有能力覆盖及主控/宿主分工，再处理AR-03有实际接入传播的typed/媒体方向和AR-04存储装配。前端UX可以在AR-01的合同及隔离mock上推进，不必等待所有内部重构；每次扩到新能力必须先有真实端口及契约验证。Core内部改造不得以“以后会补应用合同”为由无限延期最有价值的边界。

分页/查询成本、二进制流、长篇批次、界面框架、播放表现及更丰富项目初始化流程随真实创作证据再调。provider特有校验在新增/修改provider时按C8抽取；没有证据要求现在建设微服务、事件总线、全局service locator、动态插件加载、通用ORM/repository层、第二资产库、第二审批/任务系统、通用多模型路由、事件溯源重写或全仓TypeScript迁移。

设计收口标准是：每项现有能力的真实入口/缺口可定位；每个推荐改动有具体传播路径和可观察gate；旧/新前端可共享受限应用合同；领域协作仍在原事实及事务边界内；未验证结论有明确后续证据。本次至此停在设计评审，推荐首个独立施工包为**AR-01：成员应用服务与可替换写作/人审闭环**，没有自动开始该包。

## AR-01真实写作接入增量设计

本节承接A23；[delivery](delivery.md#ar-01与真实codex写作的合并goal)保存唯一分段与验收合同。设计基线`0fa6ba0`及只读调查保留在[研究记录](evidence/architecture-decoupling/writing-design-01/research.json)。当前实施取舍如下，后面的设计基线表仍是施工前事实；是否完成只看CURRENT与各阶段有效证据。

### 当前写作装配

- `workspace-policy`负责私有配置校验，脱离HTTP装配；`workspace-application`提供版本化Writing/Review/WorkspaceRead及可信Context。原HTTP URL和新`/api/v1`都转到该服务，材料审阅的outcome也使用同一决定核对。构造服务不启动worker，不开第二数据库。
- `project-provisioning`仅给本机操作员。创建意图先以稳定请求指纹保留，再幂等执行原项目/工作线/可选Episode/真实想法Revision/空目标命令，最后登记私有接入配置。文件原子发布、fsync和逐步重放处理跨库中断；不删除半完成事实，也不把作品状态藏在配置里。
- `writer-launcher`通过仅当前OS用户可访问的Unix socket启动、重新进入或停止`writer-host`。宿主监听loopback并保持同一端口，重新进入只在原成员上换可信会话；浏览器没有签发接口。`workspace-data`保存长期作品和私有配置，`tmp/ar01`保存工程运行物。
- 独立前端`writing.html`/`writing.js`只依赖`writing-api.js`的版本化接口，不导入旧控制器或Astra框架。浏览器本地只保留未确认输入、原请求和显示位置；所有已保存正文/版本/候选/人审从原Core读取。旧页面和媒体入口保留。
- `writing-service`把一次自然语言反馈、准确材料、head和稳定命令键落为原控制/授权/ContextSnapshot/Run。它不运行模型规划循环。`writing-runner`领取原P2 Attempt，在原提交屏障中启动真实CLI；`writing-configuration`从主/副账号的真实model/list发现选项并校验CLI能力；`writing-codex`按单次任务固定账号、二进制hash、模型和档位，忽略用户配置并在原OS隔离上仅允许窄MCP连接及CLI必需code-mode-host。
- 实际CLI执行MCP工具循环。`creator-bridge`为无状态Streamable HTTP传输，注入`controlledCreator.call`，无Core/路径/会话/人审参数。`controlledCreator`是同一宿主的Creator应用能力，先观察输出再调用原P2唯一接收器；稳定提交键由持久Attempt导出。四个工具是read_context、submit_candidate、candidate_result、status，换目标和下一轮绑定由成员端明确创建。MCP直候选与Attempt不会对同一正文双写。
- 空文档首稿沿明确项目默认合同及单次ProductionAuthorization，不造假起点；无head执行只允许单工作项。已有人工首稿但无合同则先建空规则基础合同，再以原delegate守卫从准确版本开始。历史人工分叉可编辑/留存，当前Codex入口只写配置主线，并在界面明确守卫。

实际采用受管exec是因为它能固定配置、观察CLI启动身份和保持隔离，同时由Codex原生工具循环产出；首轮无需新聊天内核或Desktop专用自动绑定。S0证实该CLI的MCP调用需要code-mode-host，故只为准确二进制开放执行/读取，未开放通用shell、其他插件或作品根读取。旧`codex-executor`和工程JSON creator入口保持兼容；它们不自动取得新写作权限。选择理由见[A24](DECISIONS.md#a24-真实写作采用原生工具循环与唯一受控接收)。

### 设计基线接缝与施工要求（历史）

| 实际代码/证据 | 可以直接复用 | 这次必须解决的缺口 |
|---|---|---|
| [workspace](../src/workspace.mjs)的`api/entry/allow`、`review/confirm`；[workspace-cli](../src/workspace-cli.mjs) | 成员同源连接、准确保存/草稿/版本/方向、异步可信人审、原成员重入 | 规则仍寄居HTTP闭包；私有配置要求非空projects，创建作品/写作文档没有普通入口；重入要求终端`r 成员序号`。提取服务并补可信启动器，不把这一工程操作当一天体验入口 |
| [creator-tools-cli](../src/creator-tools-cli.mjs)、[creator-tools](../src/creator-tools.mjs) | 六种受限操作及现行控制核验；当前Codex能直接提交，无需再生成一遍 | 自定义JSONL不是MCP，`openCreatorTools`另开Core；固定单目标配置须人工制作。桥须代理同一应用宿主，提供有限目标选择和可恢复准确绑定，不能把所有Core查询暴露出去 |
| [Core.creatorBudget/agentTools](../src/core.mjs)、[control](../src/control.mjs)、[candidates](../src/candidates.mjs) | 同事务候选、来源、冲突与幂等；当前授权/控制；每授权/目标/tool的候选次数及输出字节限制 | direct-creator次数不是模型调用次数/费用/全项目总额；executor来自宿主policy而非MCP对模型的认证。须单独证明实际客户端/模型绑定，不伪造推理账本 |
| `creatorTools.continue`及`candidateResult` | 同目标获许可后代可形成新ContextSnapshot，旧快照保留 | continue无请求键，用随机命令ID并只在内存换binding；candidateResult需要已知candidateId且受原binding限制。新增幂等继续/绑定恢复和成员只读落账核对，不能丢响应后盲目再生成或换head重发 |
| [workspace-agent](../src/workspace-agent.mjs) | 原P2控制、Run及介入/恢复机制 | 普通writing入口固定mock，不能通过配置名字假称真实。现有mock路径保留作测试，不改其历史来源身份 |
| [codex-executor](../src/codex-executor.mjs)、[codex-protocol](../src/codex-protocol.mjs)、[workspace-av](../src/workspace-av.mjs) | 已有隔离、JSONL/schema解析、真实单次执行及原P2持久接收 | 当前launch禁用工具/插件，ephemeral且`resume:false`；avCodex只作用AV计划。不是MCP主控或写作开关；不能直接去掉隔离/改prompt就宣称交付主线 |
| [creation](../src/creation.mjs)、[P2b合同](domain.md#p2b-受限工具与候选接收) | Document用途、可选Episode、`expectedHead:null`首候选 | 成员人工作品创建能力尚未暴露。首稿可只读真实意图Revision并写无head目标，没必要注入预写大纲/人物/剧本来制造可运行样例 |

当前CLI只读探测是`codex-cli 0.160.1`，帮助中有`mcp`、`exec`的`--json/--output-schema/--ignore-user-config`及app-server；帮助命令的PATH alias警告不等于模型不可用。它们仅证明命令表面，未验证当前账户、模型权限、Desktop绑定、工具隔离或实际调用。旧P2真实记录按旧版本保留，不重签当前客户端资格。

官方[MCP文档](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)提供本机STDIO及Streamable HTTP工具接入；据此推荐薄MCP传输，仍须本机实测。官方[非交互文档](https://learn.chatgpt.com/docs/non-interactive-mode)提供JSONL/schema和必需MCP失败退出能力；它与本仓主动禁工具的适配器不同。[App Server文档](https://learn.chatgpt.com/docs/app-server)提供thread/turn与流事件，但命令/部分传输和动态工具存在实验性边界。本Goal不前置app-server内嵌聊天，也不假定存在已经验证的Desktop深链/会话注入API。以上于2026-10-15核对，资格仍由选定版本的真实gate决定。

### 推荐装配与替代方案边界

```mermaid
flowchart LR
  L[可信本机启动器 固定成员与账户] --> U[可替换写作与人审前端]
  L --> C[实际Codex CLI 自然语言创作]
  U --> M[成员应用服务 Writing Review Creation Control]
  C --> T[薄MCP桥 绑定项目和获授权目标]
  T --> A[同一宿主的Creator应用服务]
  M --> K[原Core 领域事务与内容库]
  A --> K
  K --> U
  K --> T
```

首选受管CLI加MCP桥，Codex原Harness负责模型推理/工具循环，工作台负责确定性事实。STDIO桥只是转接同一本机宿主的私有连接，不自行`new Core(root)`、保存作品或启动第二队列；内部IPC类型由施工选择，凭据不进入工具参数/结果、浏览器或共享日志。每次工具操作由宿主重验当前控制和绑定，不靠MCP握手成功授予业务权。旧JSON CLI保留兼容工程入口，不作为创作者必须操作的界面。

默认由可信启动器一次配置已有账户/模型、启动宿主并打开工作台与受限Codex入口；之后用户按作品名进入。CLI具体采用原交互界面还是工具可用的受管`exec`交互适配，由S0以身份可观测、隔离和普通创作者操作证据决定，不同时建设两套产品。若使用exec，必须让实际Codex执行工具循环并可靠回送候选，提供自然语言输入/进度及继续入口；不复用旧禁工具单次解析器冒充同一能力，不自写模型规划循环，不再对已经收到的候选启动第二次模型生成。Desktop在同样绑定成立时可复用桥；无Desktop联调不声称支持它。

保留原受控单次executor作独立既有能力，不强制给外部当前Codex的每个候选伪造Run/Attempt。**由工作台发起**的创作模型提交必须复用P2 Run/WorkItem/Attempt、提交占额、unknown/late/取消和观察后接收，明确一个产物只有一个接收者；MCP直提案与Attempt接收不得对同一输出双写。A27新增无作品工具的纯讨论例外，按上方U2讨论装配与独立合同持久化，不扩展到候选或媒体。现有受控接收不能满足工具回调时序时，应先补该最小合同/事务测试，不另建任务系统或按模型的“成功”文本落账。若仅绑定已有Codex交互会话，则如实声明外部推理的提交/费用不受direct-creator提案次数硬限，界面停止只保证后续领域工具被阻断及可确认的本地连接停止。

### 必要应用接口与状态责任

方法名表示语义合同，不逐函数规定文件布局；DTO/错误仍沿原准确ID、CAS与commandId，未知写字段拒绝。首次合并只实现下列能力，原AR-01兼容要求不降低。

| 能力/调用者 | 最小输入输出及权限边界 |
|---|---|
| `WorkspaceRead` / 成员 | 列出获准作品、文档、方向、历史、准确候选/来源/冲突及当前采用；按可读标题显示，ID由适配器管理。模型只获其显式可读范围，不借列表读取全部私有草稿 |
| `ProjectProvisioning` / 本机操作员；`Creation` / 明确获准成员 | 作品名、可选集、文档名及用途；分配ID、初始化和接入可重放。创建作品不由旧edit许可推导，成员/会话签发仍留宿主；普通Agent只能对已授予的现存目标提案 |
| `Writing` / 成员 | 保存意图和返修要求、草稿/显式版本、准确历史分叉、读取/差异；原成员草稿不因模型候选出现而覆盖。保留现有expectedHead/expectedDraftVersion与冲突全文 |
| `Review` / 成员 | prepare/answer/outcome统一人审；展示准确全文/输入/差异/expectedSelection及current或明确retain。confirm异步不占写锁，凭据只在宿主。聊天同意、模型点评和MCP approval不等于作品批准 |
| `WritingControl` / 获controlAgent许可的成员 | 委派文字、允许目标/准确材料/后代策略、候选次数/期限、暂停/接管/重新委派；调用许可另核已有账户/模型/外发边界。复用原控制记录，不把界面草稿当现行合同 |
| `Creator` / 已绑定的Codex工具 | 仅列已授权写作目标、打开准确上下文、submitCandidate/candidateResult/status、显式有键的continue/刷新绑定。多目标选择只能从宿主发给该连接的集合中选，不能带任意projectId/root/actor/工具配置扩大范围；工具结果返回原收据和准确候选位置 |
| `SubmissionOutcome` / 成员 | 丢响应时按原requestId、项目/Branch/目标/原binding查询原候选/冲突/事件；不签新许可、不重复接收。旧工具被撤销后仍可由有权成员核对，不能为查旧结果恢复模型写权限 |
| `CreatorConnection` / 可信启动宿主 | 打开/停止/重新绑定，管理可替换连接地址与临时凭据；凭据失效可重建。会话ID/运行句柄/界面位置只作可丢弃的连接或展示元数据，控制与作品结果都从原库读取 |

初始故事想法先保存为真实成员的intent Revision；大纲、人物、剧本、台词和文字分镜各有明确Document目标。首次无head目标用null绑定和已授权意图材料生成首候选，不预填AI答案。把首次候选或其他文档的新产出用于下一轮时，界面让人一次选择本轮资料与允许后代范围，再落实准确授权；原只允许意图材料的许可不会自动扩为未来所有产出。目标与材料范围已覆盖的后续迭代不逐次重新问许可。正式文字依赖沿Revision.inputs/父链/ContextSnapshot，聊天历史不是来源数据库。

返修输入在工作台保存为意图/参考文字或可信控制指令，再交给工具读取；自由讨论可在Codex中进行，但未入库文字不显示“已保存”或冒称可信成员合同。新的项目、较窄授权或未获准的资料不能继承另一个会话的上下文；切换时隔离/新建模型会话。inputHash证明本次工具所给快照，不宣称覆盖Codex隐藏提示或全部聊天历史。恢复先查后台再形成新准确上下文，模型会话续接只是体验优化。

新旧前端的输入校验、作者派生、输入继承、冲突保全和人审决定都由同一应用/领域服务完成；旧URL仅适配，mock实现仅在独立合成环境提供同一契约。正式新界面不得再存一个可当作品历史的client store；未确认缓冲明确标记，刷新/关闭前能保存或显式保留。Astra原型仅供体验参考，首轮不冻结框架、页面层次或组件。

### 必须尽早证实的技术风险

这些是S0/S1的明确检查项，不是当前已经证实无法实现，也不能以帮助命令PASS替代联调：

1. **协议和身份**：自定义JSONL必须包装为真实MCP的初始化、工具schema、调用/错误协议；模型实际调用而非测试程序代发。MCP clientInfo、工具参数和模型自述都不能证明当前模型。受管启动的固定配置与可观测运行身份应关联到连接/授权；无法核验的Desktop模型切换不得沿旧授权继续，须用可核验CLI路径或报告阻塞。
2. **进程隔离与配置继承**：CLI与Desktop账户不推定相同；旧executor固定读取既有Codex身份位置，不从工作台复制凭据。当前exec有ignore-user-config，交互CLI帮助未给相同开关，故交互启动的配置合并、其他MCP/插件、文件/命令访问须实际检验。不能以提示词代替隔离，也不能通过全局关闭用户工具或更换账户迁就测试。若新增受管exec/MCP，必须重新验证桥子进程所需权限，不削弱旧隔离gate。
3. **连续绑定与多文档材料**：现有continue仅同目标、且新head必须落在原材料许可的后代；不能自动让大纲新候选成为另一个剧本的授权材料。有键continue须冻结起点，重放返回原快照，重连从持久记录重建绑定；旧请求不能因UI换目标而写到别处。当前空目标首候选与后续重新委派是不同情形。
4. **提交结果与预算**：MCP响应丢失不等于生成失败，先以原请求查落账；控制撤销可能阻断原工具重放，成员核对不依赖重新授权。direct提案预算按原维度统计，不冒充跨目标总调用cap或金额封顶；工作台托管推理才用原P2占额。未知用量保持unknown/null。
5. **接管后到达的正文**：direct入口被撤销时先拒绝写入，不能假称已像Attempt那样持久为late；客户端尚未获确认的输出可保留为未提交缓冲，UI要如实说明。若需持久收存托管晚到结果则用原P2观察/late链，不再建“临时候选库”。已提交候选不依赖聊天历史，所有丢响应/冲突都可从权威事实核对。
6. **进入与恢复**：新建作品跨项目库和宿主私有接入配置不是一笔SQLite事务。先保留稳定操作标识，逐步重放原命令/收据，接入失败显示“已创建，待接入”；不删除半完成作品冒充回滚。目录仅定位，连接配置只授宿主访问，不保存正文/采用。恢复到新根后旧凭据失效、用户可重新进入，不能要求搬回原Codex状态目录。

源码没有显示必须重写领域核心才能实现真实文字创作；实际阻塞面集中在工具传输、可信启动/身份、连续绑定和创作者入口。是否完成只能由新Goal的真实工具调用、前端操作及恢复证据判断，不能从本轮设计推导“已经可体验”。

### AR-01动态账号与模型装配

[A25](DECISIONS.md#a25-写作配置按任务绑定账号与cli安装分离)解释改造原因。`writer-host`安装动态registry；`writing-service`向已授权成员返回两个账号的非秘密身份、实际CLI、可展示文字模型和每个模型的档位。浏览器不能传认证路径、任意二进制、provider、环境变量或Core；prepare携完整选择指纹，服务端重新解析并落原快照/授权/Run。

registry跨两个已知账号目录发现现有安装，按版本检查必要exec选项和feature能力；新目录选择首个兼容CLI，已存任务按原hash查找，绝不自动换版本。目录调用只发initialize/model/list，支持分页；无thread/turn/login/config-write。独立CODEX_HOME引用所选认证，复制非秘密模型缓存；原OS profile禁认证写入与其他账号读取，目录/CLI日志及状态均在本机私有stage。目录响应与该stage缓存的模型/档位/default一致才可用，拒绝无法证实的内置fallback。刷新只更新目录，不启动创作。

执行器JSON加性configuration经`executor-identity`校验，原授权匹配、提交屏障、接收/观察、备份恢复都验证完整指纹。`writing-runner`在真实banner核对后交付同一来源配置；再次prepare同键按原快照重放，start从原policy重建准确运行对象。已执行/unknown不会按新选择重发；未启动且配置失效时可明确保留原准备并新建。旧binding不再作为全部未来任务的全局锁，也不被修改或删除；旧来源不补填猜测的身份。

## 统一服务设置装配（2026-10-30）

`writer-host` 在原 private/services 下装配成员隔离的 `service-registry` 和 `service-credentials`，经 `service-settings-application` 暴露固定方法。只有原应用不可伪造的 operator context 能修改或检查；不向 Agent 工具添加凭据/设置能力。私有目录0700、文件0600；AES-256-GCM 凭据以成员与不可变引用为 AAD，主加密键留同一本机私有目录；注册表经 HMAC 校验、CAS/原键收据与原子替换持久保存。不迁移/扫描环境变量密钥。它保护本机静态文件访问边界，不承诺抵御同 OS 用户读取主键。

`media-runtime.forActor` 从公开元数据投影有限配置；prepare 使用当前启用修订，已受理 setup/pump/reconcile 使用 historical 精确修订，密钥仅在显式检查或执行/query时惰性读取。生成配置保存 serviceIdentity，仍复用 Core 原媒体请求、Run/WorkItem/Attempt、收据/内容库和独立人审。OpenAI native Images 与百炼业务空间异步 image-generation 各自适配；百炼保留原 task_id，禁止 unknown 自动重发 POST，signed PNG 下载只允许对应区域 OSS host、手工核重定向和字节上限，凭据不跟随下载。

`studio-settings` 复刻编剧参考的全局提供方行列表/添加编辑检查入口；`studio-media` 吸收漫剧项目内快捷设置、独立图像参数和就近制作反馈。网页临时表单可含用户刚输入的 Key，但不回显旧 Key、不进 localStorage；只持久未确认操作指针。真实提供商资格由用户自行测试；单张试生成仍进入准确作品需求的原链。原启动器加载这些设置，不再依赖环境变量配置；旧受信环境 runtime 工厂保留原测试/外部宿主兼容接缝，不自动导入凭据。
