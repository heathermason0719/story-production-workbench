# P5a-02 最小视听调整与可信连续操作证据

本目录只保存本包合成工程事实与失败，不覆盖[P5a-01](../p5a01/README.md)或其他历史。权威合同见[domain](../../domain.md#p5a-02-视听调整与可信重新进入合同)、[architecture](../../architecture.md#p5a-02-调整缓冲与成员重新进入)、[delivery](../../delivery.md#p5a-02-最小视听调整与可信连续操作)；状态只见[CURRENT](../../CURRENT.md)。

```sh
node --test tests/edit-adjust.test.mjs tests/edit-adjust-reliability.test.mjs tests/session-reentry.test.mjs
node docs/evidence/p5a02/browser.mjs [新的截图目录]
node docs/evidence/p5a02/demo.mjs
node docs/evidence/p5a02/terminal.mjs
npm run evidence:p5a02 -- <新结果目录>
```

需`.node-version`的Node v22.23.2及原ffmpeg/ffprobe、macOS say/Tingting、Chrome和sandbox-exec。验收器不触发真实供应商，不读真实项目/账户资料；新结果目录必需，results使用wx保存完整命令/退出码/stdout/stderr、行为计数、目标逐文件散列、工具可执行文件散列和历史证据完整性。check仍是语法。

实际工作区：初始两个视频及独立声音4秒；重排、裁为源帧2～7/1～7共2.75秒，1.25秒切镜；提示音源1000～5000/8000 Hz从0.25秒开始、0.75秒结束、gain=0.5，原人声gain=0；记录真实video.currentTime、Web Audio currentTime/渲染RMS和结束事件，比较调整前后的电平。另存、独立可信批准/采用、CAS冲突保全/显式另存、已确认关页/宿主重启继续、缺视频及play拒绝不回退有记录。未确认丢响应请求经整页重载同键重试；本机文件恢复核验原成员/项目/历史。零Episode/明确Episode都走同样Core。

到期提示另断言进入当前Chrome视口；到期为实际持久会话的真实壁钟截止：受信宿主仅缩短期限，浏览器主路径14秒、恢复路径12秒，Core/HTTP用有界短期限；不修改到期行、不伪造时钟。浏览器到期路径由受信验收宿主交付链接，另有实际workspace-cli+合成TTY的r序号/私有配置/只读/旧访问拒绝探针；链接在私有内存/管道内传递并从报告剔除。HTTP不能签发或指定成员/期限；一次性、期限/会员撤销/OS绑定/只读许可及原挑战不继承均有行为检查。生产默认30分钟会话/5分钟链接，上限不可放宽。

隔离恢复：双作品×完全断网/仅localhost，操作系统拒绝原根读，恢复前53表/23blob全等。恢复禁旧凭据；断网Core另存/人审，localhost隔离权威宿主供料，由独立Chrome实际看片、自然到期、重新进入并保留未确认增益调整另存。Chrome在宿主sandbox之外，宿主保持禁原根、网络仅loopback，页面CSP沿self/blob；不放宽规则以允许Chrome的私有Unix socket。

原EditPlan Core/异常素材/并发/升级及HTTP回归与原P5a-01完整浏览器/恢复重新运行；新增风险针对八新会话进程重放、两个不同调整CAS、session insert及Revision/收据/事件故障、本包六项临时副本变异。当前全套和基础身份隔离/不可变历史/事务幂等/保存批准采用分离五项既有smoke另报。SQLite锁/sidecar/lease/P4供应商未改，不机械重跑旧P0百轮/P1f/P2i或无关真实供应商。

[最终独立验收](acceptance-current/results.json)和截图由新结果目录保存；[开发记录](development.json)保留首次短期限丢失、默认历史选择及修复证据。[治理记录](governance.json)另核Markdown链接与既有供体.DS_Store差异，不将已知差异记为全保全通过。

本包只提供前台Chrome最小连续观看和显式调整，不做完整NLE、专业同步/混音、字幕/口型、离线成片渲染或后期交换。标签缓冲不是权威自动草稿，关标签/换浏览器/存储失效前应先保存或下载；服务重启新地址需打开新链接并显式导入下载文件。可信启动终端交付不证明远程身份。P5a-03真实已采用三模态最终组合与两作品/两成员工程汇合、真人长期评价仍单独待验。
