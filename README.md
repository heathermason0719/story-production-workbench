# 创作型生产工作台

面向两位个人创作者，目标是支撑30～60集项目从剧本创作到视觉生产：按集或合理批次推进，关键阶段由人采用、返修、分叉或继续。

本仓库提供供体源码审计、设计文档、P0/P1a本地领域核心，以及单人成员浏览器创作工作区（P1b/P1c）。可打开已有文档、保存人工候选、比较准确修订、分别批准/采用并重开继续。尚无完整编剧工作台、安装包或生产服务。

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

### 打开最小创作工作区

使用Node v22.23.2，在仓库根运行 `npm run workspace:demo`，将终端给出的本机会话地址打开到浏览器。它只在系统临时目录建立合成短片和连载样例，不读取真实资产；停止服务后合成数据保留，可用输出的数据根和私有配置再次启动。选择作品与文档，编辑后点“保存为新候选”；左右选择明确修订查看差异，再分别点“审阅并批准”“审阅并采用”，核对正文及修订并输入各自确认码。保存、批准和采用互不代替。

作品目录按资料、意图、设定、大纲、剧本展示，可按名称、用途或文档ID定位。已有分集显示正式顺序和关联剧本，可将指定集移动到空闲位置，或在文档中修改用途/归属；不自动挪动其他集。点击“连续阅读正式剧本”按明确采用修订阅读，未采用部分显示缺口，多剧本保持独立方案。每段可返回文档编辑、比较和明确采用；再次读取后更新阅读快照。零分集短片共用此入口，无需建立分集。详见[P1c合同](docs/domain.md#p1c-作品组织与连续阅读)，复验为 `npm run evidence:p1c`。

已有作品的入口为：

```sh
npm run workspace -- <受信数据根> <私有工作区配置.json>
```

私有配置由当前OS用户拥有、权限为0600且不是符号链接，放在项目导出之外。格式如下（替换为本项目已有的稳定UUID与实际OS UID，不把该私有文件提交Git）：

```json
{
  "actorId": "成员UUID",
  "projects": [{
    "projectId": "已有作品UUID",
    "branchId": "已有工作线UUID",
    "members": [{"actorId": "成员UUID", "name": "创作者", "uid": 501}]
  }]
}
```

宿主固定当前成员和每作品的工作线，不在浏览器中接受任意作者名字。只监听127.0.0.1；启动地址含本机会话密钥，仅交给该成员，页面连接后从地址栏移除。关闭页面后可重新打开原作品地址读取数据库事实；重启服务则使用新启动地址。未保存编辑只在页面内存，离开时提示，异常退出后不恢复草稿；先保存才能保留。成员会话30分钟过期，届时页面明确拒绝保存/决定，需先复制未保存文字并重启本机宿主。此最小实现不包含会话续期、分叉/合并、解锁、保留过时输入审批或双人冲突处理UI。

完整接口、权限和未决交互见[P1b合同](docs/domain.md#p1b-单人最小创作闭环)。复现使用 `npm run evidence:p1b`，需要本机Chrome及macOS sandbox-exec；证据见[E19](docs/evidence/README.md#e19-p1b-单人最小创作闭环)。

### 核心与工程入口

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
