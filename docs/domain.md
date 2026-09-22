# 领域与数据合同

本文件是对象身份、数据责任、修订、状态和命令不变量的权威合同。涉及数据/API/任务状态的设计与实现人员按需阅读；合同变化时更新，并同步delivery对应gate。目标来自 [PROJECT](PROJECT.md)，实现进度由 [CURRENT](CURRENT.md)负责，改变数据策略的理由由 [DECISIONS](DECISIONS.md)负责。下文所有 ID 是不可变不透明标识；名称、集号、镜头序号、文件路径都是可变显示/定位属性，绝不能充当跨领域主键。

## 对象与责任

| 对象 | 关键关系/内容 | 唯一写入责任 |
|---|---|---|
| Project | 创作者成员、创作方式、项目设置、项目ID；不内嵌凭据 | 项目服务 |
| SourceArtifact / ImportReceipt | 原始字节散列、来源、导入器版本、源实体到目标ID映射、诊断 | 导入服务；原始内容不改写 |
| Document / Revision | 资料/设定/总纲/分集/剧本文档；稳定Document ID，Revision含父修订、内容散列、作者、输入快照 | 修订服务；正文不可变 |
| Branch / Selection | 命名工作线；某分支某对象当前采用哪个Revision/候选，选择历史 | 人审命令通过修订服务；不是模型自行更新 |
| Episode | 项目归属、显示集号、顺序；绑定剧本Document；集号变化保留ID | 创作域 |
| StoryScene / SourceSpan | 剧本修订内的场次及行/字符区间，源内容散列；可跨镜头引用 | 创作域；修订改变则创建新定位映射 |
| Character / Location / Prop | 全局创作实体及别名；描述有独立修订 | 连续性/资料域 |
| Variant | 某实体的造型/时段/状态；有父实体ID与自身修订 | 资产目录域；名字重复不自动视作同一变体 |
| VisualPlanRevision / Shot | 指定剧本修订的一集视觉方案；镜头稳定ID+方案内顺序、SourceSpan列表、时长估算、mode/技术参数 | 视觉域；生成方案不改写源剧本 |
| AssetRequirement / AssetBinding | 镜头需要实体/变体/角色用途；绑定具体AssetRevision，缺失是显式状态 | 视觉域定义需求，资产域解析候选，采用命令确定绑定 |
| Asset / AssetRevision | 图片、视频、音频等不可变内容；散列、大小、MIME、存储位置、生成来源、许可/来源备注 | 素材服务；对外只暴露允许的媒体资源 |
| VoiceProfileRevision / VoiceBinding | 版本化声音身份、表演/配音指令、来源与许可；绑定人物具体修订，可跨集复用 | 连续性域；供应商voice ID是适配参数，不充当人物身份 |
| AudioCueRevision | 对白/音乐/音效/环境声需求，来源台词或创作意图、声音身份、起止/时长及参考；产物仍为Candidate/AssetRevision | 视听方案域；台词/表演/时间修改产生修订与影响诊断 |
| EditPlanRevision | 镜头与声音片段的顺序、轨道、入出点、时间基准、增益及采用素材引用；支持看片和后期交换 | 交付/视听域；不把导出器私有格式当领域事实源 |
| Candidate / ReviewDecision | 某目标的一项提案与质量/技术诊断；人对明确候选或修订的决定、原因、范围 | 产出服务写候选；人审服务写决定 |
| Batch / WorkItem | 冻结的目标集合与依赖、预算/授权范围；每项指向明确input snapshot；可按集细分 | 编排服务 |
| ProductionAuthorization / BudgetLedger | 批次、批准方案/剧本修订、可信批准人、供应商/模型/参数版本、请求数/用量/金额上限及占用流水 | 人审网关签发授权；编排服务原子占用/结算 |
| Run / Attempt | 逻辑执行及每次尝试；执行器/版本、输入、状态、远端ID、错误与恢复策略 | 执行服务；重试增加Attempt，不覆盖历史 |
| ContextSnapshot | 引用的设定、剧本、摘要、角色及工具/提示词版本、截断说明 | 上下文服务；模型会话不是真实源 |
| DependencyEdge | 从哪个修订/素材到哪个派生对象、引用角色与散列 | 各命令声明、依赖服务维护 |
| ExportManifest / BackupManifest | 冻结采用清单、文件散列、schema版本、可验证恢复信息 | 交付/恢复服务 |

