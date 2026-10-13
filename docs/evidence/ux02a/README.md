# UX-02a 镜头与声音工作区验收

本包从正式UX-01提交`588e7f9`的干净工作树开始，依据[PROJECT](../../PROJECT.md)、[P3/P4/P5a与本包领域合同](../../domain.md#ux-02a-镜头与声音浏览合同)、[UX-02a-01～05](../../delivery.md#ux-02a-镜头与声音的创作者工作区)及用户已交付的《Alpha创作者工作台UX勘察与重设计规划》场景C/UX-02关系部分。参考其镜头/独立声音/原文/身份关系和按需工程信息，保留UX-01共同壳；没有复制静态示意素材或冻结原型配色。

## 复现

```sh
node --test tests/workspace-av-browse.test.mjs
node docs/evidence/ux02a/browser.mjs <不存在的新结果目录>
npm run evidence:ux02a -- <不存在的新结果目录>
python3 -B docs/evidence/verify.py
git diff --check
```

Node固定v22.23.2，既有Chrome、ffmpeg/ffprobe、macOS离线人声fixture；每次独立临时Chrome配置和合成数据库，不访问真实作品/浏览器配置/凭据或真实供应商。外层loopback权限拒绝需在允许本机宿主跑同一命令，失败不覆盖。新验收器运行本包测试、直接来源/AV/导航/工作区/媒体/看片/修订/控制/会话回归、五项既有核心smoke、源码/测试/脚本语法、本包真实Chrome及原UX-01四个重入/深链专项；只记录新结果，没有跳过被调用脚本内部gate。

验收结果中的TAP数是用例数，浏览器gate是命名行为场景，不当作逐次断言数。目标散列绑定源码、合同、测试与命令；同时核验运行前所有既有证据原字节。此修改面没有schema、事务、存储、锁、lease或备份算法变化，故未机械重复P0百轮/P1f/P2i或无关全套；来源、人审、故障与会话原行为按直接回归执行。

## 最终验收与真实界面

[完整独立验收](acceptance-20261013/results.json)为PASS：本包4项、直接相关108项、五项核心smoke均零失败/跳过，源码/测试/脚本语法通过；[Chrome闭环](acceptance-20261013/screenshots/results.json)19项命名gate通过，原UX-01四个会话/中断深链专项亦全部通过。实现/合同/测试/脚本及运行前全部既有证据在验收期间不变。治理检查本地Markdown文件链接通过；既有供体根`.DS_Store`的sha256/mtime差异仍单列，不能宣称完整供体保全PASS。

| 本包合同 | 当前可复核证据 |
|---|---|
| 阅读与声音关系 | Chrome shortSourceSoundReturnReloadReopen / serialLocalSourceSoundReturnReloadReopen / alternateSchemeNoMaterialGuess / authorityRestart；核心投影测试检查原全部shotIds及无关联音乐 |
| 来源与引用 | staleReferenceExactLookup / sameNameIdentity / actualUnicodeSelectionAndShotCreation / adjacentEpisodeBoundary；HTTP与投影检查准确旧Revision、重复文字不同范围及无权/错配拒绝 |
| 素材状态与入口 | imageCandidatePreviewExactReturn / videoPreviewExactReturn / historicalSchemePlaybackExactReturn / exactPlanPlaybackPreparation / missingMaterialExactRequirementEntry；投影对照当前采用/待审/旧方案，合成缺失字节故障仍显示原候选且readable=false |
| 保存、权限及事实保全 | browseAndLinksDoNotWrite / unconfirmedReloadGuardSameRequestAndNoAdoption / existingIndependentReviewAndAdoption / readOnlyCanBrowseCannotEdit；原会话重入、CAS/幂等/回滚及采用分离直接回归 |
| 界面与定位 | keyboardAndResponsiveViews / invalidShotNoFallback，以及实际来源/返回/刷新重開；语法只作为语法证据，117项行为用例与Chrome场景另计 |

真实Chrome截图均为隔离合成作品，未使用原型示意画面：

- [短片1440宽工作区](acceptance-20261013/screenshots/short-workspace-1440.png)、[1280宽](acceptance-20261013/screenshots/short-workspace-1280.png)、[390宽](acceptance-20261013/screenshots/short-workspace-390.png)。
- [连载局部所选镜头](acceptance-20261013/screenshots/serial-selected-shot.png)、[准确重复台词原文定位](acceptance-20261013/screenshots/serial-exact-source.png)。
- [连载素材状态](acceptance-20261013/screenshots/serial-material-status.png)、[未确认请求恢复后同键保存](acceptance-20261013/screenshots/unconfirmed-retried-scheme.png)。

## 交付与UX-02b接缝

`/av`现在先显示明确方案/版本、镜头列表、所选详情和独立声音。重复台词按来源范围区分；跨镜头环境声保留两镜关系，音乐可不归属镜头。同名人物/方案按身份区分，准确旧造型和声音正文可回查；剧本来源高亮并可进故事页，再准确返回镜头。素材按准确需求关联原生成/本地接收/复用事实；当前采用、待审、缺失、过时输入及旧方案素材分别展示。原图片/视频/声音预览、人审、局部返修和准确看片计划/准备保持可达；原显式方案编辑及分开人审继续使用既有Core。

`workspace-av-browse`提供准确方案Revision、requirementId、目标、medium、素材Revision/来源、原决定与可读/过时状态，可供UX-02b组织同目标候选比较。UX-02b仍需实施统一比较、可读确认和完整审阅体验；本包仅导航到原人审，未替代其可信动作，没有批量采用、新Agent任务中心或时间线重构。

## 开发失败与修复

- [loopback沙箱拒绝](browser-development-02/results.json)：本机服务listen EPERM；后续相同脚本在宿主运行，产品权限和gate不变。
- [来源返回失败](browser-development-host-03/results.json)：清除对象的通用导航链接仍带记忆中的原文范围，导致孤立定位参数；共享href显式清目标时清除目标附属字段。[后续来源返回、刷新及关闭重开](browser-development-host-04/results.json)均已成立。
- [Unicode fixture失败](browser-development-host-04/results.json)：新合成剧本未把当前head列入父来源，被原Core拒绝；只修fixture，原来源验证不放宽。
- [键盘探针失败](browser-development-host-05/results.json)：CDP Enter缺原生虚拟键码，未触发Chrome按钮默认行为；补真实Enter事件参数，没有添加产品键盘特例。
- [Chrome导航观察中断](browser-development-host-06/results.json)：切页瞬间执行上下文销毁；仅观察等待对已知导航过渡重试，不重发任何写操作或降低行为断言。[开发闭环](browser-development-host-07/results.json)全部19项命名场景通过，保留旧结果。

初期fixture的姓名字段和人审helper调用错误在实现期修正，未修改产品合同；首个启动前失败目录没有页面证据，不作为产品故障。全部后续结果使用新目录。

## 已知局限

只有合成小范围工程可操作性，没有两位实际创作者的可理解性、密集长篇性能或最终UI定稿证据。查询由现有多个读取构成，不宣称事务快照；当前素材可读检查复用原解码，规模性能未测。AV没有权威自动草稿：未确认文字/表单/原请求仅绑定成员、作品、方案版本和CAS基线在同来源本标签暂存，刷新须离开确认；关闭标签、原服务地址改变或清除浏览器数据前必须保存/自行保留。暂存不进作品备份、不签发权限。现有关闭后已保存内容、原媒体字节/采用与服务重开能力保持。没有真实供应商调用、真实资产修改或Git历史操作；只停在UX-02a。
