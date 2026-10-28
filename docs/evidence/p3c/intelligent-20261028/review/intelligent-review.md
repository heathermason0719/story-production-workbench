# P3c 智能转换独立复核最终结论

结论：本轮独立审查确认的 1 个 P1 与 3 个 P2 均已修复并复验关闭，在本报告所列代码和合成验证范围内没有未关闭的阻断发现。该结论不代签整阶段 Chrome/OS 隔离恢复/原入口交付，也不代签真人创作体验或真实模型质量。

审查者：独立只读 reviewer。复核基于 `intelligent-review-brief.md`。最终目标以 `intelligent-review-final-target-v2.json` 为准（初始 62 项复验对应旧 `intelligent-review-final-target.json`，最后三文件增量在 `intelligent-review-final-delta.json`）：基线提交 `490ec0b96f65179fb03190e5dedc478734ed2a41`，包含 342 个 src/web/tests 及本阶段关键验收脚本的 SHA-256；初始 `intelligent-review-final-stability.json` 与最终 `intelligent-review-final-stability-v2.json` 分别确认对应验证目标无额外漂移。没有改实现、正式文档、Git、原作品或原服务；只写本目录复核脚本、结果与报告，全部复现使用独立合成作品、内存执行器，无外部模型调用。

## 已确认问题

### R1 · P1 · 合法人工改选污染历史生成闭包，导致全项目备份失败

原位置：`src/production.mjs` 的 `generationOutput`（修前 156–168 行）。它读取最新 plan version 与最后 binding，并要求仍是本次 automatic，错误把历史生成和后续人的选用绑定在一起。

复现：完成智能分镜；原 `listCreationPlans` 中可见该安排；对 production target 调原 `attachCreationResult`，明确选用同一保存版本为人工稿。操作成功、旧制作方案仍显示 complete；随后 `createBackup` 抛 `PRODUCTION_RELATION_MISMATCH`。不需要修改正文或构造非法数据。

证据：`intelligent-review-rebind.mjs` / `intelligent-review-rebind.json`，记录 beforeBackup=pass、planListed=true、attachedOrigin=human、afterBackup=PRODUCTION_RELATION_MISMATCH、externalCalls=0。

已修并关闭：`src/production.mjs:158` 起按原 v1 与原确定键读取依据/候选绑定，历史校验设保存前时间边界；`productionGenerationAuthority` 仍启用 live 检查，活动保存要求当前版本和绑定未被人改选，且原 Core 再核当前授权。

独立绿复现 `intelligent-review-rebind-green.mjs/json`：原相同操作后 beforeBackup/afterBackup 均 PASS，人工选用仍是 human，历史仍 complete。独立补验 `intelligent-review-history-guards-green.mjs/json`：删原 v1、删原 basis、删原自动绑定、删原授权、改候选授权、将原绑定事件移到保存后六类损坏均拒绝；合法人选后重放当前 generated write 仍拒绝。最终目标测试还覆盖另写方向、v2 计划、依据改选、新授权继续写及备份恢复后旧方案相同。

### R2 · P2 · 撤销生成权限后仍有控制权，却不能点击停止

原位置：`web/studio-production-generation.js:118`。所有记录卡按钮统一要求 edit/createWriting/controlAgent/executeAgent，与后台 `takeoverProductionGeneration` 只要求 controlAgent 的合同不一致。

已修：`generationActionAllowed` 对 stop 单独要求 controlAgent；forgetAbsent 先只读核对 absent，仅清本地请求，不偷偷发停止写入。逐按钮调用该判定。

复核：`node --test tests/studio-production.test.mjs tests/studio-production-generation.test.mjs`，38/38 PASS，结果 `intelligent-review-ui-green.tap`。静态核对当前事件绑定确实使用该判定。本项已关闭；未因此代签真人权限体验。

### R3 · P2 · 原入口预检把“不能调用”误当“恢复不会改事实”

原位置：`docs/evidence/p3c/native-entry.mjs` 的 quiescent。旧逻辑允许已撤权/过期/额度耗尽的未完成创作通过；原宿主启动会 resumeCreations，可能先写 context snapshot，再由执行授权挡住。