旧视觉 `scenes` 是**剧本中的场次**，`scene_assets` 是**可复用地点资产**，必须分开。旧编剧“版本”并不是媒体候选，旧 `jobs.id` 也不是跨项目唯一ID。旧 `script_id` 近似视觉项目容器，不能直接映射为新ScriptRevision ID。旧 omni/fcfe 是镜头生产策略，同一戏剧内容可有不同方案，不能共享一组全局“已用行”布尔标记。

```mermaid
flowchart TD
  P[Project] --> E[Episode]
  E --> D[Script Document]
  D --> R[Immutable Revision]
  R --> S[StoryScene / SourceSpan]
  R --> V[VisualPlanRevision]
  V --> H[Shot]
  H --> S
  H --> Q[AssetRequirement]
  Q --> C[Character / Location / Prop + Variant]
  Q --> B[AssetBinding]
  B --> A[AssetRevision]
  V --> W[Batch / WorkItem]
  W --> T[Run / Attempt]
  T --> K[Candidate]
  K --> A
  K --> J[ReviewDecision / Selection]
```

## 修订、分叉与采用

1. `createRevision(documentId, parentRevisionIds, content, expectedHead)` 创建不可变候选。内容可复用同一blob，但保留各自业务修订与出处。
2. `adoptRevision(objectId, branchId, revisionId, expectedSelection)` 由网关从可信会话取得actorId，通过事务检查当前指针，写选择历史和依赖失效事件。旧指针不符合时返回冲突及最新版本，不静默覆盖。
3. 返修在父修订上创建子修订；分叉创建新的Branch和起点。合并明确引用父修订并由人解决冲突，两个创作者同时提交时只允许一个匹配预期头指针。
4. “生成成功”“校验通过”“人已采用”是三个独立事实。正文为空、schema不符、引用未解析均不能成为可采用候选。模型评审不能生成假冒人的批准记录。
5. 采用新上游时，旧成果保留；其有效性从 `current` 变为 `stale` 或 `needs_review`。是否允许继续使用旧基线是显式人审决定，不自动触发付费重做。
6. Candidate/take可对应图像、视频或声音。当前预览选中、避免自动替换的锁定、创作者正式采用是不同事实；批次生成、重试或自动选择最新预览都不能移动正式Selection。AudioCue与EditPlan引用准确修订；同一人物换声音、台词改变或时间调整时，显示实际受影响的声音及视听装配，旧基线可保留。

上述新增对象是责任与关系合同，不冻结数据库表名、AI步骤或审批阶段；单个短片与系列剧集共用这些语义。VisualPlanRevision的现名也不排斥声音方案，具体命名/组合在实现设计中确定。

## 状态关系

下表中的创作状态名为建模提案，可由后续交互设计调整；必须保持生成、技术校验、创作批准、采用与执行授权分离，不据此固定全局G1/G2/G3顺序。

| 对象 | 状态与允许转换 |
|---|---|
| 候选修订/视觉方案 | `draft → validated → in_review → approved`；返修创建新revision，原候选记 `changes_requested`；弃用 `rejected`。approved必须绑定人、输入散列与具体修订 |
| 采用指针 | 可从一个approved候选转到另一个approved候选；旧指针进入历史。审批与采用分开记录，可先批准多个候选再选择 |
| WorkItem/Attempt | `planned → ready → running → succeeded / failed / interrupted / unknown`；`ready → cancelled`；运行中先 `cancel_requested`，收到执行结果后判 `cancelled / succeeded / failed / unknown` |
| 人审/授权阻塞 | WorkItem可进 `waiting_approval` 或 `blocked`，理由结构化；批准后重新检查输入是否过时，再进入ready |
| Batch | 聚合各项进度，`planned / running / paused / needs_attention / completed / cancelled`；全部success才能completed，部分失败不是完成 |
| 资产有效性 | `available / missing / corrupt` 独立于“是否被采用”；磁盘缺失不能仅凭数据库done判可用 |

