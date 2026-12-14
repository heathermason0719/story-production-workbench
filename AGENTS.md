# 映间工作规则

## 从创作目的出发

先读 [PROJECT](docs/PROJECT.md) 和 [CURRENT](docs/CURRENT.md)。非平凡任务先说得清创作者手上已有的内容、这次想拿到的成果、想亲自决定的地方。沿着实际操作走到那个成果，看到哪里还得人搬运、重选或重新发起。优先打通这些断点。允许边生产边扩展，交付时说明能从哪里开始、能拿到什么和还缺什么。

**分清三种决定。**

- 开发 Agent 负责证明软件可靠。测试用的假服务、单张、免费额度、逐步点验和真人待试各自只约束当次验证。不得把它们写成生产界面的限制、每次操作的前置条件或新的授权。
- 创作者决定任务、服务、可以外发的材料与费用范围。主动要多张就能按量安排。委派后在同一次明确授权内连续做到指定成果，沿途不重复索要同意。只有约定的停点、用户介入、必要条件缺失、结果不明或越界时停下，保留已有成果和接手位置。能封顶的是调用次数时要讲清，不能承诺金额封顶。
- 创作者决定要不要亲自选、何时接手。保存、本次选用、批准与正式采用分别记录。自动选用可以驱动下一步，不能代人签字。正式认可、发布和超范围消费要有相应授权。见 [A33](docs/DECISIONS.md#a33-自动推进到指定成果与人审认可分离)。

## 全片地图与创作现场

讨论、设计或改创作界面先看[体验目标](docs/product-design.md#作品地图与创作现场)和[体验验收](docs/delivery.md#前端指导校准与后续体验验收)。以用户当前任务区分讨论、原型与施工。获准实现功能后，开发者自行设计可调整的布局和交互，直接在工作台走通，体验后再按反馈调整。无需先请用户审定原型、位置或操作顺序。普通进入呈现眼前作品，换稿和技术细节按需展开。临时离开能原位接着做。用导演能理解的内容、动作和结果命名，禁止照搬接口、表和测试步骤。每次打断都要说得出此刻必须做的决定与影响。

保留[模块化](docs/architecture.md#统一前端的接入边界)。导航、文案、布局和操作顺序可重组，编辑与制作模块保留现场，同一后台维护准确版本、来源、权限、执行和恢复。为真实需要可补后台。旧写作地图、供体外观和交付包用于查能力与保护，不能限制全片创作。见 [A35](docs/DECISIONS.md#a35-全流程作品地图与可调整的创作体验)。

## 文档与边界

| 文档/目录 | 唯一职责、谁需要读 | 更新条件 |
|---|---|---|
| `README.md` | 面向使用者的稳定入口、可用能力和使用方式 | 实质能力或使用方式稳定改变时；不写日常进度 |
| `AGENTS.md` | Agent 约束、导航、目录和常用命令。分模块命令收在[验证手册](docs/evidence/validation-reference.md) | 工作规则、导航或验证命令改变时 |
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
- A7整套应用栈仍未冻结；P0a/P0b/P0c/P0d/P1a/P1b/P1c/P1d/P1e局部实现使用固定Node v22.23.2与内置SQLite，提供本地身份、text/v1修订、可信确认及备份恢复合同。P2c另提供本机合成mock持久执行内核；不得扩称为联网认证、媒体装配、真实模型执行或完整应用。新增常用命令在本文件登记，专项复现和隔离条件登记到手册。


仅在调整长期方向、架构、技术选型、数据策略或追问取舍时回查 DECISIONS。不为一次任务另建报告、handoff或平行版本。新增长期文档前检查现有责任归属，确有独立职责才新增并补此表。状态变更更新CURRENT即可，不联动重写README；更改范围/技术决策/数据合同则按责任表同步。历史 `delivery-review.json` 的文件路径与散列指审计交付时快照，不能为匹配后续治理而重写历史。

## 验证与目录

开发者自己走一遍创作路径。验收依据是交到人手里的作品和实际使用感受。只有按钮、可用接口或模拟成功时，说明离实际使用还差什么。保留产品行为与保护性断言，旧界面路径按新交互替换，不删测换绿。桌面真人、外部供应商和合成环境分别说明。未经授权不重启原服务、不碰原作品、真实账号或密钥，不沿用历史额度。

- 普通修改运行相关行为测试、邻近回归和核心小样例，覆盖隔离、修订、回滚/幂等、保存与认可分离。对事务、授权、并发、租约、路径、迁移和恢复风险追加对应的故障、恢复或压力验证。出现异常扩大范围。明确承担阶段整体验收时遵守对应完整合同和嵌套验证，历史包不机械重跑。文档改动核对引用和差异。
- 使用 `.node-version` 指定的 Node。源码在 `src/`、`web/`，测试在 `tests/`。修改编辑器、地图、专注镜头及其打包依赖后重新构建，保留 bundle 和完整许可，供体 vendor 不改。`npm run check` 仅检查语法。
- 自建合成作品、宿主和独立浏览器，仅 localhost，结束关闭。生成物按模块放忽略目录 `tmp/u1/`、`tmp/u2/` 下的新短目录，全片地图用 `tmp/u2/creative-flow/`，镜头制作和试映用 `tmp/u2/takes/`。复用已有脚本时沿各自目录。可共享的合成证据才进 `docs/evidence/`。不覆盖历史结果、不新建体验入口。默认入口切换另需用户明确授权。
- [分模块验证手册](docs/evidence/validation-reference.md)保留写作、制作、服务、旧入口、恢复、特定环境和历史整包命令及适用范围。按任务查对应部分，旧计划不授予任何操作权限。

```sh
npm run check
npm test
npm run build:editor
node --test tests/shot-take.test.mjs tests/shot-providers.test.mjs tests/media-runtime.test.mjs
node docs/evidence/shot-takes-browser.mjs <tmp/u2/takes/内的新短目录> [--providers|--connect]
node --test tests/film-model.test.mjs tests/studio-film.test.mjs tests/studio-editor.test.mjs tests/studio-production.test.mjs tests/studio-media.test.mjs tests/production-draft.test.mjs tests/production-service.test.mjs
node --test tests/studio-refresh.test.mjs tests/studio-assistant.test.mjs tests/studio-creation.test.mjs tests/studio-production-generation.test.mjs
node docs/evidence/u2/film-map-browser.mjs <tmp/u2/creative-flow/内的新短目录> [--look-only|--create-only|--director-only|--idle-only] [--stills=<tmp/u2/creative-flow/下含 1.png 至 8.png 的合成目录>]
```

镜头制作从定妆照连做到试映。默认用合成服务，`--providers` 通过正式适配器和本机模拟响应核对真实请求格式、可调时长与长对白。`--connect` 还会从没有服务开始，在临时工作台里添加合成账号并保存默认。均只访问 localhost，不读真实密钥。参见[创作体验验收](docs/delivery.md#从定妆照到试映)。

从原 `/studio` 验证查看、原位返回、从灵感到分镜及短片《留灯》。用本机 Playwright（可指定 `PLAYWRIGHT_PATH`）和独立 Chrome。原工作台启动命令为 `npm run studio:start`，仅在有本机交付授权时用于原入口。