复现：旧普通创作在创建 snapshot 前中断后撤权；0 running/unknown，0 production-generation，符合旧预检。合成 resume 后 context_snapshots 从 0 到 1，events/receipts/sqlite_sequence 改变，executor 仍为 0。

证据：`intelligent-review-native-resume.mjs/json`。

已修：逐个旧创作授权对应的当前计划必须含回收目标，确保 progress 在任何恢复写入前的 assertPlanLive 处停止；其他旧授权状态本次均保守拒绝。

独立复验使用当前脚本真实 quiescent 函数、合成旧作品：撤权但无回收目标正确拒绝；将本计划目标回收后允许，resume 前后全部事实表一致、snapshot 仍 0、executor 0。证据 `intelligent-review-native-green.mjs/json`。本项已关闭；原服务更新由主控单独执行并留证。

### R4 · P2 · 模型空数组项引发裸 TypeError，已结束任务仍显示正在生成

原位置：`src/production-model.mjs:26–27`。检查元素类型前访问 shot.cues/requirements 和 entity.reference。合法 JSON 的 shots:[null] 或 entities:[null] 触发 TypeError，协调器无法记录明确领域阻断。

端到端证据：`intelligent-review-malformed.mjs/json`。合成返回 shots:[null] 后执行器结束，已观察原始返回，但 status=running，code=null，blocks=[]，页面仍说完成后自动保存；AV=0、syntheticCalls=1、externalCalls=0。

已修并关闭：`src/production-model.mjs:5` 的 modelStructure 在访问字段前检查全部对象/数组和准确字段，空项与缺字段抛 PRODUCTION_MODEL_INVALID；未扩改通用执行内核。

独立绿复现 `intelligent-review-malformed-green.mjs/json`：原 shots:[null] 返回后 status=blocked、code=PRODUCTION_MODEL_INVALID、有持久明确阻断，原观察返回保留，AV=0、syntheticCalls=1、externalCalls=0。最终目标测试同时覆盖 entities:[null] 及嵌套坏结构；重复核对不重发调用。

## 已审范围与成立边界

- 普通剧本智能转换通过原 creation plan、范围 snapshot、Run/Attempt、Candidate v2；原始返回与可读稿分别保存，受信完成回调登记原 Shot/AV，页面读/list 不执行保存。
- 准确剧本/分集/片段、自然引号与重复对白检查、声音需求显式 cue、局部重做保留未选镜头；模型推理质量仍非机械覆盖检查可证明。
- 原请求先落账再异步解析 runtime，重复/未知核对、共享总调用、停止/撤权、晚到结果与部分登记续办；当前自动保存持续检查原授权、最新人工绑定及版本冲突。
- 原 Core 人审独立，无自动批准或采用；P4 实际媒体资格保持原守卫，不据本次智能提案宣称媒体生产已完成。
- 浏览器原入口、模型配置显式进入才读取、成员隔离 pending 意图、完成结果不覆盖已编辑缓冲、工程日志有限字段。
- 独立备份关系校验、历史 raw/candidate/readable/exact source/Shot/AV 以及停止事实；本次发现并要求修复合法后续选用对历史闭包的影响。

初始有针对性测试 32/32 PASS（`intelligent-review-tests.tap`）早于末轮修正，不绑定最终文件。Chrome、OS 隔离恢复、全套回归与原入口激活由主控执行；reviewer 没有据这些初始测试宣布整阶段合格。真人创作质量、真人交互与真实账号模型资格均仍待用户验收。


## 最终验证记录