重试是新Attempt；旧Attempt的终态不改写为running。远端已受理但回执不确定时为 `unknown`，先对账，不直接再次提交。成功结果在取消请求之后到达时保存为“取消后到达的候选”，不自动采用，也不抹掉取消意图。一个batch内可继续不依赖失败项的任务；核心依赖失败的项保持blocked。

## 数据不变量与最小命令合同

- 每条命令有 `projectId, commandId, expectedRevision/selection`；actorId由服务端验证的项目成员会话派生，忽略/拒绝调用方自报身份。重复commandId返回已有结果。同一项目事务维护元数据，跨项目只交换显式导入包。
- 人审网关为本机可信UI的明确用户操作签发绑定项目/对象/修订/动作、一次性且有有效期的批准凭据；联网模式须由已认证成员会话签发。Codex工具身份只能提案和执行已授权计划，不能伪造作者、签发人审凭据或调用无凭据的采用/费用授权命令。ReviewDecision记录验证后的actor与批准凭据ID；拒绝非成员、工具冒充、重放到其他项目或过期批准。单机可由OS用户受信会话建立应用成员身份，不能把任意请求中的actorId当证明。
- `proposeBatch` 只形成计划：目标ID、输入版本、需求、执行器、资源上限以及所需创作决定。生产Batch绑定其声明的视听/声音方案、剧本或其他创作来源的准确修订、相关ReviewDecision及Selection快照；例如从已采用剧本派生镜头时必须绑定该剧本和方案，探索性声音/镜头批次则绑定明确授权的探索输入，不冒充正式已采用方案。`authorizeBatch`验证该类批次声明的前置项已满足且未过时，生成不可变ProductionAuthorization；`executeReadyItems`再次检查相同条件。旧批准、换方案、换来源或引用变动均阻塞，须显式保留旧基线的批准或新授权。暂停/取消命令有独立幂等键。写作/解析类Batch不伪装视觉批准；具体步骤和所需审批组合未冻结，批次类型不能绕开输入/费用授权或自行采用结果。
- 输入快照冻结后不可随着“当前版本”改变；任务完成时检查输出类型/散列/引用/来源，再原子登记候选与事件。执行成功不直接变更Selection。
- 业务完成需要 `元数据提交 + 产物存在且散列正确`。先写临时文件、校验并原子移动，再事务引用；崩溃留下的未引用blob可在恢复扫描中识别，禁止自动删除可能属于用户的外部文件。
- `AssetBinding` 只能引用同项目已导入且可读的AssetRevision。跨项目复用通过受控导入建立新映射并保留来源，不能共用一个可变文件路径。
- 台词保真比较按来源ID、顺序与出现次数；原文标点归一化规则要版本化。动作改写是提案；无法精确映射时阻塞自动采用并请求人审，不能宣称无损。
- 时长同时保留创作估算与供应商限制；超限应产生拆镜/改编建议，不能静默夹值。集号/场号重复、悬空speaker/变体/镜头来源、未知schema必须产生诊断。
- 删除默认归档业务对象；引用中的媒体和导出快照保留。任何实际垃圾清理另有预览/授权，不属于本阶段或首批迁移的默认行为。

## P0a 本地身份与命令合同

本节限定P0a可执行子集，不降低上文后续阶段的修订、人审或生产要求。统一入口为 [Core](../src/core.mjs) 的 `execute(command)` / `query(query)`，另有 [单请求JSON CLI](../src/cli.mjs)。调用方是受信本机工程代码；没有网络入口、成员会话或作者身份声明能力。`actorId` 等未知字段被拒绝，不能把通过这些检查说成AC05认证完成。

命令严格包含 `projectId, commandId, type, expectedVersion, payload`。ID均为规范小写UUIDv4：工程调用方先用 `newId()` 分配并保存项目ID及命令ID，随后 `createProject` 原子登记；对象ID只由核心生成。名称和显示编号不参与身份或磁盘定位，重复显示编号可同时存在；旧导入ID映射与重复诊断属P0c。

| 命令 | payload | expectedVersion |
|---|---|---|
| createProject | name | null |
| renameProject | name | 当前项目元数据version |
| createObject | kind、name；可选displayNumber、parentId | null |
| renameObject | objectId、name；可选displayNumber | 当前对象元数据version |

