# 跨供体协议审计

证据范围：当前源码快照，编剧端简称 W，视觉端简称 V；快照散列见 [baseline](../baseline/source-manifest.json)。此处是审计历史证据，不定义新系统合同。

## 实际通路

W `client/js/views/versioned-module.js:557` 选定剧本版本、可选前 N 集 → `server/video-export-api.js:13` 读取该版本 → `video-export-engine.js:177` 全文角色/场景注册表 → 原文边界切集 → 每 4 集一批并发转换 → 最多两轮补注册表/重做有问题的集 → 统一时长 → 返回校验摘要并存为含 JSON 代码块的 Markdown。

V `backend/parser.py:703,730,800` 接受这种 Markdown 或裸 JSON → `ParsedScript`（全局人物/场景、集、场、beat、行、按集场beat索引的素材需求）→ `backend/services/script_ingest.py:78,151` 建库。JSON 的 shot 会转成 beat，再建立 `omni` shot；字符名与场景名是衔接键，没有跨系统稳定 ID。前端→API及入库属于静态追踪；本目录转换与解析属运行证据，API入库结果另见 [visual](../visual/README.md)。

## 已运行验证

从主仓执行（参数可换为供体的新绝对路径）：

```sh
node docs/evidence/bridge/probe.cjs /Users/xiaobaimac/Developer/workbench-source-lab/screenwriter_workbench_v1.8.8 > docs/evidence/bridge/node-results.json
python3 -B docs/evidence/bridge/parse_probe.py /Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise > docs/evidence/bridge/python-results.json
```

均退出 0。Node v22.23.2、Python 3.9.6；只读原源码，JS VM 在加载前替换 `child_process`，Python直接编译纯解析器，无网络、无供应商、无凭据、无供体写入。两集样本由探针合成；`synthetic-export.json/.md` 是真实转换编排代码处理固定模型响应后的输出，不是模型生成质量证据。断言通过表示成功复现观察，包括缺陷，并不表示旧系统全部正确。

| ID | 运行观察 | 源码解释及影响 |
|---|---|---|
| B01 | 2集/2镜头的转换返回0规则错误和0内容差异；两种输出格式均解析为2集/2beat/2素材引用 | 正向协议兼容已证实，真实模型生成未测 |
| B02/B03 | 台词换序、重复一句，`auditContent` 均返回空 dropped/added | W engine:130–150 比较总流后用 substring 集合诊断；不相等仍可能两个集合都空，调用方误认为无差异 |
| B04 | 重复 ep_num=99、scene_num=1-1、台词speaker未注册均通过 validate | W engine:103–124 不校验集唯一、集场归属和 lines.speaker |
| B05 | 120个汉字估算30秒，结果直接夹成15秒 | W engine:155–163 不实际拆镜，合法数字掩盖超长内容 |
| B06 | 两集只提供一个边界，完整性校验仍通过 | W engine:49–63 切后拼回证明切片无字节丢失，不证明集数正确；head也未进入逐集转换 |
| B07 | V 接受重复集身份，3集仅2个beat引用key | V parser:685–694 字典update按同一集场beat覆盖，不拒绝重复身份；追加HTTP探针发现DB唯一约束阻止入库、返回500并清理新项目，未持久污染 |
| B08 | V parser接受-10秒 | V parser:556–561 只float转换，无正值或供应商范围验证；追加HTTP合成探针确认-9秒可落库；未断言真实供应商会接受 |
| B09 | 固定响应下60集编排完成，62次模拟调用 | 验证有整本/分批编排代码；不证明真实60集质量、吞吐、费用或中断恢复 |
| B10 | 原Dreamina尾帧函数对红→蓝合成视频输出红帧，真正末帧为蓝色 | V dreamina_cli.py:248–254用`-sseof -1`取一帧，实际提前约1秒；可破坏首尾衔接，未触发Dreamina服务 |

完整输出：[Node](node-results.json)、[Python](python-results.json)。

追加本地媒体验证：`python3 -B docs/evidence/bridge/local_media_probe.py /Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise`，exit0。[脚本](local_media_probe.py)从AST编译原始`_ffmpeg_exe`和`extract_last_frame_url`两个函数，只允许其调用本机ffmpeg处理临时合成视频；使用ffmpeg9.0.1生成约2秒、前红后蓝的样本，helper所得RGB=[253,0,0]，末帧RGB=[0,0,254]。结果见 [local-media-results.json](local-media-results.json)。验证了本地抽帧能运行及偏移缺陷，不代表完整provider/worker或任意编码格式通过。

## 静态发现与适用限制

- W engine:94–99 的补注册表只加新名字，不合并已有名字的变体；变体缺失时两轮重试可能不能修复。尚未模拟该整条失败分支。
- W API:37–55 即便返回规则错误/内容差异仍写文件并发 `done`；这是“转换运行结束”，不是“可生产发布”。UI也显示错误摘要，不能说错误完全不可见。
- W runLLM:19–39 无显式超时/取消、直接继承环境且未通过参数禁工具。注释“不带工具、不写盘”本身不能保证进程无工具或副作用。本次不运行CLI验证。
- 导出没有持久任务明细/每集检查点；W UI:586–614 先POST后订阅WS，进度无回放合同。进程丢失后的续跑未证明。
- v1 JSON 只有名称、顺序和内容，没有源修订散列、行来源、资产实体ID、分支、采用结果或幂等键。适合作为旧格式导入边界，不能作为新系统事实模型。
- “直接继承”只能指测试后的纯格式能力；需重建严格身份、覆盖顺序/重复的保真检查和人审发布门。动作允许重写时应显式区分原文与改编提案，不能宣称全文逐字保真。
