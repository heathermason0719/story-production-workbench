# 创作型生产工作台

面向两位个人创作者，目标是支撑30～60集项目从剧本创作到视觉生产：按集或合理批次推进，关键阶段由人采用、返修、分叉或继续。

本仓库提供供体源码审计、复现材料、设计文档，以及可本地运行的P0a/P0b/P0c/P0d身份、修订、创作者确认、文字导入和备份恢复核心，以及P1a创作文档/作者合同。尚无产品界面、应用安装包或生产服务。

## 使用入口

| 要了解什么 | 阅读 |
|---|---|
| 要造什么、服务谁、哪些不做 | [PROJECT](docs/PROJECT.md) |
| 现在做到哪里、哪些未验证、下一步是什么 | [CURRENT](docs/CURRENT.md) |
| 为什么选择这个方向与架构 | [DECISIONS](docs/DECISIONS.md) |
| Agent如何在本仓工作 | [AGENTS](AGENTS.md) |
| 旧能力去留与工程风险 | [供体审计](docs/audit.md) |
| 数据合同、技术边界、施工验收 | [领域](docs/domain.md)、[架构](docs/architecture.md)、[施工路线](docs/delivery.md) |
| 复查源码身份、测试和缺陷复现 | [审计证据索引](docs/evidence/README.md) |

阅读文档不需要安装依赖。在附有相邻 `workbench-source-lab` 供体目录的工作区，可用Python 3标准库检查源码保全与本地文档链接：

```sh
python3 -B docs/evidence/verify.py
```

供体验证的运行时和隔离步骤见证据索引；不要在供体原目录直接启动应用或运行安装脚本。

## 本地领域核心

使用Node v22.23.2（见 `.node-version`），无需安装第三方依赖：

```sh
npm test
node docs/evidence/p0a/demo.mjs
node docs/evidence/p0b/demo.mjs
node docs/evidence/p0c/demo.mjs
```

示例在临时目录创建合成项目和集，重放同一命令，显示相同对象ID与仅两条持久事件，然后清理临时数据。程序接口是 [Core](src/core.mjs) 的 `execute` / `query`；本机CLI为 `node src/cli.mjs <受信存储根> command` 或 `query`，从stdin读取一个JSON请求。请求格式及阶段边界见 [P0a合同](docs/domain.md#p0a-本地身份与命令合同)，完整复现与局限见 [E13](docs/evidence/README.md#e13-p0a-身份与命令验收)。

P0b提供不可变文字修订、分支、准确输入、批准/采用、锁定和回退。合成示例输出候选、采用历史、分支状态与事件，不调用AI，也不代表真人验收。完整复现入口为 `npm run evidence:p0b`；其终端集成测试需要Python 3标准库，详见 [E14](docs/evidence/README.md#e14-p0b-修订与创作者确认验收)。

创作者确认使用独立的 `node src/review-cli.mjs <存储根> <成员配置JSON> <成员UUID> <待确认命令JSON>`，从本机终端审阅准确内容并输入本次确认码。私有成员配置、命令格式和信任范围见 [P0b合同](docs/domain.md#p0b-本地修订与创作者确认合同)。普通JSON工具入口不能建立会话或签发批准；当前不提供媒体生成、联网认证或产品界面。

P0c支持旧JSON v1/围栏Markdown、A/B剧本和带显式文档/版本信息的writer文字。先用 `dryRunImport` 查询查看创建、复用、冲突和拒绝项，再以返回的planHash执行 `importLegacy`；原文和源到对象/修订的映射可查询，重复导入复用收据，导入不改变采用。示例在临时合成项目演示完整过程，`npm run evidence:p0c`可复现验收；请求结构及未覆盖类型见 [P0c合同](docs/domain.md#p0c-本地解析与导入合同)，证据见 [E15](docs/evidence/README.md#e15-p0c-解析导入与来源映射验收)。

P0d提供一致性备份、独立校验及新目录恢复。以Node v22.23.2运行：

```sh
node src/backup-cli.mjs create <存储根> <项目UUID> <不存在的备份目录>
node src/backup-cli.mjs verify <备份目录>
node src/backup-cli.mjs restore <备份目录> <不存在的新存储根>
```

目标父目录须已存在；恢复结果位于新根的 `<项目UUID>/`，不覆盖已有目录。备份保存全部保留事实和内容字节，恢复不需要原项目路径或网络。旧会话及批准令牌失效，重新使用人审入口需配置可信成员宿主。缺失/损坏、未知schema或未纳入的外部资源会拒绝完整备份；包未经加密或签名。详细范围、错误与凭据处理见 [P0d合同](docs/domain.md#p0d-一致性备份与新目录恢复合同)。`node docs/evidence/p0d/demo.mjs`与`npm run evidence:p0d`在macOS上复现禁原根/禁网络恢复；环境要求与证据见 [E16](docs/evidence/README.md#e16-p0d-一致性备份与离线恢复验收)。


P1a提供显式文档用途、作品归属、可选分集关联与独立顺序。短片可直接在Project下创建剧本文档，无需Episode；连载在同一核心上增加分集。普通命令/查询仍走Core或本机JSON CLI，`createDocument`等请求及查询格式见[P1a合同](docs/domain.md#p1a-创作文档与作者合同)。可信应用宿主可用`executeHumanRevision(command, sessionToken)`保存带成员身份的人工候选；会话由原受信OS成员宿主建立，普通JSON CLI不能自报human作者。保存不代表批准/采用。

`node docs/evidence/p1a/demo.mjs`演示零集短片和60集合成连载的同一修订/人审基础以及禁原根、禁网络恢复；`npm run evidence:p1a`运行相关验收，需macOS sandbox-exec。旧v1～v3对象升级不猜用途/顺序、不改旧作者；旧备份可原样恢复，新事实随v4备份保存。范围与结果见[E18](docs/evidence/README.md#e18-p1a-创作文档与作者合同)。
