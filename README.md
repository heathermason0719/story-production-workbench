# 创作型生产工作台

面向两位个人创作者，目标是支撑30～60集项目从剧本创作到视觉生产：按集或合理批次推进，关键阶段由人采用、返修、分叉或继续。

本仓库提供供体源码审计、复现材料、设计文档，以及可本地运行的P0a身份/命令核心。尚无产品界面、应用安装包或生产服务。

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
```

示例在临时目录创建合成项目和集，重放同一命令，显示相同对象ID与仅两条持久事件，然后清理临时数据。程序接口是 [Core](src/core.mjs) 的 `execute` / `query`；本机CLI为 `node src/cli.mjs <受信存储根> command` 或 `query`，从stdin读取一个JSON请求。请求格式及阶段边界见 [P0a合同](docs/domain.md#p0a-本地身份与命令合同)，完整复现与局限见 [E13](docs/evidence/README.md#e13-p0a-身份与命令验收)。
