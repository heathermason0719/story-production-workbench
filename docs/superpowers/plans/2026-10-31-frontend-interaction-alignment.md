# 日常创作交互集中对齐计划

> 历史已实施计划。下文“后续施工授权”仅指当时包内收口，不授权新任务。正文保留供追溯；固定布局和原交互不作为当前前端设计依据。当前阶段、被替代要求及测试承接见 [delivery](../../delivery.md#前端指导校准与后续体验验收)。


状态：**用户已批准并实施；工程收口记录见[实施证据](../../evidence/u2/interaction-alignment-20261031/README.md)**。核对基线：`4d25a3308ba4346e87886ff4ae163d960a6f6e25`。后续施工授权允许本工作区修改与本地commit；原服务重启/发布、真实调用、分支/worktree仍另议。

目标：默认沿用外部参考成熟交互，迁回旧原型好用的回复工具，让现有能力可找、可用、出错后能处理并返回；只在真实合同缺口处补最小后端增量。沿同一 `/studio`、Core、讨论、Revision、制作与素材审阅，不重做UI或任务系统。技术沿现有原生JS/Node v22.23.2/SQLite；本计划不新增依赖。

设计依据：[现行功能地图](../../product-design.md#统一工作台功能接入地图)、[U施工路线](../../delivery.md#统一工作台-u-施工路线)、[实操对照](../../evidence/u2/interaction-20261031/README.md)、[真实后端及旧工具补测](../../evidence/u2/interaction-20261031/real-backend-followup.md)。不另写一套spec。下文保留批准时的施工目标与回归范围；实际接口、已运行命令和剩余未验项以实施证据为准。

## 已核实的实现边界

| 项目 | 现有实现与本轮取舍 |
|---|---|
| 复制与准确回复继续 | `studio-assistant.js:renderTranscript`只有存笔记/作依据；`prepareDiscussion`严格只接收instruction及文稿materials，没有回复引用字段。复制为前端；准确引用需要A组的讨论合同增量，不能用拼接输入框冒充 |
| 笔记落点 | `studio-notes.js:configure`仅目录选择回调更新说明，路径输入与kind切换不更新。`note-files.mjs:bind`决定总目录，`projectFolder/unique`决定项目目录与同名后缀。必须区分总目录、文件示例、保存回执中的实际文件 |
| 制作新选稿 | `studio-production.js:sourceDialog`直接用缓存`w.catalog.sources`，而`loadCatalog`可能安装方案。刷新选项只重新读`readProductionState`，不得借刷新替换buffer/已冻结来源 |
| 检查与容量 | `inspectProductionDraft`已有`sourceKey/start/end/shotKey`；`coverage.sources`已有shots/cues/requirements。上限是**每份来源三类各100**，不是全作品或全安排共100；无需新计数系统 |
| 已有手工拆镜 | 已有`splitProductionShot/mergeProductionShots`、`splitDialog`、移回原文区/恢复为镜头、就地画面/声音/需求编辑。拆分要求原文行边界，不能切一句对白；合并限同来源同场连续相邻镜头。没有参考那种任意行池多选加入已有镜头，本轮不新建 |
| 分集冲突 | 有`createEpisode/createDocument/organizeDocument`及连续片段选择，但一份来源的Episode归属仍来自Document；选择半篇不会自动赋予分集身份，也不能把同一Document在一次选稿Map里重复选成不同集。本轮不自动拆全文或迁移旧制作方案 |
| 素材往返 | `studio-media.js:mount`在同宿主同对象时提前return，未处理显式mode变化；已有`readMediaMaterials/readMediaBytes`、候选预览及`onReturn`准确回镜头底座。改导航与就地预览，不新增选用状态 |
| 短片名称 | “本片·分集大纲”不仅是前端字样，也在`creation-service.mjs`与`creation-sequence.mjs`新建名称中。本轮只纠正未来默认名称与可确认自动目标的显示，不批量改旧对象名/人工标题 |
| 三个旧界面 | 当前`/write`与相邻`story-workbench-prototype`（原默认4317）不同；后者三项回复工具已实操。当前`/write`只恢复自己的localStorage位置，尚无URL深链读取。历史右上角曾链接哪个交付版本仍未证实；不删入口、不虚称同一版本 |

## 共同约束与顺序

按A→B→C集中施工，每组只做相关红绿回归；三组完成后一次整体实际对照验收，不要求用户逐项验收。已按用户批准执行；下文原计划复选框保留批准时的测试拆法，不能替代实际结果；完成项、实现偏差与未验边界统一见实施证据。

- 保全原作品、不可变版本、准确来源、已开始请求输入/配置/原键、独立人审与授权。UI导航只保存成员/作品隔离的ID、范围和位置，不把正文加入布局localStorage。
- 讨论继续不自动发送；存笔记/作依据仍用现有动作，不再造一套“保存回复”。失败/unknown只核对原请求，改引用不能改写已准备请求。
- 不改供体/vendor；不照搬可变文件版本、临时WS运行状态、声音误分类、明文Key与失败后卡死。所有新提示先说明创作者能做什么，技术详情仍在日志。
- 合成资料、内存账号/执行器、本地PNG用于工程交互；无Key、账号缓存、联网目录读取和真实模型/媒体。当前原服务及用户数据不参与施工验收。

## A 日常操作与上下文

**改动位置**：`web/studio-assistant.js`（回复工具/引用选择/发送冻结）、`web/studio-notes.js`（落点显示）、`web/studio.js`（新建文案/成果返回）、`web/studio-creation.js`（完成态及安排入口）、必要样式`web/studio.css`；`src/discussion-service.mjs`、`src/discussion.mjs`（准确回复引用与备份校验）、`src/discussion-codex.mjs`（核真实prompt仍由snapshot传入）、`src/creation-service.mjs`、`src/creation-sequence.mjs`（未来短片默认名称）。`web/studio-production.js`的新选稿刷新与B共用一次改动。

**现有接口**：`readDiscussion/prepareDiscussion/startDiscussion/recoverDiscussion`，`notes:bind/notes:save`及capture，`previewCreationSource/transferCreationSource`，`readCreationPlan`、`readProductionState`、`readDocument`、`saveDraft/retainVersion`。不新增写稿或采用捷径。

**拟增的最小讨论合同**：`prepareDiscussion`可选`replyReference:{threadId,turnId}`，不传时保持旧请求和fingerprint原样。仅允许当前成员、同作品/branch/object、当前所续线程里已完成的先前回复；不扩大为跨线程/跨账号引用。服务从原表解析原文，不接客户端提供的回复正文/hash。新快照使用`discussion-snapshot/v2`，在原project/branch/object/materials外增加`replyReference:{threadId,turnId,textHash,text}`；旧v1继续原样读验。JSON原列可承载，不预建表或schema迁移。`publicTurn`加性返回已选引用；回读/备份从原回复核对全文与hash、先后顺序、所属线程/成员及完成态。引用文字计入现有262144字节输入总界限，超限说明取消引用或缩小其他材料，不静默截断。`promptFor`已序列化snapshot，核适配测试实际收到引用即可，不另做模型循环。

- [ ] **先红**：在`tests/discussion.test.mjs`用现有`fixture/finish`补准确旧回复引用；`tests/studio-assistant.test.mjs`补复制原Markdown、选引用不发送、取消、切作品/稿件/线程隔离、丢回执仍保留原引用。在`tests/studio-creation.test.mjs`补完成态不再进入生成确认。文案/笔记路径改动用最后的实际页面及磁盘比对验证，不写只检查字符串存在的测试。

```js
// 加入 tests/discussion.test.mjs，使用该文件已有helper；以下字段是本计划拟增合同。
test('reply reference freezes the exact completed predecessor', t => {
  const s=fixture(t), host=s.core.discussionHost();
  const first=host.prepare(s.request(),s.session);
  const text='保留Markdown原文\n\n**递出钥匙**，不是收回钥匙。';
  finish(host,s,first,text);
  const next=host.prepare(s.request({threadId:first.thread.threadId,
    expectedLastTurnId:first.turn.turnId,
    replyReference:{threadId:first.thread.threadId,turnId:first.turn.turnId}}),s.session);
  assert.equal(next.turn.snapshot.schema,'discussion-snapshot/v2');
  assert.equal(next.turn.snapshot.replyReference.text,text);
  assert.equal(next.turn.snapshot.replyReference.textHash,hash(text));
});
```

先运行该新增测试，预期当前代码以`DISCUSSION_INVALID_REQUEST`失败；再最小接通合同及UI。另补伪造其他成员/对象/线程、引用自己/未来/未完成轮次、错hash或换回复的损坏备份拒绝、旧v1备份和原键重试不变；不把原生缓存当引用权威。

- [ ] **接通动作**：完成回复旁显示“复制回复”“以此继续”；复制`turn.assistantText`全文（长文/代码/表格保留Markdown），失败说明可重试。“以此继续”只出现原回复预览与可取消引用标签，并聚焦现有输入，不发请求。发送时冻结引用；原请求待核对时不能替换。当前存笔记/作依据及选段动作保留。
- [ ] **落点与文字**：路径输入/选择目录/保存方式任一变化都更新总目录及项目文件示例；选项说明是否新建“工作台笔记”子目录、仍按项目分类。示例明确标“文件示例；同名会另编号”，不承诺预约下一文件名。保存成功显示回执实际`filePath`，与磁盘/Obsidian链接一致。若要求确认前保证具体同名后缀/既有项目目录名，需另补复用`note-files`规则的有界只读预览；当前`status`只有总目录，本计划不复制一套前端分配规则。名称改“首份文稿名称/文稿类型”，想法标必填；导入/新建/整理统一称呼。短片未来默认“本片·大纲”，连载沿集名，手工名字及旧事实保留。
- [ ] **来源与成果上下文**：每次打开制作新选稿先重新读目录，用epoch丢弃切作品后的迟到读取；失败保留原选择并可重试。目录更新不安装新方案、重建buffer或替换既有冻结Revision。`plan.delivery.phase==='complete'`时主动作“阅读本次成果”，有多个终点时列实际成果；另写/继续为明确次级动作，仅实际可执行范围才展示。成果页显示“返回本次安排”，携带`projectId/planId/planVersionId`及原范围；若安排已更新，明确正在看原成果对应安排/当前变化，不能悄悄改成另一个计划。

**拟增页面接缝**：`createStudioCreation`返回`openPlan({projectId,planId})`，只选择并展示该项目的原安排，读取后显示版本与范围，不启动；`createStudioAssistant`转接此方法。`openCreationResult`现有ref已含binding的planId/planVersionId，studio保存返回定位并走现有`go/guard`。跨作品/稿件导航后只复原该项目定位，不能清空未发送输入；不把安排ID作为已获生成授权。

- [ ] **转绿并审差异**：A命令通过；核未开始/进行中/失败/unknown/完成各主按钮，来源刷新后旧方案来源仍完全相同。引用合同增量同时补`docs/domain.md`、`docs/architecture.md`及对应`docs/delivery.md`验收说明，只有实施后再更新CURRENT。

## B 检查到处理

**改动位置**：`src/production-draft.mjs:classify/inspectProductionDraft`；`web/studio-production.js:sourceDialog/renderChecks/renderShots/splitDialog`；`web/studio.js`对准确原文阅读、现有编辑/组织入口和返回的接线。沿现有`previewProduction/inspectProduction/readProduction/reviseProduction`，保留保存守卫、请求CAS或Shot/AV事实；历史语法兼容所需的最小版本增量见实施证据。

**拟增页面接缝**：`createStudioProduction`接`onOpenSource({projectId,documentId,branchId,revisionId,start,end,returnTo})`，`returnTo`只存`handoffId/version/sourceKey/检查位置`；未保存提案仍用当前项目现有buffer，若页面已重载丢失则如实提示重选来源，不声称恢复了未保存提案。返回方法`focusChecks({projectId,handoffId,version,sourceKey})`使用现有`openSaved/canReplace`，dirty/pending不被覆盖。源码阅读用`editor.readNext`和准确Revision；**开始编辑是另一明确动作**，当前草稿/新留版与原冻结稿分开显示，不能把“定位旧原文”误跳到最新稿或覆盖新草稿。

- [ ] **先红**：在`tests/production-draft.test.mjs`补参考标题识别、负例和码点范围；在`tests/studio-production.test.mjs`补选稿目录迟到/失败保持buffer及检查返回定位。容量用三类独立101负例，100边界可过；素材需求按真实requirements计，不能只算镜头。跨集纠正不以删标题绕过。

```js
// 加入 tests/production-draft.test.mjs，使用该文件已有source/codes。
test('bracket episode headings remain headings with exact source ranges',()=>{
  for(const heading of ['【第1集】','【第一集】','第1集','第一集']){
    const text=heading+'\n第一场 内景·修钟铺 夜\n林晚：🌧️今晚就交给你。';
    const s=source(text,{episodeId:'episode-one',episodeNumber:1});
    const d=buildProductionDraft([s]);
    assert.ok(!d.shots.some(shot=>shot.description===heading));
    assert.equal(inspectProductionDraft([s],d).ok,true);
    const cue=d.shots.flatMap(shot=>shot.cues)[0];
    assert.equal(Array.from(text).slice(cue.start,cue.end).join(''),cue.text);
  }
});
```

当前预期`【第1集】`被当镜头导致第一条断言失败。补普通台词`林晚：他说“【第1集】”，并不是标题。`、叙述中提到第一集、CRLF、中文/阿拉伯集号、选中连续片段、无集归属、多集混在一稿等用例；标题解析只对完整行的语法生效。保留未选字节和所有原文码点位置，不先改写/归一化整份正文。

- [ ] **分流而非万能修复**：每条问题显示实际稿名/版本/分集或“不分集”、具体原因、原文引句与行位置。镜头/声音/身份问题用已有“定位并修改这一镜”或身份页；原文问题读准确旧稿；范围/容量问题直达预填的原选稿与片段控件，并在真正重建提案前沿`canReplace`确认。分集归属有已有分集/文稿时进原组织入口；缺少时说明先明确建集与分集稿、保存后重新选用。本轮无法自动把一篇四集稿变四份分集稿，必须明确这一限制与可走的人工入口，不能给一个点了仍无动作的“自动修复”。
- [ ] **处理与返回**：进入编辑/组织前保留原准确来源与检查定位，未保存方案不丢；回来明确“原方案仍基于旧版/已选新范围待重检查”。重检查读取当前提案的冻结来源，不自动追随head。另选新稿/新范围是明确重建，不暗中替换已保存方案或运行输入。检查结果失效时标记需重新检查。
- [ ] **容量可理解**：按每份来源显示“镜头105/100、声音51/100、素材需求X/100”，指出具体超限项与缩小范围/现有合并镜头入口。声音与素材需求不保证随合并减少；修改后以实际检查统计为准，不提高阈值。源码已有coverage，不加表或写回计数。
- [ ] **转绿并保全历史**：B命令通过。新解析用于当前检查，不重写旧Shot/AV/来源、旧检查收据或既有授权；旧标题误当镜头的历史方案可读，新检查诚实指出差异，新修改另留版本。加一份该历史方案回读负例，不能“重新读一下就自动修好”。

## C 就地制作与导航

**改动位置**：`web/studio-media.js:mount/renderPreparation/requirementCard/renderCandidates/previewCandidate`、`web/studio-media.css`；`web/studio.js`的`onOpenMaterials/onReturn`；`web/studio-production.js`已有拆/合/释放/恢复入口；`web/studio.html`旧入口文案、`web/writing.js`位置读取。后端媒体接口、选用/人审及生产状态保持原实现。

- [ ] **先复现再改**：真实挂载的media视图从review点`#media-back-prepare`，再点`#media-open-materials`，必须进入素材审阅并保持方案版本/需求。将此加入最后的联合浏览器脚本，施工初期先运行这条局部复现，当前应失败；不是验证helper与自身计算相同。

```js
// 使用 tests/browser-driver.mjs 的现有page；进入已有准确候选的素材页后执行。
await page.click('#media-back-prepare');
await page.click('#media-open-materials');
await page.wait("document.querySelector('#studio-media h1')?.textContent==='素材审阅'");
```

- [ ] **接通明确mode与返回**：修`mount`提前return及只在changed/新挂载时应用mode的问题；同一宿主显式review请求也要生效。`onOpenMaterials`携带当前准确planId/planRevisionId/requirementId，返回准备和`onReturn`沿原准确handoff/version/shotIds；同作品内返回保持场次、展开镜头和滚动。切换作品或版本后迟到读取/缩略不挂错；旧材料路由与从制作进入共用同一视图，不新增路由状态系统。
- [ ] **候选就在需求旁**：复用`readMediaMaterials`和`readMediaBytes`，图片候选卡直接缩略并显示“本次选用/批准/正式采用”原状态，需求旁有已有候选和查看入口。首轮只请求当前可见需求/候选，避免一次解码整片素材；沿现有previewEpoch和Object URL释放，返回/轮询不能反复丢选择或取消正在输入的意见。视频/声音保持已有预览播放器与播放动作，不宣称已有独立封面生成能力；无候选、不可读、加载失败、重试有就地状态。不建缩略图服务或第二缓存库。
- [ ] **把已有手工能力摆到问题旁**：选原文时显示其准确覆盖镜头；镜头展开保留原文/改编并列、声音与需求编辑及拆合按钮；已释放原文可恢复并有占用反馈。复用本页既有范围与shotKeys，不实现任意行池合并到任意镜头的新算法；原文多镜覆盖等非现有能力列待议，不能借布局改动悄悄加引擎。
- [ ] **旧入口保留且能解释**：先在合成数据上对`/write`的编辑/历史/比较/另写/人审/受控写作/核对入口逐项核同库等价性，仅记仍独有或不同的路径，不发真实模型。标“旧版写作间”，当前项目/稿件存在且可读时传准确project/object/direction/revision；`writing.js`显式读取并验证这些URL参数后才打开，不能只把参数加在href上。非法、已回收或无权目标说明原因并返回选择页，不能落到另一篇稿；保留未确认输入和已有localStorage回退。旧原型4317仅作为交互来源，不重启成新日常入口、不迁旧账号/缓存、不删除当前/write。
- [ ] **转绿**：C相关命令通过；取消/连点/同页往返/跨作品迟到读取/不可读字节均不改任务或人审事实。缩略仅是查看，不能触发生成或选用。

## 精确回归与一次整体验收

以下现有测试命令已核文件存在；批准计划时未运行；本次实际结果见实施证据。实施时先加上述新增用例并看见指定失败，再改最小代码并运行对应组。只修改普通控制器/样式无需`build:editor`；若实际触及`rich-editor.js/editor-format.js/document-files*.js`，才另执行现有`npm run build:editor`并交付bundle与LICENSE。不为本轮主动扩编辑器范围。

```sh
# A：讨论合同、原键/配置、回复工具、笔记与创作显示
node --test tests/discussion.test.mjs tests/discussion-service.test.mjs tests/discussion-codex.test.mjs tests/studio-assistant.test.mjs tests/studio-creation.test.mjs tests/creation-service.test.mjs tests/creation-continuity.test.mjs tests/notes.test.mjs tests/note-source.test.mjs tests/workspace-notes.test.mjs tests/writing-client.test.mjs
# B：解析/来源/人工制作及已有拆合守卫
node --test tests/production-draft.test.mjs tests/production-service.test.mjs tests/studio-production.test.mjs tests/production-generation.test.mjs tests/studio-production-generation.test.mjs
# C：导航、编辑保留、媒体视图与人审/准确素材读取
node --test tests/studio-state.test.mjs tests/studio-api.test.mjs tests/studio-editor.test.mjs tests/studio-media.test.mjs tests/studio-media-recovery.test.mjs tests/media-service.test.mjs tests/material-semantics.test.mjs tests/writing-client.test.mjs
# 三组稳定后一次语法与组合回归；不在每组重复全仓
npm run check
node --test --test-concurrency=2 tests/*.test.mjs
git diff --check
```

**只增加一个联合原页面验收器**：拟建`docs/evidence/u2/interaction-alignment-browser.mjs`，复用现有`ux-fixtures.mjs:syntheticRuntime`、`ui-actions.mjs`、`tests/browser-driver.mjs`及P3c/P4媒体fixture的真实Core/文件接收接缝；不要用`u2/browser.mjs`的`cachedConfiguration`，那会读原账号缓存。它是本包验收脚本，不是新工作流、持久体验入口或新mock产品。新增脚本实际完成后再登记AGENTS命令，运行物在短路径`tmp/u2/i31/`的新目录，避免Unix socket过长。

- [ ] 同一份“雨夜来信”合成故事，短片及两集变体实际走创建/必填与类型→编辑/留版→明确合成回复→复制/引用取消/发送→笔记切保存方式与手填目录→落盘及实际路径读回→本次创作完成/读稿/返回安排→新版本立即可选→本地整理→具体分集/标题/容量问题→实际进入相应处理入口并返回→重新检查→保存方案→本地PNG接收→候选缩略/查看/本次选用→prepare/review往返→返回准确原镜头。
- [ ] 对相关变化覆盖正常、取消、重复点击、慢/失败读取及重试、切作品/稿件返回、长回复、无候选/不可读候选；至少明暗主题和窄窗看过截图。程序点击真实DOM；文件选择合成文件可用既有driver，原生选择窗口/真人IME仍单独未验。
- [ ] 页面结果用原API、磁盘Markdown/PNG与只读Core/SQLite独立核对；只用HTTP制造的准备材料必须标明，不能记为对应UI动作成功。选用后独立批准/正式采用计数不变；不发真实模型、目录读取或付费请求。
- [ ] 原参考/旧版行为采用本调查已存实操证据逐项对应修后路径，报告每项“原行为→修后实操→必要差异理由→截图”。首轮参考mock只能证明当时布局，不能替代真实解析；不重跑已知且未改变的两套参考。原生confirm工具阻塞、转换/修复/下载成功链、真人质量继续未验；未触及者不阻独立修复交付。
- [ ] **回复引用恢复为本轮原定新增存储gate（历史标题兼容触发的P3c/P4补验见实施证据）**：扩既有`u2/recovery.mjs`显式接受联合结果`u2-interaction-browser/v1`，不伪标成旧脚本结果；联合脚本输出它所需的`sourceSha256/privateRun/works[projectId,branchId,objectId,format]`，每种形式实际2线程共3轮，至少一轮含准确旧回复引用。恢复仍使用原`restore.mjs/recovery-browser.mjs`，核全部事实/字节、引用原回复/hash与读回展示，在禁原库/私有配置/账号缓存的完全断网、仅localhost四场景继续人工编辑/人审，生成0。新增损坏负例同时在`discussion.test.mjs`做，不能仅重算封装hash就当引用合法。不重跑无关媒体或旧组合压力恢复。

下面两条现已实施并登记，实际本轮结果使用证据记录的新目录；示例目录当前不存在，执行时若已存在须另选新编号且两条路径对应同一轮成功结果：

```sh
node docs/evidence/u2/interaction-alignment-browser.mjs tmp/u2/i31/accept-01
node docs/evidence/u2/recovery.mjs tmp/u2/i31/accept-01/results.json tmp/u2/i31/restore-01
```

若最终变更实际触及生产写入/CAS/权限/素材选用事实，按AGENTS对应P3c/P4合同补受影响原页及恢复gate；不能以本计划“前端为主”豁免。否则不要扩成全P3/P4后端重验。最终关闭自建服务/浏览器，保留失败记录及源码散列；共享仅明确合成截图与摘要。`CURRENT`记录实际工程结果与未验边界；`product-design`只更新改变的体验，旧调查/历史PASS不改绑。原服务更新仍须当时具体授权，不作为计划最后的默认动作。

## 自审结论与预计边界

A覆盖回复工具、笔记、命名、选稿刷新、完成态与成果返回；B覆盖具体原因/准确位置/可走处理路径/返回复查/三类容量/常见标题；C覆盖制作导航、候选就地浏览、已有手工能力及旧入口。联合验收覆盖它们的连续使用、取消/重复/失败和切换；没有遗漏用户四个例子，也没有仅修这四个例子。

主体是现有页面、状态衔接和可读投影；确有后端增量的是**准确回复引用合同与恢复**、标题识别，以及未来短片默认名称。前者风险最高，A先完成；标题识别须保全历史方案，不能当普通文案。笔记确认前若升级为精确预约文件名、任意行池、整稿转分集、所有旧功能迁齐或真实模型资格，都超出本计划。采用A/B/C三组和一个最终体验gate即可，无新增计划系统、架构重构、供应商接入或多角色审计。
