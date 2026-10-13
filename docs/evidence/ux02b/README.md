# UX-02b 统一候选比较与创作者审阅工程验收

本包依据[项目目标](../../PROJECT.md)、[准确需求与统一审阅合同](../../domain.md#ux-02b-准确需求与统一素材审阅合同)、[UX-02b-01～05](../../delivery.md#ux-02b-统一候选比较与创作者审阅)，以及已交付《Alpha创作者工作台UX勘察与重设计规划》场景D/F施工。从`ccd09080d4b8ca2829547fa62651366dd5dd3953`的干净主仓开始，无供体、真实作品、媒体或Git历史操作。

## 最终结果与实际Chrome截图

**UX-02b-01～05工程PASS**。[完整独立验收](acceptance-20261013-01/results.json)：3项本包、157项直接相关回归、五项既有核心smoke全部0失败/跳过，源码/新脚本语法通过。Node v22.23.2，macOS Darwin 24.6.0/x64，原独立Chrome/本机媒体工具；219份实现/合同/测试/脚本目标及2527份既有证据在运行中hash不变。该运行期间通过结论不涵盖其后更新的CURRENT与本证据索引；最终核验按当前目标再对照原散列。

[收口逐项复核](final-audit.json)证明当前219份绑定目标仍与验收一致、全部历史原始证据保全；只有全局/本包两个可维护索引按职责更新。16张实际PNG截图的hash/尺寸、19个必需Chrome gate及12项交付要求对应证据在同一复核中列明。[文档收口治理](governance-final.json)仍将有效本地链接与已知供体历史差异分别报告。

[本包真实Chrome结果](acceptance-20261013-01/screenshots/results.json)19项命名闭环全通过：双形态局部多来源/同名候选/准确原字节媒体预览；浏览无写入、旧方案与双候选重开；原镜头+声音经前进返回仍定位；零关联声音需求阅读；错误比较不替换；准确原接收及上游方案返回；所选原目标新一次mock返修、无关作品/目标/采用不动；拒用重批、两成员独立审阅与旧候选采用；旧快照竞争保留原因；已受理确认丢响应/刷新/原命令单次落账；未确认意见/失联、不同位置回到原意见；不可读素材不替代；只读；1280/1440/390和键盘；宿主重启准确比较；自然到期与原成员重入保留意见。源目标在该运行中未变。

原[UX-02a完整Chrome](acceptance-20261013-01/ux02a/results.json)19项、[UX-01媒体](acceptance-20261013-01/media/results.json)10项，以及[首次到期](acceptance-20261013-01/initial-expiry/results.json)、[待确认到期](acceptance-20261013-01/pending-expiry/results.json)、[故事重入](acceptance-20261013-01/story-reentry/results.json)、[中断深链](acceptance-20261013-01/interrupted-deeplink/results.json)全部通过，各自原gate未跳过。原人审/媒体/看片路径通过直接行为及Chrome回归成立。

| 实际界面 | 截图 |
|---|---|
| 短片 / 连载局部，当前和旧方案、多目标独立采用 | [短片图片比较](acceptance-20261013-01/screenshots/short-image-comparison.png)、[连载局部图片比较](acceptance-20261013-01/screenshots/serial-image-comparison.png) |
| 生成视频与获授权复用，实际播放 | [短片视频复用](acceptance-20261013-01/screenshots/short-video-reuse.png)、[连载视频复用](acceptance-20261013-01/screenshots/serial-video-reuse.png) |
| 独立声音需求及实际试听 | [跨镜头声音](acceptance-20261013-01/screenshots/short-independent-audio.png)、[未关联镜头的独立音乐需求](acceptance-20261013-01/screenshots/standalone-sound-need.png) |
| 可读可信人审，两个独立成员 | [批准摘要](acceptance-20261013-01/screenshots/creator-readable-approval.png)、[第二成员采用摘要](acceptance-20261013-01/screenshots/second-member-adoption.png)；本次确认码遮蔽 |
| 单目标返修、失联与异常字节 | [所选目标mock新尝试](acceptance-20261013-01/screenshots/selected-target-local-retry.png)、[丢响应核对](acceptance-20261013-01/screenshots/lost-confirmation-reconciled.png)、[不可读准确候选](acceptance-20261013-01/screenshots/unreadable-exact-candidate.png) |
| 视口和自然会话到期 | [1280](acceptance-20261013-01/screenshots/comparison-1280.png)、[1440](acceptance-20261013-01/screenshots/comparison-1440.png)、[390](acceptance-20261013-01/screenshots/comparison-390.png)、[实际到期保留意见](acceptance-20261013-01/screenshots/natural-expiry-notes.png) |

治理本地961条Markdown文件链接通过；全供体保全保持false，只有已知根`.DS_Store`的sha256/mtime差异。本轮不改供体或历史基线。工程PASS关闭本包，不等于真人使用、密集长篇素材性能或新provider资格。

## 行为与唯一事实

[/materials](../../../web/materials.html)按明确作品、受信工作线、方案身份及准确版本、需求ID、目标类型/身份和medium聚合。生成、本地接收和获授权复用候选有独立对象与Revision；重复名称或相同字节不合并。当前采用、批准未采用、待审、拒用、旧方案和不可读取分别标注；旧方案不计入所看冻结需求的当前成果。两个比较槽只保存位置，不移动Core.preview。实际PNG/MP4/WAV沿原字节/codec和同源Blob查看，无新生成服务。

人审摘要说明作品/成员/所看准确素材、来源与许可、当前采用、旧输入及后果，完整可信快照可展开。批准、拒用和采用仍经原review/confirm，expectedSelection、锁定/来源/再次批准和显式retain守卫保持。多个目标各有Selection，不能伪造“该需求唯一采用”；既有EditPlan仍引用原准确Revision。失联保存原意图与commandId，不保存挑战码/批准凭据；只读核对原事件和本成员决定，已经落账不重复，未落账需重新看过及独立确认。

局部返修进入原准确接收/复用/固定mock目标，单目标的新尝试重新核委派和授权；上游台词/身份/方案变化进入原准确方案的新修订与冻结目标流程。返修意见只是审阅原因/本机备忘，不冒充供应商参数。位置保留准确方案、需求、候选A/B及原镜头/声音；未确认意见/原请求按成员/作品/准确位置暂存，同标签刷新恢复，不同位置给出回到原意见的入口。连接读取失败保留最后观察并禁人审，恢复成功后才继续。

## 验证与复现

```sh
node --test tests/workspace-materials.test.mjs
node docs/evidence/ux02b/browser.mjs <新截图与结果目录>
npm run evidence:ux02b -- <新结果目录>
python3 -B docs/evidence/verify.py
```

必须使用固定Node v22.23.2、已有Chrome、本机ffmpeg/ffprobe和系统离线声音工具。仅临时合成作品、合成复用来源包与独立Chrome配置；外层沙箱禁本机loopback时，在允许的宿主运行同一命令，不删gate或改产品。

[完整验收器](verify.mjs)保存本包、直接修订/媒体接收/候选/人审/采用/看片/导航/会话/控制回归、五项既有smoke、语法、本包真实Chrome、原UX-02a完整Chrome、原UX-01媒体与四个会话/深链专项。结果分别保存命令/原stdout/stderr、环境与目标/旧证据hash。没有schema/存储事务/锁/lease/备份/provider或播放器时钟变化，因此不机械运行旧P0百轮/P1f/P2i或不相关全套；本包CAS定序、丢响应和实际到期与相关原故障回归对应人审接缝风险。验收必须新目录，不覆盖历史。

最终验收状态及当前结果入口见[CURRENT](../../CURRENT.md)；各次结果的PASS只对其记录的源码/脚本目标成立，不拿开发绿结果替代最终组合。

## 开发失败与修复保全

| 原记录 | 发现与处理 |
|---|---|
| [针对性红1](targeted-red-01.txt) | 合成生成回执没有objectId，测试fixture显式带回被冻结目标的ID；不是放宽Core对象检查 |
| [针对性红2](targeted-red-02.txt) | 原本地接收按冻结需求唯一登记，重复建立被正确拒绝；改用另一生成批次验证真实独立目标，不扩领域模型 |
| [环境红3](targeted-environment-03.txt)、[宿主绿4](targeted-host-04.txt) | loopback被外层沙箱拒绝；相同测试在宿主通过，产品监听边界保持127.0.0.1 |
| [Chrome 01](browser-host-01/results.json) | 初始验收器在模块加载前读取空DOM；修正有界等待 |
| [Chrome 02](browser-host-02/results.json) | 当前需求与历史独立采用混算影响；界面分开说明，已采用本版本也不再写“替换自身” |
| [Chrome 03](browser-host-03/results.json) | 无用户手势调用play被Chrome正确拒绝；验收使用真实点击，无autoplay开关 |
| [Chrome 04](browser-host-04/results.json) | 返回后返修details重新关闭，验收点击隐藏链接；先展开原入口 |
| [Chrome 05](browser-host-05/results.json) | 原合成视频回执同样没有objectId，验收从准确Revision解析，不选最新目标 |
| [Chrome 06](browser-host-06/results.json) | 旧媒体页生产完成后需要显式刷新；验收等待原后台候选并点击刷新，未施工任务中心或轮询改造 |
| [Chrome 07](browser-host-07/results.json) | 冲突请求核对结束尚未返回就点击清除，浏览器因保留意见阻止离开；修正验收定序；窄候选标题被badge挤成竖排，修正换行 |
| [Chrome 开发绿08](browser-host-08/results.json) | 15项开发闭环通过；仍保留其原目标hash，后续增加错误比较/独立声音/原位置回返/读取失败与不同位置意见保护 |
| [Chrome 开发绿09](browser-host-09/results.json) | 扩展19项全通过；补拒绝以已落账请求标识再签发另一成员决定、读取失败禁人审，以及不同位置意见显式恢复入口；完整组合以其后独立验收为准 |

## 边界与后续接缝

这是本机、小范围、合成媒体工程验收；两独立工程成员不代表两位真人可理解性/质量或长期使用。P2h、密集素材与长篇容量仍需真人及目标设备证据。sessionStorage和下载备忘不是权威草稿、备份或跨设备/关闭标签恢复；离开原服务地址前应保存或下载。未关联任何镜头的Cue需求可浏览，原P4媒体接收/生产仍需准确镜头时间锚点。

没有真实供应商调用、模型费用、材料外发、真实资产改写、新schema、第二候选数据库或自动采用。局部生产保持原本机mock；自由提示、批量人审/采用、UX-03任务中心和UX-04播放器改造不在本包。已有EditPlan和正式/旧基线看片路径保持原合同，未来改造仍须核原素材和时间关系。

治理校验的已知供体根`.DS_Store`相对历史基线hash/mtime差异按原P5a/UX-01记录保留；本轮不修改供体、旧日志或历史结论，不据本地链接通过宣称全供体保全PASS。
