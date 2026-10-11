# P5a-01 准确 EditPlan 与最小连续看片证据

复现：`npm run evidence:p5a01 -- <不存在的新结果目录>`。只使用临时合成资料及本机离线生成器，无新真实模型/媒体调用、材料外发或用户资产迁移。环境为固定Node v22.23.2、现有ffmpeg/ffprobe与macOS say、独立Chrome配置及sandbox-exec。验收不会覆盖任何旧文件。

[最终验收](acceptance/results.json)保存环境/工具hash、实现与合同/测试/脚本hash、所有命令、退出码、原始输出、断言统计、Chrome连续时间/独立声音轨迹、专项故障/升级/竞争、四组隔离恢复及五项临时副本变异。恢复先逐表/逐blob对比，禁原根和禁网络明确验证；仅localhost模式由隔离权威宿主提供原媒体，独立Chrome实际连续看片并留存新计划。旧会话拒绝，原P4接收、候选、来源和字节保全。原混合媒体/P2控制恢复单独作为相关回归，不扩大成无关历史压力矩阵。

[开发失败与修复](development.json)保留测试期待错误、合成图片引用缺字段、旧schema断言以及外层Chrome/隔离Chrome Unix socket阻断；开发原始日志保存在 `development/`，最终结果不能替代或覆盖。供体/历史证据保全和本地文档链接由[治理结果](governance.json)单独报告，已知供体.DS_Store差异不能表述为整套保全PASS。

接口合同见[domain](../../domain.md#p5a-01-准确-editplan-与连续看片合同)，技术实现见[architecture](../../architecture.md#p5a-01-编辑计划与连续播放器)，验收gate见[delivery](../../delivery.md#p5a-最小看片分包)。源码不变时仍须用新的结果路径复验；本包只关闭P5a-01，时间调整/会话重新进入和真实三模态/Alpha最终组合仍未验。
