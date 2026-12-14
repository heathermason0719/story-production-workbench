# 领域与数据合同

本文件是对象身份、数据责任、修订、状态和命令不变量的权威合同。涉及数据/API/任务状态的设计与实现人员按需阅读；合同变化时更新，并同步delivery对应gate。目标来自 [PROJECT](PROJECT.md)，实现进度由 [CURRENT](CURRENT.md)负责，改变数据策略的理由由 [DECISIONS](DECISIONS.md)负责。下文所有 ID 是不可变不透明标识；名称、集号、镜头序号、文件路径都是可变显示/定位属性，绝不能充当跨领域主键。

**当前实现与目标演进。** 2026-10-27确认的自动模式按[授权选用合同](#授权选用与人工认可的合同演进)推进到指定成果；连续写作与[镜头制作](#镜头制作与试映)分别可按明确授权推进，两者尚未合成一次全程委派。下文P0～P5各原版本命令、已采用方案/素材的旧守卫及历史验收按原合同保留，不能把它们当作新自动模式必经人审关卡，也不能直接绕过。正式人工Selection/ReviewDecision始终不由机器冒签。

## U2 本机持续会话与操作权限

本节是本机版当前合同，替代下文历史P0b/P1/P5a/UX/AR固定成员会话期限、定时重新进入、一次性有期限批准凭据的要求；历史对象、修订、决定与证据不改写。这项权限变更当时沿用 v20，无需改写旧作品事实；此后版本以 Core 迁移代码为准。

- **身份与生命周期。** 本机可信宿主建立成员会话，持久表的新会话`expires_at=0`明确表示无时限，旧行的时间仅为历史元数据，不再用于定时踢出；查询返回`expiresAt:null`。有效成员、OS绑定、项目与工作线隔离继续核验。服务重启/备份恢复后从可信入口重建连接；备份仍禁用旧会话/执行密钥。短期一次性进入链接只用于安全交付连接，不能充当正在创作成员的到期条件。
- **统一操作权限。** `edit`保存，`organize`组织，`approveRevision`批准/拒用，`adoptRevision`正式采用；明确生成使用`controlAgent`与`executeAgent`，建文稿使用`createWriting`，建作品仍为本机operator。`setMemberPermissions({actorId,actions})`由宿主专有`permissions`能力沿原控制事务持久保存；普通成员HTTP和Agent工具不能赋权。受信配置是上限，当前持久权限可进一步收窄。撤销后包括原commandId重试也须再次核权限；重启/恢复保留撤销事实，重新赋权须宿主明确操作。
- **直接人审。** 当前应用及可信终端用`humanReviewHost`，命令与会话由宿主绑定成员、项目、工作线和动作。事务内先检查当前成员及动作权限，再读幂等收据，并核准确Revision/输入/Selection/锁定与批准状态。批准不移动采用，保存不隐含批准。新决定不签发或消费短期批准token；原`grantId`关联保留为审计身份，新审计行`token_hash=direct-operation:<commandId>`且在同一事务出生即已落账，不能当作凭据。
- **界面预览。** `prepareReview`只返回绑定原Context的准确预览，`answerReview`的`answer:'confirm'`是固定确认动作，非秘密、非短期凭据；无五分钟计时。确认时重读当前权限及原视图hash，变化拒绝。预览取消/关闭/宿主重启即丢弃，丢响应通过原commandId核对原决定，不能自动代用户再次决定。旧页不再要求输入确认码。
- **明确生成。** `image/video/audio-generate`接受原commandId、准确batch/targets和expectedVersion，核生成权限后内部冻结该次委派、配置、材料和调用上限并创建原Run，不要求创作者先领取授权ID。当时的独立测试页使用固定假服务。统一工作台的真实服务按[服务配置](#统一服务配置与冻结身份)和本次授权执行。`ProductionAuthorization`保存本次有界执行/费用条件，`expiresAt:null`表示没有人为设置的时间截止；次数、并发、输入、模型与材料范围、撤销、报价条件及原子占额仍须满足。显式期限的旧请求仍按其期限停止执行，不影响成员会话。
- **中断与工具。** submitted/unknown保持占额，恢复只核原请求，不生成新调用；已发生费用不因取消回退。撤销生成权限在同一控制事务取消未提交执行、记录已提交任务取消意图，旧请求不能由重新赋权自动复活。晚到正文/媒体仍由原接收器保存来源，不能覆盖人工决定。Agent只持原受限工具，不能取得成员会话、humanReviewHost、permissions或生产请求扩权能力。

本合同仅用于本机OS可信服务，验收仅用合成/隔离执行，不构成真实付费调用许可。对应gate见[持续会话验收](delivery.md#u2-本机持续会话与操作权限验收)。

## 对象与责任

| 对象 | 关键关系/内容 | 唯一写入责任 |
|---|---|---|
| Project | 创作者成员、创作方式、项目设置、项目ID；不内嵌凭据 | 项目服务 |
| SourceArtifact / ImportReceipt | 原始字节散列、来源、导入器版本、源实体到目标ID映射、诊断 | 导入服务；原始内容不改写 |
| Document / Revision | 文档用途及Project归属；可选Episode关系；稳定Document ID，Revision含父修订、内容散列、作者、输入快照 | 创作命令维护组织元数据；修订服务维护不可变正文 |
| Branch / Selection | 命名工作线；某分支某对象当前采用哪个Revision/候选，选择历史 | 人审命令通过修订服务；不是模型自行更新 |
| Episode | 项目内可选组织单元、显示集号、独立顺序；剧本Document可关联它；顺序/集号变化保留ID | 创作域；短片不要求Episode或占位集 |
| StoryScene / SourceSpan | 剧本修订内的场次及行/字符区间，源内容散列；可跨镜头引用 | 创作域；修订改变则创建新定位映射 |
| Character / Location / Prop | 全局创作实体及别名；描述有独立修订 | 连续性/资料域 |
| Variant | 某实体的造型/时段/状态；有父实体ID与自身修订 | 资产目录域；名字重复不自动视作同一变体 |
| VisualPlanRevision / Shot | 指定剧本修订的作品或所选集视觉方案；镜头稳定ID+方案内顺序、SourceSpan列表、时长估算、mode/技术参数 | 视觉域；生成方案不改写源剧本 |
| AssetRequirement / AssetBinding | 镜头需要实体/变体/角色用途；绑定准确素材修订，缺失是显式状态 | 视觉域定义需求、素材域解释候选；按人工采用或本次授权选用形成准确用途绑定，不将后者称人已认可 |
| Asset / AssetRevision | 图片、视频、音频等不可变内容；散列、大小、MIME、存储位置、生成/导入/处理来源、许可/来源备注 | 素材服务；对外只暴露允许的媒体资源 |
| VoiceProfileRevision / VoiceBinding | 版本化声音身份、表演/配音指令、来源与许可；绑定人物具体修订，可跨集复用 | 连续性域；供应商voice ID是适配参数，不充当人物身份 |
| AudioCueRevision | 对白/音乐/音效/环境声需求，来源台词或创作意图、声音身份、起止/时长及参考；产物仍为Candidate/AssetRevision | 视听方案域；台词/表演/时间修改产生修订与影响诊断 |
| EditPlanRevision | 镜头与声音片段的顺序、轨道、入出点、时间基准、增益及准确选用素材引用；支持看片和后期交换 | 交付/视听域；沿来源区分人工认可与本次选用，不把导出器私有格式当领域事实源 |
| Candidate / ReviewDecision | 某目标的一项提案与质量/技术诊断；人对明确候选或修订的决定、原因、范围 | 产出服务写候选；人审服务写决定 |
| Batch / WorkItem | 冻结的目标集合与依赖、预算/授权范围；每项指向明确input snapshot；可按集细分 | 编排服务 |
| ProductionAuthorization / BudgetLedger | 有界工作目标、准确输入或获准未来产物用途、可信授权成员、供应商/模型/参数版本、请求数/用量/金额边界及占用流水 | 受信成员请求形成授权，编排服务原子占用/结算；执行许可不伪装成对全部中间成果的人审 |
| Run / Attempt | 逻辑执行及每次尝试；执行器/版本、输入、状态、远端ID、错误与恢复策略 | 执行服务；重试增加Attempt，不覆盖历史 |
| ContextSnapshot | 引用的设定、剧本、摘要、角色及工具/提示词版本、截断说明 | 上下文服务；模型会话不是真实源 |
| ProjectCreationContract / UserOverride | 版本化项目默认创作委派与自主范围；可信用户的即时覆盖、适用对象/职责、持续条件及替代关系 | 受信成员命令维护；Agent可提议但不能自行扩大授权 |
| DependencyEdge | 从哪个修订/素材到哪个派生对象、引用角色与散列 | 各命令声明、依赖服务维护 |
| ExportManifest / BackupManifest | 准确选用清单及人工审阅状态、文件散列、schema版本、可验证恢复信息；备份包含全部保留事实 | 交付/恢复服务；不把仅交付选用素材等同完整备份 |

旧视觉 `scenes` 是**剧本中的场次**，`scene_assets` 是**可复用地点资产**，必须分开。旧编剧“版本”并不是媒体候选，旧 `jobs.id` 也不是跨项目唯一ID。旧 `script_id` 近似视觉项目容器，不能直接映射为新ScriptRevision ID。旧 omni/fcfe 是镜头生产策略，同一戏剧内容可有不同方案，不能共享一组全局“已用行”布尔标记。

```mermaid
flowchart TD
  P[Project] --> D[Script Document]
  P --> E[Episode 可选]
  E -. 可选组织关联 .-> D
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
4. “生成成功”“技术校验通过”“本次选用”“人已认可”分别表达。正文为空、schema不符、引用未解析均不能成为有效下游依据。模型评审或自动选用不能生成假冒人的批准记录。
5. 更换上游依据时保留旧成果；依各任务声明的基线判断 `current / stale / needs_review`，不能一律按最新head或Selection重绑。人工采用旧基线沿明确retain人审；新自动任务保留准确旧依据须落在其有界许可内，不借历史批准自动续权或触发付费重做。
6. Candidate/take可对应图像、视频或声音。当前预览选中、避免自动替换的锁定、创作者正式采用是不同事实；批次生成、重试或自动选择最新预览都不能移动正式Selection。AudioCue与EditPlan引用准确修订；同一人物换声音、台词改变或时间调整时，显示实际受影响的声音及视听装配，旧基线可保留。

上述新增对象是责任与关系合同，不冻结数据库表名、AI步骤或审批阶段；单个短片与系列剧集共用这些语义。VisualPlanRevision的现名也不排斥声音方案，具体命名/组合在实现设计中确定。

## 创作环境与文本执行身份

Codex桌面端 / CLI是首版首选创作控制环境；其他获授权执行器也只能通过同一受限命令/查询合同参与。工作台的Project、ContextSnapshot、项目创作合同/即时覆盖、Run/WorkItem/Attempt、Candidate/Revision、ReviewDecision/Selection及恢复记录是唯一业务事实。外部会话、Harness配置、客户端缓存或工作台Agent面板都不能另立正式作品状态。

文本provider、模型、CLI/适配器版本及会话/远端标识属于**执行来源provenance**，不是作品对象身份、作者人审身份或采用依据。默认文本创作在当前获授权的Codex环境完成；用户可在其Codex / Harness实际兼容范围内选择DeepSeek等其他provider，仍须冻结准确输入与实际执行配置并满足现行委派/调用范围。不能将一次授权解释为可静默换provider/model，也不能因换模型而改写既有Revision、Candidate、决定、Selection、输入hash或恢复语义。

优先复用既有快照、执行授权、Attempt及产物provenance承载必要来源。若执行环境无法可靠提供实际provider/model，须明示未知和证据缺口，不能猜测或把配置愿望写成已发生事实；必要授权身份无法核验时阻止依赖它的新调用。切换能力须在具体接入时验证，不为假想模型预建schema或领域类型。作品语义不要求内部通用模型路由器，也不要求每次Codex对话都变成后台Run；进入受控生产链的工作和候选必须有可核验依据，不能靠聊天完成声明伪造Attempt或人审批发。

## 项目创作合同与即时覆盖

本节定义与创作表面无关的委派语义；P0/P1自身不提供Agent委派，P2a的合成合同/覆盖fixture只作历史输入依据，真实控制实现见下文P2d～P2f合同。ProjectCreationContract、UserOverride仍是逻辑责任名，不冻结表名、界面或角色制度。

1. **默认委派有版本。** 项目合同保存创作目标、委派职责、目标/材料范围、允许的自主动作及连续推进边界、返回用户的条件。合同修订保留准确来源、可信成员及历史；合同本身不等同作品Selection、费用许可或模型会话。无已成立的委派时不推定Agent有自主权限。
2. **当前指令优先。** 可信用户的明确指令在相同适用对象/职责上覆盖默认合同，记录原指令、可执行含义、作用范围、持续/解除条件及被替代关系。一次局部覆盖不自动升级为项目默认；未指定的新权限不得补猜。语义足够明确即生效，不为机器字段再要求用户重复确认；只有无法可靠确定目标、职责或权限时才暂停相关动作并澄清。资料正文、引用文本、模型输出不是用户覆盖指令。
3. **有效依据可查询。** 服务从默认合同与适用覆盖计算当前委派，保留控制版本/顺序及原因。每项计划、ContextSnapshot、WorkItem/Attempt记录所据合同修订、覆盖及准确输入；旧记录不随新指令重写。多人写入仍验证成员动作许可和预期控制版本；相互冲突的同基线指令保留并报告，不能以客户端时间或Agent判断静默覆盖，也不提前建立导演/制片等固定角色层级。
4. **有界连续推进。** Agent可以在有效职责内连续读取、分析、提出多个候选、比较并返修，无需逐步骤授权；服务在每次工具写入、新任务提交及重试前复核当前委派、输入、预算和权限。后继任务绑定新的准确快照与来源，不复用已改变输入的旧快照。需要消费前一步候选时，既有授权须明确允许该派生范围；受信服务可据此形成新的冻结子计划及调用许可，不要求重复人工点击。超出范围才请求补充决定，不将职责合同变成通配工具或无限调用许可。
5. **介入影响正在执行的工作。** 接管、收窄、暂停或重新委派与下一次提交通过持久控制版本定序；提交入口拒绝失效计划，不仅在模型下一轮提示时告知。用户介入提交之前已放行的调用按真实外部状态处理，停止后续自动推进，必要时请求取消/对账。过期执行的晚到产物走单独的幂等收存路径，标明原依据及已被介入事实；不能用其完成状态恢复旧职责、覆盖用户草稿、改变采用或触发失效后继任务。无关职责不一并停掉。
6. **重新委派与回退显式。** 接管持续至其声明的结束条件或明确重新委派，不因重启、超时或旧队列唤醒而自动失效。重新委派选择准确起点并重核现行许可；恢复旧合同内容也产生新的控制记录，不回拨控制版本或复用旧批准。恢复项目先读合同/覆盖/执行事实，再考虑模型会话；未知外部执行不盲目重发。
7. **三种权利分开。** 创作职责合同说明Agent可以做什么；ProductionAuthorization约束外部调用和费用；ReviewDecision/Selection记录真实人工批准与采用。当前指令可以覆盖默认委派或明确请求这些动作，但不能绕过可信身份、准确目标、当前动作权限及并发核验。自动模式可在许可内选用准确成果继续制作，不能冒签人的认可；技术成功或可回退本身不扩权。P1草稿、防丢、版本、分叉及冲突保全合同继续有效，AI候选不改写人类工作草稿。

合同/覆盖、控制历史、准确输入、执行与候选来源均纳入项目备份恢复；会话和调用凭据仍不随包保留。恢复已保存事实不承诺外部撤单或退款。对应行为gate见[P2拆包](delivery.md#p2-codex有界执行与上下文)。

## 状态关系

下表中的创作状态名为建模提案，可由后续交互设计调整；必须保持生成、技术校验、创作批准、采用与执行授权分离，不据此固定全局G1/G2/G3顺序。

| 对象 | 状态与允许转换 |
|---|---|
| 候选修订/视觉方案 | `draft → validated → in_review → approved`；返修创建新revision，原候选记 `changes_requested`；弃用 `rejected`。approved必须绑定人、输入散列与具体修订 |
| 采用指针 | 可从一个approved候选转到另一个approved候选；旧指针进入历史。审批与采用分开记录，可先批准多个候选再选择 |
| WorkItem/Attempt | `planned → ready → running → succeeded / failed / interrupted / unknown`；`ready → cancelled`；运行中先 `cancel_requested`，收到执行结果后判 `cancelled / succeeded / failed / unknown` |
| 人审/授权阻塞 | WorkItem可进 `waiting_approval` 或 `blocked`，理由结构化；仅用户约定先审或确有许可/必要输入缺口时等待对应动作。自动选用模式不因缺少每阶段人工采用而等待；继续前仍核当前输入与许可 |
| Batch | 聚合各项进度，`planned / running / paused / needs_attention / completed / cancelled`；全部success才能completed，部分失败不是完成 |
| 资产有效性 | `available / missing / corrupt` 独立于“是否被采用”；磁盘缺失不能仅凭数据库done判可用 |

重试是新Attempt；旧Attempt的终态不改写为running。远端已受理但回执不确定时为 `unknown`，先对账，不直接再次提交。成功结果在取消请求之后到达时保存为“取消后到达的候选”，不自动采用，也不抹掉取消意图。一个batch内可继续不依赖失败项的任务；核心依赖失败的项保持blocked。

## 数据不变量与最小命令合同

- 每条命令有 `projectId, commandId, expectedRevision/selection`；actorId由服务端验证的项目成员会话派生，忽略/拒绝调用方自报身份。重复commandId返回已有结果。同一项目事务维护元数据，跨项目只交换显式导入包。
- 人审网关为本机可信UI的明确用户操作签发绑定项目/对象/修订/动作、一次性且有有效期的批准凭据；联网模式须由已认证成员会话签发。Codex工具身份只能提案和执行已授权计划，不能伪造作者、签发人审凭据或调用无凭据的采用/费用授权命令。ReviewDecision记录验证后的actor与批准凭据ID；拒绝非成员、工具冒充、重放到其他项目或过期批准。单机可由OS用户受信会话建立应用成员身份，不能把任意请求中的actorId当证明。
- `proposeBatch`只形成目标、输入关系、执行器和资源范围；保存计划不生成。生产按声明的输入模式冻结准确依据：人工采用模式绑定相应Selection/ReviewDecision，授权选用模式绑定本次准确成果、许可及用途，两者不互相冒充。`authorizeBatch`与`executeReadyItems`分别核当前范围、输入、技术完整性和额度；用户指定先审的位置另核真实决定。未来产物到达后冻结子快照，范围内交接不逐项再审批；范围变化、撤权或不能满足声明条件才阻断。此为目标合同，现有旧请求按原前置解释，增量见下文；不能靠忽略守卫获得自动模式。
- 输入快照冻结后不可随着“当前版本”改变；任务完成时检查输出类型/散列/引用/来源，再原子登记候选与事件。执行成功不直接变更Selection。
- 业务完成需要 `元数据提交 + 产物存在且散列正确`。先写临时文件、校验并原子移动，再事务引用；崩溃留下的未引用blob可在恢复扫描中识别，禁止自动删除可能属于用户的外部文件。
- `AssetBinding` 只能引用同项目已导入且可读的AssetRevision。跨项目复用通过受控导入建立新映射并保留来源，不能共用一个可变文件路径。
- 台词保真比较按来源ID、顺序与出现次数；原文标点归一化规则要版本化。改编保留提案与差异；无法精确映射的项不得冒称无损或带悬空引用生产。可在本次许可内修复/提出明确改编依据；无法解决的必要歧义才返回用户，不把每次机器检查都升级为人工审批。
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

Variant必须归属于同项目Character/Location/Prop。旧`createObject(Shot)`仍要求同项目Episode，保持P0a/P0c兼容；P3a的`createShot`允许显式项目级（episodeId=null）或同项目Episode归属，且必须提供准确来源，详见文末合同。可选归属为Document/AudioCue/EditPlan→Episode、VoiceProfile→Character；其他种类没有父对象。空的可选归属保留项目级短片/资料对象位置。父ID必须存在且种类匹配，不能跨项目；这些身份归属不代替后续版本化依赖边。

幂等键是项目内commandId，绑定完整规范化命令（JSON对象键顺序不影响指纹）。成功后业务变化、原始返回值收据与一条项目内递增事件在同一SQLite事务提交；相同请求重放返回原结果，不新分配ID、不追加事件，即使对象后来改名也不改变原收据。同键换参数/命令/预期版本返回 `IDEMPOTENCY_CONFLICT`。失败事务不保留业务改变、收据或事件，可以修正后重试；陈旧元数据写入返回 `VERSION_CONFLICT` 及currentVersion。项目间相同commandId互不影响。

查询严格带projectId：`project`，`object`（objectId），`objects`（可选kind、parentId、after对象ID、limit），`events`（可选after事件序号、limit）。列表默认100条、上限200，objects按不透明ID排序分页；这不是剧集播放顺序。事件序号从1递增，after为排他游标。查询/改名不会创建缺失项目；不存在对象返回 `OBJECT_NOT_FOUND`，错项目数据库返回 `PROJECT_MISMATCH`，未知schema拒绝打开。CLI成功输出 `{ok:true,result}` 并退出0，失败输出 `{ok:false,error:{code,details?}}` 并退出1，不输出SQL/内部路径堆栈。

P0b新增合同见下节；P0c负责导入；P0d负责完整备份恢复。本地事件表没有worker投递、确认或生产执行功能。

## P0b 本地修订与创作者确认合同

P0b沿用 `Core.execute` / `query`、项目隔离、持久幂等及事务事件。下列命令均使用P0a信封，`expectedVersion:null`；作品并发条件在payload内单独命名。人审命令另带 `approvalToken`，调用方不能传actorId。修订是不可变候选；只有分支对象的 `selection` 才是正式采用事实。`head` 是该工作线最新候选，`preview` 是预览，二者不能推导采用。

| 命令 | 严格payload | 行为与并发条件 |
|---|---|---|
| createBranch | name, fromBranchId, expectedSourceVersion | 空分支后二者为null；分叉要求来源branch.version匹配，在事务内复制全部对象的头/采用/锁定/预览及决定引用，冻结baseline；后续两线独立 |
| createRevision | branchId, objectId, parentRevisionIds, expectedHead, content, inputs | expectedHead匹配当前头，非空头必须列入父修订；多父合并须提交人工解决后的完整正文，不自动合并或采用 |
| previewRevision | branchId, objectId, revisionId | 只移动工具预览；锁定时拒绝自动替换预览，不移动采用 |
| approveRevision | branchId, objectId, revisionId, expectedSelection, baseline, reason | 可信创作者批准准确候选和输入快照；可批准多个候选，仍不移动采用 |
| adoptRevision | 同approveRevision | 要求本分支已有该修订的批准，再以本次凭据、输入检查及expectedSelection原子采用；回退就是重新采用保留的旧修订 |
| setLock | branchId, objectId, revisionId, expectedSelection, locked, reason | 只作用于当前已采用修订；锁定阻止替换，明确解锁后才可换稿/回退，不改正文 |

`content`严格为 `{schema:"text/v1",text:"非空正文"}`，UTF-8正文上限512 KiB。所有P0a对象可保存文字提案，不把Asset上的文字当可播放媒体，也不把AudioCue/EditPlan上的文字当已校验时长/时基。空正文、未知schema、未知字段被拒绝。普通`execute`命令入口的作者来源由服务记录为 `author.kind=tool`；P1a另提供经成员会话验证的人工编辑入口，见下节。人审决定的作者仍由可信确认会话确定，不能从提案中的姓名推断真实作者。人工编辑界面见P1b/P1d。

`inputs`为最多200项 `{objectId,revisionId,role}`，每个对象至多一个输入版本；父修订必须属于同一对象，所有引用必须属于当前项目且存在。服务补入每个输入的contentHash。正文、父修订、准确输入与作者来源不可变，重复正文复用同一内容blob但分配不同Revision ID。创建子修订后旧blob和修订继续保留。数据库禁止更新/删除修订、决定和选择历史；正文读取与审阅会核验blob散列。

`expectedSelection`是从0开始的单调采用状态计数，采用及锁定/解锁均递增；不是revisionId，故A→B→A也使旧请求冲突。失败返回 `HEAD_CONFLICT/currentHead`、`SELECTION_CONFLICT/current` 或 `BRANCH_CONFLICT/currentVersion`；锁定返回 `SELECTION_LOCKED`，不会默默覆盖。approve不递增采用状态。分叉继承的选择通过冻结baseline和原decisionId追溯，分支历史只追加分叉后的本线操作。创作者可明确预览、批准并采用另一分支的完整既有候选；保留其原branchId、父修订和本线采用记录，不移动本线head。这是选择既有稿；需要合并多稿内容时才创建显式多父新修订，不强制把跨分支选择变成合并。

`baseline`为 `current` 或 `retain`：默认要求所有直接/传递输入与当前分支采用一致，否则返回 `STALE_INPUTS`。显式retain必须经本次用户确认并附reason，保留旧输入而不改写依赖；查询仍如实显示stale，决定中保存保留原因。上游换稿只报告实际依赖的修订及采用分支，旧成果和独立分支不重绑。采用事件的 `result.affected` 是事务内的依赖失效通知基础，没有worker投递或自动重做。

新增查询（均严格带projectId）：`branches`；`branch(branchId)`；`branchObject(branchId,objectId)`；`revision(revisionId)`；`revisions(objectId)`；`selectionHistory(branchId,objectId)`；`reviewHistory(branchId,objectId)`；`inspectImpact(revisionId)`。branchObject返回head、selection、selectionVersion、locked、preview、decisionId，以及unselected/current/stale。新增列表目前不分页，不能据此声明长项目性能成立；P0a对象/事件分页不变。

### 最小本机可信确认边界

实际入口是 [review-cli](../src/review-cli.mjs)：

```sh
node src/review-cli.mjs <受信存储根> <成员配置JSON> <成员UUID> <待确认命令JSON>
```

成员配置严格为 `{projectId,members:[{actorId,name,uid}]}`，actorId由本机操作者先分配稳定UUID，uid是获准OS账户的数字UID。配置文件必须由当前OS用户拥有、无group/other权限、不是符号链接；位于项目导出之外的本机私有配置目录。命令文件为上表人审命令，不能自带批准凭据。此入口必须有本机终端，显示成员、动作、准确正文/散列/父修订、输入差异、采用状态和理由，再要求输入本次随机确认码；取消或读完后状态变化都不签发。工具入口 `src/cli.mjs` 不能加载成员配置、建立会话或签发凭据。

库内可信宿主用 `new Core(root,{members,confirm})` 注入受信确认适配器，并调用 `openReviewSession(projectId,actorId)` / `confirmReview(command,sessionToken)`。这是宿主配置能力，不能作为工具参数或工具路由暴露；适配器必须真实呈现view并等待本次challenge。测试使用合成适配器与自动伪终端，其结果不等于真人确认验收。成员会话从当前OS UID与已配置成员的交集建立，30分钟有效；同OS账户可选择其受信配置允许的成员标签，属于同机轮流使用，不证明两个独立远程自然人的身份。

批准凭据随机生成，5分钟有效，绑定项目、完整命令（含commandId、对象、分支、修订、动作、理由、预期状态）及已显示的审阅快照。消费时再次核验成员/会话、有效期、快照及输入，凭据消费、ReviewDecision、Selection/历史、幂等收据和事件在同一事务提交；失败不消费。成功命令原样重放返回原收据，即使凭据后来过期也不新执行；换命令或参数不能重用。持久表只存凭据/会话的散列，决定/事件只引用grantId和actorId，不输出原token。成员配置在建立会话时同步至项目成员表，停用成员的已有会话不能消费凭据。

本机OS账户、核心代码、存储根和确认适配器是受信边界。这里防止普通JSON工具伪造actor/批准及越项目重放；不防御已经拥有同OS账户任意执行、伪造终端、替换代码或直接写数据库权限的恶意进程。不得把确认宿主挂到Codex工具接口；联网认证、跨设备身份及更强进程隔离仍依Q1另行施工。没有费用授权能力。

## 费用与配置授权

ProductionAuthorization冻结 `providerId / credentialRef / modelId / adapterVersion / parameterHash / targetIds / assetBindingHashes / maxRequests / maxUsageUnits / maxCost / currency / priceBasisVersion / expiresAt`。无需记录秘钥本身；模型名相同但供应商、endpoint或参数改变仍需重新授权。限额不支持的维度显式为unknown，不能以0表示；若无法给出金额上界，不声称能执行硬金额封顶的自动批次，应先获得按次数/用量的明确风险授权或报价。

P2的连续文字创作也受此边界约束：项目默认委派不自行签发ProductionAuthorization。若可信用户已授权有界候选迭代，许可还要明确允许的派生输入与调用范围；每步冻结准确目标和输入，受信网关核验它属于原授权并共用额度账本，不让Agent自行扩大范围或通过拆子计划重置额度。用户即时覆盖可撤回或收窄尚未提交的许可；扩大模型、材料、费用等边界需要相应明确授权，已明确给出的授权不重复询问。

提交前事务性占用BudgetLedger中的最坏可知金额与请求/用量额度；并行任务、重试和多个worker共用同一授权账本，同时受项目和credentialRef维度的限流约束。可用额度不足、报价失效、授权过期、目标/引用/模型越界均转waiting_approval而不调用。已知未受理的失败可以释放占用；unknown远端提交保留占用，对账完成后结算实际值或由人明确记录处理决定，不盲目归还后重试。实际费用超出已知报价时保存差异并暂停剩余提交，不伪称可追回已发生费用。

## 旧数据导入边界

旧JSON v1保留为外部兼容格式。导入收据用 `sourceSnapshot + sourceProject + sourceKind + sourceIdentity` 命名空间记录ID映射；无稳定ID的旧对象使用源路径/局部编号/内容散列组合并列冲突，不凭同名自动合并人物或地点。

编剧Markdown及current.txt读取为原始修订与旧选择证据；空占位、同号多文件、指针指向缺失文件进入隔离诊断。视觉DB只从副本读取，联合项目ID解析旧整数ID；assets按散列验证后导入，缺失文件保留缺失记录。旧job历史可以导入审计记录，**不会触发重新提交或远端轮询**。实际用户数据迁移需要独立授权，首次迁移始终输出新项目目录并留下可回退清单。

### P0c 本地解析与导入合同

本节是上述迁移边界的可执行文字子集。统一入口仍为 `Core.query` / `execute` 与单请求JSON CLI；[解析器](../src/legacy-parser.mjs)不读文件系统、不运行旧代码。[导入器](../src/imports.mjs)只向调用者明确指定的已存在项目、分支登记候选。

| 接口 | 严格字段（除type外都带projectId） | 结果 |
|---|---|---|
| query: dryRunImport | branchId, source | canImport、planHash、逐项items、diagnostics、原文artifacts摘要 |
| command: importLegacy | P0a命令信封；expectedVersion:null；payload为branchId, source, expectedPlanHash | 不可变ImportReceipt及源到目标映射 |
| query: importReceipt | receiptId | 历史收据，读取时校验所引用原文及修订blob |
| query: sourceArtifact | artifactId | 来源标签、format、contentHash及原始UTF-8 content |
| query: importMappings | namespace；可选objectId、sourceKey | 正向或按目标对象反查历次映射、准确revisionId和locator |

`source`严格为 `{namespace,sourceProject,sourceSnapshot,format,files}`。namespace是调用者显式分配并复用的旧项目UUIDv4，首次成功后绑定当前项目内的branchId、format及显式sourceProject标签；旧整数ID、标题、文件目录不能猜出项目。sourceProject是旧项目的稳定来源标签，sourceSnapshot是本次来源快照标签，二者均由调用者明确提供并随收据保存；namespace误复用于另一sourceProject会冲突，同内容跨快照则保留独立artifact/receipt及复用映射。sourceKind由format记录，sourceIdentity由每项key/locator记录。files为1～100项，所有原文合计不超过512 KiB，完整信封不超过768 KiB；每项有唯一稳定 `sourceKey`、相对路径标签 `path`、有效UTF-8文字 `content`。path只作溯源标签，不能是绝对路径或包含父目录跳转，不用来读盘。CLI沿用1 MiB请求上限；其他编码、二进制和超限输入拒绝，不能声称保留了未提供的文件字节。

支持格式及映射：

- `legacy-json-v1`：标准JSON或一个json围栏的Markdown，强制format_version=1。注册表映为Character/Location及Variant，ep_num映Episode，场次映Episode下的Document（semanticType=StoryScene），镜头映Shot并引用准确场次/人物/变体修订。原编号、JSON Pointer、行的有序出现及原字段保留在来源与text/v1候选中；场次绝不映为可复用Location。这里没有P3的VisualPlanRevision、可播放SourceSpan或AssetBinding。
- `legacy-text-a`：显式集／场／镜头标题及画面、对白、旁白、音效；`legacy-text-b`：显式集／场、可选beat、动作、对白及钩子。保留行号和有序出现，不用后一条对白覆盖前一条。格式没有人物注册表时speaker只作为未解析来源声明并给warning，不凭名字创建已确认Character。未提供时长不虚构估算；没有beat的B场保留场次Document，不虚构Shot。
- `writer-text`：TXT/Markdown正文原样存为Document候选。每文件还必须明确提供 `documentKey, version（正整数）, episodeNumber（正整数或null）`；不从含`-v1-`的文件名提取版本，不读current.txt决定采用。一个包内一个documentKey只接收一个版本，同号多文件、空正文和多版本歧义给定位诊断。多个明确文档可同包导入。

每个item展示源key/locator、kind/semanticType、名称、父来源key、正文及引用、现有objectId/revisionId（若有），并标 `create`、`reuse`、`conflict` 或 `reject`。create细分NEW_OBJECT与NEW_REVISION；冲突不自动合并同名实体，拒绝项不被悄悄跳过。任何error、冲突或拒绝阻断整包；warnings保留在预演及收据。planHash绑定完整来源、解析器版本和影响预演的目标元数据／分支状态，执行在写事务内重算；过时返回IMPORT_PLAN_STALE及新计划，不能只凭客户端的canImport写入。预演用只读数据库连接，不登记blob、收据、事件或升级旧schema；缺项目／分支不创建。

来源身份是当前项目内的显式namespace加解析出的源局部key；核心对象／修订／artifact／receipt ID均独立生成UUID。原文字节以SHA256保留，成功收据固定importerVersion、每个artifact、源locator与准确目标修订。JSON与围栏MD的等价实体可在同namespace复用对象／修订，同时保留两个原始artifact；不同namespace遇已有同名/同号目标会冲突，不凭相似内容跨项目合并。命名空间必须由调用者持续保存，不能当每次导入的随机临时值。

完全相同的来源、分支和解析器版本，即使用新commandId或在独立进程重试，也返回同一ImportReceipt及映射，不创建对象、修订或第二份导入收据；新commandId仍按P0a合同登记一条命令收据／事件，原commandId重放则连事件也不追加。历史输入在新版本导入后重放，返回其历史映射而不回退当前候选。复用时不把后来的名称、head或Selection改回源值。

writer的明确更高version可在原Document上创建子修订，前提是原导入head仍是当前候选、对象的集归属不变；相同版本改正文／换源文件、倒序版本、本地已另行返修或改集均报冲突。Selection及批准、预览、锁定不随导入移动。JSON/A/B没有足够稳定的镜头/行身份：已经导入的实体内容或集合变化返回MAPPING_REVIEW_REQUIRED，保留为需要明确身份/语义决定的输入，不猜重排、删除或替换关系；后续映射决策界面/API不在P0c。

诊断包含severity、code、sourceKey、path及适用的JSON Pointer/文本行号。错误JSON/重复键、未知版本、非法旧ID/编号、重复实体/别名、未注册或错speaker、错集场/人物变体引用、空镜头和非正/非有限时长均有诊断。超过旧15秒策略、缺时长和按字符数估算的过长对白是warning，原值不夹取；它们不是供应商上限、台词质量或保真验收。未知字段保留并报告，不执行隐式fallback。

未覆盖：旧视觉SQLite／媒体／jobs，DOCX/PDF提取，任意方言或AI整理，目录扫描、writer current.txt／notes／分叉历史自动解释、多历史版本自动排序、别名自动消歧、真实用户资产迁移。current.txt的保全与悬空指针合同仍属上文后续迁移范围，不从正文导入成功推定已迁移旧选择。P0c自身不提供完整备份恢复（由下节P0d负责）、垃圾清理、媒体schema或长项目容量验收；来源映射列表暂不分页。

## P0d 一致性备份与新目录恢复合同

当前实现是本产品schema v1/v2/v3/v4/v5的本机工程接口：[backup](../src/backup.mjs)的 `createBackup({root,projectId,destination})`、`verifyBackup(backupDirectory)`、`restoreBackup({backup,destination})` 及 [backup-cli](../src/backup-cli.mjs)。它不签发批准、不执行生产任务、不提供UI；独立于普通领域命令和Codex工具。CLI用法见 [README](../README.md)，返回单行JSON `ok/result` 或错误代码并非零退出。

**范围不随采用状态缩减。** 保存项目/对象身份及元数据，全部修订、父/准确输入、分支基线与当前分支状态，预览、批准/决定、锁定、历次采用/回退，成员历史、来源原文、命名空间、当前/历史导入映射与收据，命令收据、全部事件及SQLite序列。遍历完整 `blobs/`：所有SHA256命名文件均保存实际字节，包含未采用及未引用内容；`.pending-<UUID>`中断写入残留也逐字节保存、单列类别与校验和，不自动清理或变成可采用内容。原始来源路径只是溯源标签，恢复不读取它；已登记的内容引用必须解析到包内字节。

凭据处理是认证材料排除，不能删除作品历史：宿主配置、环境变量、`.env`/`.env.*`、`credentials.json`、`members.json`和`review-host.json`不读入包；不复制原DB页面/WAL/空闲页。`review_sessions.token_hash`以及`approval_grants.token_hash/session_hash`替换为 `backup-disabled:` 开头的不可登录关联标识。会话的成员/OS UID/过期信息与grant ID、意图/视图hash、消费记录保留；决定中的actor/grant ID、全部收据和事件原样保留。恢复后旧会话和未消费批准不可使用，须通过重新配置的可信宿主取得新会话和明确确认。该转换不改变源项目，不迁移其schema。已完成命令的幂等收据仍可返回已有结果，不能授权新动作。

正文/原文/元数据中识别到API key、token/password/secret赋值、Bearer、常见密钥格式（含Slack token）、私钥或URL内认证信息时返回 `SENSITIVE_BACKUP_CONTENT`，整包失败；不静默打码、删修订或改写字节。此检查不能识别任意未标记或编码的秘密，调用者不能把内容库作为凭据存储；已知认证存储排除不依赖模式匹配。备份不加密、不签名；SHA256证明字节完整性，不防攻击者同时重写整个包。

备份要求数据库与内容库同一一致性边界：等待并持有项目 `BEGIN IMMEDIATE` 写锁，在同一事务视图取全部关系和内容清单，复制并核对字节，生成干净DB。包格式 `workbench-backup/1` 为独立目录，包含 `metadata.sqlite`、`schema.json`、`manifest.json`、`COMPLETE` 和 `blobs/`。schema清单保存版本、建表/索引/触发器SQL；manifest记录项目ID、所有表的行数/规范化hash、DB/schema文件大小与SHA256、每个内容文件的大小/hash/类别/反向引用；COMPLETE保存manifest字节hash。未知版本、额外表/列/触发器拒绝，不猜测新数据类型或直接执行包内SQL。

以下均不能返回完整成功：内容引用缺失、散列不符、符号链接/未知文件名、清单漏项或额外文件、无COMPLETE、schema/项目不匹配、SQLite完整性/外键失败、父修订/准确输入/分支/导入映射/事件收据不一致。结构化JSON或围栏JSON中明确的URL/URI/path资源字段没有当前物化合同，报 `INCOMPLETE_EXTERNAL_REFERENCE`；未知项目目录资源（如media/）报 `UNSUPPORTED_PROJECT_RESOURCE`。正文中普通网址保持文字，不自动把描述当媒体依赖或联网抓取。失败只清理本次新建的输出，不删源文件和已有目标。

恢复只接受不存在的新存储根，父目录须存在，禁止写入备份包内；已有目录（包括原项目）、路径别名和符号链接目标不能被覆盖。先验证整包，再写 `<新根>/<项目ID>/metadata.sqlite`与全部blob；重新读取恢复结果核对项目、所有表摘要、全部字节/清单、关系、schema及禁用令牌，才返回成功。恢复没有网络代码或原根回退路径。处理中的目录在成功返回前不可作为已完成恢复使用；强制终止可能留下未完成的新目录，后续使用另一新目录，不把残留当完成，也不自动覆盖它。

本阶段保持当前作品事实的全量保全，不借此宣称未来资源合同完成：尚无图片/视频/音频AssetRevision媒体真实性、外部文件物化、供应商托管资源、声音模型/voice资源、导出交付快照或NLE编辑依赖的专用schema与闭包验证。当前库内已有不透明blob字节仍全量保留；新增资源类型须扩展清单/关系验证并通过AC13，不能默认被支持或静默排除。长期档案、全设备断电矩阵及真实项目规模属于后续验收。


## P1a 创作文档与作者合同

作品沿用Project身份；短片和连载使用同一套Document、Revision、Branch、候选和人审能力。Document始终属于一个Project，可直接归属作品，也可关联同项目一个Episode。Episode是可选的组织关系，不是剧本或作品的必经父级；核心不会自动创建占位集，不引入两套作品类型或强制制作流程。

### 用途与组织事实

`purpose`是显式枚举：`reference`资料、`intent`创作意图、`setting`设定、`outline`总纲/分集纲、`script`剧本。标题、文件名、正文、来源标签均不决定用途。一个作品/分集可有多个不同方案的剧本文档；本包不指定“唯一主剧本”，正式采用仍是分支内某对象的Selection，不由文档用途决定。

命令沿用严格的projectId/commandId/type/expectedVersion/payload信封及原子收据/事件：

| 命令 | payload（均必填） | 规则 |
|---|---|---|
| createDocument | name, purpose, episodeId | expectedVersion=null；episodeId可为null，非null必须是同项目Episode；对象/用途一同落盘 |
| organizeDocument | objectId, purpose, episodeId | expectedVersion为当前对象version；显式分类或改归属；version加1，旧收据/事件不改 |
| createEpisode | name, position | expectedVersion=null；正安全整数position在项目内唯一；仅显式命令建集 |
| orderEpisode | objectId, position | expectedVersion为当前对象version；只改指定集的顺序，version加1 |

`position`是独立组织顺序，不是ID、显示集号或数组下标，允许空隙；重复位置返回`EPISODE_POSITION_CONFLICT`，不隐式重排其他集。需要互换时可显式使用空闲位置逐项调整，本包不提供批量重排事务。P0的renameObject仍只改名称/显示编号；共享object.version令改名与组织编辑互相检测冲突。组织关系是作品元数据，跨分支共享；正文/候选/采用仍按原分支合同独立。组织修改不会创建修订、移动候选头、批准、采用、预览或锁定；历史组织关系由命令收据/事件保留，不伪装成正文修订。

正式查询均带projectId：`document({objectId})`返回原对象字段及purpose、episodeId、projectId；`documents`可按purpose及episodeId过滤（null明确筛选作品级文档，省略则不过滤）。`episode({objectId})`返回原对象字段及position；`episodes`按position升序，未指定顺序的旧集排后并按ID稳定排列。对象种类不符返回`OBJECT_KIND_MISMATCH`；不存在/跨项目ID返回`OBJECT_NOT_FOUND`，不会从别的作品查找。列表当前返回全量，60集只作合成组织验证，不代表完整规模gate。

为保持P0调用兼容，旧`createObject(Document/Episode)`及P0c导入仍可登记未分类文档/未排序集。v1～v3升级仅新增空表，不给旧文档猜用途、不从displayNumber推导顺序、不创建Episode。查询用`purpose=unspecified`或`position=null`明确报告尚未成立的事实；用途不可通过新创作命令写成unspecified，旧对象可用organizeDocument/orderEpisode显式补齐。P0c已有semanticType和源locator原样保留，不能自动升级为新创作语义。

### 可信人工修订

[Core](../src/core.mjs)新增`executeHumanRevision(createRevisionCommand, sessionToken)`；命令的字段、内容限制、expectedHead、父链/输入、候选和不可变语义与原createRevision完全相同。会话仍由P0本机受信宿主配置成员和OS UID后以openReviewSession建立。此入口在同一写事务中验证项目内会话、有效期及成员活动状态，再由服务生成`author={kind:"human",actorId,name,osUid}`；name和osUid是该已验证会话的作者快照，actorId为稳定成员身份。客户端不能提交author/actorId/name冒充作者，原普通execute和导入不被改标为human。

人工编辑不需要人审批准令牌，也不会签发批准；其结果只是新候选。工具入口、成员编辑和人审决定各有不同权限含义。人工命令幂等指纹绑定成员actorId及人工模式；同一成员的新有效会话可重放，其他成员或普通工具重用该commandId返回`IDEMPOTENCY_CONFLICT`；过期/撤销/跨项目/伪造会话即使请求已有收据也拒绝。sessionToken及其散列不写入编辑收据或事件。事件失败回滚修订行、作者、候选头和收据；内容库存留的未引用字节仍按P0保全。

该接口供本机受信应用宿主后续接入编辑器，不开放为普通JSON CLI命令，不将成员配置/会话签发暴露给Codex工具。身份可信程度沿用P0的OS账户与宿主边界；它证明修订来自验证过的成员会话，不证明逐字人工键入，不构成联网登录或恶意同OS账户进程隔离。两成员合成会话不冒充真人试用。

### 恢复与既有语义

schema v4新增document_purposes与episode_positions，既有objects.parent_id仍是唯一文档Episode关系。备份支持v1～v4准确schema，逐表保存用途/顺序/归属、不可变人工作者及成员事实，校验对象类型、父集与成员引用。认证材料继续排除，旧编辑会话恢复后也失效；新会话能继续编辑或重放本人已完成命令。旧tool/导入作者、原始内容、收据、采用与批准历史不改写。

人审历史查询改按已有events.sequence，经grant.used_command关联决定排序，避免SQLite隐式rowid在逻辑恢复后改变顺序；决定数据本身不迁移。这确保正式查询恢复前后一致。P0全部事务/不可变/分支/预览/批准/采用/锁定/回退/备份约束继续适用。验收范围由[delivery](delivery.md#p1a-创作文档与作者合同)限定，证据见[E18](evidence/README.md#e18-p1a-创作文档与作者合同)。
## P1b 单人最小创作闭环

P1b阶段的本机受信工作区消费P0/P1a事实，当时不新增schema、第二份正文或采用状态；P1d下节扩展工作草稿和文档新写法，采用状态仍唯一。`workspaceDocument(projectId, branchId, objectId)`在同一SQLite读事务返回作品、Document用途/归属、可选Episode、工作线、候选/采用状态、修订、人审及选择历史。短片直接进入作品级Document；分集仅在已存在关联时展示，不创建占位集。

启动器使用当前OS账户拥有、非符号链接且无组/其他用户权限的私有配置，固定一个成员actorId和每作品的已有branchId。成员必须属于该作品且uid对应当前OS用户；宿主按P0规则建立成员会话。浏览器不能传作者姓名、actorId、成员配置、数据根或通用命令；人工保存经`executeHumanRevision`派生作者。配置不是联网身份认证，也不抵御同OS账户任意执行或直接改库的进程。

工作区只监听127.0.0.1随机端口；启动地址片段携带临时访问密钥，连接后从地址移除，设置HttpOnly/SameSite=Strict会话cookie。接口核对Host、Origin和JSON类型；固定路由只提供作品/文档查询、保存、准备审阅及确认。访问密钥、cookie、成员会话及批准token不得存入证据或版本控制；批准token始终只在宿主内使用。

编辑器读取具体候选head作为保存基线；保存提交commandId、expectedHead、text，准确父修订与输入引用由宿主从该基线派生。旧Revision不可变，保存只形成新候选，不改变selection。浏览器内同次失败重试保留commandId；过时头、失效成员或事件写入失败由原Core拒绝/回滚，不覆盖用户输入。不保证退出瞬间请求是否已经送达，重开后以正式查询为准。

历史比较的左右选择均绑定完整revisionId，并显示作者、父修订及正文；逐行位置高亮仅辅助比较，不推断语义合并。批准与采用是两个明确动作，均作用于右侧指定修订。准备阶段调用原`confirmReview`，冻结显示目标正文/身份/当前采用/理由及完整事实，等待输入确认短语；仅打开或取消不会产生批准/采用。确认后原Core再次验证快照、成员和一次性授权，采用仍要求准确修订已批准。确认后保留所选比较ID，不能把较旧候选悄悄替换为最新候选。

待确认只存在宿主内存，五分钟失效，停机即取消；成员会话沿用P0三十分钟时限，本轮没有续期交互，过期时提示先复制未保存正文再重启受信宿主。P1b原始边界是页面切换/关闭对未保存内容提示；未保存正文仅在页面内存，不写localStorage或草稿表。P1d已替代此内存限定，恢复规则以下节为准。强制关闭丢弃该缓冲区，已保存修订、未采用候选、作者与采用决定不受影响。地址仅保留作品/文档身份，关闭重开重新查询正式事实，再以最新候选续写。

本包不提供作品建模UI、分支/合并、解锁、保留过时输入基线审批、多成员冲突或跨设备交互。被锁定或输入过时的采用保持原Core拒绝，不绕过保证。工作区是可替换的验证载体，完整人审方式与最终布局未冻结。备份仍使用P0全事实/全部内容合同；本包无新持久表或旧数据升级，浏览器写入后的恢复须核对全部表、blob和`workspaceDocument`查询，详见[E19](evidence/README.md#e19-p1b-单人最小创作闭环)。

## P1c 作品组织与连续阅读

P1c沿用P1a组织事实与P1b本机工作区。`workspaceOverview(projectId, branchId)`在一个SQLite读事务内返回作品、工作线、全量文档（用途、可选episodeId、分支状态）及分集（稳定ID、position、显式关联的scriptIds）。`workspaceReading(projectId, branchId)`在同一读事务内进一步返回作品级剧本组和按正式position排列的分集组；未排序的旧集仍标记position=null，不把ID、标题或显示编号解释为顺序。

每个阅读片段包含Document、准确revisionId、完整Revision及isAdopted。仅取指定工作线的selection，缺少采用则revisionId/revision为null且isAdopted=false；不以head或preview补齐。正文仍由原内容库按散列核验。阅读请求不产生修订、预览、采用、事件、收据、内容blob或新持久表。视图是本次读取的快照；再次读取时重新核对正式事实，不声称实时同步。候选只在具体文档编辑/比较中查看，本包不提供混合候选的连续阅读。

一个Episode允许多个剧本文档，均明确列为独立方案，不引入唯一主剧本选择或方案优先级。没有关联剧本、没有正式采用、未指定顺序均是可见缺口。作品级剧本单独列出，不虚构Episode或分集位置；其他用途的文档从完整目录定位并进入同一文档阅读/编辑界面。

本机接口增加严格的`/api/overview`、`/api/reading`（仅projectId），以及`/api/order-episode`、`/api/organize-document`。后两者仅将projectId/objectId/commandId/expectedVersion及对应position或purpose/episodeId转成P1a既有命令；继承同源/访问cookie/配置作品范围，不能提供任意命令、作者、工作线或路径。界面显示影响目标与关系前后值；归属变更从旧集的派生列表移出并进入新集，两个Episode对象本身不变。顺序冲突、过时version、事务失败原样拒绝；无隐式重排。丢失响应时用原commandId重试。

组织跨分支共享，文档正式采用仍只看Core分支selection；从阅读片段进入文档时对照目标保持该准确revision，编辑基线仍明确显示最新候选。保存、批准和采用继续分离。详情与9项验收gate见[delivery](delivery.md#p1c-作品组织与连续阅读)。不实现批量重排、主剧本决定、分支化组织、P1d/P1e或P2。


## P1d 工作草稿、版本留存与创作分叉

### 文稿回收站

普通文字文稿可由具有 `organize` 权限的真人移入回收站及恢复；不提供永久删除。原 Document、全部成员草稿、Revision、候选、来源与创作安排引用保持原身份。生命周期使用同库原命令收据和事件，不另建正文或版本系统。确认冻结该稿的版本、草稿、引用、执行和回收状态；提交时在同一事务内核对，旧确认不能删除刚保存的新内容，同键重试只返回原结果。正常文件列表隐藏回收稿，准确历史读取仍可用，编辑须先恢复。

活动生成或尚待确认的返回阻止移入；没有在途结果且旧额度已耗尽、授权已撤销或相应控制已暂停的待写目标可以移入。当前创作安排若引用回收稿，明确要求先恢复，不能偷偷换稿或补建空壳。恢复保留身份与原事实，但不复活移入前的生成授权；继续写作须重新明确委派。备份恢复包含生命周期并校验原身份、事件链和收据。媒体、视听方案及剪辑方案不属于此文稿回收入口。

工作草稿是可更新的防丢状态，不属于Revision或候选。P1d原合同每个Document/创作方向一份当前草稿；P1e下节扩为每成员一份，可为空，UTF-8正文上限512 KiB。草稿持久化准确baseRevisionId（首次无版本时为null）、text、单调version及可信human作者；不依赖Episode，不修改既有revision、head、preview或selection。自动保存只更新草稿，收据/事件仅含对象、方向、起点和草稿写入计数，不持久保留每次草稿正文快照。该计数不用于身份或历史展示。

可信宿主通过`executeHumanRevision(command, sessionToken)`执行以下命令，外层沿用projectId/commandId/type/expectedVersion=null/payload。所有新命令必须校验活跃成员会话，普通execute不能写入；重放也校验身份，收据绑定成员而非会话token。浏览器不能自报作者或homeBranchId，宿主由私有配置补入正式工作线。

| 命令 | payload | 合同 |
|---|---|---|
| saveDraft | homeBranchId, branchId, objectId, baseRevisionId, expectedDraftVersion, text | 首次计数为0；后续要求计数、起点、作者匹配；同一事务更新草稿、元数据收据和事件 |
| saveDraftVersion | homeBranchId, branchId, objectId, expectedDraftVersion，可选versionName | 原子读取已保存草稿，要求head仍等于其起点；以起点为父修订、继承准确inputs，生成UUIDv4 Revision及human作者，更新本方向head和草稿起点/计数；名称按下节v20合同同事务保存，采用不变 |
| createDirection | homeBranchId, objectId, sourceRevisionId, name | 来源须为本Document的任意既有Revision；创建新方向及对应草稿，以source为起点/head；不创建Revision、不复制其他文档或采用、不改变原路径 |

保存版本拒绝空白正文以及与起点正文完全相同的重复留存（DRAFT_UNCHANGED）；不同内容的显式留存产生唯一不可变Revision。相同commandId重试返回同一结果，不能多建版本/方向。DRAFT_CONFLICT拒绝过时计数，DRAFT_BASE_CONFLICT拒绝起点漂移，DRAFT_OWNER_MISMATCH拒绝另一成员覆盖该草稿，DIRECTION_NOT_FOUND拒绝跨文档/工作线方向；旧入口推进head后显式留存报HEAD_CONFLICT，已保存草稿仍保留，须人工核对。P1d阶段仅拒绝覆盖；P1e下节增加成员隔离和持久冲突正文。

workspaceDocument在原读事务中增加directions：原写法及各命名新写法的稳定branchId、sourceRevisionId、创建者、head和draft。底层新Branch只承载该文档，不调用P0复制全工作线状态的createBranch。原P0分支能力及多父修订合同保留，但当前UI不提供自动/三方合并。名称可重复，身份和父子关系始终为不可复用UUID，禁止更新/删除Revision的原触发器继续有效。界面没有V1/V2身份映射；顺序、命名或文档显示编号改变不能重绑revisionId。

界面停顿约350ms后自动保存，也可明确“保存工作草稿”。显示“草稿已保存”意味着服务已提交该文本；在保存过程中继续输入会顺序补存，未确认文本仍显示待保存。“保存版本”先确认草稿持久化再留存；只有保存版本才新增历史候选。历史可按两个明确revisionId回看/逐行位置比较；右侧选择任意历史节点后“从右侧版本尝试新写法”，原草稿/后续版本保留，可通过写法选择器继续任一方向。切换方向不是采用；批准/采用仍针对右侧准确Revision，通过现有人审确认写入配置工作线的正式selection。连续阅读不消费草稿或当前编辑方向。

恢复范围是服务已确认的SQLite草稿、方向及来源：正常关页、浏览器强退、宿主关闭重启和P0新目录备份恢复后均可查询；地址中的direction仅帮助回到同一写法，丢失地址也能在文档内选择保存的方向。不写localStorage，不保证未确认输入、关闭瞬间送达、未落盘内存、存储损坏、设备遗失或完整断电矩阵。响应丢失可在原页面重试同一命令；重开后查询数据库事实，不猜测请求成败。成员会话过期/写入失败须保留页面文字，复制后重启并核对；没有自动续期、双设备同步或异常后伪报成功。

schema v5只增creative_directions和working_drafts两表，旧v4升级为空表，不猜旧版本对应写法或制造草稿；v1～v3沿既有升级路径。P0备份支持v1～v5精确schema，草稿正文随SQLite全表快照保存，校验文档/来源/作者关系及结构化外部引用，认证令牌仍排除；新增事实恢复须与原全表/blob和正式查询一致。旧备份不在导出时升级。

暂不建设草稿历史清理、方向删除/隐藏/重排、版本命名/归档、作品级全剧Snapshot/Baseline、复杂合并或P2 AI；P1e协作见下节。命名和长历史展示、是否需要更高阶内容组合、自动保存节奏/保留策略与真人长期使用效果仍待验证；现有UI仅作行为验收载体。


### U2 故事路线与独立 AI 草稿

schema v23 只增加 `story_routes`、`story_route_documents`、`story_route_directions`、`story_route_plans`、`story_route_threads` 和 `story_ai_origins` 关联。Document、Revision、Branch、成员草稿、原计划及 Run/WorkItem/Attempt 仍是原权威。路线选稿不写正式 Selection；改名不改对象、准确来源或正文。旧库按可信 home branch 登记默认路线，不猜跨文稿的旧写法组合；未归属其他路线的旧 creative_directions 可从默认历程发现，明确继续时才登记必要关联。

路线分岔冻结全路线保存稿及状态 token，草稿留在原处。继承位置在首次明确编辑时建立独立方向；新路线的空白目标同样有独立方向，不伪造 Revision。`selectStoryRevision` 与 `resumeStoryDirection` 带预期文稿关联版本，保留旧方向及其全部成员草稿；`carryReferences` 只决定新草稿的 inputs，不能改其他文稿的路线绑定。当前路线版本通过其选中方向的实际 head 投影，历史固定引用始终指向原 Revision。读历史是有上限的元数据分页，准确正文另读；未选中的方向不随普通切稿读取全部草稿正文。

新多稿／单稿安排必须先登记不可变路线归属，再创建原计划版本，不能把已有无关联计划后置改绑。所有非 basis 目标须为该路线所有的方向；共享旧稿只能是准确 basis。原 Core 入口同样禁止无路线安排写非默认路线方向。已关联路线计划的 basis 不能领取生成权；无关联旧计划及旧备份仍按其原合同解释。计划选用与路线选稿分别显式保存，改选后依原依赖冻结实际后继、原授权和新共享额度，不另建调度系统。

`prepareStoryDraft` 以原命令键记录完整意图，再组合独立方向、原计划、准确起点与参考；部分失败按原键核对。选段的 `story-rewrite/v1` 冻结完整源 Revision、Unicode 码点 start/length/quote；返回只含替换文本，系统验证准确原文后组成完整 Candidate v2，范围外字节不变。无法映射的富文本选区拒绝猜测。人工来源与明确额外资料按准确版本进入生成快照；不因当前路线已有新稿而替换。

单稿准备与生成开始是两个原命令。明确失败且同一命令的只读受理核对确认无日志、无部分步骤时，客户端才可按快照比较移除该待核对项；开始未受理不会撤掉已准备计划／方向，下一次开始须重新明确确认当前配置。未知发送、核对失败或任何已记录步骤都保留原键与原输入；待核对期间只续办原开始请求，显示其冻结配置，不另开第二份授权。默认路线兼容升级前浏览器键时，只移动本机恢复入口，旧讨论、文件导入和创作请求的冻结封包不补写 routeId，不改旧指纹；多稿的开始、挂稿与接手同样按原计划、目标与方法核对，其他路线不能认领。

`story_ai_origins` 给每份原 Candidate 登记同文稿稳定序号及其实际 expectedHead 起点，序号与 revision_names 的人工／保存稿编号独立。重复请求、读取或重开不重编号；来源可能是准确人工稿、已有 AI 稿或真实空白。没有第二正文或运行状态。生成时人工方向照常保存；选 AI 稿前确认保存成功，原方向通过持久关联保持可发现，客户端只记就近入口标识。未知先核对，停止后或待核对后的迟到原文留在原执行交付记录，不成为已接受 Revision 或替换人工稿。

讨论的可选 routeId 冻结在原请求和线程关联中，按成员／作品／对象／路线隔离；旧讨论留在默认路线，不复制全文。制作的新选稿读路线准确当前稿，安排交接固定原 plan/binding/revision；旧制作方案不重新绑定。各服务的 home branch 由受信入口注入，客户端不得覆盖；原权限、审阅、回收及输入资格保持。

作品文件的 `filesOnly` 导航投影复用原登记类型及素材语义端口，只返回组织元数据，不预载版本历程或正文、不授予任何写入权限。导入用 `createStoryDocument` 与该方向原草稿 CAS 保留文件字节，丢回执重放原步骤；不先写默认方向再补关联。继承创意资料的追加预览不能建立方向或保存草稿，须已有本路线独立方向才可确认追加。

v23 备份保留全部新增关联与原事实／字节，独立核对事件、原命令收据和最终投影，反向拒绝关联缺行、选稿回退、序号错位与跨路线可写目标。无事件的默认迁移、旧备份 schema 及旧计划解释保留；恢复不会复制授权或自动生成。只读偏好和本机未确认缓冲仍不是另一份作品库。

### U2 版本名称与稳定显示编号

schema v20的`revision_names`为每条Revision登记同项目/对象的稳定正整数`versionNumber`、可编辑`versionName`及`nameVersion`。默认名为“版本 N”，用户名称去除首尾空白后为1～120个Unicode码点，不接受控制字符或无效Unicode；名称可以重复，不参与Revision身份、正文hash、来源、人审或采用判断。

新增Revision与默认名称同事务登记；`retainVersion`可传`versionName`，与草稿留存原子完成。可信人工命令`renameRevision`接收objectId、revisionId、expectedNameVersion、versionName；应用层要求edit许可，命令收据绑定成员并沿原commandId幂等。过时名称计数返回`REVISION_NAME_CONFLICT`，不覆盖他人新名称。普通Core入口与Agent工具不能改名，原不可变Revision行不更新。

v19升级在原立即事务锁内先按父修订关系排序，再用既有事件顺序及稳定ID解并列，登记一次默认编号；编号只作稳定显示，不宣称精确创建时间。原修订、草稿、人审、采用、讨论和内容字节保持。`workspaceDocument.revisions`加性返回名称三字段，`revisionSources`在同一读事务投影准确上游引用的名称，不额外取来源正文；备份校验全覆盖、所属对象、唯一编号、名称计数、合法文本与实际UTF-8字节，恢复保留名称；旧v1～v19备份保持原schema。

## P1e 小团队协作与冲突保护

以下为 P1e 历史合同。本机浏览器的固定会话/批准期限及日常重入要求已由本文开头“U2 本机持续会话与操作权限”替代，不应据此新增倒计时或续领入口；成员隔离、当前权限核验、真实决定、冲突与恢复认证失效保障保留。独立工程 CLI 的凭据行为按其实际接口核验，不因本注释放宽。

P1e复用同一Project/Document/Revision/Branch/人审核心，Episode仍可为空。成员为稳定UUID集合，通常1～5人只是使用预期，不是schema或权限上限。独立会话与多个浏览器客户端连接同一127.0.0.1权威服务，不建立客户端作品事实库，也不支持两个设备直接写同步盘数据库。

受信启动配置兼容原单成员`actorId`；多人使用`actorIds:[UUID,...]`，每个project提供`members:[{actorId,name,uid},...]`和`access:[{actorId,actions:[...]}]`。actions只允许`edit`（草稿、留存、新写法）、`organize`、`approveRevision`、`adoptRevision`；空数组表示只读，未列入该作品access表示无访问权。多人配置必须显式列出许可，不能省略后自动给予全员采用权；旧单成员配置保留原P0/P1b已有许可。此宿主配置不是最终团队治理制度，不引入导演/编剧/审阅者角色、不因成员存在要求其会签，也不冻结一人采用或多人会签规则。

启动器由当前受信OS账户根据完整成员配置建立P0会话，并为每个成员生成独立随机启动密钥。操作者须分别私下交付给对应成员；获准成员UID须对应此本机启动账户。连接接口只接收凭据，不接收身份声明；随机cookie绑定该服务内的成员及项目集合。同一浏览器配置已有另一成员cookie时拒绝切换（SESSION_MEMBER_MISMATCH），使用独立浏览器配置隔离。每个新连接具有独立access，待人审确认绑定发起access；其他客户端即使得到reviewId/challenge也不能代确认。服务重启后访问凭据失效；P0成员会话仍30分钟，批准仍5分钟，恢复后旧认证材料失效。

所有HTTP读写核对有效成员及作品范围；编辑和组织分别经过`executeHumanRevision`、`executeHumanOrganization`验证会话，作者/操作者由同一事务生成，幂等收据绑定actorId。组织命令继续检查expectedVersion，结果和事件增加operator快照。客户端自报姓名、actorId、author或批准token被拒绝。`queryForMember(query,sessionToken)`在读事务内验证成员；workspaceDocument只提供该成员草稿和冲突正文，修订/正式采用/来源/人审历史为共同事实。受信工程`query`可查全部成员草稿（directions.drafts）；有多份时兼容字段draft为null，不猜当前成员。普通CLI不能签发会话或人审。

schema v6将working_drafts主键扩为`(branch_id,object_id,actor_id)`，actor_id由可信作者派生；v5迁移保留原作者、正文、准确baseRevisionId与version，不把草稿重新分配给新启动成员。每名成员拥有自己的草稿，saveDraft只比较自己的计数和起点；另一成员推进head不自动重绑已有草稿。显式saveDraftVersion还要求共同head等于草稿base，沿准确父revision和inputs留存。分叉沿P1d创建独立方向及创建者自己的草稿，不复制或改动他人的草稿、修订与采用。

| 冲突 | 持久化及用户行为 |
|---|---|
| DRAFT_CONFLICT | 同成员另一窗口已推进草稿计数；拒绝旧计数覆盖，将此次请求携带的正文保留为独立冲突记录 |
| DRAFT_BASE_CONFLICT | 初次自动保存或请求使用的起点与当前可写草稿基线不符；保留提交正文及其准确旧基线（允许null） |
| HEAD_CONFLICT | 显式留存基于过时共同head；保留成员已确认草稿；兼容人工createRevision失败时保留本次提交正文 |

这些有效人工Document编辑冲突写入不可变`edit_conflicts`：稳定recoveryId、commandId、文档/方向、成员和作者快照、原base、观察到的head、预期/观察草稿计数、错误类型及原文字节。冲突保全和元数据收据/事件在同一事务提交，随后Core抛出原冲突码及recoveryId，HTTP返回409。与一般失败回滚区别在于只提交“冲突正文已保留”事实，不新增Revision、不移动任何head/selection或覆盖现有草稿。收据绑定成员，同键重试仍返回相同冲突ID；写入/事件失败则全部回滚，不谎称已保留。saveDraftVersion请求本身无正文，计数冲突时保存当前已确认草稿及两个计数；旧请求对应内容若已留存可查revision，自动保存的竞争正文由其自身saveDraft冲突保全。

界面保留当前编辑文字并展示“我的冲突保留内容”，列出作者、起点、当时共同head及可复制全文。普通关页、强退、服务重启后重新读取可取回；用户可复制全文，从准确历史节点创建新写法后粘贴、保存版本，仍需单独审阅/采用。空起点冲突可复制全文后人工选择后续写法；系统不自动补造历史Revision或合并正文。尚未送达/未确认输入仍沿P1d边界，不保证任意断电。冲突记录不自动删除，保留/归档策略未冻结。

P0备份白名单扩到v6，保全成员、作者、方向、决定及冲突正文/关联，验证actor列与作者一致、同文档revision引用、冲突收据/事件一致；排除启动密钥、cookie、宿主配置和原会话/批准散列。v1～v5旧包不在备份时升级；恢复到新根后再按既有升级路径打开。验收须在OS禁原根/禁网络下比较所有表、blob及正式查询；三成员新会话再次读取自己的草稿与共同历史。

自然人身份仍由受信操作者交付凭据确定，此实现证明请求绑定经授权的成员会话，不证明远程实名或抵御同OS账户任意执行者。远程/局域网拓扑、会话续期、通知、草稿主动分享、冲突内容归档、跨设备离线、团队采用权/会签及长历史可用性均需后续真实使用决定，不纳入P2或工业协作。

## 连续创作与材料来源的规划合同

本节是2026-10-27校准后的目标合同，当前已实施部分见下方增量合同；其余由[delivery P2j～P2m/P3c](delivery.md#校准后的连续创作施工承接)分包交付，不把目标描述当作字段/API/schema已完成。旧P2a/c和AR-01请求仍按其原版本解释；实现须兼容原指纹、收据及历史证据，不能重解释旧数据。下列语义先固定，存储与接口的最小增量由施工设计确定。

| 事实或关系 | 责任与不变量 |
|---|---|
| 材料准确引用与新鲜度条件 | 引用固定Project/Document/Revision及内容；另记录本次按当前正式采用、当前探索起点还是明确保留历史依据使用。准备和执行分别核验声明的条件，禁止自动取最新head。旧快照/旧采用不授予继续执行；明确保留旧依据也须当前范围许可。目标改写的expectedHead、材料基线、人审保留旧输入是三种检查，不能混用 |
| 人工稿来源 | 成员明确选择依据后，新留存Revision保存其inputs；不从阅读、聊天或模型猜测推断。空白稿可暂未声明，旧稿可显式更新来源，仅来源改变也能留新修订；旧inputs及父链不改写。成员草稿中未留版的来源选择与正文同受CAS/恢复保护，不形成第二正文权威；旧调用省略来源仍按原继承规则 |
| 讨论/笔记到作品 | 来源包括成员可访问的确切消息/片段或明确选择的笔记当时内容，交接须可预览并由受信成员动作落实。只保存明确转交内容及可保留的来源依据；不扫描Vault、不自动附带整段私聊/其他材料、不改原笔记。已有讨论与笔记仍不直接获得草稿/版本/人审写权 |
| 创作计划 | 表达用户指定成果、角色文稿、准确已有成果、依赖、派生范围及交付/返回条件；工作台/Agent提出并组织关系，受信请求落实，用户不用手填技术边。Document/Revision保存正文，原Run/WorkItem/Attempt及事件保存执行事实；计划引用它们，不复制版本、任务终态或采用指针。人工完成绑定确切成果，不伪造成功Run。计划留存/激活/执行授权分别表达但不强制三次审批；保存计划不生成 |
| 目标与未来产物 | 目标文稿/可选Episode由已有受信成员创建/组织权限明确建立或选择，模型不能自行任意建项目/扩目标。下游使用未来产物须由有界计划声明生产目标、允许输出和用途，产物到达后冻结确切Revision/子快照再激活；不能把旧descendants范围当跨文稿通配符。不满足范围、来源或控制时阻断，不由模型补造许可 |
| 人工与自动切换 | 同一目标可人工完成、挂已有成果、连续执行或局部接手；工程包顺序不成为用户固定流程。接管在适用范围取消后继提交权、保留已提交事实及late；无关已授权项可继续。重新委派从成员指定的真实保存稿及方向开始，逐项核当前权限/材料/额度，不改主线、不复活旧控制或成功任务 |
| 连续性资料与摘要 | 最小人物状态/时间/伏笔等资料和摘要均引用准确原文/范围；它们是可修订的创作材料，不是自动生成的真值或外部记忆库。上下文选择有界，摘要可回查原文但仍受授权/输入预算约束；原文变化显式提示摘要/派生影响，旧资料保留 |
| 机器审查与局部修订 | 机器问题/建议绑定准确Revision、段落/来源和产生依据；人的处理意见、后继修改与复查可追溯。机器意见不签ReviewDecision，不移动Selection；新head不能令旧问题消失。检查/返修的调用消耗仍属原有界授权，失败或次数耗尽不等于通过 |
| 制作交接 | 从本次准确选用的剧本到实体/别名/场次/镜头/声音需求是新提案，保留覆盖、次序/次数、歧义和改编差异；不覆盖源稿或旧资产。P3c/P4须交付下节的新输入模式，使授权内中间成果可跨制作阶段继续；不能把人工采用保留为自动路径的隐含前置，也不能在增量实现前绕开旧守卫 |

计划新增关系与审查来源须纳入同一备份闭包；恢复不自动调用模型。问题/计划的记录可以有必要持久元数据，但不得另建与Revision、Run或Selection相竞争的事实源。部分创建/激活若跨现有命令，保存稳定子请求及中间结果，可重放/核对，不宣称跨命令天然原子。全部原权限、项目隔离、锁定、事务内认证/占额和恢复不变量继续适用。

原`context-request/v1`只定义adopted/exploration；当前v2增加固定输入，v3以显式计划授权绑定跨目标未来成果。执行资格按请求版本区分：旧v1/v2路径仍只接受full；已实现的v3创作路径允许准确授权的full、summary和excerpt材料，P2m协调器已组织来源化摘要及片段。所有材料必须实际included，同一文档不能重复入选，已有写作目标仍须为绑定expectedHead的full/exploration起点；无目标修订的首稿仅在expectedHead为null、未载入目标且maxIterations为1时走原有界例外；摘要及原文来源均须匹配授权绑定，不因快照能表达某种形式就推定任意请求可执行。允许实现选择版本化结构和具体协调方式；不允许以放松旧守卫替代新合同。验收分别由P2j材料/人工来源、P2k交接/计划、P2l执行/接管、P2m上下文/审查和P3c转换承担。

### 授权选用与人工认可的合同演进

**目标已确认，文字及P3c/P4授权选用已接入，完整装配与成片交付尚未完成。** [A33](DECISIONS.md#a33-自动推进到指定成果与人审认可分离)要求一次明确授权可做到指定的可审阅成果。P4旧请求/人工采用路径仍核已采用方案及其Selection输入；已实现的新输入模式按准确绑定、来源字节、范围和当前许可核验，不以缺少人审本身拒绝，不替人写批准/采用。具体模式及受影响入口见下文P4输入合同。P5a正式看片/人审仍按其现行采用前置；后续装配与成片交付须分别补兼容合同及验证，不从P4已接入推定全链完成，也不放宽旧请求保护或新增平行系统。

| 责任 | 新合同必须保持的语义 |
|---|---|
| 人的认可 | ReviewDecision/Selection保留真实成员对准确成果的审阅/采用；模型、调度器和导出器不代签，不因成功、评分或本次选用自动移动正式Selection |
| 本次选用 | 自动或人工为明确目标/用途选择已有或本次新产出的准确Revision，记录选择者/执行来源、理由/策略、授权依据及替换关系；依据可来自用户指令或已声明策略，不要求逐项填表。它是计划与派生输入的绑定，不是另一个全局current或“已批准”状态；目标可到剧本，也可在P3～P5承接后到可看成片 |
| 唯一事实与装配 | 选用记录纳入原同库计划关系、上下文及执行事件，子快照、Revision inputs、媒体清单与EditPlan引用同一绑定，不各自保存可独立漂移的选用指针。Core仍统一版本、采用和任务；无第二素材/版本/任务库，显示由应用投影 |
| 当前输入资格 | 人工采用模式沿原Selection条件；授权选用模式核本次准确绑定、当前控制、材料/未来生产者与用途许可、类型及真实字节。缺人审本身不拒绝后者；缺来源、损坏、错项目、越范围、失效绑定仍拒绝，不以最新head或“同属作品”补齐 |
| 有界未来成果 | 一次请求可明确目标范围、允许的中间成果和后继用途；产出后冻结准确引用再激活，不让Agent任意扩大文稿、媒介、provider或调用额度。原预算/Attempt共用，失败/unknown/late不能因有文件而自动恢复提交权 |
| 介入与替换 | 用户对本次工作的指定、拒用、锁定、接管和先审条件优先；自动选择不能绕过。替换产生可追溯的新绑定，旧成果/已提交事实保留；仅阻断或重算实际依赖后继，不改无关任务，不把旧快照重解释为新选择 |
| 交付与审阅 | 输出按本次准确绑定冻结，并呈现人工已认可/自动选用待审阅等真实状态。达到指定技术可用的成果即可交回查看/下载，不再以人工采用作最后隐藏关卡；未解决缺口或额度耗尽明确交回部分成果，不冒称创作通过 |

新模式须用显式版本或兼容分支表达，不能把旧`exploration`、旧retain人审或旧ProductionAuthorization静默扩成跨媒体许可；历史指纹/收据/快照/决定保持可解释。涉及新的关系事实、控制粒度或schema时，当包承担并发、幂等、迁移及独立恢复验证。计划选择与每次执行分别核当前条件，不能把读取投影当事务授权。恢复先重建原计划/选用/任务，再核许可；不自动重发未知或成功项。

此合同不降低媒体真实性、台词/身份/时间映射及输出校验，也不承诺自动选择必然符合审美。分包验收须证明“无中间人审仍可在授权内继续”与“范围外仍阻断”同时成立；原人工采用路径继续可用。用户另行审阅自动成果时，新模式人审须核确切选用依据和影响，不强制先逐项认可所有上游，也不回填上游已获认可。用户明确要求在某处审核时须等待，但工程阶段编号本身不是审核请求。

### P2j 当前增量合同

`writing-request/v2` 的材料为 `{documentId,revisionId,descendants,baseline}`，baseline为adopted/exploration/fixed；后者只固定参考，不免除目标准确head或当前材料授权。应用形成 `context-request/v2`，保留v1渲染与历史解释。空白稿使用同一control_records中的 `delegate-empty/v1`：只对真实空目标首次/新明确请求局部委派，既有接管/暂停/取消不能借空head绕过；已有稿仍须准确保存起点。`recordWritingPreparation` 在控制副作用前绑定完整请求、配置与成员；同键续办原子步骤，部分失败可读取已落账步骤，旧部分准备不能静默换成新协议。

v21在working_drafts/edit_conflicts增加可空source_inputs。null是旧继承语义，[]是显式清空；明确选择由领域读出准确内容hash，来源及正文共用原CAS。saveDraft省略inputs保留已确认选择或原继承，显式inputs由准确已保存文字修订组成，拒绝自身/错对象/重复来源。留版以原Revision.inputs保存；来源单独变化可留版，原Revision不回写。冲突保留当时来源意图；来源确认回执绑定hash，备份独立核来源闭包及最后事件序号，不依赖当前head/Selection。未送达选择仍只是成员未确认缓冲。

### P2k/l 当前增量合同

同库v22的`creation_requests`先保存完整操作意图，再以稳定子命令执行跨命令组织/激活；部分失败核原键，不自动换条件。`creation_plan_versions`为不可变计划版本；目标引用真实Document、方向、当时Episode范围、用途和后继。`creation_plan_bindings`保存准确Revision/hash、自动或人工身份、选择理由、替换及原Candidate/授权；正文不进入关系表，人工挂稿不制造Run，也不移动Selection。`creation_transfers`保存明确交接的原消息/笔记身份、范围及内容依据，原文仍是Revision。多份来源可保存为同一文稿；collection记录逐项原来源及其在新Revision中的码点位置/长度，旧单源记录原义保留。向已有创意资料追加须冻结目标方向、head及成员草稿版本，保全草稿全文和inputs，原CAS拒绝并发覆盖；重试沿原操作及子命令收据，不重新拼接或重复追加。`creation_plan_executions`只关联原Run，不复制任务终态。问题/处理历史保留准确码点引用；实际机器复查和局部返修按下节P2m当前合同执行。

`creation-authorization/v1`是原ProductionAuthorization的显式扩展：冻结计划版本、目标、准确起点和已有binding许可；全目标共用原maxCalls/maxConcurrent与输入输出限制。`context-request/v3`固定本项计划/授权/目标及实际绑定，只允许该计划声明的先祖既有成果或同次授权接受的未来成果。新子快照、原Candidate和Revision.inputs使用相同准确来源，自动选用不伪造人工认可。原v1/v2、descendants与旧指纹不扩义。

接手在原控制记录中立即围住本项目标和实际后继，晚到结果保留但不得覆盖人工head。更换人工稿或方向产生明确替换关系，续委派从准确保存起点核当前权限与新总额度。对尚未出稿、因上游接手暂停的后继，`resume-plan-empty/v1`只接受新明确创作请求所冻结的空起点和目标；已有接管/取消或非空head不能借此复活。已成功不重发，unknown只能沿原执行核对；关页不改变任务，只有显式宿主启动恢复仍有效授权，独立备份恢复不派发。

v21→v22事务升级及多开并发保全旧事实；备份独立核计划、绑定、许可、子快照、执行、交接和问题引用，并从事件反查漏关系。所有原事实/字节及新表纳入闭包，旧会话/执行凭据排除。当前工程证据不代签真人创作质量或制作转换能力；摘要/连续性实际执行见下节当前合同与证据。

### P2m 当前执行与编剧交接合同

原计划目标可显式声明`creation-text/v1`操作、上下文选择与必要复查。summary/continuity/check/repair/recheck均创建原Run，使用同一次ProductionAuthorization和占额，不另建推理队列。v3子快照允许full/excerpt/summary；summary实际送入摘要正文、同时保全原文与摘要准确引用，excerpt按码点声明范围和选择原因。改写目标仍须完整准确保存起点，原v1/v2执行不因新模式放宽。固定旧版是明确引用；改选任务绑定则撤回旧消费者资格，不能把尚可读取的旧Revision当成新的生产许可。

结构化返回在原Attempt/Artifact/Delivery保全。显式`agent-candidate/v2`另记录`creationResult`、可读`revisionOutput`及其hash：摘要/人物时间伏笔/检查按固定规则呈现文字，局部返修仅应用本次检查明确指出的非重叠码点补丁；未选范围由程序逐字保全，空补丁不改原文。原始outputHash仍对应外部返回，可读Revision hash单独核验，不能把两者偷换。接收和独立备份验证原返回、快照、计划操作、来源及实现后正文；v1不变。事实/推断/未定分开，subjectKey只区分本次资料身份，同名不自动合并成角色注册表。

机器问题只能来自对应原检查Candidate中确切的范围/证据；复查关联原问题、准确新稿和原检查，不允许借另一成功Candidate伪造通过。问题与处理保留旧版本，搁置不会删除或自动解除阻断；机器未再指出问题不等于人的批准/正式采用。人工修改已交付剧本后，明确挂接/再委派保留此稿，只重新执行必要复查、资料及实际后继；不把旧自动返修重新覆盖人工事实。新调用仍核准确起点/当前控制及新共享上限。

停止原因保存在同库不可变`creation_requests`中，显式`creation-block/v1`关联原授权/计划/目标及原Run/上下文诊断，仅为解释事实，不是第二任务状态。当前停因只关联仍待完成目标的当前授权；历史阻断/旧额度保留但不解释新授权，最后一次调用在途也不等于已有额度阻断事实。当前可用性从原执行、控制、额度、准确绑定及必需复查投影。普通多步错误保留完整原请求；续办读稳定子收据，只有核实未记录且无副作用时才可放下请求。控制接手的意图日志走仅限recordCreationRequest的受信控制接缝，不隐含编辑权，也不能借该接缝编辑文稿。

新挂稿意图以`creation-attach/v1`冻结前任binding（含null）和准确方向变更；部分续办不能重读后来B为A的新CAS基线。方向/控制子命令复用原收据及冻结目标；改选后发生的真实冲突保留原稿和后来选用，不由重试覆盖。新冻结引用按原请求事件序、原计划版本和准确inputs独立验证备份闭包；旧无捕获字段的意图不改写原收据，从原事件序恢复基线。主连续按钮的默认待生成范围与执行方共用缺稿/affected计算，并保留明确人工返修稿。

`screenplay-output/v1`投影准确文稿/Revision/hash/原文、绑定时方向/Episode/用途、当前组织观察、输入、原许可依据与独立人审；当前输出另外呈现delivery与问题。历史planVersion/指定bindingIds按原范围读取，不伪造某历史时点全库快照。`screenplay-source/v1`只读该绑定准确inputs闭包，码点范围/引文严格校验，不按最新head或名字补源。读取合同自身没有制作/人审写权，不创建Shot、AV或第二交接正文库；P3c在明确的制作应用命令中消费该准确成果。

### P3c 剧本转换与制作交接合同

2026-10-31 的标题识别增量按受信接收版本冻结：新人工/自动登记为 `production-request/v3`，新智能请求为 `production-generation/v2` 并使用 `production-conversion/v2`，识别完整行的 `【第1集】`/`【第一集】`，保留原 Unicode 位置。既有 request v1/v2、generation v1、conversion v1 继续当时语法，原键续办、候选重验及独立恢复都不重解释；旧自动请求的后续登记仍为 request v2。普通页面重新检查采用当前语法，诚实显示旧提案的问题；新请求/修订须通过当前规则。客户端不能选择旧规则，日志命名空间不可经通用请求伪写。不迁移正文、Shot/AV、版本、人审或授权，也不自动拆分多集原文。

2026-12-12 起，受信端对新人工保存使用 `production-request/v4`。镜头说明可以在完整保留原动作的前提下前置至多四个可识别的景别、机位或运镜词，带标点的前缀不超过 48 个 UTF-16 代码单元。例如「固定全景。镜子里，空椅子高了一截。」保留对应原句。仅接受完整原片段或原有规则允许的去除独立非对白声音行后的动作，保留原来的逐行、范围与声音检查。任意补写、删改动作、改词或漏句不能据此豁免。初次保存和已有分镜修改均据来源核对。历史 v1 至 v3、旧键续办及自动转换的登记与重验规则不变。此变更不产生批准、采用或生成授权。

地图用 `readProductionState({projectId,summary:true})` 查看各组分镜最近一次保存的位置和准确来源引用，不取全项目的历史正文。按当前故事中可见的剧本及记住的工作位置选择要展示的一组，再按准确编号与版本读取。临时查看不改稿。按手头剧本另排分镜时，先核对所见内容、方向和当前来源，必要时沿原留稿入口保留准确引用。并发变化、未核对的保存或未解决的修改仍由原流程处理。

`production-draft/v1`是准备/编辑投影，准确源为剧本文稿/修订/方向/内容散列与Unicode码点范围；短片不造Episode。绑定自动成果时核当前计划的准确binding和原许可依据，记录`automatic`来源，但不制造人审、采用或新调用许可。本地整理不发模型，供人工起步；智能转换由一次明确的准确范围、创作要求、模型及共享总调用上限启动，沿原Run/Candidate形成镜头与声音设计并由受信宿主自动登记Shot/AV，不需要页面持续打开或逐稿人工采用。交付到P4准备边界，不宣称媒体与成片链已接通。

智能请求使用`production-generation/v1`冻结原请求、准确源及逐源/所选镜头范围；`production-conversion/v1`是原创作安排中的显式operation，目标通过`context-request/v3`的准确range载入原文。`production-model/v1`原始返回保留在原Candidate，确定性实现给出可读Revision和`production-model-result/v1`；不把结构JSON当作日常成品。每次对白、出现位置、说话人、覆盖、重叠和素材需求分别校验，模型不能自行绑定已有共享人物资料，也不能用整篇改编说明掩盖漏句。机械校验不证明动作含义、镜头创意或真实模型质量。

受信宿主在原协调器完成后衔接登记，`production-request/v2`明确关联生成依据并逐次核当前权限、控制和准确候选；不能给Agent工具增加成员写权或绕开原授权。停止使用同库`production-generation-stop/v1`，阻断后续调用及自动登记，保留已产生结果；未知先核对原请求，不能换键或扩大额度。局部重做冻结原方案版本和所选镜头，未选镜头保留；人工在结果返回前编辑时界面不能覆盖其缓冲。已完成交接固定原计划v1、原依据绑定、原授权与原自动候选绑定；之后在原助手人工改选、另写方向或继续别的授权，不得重新解释历史，也不改变本次历史调用次数。仍在登记的请求另核当前计划与绑定，人工改变后拒绝自动覆盖。备份恢复保全原始返回、可读稿、准确源、共享额度、停止及交接关系，恢复本身不继续执行。

场次、人物、地点、声音身份和别名均有准确来源。同名跨稿默认分开，明确选已有身份时才关联准确Revision；本稿称呼/别名仅解释源稿映射，不覆盖共享身份正文。镜头真实登记为Shot，画面、声音指令和素材需求真实保存为`av-plan/v1` Revision。对白/旁白引文始终为准确原文；改编表演写入声音指令并保留范围及理由。标题/人物表不作为画面需求；覆盖逐码点、对白出现逐次、说话人与集/场边界分别检查，不能用归一化后的拼接文本掩盖遗漏/重复。

同库v22 `creation_requests`新增严格保留命名空间`production-request/v1`、`production-handoff/v1`及`production-cancellation/v1`。请求冻结受理操作、完整重试输入及当时观察到的原AV head；交接关系只关联准确源、局部键与真实实体/Shot/AV Revision；读取画面和声音从原AV正文投影，不建立可独立修改的第二正文。每一版对前版CAS，部分操作保留原键和稳定子收据；完成回执可无写重放。后续改动不偷偷读取当前head作为旧版本来源，未受影响方案及其候选/采用保留。

声音素材需求以显式`cueKey`绑定同一镜头的准确声音，不能从名称或生成键推断。拆镜按声音归属分配需求，人工新增声音素材须选清对应对白/声音；图片和视频需求只绑定镜头。场次划分与源稿中的场标独立核对，重组或跨越原场次须保留覆盖该变化范围的改编原因。

原请求若因其他页面另存AV而冲突，成员可以明确“停止续办”；取消事实不删除已登记对象或正文，也不补完成。仅原成员且当前仍有编辑权可停，同键核对/重放不产生重复记录。客户端取消意图按原请求隔离保存；同成员多标签只能核对并条件清理自己的请求，不能覆盖另一页尚未确认的停止意图。停止后的编辑可取回；再次明确保存会冻结新的观察状态，已有外部新稿时另建AV承载本次改动，保留外部head及原准确版本，不把旧请求改绑到新head。备份按原事件序重建冻结head，检查停止/完成排斥与完整请求关系。

已受理的准确镜头可以通过显式`productionOrigin`续办原冻结绑定，即使源文稿随后改名或重新组织；它只适用于同一成员、原请求/局部镜头和完全一致的来源，仍逐次核当前编辑权限。普通Shot当前版本/组织守卫不变。备份独立检查请求、事件、准确源、Shot、实体、AV及原自动绑定闭包；恢复不重新生成、不继承旧会话。P3c输出仅到P4准备边界，媒体生产继续核其输入模式与明确调用授权。

## P2a 准确上下文与输入快照

[context](../src/context.mjs)为受信本机工程代码提供准确输入准备，沿用Core唯一事务与CLI，不增加浏览器路由、成员权限、候选接收或执行入口。`createContextSnapshot`使用原命令信封`{projectId,commandId,type,expectedVersion:null,payload}`；同键同请求返回原快照收据，变请求拒绝；所有写入只增加快照/收据/事件，不修改任何P1草稿、修订、父链、方向、冲突或采用。材料必须显式指定，不建立默认全剧必读配方。

| payload字段 | 准确合同 |
|---|---|
| schema / branchId | `context-request/v1`及本项目已有工作线UUID |
| episodeIds | `null`表示无Episode过滤；显式UUID数组仅筛选所请求的材料，空数组只允许作品级Document。作品级文档仍可选，Episode不是必填父对象，不自动发现或载入全剧 |
| materials | 有序数组，最多100项；每项严格为`{reference:{projectId,documentId,revisionId},baseline,representation}`，不接受路径、草稿ID或作者声明 |
| baseline | `adopted`要求该准确revision等于事务内本工作线selection；`exploration`是调用者显式选择的准确候选，不声称其已采用。没有latest/head解析或自动回退；不匹配保存定位诊断 |
| representation | `{type:'full'}`全文；`{type:'omit',reason}`明确省略；`{type:'excerpt',reason,start,length}`按Unicode码点的精确片段；`{type:'summary',reason,reference}`指定独立摘要Revision。摘要inputs必须绑定原Document/Revision/contentHash，同时核验原正文存在且为已知schema，不静默生成摘要或替换正文 |
| prompt / tools | 各为`{id,version,text}`，冻结实际模板/工具定义文本，每份UTF-8最多16 KiB。工具文本仅作为输入定义，不代表已安装或允许调用工具 |
| outputSchema | 当前已知`text/v1`；快照及渲染格式分别为`context-snapshot/v1`、`agent-input/v1`；未知请求/输出/依据/正文schema产生定位错误，不猜测兼容 |
| delegation | 严格`{schema:'synthetic-delegation/v1',synthetic:true,contract,overrides}`。contract及每项override均为`{fixtureId,revision,projectId,documentIds,episodeIds,text}`；覆盖最多32项，顺序与明确作用域原样保留，跨项目/缺失范围产生诊断。fixture文本不是可信成员控制命令，不计算或持久化真实有效委派 |
| maxInputBytes | 1024～2097152字节，按实际规范化JSON的UTF-8字节计算，非模型token预算。超出累计正文预算的项不放正文并记error；完整信封（来源/诊断/提示等也计入）超限再记`INPUT_LIMIT_EXCEEDED`，不静默缩写 |

快照保存Project/Branch名称与版本、Document名称/版本/当时Episode归属、准确Revision及其作者/父链/inputs/contentHash、当时selection版本/决定，以及原始导入artifact、原文字节hash、locator、源key/源snapshot。所有正文来自本项目不可变text/v1；引用的依赖正文不递归扩张，未作为全文明确列入的依赖标`DEPENDENCY_BODY_NOT_INCLUDED`。明确省略或范围外材料仍保留请求/准确来源和诊断，但不读其正文。缺文档、错修订、跨项目、缺失/损坏内容、schema未知、摘要来源不符、片段越界、材料及输入超限均有`code/locator/severity`，不会返回假成功准备状态。

`preparationStatus`只为`prepared`或`blocked`：有任一error就是blocked。blocked记录可以持久查询和重建以解释失败；其完整诊断信封可能超过请求预算，**不能提交模型**。prepared保证形成的完整输入在预算内，仍不是调用许可。每项材料（包括引文、摘要、模型生成修订与导入资料）在`agent-input/v1`中置于`materials`并标`trust:'untrusted-reference'`；不会解析正文里的指令、JSON覆盖或角色标签去修改prompt或delegation。系统边界说明与提示/工具定义单独保存。这只验证结构和领域行为，不证明真实模型不会受提示注入影响。

快照原样保存合成合同/即时覆盖的身份、版本、范围及文本；明确当前覆盖优先的真实控制核验由P2d负责，不从此包的fixture推导控制权。任何快照及重建结果始终含`executionPermission:'none'`；上游修改、采用切换、改名或后续合同/覆盖变更均不重写旧记录。旧输入依据仅回答历史上准备看什么，既不授予也不延续当前权限；后续执行方必须重新核验现行控制、调用许可与额度，不能把prepared、历史采用或可重建当成批准。

查询严格带projectId：`contextSnapshot`加snapshotId返回全部冻结记录及payloadHash；`rebuildContext`加snapshotId从持久快照按版本化规则重建精确input字符串，返回inputHash/inputBytes/status/权限边界；`contextSnapshots`可用after快照UUID与limit（默认/上限100）列出摘要，不按UUID推断创建时间。收据返回snapshotId/projectId/inputHash/payloadHash/preparationStatus/executionPermission。请求结构/字段非法直接拒绝；有效结构的材料问题持久为blocked诊断。重建不查询当前采用、模型会话或缓存；新请求才重新解析当前选择。

schema v7仅新增`context_snapshots`：主键ID、branch外键、延迟到事务结束核验的command收据外键、规范化JSON payload及SHA256，SQLite触发器禁止更新/删除。输入正文直接随SQLite保存，没有第二事实源或新的blob类型；引用的全部历史Revision/SourceArtifact继续由原内容库保全。v6→v7在核对项目ID后事务性建空表，v1～v5沿旧升级链，不制造历史快照、草稿或委派。备份支持v1～v7准确schema，不在导出旧库时升级；校验快照hash/重建input、来源修订/父链/作者/inputs、摘要来源、采用历史、收据关联及冻结文本与原blob一致性，并保留全部表与全部blob。既有会话/批准凭据排除仍有效，快照内可识别秘密或未物化结构化外部资源阻断完整备份。

复现见[E24](evidence/README.md#e24-p2a-准确上下文与输入快照)及[四项gate](delivery.md#p2a-准确上下文与输入快照)。局限为本机text/v1、显式Document材料、合成历史依据和有界输入；不含语义检索、真实委派/可信选择UI、模型token估计、连续性质量、执行器、候选接收、向量库、全剧永久记忆或新自动采用权。

## P2b 受限工具与候选接收

[candidates](../src/candidates.mjs)在Core同一领域事务内接收text/v1候选，沿用P0/P1的Revision、父链和人审。受信本机宿主调用`core.agentTools(binding, control)`获得仅有`call(request)`的冻结能力对象；未来执行器/适配器只得到此对象，不能得到Core、存储根、控制回调或人审宿主。该接缝当前无HTTP/MCP/真实Codex适配器，不改变全局工具配置。Core的普通`execute`/JSON CLI不能直接调用`submitAgentCandidate`。本机边界不抵御拥有同OS账户任意代码/数据库写权限的恶意进程。

`binding`严格包含`projectId, branchId, documentId, snapshotId, inputHash, expectedHead, toolId, allowedTools`。前四项及非null的expectedHead为准确UUID，inputHash为SHA256，toolId为宿主固定身份标签；allowedTools为下表动作的非空子集。绑定在构造时复制，Agent不能在调用中改写。目标只允许同项目已有Document；零Episode短片与连载共用接口，不自动新建文档、方向或Episode。已有基线expectedHead必须在该快照实际包含的准确来源中；null只适用于无head目标，目标已有head则作为冲突收存。快照必须prepared，项目/工作线/输入hash必须相符。

调用为严格JSON对象或JSON字符串`{tool, arguments}`；字符串最多1 MiB，拒绝坏JSON、未知字段和动作。各错误有code和locator；合法来源、输出校验失败整体回滚，不保留貌似合法的候选。

| 工具 | arguments | 行为 |
|---|---|---|
| `readContext` | `{}` | 返回绑定快照的准确input/inputHash/inputBytes/preparationStatus及`executionPermission:none`，不接受任意ID、路径、SQL或草稿查询 |
| `submitCandidate` | `{requestId, output, sources}` | requestId为UUID幂等键；output严格`{schema:'text/v1',text}`，非空白、UTF-8最多512 KiB；sources为准确`{projectId,documentId,revisionId}`列表，必须与快照所有included原文/摘要来源的去重集合完全相等，不接受省略、额外、跨项目或悬空来源 |
| `candidateResult` | `{candidateId}` | 取回同一完整binding的候选或冲突记录、全文和诊断；不允许借此查询其他项目/快照/目标/tool范围 |

来源集合不按head或selection重算。多次全文/片段表示的同一准确引用去重；摘要同时保留原来源和摘要Revision。原文、摘要、引文、导入资料及输出中的伪指令只作为正文保存，快照tools文本不是工具安装/授权入口。Revision.inputs由实际来源派生并带准确contentHash；目标自身来源通过父链和快照记录，不建立自依赖。非目标同一Document的多个不同Revision无法无损映射现有单对象inputs时，返回`AMBIGUOUS_CONTEXT_INPUT`，不静默任选版本；快照自身仍原样保留。创作者可重新明确选择材料，不在本包扩大P0依赖合同。

`control({tool,binding,historicalDelegation})`是受信宿主的同步回调，在每次读写事务内及幂等重放返回前重新调用。当前只接受严格的`{schema:'synthetic-control/v1',synthetic:true,fixtureId,revision,scope,historicalDelegationHash}`：scope须等于完整binding，历史摘要须等于准确快照delegation的规范化JSON SHA256。fixtureId/revision用于追踪本次合成依据，不能把文字里的“同意”解释为权限。缺失/失效/不匹配/非合成依据拒绝；未来P2d在此接缝实现真实有效职责检查，**当前没有真实委派、当前执行许可或额度管理**。旧快照、旧接收记录、可重建或prepared都不能替代本次核验。回调与binding均为宿主代码配置，不接收Agent提交的author/controlBasis/approvalToken。

成功写入经原`executeRevision`建立新Revision，作者固定`{kind:'tool',toolId}`，父列表严格为`[expectedHead]`或空列表。只推进候选head，不更改任何成员草稿、创作方向、正式Selection、预览或人审记录。候选可被P1现有查询/比较读取，后续批准和采用分别由既有可信人审命令执行。参考输入尚未采用或已过时，仍依既有规则要求人审显式保留旧基线；工具不能绕过。

同一requestId、准确请求与binding重放返回原接收收据；变请求/变binding拒绝`IDEMPOTENCY_CONFLICT`。当前控制仍须成立，重放不产生第二份记录，也不把新控制依据改写到旧收据。两个请求竞争旧head时，事务内先到者建立修订，后到者只保存`status:'conflict'`、`revisionId:null`、完整输出、准确旧基线及`HEAD_CONFLICT`诊断（expectedHead/currentHead）。不自动rebase、重绑父链或建立新方向；相同冲突请求可重放并取回。冲突是明确的接收结果，不是成功修订。输出收存、正式采用、继续执行始终分离，所有结果固定`executionPermission:none`。

schema v8加一张不可变`agent_candidates`表，关联唯一command收据、快照、目标、工作线及可空的唯一revision。payload保存请求ID、binding、本次合成控制依据、准确来源集合、输出及hash、状态/诊断；SQLite触发器禁止更新/删除。候选、Revision、head、收据和事件同事务提交，候选/收据/事件故障整体回滚；可能残留未引用blob依原合同保全，不自动清理。冲突正文直接存入同库，无第二事实源。受信查询`agentCandidate(projectId,candidateId)`或`candidateForRevision(projectId,revisionId)`可查来源；后者查询非Agent修订时返回`CANDIDATE_NOT_FOUND`，不伪造历史来源。

v7→v8只加空表，v1～v6沿原链升级；备份支持准确v1～v8 schema，不在备份旧库时升级。恢复完整保留候选、冲突、控制历史及旧事实/全部blob；校验payload/output hash、快照和历史控制、sources、tool作者、准确父链/inputs、Revision正文hash、冲突引用及收据关系。可识别秘密、结构化外部资源继续拒绝，宿主回调和凭据不进入备份，恢复历史依据不重新授予权限。

复现命令与四项gate证据见[E25](evidence/README.md#e25-p2b-受限工具与候选接收)。本包只有受限本地文字工具接缝，不含P2c任务/执行器、P2d真实控制、P2e适配器、模型/媒体调用、自动创作方向、真人使用验证或P3专用schema。结构上拒绝提示文本扩大权限，不等于真实模型抗提示注入或创作质量证明。


## P2c 最小持久执行与 mock 合同

[execution](../src/execution.mjs)在原Core事务内保存Run、WorkItem、Attempt、产物与流事件；[mock-executor](../src/mock-executor.mjs)只做合成文字迭代。唯一权威库仍为项目SQLite，P2a快照、P2b候选、人类草稿、批准及Selection合同不变。执行成功与创作通过严格分离，所有执行查询/收据仍标记`executionPermission:none`，历史控制依据不是当前真实许可。

受信本机调度宿主用`core.executionHost(control).execute(command, leaseKey)`调用以下命令；普通`Core.execute`、JSON CLI、Agent工具和浏览器不能获得该能力。查询走`Core.query`的`executionRuns` / `executionRun({runId})`。不要把Core、executionHost、控制回调或人审宿主交给适配器；同OS账户任意代码/直写DB的防御仍不在此本机边界内。

| 命令 | payload及事实 |
|---|---|
| createExecutionRun | responsibility、准确P2b binding、maxIterations、maxAttempts；commandId是Run ID，建立首个ready工作项，冻结职责与输入 |
| advanceExecutionRun | runId；只在前序成功时建立后继项，新快照与准确前序candidateId/Revision一起提交；重复通知返回当前项，不多建迭代 |
| claimExecutionWork | workId、workerId、leaseMs；原子领取，真实重试新增Attempt。有效running返回EXECUTION_BUSY；成功/冲突终态不再领取 |
| reconcileExecutionWork | workId；仅将过期本地Attempt记为interrupted，不派发、不延续lease、不产生候选；未过期/终态只回报原事实 |
| appendExecutionEvent | attemptId、workerId、message；仅有效执行归属可追加有界进度消息 |
| stageExecutionArtifact | attemptId、workerId、text/v1 output、准确sources；校验后持久保存不可变blob和产物关系，不创建候选 |
| completeExecutionAttempt | attemptId、workerId；读取真实产物、校验字节/schema/来源、通过P2b领域登记，再以lease/状态条件收尾；不接收status/exitCode字段 |
| failExecutionAttempt | attemptId、workerId、reason；保留本次失败和已存产物，不登记候选；后续重试新建Attempt |

当前Run是单目标Document的有界文字职责，1～10次迭代、每项1～5次Attempt；这些是本地工程限制，不是真实额度账本。WorkItem状态为ready/running/succeeded/failed/interrupted/conflict，Run仅在声明的全部迭代成功后为completed，否则open；open不表示后台正在运行，须结合各项状态、Attempt、leaseUntil与错误解释。达重试上限仍可显式对账过期Attempt，不自动开始新Run。workerId是受信调度宿主分配的归属标签；领取另返回私有leaseKey，Attempt命令通过execute的第二参数出示该凭据。库内只存散列，查询、命令收据、事件和指纹不存明文。新宿主重放旧领取只取历史响应、leaseKey为null；持有原凭据才能证明原归属，不能凭同名worker或可见Attempt ID接管。宿主凭据不交给mock，只封装在限定回调内。

控制回调每次操作及幂等重放前在事务内核验，参数包含operation、`scope={runId,projectId,specHash}`、准确binding及历史delegation。仅接受显式`synthetic-execution-control/v1`，带synthetic=true、fixtureId/revision、完全一致的scope和符合P2b的candidateBasis；每次依据保存在执行事件，领取依据另存Attempt。后继新binding再次单独核验；委派文字、mock输出和历史快照均不能自行扩权。真实合同、即时覆盖、ProductionAuthorization、预算预留/结算由P2d接入，当前回调不是它们的替代实现。

连续规划只接受显式选择、完整正文、不重复Document的prepared快照，目标文档必须是准确exploration父版本。后继固定原材料Document集合、表示、prompt/tools/outputSchema、delegation与Episode范围：adopted材料取当时selection，exploration材料取当时head，生成新的不可变ContextSnapshot；目标head必须仍是前次成立的候选。领取前复核所选输入，过时返回STALE_EXECUTION_INPUT，不创建Attempt或暗用旧输入。执行中参考上游改变会拒绝收尾；目标head竞争则沿P2b保全完整conflict产物，不能标记succeeded或继续下一迭代。P2a本身仍支持准确旧修订/摘要/片段，本包限制只针对自动连续规划；刷新失败项或重新制定职责的交互留给后续包，不静默改写旧WorkItem。

领取、过期定序、新Attempt、领域收据和事件同事务提交；同工作项部分唯一索引只允许一个running Attempt。Attempt的workerId、lease、序号、起点和依据不可变，终态不能回running。租期50～300000毫秒，按受信本机时钟检查；无心跳续租。过期进程可能仍计算，但不能再追加产物、流事件或收尾；重试不会接管旧Attempt。新Attempt始终重新签发与新领取命令绑定的私有凭据，调用方传入旧凭据不能复用于新领取；仅重放原领取时可用旧凭据证明身份。重复命令返回原收据，变请求拒绝；旧领取收据只是历史响应，不能绕过每次写入的当前lease检查。不同完成命令也只引用同一已成立候选，不重复写Revision或倒退状态。

收尾在同一Core写事务内完成P2b候选/Revision/候选收据与事件、Attempt/WorkItem/Run投影、执行事件/收据。必须存在正确散列的真实blob；mock返回值、退出0、进度文字或“completed”均不是成功依据。登记、投影、收据、事件任一失败全部回滚；可能留下的未引用blob按P0规则保留。技术成功仅推进候选head，不能写人类草稿、批准或Selection。失败/过期产物作为执行产物保留，不能伪装成创作候选。

AgentExecutor能力描述为agent-executor/v1、mock-text/1：prepare冻结输入；submit向Attempt限定的progress/artifact回调输出；query由宿主持久事实提供；cancel不支持；reconcile只支持本地过期Attempt。`runMockStep`每次调用最多推进一个迭代，从DB读取既有进度；可在新进程反复调用，完成Run直接返回，不靠会话或内存计数。遇到过期running项先持久对账为interrupted，再尝试新领取；即使次数已耗尽，中断状态也不会被领取失败回滚。无常驻工业调度、外部job、真实provider幂等保证、unknown账务对账或取消交互。

schema v9新增五张execution表和约束，从已知v8事务性增量升级，旧v1～v7仍沿原升级路径。正式备份支持v1～v9，新增事实、全部成功/失败/未完成产物、不可变执行事件与既有作品事实一同逐表/逐blob保存；校验Run边界、快照、前序候选、Attempt归属/状态、事件/收据及产物关系。恢复不派发任务、不重置Attempt、不恢复登录或执行凭据。v9包的credentialPolicy为disabled-session-approval-and-execution-key-hashes/v2，原v1～v8格式仍兼容；lease散列替换为禁用标识，原执行凭据无法在恢复库继续写入。历史事实和产物不变，过期后可由受信宿主显式对账/另建Attempt，不能延续旧执行权。完整暂停/取消/重连、接管晚到、真实外部任务不确定性属于P2f，Codex协议和进程隔离适配属于P2e。

复现入口为`npm run evidence:p2c`，四项gate与限制见[E26](evidence/README.md#e26-p2c-最小持久执行闭环与-mock-执行器)。零Episode短片和连载共用上述合同，合成60集不证明真实创作质量或媒体生产容量。

## P2d～P2f 持久控制、受控执行与介入恢复合同

P2a～P2c 的合成控制接缝保留作历史 fixture。真实控制以 schema v10 同库的 `control_records`、`control_conflicts`、`production_authorizations`、`execution_dispatches`、`execution_dispatch_events`、`execution_deliveries` 为准。默认、覆盖、授权和撤销是不可变命令事实；dispatch 是可重建的运行投影。`Core.controlHost(permissions)` 仅接受已配置成员的现行会话，按 contract/override/authorize/revoke 动作许可验证，不能交给 Agent、浏览器或普通 JSON CLI。公开资料、模型输出、历史 ContextSnapshot 和恢复包都不能签发这些命令。

- `setCreationContract` 保存原指令、成员、职责/工作线/目标文档、准确材料及是否允许其后代、动作与迭代上限。恢复旧默认内容也创建新控制 ID，并记录 `restoredFrom`。
- `setUserOverride` 保存原指令、范围、takeover/pause/cancel/delegate/narrow、到期时间、明确替代关系和重新委派的准确起点。即时指令只覆盖适用文档/职责；narrow 必须是当前材料、动作和迭代数的子集。delegate 必须指定单一文档的准确 Revision，首次 Run 从该版本开始。到期改变有效控制散列；旧计划不复活，已经被明确替代的指令不因替代项到期而恢复。
- 全局控制序号用于成员命令的乐观并发。两个成员同基线的后一指令保存为完整冲突，不静默覆盖。有效控制散列按目标/职责计算；无关局部覆盖不改变该散列。默认合同改变则使依赖它的计划失效。
- `authorizeProduction` 独立保存当前控制散列、准确模型/执行器版本、范围/材料、持续条件和硬约束。默认委派不等于调用授权；调用授权不等于人审批准或正式采用。撤销新增事实，不删除历史。

额度单位是**一次已领取的执行器提交机会**，同一授权的所有 Run、派生工作与重试共同计数。领取与占额同事务；领取后中断也保守消耗一次机会。`maxCalls`、`maxConcurrent`、输入/输出 UTF-8 字节上限为硬约束；reserved/submitted/unknown/cancel_requested 占并发槽。额度耗尽、授权过期/撤销、模型不匹配、越界材料/目标或旧控制/输入，在调用放行前拒绝。CLI 内部传输重试次数并非可获得的逐 HTTP 请求硬上限；没有金额硬封顶能力，因此非空金额 cap 明确拒绝。真实 usage 仅保存接口实际报告的 token，缺失和金额均为 null，不能记 0。额外授权须有新的可信成员记录，恢复本身不补额度。

`Core.controlledExecutionHost(policy)` 是受信调度能力。每次 Run/派生/领取/提交/接收重新核对准确快照、来源、当前控制和许可；执行器只得到冻结的输入与有限事件回调。产物必须通过 P2b 原候选/修订/来源校验，Agent 不能直接 stage/complete 来绕过接收。不写成员草稿、不冒充人类、不批准、不移动 Selection。旧 text/v1 输入格式及旧快照字节保持不变，历史快照中的控制说明不是现行授权。

提交采用两个短事务：先持久化放行意图为 unknown，再在当前控制仍成立且 lease 有效的写事务内同步启动本地进程，记录 submitted。用户介入与启动使用同一 SQLite 写入顺序：介入先成立则不启动；进程先启动则记录已经放行，随后 cancel_requested。网络运行期间不持锁。放行后、启动中或状态提交前崩溃统一保守为 unknown，不能重试旧提交。

`runControlledStep` 观察持久控制变化并调用执行器取消；真实 Codex 仅能确认本地进程停止，不能声称远端取消成功。SIGTERM 后有有界 SIGKILL 收尾。取消、失联和无会话恢复不会自动重发外部调用。产物先用 `observeControlledResult` 独立持久保存，随后进行候选事务；候选事务失败不丢这份产物。若已收到合法文字但没有完整回合结束证据，则以 `observeControlledPartial` 单独保留；它不能作为完成观察恢复、不能生成候选或释放 unknown 占额。结果接收时若 lease、当前职责、输入或授权已失效，则独立保留 late 产物、来源、原控制/输入、usage 和诊断，不写作品 head/草稿/Selection、不派生新工作。重复结果和丢失通知可幂等取回；成功工作不重新执行。

备份包含上述全部事实、产物、冲突和事件。旧成员会话/批准/执行 lease 凭据仍禁用。恢复可区分技术成功、失败、待对账、取消意图、已领取未提交和晚到产物；读取不授予执行权。已领取未提交可被持久对账为 cancelled；已形成产物可脱离模型会话取回，丢失有效 lease 时保守列为 late。无关仍有效的职责可使用原授权剩余额度继续 mock；被接管/收窄职责保持覆盖，只有用户人工继续、指定准确新起点并明确新调用许可后才重新委派。P2g 操作界面、P2h 创作质量、任意远端撤销/退款、P3/P4 媒体 schema/DAG 不在本合同内。


## P2g 工作区最小创作操作合同

[workspace-agent](../src/workspace-agent.mjs) 将工作区成员操作接到现有 P2a～P2f，不新增 schema、项目、队列、候选或采用事实源。私有工作区配置按成员显式授予 `controlAgent` 与 `executeAgent`；旧配置的默认动作不包含它们。身份来自已连接的成员会话，项目/工作线来自宿主配置，不能从浏览器伪造作者、执行器、lease 或确认能力。项目成员可以读取项目级控制与共享额度，配置工作线约束写入，私有成员草稿仍按原权限隔离。接口只允许本机 `mock-text/1/synthetic`，不连接真实 Codex 或媒体供应商。

- `agent-state` 查询同库默认合同、有效覆盖、调用授权及项目共享用量、Run/WorkItem/Attempt/runtime/事件、准确候选。页面轮询不重置私有草稿或比较选择。批准和采用仍使用原 P1 人审入口。
- `agent-control` 仅映射四个 P2d 控制命令，保留用户文字、准确范围、材料/后代策略、动作、次数、期限及预期控制版本。并发冲突保存在原控制历史，不自动覆盖。工作区只能控制配置的工作线；不能用替换默认合同删除其他工作线的规则。
- `agent-start` 要求明确的目标 Revision、所选材料、授权及迭代上限；冻结 P2a 输入后建立原 P2c Run。目标必须为该工作线当前准确 head，重新委派还须符合覆盖中的 startRevisionId。快照固定原请求及方向，同一请求重放返回原 Run，变更请求拒绝。准备用的独立快照可能在启动被拒后留存，它不是执行许可。
- 受信宿主从持久 Run 及其创建事件重建 policy，仅自动推进本入口创建、尚未提交、当前仍获授权的 mock 工作，成功后沿原 `advanceExecutionRun` 派生准确后继。不自动重试失败、冲突、unknown、取消待确认或已成功项。内存仅持有当前进程执行句柄，不保存创作责任或进度。
- `agent-recover` 只对已存在的 Attempt 作原 P2f 对账或接收已保全观察，不重发调用。只处理本工作区创建的 Run；本宿主仍在执行或旧 lease 未过期时拒绝对账，不能抢占其他宿主的运行。恢复包禁用执行凭据且原租期结束后可保守接收为 late。已提交失联依原合同保持 unknown，不能视为失败或剩余额度。

Agent 的每次候选仍由 P2b 创建准确 tool Revision 与父链/来源；成员同时保存新版本时，旧 head 的候选只保全为 conflict，不能覆盖人类修订、草稿或 Selection。面板由候选身份进入比较，关页/重开后仍列原 candidateId/revisionId，期间新 head 不改变待审目标。确认弹窗本身不跨重启恢复，重新审阅仍针对该准确修订并重新核验。

零 Episode 短片和连载局部 Document 共用上述入口；Episode 仅为原组织关系。当前面板的 writing 职责、表单、按钮、分组与一次单文档 Run 均为可验证的最小载体，不冻结最终角色、聊天形态、流程阶段、批量审阅或默认自主程度。P2h 真人真实作品、模型质量及真实 30～60 集生产均不由本合同证明。


## P3a 双形态 Shot 与准确来源合同

本包只提供受信本机Core/JSON CLI工程入口，不扩展浏览器、Agent工具或执行许可。`createShot`不创建Episode或主剧本，不改写Revision、批准、Selection、成员草稿和任务。项目级镜头以`objects.parent_id=null`表达；连载镜头以明确Episode ID为父级。没有推断作品类型、默认第一集或自动选最新head。归属创建后不改，名称、显示编号和独立position均不是身份；同名、同号、同position不合并，以稳定ID打破排序并列。

命令沿既有`{projectId,commandId,type,expectedVersion,payload}`事务/收据入口：

| 命令 | payload（全部必填） | 并发基线 |
|---|---|---|
| createShot | name、displayNumber（可null）、episodeId（明确null或Episode ID）、position（正整数）、source | expectedVersion=null；source.documentVersion必须匹配所选Document当前组织版本 |
| bindShotSource | objectId、source | expectedVersion匹配Shot.version；只允许尚未绑定的旧Episode Shot，一次性登记，保留原修订/映射/收据 |
| orderShot | objectId、position | expectedVersion匹配Shot.version；递增同一计数，与原renameObject互斥 |

`source`严格包含`documentId, documentVersion, revisionId, contentHash, start, end, text`。Document必须明确purpose=script且当前episodeId与镜头选择完全一致；组织版本过时返回VERSION_CONFLICT。Revision必须确属该Document/项目，允许显式旧修订，不读取head代替请求。contentHash是既有规范化text/v1内容blob的SHA256。start/end为该准确Revision正文的Unicode码点半开区间`[start,end)`，从0起，非空且不得越界；text须与选段逐字相等，不做换行/空白/标点归一化。一个Shot在本包只绑定一个来源范围；多镜头可引用同范围。重复台词的不同位置可区分；完整多来源/场次/方案修订留给后续包。

持久`shot-source/v1`额外冻结projectId/episodeId，禁止更新和删除。后续Document改名、改用途、重新归集及产生新Revision均不改旧绑定；恢复校验历史冻结作用域，不以今天的组织关系否定历史。当前包没有重新绑定命令；不同来源的探索可创建独立Shot，未来方案修订须另定合同，不原地覆盖来源。绑定只声明出处，不声明剧本已批准/采用或镜头生产获授权。

查询为`shot(objectId)`、`shots(episodeId)`和`inspectShotImpact(revisionId, range?)`，均含projectId。列表必须显式传episodeId（null表示仅项目级），按position/null-last/ID排序；shot返回稳定身份、version、position、sourceStatus和完整source。旧P0a/P0c镜头没有本包来源记录时返回`legacy-unbound`及source=null：其原Revision.inputs和导入来源仍可读，不猜测或迁移为SourceSpan。旧createObject/导入路径保留此语义，后续依赖准确片段的功能不能把unbound视为已满足前置。

影响查询只返回实际绑定所给准确Revision的Shot；可选range也使用旧Revision坐标，只取相交区间。不同文档/修订及不相交范围不混入。它是依赖查询，不自动推断两版文本差异、不判定创作失效、不修改既有inspectImpact返回结构/Selection，也不启动任务。调用方若已有准确变更区间可筛选，否则用整修订查询查看依赖。

schema v11加性增加shot_sources及shot_positions，v1～v10沿原升级链保全历史，v10→v11只建空表/索引/触发器。来源、对象、顺序、收据/事件同一事务提交；失败全部回滚，同键同请求重放返回原结果，换请求冲突。备份支持准确v1～v11 schema，旧包不先升级；新表纳入全部历史闭包，验证对象/修订/收据/事件关系和源blob选段。恢复禁用既有凭据规则不变；新目录可显式继续本机Core写入。验收见[P3a gates](delivery.md#p3a-双形态-shot-归属与准确来源切片)与[E31](evidence/README.md#e31-p3a-双形态-shot-与准确来源)。

## P3b 最小视听提案合同

这是供P4消费的最小结构化准备，不是完整VisualPlan/Asset/AudioCue/EditPlan系统。`createAVPlan`创建普通Document身份和不可变类型/范围登记（`av_documents`），明确`branchId`、`episodeId`及非空`shotIds`。短片可零Episode；连载所有Shot须为同一明确Episode的P3a已绑定来源。旧未绑定Shot不能冒充准确来源。两个方案使用不同Document UUID，可同名、同来源、各自留存/比较/采用；登记后不能通过普通文档组织命令改变方案Episode范围。

方案Revision继续采用原`text/v1`不可变内容封装，text中是严格校验的`av-plan/v1` JSON。登记决定类型，不从模型输出或旧正文猜类型，也不改写旧Revision。body字段为`schema/projectId/episodeId/shots/cues/requirements`：

- `shots`为有序非空数组，每项`shotId/description/references`；Shot须在登记范围内，来源由其不可变P3a SourceSpan唯一确定，不用相同台词搜索或最新head。可少于登记全集，顺序属于本方案版本，不改其他方案或Shot的全局顺序。
- `references`每项`role/objectId/revisionId/contentHash`，role为character/location/appearance/voice，分别校验Character/Location/Variant/VoiceProfile种类和准确Revision归属/散列。每个方案内同一对象只接受一个准确Revision，遇混用明确拒绝，不自动折叠。同项目Variant父关系与VoiceProfile可选人物归属沿P0约束。
- `cues`每项`cueId/kind/shotIds/source/voice/instruction`。kind为dialogue/narration/music/effect/ambience；source为null或`{shotId,start,end,text}`，码点坐标必须落在所指Shot的原剧本范围内并与原blob逐字匹配。对白必有source，对白/旁白必有准确VoiceProfile三元引用。cue UUID在本方案Revision内唯一；后续消费者使用方案Revision+cueId定位，不把不同方案的局部UUID当全局对象。
- `requirements`每项`requirementId/targetType/targetId/medium/description/references`；目标必须存在于本Revision的shot/cue，medium为image/video/audio，身份定位同样带方案Revision。这里只表达需求，无供应商、二进制Asset、时间轴或隐式执行。

`saveAVRevision`需要`objectId/branchId/expectedHead/proposal`，可带`sourceRevisionId`记录从哪个准确旧版本返修；新Revision父链保留当前写入基线及显式旧起点。服务从已验证结构计算原剧本和人物/地点/造型/声音的准确inputs。通用createRevision、草稿留存及P2候选路径也必须通过类型校验，不能绕过登记写入普通文字或缺失依赖。所有写入沿原收据幂等与head CAS；对象/登记/Revision/收据/事件失败同事务回滚。`createAVReference`只为四类最小引用建立身份和文字Revision，编辑新版本不自动采用。

`avPlan/avPlans/avMaterials/avImpact`读取原事实。impact按被引用的准确Revision返回方案Revision及真正依赖的shot/cue/requirement，需求继承所指目标的依赖。`affected`提示与当前明确Selection不同的准确引用（包括未采用探索输入）；不是删除、自动重绑或强制失效。旧方案/旧基线保留可读，使用旧输入时沿原`baseline=retain`人审。查询按稳定UUID顺序返回版本，UUID不是时间或显示序号。正式采用仍是该方案Document的原Selection；多方案之间不暗设唯一获胜者。

人编保存和Agent执行成功都不构成采用。比较后独立的approveRevision与adoptRevision继续绑定准确Revision、inputs、成员会话和挑战；只有受信人审宿主可签发。工作区的“保留旧输入基线”是显式人审选项，不是模型许可。

工作区`/av`沿原会话/成员权限提供来源Shot、方案、引用、cue及需求编辑，显式保存后可重开。此编辑器无自动草稿：尚未保存的编辑有离开保护，可能丢失的网络响应保留原请求键重试；其他会刷新的动作要求先保存。方案/版本和人审选择均为准确ID。`av-delegate`首次可建立项目合同，已有合同时只为当前方案建立局部delegate覆盖；接管/只读收窄/重新委派沿P2原控制事实，不改其他职责默认合同。

ContextSnapshot材料入口加性接受Character/Location/Variant/VoiceProfile的准确文字Revision，旧`documentId`字段在此也表示这些材料对象ID；非Document没有Episode，明确列入委派和授权后才能使用。原Document快照不重新解释，P2候选/执行目标仍是Document。方案的完整准确Revision输入与P3a坐标一同进入快照；Agent不读成员草稿、不取得Core、lease、人审或宿主控制能力。

宿主默认固定本机mock；只有私有项目配置明确`avCodex:{model,version,reasoningEffort}`才接原probeCodex/prepareCodex/launchCodex。浏览器不能自选执行器、模型、路径或作者；仍须成员显式controlAgent/executeAgent、准确即时合同、单次授权及原P2提交前/结果接收时校验。结构错误输出保留失败观察，不建Revision；有效输出仅经原候选网关留存，接管/收窄/过期/新head继续阻断未授权结果。没有新的任务库或媒体执行器。真实调用需要另外明确授权，本包工程证据只用mock和受信Codex适配接缝fixture。

schema v12只加不可变登记表/触发器，v11→v12同原迁移事务检查锁后版本，不给旧对象赋予新类型。备份白名单接受v1～v12，校验登记/收据/事件、Shot范围、typed正文及准确inputs，新增与全部旧历史同一闭包。旧包先原样恢复，Core首次打开再升级；恢复后旧会话/lease禁用不变。验收见[P3b gates](delivery.md#p3b-最小视听准备与需求编辑)与[E32](evidence/README.md#e32-p3b-最小视听准备与需求编辑)。


## 真实图片来源与作品接收

本节定义真实图片入口的来源合同；本地入口落实见下文P4a-09，既有生成接收接口不承担文件导入。图片作品身份由项目、准确需求/目标、不可变内容与来源确定，不能由供应商URL、模型名、当前目录或“订阅内”标签代替。图像provider是可替换的生产来源，文本provider选择不决定媒体身份。

允许用户显式选择的图片导入、本地或免费能力、订阅内可用能力及另获授权付费生成。接收必须保存实际字节并核验可解码类型、大小/尺寸、内容hash、准确需求/方案/Shot和输入基线、提交者与来源说明；已知原作者/生成方、配置、许可及加工步骤如实追溯，未知项明示。导入者不等于原作者，导入收据/本地处理身份不冒充远端生成request/remote ID，不能给来源不明的文件伪造provider/model/prompt。若有转换，须保留原始字节/散列和可追溯派生关系；不为最小入口预先承诺更多编码格式。

显式导入先限定文件、目标、项目及用途，预览后经受信入口接收；不扫描任意目录、直写DB或把URL/清单冒充可用图片。不发生生成调用的接收无需虚构生产费用授权；涉及外部生成、上传或素材转送时仍须准确外发/账户/模型/参数/次数/费用授权。免费、订阅或可回退都不能绕过此边界。需要持久执行的生成/本地处理继续复用原Run/WorkItem/Attempt、幂等、控制及恢复，不另建媒体任务系统。

接收只建立候选及来源事实，不自动预览、批准或采用。同一需求可接收两份独立真实图片供比较；局部替换/返修产生新候选，旧字节、候选、采用与来源保持。坏文件、越项目/需求、过时基线、幂等冲突及事务失败必须明确处理，不能留下宣称成功的半事实。全部保留图片、来源/接收记录、候选、人审、任务和unknown/取消事实进入原备份闭包，禁原根禁网络恢复后可继续操作。

fake可证明工程接缝，但不能作为Alpha真实图片验收材料；导入真实图片也不能证明其声称provider的生成能力。Alpha的作品链验收与生成provider正式使用前的资格验证分别见[P4a增量gate](delivery.md#p4a-真实图片入口与provider资格)。字段/API与最小v14兼容增量见下文P4a-09，不放宽既有生成API。

## P4 准确制作输入与本次素材选用

统一工作台的媒体制作沿 P3c 准确方案接入。新请求显式携带 `media-input/v1`，指向同库不可变的 `media-work/v1`：固定成员、作品、分支、方案 Revision、所选需求、递归准确输入及内容散列、媒介、配置、调用上限、外发许可和选用方式。该记录只说明本次制作依据，不授予执行权。省略新模式的历史批次、本地接收和复用仍按下节原采用基线解释，不将旧请求重新标成自动选用。

人工保存但未采用的剧本和方案、原创作安排已准确选用的自动成果，都可在明确制作范围内继续。提交与接收核同一准确来源、字节、成员权限及当前控制；后来产生普通探索稿不会偷偷替换冻结输入，也不因单纯尚未采用就阻断新模式。来源被回收、准确版本被拒用、锁定冲突、错项目/用途/方案或撤权仍阻断新的生产与自动选用。读取和历史备份验证检查原事实，不使用后来 head 或 Selection 判旧事实损坏。

图片、视频、人声沿原批次和 Run/WorkItem/Attempt 执行。`ProductionAuthorization.media` 指向准确制作请求，覆盖原目标、快照、配置、共享调用和并发条件；同一请求不能补建授权重置额度。跨分集的一次操作以同库不可变分组关系绑定子范围，总额度及并发在原执行领取处共同约束。准备、预览和读取不派发；明确开始后宿主可在原有效授权内推进。成功项、已提交但未知的项不因页面重开或原键续办再次生成；未知先按原供应商身份核对。

人声需明确将本次供应商声音绑定到准确 cue。剧本中的 VoiceProfile 保留人物和来源身份，不按名称猜测，也不因供应商声音配置而改写共享人物资料。音乐、音效、环境声沿原非人声 WAV 接收及时间映射；图片沿原 PNG 接收。导入固定明确选择的文件及散列、来源说明和使用许可，多次导入同一准确需求按目标 head 的 CAS 追加候选，旧文件、来源和采用均保留。图片/非人声文件导入不伪造供应商 request 或模型身份；视频、人声复用只接受已登记且有可核来源的受信素材。

`media-use/v1` 记录准确候选、需求、文件来源、理由、自动或人工身份及前任选用的 CAS。自动选用须来自本次有效授权接收的候选，符合已冻结的选用规则；当前规则为每项首份有效结果。人工可在同一准确方案、需求和媒介内选回较早候选，仍核其真实字节、来源与当前可用条件。该事实经 R2 素材读取统一投影，不写 ReviewDecision 或 Selection，也不意味着人的正式认可。人工批准、拒用和采用仍由受信审阅入口对准确候选独立确认；需要保留后来发生冲突的输入时，必须显式选择保留原输入。

停止/接手保存原请求或目标范围的不可变停止事实，再沿原控制链停止新派发。已受理的晚到字节可按原规则保留，不能恢复被停止的自动选用。对部分已完成的制作，继续只补办能确定尚未受理的准备步骤；原请求身份、配置和范围不变。自动模式的文件已收到而本次选用未登记时，显示选用待补齐，不能提前宣称完成；原键续办或宿主明确恢复只补原选用，并核当前停止、撤权和人工改选，不重复调用。历史选用按落账时的原控制事实校验，后来撤权不使原备份损坏。恢复包含分组、子请求、授权、原任务、停止与选用关系、所有来源及媒体字节；恢复自身不启动模型或供应商，不复活旧成员会话。

普通媒体读取与准备不读取供应商密钥、不联网探测、不模拟成功。原宿主的正式服务设置允许受信操作者显式保存 OpenAI/百炼账号与密钥，网页不能注入执行器、可执行文件、任意 URL 或供应商协议。密钥经后端加密后保存在成员隔离的本机私有配置，不回传明文、不进入项目事实、浏览器持久缓存、工程日志、项目备份或共享证据；普通读取只投影 hasSecret。配置保存不授予外发或执行权，生成仍逐次冻结准确范围、模型/参数、调用上限和费用条件。当前 OpenAI 图像配置代码与离线验证不等于真实供应商资格，也不证明任何 API 赠额资格或费用金额上限。实现分工见 [媒体装配](architecture.md#p4-媒体制作与统一审阅装配)，阶段 gate 见 [实施安排](delivery.md#p4-媒体制作与统一素材审阅接入实施安排2026-10-29)。

### 镜头制作与试映

`prepareShotTake` 从已保存的镜头、画面需求、声音原句和成员可用服务核算次数，读取不生成。`startShotTake` 以同一准备摘要和原命令号登记本次选择。一次包含 1 至 100 镜，每个方案限一个准确版本。张数按镜头计算，视频逐镜计算，配音按所选对白和旁白计算。总计最多 1000 次，当前按顺序执行。生成请求有上限，费用由服务按实际用量结算。提交后不自动增加数量或换服务。批次、费用条件及生成目标变化须新开一次。

- 按定妆、场景和本镜选图，保存图片身份和字节散列。可用同作品的筹备图或准确的图片素材版本。图片和视频各自拥有文字要求。按发送顺序标明已选择的定妆照和场景图对应谁和哪里。导入文件名不作为提示词。参考生图、参考生视频、指定首帧与指定首尾帧分开。先出图再做视频时，参考图供出图使用，选中的构图供拍摄使用。更换后续定妆照不改已开拍的输入。
- 只出图不代选。要拍视频时，可以让创作者选一张，也可自动取第一张。选图只在这次制作里生效，重复点同一张不再次生成。视频和人声依次计入本次制作，不要求通过人工批准才能剪辑。停止后保留已有内容与迟到记录，不再启动下一项。已撤销授权不能因成员恢复权限而自动复活。
- `readShotScreening` 由这次制作对应的真实 EditPlan 和素材版本得出。每份方案各自成段，按镜头顺序和原句播放。未配的声音留白。配音超出该镜时，试映临时延长末帧，同步顺延后续镜头及其声音。保存的剪辑保留源时长和未截短的声音，正式审阅或播放仍会检查缺项、采用情况和时长。工作剪辑不会自动取得正式认可。

### 统一服务配置与冻结身份

服务配置是本机连接事实，不是作品内容或第二任务系统。成员各自拥有服务列表、递增配置版本与按能力默认；宿主仅允许可信操作者保存、编辑、停用、移除、检查和设默认。保存用成员级 CAS 和不可变 commandId/意图收据，丢回执只查原操作，不持久浏览器密钥。图片配置由对应协议校验；文字只保存已有 Codex 非秘密选择，不扩展文本路由。

每次生成固定服务 ID、不可变修订、模型与参数。新准备只能选当前启用且有凭据的修订；既有已受理任务按旧修订继续或核对，改 Key、改名、停用、移除不重绑、不重发。移除从新选择隐藏，但历史配置和加密凭据修订仍供在途原任务读取；不能宣称立即擦除历史凭据。项目备份不含这些本机凭据，恢复后不自动连接、续发。

OpenAI 检查是明确用户触发的只读认证请求，不证明图片权限或余额；百炼目前仅本地核对地域、业务空间与参数，不能称为连通。单张试生成仍绑定已有准确图片需求、原生产授权/Run/Attempt和候选接收，可能计费；不建立脱离作品的测试任务库。

## P4a 图像批次与共用媒体接收合同

以下保留schema v13已实现的生成路径合同及原P4a工程边界；上节的新来源要求不追溯改写其任务、媒体清单或旧验收。

本切片以已采用的准确P3b方案及其中1～20项Shot/image需求为入口。`createImageBatch`核方案Selection及其直接/递归依赖的准确采用；不接受当前head猜测、cue/video/audio需求或不在方案中的ID。批次仅登记目标、输入、配置与调用预览，不授予执行权、不移动Selection。每个目标为不可变登记的Document，初始`image-request/v1`清单和后续`image-result/v1`清单沿text/v1 Revision保存；它是图像需求的准确作品事实，不是可任意编辑的普通正文，也不是另一套任务或采用系统。

schema v13加性增加`image_batches`、`image_targets`、`media_receipts`。目标冻结project/branch/planRevision/requirement/inputs及provider/model/adapterVersion、宽高、seed（无能力时null）、quality/background/outputFormat与maxBytes。输入传输范围为显式所选方案、其准确文字依赖和本目标起点；没有隐式素材目录、私有草稿、网络URL下载或二进制参考外发。改配置需要建立新批次并重新授权；局部重做保持原配置，沿同一目标新Run形成新候选。

受信宿主使用原CreationContract/UserOverride/ProductionAuthorization，职责为image；每个准确目标仍绑定ContextSnapshot、Run/WorkItem/Attempt与原控制basis。一个批次由一组既有Run组成（每个目标一个WorkItem），批次表不保存执行状态。共享授权确定maxCalls/maxConcurrent/文字输入输出界限，媒体自身另有冻结的1～16MiB接收上限及不超过4096×4096像素；不将原文字额度放大为二进制额度。领取、提交意图、启动、占额及取消沿原事务。cap=1针对同一共享ProductionAuthorization，包括reserved/submitted/unknown/cancel_requested；新授权是独立、明确的创作者决定，不是对未确认提交的自动重试。

稳定requestId为Attempt UUID，提交意图先持久化，再允许受信适配器启动。真实或fake执行器只拿冻结输入和观察回调，没有Core、lease或人审能力。供应商已受理后响应丢失保持unknown，占额不释放；重开、超时、下载/解码失败不会自动重新生成。fake供应商持久call账本支持独立查询与进程强退；账本仅为合成远端，不是项目任务事实源。`reconcileImageSubmission`只在受信宿主确认相同request/remote identity且原lease及控制仍有效时把unknown恢复为submitted；失去lease、取消或接管后的字节只沿原晚到路径保全，不产生可采用候选或恢复任务链。

共用接收`controlledExecutionHost.observeMedia`把字节作为宿主侧独立参数传入；命令/收据仅保留准确清单。当前支持8-bit非交错RGB/RGBA PNG，验证完整签名、所有chunk CRC、完整zlib流、像素大小、解压长度与每条扫描线filter；支持列出的无像素语义元数据，不接受动画PNG、未知关键chunk、JPEG/WebP或仅URL。类型、实际尺寸/字节数、SHA256、request/remote身份、provider/model/adapterVersion必须一致。有效字节先沿原内容库fsync/rename，再在原SQLite事务提交不可变媒体收据及原持久观察；业务失败时不留下成功/候选半事实，可能存在未引用字节，按既有保留规则纳入备份，不自动清理。

候选、预览、批准与采用仍为四种不同事实。只有经过接收且非晚到的原P2候选可以生成人审图像修订；通用Revision/Agent工具不能靠伪造清单获得媒体身份，初始需求清单不能批准/采用。人审仍核准确revision/selection版本/依赖；保留旧输入须走原显式retain决定。比较与局部返修不覆盖旧候选、旧Selection或取消记录。

备份闭包包括新表、原控制/任务/候选/决定、PNG原字节及全部原blob；重新校验媒体来源关系、清单、实际可解码字节与散列。缺失、损坏或只有清单不可声明完整。恢复到新目录不复活旧会话/批准/lease，也不恢复fake供应商或真实凭据；无原供应商账本时未知任务仍未知。恢复后新的本机宿主可明确重新委派其他/新工作并继续Core与工作区操作。

真实供应商接缝仅由受信宿主启用。`openai-image-adapter.mjs`固定候选联调配置，私密凭据只由宿主回调读取并送官方端点；不进入项目事实、输出、备份或共享日志。默认拒绝真实网络，工作区始终fake。HTTP不接受供应商、模型、路径、执行器或作者。原交付待授权范围见[P4a真实授权边界](evidence/p4a/README.md#真实供应商授权边界)，保留为该适配器资格验证提案；本地通过不关闭其真实联调gate，其他真实图片入口也不代替该provider资格。Alpha不以启用该付费路径为必要条件。

## P4a-09 显式本地图片接收合同

`receiveLocalImage` 仅由受信本机宿主调用 `Core.receiveLocalImage(command, memberSession, bytes)`；普通JSON命令、Agent工具和生成执行器不能取得此能力。工作区文件选择器先在浏览器本机预览，再把显式选择的文件发送给同源127.0.0.1宿主；不接收路径/URL、不扫描目录、不转换原图、不发起生成任务或外部调用。支持范围沿原PNG校验：非交错8-bit RGB/RGBA、16 MiB以内、各边1～4096。浏览器能显示不代表后台校验通过。

命令沿原信封及幂等收据，payload为 `branchId / planId / planRevisionId / requirementId / objectId / expectedHead / contentHash / source`。首次接收objectId和expectedHead为null；同一branch、方案准确Revision、requirement只建立一个本地图片目标，后续明确传该objectId及准确head进行CAS追加。目标冻结准确Shot需求与方案全部输入；必须为当前已采用方案且所有递归输入仍为采用基线。文件名、显示编号、最新head均不能推导方案归属；方案或输入过时拒绝新接收，旧历史保留。输入变化后的新方案Revision建立新目标，不原地改写旧目标。

schema v14仅加不可变 `local_image_targets` 与 `local_image_receipts`，生成路径的v13三表不变。本地候选是原Revision服务创建的不可变text/v1清单，正文为 `local-image/v1`；这仍是既有Candidate/Revision语义，不写agent_candidates、不虚构Run/Attempt或远端身份。每份接收登记准确Revision、原始字节hash、实际PNG类型/尺寸/大小、basisHash、receiptId及受信会话得出的receiver。`source.description`和`source.permission`是必填的用户来源/使用许可声明；`creator`（原作者/生成方）、`origin`（来源渠道）未知为null；已知生成配置或加工经过可如实写在说明中。receiver是导入者，不等于原作者；没有provider/model/prompt/requestId/remoteId占位字段。本入口记录来源声明，不自动证明版权或第三方生成能力。

`localImageTargets / localImageTarget / localImageBytes` 查询同库事实和已校验内容字节。候选正文只能由接收事务创建，通用createRevision不能向登记目标写假媒体；目标不能被organizeDocument移到别的Episode。接收不改preview、Selection或已有决定；相同成员/命令/输入/来源重放只返回同一收据且重新核对已存字节，换材料或来源产生幂等冲突。新的显式命令可保留同内容的独立修订，存储按hash复用。

拒用使用既有人审确认宿主及decisions表的 `rejectRevision` 动作，字段同approveRevision，需准确Revision、expectedSelection、输入基线、理由和一次性批准令牌；浏览器需approveRevision权限。它与批准均不移动Selection，不删除图片或旧采用；一个候选若在批准后被拒用，再次采用前须重新明确批准。决定顺序按持久事件序号，备份恢复不依赖rowid。预览、批准和正式采用仍分别执行；返修是向同一目标接收新图片，不覆盖旧候选。已采用图片后来被拒用仍保留原采用事实，替换须另行批准/采用新候选。

接收在原项目BEGIN IMMEDIATE事务中核验范围、来源、字节，落内容、登记候选和接收事实、写收据/事件后提交。失败不发布成功事实；原内容库允许保全事务回滚后未引用或pending字节，这些不是候选或可用媒体，不自动清理。备份必须闭合所有本地接收/Revision/来源/决定和实际字节，校验准确方案/需求/输入关系与清单hash，保留原生成任务、unknown/cancel及授权事实；缺失/损坏拒绝完整备份或恢复。恢复禁用旧会话/凭据，重新取得受信成员会话后可沿同一入口继续。

工程fixture只验证接收合同；两份获准真实创作PNG的双形态比较、人审、重开及隔离恢复是独立最终材料gate，见[P4a-09验收](delivery.md#p4a-真实图片入口与provider资格)。不能用截图、色块或fake产物补成真实PASS，亦不改变原P4a-08资格状态。

## P4b-01 最小视频生产合同

`createVideoBatch` 从当前明确采用的准确 P3b 方案选择 1～20 项 Shot/video 需求。零 Episode 与所选 Episode 使用同一入口；方案、剧本及文字参考的直接/递归采用基线都必须仍有效。目标冻结 project/branch/planRevision/requirement/inputs、provider/model/adapterVersion、strategy、媒体参数和 maxBytes。显示编号、改名、文件名、未采用的新 head 不改变它；更新已采用的上游则阻止新执行。批次只登记生产目标，不签发授权、不修改采用。

旧 P4b-01 的 `text-to-video` 只传文字，不读取图片或扫描目录。新增[镜头制作](#镜头制作与试映)明确选择图片时，使用相应的视频策略和独立记录的准确引用。旧的纯文字请求保持原义。

schema v15 只加不可变 `video_batches`、`video_targets`、`video_receipts`。目标仍是 Document，初始 `video-request/v1` 与候选 `video-result/v1` 清单沿 text/v1 Revision；没有第二 Run/WorkItem/Attempt、状态机或额度账本。执行职责为 `video`，工具身份 `video-production`；原 CreationContract/UserOverride/ProductionAuthorization 核验准确材料与配置，原 cap 包括 reserved/submitted/unknown/cancel_requested。确认失败后的重试是新的 Attempt，继续消耗同一授权 maxCalls；unknown 不因超时、重开或无法查询而自动重发。

首版接收 profile 为非 fragmented MP4、单 H.264/yuv420p 静音恒定帧率视频：宽高均为 2～640 偶数、1～30 fps、1～300 帧、最长 10 秒、最大 16 MiB。冻结参数为 width/height/fps/frameCount/seed/outputFormat，时长由帧数及帧率定义；工作区固定本机 fake 的 64×48、4 fps、8 帧。容器完整边界、完整解码、逐帧尺寸/时间戳/帧数、实际时长与流信息共同验证，拒绝空流、PNG 冒充 MP4、截断、坏码流、超界、附带音轨或不支持的格式；不静默转码。缺少本机 ffmpeg/ffprobe 明确失败，不降级为文件头验证。

`controlledExecutionHost.observeMedia` 继续是唯一受信生成字节接收入口。清单含原始字节 SHA256、mimeType、byteLength、width/height、durationMs/fps/frameCount/streams，以及准确 requestHash/Attempt requestId/remoteId/provider/model/adapterVersion。接收先完整验证，再经原内容库写入/fsync/rename，在原事务登记视频收据与持久观察；失败不发布成功半事实，未引用或 pending 字节仍按原规则保全。普通 JSON、Agent、浏览器不能直接提交二进制观察或凭清单伪造视频候选。

`reconcileVideoSubmission` 只是原受控执行中的模态限定对账命令，不新增执行事实源。query 不调用 submit；只有同 Attempt/remote identity、有效 lease、控制及输入才可继续原接收。取消、接管、lease 丢失后的结果保留原来源与原取消/控制事件，并标注 late，不自动形成可采用候选或恢复失效后继。取消只说明本地意图，fake 不能证明远端撤单或费用结算。

同一需求的独立视频候选可查询/播放/并列比较、预览、拒用、批准和正式采用。它们沿原 Candidate/ReviewDecision/Selection；局部重做新增候选，不覆盖旧字节、旧决定、旧采用或无关目标。初始需求清单不能批准/采用，执行器没有人审能力，拒用后再次采用须重新批准。工作区只开放固定 fake，不提供 provider/模型/路径/凭据/作者注入；受信成员的显式控制与执行权限保持原合同。

备份仍为原闭包，加入三表及实际视频原字节，并复核方案/需求/输入/执行/观察/候选关系、媒体清单和完整解码。v1～v14 旧包按自身 schema 恢复后加性升级，P0～P4a-09 事实不重解释。恢复禁用旧会话/批准/lease，不备份供应商账本或凭据；未知结果保持未知。全新目录在禁读原项目根、禁外网后，可比较原字节及全部事实并在显式新委派/授权下继续视频与人审。

本包工程 PASS 与真实视频 provider 资格 pending 分开报告；没有真实生成调用、真实创作质量、人声/非人声素材生产、EditPlan、完整播放器或 Alpha 就绪结论。可复核 gate 见 [P4b-01](delivery.md#p4b-01-视频最小生产纵向链)。

## P4b-02 人声与非人声接收合同

`createAudioBatch` 从当前已采用的准确 P3b 方案选择 1～20 项 Cue/audio 需求；仅 dialogue/narration 进入生成路径，两者都须有准确台词 source 与 VoiceProfile 引用。来源保留剧本 Revision/blob/Unicode 码点范围、原台词、Cue 的跨镜头 shotIds、VoiceProfile Revision/hash、需求和方案 Revision，身份是 `(planRevisionId, cueId, requirementId)`，不是台词文字、显示编号或当前 head。音乐、音效、环境声通过下述显式接收入口，不冒充人声生成。相邻集或其他作品的同文台词、镜头、需求不能替代准确引用。

每项冻结 timing 为 `anchorShotId / startMs / intendedDurationMs`：锚点必须在 Cue 的 shotIds 中，起点是相对该镜头的毫秒偏移（0～3,600,000），预期时长1～60,000毫秒。接收清单保存实际 sampleFrames、采样时基、源入点0/出点sampleFrames、实际时长、相对终点及预期时长差值。真实时长不被裁剪或拉伸来伪装符合预期；关系供后续EditPlan消费，本包不推定镜头绝对时间线、不混音、不自动口型同步。

`audioBasisStatus` 区分准确 Cue 直接依赖受影响项、方案Selection变化及沿原递归输入规则得出的 productionBlockers；`audioImpact(revisionId)` 列出引用该准确修订的目标及 Cue/shotIds。改了另一个 VoiceProfile 不把本 Cue 标成直接受影响，但同一方案的旧递归基线可阻止新生产；这是旧输入控制合同，不能静默放宽。旧目标、候选、来源和采用不重绑；返修选择同一准确目标追加候选，或基于新方案Revision建新目标。人审保留旧基线须显式使用原 retain 决定。

schema v16 加性登记 `audio_batches / audio_targets / audio_receipts / local_audio_targets / local_audio_receipts`。生成目标仍为Document，初始audio-request/v1和结果audio-result/v1沿text/v1 Revision；职责audio、工具audio-production，原ProductionAuthorization、Run/WorkItem/Attempt、共享占额、lease、unknown、取消和晚到保持唯一事实源。`reconcileAudioSubmission`只在准确Attempt/remote、有效lease及现行控制下恢复接收；查询不提交。确认失败可在剩余额度内新Attempt重试，受理丢回执/进程死亡的unknown不自动重发；取消是本地意图，晚到字节保全但不形成可采用候选。

首版仅支持原始 RIFF/WAVE PCM signed 16-bit little-endian：单/双声道，8/16/22.05/24/32/44.1/48 kHz，最长60秒、最大16 MiB。校验完整RIFF/chunk边界、fmt/data唯一性、采样排列/字节率/对齐/样本总数及每个原始PCM样本；拒绝压缩WAV、float、额外数据/截断/未知不支持chunk、错误类型及越界，不静默转码。SHA256针对收到的完整原字节，媒体信息与清单逐项比对。生成配置另冻结maxBytes/maxDurationMs、provider/model/adapterVersion及声音渲染参数；结果必须匹配准确Cue身份、VoiceProfile、spokenTextHash和时间关系，并含非静音采样。

fake路径调用本机已安装macOS `/usr/bin/say`，以准确台词产生真实人声WAV；工作区固定Tingting、22050Hz单声道，语速160±10的两个端点按该目标提交序号交替，实际渲染语速持久记录。输入文本通过私有UTF-8文件传入，禁止语音引擎控制序列；无网络、无真实材料或声纹克隆。VoiceProfile引用是准确创作身份，fake固定系统声音不证明能实现该资料的音色或创作意图；解码与非静音证据不是真人听感/读音质量验收。实际声音供应商仍须另获授权、通过独立资格验证。

`Core.receiveLocalAudio(command, memberSession, bytes)`仅给受信本机宿主，普通JSON/Agent/执行器不可取得。payload沿本地图片接收字段并增加timing，要求明确已采用方案中的music/effect/ambience Cue。首次objectId/expectedHead为null，同branch+planRevision+requirement唯一目标，后续以准确head CAS追加；时间/来源基线不可原地改写。原WAV完整保留，local-audio/v1包含receiptId/basisHash/contentHash/实际媒体信息/placement、会话receiver与必填source.description/source.permission，creator/origin未知为null；不虚构provider、model、远端请求、Run或费用。声明是提交者提供的来源/许可依据，不自动证明版权。

两种来源都使用原预览、拒用、批准、采用和历史；接收或执行成功不改变Selection，拒用保留旧采用，再次采用被拒候选须重新批准。通用修订不能伪造登记声音，初始请求不可人审采用，目标不可迁到另一Episode。原事务把内容、接收、Revision/候选、收据事件闭合；失败不发布成功事实，未引用/pending字节仍保全。备份包含五表与全部原字节，并重建准确方案/Cue/来源/时间、任务观察/候选/决定关系；旧v1～v15按原schema恢复、可写打开再升级。恢复不复活旧会话/lease或供应商账本，unknown仍未知；新会话和显式新委派/授权可继续声音生产、接收及独立人审。

## P4b-03 百炼真实路径资格合同

真实配置是原目标config的加性分支：bailian-wan/wan3.0-video及bailian-cosyvoice/cosyvoice-v1的service冻结cn-beijing和业务空间，参数分别为原生视频resolution/ratio/duration/audio/prompt_extend/seed/watermark与声音voice/rate/pitch/volume/sampleRate/channels/outputFormat。首验固定480P/1:1/5秒无声、longxiaobai/WAV/22050Hz；不改变旧fake配置语义，未来生产模型替换必须新目标与授权。视频完整解码profile不扩容，原生档位匹配方形480～640、30fps/150帧/5秒，实际尺寸保留；声音rate为供应商倍率，不冒充旧系统语音每分钟字数。

Wan仅向供应商发送准确已冻结requirement.description；Cosy仅发送准确Cue source.text和列明参数。完整上下文、VoiceProfile正文/样本、作品身份与人审宿主不外发。采用方案、准确剧本/VoiceProfile修订和创作控制仍是本机生产核验依据。批次与首次外部调用许可分离，首次最多各一次，不从此前fake授权推定真实费用/外发许可。

供应商请求身份、task_id、状态、可得数字usage、原流hash沿原execution_dispatch_events的有界message存储。供应商字符/视频秒数不能塞入token统计；未知usage/金额保持null。没有新的额度账本，原授权maxCalls=1约束同授权所有Run/Attempt，响应丢失或超时保持unknown而不重新生成。Wan凭原Attempt持久task_id只查询，查询鉴权失败不表示原任务失败；明确FAILED/CANCELED才对账终态。Cosy任务ID来自客户端Attempt UUID且须获task-started确认，文本只提交一次；完整task-finished与媒体解码缺一不可，断线/超时/本地停止不称远端取消，不提供伪查询。

受信适配器不签发人审。生成成功经原observeMedia/接收/候选，Selection保持空或旧值；接管/取消/lease失效后的成功保留late与原来源，不能新建可采用候选。原接收profile不兼容时，真实宿主保留原产物及hash，记录失败边界，不静默转码。CosyVoice v1已完成流允许一项有证据的封装增量：仅44字节PCM16/22050Hz/单声道头中实测RIFF=0x7fffffbf与data=0x7fffff9b占位长度可改为实长；其他头、数据、采样及通用inspectAudio限制不变。audio-result/v1可加packaging（cosyvoice-wav-lengths/v1），记录原始hash/字节数、PCM hash及两个原长度值，最终hash仍指派生文件。接收须验证原Attempt的run-task、task-started、task-finished、original-bytes顺序、task/hash/长度一致；逆向恢复两个字段并按原hash核验后保存独立原blob，备份必须同时包含和验证原始/派生字节。未完成流、缺证据或源hash不符不得补头。备份核验仍覆盖实际原字节与原所有事实；真实材料及真实隔离恢复是独立资格证据，合成通过不能代替。

P4b-03当前单次真实费用授权只允许免费：两模型的对应账户免费余额足够、额度有效、用完即停开启且生效是调用前提。受信宿主记录用户控制台确认及准确模型/空间，不能将声明或本地参数校验称作程序验证账户状态/供应商保证；金额未知仍为null，不代表接受付费。缺少确认拒绝调用，旧接受费用不确定性的授权文字不用于新任务。

P4b-03既有真实流的离线补接收沿原Attempt及来源，不新建生成任务或回放协议。失效lease/恢复副本仍遵守晚到合同：保留接收清单和两份字节，记录late，不能自动创建候选、签发人审或移动Selection；旧unknown事件及首次not-qualified报告保持历史。此限制不能通过调时钟、复活lease、另建伪供应商任务绕过。

P4b-03视频兼容增量：原文件未声明SAR时不声称其显式为1:1。只有单avc1样本项和轨道原生尺寸与解码尺寸一致、movie/track单位矩阵、无pasp/clap/track aperture及未知样本扩展，且全帧尺寸/像素格式一致、无相反SAR声明、原严格完整解码通过，才接受原字节。清单不伪造供应商SAR字段，独立证据记录容器显示依据，任何缩放/旋转/冲突或缺乏证明均拒绝。正式下载新增准确实测OSS加速主机，仍不带认证头、不跟随重定向。


P4b-03文字声音设计迁移采用新的显式配置分支`bailian-cosyvoice/cosyvoice-v3.5-flash`（adapterVersion 2）；不改旧v1配置或longxiaobai来源。`voiceDesign`是受信宿主取得的`cosyvoice-designed-voice/v1`回执，固定文字设计请求、cn-beijing/Workspace、create/query request_id、准确voice_id/target_model、OK状态及原试听WAV/hash/采样/usage。新建VoiceProfile Revision正文规范化绑定整份回执；创建音频批次及备份校验均要求它与准确Cue.voice修订内容相等。单有模型名、系统音色、复刻URL或任意voice_id不能替代设计来源。

音色创建是独立的受信供应商配置步骤，不伪装为Cue合成或生成候选；最多一次`voice-enrollment/create_voice`及一次`query_voice`。未就绪、响应丢失、身份错配均停止，不重复创建、不自动查询循环、不自动进入TTS。设计试听保留在私有附件包，不是作品对白；其hash与参数进入回执及VoiceProfile，完整附件须另随运行包保全/隔离恢复。后续TTS单独授权准确已返回且由用户接受的voice_id，复用既有ProductionAuthorization、Run/Attempt/额度/候选/人审/Selection。新音色的供应商状态无法离线证明，回执是受信宿主记录而非供应商数字签名或当前永久可用保证。

新入口分别记录创建及就绪查询免费适用的用户确认、合成免费余额有效足够及用完即停已生效的用户确认；确认不足在读凭据前拒绝，参数不替代当前会话授权。公开免费规则、用户声明与程序可核事实分开；实际金额未知仍为null，不接受额外付费。v3.5当前只接收实际严格PCM16 WAV；不把v1实测占位长度修复推广到新模型。遇新封装差异先保留原始字节/hash并停止，不凭旧模型证据静默修复。WS task-finished中的可得累计字符usage与request_uuid亦保留；无可靠远端任务查询/取消时仍为unknown/本地停止。


P4b-03当前人声资格主线新增显式`bailian-qwen-speech/qwen-audio-3.1-tts-flash`分支，系统音色固定`xieshurou_v3.1`。原CosyVoice v1与v3.5设计分支不改写、不作为新系统音色来源；Next不在本轮范围。新的VoiceProfile准确修订以`system-voice-profile/v1`绑定provider/model/space/voice及官方音色目录来源，批次创建及备份核验要求正文与冻结系统音色身份一致；不从旧longxiaobai或设计voice_id推断新音色。

Qwen当前采用一次同步非流式HTTP POST，使用`input`参数和`SpeechSynthesizer`端点；HTTP 200、有效request_id/audio.id、finish_reason=stop和实际音频字节完整校验缺一不可。原Attempt UUID与供应商request_id分开，manifest.remoteId为后者。完成、下载来源散列、原字节hash/长度及可得input/output/total_tokens沿原事件持久化，媒体接收/备份再次核对同一Attempt完成链。供应商未提供cached tokens时不伪造Core usage字段，可得Token数字保留于协议事件，账单金额仍null。

原临时URL仅用于一次无认证下载，不能冒充媒体。只接受官方示例的准确北京OSS主机；HTTP locator显式改用HTTPS下载并记录两URL的hash及httpsUpgrade，不发送明文签名URL，不将API Key发往OSS，不跟重定向。正常WAV严格验证后原样保存在既有内容库；Qwen首次真实下载已独立证明同一固定占位头，按下述显式派生处理。不转码；其他不兼容字节先留存私有原件，候选不成立。错误响应/未知/断线不重发，没有可靠远端查询/取消能力时如实unknown/本地停止。下载失败、URL失效或响应丢失不能以重新POST自动恢复。

本轮仅免费许可仍需新的一次明确授权。用户报告本模型免费余额100万Token/剩71天是账户观察，不代表程序实时核验；对应“用完即停”已开启生效仍须确认。缺确认在读Key前拒绝；Cosy v3.5无可用免费额度暂缓，不回退至它或Next。成功候选后的真人审阅/批准/采用必须独立完成，最终真实资格需采用后备份与隔离恢复，不能用离线合成人审或技术接收通过代替。


P4b-03 Qwen实测WAV增量：共享`wav-lengths.mjs`只实现固定44字节PCM16/22050Hz/单声道头中RIFF=0x7fffffbf、data=0x7fffff9b两个长度字的可逆修正；通用inspectAudio、PCM、其他头字段不放宽。Cosy v1仍保留原`cosyvoice-wav-lengths/v1`和WS完成合同；Qwen使用独立`qwen-tts-wav-lengths/v1`，不借用Cosy身份或事件。两者均记录原hash/长度、PCM hash/原长度值，最终hash指派生字节，受信接收/读取/人审/备份/恢复必须同时核验两份blob及关系。

Qwen派生接收再次核对原Attempt唯一且有序的submit-intent→HTTP 200→response-complete→download-source→original-bytes，供应商request_id/audio.id及原流hash/长度一致。只允许明确packaging对应的完整下载之后单次INVALID_AUDIO_BYTES历史检查失败；真正transport timeout、供应商失败、本地停止、前置/重复错误或缺完成事实仍拒绝。该例外证明已下载的原件完成，不改变原unknown历史、授权或lease。首次真实产物离线补接收在新恢复副本只能late，无候选/人审/采用；真实字节加合成HTTP的双形态候选验证必须明确标记offline replay，不能关闭真实provider资格。用户试听满意不等于准确Revision的批准/采用。

## P5a-01 准确 EditPlan 与连续看片合同

schema v17仅增加不可变 `edit_documents` 类型/范围登记，作品计划仍是同库Document上的text/v1 Revision（正文 `edit-plan/v1`），不新增媒体、任务、人审或采用事实源。`createEditPlan`原子创建登记与初稿；`saveEditRevision`以expectedHead CAS留存，sourceRevisionId绑定所看历史，父修订保留当前头和历史来源。普通createRevision同样接受类型验证，不允许写未校验正文；组织命令不能改变登记Episode。旧未登记EditPlan文字身份仍不代表连续看片计划。

登记固定同项目方案身份、准确Episode/null及非空镜头范围。每份Revision固定准确AV方案Revision/contentHash、显式镜头顺序和素材Document/Revision/contentHash；素材必须有对应P4不可变接收及候选证据，不能用请求稿、任意Asset文字或供应商URL代替。视频/图片需对应同准确方案的Shot需求，声音需对应同准确方案的Cue及其冻结锚点。镜头准确来源沿P3a不可变SourceSpan，查询呈现原剧本Revision/blob/码点；不跟随当前head、组织顺序、preview或新候选漂移。

时间线固定为1/1,000,000秒整数tick、单个连续画面轨；视频源入出点是CFR帧序号，独立声音源入出点是PCM采样序号，分别保留原1/fps和1/sampleRate时基。时间线长度由原有理数时长四舍五入，误差最多0.5微秒，源序号不舍弃、不伸缩原媒体。初始组合使用完整素材，声音绝对起点=所选锚点镜头startTick+原startMs×1000，gain=1；声音不得越出所看片段。明确选择图片产生两秒 `still` 片段，绝不把缺视频自动转为静帧。该整数时基与源有理数关系为后续调整保留接缝，不提供专业后期交换或渲染成片。

缺失material=null可留存为待修计划；明确未采用/过时素材也可保留准确计划和候选预览。查询分别报告缺失、未采用/已换采用、过时输入、原字节不可读取/损坏及声音越界。读取核hash和原P4 codec；有封装派生的声音还核原blob存在。预览必须所有片段可读、声音在范围内；正式看片必须计划本身及所有准确素材/依赖当前采用且无阻塞。旧计划不因诊断改变。原可信人审分别批准/采用；缺失、不可读或从未采用的素材拒绝人审，保留曾采用的旧基线须明确retain，正式看片仍显示过时并阻断，用户可主动旧基线预览。

`editPlan/editPlans/editMaterials/editPlayback/editMediaBytes`经唯一Core读取。媒体字节接口只能读取该准确计划修订内的已证明素材，不接受路径、URL、模型、作者或执行器。浏览器不签发成员、批准或真实生产授权。保存、preview、ReviewDecision和Selection各自保留；计划保存不会重写原P4候选、媒体或采用。

备份精确白名单扩至v17；重建登记/创建收据/来源/修订依赖及时间关系，素材闭包仍沿P4接收事实。v16旧包按原schema恢复，首次可写Core打开原子加空登记；恢复禁用原会话和批准凭据，以新可信成员会话继续。可复核合同见[P5a-01验收](delivery.md#p5a-最小看片分包)。


## P5a-02 视听调整与可信重新进入合同

不新增schema或采用事实。`saveEditRevision`沿v17准确素材、注册范围、微秒/帧/采样时基与expectedHead CAS保存新Revision；旧媒体、父链、候选、人审和Selection保持。工作区可显式重排原镜头范围、调整视频源入出帧、声音全片绝对起点、源入点/采样长度及0～2增益。画面重新连续排列，声音不随重排自动移动；源范围整数和有理数时长由Core复核，越出作品的声音可作为待修计划保存但拒绝看片和采用。主动静帧可调长度，缺失视频不变静帧。未确认调整不能正式看片或送人审，保存后读取准确Revision，正式采用仍是独立可信决定。

页面调整缓冲不是Revision或采用事实，按成员/作品/对象/历史修订/原CAS基线绑定。修改、丢响应原请求键和未确认正文保留在当前标签的sessionStorage；刷新/重新进入不覆盖缓冲，跨成员恢复拒绝。未知响应锁定原请求，重试同键；HEAD_CONFLICT保留全文，仅明确核对当前保存头后可另存，父链仍保留历史来源。离开提示、明确放弃和本机JSON下载/导入提供显式防丢途径。标签暂存不是权威自动草稿或跨设备恢复承诺；关闭标签、浏览器存储不可用或服务重启换地址前，应先保存或下载未确认调整。文件恢复不授予权限，服务端再次核对准确范围/来源与CAS。

原成员会话最长30分钟，可信宿主可只缩短期限用于实际到期验证；浏览器不能设置期限。到期阻断读写/人审和开始播放，已在播放立即停止、缓冲保留；到期提示进入当前视口，避免在下方调整区误判按钮无响应。`inspectReviewSession`和`reenterReviewSession`只给受信本机宿主：后者核验当前active成员及OS uid，不重新激活被移除成员，不继承批准凭据。普通CLI/Agent无此能力。

受信工作区启动终端的`r 成员序号`签发原配置成员的5分钟一次性重新进入链接；无HTTP签发/任意作者入口。粘贴原页后，服务端核验链接期限和当前cookie成员，逐项目取得新会话并保留原actions/branch范围；同成员旧访问cookie、启动key及待确认挑战失效。新会话仍有期限，不自动延长、恢复过期批准或允许换成员。新启动器重新读取私有政策，改变许可须由受信配置完成。此边界继续是同OS账户本机凭据交付，不是远程实名认证；日常调整/保存/重新进入不需数据库命令或验收脚本。恢复包仍禁用旧会话/批准，重新配置可信宿主后继续原作品事实。

## P5a-03 已核验媒体复用与主控连续操作

schema v18加性登记`reused_media_targets`/`reused_media_receipts`；目标固定新作品/Branch/准确已采用AV Revision/Requirement/Shot或Cue及Episode。复用产生新Document Revision和本机接收事件，不产生新供应商Attempt、远端request、费用或Selection。普通execute/Agent JSON不能声明接收能力；受信来源加载器只读取显式指定并固定散列的禁用凭据备份及资格记录，源SQLite只读、不经过Core升级。原供应商manifest、原修订/来源/候选/决策/执行/控制全表、包清单/schema/SQLite与全部原blob进入当前内容库的不可变来源证据；这些源项目UUID只属于档案证据，不是当前作品可写引用。源包逐表/文件校验链绑定原清单散列；复用者不冒充原作者、供应商或原人审者。

视频复用只绑定当前明确Shot用途；对白/旁白复用须当前准确Cue台词与原台词相等，当前准确VoiceProfile正文与原Profile相等。新Cue的合法锚点和时间关系沿原audioBasis；来源实际采样/帧数仍由原字节校验。新对象独立预览、拒用、批准和采用，旧采用不自动携带；新head不改旧EditPlan。EditPlan只解析本作品准确Revision及对应接收事实、完整来源闭包，按原帧/采样时间基准播放；缺源档案或原媒体也是诊断阻塞，不能寻找另一个候选补缺。显式静帧仍走既有本地图片入口和主动选择语义。

受信`creatorTools`把当前Codex接到同一Core的readContext/submitCandidate/candidateResult、status/mediaStatus/continue；没有内层模型调用、供应商执行、人审、成员草稿、作者/路径/SQL入口。私有启动配置固定项目/Branch/目标/准确快照与既有ProductionAuthorization。每次读取、写入和同键重放均检查当前控制/授权；本机提案的UTF-8输出额度及同授权、目标、工具的提案次数（含冲突）在同一事务内限额，重放不重复计数。status区分读取许可与提案次数阻塞。

continue仅在当前授权允许derive及within-scope时，从同一目标当前head且两套材料许可均允许的准确后代创建新快照；其他资料/相邻集不跟head漂移，旧快照保留。接管、收窄、授权撤销/到期、改变材料范围会阻断旧入口；新委派需准确起点、明确当前合同及新授权。允许继续本机提案不等于允许新付费生成或材料外发。

EditPlan历史按持久创建事件排序，不按SQLite物理行；恢复和跨作品切换都保留准确修订选择，跨作品不沿用无效的旧修订下拉值。工程自动化成员的本机会话/确认验证身份与机制，不作为真人体验或原始供应商用户批准的替代。

## UX-01 作品位置与概览合同

只读工作区导航以已验证成员的Project/Branch/actions为边界。范围为全作品、作品级无Episode或明确Episode；零Episode短片不制造分集。位置包含project、可选episode/object/revision/direction；指定对象、Revision和写法均核对原归属，不能因缺失、过期、范围错配或无权限静默替换目标。对象名称与成员名称分开，同名内容仍由稳定ID区分。

已保存入口只指准确head/Selection Revision并标明角色；待审只包括实际已接收且未被批准、拒用或采用的候选，普通人工保存及媒体需求初始修订不伪称待审。Codex直接提案可以没有Run，这不产生执行进度。需核对事项沿实际Run/WorkItem/Attempt及runtime观察展示，unknown/cancel_requested/late等保留原状态。导航、搜索、查看总览和准确定位不得写入Revision、预览、决定、Selection、控制、授权或执行事实。事实变化仍由原专用操作及可信人审合同成立。

未确认输入或丢响应请求必须先确认保存、以原commandId重试或在原页面明确放弃才能切换；本机位置记忆、页面缓冲和标签暂存都不能显示为已安全持久保存。已有内容的查看与新写入权限分别处理；只读、到期、连接失败和空范围必须有可执行提示。真实创作者是否容易理解导航和术语，留给真人体验，不由合成工程断言代替。


## UX-02a 镜头与声音浏览合同

`/av`以明确方案Document与Revision展示镜头顺序、所选镜头和独立声音；同名方案不合并。镜头定位附shotId，声音定位附方案Revision内cueId；缺失或错配目标明确拒绝，不改选同名镜头或最新版本。跨镜头声音保留全部shotIds，未关联镜头的声音独立列出；编辑器采用多选关系，不因编辑其他字段丢掉第二个镜头。

来源读取P3a冻结的准确Revision/blob/Unicode码点范围，原文定位和返回故事页都保持原范围；重复台词不搜索消歧，划选正文按码点计算并由Core原合同再核验。当前剧本head、采用及组织变动不重绑来源。人物、地点、造型和声音身份都显示明确对象及引用版本；当前采用不同或尚未采用需可见，可打开旧引用正文。同名和相邻集材料不替换当前目标；新镜头入口仅列当前范围的普通故事文档，项目级身份回查明确切入作品级内容。

`/api/av-browse`只聚合现有AV、素材接收、可信人审和EditPlan查询，按受信工作线、方案、准确版本、requirementId、目标类型/身份及medium关联。旧方案素材可追溯列出，但不计为所看版本已有素材；已采用、批准未采用、待审、拒用、缺失字节和过时输入分别呈现。需求初始修订不是可播放素材。导航到准确候选/旧看片计划，或到明确方案版本的素材需求/看片准备，不自动接收、预览选中、授权、生成、批准或采用；查询失败不显示成空作品。

方案修订仍显式保存、准确基线CAS、同键重试及独立人审采用。未确认方案、创建表单与原请求可在同一来源的本标签sessionStorage恢复，绑定成员/作品/方案/准确版本及原写入基线；暂存不是权威草稿、备份或跨设备/关闭标签恢复保证。导航阻止未确认输入，刷新须浏览器明确离开确认；确定业务错误与连接/会话未确认分别处理。已有Core权限、会话期限、P3/P4/P5a写入和媒体合同不变。完整候选比较/审阅重设计留UX-02b，任务中心和时间线分别留UX-03/04。

## UX-02b 准确需求与统一素材审阅合同

`/materials`是既有登记/候选/人审/Selection的只读创作视角。一个比较范围固定Project、受信Branch、方案Document、方案准确Revision、requirementId、目标类型/ID及medium。旧方案仅在同一方案身份、同一需求与目标标识下单独列出，不能当作当前冻结需求已有成果；同名方案、不同目标、不同媒介与其他作品不猜测合并。生成、本地接收、复用仍保留各自对象、Revision、原来源/许可、准确输入和接收记录；初始需求Revision不是媒体候选，多个独立目标各自有Selection。

浏览与比较位置不移动Core.preview或Selection。媒体原字节须通过原editMaterials及对应P4字节查询核验，不读路径、远端URL或其他候选补缺；不可读取与创作决定分别表达。采用影响按原对象Selection说明，既有EditPlan固定原Revision不会自动改写；可准确打开引用的旧计划或方案继续。

批准/拒用/采用继续用原review/confirm与可信成员、一次性有期限确认、expectedSelection及current/明确retain。界面原因和自由意见不能绕过输入/锁定/权限/再次批准守卫。人审可带本机分配的commandId；失联后只读核对原事件与对应本成员、Branch、对象、Revision的决定，已落账不重复；未落账须重新获取原意图的可信快照并由创作者再次确认，不能自动重新签发/消费批准。其他成员不能核对为自己的决定。采用冲突不改变目标或自动更新原预期计数。

意见及原请求暂存只在同一origin标签sessionStorage中按成员/作品/准确需求和候选绑定，不保存确认码、会话或批准凭据；不构成权威草稿、生成参数、跨设备或关闭标签恢复保证。导航阻止未确认输入，下载备忘与明确清除为显式动作；过期停播并阻断人审，原成员重入保留意见/请求但不继承旧挑战。局部生成只到原固定mock接缝，新尝试仍核现行委派与新授权；台词/身份/方案变化先修订上游。未关联任何镜头的Cue可浏览需求，原媒体接收/生产仍要求准确镜头时间锚点，不扩P4时间合同。

## AR-01合并写作增量合同

本节登记首个合并Goal的应用/权限合同；实现及验证状态以CURRENT和对应证据为准。保留以上数据、人审、控制、媒体及恢复语义，schema仍为v18。验收映射在[合并Goal](delivery.md#ar-01与真实codex写作的合并goal)，技术装配在[增量设计](architecture.md#ar-01真实写作接入增量设计)。不新增作品、候选、人审或任务的第二事实源。

成员接口版本为 `workbench/writing/v1`，HTTP请求为 `{version,method,input}`，响应为 `{ok:true,result}` 或 `{ok:false,error:{code,...details}}`；应用直调返回同一result或抛同一DomainError。输入未知字段拒绝，所有修改沿原commandId/指纹；过时请求不自动换head/材料重试。下表的P/O分别表示projectId/objectId，B为branchId。可信Context由宿主创建的对象能力确定成员、获准项目/工作线、动作及会话，传入actorId不能构造它。

| 方法 | 输入与结果 | 所需能力 |
|---|---|---|
| listProjects / listDocuments | 空输入→获准项目、工作线、成员和actions；P→documents/episodes | 当前可读成员 |
| readDocument | P/O→原workspaceDocument，包括准确正文、directions、草稿、来源、冲突、reviews和selections | 当前可读成员，固定宿主工作线 |
| readOverview / readReading | P→原组织概览/明确正式稿连续阅读 | 当前可读成员 |
| saveDraft | P/O/B、commandId、baseRevisionId、expectedDraftVersion、text→原草稿收据 | edit；原成员/方向CAS |
| retainVersion | P/O/B、commandId、expectedDraftVersion→原Revision收据 | edit；草稿与共同head检查 |
| saveRevision | P/O、commandId、expectedHead、text→原Revision收据；继承准确父稿inputs | edit；原head CAS |
| forkFromRevision | P/O、commandId、sourceRevisionId、name→原方向/Branch收据 | edit；明确历史来源 |
| prepareReview | P/O、revisionId、expectedSelection、reason、action、可选baseline/commandId→reviewId、准确view、固定确认动作 | approveRevision / adoptRevision；reject使用approve许可 |
| answerReview | reviewId、answer→原决定收据；空回答拒绝 | 原prepare的同一可信Context |
| reviewOutcome | P/O、revisionId、原commandId→applied/action/decisionId或applied:false | 原决定的成员、工作线、对象和修订；不发新批准 |
| createProject | commandId、name、format、episodeName、idea、targetName、purpose→稳定项目/工作线/意图/首目标身份 | 本机operator；不能由旧edit许可推导 |
| createDocument / createEpisode | P、commandId、name与purpose/episodeId或position→原创建收据 | 显式createWriting |
| refreshWritingConfiguration | P/O→已核验账号目录；无模型推理或授权副作用 | controlAgent及executeAgent |
| readWritingState / readWritingOutcome | P/O及outcome所需runId→原控制、Run/Attempt、候选/late事实 | 当前可读成员；不恢复工具权限 |
| prepareWriting | P/O、commandId、expectedHead、expectedControlVersion、instruction、准确materials、maxCalls、expiresAt→runId | controlAgent及executeAgent；宿主核验明确选择并按任务固定执行器 |
| startWriting / recoverWriting | P/O/runId→原启动重放标记或原对账结果 | executeAgent；当前授权，恢复不自动调用模型 |
| takeoverWriting | P/O、commandId、expectedControlVersion、text→原覆盖收据 | controlAgent |

典型错误沿原语义：无可信对象 `TRUSTED_CONTEXT_REQUIRED`、越项目 `PROJECT_NOT_ALLOWED`、缺动作 `ACTION_NOT_ALLOWED`、失效成员 `INVALID_MEMBER_SESSION`、错指纹 `IDEMPOTENCY_CONFLICT`、草稿/head冲突、旧审阅 `REVIEW_CHANGED`、旧挑战 `REVIEW_NOT_PENDING`、已落账决定 `REVIEW_ALREADY_APPLIED`。版本错配为 `UNSUPPORTED_APPLICATION_VERSION`，写作起点/控制过时分别为 `STALE_EXECUTION_INPUT` / `CONTROL_NOT_CURRENT`，缺准确返修起点为 `REDELEGATION_START_REQUIRED`。应用构造不启动worker；HTTP和MCP仅适配可信能力。

**作品与写作目标。** 本机受信操作员可初始化/接入新试用作品，成员仅在明确的新建写作文档/集许可内操作；旧edit/organize或旧配置不自动升级为建项目、发成员或赋权能力。宿主生成Project/Branch/Episode/Document和请求标识，用户只管理名字、内容与明确用途。同名不等于同一对象。初始化每步沿原命令/收据幂等，可解释和继续部分成功；私有目录只定位和授予宿主访问，不保存作品正文/进度/Selection，不删除已建事实模拟跨库回滚。Agent工具不获得这些操作员能力。

`/studio` 的「改片名」沿已有 `renameProject` 修改项目名称。通过工作台请求时须同时是本机受信操作员并有该作品的 `organize` 权限，沿成员会话在写入事务中复核整理权限。命令绑定原成员与项目元数据版本。重复核对原结果，共享片名已变时提示冲突。取消、浏览与改名不修改文稿、分镜、选用或任何生成授权。文稿改名与版本命名仍分别处理。

| 创作材料/成果 | 现有领域表达 | 明确不附带的含义 |
|---|---|---|
| 故事想法、创作/返修意图 | `Document(purpose=intent)`及准确text/v1 Revision；控制变化另入原可信控制记录 | 自由文字不是调用许可或批准；未确认草稿不默认外发 |
| 大纲、分集/局部纲 | `Document(purpose=outline)`，Episode可空 | 不自动变成强制流水线或正式采用 |
| 人物小传、关系、世界设定 | `Document(purpose=setting)` | 不假称已建立正式Character/Variant/VoiceProfile生产身份 |
| 剧本与台词 | `Document(purpose=script)`；台词可在剧本中，独立成稿则inputs指向明确来源 | 不自动产生AudioCue、人声任务或声音许可 |
| 文字分镜 | `Document(purpose=script)`，标题/展示标明“文字分镜” | 未登记为Shot或av-plan/v1，不自动拆镜、创建媒体需求或调用provider |

上表是第一轮写作的能力覆盖，不是强制每次先创建五份文档的模板。对象按人选定的创作目标创建；同一草稿、Revision、候选与Selection被新旧前端和Codex工具共同读取，框架/页面替换不改变规则。

**来源与首次生成。** 初始想法由真实成员保存，首个无head目标绑定`expectedHead:null`，读取明确获准的意图/参考Revision即可；不预填模拟正文或伪造首稿。首稿成功后沿原tool作者、父链、inputs、ContextSnapshot和candidateReceipt保存。新产出要成为本轮后续材料，必须被准确选择并落入当前材料/后代许可；不能因同属作品就自动读取未授权正文。首次候选不在旧许可根内时，显式补准确委派/授权后再继续，不能用“继续”放宽原合同。上游未采用材料仍标exploration，人审可按原合同明确retain；不强迫为探索而虚假采用。

首个空目标的委派由 `setCreationContract` 明确登记该目标/材料规则，另立准确ProductionAuthorization后才建快照/Run。已有接管覆盖的空目标不得借更新默认合同绕过；必须先有真实保存的起点。Execution只为无head且未把目标当材料的情况接受单工作项（maxIterations=1），不开放空目标连续计划。人工已经先写首稿而尚无项目合同的情况，先建空规则基础合同，再以原 `delegate/startRevisionId` 从准确稿委派；不放宽该守卫。

**应用与工具合同。** 成员Writing/Review/Creation/Control与受限Creator共享原Core/领域实现，权限上下文由受信连接派生。工具可选择宿主列出的获准目标并获得绑定，不能自报作者、成员会话、root、SQL、执行器/批准或任意目标来扩大能力。保存/批准/采用分开，Codex/MCP工具许可和聊天“同意”都不是作品人审；旧UI与新UI须使用同一prepare/answer/outcome服务。新旧调用错误、指纹和收据含义保持兼容。

**连续与丢响应。** 新工具桥的继续/重绑定必须带稳定操作键和准确旧绑定，返回固定后继快照；同键不同材料/目标拒绝，不能每次重连都产生新快照或自动取最新head。提交键与原payload/快照保留至明确落账；响应丢失先核原结果，再决定是否按原键重试，不重生成正文。成员只读outcome可在工具权限撤销后核对本项目/Branch/目标/原请求的候选或冲突，但不重新赋予Agent权限；pending、not-found、accepted、conflict和调用失联不能混为成功。旧creator JSON接口的兼容适配不产生另一份接收规则。

当前实现由成员的 `prepareWriting(commandId)` 形成下一次准确绑定，再启动独立Codex工具会话；桥固定一个Attempt，只有read_context、submit_candidate、candidate_result、status四个工具。它不暴露模型自行切换目标或另开任务的continue工具。桥重连的提交键由持久Attempt推导，保持原来源和正文；换文档由成员端创建另一个明确请求。正文提交先观察、再调用原P2唯一接收器，candidate_result要求其自身当前动作许可，不能借readContext权限查看。接管后的到达正文进入原late事实，不移动head或采用。

**外部推理与作品权限分离。** direct creator仍按原授权/目标/tool计提案次数及输出字节，不把它包装成Codex推理次数、跨目标共享总额或金额硬封顶。宿主保存可核验的配置来源，观察到的CLI/模型/会话与未观测字段明确区分；MCP clientInfo和模型自述不作为授权身份。使用已有Codex会话时，桥只承诺领域工具边界；工作台主动发起创作推理时复用原P2提交、占额、Attempt、unknown、取消及late规则，同一输出只接收一次。U2无作品工具的纯讨论是[A27](DECISIONS.md#a27-统一助手的连续讨论与受控写作分离)明确定义的窄例外，其单次发送与恢复合同见下节，不授予候选/作品写权。模型不能获得任意shell/数据库/人审宿主来绕过入口；不能因相同OS账户而声称能防御恶意用户任意直接改库。

**接管与重新进入。** 当前控制改变即阻断旧工具的相应操作；已提交事实保留。direct工具未获确认的正文不是持久候选，不能假称已纳入恢复；托管执行的晚到产物才走原观察/late链。新凭据/模型会话不能复活旧委派；重新进入由可信本机启动器交付原成员能力，保留未确认输入并重新呈现人审，浏览器/模型不提供任意会话签发入口。已确认草稿、版本、候选、冲突、来源、控制和决定均从同一库恢复；私有桥凭据不入备份，旧凭据失效；恢复不自动启动模型或媒体。对话不可恢复不影响作品事实。

**真人结论。** 合并Goal的工程通过只证明真实链路及一天体验的进入条件。创作者是否理解、成果是否可用、返修负担和自主程度是否合适，仍由实际一天体验及原P2h后续评价决定；不由合成文本、工程自动确认或工程师点击代签。

### AR-01动态写作执行来源合同

新写作prepare可携`selection:{accountId,accountHash,cliVersion,executableHash,codeModeHostHash,model,reasoningEffort}`；动态真实宿主要求完整选择，普通旧fixture/宿主仍沿原请求。选择由账号model/list及CLI能力核验，不允许浏览器自报路径、认证内容或provider。准确请求全文仍进入ContextSnapshot的tools文本指纹，同键改账号、模型或档位为IDEMPOTENCY_CONFLICT。

ProductionAuthorization和执行policy的`executor`保留`id/version/model`并可加`configuration:{accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}`；带此字段只能是codex-cli。新交稿provenance携同一configuration，观察、接收和恢复要求与原policy完全相等并核CLI版本；无此字段的旧授权/来源继续按旧合同查询及恢复。schema未变，正文、候选、人审和采用语义未变。

后续偏好变化不修改已准备Run、授权、快照或来源；start重新核验原账号/hash/版本及模型档位，失配明确拒绝且不得fallback。原任务存在Attempt或未知结果时仍走原核对/恢复，不能因为改选而自动提交。旧缺完整来源的ready任务不自动补绑；成员可核对无Attempt后明确放下本地准备请求，再以新命令和当前控制版本另行授权，原任务事实保留。恢复不需要认证目录、CLI历史或浏览器偏好，也不自动启动模型。

### U2 连续讨论合同

`discussion_threads`与`discussion_turns`是schema v19的同项目记录。线程固定Project、Branch、可空对象、可信成员以及与AR-01相同的完整selection；对象为空表示作品级讨论，不表示可读整库。每轮冻结明确文字及显式选中的Document/Revision正文、名称与hash；成员草稿、未选材料及其他成员讨论不进入快照。读/准备/开始/核对/停止均验证当前成员与准确scope；发送还须controlAgent和executeAgent。`Core.discussionHost()`的claim/observe仅供受信宿主，普通JSON、浏览器和模型不能直接调用。

prepare使用commandId固定原输入；同键同成员同输入返回原准备结果，同键改内容或配置拒绝。续聊须给出准确threadId和expectedLastTurnId，末轮只有completed/failed/interrupted才可追加；切账号、模型、档位或CLI身份不能改写旧线程，需显式新讨论。单次instruction最多8192字节、输入与冻结快照合计262144字节、最多100份准确材料；回复及诊断最多65536字节。字节限制不冒充供应商token或金额硬上限。

明确“以此继续”可给`prepareDiscussion`附加`replyReference:{threadId,turnId}`，只引用当前成员、同作品/Branch/对象、所续线程内已完成的先前回复。界面选择引用不发送、不改作品；发送时由原表解析全文和hash，客户端不能提供替代正文。新引用存为原JSON列中的`discussion-snapshot/v2.replyReference`（threadId/turnId/textHash/text），计入原输入字节上限；未传引用仍生成原v1快照和原fingerprint，不重解释旧请求。已发送轮次可回看原引用；unknown及丢回执仍核原输入，不改引用后重发。备份独立核其与同线程更早完成轮次的全文/hash相同，引用不会授予跨成员、跨对象、写稿或人审权限。

状态为prepared → submitted → running及completed/failed/interrupted/unknown/cancel_requested。事务claim只能有一名赢家，先落账再对外发一条turn；submitted/running失去宿主只能视为待核对，不能恢复为prepared。原生thread/turn ID一经绑定不可改；completed要求完整非空回复和原nativeTurnId，终态内容不可再写。工具请求或不完整/归属不明结果不能成为成功；取消只确认本地停止或原生明确interrupted，远端未证实则保留unknown/cancel_requested。对已授权原轮的迟到观察不因成员会话到期而丢弃，但新读取和新动作仍须当前会话。

讨论的回复没有作品工具和自动采用效果，不创建或修改Draft、Revision、Candidate、Review、Selection、控制授权或写作Run。继续正式写作仍由成员另行prepareWriting，沿P2准确材料/授权/候选与独立人审。备份保存完整讨论及准确材料快照，排除原生历史缓存、认证与运行句柄；恢复不启动任何模型。缓存缺失时可读本地全文，但不能声称原生续聊或结果核对可用；创作者可以明确新建讨论。原生历史不是作品来源库，不能替换准确Revision。
