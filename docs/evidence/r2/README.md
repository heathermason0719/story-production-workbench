# R2 素材语义与有限装配切片

本切片只兑现 AR-02a / AR-03 的 MAT-01～05，不宣称完整AR重构或制作新资格完成。[工程结果与源码绑定](engineering/results.json)包含共享读模型、隔离新增来源、固定装配失败关闭、直接回归、原页面与四组独立恢复的证据。全部为合成作品、fake媒体和独立浏览器；真实调用与原作品访问为0。

| 领域所有者 | 声明端口 | 原事实/字节责任 |
|---|---|---|
| `media.mjs` 图片 | `imageMaterialSource` / `imageProductionPort` | image_targets、media_receipts、准确生成候选、PNG |
| `video.mjs` 视频 | `videoMaterialSource` / `videoProductionPort` | video_targets、video_receipts、准确生成候选、MP4 |
| `audio.mjs` 声音 | `audioMaterialSource` / `audioProductionPort` | audio_targets、audio_receipts、准确生成候选、原/派生WAV |
| `local-images.mjs` 本地图片 | `localImageMaterialSource` / `localImageRevisionPort` | 本地准确目标/接收、成员来源及PNG |
| `local-audio.mjs` 本地声音 | `localAudioMaterialSource` / `localAudioRevisionPort` | 本地准确Cue/接收、成员来源及音频 |
| `media-reuse.mjs` 复用 | `reusedMaterialSource` / `reuseRevisionPort` | 原封存来源、准确新用途、源包闭包及原媒体字节 |

`material-source.mjs` 仅共享收据匹配和状态机制；每个领域声明自己的schema、表、读取与字节校验。`material-sources.mjs` 固定装配六种已支持来源，`material-reader.mjs` 组合准确版本、当前head/Selection、审阅、可读性、旧方案及实际EditPlan用途，不含页面路径/中文标签，也不授予生成权限。任务选用的读取端口明确为尚未支持，不能从存在/未人审推断执行资格；后续媒体授权新模式仍由P4/P5接入。

AV、素材审阅、导航和EditPlan目录已迁移，不再各自枚举来源或按schema重判归属。EditPlan写入/人审与备份继续在原事务/独立领域闭包中重验；共享读取不是备份oracle。`media-dispatch.mjs` 固定三种生成媒体分派，图片域只保留旧导出兼容名，不再解释声音/视频。`revision-guards.mjs` 固定原六类校验顺序，普通修订、草稿留版、导入、Agent成功及冲突、人审均保留其领域守卫。

隔离新增来源试验只加 `tests/synthetic-material-source.mjs` 的所属领域策略和可信组合：比较、AV、导航、原字节读取和EditPlan目录均能理解，通用消费者无新增分支；正式schema不增加演示类型。新来源typed守卫也只加领域与固定组合。缺装/重复/未知medium、错字节、无收据、丢guard均失败关闭。普通文字的unknown/late仍是合法文字事实，只有无媒体目标却提交媒体字节才拒绝。

[短片素材比较](engineering/short-materials.png)、[连载视频与复用](engineering/serial-video-reuse.png)、[连载实际看片](engineering/serial-playback.png)均在原URL；原`/studio`也实际读取相同导航。页面覆盖双形态三模态比较/重开、独立重批与采用、准确返回、单目标fake局部重做；看片核真实视频时间和独立合成声音并重开。没有新体验端口、启动器或持久服务。

本轮源改动分为109项相关稳定点与后续74项typed冲突收尾，另有5项核心smoke；套件重叠不相加。后续收尾先复现旧本地素材Agent冲突可绕过类型检查的问题，再让候选成功/冲突共用同一typed装配；原普通文本候选仍通过。来源读取保留合法历史JSON的空白格式，不将规范化表示误当作原Revision字节。四组禁原根/禁账号缓存/完全断网或仅localhost恢复先核全部事实与原字节，再核共享读结果和人工审阅；恢复不生成。

父线程同时实施创作计划，浏览器/恢复报告另列当时变化的无关studio文件。R2目标及直接依赖保持稳定，不能把本结果外推成整阶段最终源码的稳定组合结论；父线程收口仍需按阶段合同汇合。失败日志保留在忽略的 `tmp/u2/r2/`，未覆写：早期fixture对象ID和SQLite对象原型比较错误已修正，旧P5脚本缺少当前明确作品选择，改由本切片准确URL脚本验证。旧定时到期专项不适用于持续会话，本切片没有删改历史验收器或把它们宣布通过。

新增可运行命令（由父线程登记到AGENTS）：

```sh
node --test tests/material-semantics.test.mjs
node docs/evidence/r2/browser.mjs <tmp/u2/r2/内新结果目录>
node docs/evidence/r2/playback.mjs <tmp/u2/r2/内新结果目录>
node docs/evidence/r2/recovery.mjs <tmp/u2/r2/内新结果目录>
```

Chrome/localhost及sandbox-exec需既有宿主能力。脚本结束关闭自建宿主与Chrome；完整库、媒体、备份和日志留忽略目录，公开仅明确合成截图与结果。未改原schema/锁/lease，不重复旧P0百轮；完整阶段与真人质量保持各自gate。
