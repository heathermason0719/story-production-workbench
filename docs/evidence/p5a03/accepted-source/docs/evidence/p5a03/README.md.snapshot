# P5a-03 真实三模态工程组合证据

权威语义见[domain](../../domain.md#p5a-03-已核验媒体复用与主控连续操作)、[architecture](../../architecture.md#p5a-03-来源证据与受限主控接缝)、[delivery](../../delivery.md#p5a-03-真实三模态组合与-alpha-engineering-ready-收口)。当前状态仅见[CURRENT](../../CURRENT.md)。不改写[P4b-03原资格](../p4b03/final-real-qualification.json)、[P4a-09原材料](../p4a09/real-material-acceptance.json)或P5a-01/02历史。

```sh
node --test tests/media-reuse.test.mjs tests/creator-tools.test.mjs tests/edit-history.test.mjs
node docs/evidence/p5a03/browser.mjs <私有来源配置.json>
node docs/evidence/p5a03/complete.mjs <同一私有配置.json>
node docs/evidence/p5a03/prepare-continue.mjs <同一私有配置.json>
npm run creator:tools -- <私有固定范围配置.json>
node docs/evidence/p5a03/seal.mjs <同一私有配置.json>
node docs/evidence/p5a03/common.mjs <同一私有配置.json> <新suffix>
node docs/evidence/p5a03/recover-pair.mjs <同一私有配置.json> <共同作品私有index文件名> <新suffix>
node docs/evidence/p5a03/verify.mjs <新公开结果目录> <已完成私有组合目录>
```

Node/Chrome/ffmpeg/ffprobe/sandbox-exec沿原固定本机环境，无新依赖。普通tests使用临时合成源包；真实浏览器/来源脚本只读明确指定已获准图片与两份原采用后备份，输出必须在新私有目录。配置键：`privateRoot`、`images`（明确两PNG文件）、`imageHashes`、`sources`。每个sources项是`{backup,backupManifestHash,qualification,qualificationHash,revisionId,kind,permission}`；kind为video/audio。配置owner-only，不接受浏览器路径、凭据或自动发现。原A含bKGD图片不改，明确导入获准兼容副本；B按原字节导入，三桌面文件另按原hash保全。源码/配置/旧证据绑定在最终验收摘要中。

browser建立两个隔离工程作品，以原真实图片、原Wan/Qwen准确用途及本机算法非人声cue连续看片；初始7秒静帧→5秒视频，另存后源帧15～105视频3秒→1.5秒主动静帧。Qwen源22932/22050Hz采样保持原台词/VoiceProfile；原WAV与八header字节修正的可播放派生均留源包。对白从0.5移到3.2秒，gain1→0.8；独立提示音0.4～0.9秒、源1000～5000/8000Hz、gain0.5，实际WebAudio RMS与video.currentTime可测。观看/另存/采用分别记录。真实截图、全采样、完整包仅在私有目录，公开结果只摘要/hash。

当前Codex直接实际读取固定上下文并提交局部结构化AV候选，保持原采用；两轮继续借同目标获授权后代创建新快照，固定其他源/相邻集，无内层模型调用。联调JSONL输入/输出保留私有原件。complete/prepare是工程预置和断言入口，不是要求创作者日常拼接脚本；日常使用稳定creator:tools与工作区。次数/输出额度、控制介入和旧授权阻断有行为/并发验证。common从本轮新工程备份建新共同根，两共同工程成员可从同一工作区选择两作品；图片局部返修/拒用/采用回退、成员甲另存/乙单独批准采用及对无关项目/视频/历史的逐表逐byte断言成立。

恢复以最终共同双作品完整包为准：禁原共同根、原P4源目录与图片根；完全断网Core和仅localhost权威宿主均在新目录恢复两项目、全部保留blob和源档案。localhost由独立Chrome实际看两作品、自然会话到期、受信宿主交付原成员新链接、保留未确认增益并分别另存。旧成员token/执行lease被禁用；unknown用明确合成本机控制故障验证不能重发，不冒充真实供应商unknown。Chrome在恢复宿主sandbox外，CSP保持self/blob、宿主只允许loopback。

验收器保存当前针对性、相关回归、全套、五项smoke、四项临时副本变异及直接P5a02浏览器/恢复的命令/退出码/断言、环境和目标hash；真实记录由私有组合摘要验算，缺任何真实输入/组合结果均不能Ready。适用风险包括schema18来源闭包、CAS/重放、DDL/接收/Revision/收据/事件回滚、主控额度/权限、异常素材和历史/跨作品默认修订。原P4锁/lease/执行器及sidecar不改，不机械重跑P0百轮/P1f/P2i。

开发失败全部保留，最终摘要列出接收字段/等待、探针基线/控制范围、恢复profile/凭据探针和策略区分等修复。真实恢复发现历史物理行排序不稳定、共同工作区发现跨项目无效修订下拉值回到旧版，均已修复并加定序/真实Chrome gate。源码和资料原件不靠改写历史PASS对齐新hash。治理只报告Markdown/供体快照检查范围；既有供体根.DS_Store差异仍单独列明。

工程身份与浏览器自动化确认不是真人体验或新的真实用户批准。原供应商资格仍依据原用户可信决定，复用新用途独立确认；不替代后续P2h。Alpha只覆盖有界本机操作，不做完整NLE、专业同步、字幕/口型、离线成片/后期交换、60集规模、远程认证、其他provider资格或新生成费用授权。结果索引由最终验收新目录提供，失败/旧目录不覆盖。