- `node --test tests/production-model.test.mjs tests/production-generation.test.mjs tests/studio-production-generation.test.mjs tests/studio-production.test.mjs`：62/62 PASS，0 fail/skip/cancel，约 16.3 秒；完整输出 `intelligent-review-final-tests.tap`。
- 原失败复现分别另存绿结果，没有覆盖原红结果：`intelligent-review-rebind-green.json`、`intelligent-review-malformed-green.json`。
- 历史六类损坏及活动保存守卫：`intelligent-review-history-guards-green.json`，全部拒绝、原历史可读、备份可建。
- 原入口保守预检：`intelligent-review-native-green.json`，实际提取当前脚本中的只读 quiescent 函数进行合成验证；无原服务操作、无网络、无模型调用。
- `web/studio.js:274` 显式带查询参数的原入口不再用本机上次位置覆盖明确 picker 意图；无参数日常入口仍可恢复原位置。检查到 native-entry 通过 `panel=overview` 并注入记忆位置进行真实浏览器防正文读取门禁；本 reviewer 没有执行原服务这一步，主控须以最终运行结果关闭。
- 单独日志入口保留有限动作/原键/状态/安全码；普通记录使用人话原因和模型选择名称。模型配置读取仍只在用户明确打开配置后发生，非“离线缓存目录”的误称。页面完成回调只在 untouched baseline 时打开新稿，编辑缓冲改变时保留当前稿并提示查看记录。

## 最后只读投影增量

主控浏览器检查发现：坏返回或共享额度耗尽已使总记录 blocked，但仍为 submitted 的单项目标被投影成 running。本轮最后修正 `src/production-generation.mjs:28`，在 done/已绑定/stop 之后，按当前 `plan.delivery.blocks` 的 targetId 显示 blocked。`creation-service.read` 已将历史块分到 historicalBlocks，因此不把已解决的历史块重新挂回；此变更不写事实、不改执行/授权。缺素材需求原因同时改为“原稿和模型返回保留”，避免把未通过的返回称为已保存提案。

仅三份目标文件变化：服务只读投影、相应生成测试、浏览器断言。已核读主控 `target-state-red.tap` 的 3/3 原失败和 `intelligent-final-delta.tap` 的最终 63/63 PASS，记录日志散列于 `intelligent-review-final-delta.json`。审查者另外独立运行 `intelligent-review-target-state-green.mjs/json`，相同坏镜头返回现在总状态 blocked 且目标状态也为 blocked，1 次合成调用、0 外部调用、0 AV。新增共享额度用例确认两集为 complete/blocked，继续核对仍 1 次调用。原其他源散列不变，没有重复全套。

本项也已关闭。最终源码清单与稳定性证据使用 v2 文件；原 62 项通过未伪改绑定到后来的代码。

## 保留边界

本轮全部 reviewer 执行均为合成短片与原受控内存执行器。普通自然叙述的实际模型拆镜、镜头语言、人物动作理解及声音表演质量仍需真人试写/审阅；机械文本覆盖与来源校验不能证明这些质量。多尺寸/明暗/缩放/侧栏/重复中断的实际 Chrome 组合、OS 隔离恢复和原入口安全激活由主控留有效最终目标证据。P4 新输入生产资格及图像/视频/声音媒体生成未在本轮授权范围内补做。本报告不授权真实模型调用、推送或发布。

## 关键最终文件散列

| 文件 | SHA-256 |
|---|---|
| `src/production.mjs` | `bbf8903554225e824d8adf918b6ad3a8bbc6939bb1d8085f7ec1cc10b769d210` |
| `src/production-model.mjs` | `032e00ef13819077c629ac9553f58eede913bc87bce4e3dec27e238dd5d9f547` |
| `src/production-generation.mjs` | `3817d23aa7cdea7bf4962ef1daf3d7281a16225a3f211c1a2a6c5d8da6beeb78` |
| `src/core.mjs` | `fe2a0d0fc9a0b9ab0241c6c01e892f2a08111bfb350553849951cc4f262cfe7d` |
| `src/creation-coordinator.mjs` | `9adb5390530237c3aca8a48464ac7df2e97aae77f0f919db99875e63b8b24209` |
| `web/studio-production-generation.js` | `ef862562b898eff54abe4963f557c0f91532ced131709360a5d57b933a6ce0ac` |
| `web/studio.js` | `efb412637de9d68447daab43d575be0c9bbc221f96663956c511a989b658d84a` |
| `docs/evidence/p3c/native-entry.mjs` | `9bd5e62bc572bfc903eb567f91dfba1c30de1354623ed71e5af80aa544c0edbb` |
