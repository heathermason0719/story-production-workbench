# P4b-01 视频最小生产纵向链

本目录只验证合成视频工程，不构成真实视频 provider 资格、人声/非人声素材生产、EditPlan、完整看片器或 Alpha 就绪。原 P4a/P4a-09 历史结果保持原样；真实图片验收仍以其独立补验为准。

## 复现

在仓库根使用 Node v22.23.2、已有 ffmpeg/ffprobe（本轮9.0.1）、Chrome及macOS sandbox-exec：

```sh
node --test tests/video*.test.mjs tests/workspace-videos.test.mjs
node docs/evidence/p4b01/browser.mjs <新的截图目录>
node docs/evidence/p4b01/demo.mjs
npm run evidence:p4b01 -- <新的结果目录>
```

验收器拒绝已存在的结果目录；完整命令、退出码、输出、环境、计数和实现/测试/合同散列保存在该目录的 results.json，截图在 screens/。需允许启动 Chrome 与操作系统隔离器的宿主环境；不跳过隔离 gate，也不为沙箱嵌套限制修改产品。例行运行只读供体、不发送材料、不触发真实生成服务，不更新历史结果。

## Gate 与证据

- 准确需求：零Episode及连载局部、已采用方案/Shot、冻结材料/配置/授权；改名和新head不漂移，错误范围、旧依赖和越权拒绝。
- 字节：实际移动画面 H.264/yuv420p、单无声CFR轨 MP4。ffprobe元数据与ffmpeg全帧解码双校验；伪头、PNG、空流、截断、损坏包、超界、音频或不支持格式拒绝，保存原字节与hash/时长/尺寸/流信息。
- 执行：沿原 Run/WorkItem/Attempt/ProductionAuthorization。双worker、八进程接收重放、受理后SIGKILL、同一授权确认失败重试与cap耗尽、unknown占额不重发、取消和晚到保全。
- 候选：真实Chrome播放两种作品，首尾帧像素不同；局部重做形成第二候选，预览/拒用/批准/采用各自独立，旧采用历史及无关镜头保全。旧权限、伪造授权和工具冒充人审拒绝。
- 持久化：v14四进程首次升级、双写者CAS、DDL/批次/落盘/候选/收据/事件故障；两种作品同时保存原生成图片、本地图片和视频，在禁原根全禁网络、禁原根仅localhost四种场景恢复47表/全部blob并继续视频及人审。
- 回归：本包、直接相关P2/P3/图片、当前全套行为、五项既有核心smoke、逐文件语法、原两种图片浏览器路径、本地图片恢复与P2f恢复。六项临时副本变异覆盖依赖、散列/元数据、来源、几何、候选入口、备份闭包。没有改旧锁/sidecar算法，不重跑无关P0百轮/P1f/P2i历史组合。

smoke精确pattern及命令保存于结果，覆盖身份/项目隔离、命令幂等、不可变内容/人审历史、批准事件事务回滚、候选/预览/批准/采用分离。`check`仅语法，不称lint/build。测试计数断言只统计已埋点assert，不能充当全部断言数。

首次统一验收 `acceptance/results.json` 的316项行为、六项变异及所有隔离恢复通过，但视频浏览器发现确认弹窗后的候选刷新与确认刷新交叠，可能恢复旧勾选并误选另一镜头。已消除打开弹窗时不必要的刷新，浏览器用慢媒体读取验证开弹窗不触发刷新、委派/授权/执行前后所选准确目标不变及无关镜头候选数不变；失败结果保留，随后 `acceptance-final/` 中局部选择已通过，但UI采样只等待 seeked，偶发早于帧呈现；这是验收采样限制，未据此改产品。改为 requestVideoFrameCallback 等实际呈现后读取canvas首末像素，最终目标另验收至 `acceptance-20261008/`。

开发期失败及宿主复验保留在本目录：red-target 为实现前缺命令；development-suite 为嵌套隔离受限；首次恢复fixture存在跨模态旧覆盖基线，修正独立目标的合成覆盖后恢复通过。没有将临时环境异常当成交付物故障。最终验收结果由索引及CURRENT指向，不用开发期日志替代最终记录。