这里的version只是名称/显示编号的乐观并发计数，不是作品Revision、expectedHead或Selection。改名/改编号保留ID；kind与parentId创建后不可在这些命令中修改。支持的身份种类为Episode、Document、Character、Location、Prop、Variant、Shot、VoiceProfile、AudioCue、EditPlan、Asset；不接正文、媒体、修订、候选、采用或执行参数。Voice/Cue/EditPlan只有身份位置，尚不提供精确修订、时基或声音装配关系。

Variant必须归属于同项目Character/Location/Prop，Shot必须归属于同项目Episode。可选归属为Document/AudioCue/EditPlan→Episode、VoiceProfile→Character；其他种类没有父对象。空的可选归属保留项目级短片/资料对象位置。父ID必须存在且种类匹配，不能跨项目；这些身份归属不代替后续版本化依赖边。

幂等键是项目内commandId，绑定完整规范化命令（JSON对象键顺序不影响指纹）。成功后业务变化、原始返回值收据与一条项目内递增事件在同一SQLite事务提交；相同请求重放返回原结果，不新分配ID、不追加事件，即使对象后来改名也不改变原收据。同键换参数/命令/预期版本返回 `IDEMPOTENCY_CONFLICT`。失败事务不保留业务改变、收据或事件，可以修正后重试；陈旧元数据写入返回 `VERSION_CONFLICT` 及currentVersion。项目间相同commandId互不影响。

查询严格带projectId：`project`，`object`（objectId），`objects`（可选kind、parentId、after对象ID、limit），`events`（可选after事件序号、limit）。列表默认100条、上限200，objects按不透明ID排序分页；这不是剧集播放顺序。事件序号从1递增，after为排他游标。查询/改名不会创建缺失项目；不存在对象返回 `OBJECT_NOT_FOUND`，错项目数据库返回 `PROJECT_MISMATCH`，未知schema拒绝打开。CLI成功输出 `{ok:true,result}` 并退出0，失败输出 `{ok:false,error:{code,details?}}` 并退出1，不输出SQL/内部路径堆栈。

P0b负责不可变修订、分支、采用及可信人审批准；P0c负责导入；P0d负责完整备份恢复。本地事件表没有worker投递、确认或生产执行功能。

## 费用与配置授权

ProductionAuthorization冻结 `providerId / credentialRef / modelId / adapterVersion / parameterHash / targetIds / assetBindingHashes / maxRequests / maxUsageUnits / maxCost / currency / priceBasisVersion / expiresAt`。无需记录秘钥本身；模型名相同但供应商、endpoint或参数改变仍需重新授权。限额不支持的维度显式为unknown，不能以0表示；若无法给出金额上界，不声称能执行硬金额封顶的自动批次，应先获得按次数/用量的明确风险授权或报价。

提交前事务性占用BudgetLedger中的最坏可知金额与请求/用量额度；并行任务、重试和多个worker共用同一授权账本，同时受项目和credentialRef维度的限流约束。可用额度不足、报价失效、授权过期、目标/引用/模型越界均转waiting_approval而不调用。已知未受理的失败可以释放占用；unknown远端提交保留占用，对账完成后结算实际值或由人明确记录处理决定，不盲目归还后重试。实际费用超出已知报价时保存差异并暂停剩余提交，不伪称可追回已发生费用。

## 旧数据导入边界

旧JSON v1保留为外部兼容格式。导入收据用 `sourceSnapshot + sourceProject + sourceKind + sourceIdentity` 命名空间记录ID映射；无稳定ID的旧对象使用源路径/局部编号/内容散列组合并列冲突，不凭同名自动合并人物或地点。

编剧Markdown及current.txt读取为原始修订与旧选择证据；空占位、同号多文件、指针指向缺失文件进入隔离诊断。视觉DB只从副本读取，联合项目ID解析旧整数ID；assets按散列验证后导入，缺失文件保留缺失记录。旧job历史可以导入审计记录，**不会触发重新提交或远端轮询**。实际用户数据迁移需要独立授权，首次迁移始终输出新项目目录并留下可回退清单。
