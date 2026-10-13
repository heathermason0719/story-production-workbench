# 架构与 Codex 接入

本文件定义目标技术方案：模块边界、存储与执行机制、Codex接入。架构与实现人员按需阅读；方案或接口边界变化时更新。选择该方案的原因与替代方案由 [DECISIONS](DECISIONS.md)负责，实施状态由 [CURRENT](CURRENT.md)负责；不得削弱 [领域不变量](domain.md)。

## 总体形态与取舍

目标方案是**Codex桌面端 / CLI主控 + 本地权威作品后台 + 可替换媒体执行器**。Codex / Harness承载创作对话、文本推理和动作编排；工作台的模块化单体负责唯一命令/查询、事务、控制、候选、人审及持久执行与恢复，必要UI提供编辑、比较、看片和状态操作。不会因使用外部主控另建作品库，也不要求内部再造聊天/Agent产品。重媒体操作放在受控worker中；具体栈、工具传输及制作步骤仍按工程证据选择。

建议新应用服务用 TypeScript/Node，便于复用编剧端纯逻辑并接入本机 Codex；SQLite保存每项目元数据，媒体/正文按内容寻址保存文件。Python解析或媒体工具只通过明确适配接口抽取，是否保留Python运行时由 P0/P3移植成本实验决定；**不同时保留两个旧单体各自管理项目、版本和任务**。技术栈提案的状态与依据见 [A7](DECISIONS.md#a7-应用技术栈提案)。

一个全局索引只保存项目ID、路径、名称、schema版本与最近打开信息；每项目一个SQLite及素材目录。一个应用进程串行化同项目关键写操作，SQLite事务加预期修订检查应对多个创作者竞争。首版不共享网络文件系统上的可写数据库，不要求分布式锁、微服务、消息中间件或外部向量库。

```mermaid
flowchart TB
  UI[工作台 UI / 人审与比较] --> CMD[领域命令与查询]
  CX[Codex 桌面端 / CLI 主控] --> TOOL[受限 MCP / 本地工具接口]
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

新模块无需和表一一对应，但写入责任必须唯一。未来工业化工作台可以调用同一命令、编排与适配器，替换UI与审批策略；当前不实现多租户计费、无人值守默认批准或分布式调度。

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

Codex桌面端 / CLI是首版首选创作与编排环境，负责理解意图、组织上下文、提出创作和返修方案、调用受限领域工具；工作台确定性服务负责唯一版本、身份、控制、人审、任务和产物事实，人负责关键创作决定。Codex会话ID只用于追踪，不用作Project、Revision或Batch主键。现有P2/P3的ContextSnapshot、工具候选、Run/Attempt和工作区宿主均保留；它们支持不同交互入口，不要求再由工作台内部发起一次文本推理才接受当前Codex环境的候选。

文本扩展优先复用Codex / Harness的provider能力。默认使用当前获授权环境；需要DeepSeek等其他兼容provider时由用户在该层选择，具体版本、协议和受控入口可用性届时验证。工作台只接收必要的实际模型/执行器/适配器版本、准确输入输出和可得用量等provenance；现有执行授权、Attempt request、dispatch事件及产物来源可表达的内容直接复用，不预建文本provider表或通用路由器。当前Codex适配器配置不是所有provider已经兼容的证明；无法观测的来源不得伪造，必要身份无法核验时拒绝依赖该身份的新调用。只有明确文本需求不能由Codex / Harness承载，才评估独立adapter。

图中工具接口、图片来源入口表示目标技术边界，不声明已有完整桌面MCP集成或图片导入实现；当前可执行合同以下方局部实现及CURRENT为准。新增受信桥接必须复用现有控制/候选/人审边界，不能把Core、lease、控制宿主或人审签发直接开放给模型。

### 项目委派与介入控制

按[领域合同](domain.md#项目创作合同与即时覆盖)，一个权威服务保存项目默认合同、用户覆盖及控制历史。受信入口从成员会话派生指令人，将明确指令的范围/持续条件落实为可查询控制状态；Agent只可提议，不自行修改许可。ContextSnapshot携带所据合同/覆盖与准确内容，工作项固定该次执行依据。运行时继续检查最新控制状态，不能以“快照已冻结”为由忽略后到用户指令。

连续工作由Agent在已委派职责内提出后继动作，服务验证其范围、准确来源和额度后才入队/提交。合同可授权有界的候选迭代，派生子计划共用原额度；不预设导演必须走注册表、切集、分镜或评审等固定节点。执行授权、创作委派与人审采用分开核验；普通技术步骤不再逐个询问。

介入命令与提交入口使用同一持久控制版本定序，领取/提交/重试检查旧版本是否仍适用；已接管职责拒绝新提交，无关职责继续。结果收存与继续执行分离：过期worker不能收尾覆盖，受信接收器仍可幂等保全已提交任务的晚到产物，记录旧依据并阻止触发失效后继。远端已经受理的取消和unknown仍按实际状态对账。

重连先查询当前委派、控制状态、候选和任务，再按事件游标追增量。模型会话恢复只作优化；重建上下文保留旧Attempt和介入事实，重新委派生成新的控制依据。schema升级/备份白名单在引入各类事实的工作包内同步，不等到组合验收才补。具体表结构、传输协议与界面由工程验证，不新增全局配置或独立Agent事实库。

### 工具与执行器适配

首版优先**在Codex桌面端 / CLI中使用工作台的受限MCP/本地工具**，由工具提供准确上下文并接收候选；具体桥接协议在接入时验证，不以内部聊天壳作为前置。工作台界面保留版本比较、人审、资产和进度。工具候选包括read_context、propose_revision、propose_visual_plan、inspect_batch、propose_batch、read_results；采用和费用授权必须带可核验的用户操作记录。可写工具不得接受任意绝对路径或原始SQL。

工具调用身份与创作者会话分离。人审UI经可信会话签发一次性、限项目/修订/动作的批准凭据；命令网关核验成员资格和凭据，actorId从服务端推导。MCP不能自行生成这些凭据。生产执行还核对领域合同中的ProductionAuthorization、该批次声明的创作前置/输入基线与BudgetLedger；仅在计划内自动推进。具体批准组合按批次类型确定，探索批次不冒充正式采用。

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
