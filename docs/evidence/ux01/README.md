# UX-01 进入作品并准确继续的工程证据

合同以 [delivery 的 UX-01a～e](../../delivery.md#ux-01-进入作品并准确继续)、[领域位置与概览合同](../../domain.md#ux-01-作品位置与概览合同)和[架构](../../architecture.md#ux-01-统一位置与只读总览)为准；当前完成状态只在 [CURRENT](../../CURRENT.md)维护。只读总览及原七页面导航复用同一 Core，没有新 schema、锁、lease、备份机制或真实执行器。

## 复现与执行范围

```sh
npm run evidence:ux01 -- <不存在的新结果目录>
node docs/evidence/ux01/browser.mjs <不存在的新截图与结果目录>
node docs/evidence/ux01/browser.mjs --initial-expiry <不存在的新结果目录>
node docs/evidence/ux01/browser.mjs --pending-expiry <不存在的新结果目录>
node docs/evidence/ux01/browser.mjs --story-reentry <不存在的新结果目录>
node docs/evidence/ux01/browser.mjs --interrupted-deeplink <不存在的新结果目录>
node docs/evidence/ux01/media.mjs <不存在的新结果目录>
```

Node v22.23.2、已有 Chrome 和原媒体 fixture 使用的本机工具；工作区只监听 127.0.0.1，Chrome 使用独立临时配置。外层沙箱禁止 loopback 监听时，同命令在允许该本机能力的宿主执行，失败记录保留。所有材料均为临时合成资料，不使用真实资产、账户凭据、模型或供应商调用。

统一验收器运行本包位置/HTTP 测试、直接工作区/草稿/会话/控制/候选/Codex 主控接口回归、五项既有核心 smoke、语法、实际 Chrome 原页面闭环、四种专项恢复路径和媒体操作。记录 TAP 用例数、命令、退出码、原始输出、环境及目标散列；每个浏览器结果和实现/历史证据保全也必须成立才报告 PASS。TAP 用例数与命名浏览器 gate 不是断言数。

本次修改面为只读查询和页面适配；没有存储、事务、锁、lease 或备份机制变更，故不机械重复旧 P0 百轮、P1f/P2i 组合或无关全套。smoke 明确选取项目隔离、命令幂等、不可变修订与决定历史、批准事件失败回滚、候选/预览/批准/采用分离五个既有行为用例；不是语法检查。

## 历史失败与接手查证

- [E02/E03 原页面复现](baseline-red-host-20261013/results.json)：跨页从连载误换第一部短片，复用页以成员名显示作品。原源码快照和旧截图保留在 `baseline-original-20261013/` 与原结果目录。
- [首次已到期加载的失败](initial-expiry-red-20261013-settled/results.json)：重新进入后未完成原故事页初始化；[原修复验证](initial-expiry-green-20261013/results.json)保留。
- [待确认草稿误禁用重新进入](pending-expiry-red-20261013/results.json)：故事控件锁定误及共享重入按钮；[原修复验证](pending-expiry-green-20261013-02/results.json)保留。实际代码将故事按钮计算限定到原页面区域，共享重入保持可用。
- [历史深链读取失败丢失定位](interrupted-deeplink-red-20261013/results.json)：作品初始化提前清掉准确对象/版本；[原修复验证](interrupted-deeplink-green-20261013/results.json)保留。实际代码在初始化时保留位置，重试仍按原对象/版本进入。
- 接手先保存 [原有目标与证据散列、Git 状态](takeover-intake-20261013/manifest.json)及 [已有 diff](takeover-intake-20261013/existing.diff)。[本轮首次到期复验](takeover-initial-expiry-host-20261013/results.json)、[原待确认重入复验](takeover-pending-expiry-host-20261013/results.json)、[原深链复验](takeover-deeplink-host-20261013/results.json)证实两项审查修复已在现场；[重入后真实故事操作](takeover-story-reentry-20261013/results.json)和[带准确写法的深链](takeover-direction-deeplink-20261013/results.json)进一步核查了按钮和写法。
- 新补查 [到期后尝试导航的失败](takeover-expired-navigation-red-20261013/results.json)：已受理但丢响应的草稿因会话拒绝清掉原请求，重入后形成新键并触发冲突。故事页现在阻断到期且有未确认输入/请求的离开尝试；草稿、版本、方向、组织与 Agent 待确认请求在网络/会话拒绝时保留原键，确定业务错误仍按原规则处理。[修复验证](takeover-expired-navigation-green-20261013/results.json)证明自然到期→尝试跨页→原成员重入→原键重试，只有一次草稿版本且正文保持。

历史失败结果不能改成 PASS 或覆盖；当前有效组合以新完整验收结果及其绑定源码为准。

## 验收边界

覆盖零 Episode 短片、连载局部、空作品、同名/不同权限、准确历史和写法、七路由/刷新/返回/重开、只读事实/unknown、原保存/分叉/人审/媒体/看片能力，以及自然到期、首次已到期加载和异常网络。浏览器截图覆盖 1280、1440、390 像素视口及原操作。

合成 Chrome 工程结果不关闭真人可理解性、长正文/长历史/密集媒体体验、P2h、完整 P5/P6 或其他供应商资格；UX-02～04未施工。状态与最终结果链接在 CURRENT 中维护，后续复验一律使用新目录。
