# 供体审计与能力去留

本文件保存已审计供体快照的能力事实、风险和逐项去留评估。抽取或迁移旧能力时按需阅读；新供体证据或继承范围改变时更新相关评估，旧运行记录不改写为新产品结果。目标方案的跨领域决策理由由 [DECISIONS](DECISIONS.md)负责；新产品状态由 [CURRENT](CURRENT.md)负责。

结论：两个供体已积累可复用的创作、分段处理、镜头/素材组织和供应商适配能力，也有可运行的跨仓JSON链路；**不宜把两个现有服务直接拼接成新工作台**。版本身份、项目隔离、人审采用、任务恢复和外部调用边界需要建立新的共同核心。依据见下文及各证据报告；目标形态见 [产品](PROJECT.md) 和 [架构](architecture.md)。

**现行前端参考优先级已由[A26](DECISIONS.md#a26-统一工作台与参考软件驱动的前端重建)更新：W为主要UI/UX基准，V提供制作功能参考。** 本文的实现/许可/数据风险及46项去留仍是历史审计依据；“仅参考交互”不限制新工作台采用参考端的布局和操作习惯，也不使其存储/队列或供应商自动获得复用资格。现行接入状态见[功能地图](product-design.md#统一工作台功能接入地图)，不在本审计中重写为已实现。

## 证据边界

W = `workbench-source-lab/screenwriter_workbench_v1.8.8`；V = `workbench-source-lab/duanju-gen-enterprise`。两者为无Git历史的源码快照，分别194/54文件（不计lab根`.DS_Store`）；非vendor代码约23,029/29,491行。W package版本1.8.8，V目录/README名称不能代表实际版本，运行源码为2.3.5.4。完整文件身份见 [manifest](evidence/baseline/source-manifest.json)。

证据等级：**R**=运行观察（注明mock/HTTP/纯函数）；**S**=直接源码路径追踪；**U**=缺少真实运行证据。R不会自动证明真实模型质量。代码注释/README“实测”“永不删”等承诺只作为待核对描述。

- W没有test脚本或现成测试文件；80个JS语法检查通过。新增隔离探针验证正常版本行为和7个问题/边界，未执行真实Claude/Gemini。
- V现有回归42/42、E2E脚本5场景通过，均在临时副本与禁外连/子进程环境执行。E2E包含mock和前端源码字符串断言，不是浏览器端到端验收。
- 衔接：2集固定模型响应经W转换，JSON/围栏MD分别经V HTTP上传，得到2集、2镜头及正确的素材需求；重复上传创建新项目。W60集模拟编排、V60集1800镜头入库/引用查询也完成，仅为合成负载。
- 本地ffmpeg抽帧函数实际运行：合成红→蓝视频的“尾帧”取到约提前1秒的红帧（B10），真实末帧是蓝色；并未运行Dreamina CLI或供应商。
- 本次没有验证真实AI/图像/视频服务、真人创作质量、真实用户资产、付费预算执行、浏览器点击或跨设备协作。未来施工不得把这些描述为已通过。

详细证据：[W审计](evidence/writer/README.md)、[V审计](evidence/visual/README.md)、[跨仓探针](evidence/bridge/README.md)。

## 旧系统实际工作流与对象

### W：文件版本驱动的编剧工作台

浏览器全局脚本 → Express API → 项目目录及`.workbench`元数据。原创/改编的资料、创意、设定总纲、分集大纲、剧本作为模块，正文版本文件及`current.txt`作为选择；生成先分配占位，再启动agent或外部runner写入。`server/module-engine.js`编排上下文与生成，`version-store.js`负责命名、分配、读写/删版本；`client/js/views/versioned-module.js`提供版本选择、编辑与导出。

`segment-engine.js`把长文本按集段推进，以临时文件和segment-state追踪；`outline-pipeline.js`将长篇规划拆阶段；`workflow-engine.js`串联generate/review/revise等步骤。评审和评审会由AI角色给结论，再保存报告；主要流程状态并非完整持久业务状态机。人物/地点多存在于正文、模板和提取注册表中，没有统一的独立可版本化实体图。

主agent、sub-agent、外部agent、Gemini runner、session sync、MCP dispatch等提供丰富运行入口，同时强耦合Claude/Gemini CLI、会话格式和磁盘写入方式。启动/安装脚本也可能写配置或检测运行时，因此本次未直接启动供体应用。源码地图及边界详见W报告。

### V：项目数据库驱动的视觉工作台

原生JS前端 → FastAPI → ContextVar项目上下文 → 每项目`project.db`及素材目录。剧本JSON或A/B格式解析为集、场、行；有JSON shot/beat可自动建omni镜头，其他路径支持从行选择或调用拆镜。角色、地点资产、道具、造型和参考素材与镜头分离，可上传/生成、选主图、设置引用与声音参考。

`backend/services/script_ingest.py`建结构，`parser.py`解析，`routes/lines.py`/`routes/episodes.py`负责部分编辑，`main.py`仍集中大量领域路由。`images`/`videos`保存多候选，shot上的selected指针标采用；`jobs`记录任务，队列有池、每项目cap、恢复和重试；供应商适配器处理图像/视频/远端素材，ffmpeg等负责本地尾帧和媒体处理。实际导出默认取标星视频（不等于selected_video_id），可导出同镜多个候选及两种模式，尚无冻结交付清单。整集batch/首尾帧流水线已存在，不是只能逐镜操作；它们仍缺完整的输入修订、人审和恢复合同。

SCHEMA文本中的外键并不等于实际v2库的约束：实际建库执行的v2 schema没有这些外键，样本PRAGMA已证实。全局索引、ContextVar、项目内自增ID、手工级联与JSON嵌套引用共同承担一致性，导致请求上下文与对象归属需要额外严格检查。

### 两者已有衔接

W选剧本版本 → 角色/场景注册表 → 切集 → 每集shot → `format_version:1` JSON（装进MD）→ V解析为集/场/beat/行/素材需求 → 建镜头、补资产、auto-link引用 → 批次生成。此通路的**格式兼容及入库**有R证据；输出保真、语义身份、恢复和真实生成仍有缺口。新系统应吸收协议中的有用信息，并保留旧格式导入器，不能把名称/顺序键直接变成内部canonical schema。

## 能力取舍清单

“直接继承”指已验证的局部规则/样例无需改变业务语义，仍须按目标接口封装；不是授权立即复制代码。“改造继承”保留用户能力但改数据/执行合同；“参考”只保留经验或可选方向；“废弃”不进入目标实现。所有生产级状态/存储代码均没有整体原样迁移建议。

| ID | 旧能力及证据入口 | 去留 | 目标落点/验收 |
|---|---|---|---|
| W01 | 项目创建、切换、原创/改编目录；project-api | 改造继承 | Project+创作方式；名称不作ID；P0/P1 |
| W02 | TXT/MD/DOCX/PDF上传/提取；upload-api、external-tools | 改造继承 | SourceArtifact、来源与解析诊断；安全本地格式fixture；P0 |
| W03 | 模块上游关系/资料与共享文档；module-engine、shared-docs-api | 改造继承 | Document类型+ContextSnapshot；P1/P2 |
| W04 | 文件版次、current、分配锁、缩水保护；version-store，W C1/F1/F2 | 改造继承能力，废弃命名式身份 | 不可变Revision+Selection+事务并发；P0 |
| W05 | 版本阅读/差异、批注、版本备注；reader/annotator/versioned-module | 改造继承 | 文本/结构/媒体差异及定位随修订绑定；P1 |
| W06 | 按集分段、临时稿与段状态；segment-engine，W F6 | 改造继承 | Episode WorkItem与持久检查点；P2 |
| W07 | 大纲分阶段/逐集流水线及AI gate；outline-pipeline | 仅参考 | 可选规划策略，不能绕过G1；P2后按质量实验引入 |
| W08 | 多角色AI评审、报告与历史；review-engine | 改造继承 | ReviewProposal关联明确修订；结论不等于人通过；P1/P2 |
| W09 | 评审会/多轮讨论、参考资料学习；deliberation-team/reference-engine | 仅参考 | 可选创作辅助，先验证必要性与成本；不阻塞主链路 |
| W10 | generate/review/revise自动流程；workflow-engine，W F3～F5 | 改造继承用户能力，重建执行层 | 有界批次、批准关口、持久Run；P2/P4 |
| W11 | 人格模板、prompt模板/历史、必读资料；agent-templates/context-injector/required-reads | 改造继承 | 运行时无关模板及来源快照；删除Claude特定工具假设；P2 |
| W12 | 主agent委派/MCP dispatch | 改造继承概念 | 受限领域工具与候选命令；P2 |
| W13 | 多窗口chat、Terminal/tmux、CLI会话目录同步 | 仅参考交互，废弃底层耦合 | Codex会话适配，不复制旧控制台/会话存储；P2 |
| W14 | Claude/Gemini直接spawn、stream解析、自动写正式文件、provider目录编码 | 废弃 | typed AgentExecutor、隔离staging、显式模型配置；P2 |
| W15 | Markdown/项目ZIP导出与导出选择 | 改造继承 | 冻结ExportManifest，不混带运行时/凭据；P5 |
| W16 | extractJson及围栏JSON输出正向样例，bridge B01 | 直接继承格式样例；抽取函数加失败诊断 | 外部兼容层，不承担完整schema校验；P0/P3 |
| W17 | 整本注册表、切集、每4集转换、2轮自愈 | 改造继承 | 持久逐集任务、边界人工确认、注册表有版本；P2/P3 |
| W18 | 台词保真/时长夹值/宽松validate，B02～B08 | 废弃旧“通过”语义 | 有序出现次数校验、严格引用、超时长提案；P3 |
| W19 | WS进度、run tracker、浏览器本地记录 | 改造继承UI反馈，废弃事实源地位 | 数据库快照+游标事件；P2/P4 |
| W20 | 安装/启动脚本、usage/quota/debug日志 | 仅参考/改造必要诊断 | 固定依赖、显式环境检查、结构化受限日志；P0/P2 |
| V01 | 标准JSON/围栏MD、A/B剧本解析；parser，V测试 | 改造继承 | 兼容导入器，严格ID/内容/时长诊断；P0/P3 |
| V02 | 标准格式示例与错误fixture、纯行提取 | 直接继承已验证规则与样例 | 合成黄金fixture，保留原文字节；P0 |
| V03 | 非标准文件AI整理、原文/处理状态 | 改造继承流程 | SourceArtifact→Codex提案→人审→导入；不隐式调用LLM；P2/P3 |
| V04 | JSON分模块人物/地点/集/场增量上传，替换/更新 | 改造继承 | dry-run差异、新修订、保留资产与映射；P3/P6 |
| V05 | 每项目SQLite、manifest和索引重建 | 改造继承分项目思想 | 明确项目ID、一致备份、原子索引、迁移版本；P0 |
| V06 | 自动猜项目、ContextVar全局fallback、移除FK/手工级联 | 废弃 | 显式上下文+关系约束+跨域不变量；P0 |
| V07 | 剧本行选择/组合/重排/编辑与占用 | 改造继承 | SourceSpan关联视觉方案，带expectedRevision；P3 |
| V08 | omni/fcfe并存、首尾帧与转场需求 | 改造继承 | 两种可版本化生产策略，分开采用与占用；P3/P4 |
| V09 | 人物/地点/道具、造型、图库/主图/收藏 | 改造继承 | Entity/Variant/AssetRevision/Candidate；P3 |
| V10 | required_refs、auto-link、缺素材提示；bridge HTTP入库 | 改造继承 | ID与精确变体版本绑定、拒绝未解析引用；P3 |
| V11 | 设计prompt/镜头详情prompt/参考图拼装 | 改造继承 | 保留构造规则及测试fixture，显式输入快照；P3/P4 |
| V12 | GPT image/兼容图像调用、本地图像参考处理 | 改造继承适配边界 | MediaProvider，一个已实测供应商先行；P4 |
| V13 | Seedance/Kling/Wanqing视频适配 | 改造继承请求/轮询知识 | 各自capability与参数合同，未实测前不宣称可用；P4 |
| V14 | Dreamina CLI、session管理、火山受信资产上传 | 仅参考，按实际需求选择性接入 | 独立外部副作用授权/凭据/版本检查；Q3 |
| V15 | 声音文件参考、视频音频输入 | 改造继承数据能力 | 音频Asset与绑定；完整TTS/配音未证明；Q5/Q9 |
| V16 | 多候选图/视频、选用、尾帧复用 | 改造继承 | 采用指针校验存在/归属/真实文件；P3/P4 |
| V17 | jobs/pools/per-project cap、batch、启动恢复 | 改造继承概念，重建队列 | lease/outbox/统一恢复重试/unknown；P4 |
| V18 | 批次视频、FCFE pipeline依赖顺序 | 改造继承 | 确定性任务图；不单独绕过cap；P4 |
| V19 | retry/cancel和运行中收尾 | 废弃旧状态实现 | 持久取消意图、条件收尾、Attempt历史；P4 |
| V20 | mock供应商、测试样例 | 直接继承测试意图；生产fallback废弃 | 显式mock执行器，生产缺配置必须失败；P2/P4 |
| V21 | ffmpeg尾帧/转码/本地媒体处理；B10抽帧实证 | 改造继承 | 修正提前1秒取帧，沙箱worker、格式解码校验、超时及错误；P4 |
| V22 | 本地素材拷贝/ZIP导出 | 改造继承 | 冻结清单、散列、缺失与类型检查；P5 |
| V23 | 解说短剧生成、额外拆镜策略 | 仅参考 | 主链路完成后按Q9选；不把路径存在当真实可用 |
| V24 | Premiere插件/对接文档 | 仅参考 | 快照未见可运行插件实现；按Q5定义目标导出 |
| V25 | provider日志、usage、项目API配置 | 改造必要诊断，废弃原数据暴露方式 | secret reference、受限日志、配置原子验证；P0/P4 |
| V26 | 大单文件前端和main服务布局 | 仅参考交互与已有行为 | 按新域重建UI/API，不迁移整个单体；P1/P3 |

## 基础风险与缺陷

P0表示进入真实项目之前必须消除的数据/边界风险；P1表示对应生产能力启用之前必须消除。不是旧代码修复排期，本阶段不改供体。

| 风险 | 证据/成立条件 | 新系统要求 |
|---|---|---|
| R01 P0 版本破坏 | W F1：名称含`-v1-`时v1,v2,v2，已有v2清空；F2同号新旧文件删除后仍可见 | 不可变ID/修订，冲突导入，AC02 |
| R02 P0 非预期路径写入 | W F3：实际workflow POST的`../project`覆盖项目元数据 | 工具/路由白名单ID与路径边界，AC01 |
| R03 P0 空成果被采用 | W F4：mock runner success但无正文，current指向0字节 | 产物校验和人审采用分离，AC02/05/09 |
| R13 P1 不完整AI评审可推进 | W F7：一评委approve、一评委失败时all_approved=true/incomplete=true，workflow只看前者 | 失败/缺席显式阻塞相应AI检查，人审仍独立；AC05/09 |
| R04 P0 内容校验漏报 | B02/B03台词换序/重复，B04引用与编号，B06缺集边界仍通过 | 来源/顺序/次数/引用严格合同，AC03 |
| R05 P0 数据与凭据可被读取 | V HTTP静态下载project.db可还原合成key；GET/PUT部分脱敏不足，无认证/默认网络绑定扩大暴露条件 | 只服务媒体白名单、凭据外置、访问控制，AC01/13 |
| R06 P0 跨项目/悬空引用 | V HTTP指定B项目可fallback写A；select-video可存不存在ID；实际v2多表无FK | 项目上下文与对象联合校验，约束+服务不变量，AC01/10 |
| R07 P0 两人覆盖修改 | V旧lines客户端快照覆盖另一人的新编辑，HTTP200 | expectedRevision冲突与明确合并，AC02 |
| R08 P1 取消/恢复错误 | W F5当前步骤取消后仍提升current；F6完成段state移除后显式续写API从1开始；V取消failed后收尾改done | 明确取消、检查点和条件收尾，AC08 |
| R09 P1 重复派发/超限 | V两个dispatcher交错读取可spawn同job两次；恢复cap1仍spawn3。并发探针spy spawn，不代表已发生真实双扣费 | 原子claim与统一cap；外部unknown对账，AC07/08/11 |
| R10 P1 伪成功媒体 | V real模式无视频key走mock，PNG字节写.mp4且可ZIP导出；B05夹值掩盖超长，V接受负时长 | 缺配置失败、解码/时长校验，AC03/10 |
| R11 P1 配置/离线边界失效 | V项目getter隔离后client二次回退global base/model；LLM MOCK_MODE=true仍可能走真实transport（用fake传输复现） | 显式配置解析、mock与real分离，AC09/12 |
| R12 P1 长项目事实不持久 | W workflow中途无完整落盘；跨仓没有源版本/资产ID/采用历史；V任务/媒体缺统一修订依赖 | 领域快照、依赖、lease/outbox、导出恢复，AC06～14 |
| R14 P1 尾帧偏移 | B10：原本地抽帧函数成功输出图，但取视频尾部前约1秒而非最后帧 | 抽帧语义与媒体内容验证；AC10 |

B07重复集在pure parser被接受，但HTTP入库受数据库唯一约束阻止、返回500并清理新项目；**不能写成已经持久污染项目**。其问题是前置合同诊断不足，而非已证实丢失真实资产。队列竞态、AI/供应商相关观察均有mock/spy边界，具体可达条件见V报告。

## 文档与实现偏差

1. V README仍描述V1单库和较早流程；当前代码是每项目库和2.3.5.4。旧CLAUDE文档覆盖更多历史，但也不是当前实现的可靠替代。
2. V旧SCHEMA文本声明级联外键，实际v2建库使用不含这些外键的另一套schema；“数据库会级联保证所有引用”的推断不成立。
3. W导出注释宣称“实测0丢失”“内容保真”，B02/B03/B06反例表明校验保证窄于描述；说明书不能证明本次运行。
4. W版本保护有正向控制（锁、缩水保护、删除回退），但命名解析和runner旁路仍可破坏这些保证。不能因存在version-store就说所有写入安全。
5. V MOCK_MODE不是所有LLM路径的硬隔离开关；相反real模式部分无key视频路径会mock成功。安全测试须独立拦截网络/子进程，本次已执行。
6. 快照包含Premiere设计文档、声音参考字段、解说路径，不据此承诺完整剪辑插件、TTS/配音链路或成片产能。

## 覆盖与剩余证据缺口

本次覆盖了两端主入口、创作模块/版本、AI运行/编排、解析/入库、场镜/素材/引用、任务队列、供应商客户端与导出；各路径按S/R分级。W没有现成回归基线是明确缺口；V已有测试集中于局部修复、解析/API与mock供应商，未覆盖本次额外发现的协作/竞态/真实媒体质量。JS语法通过不等于UI交互通过，测试名含e2e不等于真实外部端到端。

源码不含可用于证明真实30～60集作品完成的用户数据；没有真实模型、浏览器交互、长期运行、崩溃矩阵或真实供应商可用性证据。后续按 [Q1～Q9](CURRENT.md#未决问题与实验)与[各阶段gate](delivery.md#验收基线)补齐，不能凭本审计保证新产品已可靠运行。

## 公开供体比较与建设策略

本节保留20仓初筛的固定快照事实与候选比较；其中下一步可行性实验已由 [后续有限比较](#薄领域核心与影策底座可行性比较)执行。当前工程起点以该节和CURRENT为准，初筛的四选一字母与后续两路线字母不同。

### 范围、版本和证据等级

研究基线为2026-09-22。通过公开搜索、GitHub API/源码树、固定commit文件、许可证正文和官方工具文档筛选20个公开仓库快照，与W/V两份旧快照比较。覆盖统一影视、导演/分镜/时间线、长篇连续性、声音/后期和Codex工具五类；包含源代码可见但不满足通用开源许可的项目，不能把“公开仓库”统称为可自由复用的开源项目。未用Star或宣传图作为结论依据。

[版本与文件散列](evidence/public-donors/sources.json)保留20个commit、分支头时间、仓库创建/推送/归档状态、最近最多30次提交样本、测试文件清单和93个重点文件身份；[外部观察](evidence/public-donors/external-observations.json)保存CI及许可链补证。归档全文提取限于文本；Storyboarder与MoneyPrinter使用完整树加选定文件下载。源码只在外部临时目录；本仓只保留事实、链接、散列及自写验证器。并未对20仓逐行全面审计。

许可证、对象字段、调用路径、状态转换为S；本机只执行drama-skills的37个标准库单测与LumenX的3项原方法隔离探针，为R；影策CI为上游运行证据，和本机结果分开。其他项目的测试均只检查存在性/样例，未执行完整套件、服务部署、浏览器或真实供应商；所有项目的真实长篇产能仍为U。测试文件数按明确命名规则统计，不等于断言数、覆盖率或成熟度评分。

### 候选总表

每个项目链接指向本次固定commit；精确源码路径与散列在上述证据中。

| 项目 | 覆盖方向 | 源码可见能力 | 许可与继承负担 | 建议复用层级 |
|---|---|---|---|---|
| [alibaba/lumenx](https://github.com/alibaba/lumenx/tree/f2a02e23171447c939e7d8e1386b24d17049bbf1) | 统一影视、长篇连续性、声音 | Series/Script/Frame、共享人物/场景/道具、造型图、图像变体、video take/pin/final take、TTS/音效/BGM；支持编辑和局部重做 | MIT；JSON聚合写入；启动将孤儿任务置失败，非远端续跑 | 重点模块/数据模型供体 |
| [ddcat-ai/open-ai-canvas](https://github.com/ddcat-ai/open-ai-canvas/tree/af6633047c65e3dcb8f0785857da76b3b3cb7419) | 统一导演工作流、可靠任务 | Go/React；ShotRevision、精确资产版本、VoiceProfile、创作提案批准、lease fencing及远端任务对账 | MIT+上游NOTICE；可变剧本文本、生成产物默认选中；还包含账号/计费等平台代码 | 最强宽松许可fork备选；优先任务模块与模型 |
| [gzxx-2025/aid-studio](https://github.com/gzxx-2025/aid-studio/tree/ee336df7591816a3701828f2b9161a7e9ba55af0) | 统一多模态链、音轨/合成 | Java/Vue；角色/分镜/配音、回调与轮询CAS收尾、视频/音频/字幕/BGM四轨 | MIT+NOTICE；Spring多模块及MySQL/Redis等部署负担，合成含云MPS假设 | 任务收尾、音轨/配音模型参考；选择性抽取 |
| [waooAI/waoowaoo](https://github.com/waooAI/waoowaoo/tree/dfec20e32298ed675050329e4a41477024148399) | 统一创作、长篇资产、可靠任务 | Next/Prisma/Temporal；计划快照、ApprovalGrant、commandId、资源版本谱系、持久工作流 | Elastic License 2.0；托管/服务限制；Temporal/MySQL/对象存储及计费平台负担 | 强架构参考；本次不列默认代码供体 |
| [Heroesjouney/AIMovieStudiov2](https://github.com/Heroesjouney/AIMovieStudiov2/tree/eb52643b62429ee1a3f94e94ef06f38fc13dfcbb) | 导演、精细短片、完整声音 | FastAPI/Next；3D预演、摄影参数、局部retake/long take、take、音效/配音及timeline/EDL/XML；ComfyUI/Fal/Replicate | AGPL-3.0；多类作业在进程字典中，JSON业务存储；未发现常规命名测试 | 镜头精修/视听交互参考，许可确定后才谈代码 |
| [M-JYuan/Koma](https://github.com/M-JYuan/Koma/tree/a8e87c4920648c9a04a488e24cdab21a397c43cb) | 本地长篇、角色连续性、时间线 | Electron/React/SQLite；集/资产/镜头版本、媒体绑定、音轨字幕、任务持久化和远端ID恢复 | GPL-3.0；Electron IPC边界，Task原地attempt计数及保留期不等于不可变尝试历史 | 最强桌面fork备选；模型与恢复机制参考 |
| [pengfeiqiao/kunpeng](https://github.com/pengfeiqiao/kunpeng/tree/550ec3f1497f105647ec02d185d7d4124e6d0558) | 本地Agent/画布/导演/剪辑 | Tauri/Rust/React；项目归档、工具调用、后台任务ID与本地持久化 | MIT，内含skill须单独核许可；部分render queue仅内存，偏DeepSeek/Harness产品壳 | 桌面归档与工具UX供体备选 |
| [zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills/tree/0e8929881bb59248618c4f402707c64723adc017) | Codex创作、连续性、声音导演 | Python/Markdown工具；剧本/原文索引、连续性锁、参考用途边界、声音表、冻结job/调用确认/结果collect | MIT；文件合同而非统一业务数据库；CLI确认不等同可信创作者身份网关 | 重点解析/验证/工具合同供体 |
| [chatfire-AI/huobao-drama](https://github.com/chatfire-AI/huobao-drama/tree/27f07fc0a177c00a2c9b3ab9a56fba15266504f0) | 长篇漫剧/统一生产 | 当前源码为TS Hono/Drizzle/SQLite+Nuxt；剧集、人物、分镜、生成适配与批次，非只读演示 | CC BY-NC-SA 4.0；不能按可商用底座处理；主要可变实体与异步task服务 | 产品/实体组织参考 |
| [HBAI-Ltd/Toonflow-app](https://github.com/HBAI-Ltd/Toonflow-app/tree/e03cf590eb0cab63534a4040db9acb4ec95b42a6) | 小说到漫剧、Agent | TS/SQLite，编剧/制作Agent工具、任务记录和供应商封装 | Apache文本附加商业分发条件，并非纯Apache；记录状态不证明可靠恢复 | 产品流程参考；代码许可阻塞 |
| [Will-Water/CineGen-AI](https://github.com/Will-Water/CineGen-AI/tree/e0f620bfd3c1e212b8e3ca2374577f4b0d70a053) | 导演/首尾帧 | 现canonical为UllrAI/CineGen-ShortDrama；React/TS、人物造型、镜头首尾关键帧、Gemini/Veo | AniKuku自定义许可；小型前端原型，按6～8镜摘要长场可能丢戏 | 首尾帧交互参考，不作长篇底座 |
| [shuyu-labs/BigBanana-AI-Director](https://github.com/shuyu-labs/BigBanana-AI-Director/tree/052e1ec810d75f954034b36b692c14c7f8332ca3) | 导演产品发现项 | 当前快照主要为README、许可及部署文件；README说明更新走Docker，未取得当前应用源码 | 自定义非商业许可；README旧CC标记与LICENSE不一致 | 排除当前版本源码供体；历史另审 |
| [appolloqin/huohuo-drama](https://github.com/appolloqin/huohuo-drama/tree/3e0528c43de28707915b3a98f0d7fd08d49e8979) | 小说连续性、语音 | 火火；TS服务含世界观/人物/情节记忆、章节锚点及TTS供应商客户端 | 未发现全仓LICENSE，仅server package标ISC不足以覆盖整仓；人物状态新覆盖旧 | 有限源码/产品参考，等待许可证明 |
| [OpenCut-app/OpenCut](https://github.com/OpenCut-app/OpenCut/tree/400f097becba5db0fbc305d5a65348cb81c20356) | 新编辑器发现项 | 当前主仓Rust/GPUI重写；README将MCP/headless等列为待建能力 | MIT；旧版发布记录不能证明此版本编辑器成熟 | 跟踪参考，当前不依赖 |
| [OpenCut-app/opencut-classic](https://github.com/OpenCut-app/opencut-classic/tree/cf5e79e919144200294fb9fed22a222592a0aeea) | timeline/edit/export | 旧Web编辑器的时间线命令/undo、OPFS/IndexedDB迁移、WebCodecs/Mediabunny导出 | MIT；仓库已归档；浏览器编码支持、内存及历史迁移耦合 | 可选时间线模块/交互供体 |
| [wonderunit/storyboarder](https://github.com/wonderunit/storyboarder/tree/8b81a25c71d5f7ca46e8d5b8e3d4f7b3968f95c2) | 导演/分镜/animatic | Electron；board时长、声音、3D shot generator、Final Cut XML导出 | 当前默认分支头停在2022；无根LICENSE，build EULA与官方说明有许可疑点 | 优秀导演产品参考；不按MIT直接复制 |
| [harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo/tree/3d5f4e421927d61f3eac729cf4b711ac0b69d688) | 声音/字幕/批量合成 | Python；TTS、BGM、字幕、视频片段合成与任务管理，主要是文案/素材视频 | MIT；内存/可选Redis状态不能代替创作修订和长期连续性 | 语音/字幕/合成局部供体 |
| [linyqh/NarratoAI](https://github.com/linyqh/NarratoAI/tree/9fa69e022d4add41205ee385207561df8796b3f1) | 声音/解说/多素材剪辑 | Python；解说分段、多源视频、TTS/字幕时码与BGM/SFX合成 | MIT；偏已有影视素材再创作，MoviePy流程及大函数有抽取成本 | 局部声音/时间映射供体 |
| [octimot/StoryToolkitAI](https://github.com/octimot/StoryToolkitAI/tree/91ab42b11f509aa84bb3801a5a1ba31cf5cf74cb) | 声音/转录剪辑/后期衔接 | Python；带时码转录/故事片段、Whisper与语义检索、Resolve接口、JSON持久队列 | GPL-3.0；生成制作不是其核心，模型及剪辑软件依赖另审 | 外部工具/后期数据模型参考 |
| [PixarAnimationStudios/OpenTimelineIO](https://github.com/PixarAnimationStudios/OpenTimelineIO/tree/b424801d027d94f667fcf5be4fa7f51a6509100c) | 标准时间线交换 | canonical为AcademySoftwareFoundation/OpenTimelineIO；C++/Python、Clip/Track/Timeline、RationalTime/TimeRange、媒体引用及测试 | Apache-2.0；不是渲染器，目标剪辑软件适配器需逐个验证 | 优先使用成熟库，不重写交换解析器 |

### 最接近底座的项目：为何仍选择组合

**影策 open-ai-canvas 是需要认真对比的宽松许可候选。** 它不是只有画布的薄前端：Shot与ShotRevision分离，资产可精确引用版本，声音身份独立于视觉角色；创作运行也确有批准提案散列、版本和执行epoch。任务侧有租约到期、旧worker禁止收尾、已知远端任务查询、取消意图与账务待核对。[对象模型](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/model/models_project.go)、[批准/执行模型](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/model/models_creation.go)、[远端恢复](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/app/provider_task_recovery.go)、[租约回归](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/repository/task_lease_fencing_test.go)。

其差距是具体可定位的：ProjectUnit.SourceText直接更新；SaveShotWithRevision虽保留镜头历史并使下游失效，但成功任务登记ShotArtifact时默认Selected=true，仓储会清除同镜同类型旧选择。生成成功后的“选中”、独立的人审采用、全剧本不可变分叉和分集保留旧基线不能直接视为同一个合同。它已有创作提案审批，不能误报为完全无人审。若fork，须改写这几条贯穿UI、工作流和导出的语义，剥离不需要的账号/计费/平台功能，并接受Go后端及React画布边界。[生成产物登记](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/app/project_workflow.go)、[修订/来源/选择写入](https://github.com/ddcat-ai/open-ai-canvas/blob/af6633047c65e3dcb8f0785857da76b3b3cb7419/backend/internal/repository/repository.go)。

**LumenX 是业务模块价值最集中的MIT供体。** Series下共享人物、地点、道具与声音；人物有衣着/参考图/锁定，图像有变体，镜头保留摄影/灯光/动作/对白，视频有候选、收藏、pin和独立final_take_id，声音含台词散列、配音指令、音效及混音设置。这比从两个旧仓扩展声音和系列资产更有现成参照。但核心保存为可变JSON聚合对象，启动时将孤儿pending/processing作业置failed，要求手动重试，不能据“恢复”字样承诺远端续跑。[业务对象](https://github.com/alibaba/lumenx/blob/f2a02e23171447c939e7d8e1386b24d17049bbf1/src/apps/comic_gen/models.py)、[保存/恢复/选择路径](https://github.com/alibaba/lumenx/blob/f2a02e23171447c939e7d8e1386b24d17049bbf1/src/apps/comic_gen/pipeline.py)。

隔离原方法实证：未pin时自动把selected_video_id改为最新成功视频；final_take_id不变；pin保护原选择。因此不能声称它自动替人锁定最终take，但当前预览/选择与最终采用的语义必须在抽取时拆清。若fork，原有JSON写入、输入快照、依赖失效、跨集历史和任务恢复仍是重建工作。优先抽人物变体、系列共享资产、候选比较、声音配置等有边界模块。

**Koma 是最接近本地桌面完整制作链的备选。** SQLite已有episodes、shot_versions、media_entries/version_media、声音槽及视频/音频/字幕时间线；TaskRunner按类型排队、持久化任务，保存远端task ID，重启可用handler恢复，不应笼统归为内存队列。代价是GPL分发义务、Electron/IPC和桌面存储耦合；TaskService会按保留期/数量裁剪任务，同一记录递增attempt，仍需把不可丢失的生产来源和尝试账本从临时任务历史中分离。[schema](https://github.com/M-JYuan/Koma/blob/a8e87c4920648c9a04a488e24cdab21a397c43cb/electron/service/storage/schema.ts)、[runner](https://github.com/M-JYuan/Koma/blob/a8e87c4920648c9a04a488e24cdab21a397c43cb/electron/service/tasks/TaskRunner.ts)、[持久化与保留策略](https://github.com/M-JYuan/Koma/blob/a8e87c4920648c9a04a488e24cdab21a397c43cb/electron/service/tasks/TaskService.ts)。接受GPL和单桌面工作方式时值得做fork验证，但当前目标未承诺这些取舍。

**waoowaoo 的执行架构值得学，但不因此整体继承。** 它已有计划/输入/报价快照、批准凭据消费、执行commandId、检查点和版本谱系，Temporal测试包含worker中断与回执丢失情境；这比旧队列更系统。EL2与Temporal/MySQL/对象存储、平台计费运维是同时存在的代价。参考其状态分离和故障场景；本产品本地规模下不能未经实验就引入整套分布式平台。[schema](https://github.com/waooAI/waoowaoo/blob/dfec20e32298ed675050329e4a41477024148399/prisma/schema.prisma)、[持久任务测试源码](https://github.com/waooAI/waoowaoo/blob/dfec20e32298ed675050329e4a41477024148399/tests/integration/temporal/task-durability.integration.test.ts)。

**AIMovieStudio与AID分别补精修和声音链。** 前者的镜头摄影参数、3D预演、局部retake、时间线与音频生成适合精细短片，但_shot video/long take/render_jobs类字典不满足重启恢复；AGPL需先决定发行方式。后者有配音及四轨合成，TaskCompletionService通过状态CAS统一回调/轮询收尾，值得参考；其合成对象映射云MPS，不能直接当成本地FFmpeg时间线引擎。[镜头与作业](https://github.com/Heroesjouney/AIMovieStudiov2/blob/eb52643b62429ee1a3f94e94ef06f38fc13dfcbb/backend/api/routes_shots.py)、[timeline](https://github.com/Heroesjouney/AIMovieStudiov2/blob/eb52643b62429ee1a3f94e94ef06f38fc13dfcbb/backend/api/routes_timeline.py)、[四轨模型](https://github.com/gzxx-2025/aid-studio/blob/ee336df7591816a3701828f2b9161a7e9ba55af0/aid-interface/aid-interface-main/src/main/java/com/aid/compose/domain/ComposeTracks.java)、[任务收尾](https://github.com/gzxx-2025/aid-studio/blob/ee336df7591816a3701828f2b9161a7e9ba55af0/aid-interface/aid-interface-main/src/main/java/com/aid/media/service/impl/TaskCompletionServiceImpl.java)。

**drama-skills 最适合作为Codex工具合同供体。** 原文/剧本索引、连续性与声音表、参考图“允许控制/不得控制”的边界，以及冻结job、输入散列、run历史和已有远端任务collect路径，都能减少重新设计的工作。37个结构/声音方向单测在禁网络/子进程、清空环境并限制写临时目录后通过。它的CLI确认值不是可信作者会话证明，仍须接入自有授权网关；文件工作区也不能直接替代项目数据库或本产品的批次调度。源码里的skill仅作为审计对象，未安装、执行其生产命令或把它当作本任务指令。[生产工具合同](https://github.com/zenstory-ai/drama-skills/blob/0e8929881bb59248618c4f402707c64723adc017/skills/short-drama-produce/scripts/production_tool.py)。

### 维护与测试：成熟度不能由活跃推送替代

- 影策、AID、鲲鹏仓库分别创建于2026年7月、7月、8月；默认分支有近期提交和较多测试源码，但观察期短。影策本次固定commit的[CI运行](https://github.com/ddcat-ai/open-ai-canvas/actions/runs/35701616287)中Backend checks通过，Web checks在Check formatting失败，后续typecheck/unit/Director E2E跳过；不是功能失败结论，也不能称全套绿色。
- LumenX创建于2026年2月，默认分支最近提交在8月；有孤儿任务等回归，业务覆盖较广但本次只运行3个方法探针。waoowaoo最近有beta发布及Temporal故障测试源码；本机未部署其依赖。
- Koma最近头为9月合并，之前自身提交集中在5～6月；存在TaskRunner/媒体测试，提交间隔不能单独证明弃维护。AIMovieStudio创建于8月，未发现常规命名测试；功能数量不等于稳定性。
- drama-skills最近有0.7.1发布和9月维护，提供自测与fixture；本次只跑明确列出的37项。Toonflow有版本发布，但本次命名规则未找到测试，不据此断言作者从不测试。
- MoneyPrinter/Narrato/StoryToolkit有跨年的历史和测试；这支持其局部媒体流程值得参考，不证明创作型长篇完整能力。Storyboarder默认分支头在2022，pushed_at较新不是源码仍在活跃更新的充分证据。
- OpenCut classic已归档；新OpenCut切换Rust/GPUI，其旧release不可当新代码成熟证据。OTIO长期维护、多贡献者和专门时间模型/测试，更适合作为现成交换库。

完整维护样本、时间与测试路径保存在E11；没有以最近30提交样本估算全项目贡献人数或长期提交频率。

### 许可决定复用方式

MIT/Apache候选也需逐文件核版权、NOTICE、内嵌技能/字体/模型/依赖与分发方式。影策NOTICE指明继承infinite-canvas，已核上游指定再许可commit的MIT文本；AID保留RuoYi来源要求。现阶段只是可进入抽取评估，不是完成了未来软件包的许可清算。

| 类别 | 本次结论与具体代价 |
|---|---|
| MIT/Apache候选 | LumenX、影策、AID、drama-skills、鲲鹏主体、MoneyPrinter、Narrato、OpenCut两个版本、OTIO可优先评估；保留版权/许可证与适用NOTICE，检查选中文件的例外和依赖 |
| GPL/AGPL | Koma、StoryToolkit为GPL；AIMovieStudio为AGPL。允许商业使用，但复制形成受覆盖衍生程序并分发会有相应源码等义务，AGPL还涉及修改版网络交互；不能当宽松模块随意混入闭源产品。独立工具/进程边界也不自动免除适用义务 |
| EL2 | waoowaoo当前LICENSE是EL2，限制以托管/管理服务提供实质功能等用途，并非一律禁止商业使用。本次检索v0.4.1未建立MIT授权证据，不能凭旧介绍回退到所谓MIT版 |
| 非商业/自定义 | 火宝CC BY-NC-SA；BigBanana当前社区许可禁止未授权商业用途。Toonflow含面向两个以上独立第三方的产品提供须书面授权等附加条件；内部使用另有例外，不能写成所有使用都收费。CineGen要求公开可见归属链接，商业/专有无署名需另许可，条文交叉含义仍应澄清 |
| 不确定 | 火火未找到全仓LICENSE；Storyboarder的EULA/官网意图不构成明确纯MIT授权；W package声明MIT但独立许可链仍须核实，V未找到独立许可证。已有源码不等于已获得未来分发许可 |

许可证依据为每个固定快照的LICENSE/license.md/NOTICE/build许可及证据中的URL，不依赖GitHub自动识别徽章。历史版本、另行商业授权或原作者补证可以改变结论，但须建立新的具体版本证据，不能默认存在。

### 建设选择：B，自有领域核心 + 多来源供体

**不建议现在fork任一整套产品，也不继续把W/V作为主要底座。** 此结论是本次调研建议，不代表已获代码抽取、依赖安装、栈冻结或开发授权。公开候选在连续性/声音、可靠执行、后期方面已分别超过旧仓；然而没有已核验的候选同时证明符合本项目的创作采用权、跨集版本基线、批次范围和恢复合同。整套fork省下页面和初始集成，却可能迫使核心语义迁移横穿多数模块。

| 所有权/能力 | 建议来源与用法 | 必须支付的代价与验收重点 |
|---|---|---|
| 自有领域核心 | 项目/修订/分支、来源到镜头及声音的映射、DependencyEdge、Selection/ReviewDecision、Batch授权、Run/Attempt与unknown | 要自行整合领域语义；对照影策/waoo已有设计避免重造通用机制，但任何执行器不得代人采用 |
| 连续性/候选/声音 | 优先LumenX的系列共享资产、造型、take/pin、配音指令/声音绑定；影策的VoiceProfile与资产版本模型 | 去掉可变current路径、区分预览/锁定/采用，将修改上游的影响同时覆盖画面和声音 |
| 有界创作工具 | drama-skills的索引、验证、参考用途边界与voice direction；W的长文分段/评审上下文 | Markdown/文件工具适配Revision与ContextSnapshot；不把提示词确认当作者权限，不固定Agent会话外形 |
| 执行和恢复 | 优先影策MIT实现中的lease fencing、远端ID对账、取消分离及对应测试；参考waoo/Koma故障路径 | 抽取或按接口移植须维护来源/许可；不继承平台计费或保留期裁剪生产历史；原provider成功不等于本地可用 |
| 声音/媒体处理 | FFmpeg承担解码、转码、抽帧、混音；LumenX/MoneyPrinter/Narrato局部配音/字幕流程，AID四轨模型参考 | 核供应商与模型许可，真文件/时长/声道/采样率/字幕时码测试；FFmpeg分发须检查实际构建组件 |
| 后期衔接 | OTIO作为优先交换库；OpenCut classic的时间线命令/undo可选抽取；AIMovie/Storyboarder做导演交互参考 | 只建足够看片、比较和整理视听关系的编辑计划，不重写完整NLE；OTIO适配器到目标软件须验证信息丢失/往返，浏览器导出需单独测 |
| 旧供体保留 | W的原创/改编、长篇分段、总纲/评审提示与差异；V的SourceSpan前身、中文导入、精确required_refs、omni/fcfe构造和已知失败fixture | 许可链先核实；不继承Claude/Gemini会话耦合、旧可变版本、项目fallback或队列。既有测试意图可以转为目标验收用例 |

FFmpeg的成熟度指通用媒体引擎，不表示本项目的调用参数或打包已验收；其[官方许可说明](https://ffmpeg.org/legal.html)明确不同构建组件影响LGPL/GPL/nonfree状态。OTIO是时间线交换库，官方建议使用库而非手工拼写格式；它不负责渲染，也不保证所有NLE特性无损。

W/V仍有独特的**项目相关价值**：长篇中文写作组织与当前创作语汇、已复现的正文到镜头来源链、跨仓两集样本和已定位缺陷的回归知识。这不是声称全网唯一能力，而是公开项目无法直接替代的现有迁移依据与验收资产。不要为保留这些知识而继续承受旧整套服务。

### 领域是否调整，以及何时重开fork选择

保留不可变修订、作者采用、精确资产引用、依赖失效、批次授权和持久任务这一核心。调整三处目标表达：声音从“附件参考”升为正式制作对象；用版本化声音身份/AudioCue及EditPlan表达对白、音乐、音效、环境声、时间关系与视听装配；同一take/candidate机制覆盖图像、视频、声音并支持精细短片方案探索。具体表结构、固定审批阶段、Agent形态和技术栈仍未冻结；原G1/G2/G3只是示例，不能强迫任何项目照同一线性步骤制作。

初筛时建议下一步做有界可行性比较：用同一组本地合成场景比较自有薄核心、影策fork和必要时Koma桌面方案的改造面——两集共享人物而使用不同修订、一段含对白/BGM/SFX的短片、多take局部返修、上游变更不自动采用、远端回执丢失后重开。该比较现已执行，实际范围/结果见E12；原建议中的全部打包和完整依赖闭包尚未因此验收，不将有限证据扩大为最终栈冻结。

只有在这些实验显示fork可保留关键合同、且总体维护/迁移成本确实更低，同时接受其许可与部署方式时，才重开A：优先影策，桌面GPL路线看Koma；LumenX适合快速单机创作试用但改长期权威核心的范围更大。当前证据支持B，不能以尚未运行的实验替A作承诺。

## 薄领域核心与影策底座可行性比较

### 本轮对象与证据

本轮 **A=自建薄领域核心，B=fork影策open-ai-canvas**；上一轮四选一建议中的“B多来源供体”对应本轮A，字母变化不表示策略反转。影策仍采用E11固定commit `af6633047c65e3dcb8f0785857da76b3b3cb7419`，未用移动分支替换比较对象；它的版本、声音及任务正向能力足以作为有力反例，未因不利观察改选较弱候选。

本轮新增 [E12证据](evidence/feasibility/results.json)、[固定源码/依赖映射](evidence/feasibility/source-map.json)和[共同场景](evidence/feasibility/scenarios.json)。A只实现130行Python/SQLite语义草模（含场景检查），不接UI/模型/文件媒体；B在外部临时目录编译30个字节未改的上游model/repository文件，使用自写7个仓储测试函数（其中一项两个策略子测试）及原有2个租约/取消测试，9个顶层测试通过。另执行2组原TS纯函数观察。不是A产品实现或B整套应用验收，测试通过表示观察被复现，**不表示B符合全部目标合同**。

Go切片使用上游相同的GORM 1.31.2及SQLite driver 1.6.0；最小依赖解算的sqlite3 1.14.22/x-text 0.20.0不同于整仓锁定的1.14.48/0.40.0，故不声称验证了上游完整依赖锁/部署。初次切片编译补入两个原仓储辅助文件后通过，未补stub或修改上游业务方法。Go工具链仅安装到临时目录并核官方归档SHA256。嵌套sandbox-exec被当前环境拒绝，随后仅运行审查过的模型/SQL切片，清空环境、合成SQLite、未链接provider；不宣称OS级禁网，也未把该环境问题判作产品故障。

### 同样四类场景的结果

| 场景 | A有限草模实证 | B原代码/映射实证 | 语义改造含义 |
|---|---|---|---|
| 1. 60集连续性 | 60份剧本及镜头；前10集引用旧造型、后50集引用另一修订。递归依赖准确返回后50集100个剧本/镜头节点，剧情事实变更只影响第12～16集10个节点；地点依赖分开。新上游不移动旧采用，原文UPDATE被拒绝 | 60集10/50个人物历史版本绑定在新人物版本保存后保持不变，是可复用正向能力；UpdateProjectUnit仍原地替换SourceText。既有ShotRevision/AssetVersion不是通用剧情事实/源剧本修订图 | B保留人物/镜头版本结构，但新增剧本/剧情事实/场景来源修订、分支基线及跨类型依赖；必须改变保存和上下文读取，而非只给页面加版本下拉框 |
| 2. 含声音短片 | 同一12秒样例建对白、旁白、音效、音乐、环境声cue及编辑计划关系；声音身份变化只影响两项人声cue和装配，不误伤画面 | 仓储可保存不同人物版本的独立VoiceBinding；Timeline已有audio、入出点、音量/淡入淡出。原上下文函数却在固定look-1/picture-1时读取当前人物卡voice-2，卡片更新后变为voice-3 | B不是缺音频功能，而是历史声音、台词来源及装配依赖没有贯通。补Voice/Cue/EditPlan精确引用，并替换当前卡片派生声音的读取策略；不能把正式声音仅放在画布媒体URL上 |
| 3. 多take返修 | 3个候选支持父候选派生、分支、锁定、显式解锁采用、回退及预期选择冲突；生成/任务完成不改采用 | 原RegisterWorkflowTaskOutput传Selected=true会保留两个take但切换选择；false对照能保留旧选择，说明入口政策可改。另SaveShotWithRevision使旧产物stale并清空Selected，历史采用无法只靠该位恢复；UI currentArtifact无选中时会返回最新项，甚至stale | 单改自动选中默认值有价值，但不足以得到正式采用历史。新增独立Decision/Selection；区分预览、锁定、采用、技术就绪，修改相关写入、工作流条件及读模型。预览fallback本身不等于自动创作批准 |
| 4. 持久任务/失联 | 图像/视频/声音任务重开SQLite后保留远端ID；unknown阻止再领取；取消后完成保存晚到候选，旧采用不变；过期lease拒收、重复结果幂等 | 原租约测试通过，三种模态的存储行重开后远端ID仍在并可重新领取；未知诊断可持久且failed不被自动领取。取消CAS保留取消人/状态并拒绝旧worker写入，但没有落库晚到Result；服务源码明确丢弃取消后返回结果。人工远端查询入口限失败视频及可查询协议 | B的SQL领取/防旧worker机制值得复用；仍须补不可变尝试/接收记录、跨模态reconcile、无回执unknown政策和晚到候选收存，拆开业务取消与结果存在性。不能把视频查询入口当全部声音/图像恢复 |

A的“重启”与B新增仓储检查均为关闭/重开SQLite连接，不是杀进程崩溃矩阵；A未实现真实submit/query，B未执行provider服务。A的采用入口是可信测试调用，没有实现身份认证；两条路线均未在本轮验证预算账本、outbox投递、真实媒体可读性、备份/迁移、实际60集产能或浏览器操作。以上限制不妨碍比较已观察到的语义连接与改造面，但不能用于宣称P0/P4完成。

### 为什么不是加一个采用字段即可

以下为实际调用/数据链，路径均定位到source-map中的固定文件；源码中的其他批准对象不被忽略。

1. **剧本链**：`chapters.tsx`编辑/保存 → `services/api/projects.ts:updateProjectUnit` → `app/project.go:UpdateProjectUnit` → `repository.go:UpdateProjectUnit`原地改SourceText → 章节AI上下文读取当前正文。加入历史修订需要同时改变写命令、输入快照、返回DTO与编辑加载策略。历史画布snapshot不能替代剧本/剧情事实的来源修订。
2. **采用链**：`app/project_workflow.go`默认生成Selected产物 → `repository.RegisterWorkflowTaskOutput`清旧选择；镜头/引用修改又将产物stale并清选择；`validateWorkflowStepCompletion`按Selected/ready计算阶段可完成；前端stage视图/preview helper读取同一标志。新Decision可保留旧记录，但若旧写入仍作为正式采用事实源，两套语义会分叉。预览可继续用旧helper，须清楚标注并从正式交付读取中排除。
3. **声音链**：`repository/project_character.go`确有按人物版本绑定声音 → `app/project_workbench_read.go`的ReferencedVersion只展开历史视觉representation，同时Asset展开当前人物卡 → `workflow-shot-references.ts`从当前卡voice生成音频参考/指令。原函数实验确认视觉旧版本不变但声音改变；说明“已有版本表”不等于上下文始终冻结。
4. **任务链**：`repository.go`的租约/CAS守住状态 → `task_worker.go`检测取消 → `task_terminal.go:handleCancelledResult`只做回放/计费待核对并丢弃结果。需要独立接收晚到产物，不得仅放松CAS让旧worker把取消改成成功。`task_lifecycle.go`重试与CreationSubmission/Agent来源、报价、账务、运行政策及用户配额绑定，抽取执行核心需要隔离这些平台合同。
5. **装配链**：`types/timeline.ts`以nodeId/directMedia/storageKey/URL组织可编辑音视频片段，`timeline-export.ts`按媒体定位读blob；可以复用轨道/剪裁结构和渲染过程，但正式EditPlan须引用采用修订并建立台词/声音/镜头依赖。不能把画布JSON的“最新可播放”视为已冻结交付。

至少涉及持久化、创作写命令、生成收尾、工作流条件、上下文/DTO、前端投影、时间线交换这些层的合同调整；这表示可定位的横向连接，不是将全仓所有文件判为必须重写。本轮没有伪造人日/改动行数估算。

### A与B各自最大的五个工程面

| 工程面 | A薄核心必须新增/复用 | B影策底座必须新增/修改/隔离 |
|---|---|---|
| 1. 修订、来源和基线 | 新建稳定对象ID、不可变修订、父/来源边、分支采用与影响查询；复用SQLite事务/索引。草模证明统一关系足以表达四场景，尚需并发/迁移/备份工程化 | 保留AssetVersion/ShotRevision优点；新增剧本/事实/声音基线图，修改ProjectUnit保存、上下文编译、引用解析与编辑DTO；兼容历史当前值不能推断成人审记录 |
| 2. 创作决定 | 新建唯一Selection/Decision写入入口、预期版本检查、锁定/回退与可信人类操作边界；候选写入不碰采用 | 新增Decision账本并改生成登记、失效路径、阶段完成条件、UI/交付的选择读取；既有CreationRun批准是执行提案，不等于take采用 |
| 3. 声音与装配 | 新建最小VoiceRevision/Cue/EditPlan关系；复用LumenX等业务规则、现成音轨/媒体处理与OTIO，不造NLE | 可保留VoiceProfile、CharacterVoiceBinding、timeline字段和编辑能力；更改当前卡声音解析，补声音/台词来源、候选与时间线版本映射，防止跨集漂移 |
| 4. 执行与恢复 | 新建薄Batch/WorkItem/Attempt/产物接收账本及受限授权；复用已验证租约/CAS思想或选定实现、数据库/worker基础设施 | 保留已有任务领取/lease、诊断和可适用的查询协议；将取消后的产物收存与任务状态分离，补跨模态对账、尝试历史；拆开SaaS报价/余额/租户运行政策 |
| 5. 接口、投影、迁移与维护 | 新建命令/查询边界和最小投影；UI、Codex/Astra都读同一事实。缺少现成产品壳，初始交互/集成工作更多；只逐个引入必要供体 | Go/React服务与工作台已有较多能力，但须适配上述新合同、隔离既有Agent/画布自动写入和平台功能；上游更新后需防语义回流，历史数据和JSON snapshot迁移覆盖面更大 |

B节省的是真实工作：项目/成员与资产界面、镜头版本、声音身份、画布/时间线、供应商及运维工具均不是空壳。但对本项目来说，关键语义调整集中在贯穿这些能力的连接处，保留完整底座会同时维护旧产品假设和新的导演事实。按本轮实证，**不值得用这些节省交换核心语义的长期双重维护**。这是针对当前产品边界的工程判断，不是证明所有项目fork都更贵；没有完整实施计时，无法量化净节省比例。

A也不是“130行就能做产品”：安全批准、预算/幂等、异常重启、文件/事务一致性、schema迁移、备份、UI与真实适配仍需建设。选择A的理由是核心合同只有一个写入责任和演进方向，新增关系不必兼容另一套创作采用语义，不是忽略这些工作。

### 可原样使用、需适配与不应重写的边界

- **可以作为现成依赖使用**：SQLite的事务/约束/查询，FFmpeg的编解码/抽帧/转码/混音，OTIO的时间值及交换结构，合适的编辑器/波形/拖放/差异组件。无需重写数据库、媒体引擎、时间线序列化或基础编辑组件。具体打包与目标NLE交换仍有验证工作。
- **已证明可保留原代码的窄能力**：影策model/repository切片中的租约/CAS、已版本化人物绑定和产物事务可编译并通过本轮有限测试；但“原样编译”不等于可原样作为本产品核心，Go实现需要Go宿主或明确适配边界。如果最终选其他语言，复用算法/测试意图，不为复制代码再引入完整第二服务。
- **需要适配的业务供体**：LumenX的系列资产/声音指令，drama-skills的解析/来源与声音验证，旧W/V的中文创作语汇、来源映射及失败fixture。接入自有ID、修订和候选命令，不能另立current/project/task事实源。本轮没有复制这些模块或复测其全部能力。
- **保持外部而非重建**：最终精剪、复杂调色/特效、专业混音留给后期工具；本产品只拥有足够看片、比较、安排入出点和导出的编辑计划。作品多项目管理不升级为工业调度；Agent交互外形不从影策现有聊天或阶段模板继承为产品要求。

### 许可和依赖成本

影策主体MIT和上游NOTICE仍是有利条件，但不是整包许可证已清算。源码实际引用`tldraw@5.2.5`；该包LICENSE指向tldraw许可，官方生产使用要求有效许可key。其默认绘图引擎已为Excalidraw，且tldraw有独立可用性检查；因此可通过不纳入该引擎的构建边界避免依赖，**不是因此否决整个MIT仓库**。旧无引擎标记的绘图节点默认由tldraw读取，若承接历史画布，还需明确迁移或保留读取能力的许可。当前用户资产未迁移。[包内许可证](https://unpkg.com/tldraw@5.2.5/LICENSE.md)、[官方许可](https://tldraw.dev/community/license)。

最小Go切片只引入GORM/SQLite driver及其少量传递依赖，许可文件散列见source-map。整套B还会带Go/React/Bun、浏览器FFmpeg/多个画布库和平台SDK的版本/分发检查。A可逐个选择依赖，许可闭包较小，但仍须核各复制文件、NOTICE、模型权重、媒体/字体与FFmpeg实际构建；MIT项目含外部SDK时不能免检。未作完整软件成分审计，未声称未来商用包已获全部许可。

### 推荐工程起点与最小核心

**本轮推荐A：自有薄领域核心 + 有界供体复用。** 保留影策为任务、版本模型及界面组件供体；不启动整仓fork。领域方向无需改变，声音/短片已在合同内。具体制作步骤、审批节点、Agent UI、技术栈仍未冻结。

最小核心只拥有五项责任：

1. **版本化作品事实**：项目/集/场/镜头/角色/地点/造型/剧情事实/声音需求等稳定身份；不可变修订及精确来源/依赖。它们可以共享修订机制，不各造一套版本系统。
2. **创作者决定**：候选、正式Selection/Decision、锁定/回退、预期版本与可信操作边界；预览和AI技术完成不写采用。
3. **受限批次与尝试**：冻结目标/输入/许可范围；Batch/WorkItem/Attempt、领取、unknown、取消意图、晚到候选和幂等接收；不包含工业调度或SaaS计费平台。
4. **媒体与编辑引用**：素材身份/散列/来源、Voice/Cue/EditPlan的必要关系、冻结交付/备份清单；媒体处理调用成熟工具，不实现编解码和完整NLE。
5. **唯一命令/查询接口**：UI与Codex/Astra提出修订、计划、结果和创作者决定，均经过同一事务边界；执行器仅接收快照并返回候选。

可直接作为下一施工任务的入口是 **P0a/P0b最小纵向合同**：先用合成文本/媒体描述建立上述修订、依赖、采用与任务接收边界，暴露CLI/测试接口；使用本轮四场景及旧回归意图验收，先不做完整页面、真实供应商、完整导入器或全功能时间线。工程化时补可信成员/授权、幂等与事务/outbox、真实文件校验、崩溃矩阵和备份；不能把本轮草模复制成正式核心并宣布通过。运行时/SQLite驱动按A7技术检查在开工时确定，不再以“先选整套供体”为前置阻塞。

保持未决的产品问题仅是具体创作审批组合、锁定后的明确改选交互、声音制作顺序和目标后期软件等；本轮没有替用户冻结。其余对象ID、事务设计、接口分层和测试组织属于已定产品合同内的工程判断。正式施工需后续开发授权，本阶段停在证据和可施工边界。
