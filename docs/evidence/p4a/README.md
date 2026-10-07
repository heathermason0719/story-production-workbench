# P4a 图像媒体纵向与共用接收

本目录仅记录本包合成工程证据。P4a-01～07为本地gate；P4a-08真实供应商gate必须另获授权，不能由fake关闭。实现合同见[domain](../../domain.md#p4a-图像批次与共用媒体接收合同)，验收定义见[delivery](../../delivery.md#p4a-图像媒体纵向与共用接收)。

`npm run evidence:p4a`输出统一JSON；`node docs/evidence/p4a/browser.mjs <新截图目录>`执行真实Chrome双作品链；`node docs/evidence/p4a/demo.mjs`执行双作品各两种隔离恢复。需要Node v22.23.2、既有Chrome和macOS sandbox-exec。全部数据为临时合成，HTTP仅localhost，普通命令不运行真实模型。历史development文件保存初验失败及修复后的复验，不覆盖旧结果。

统一验收绑定src/web/tests、权威合同、脚本及合成fixture散列；记录原始命令/退出/断言、PNG浏览器实际解码、恢复逐表/逐blob比较、fake-call次数、变异检出。当前全套包含既有P2领取/控制/事务故障；完整P3b验收嵌套P3a及P0c/P2f恢复，未跳原gate。没有修改SQLite锁/sidecar，不重复无关旧百轮和P1f/P2i阶段组合，也不借用旧真实CLI结果充作当前联调。

## 真实供应商授权边界

候选联调方案是OpenAI官方Images API；这是可替换适配器的一条路径，不是项目永久供应商选择。只在用户另行授权后启用：

- 模型：`gpt-image-2.5-sunburst-2026-09-08`；provider=`openai-images`、adapterVersion=`1`。
- 参数：`n=1`、`size=1024x1024`、`quality=low`、`background=opaque`、`output_format=png`、`moderation=auto`，不发送seed。接收最多16MiB PNG，不自动重试、重定向或切换模型。
- 外发：`tests/media-fixture.mjs`生成的一项合成车站镜头需求、P3b方案及其准确文字引用（重复问候、合成人物/衣着/地点/声音设定）；只做text-to-image，无真实作品、私有草稿、目录扫描、图像参考或文件上传。完整prompt由冻结需求和ContextSnapshot材料确定；运行结果保留准确输入hash。
- 额度：一次HTTP提交、单项Attempt、共享授权maxCalls=1/maxConcurrent=1；X-Client-Request-Id为稳定Attempt UUID。账户由用户指定的私有宿主OPENAI_API_KEY决定，本轮未读取/确认任何真实账户凭据或额度。
- 费用：金额上限无法由当前接缝保证，amount保持null；一次提交仍可能产生费用，即使超时、取消或接收失败。授权必须明确接受费用不确定性。官方价格/模型可用性在实际联调前复核，不把旧模型价格或fake零费用充作报价。
- 对账：保留官方x-request-id与稳定本机requestId；当前接缝没有按requestId查询任务或远端取消的API保证。网络失联保持unknown，本地取消不等于远端取消或退款；不得因缺回执自动再发。

官方依据：[创建图像接口](https://developers.openai.com/api/reference/resources/images/methods/generate)、[模型页](https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst)、[request ID与凭据](https://developers.openai.com/api/reference/overview)。本轮只读取文档；未发起生成请求。上述参数和固定端点通过合成transport验收，实际账户权限/输出PNG profile及远端行为仍须真实gate确认。

无flag的 `node docs/evidence/p4a/real.mjs` 仅输出此边界，不读取凭据。另获授权后才可运行 `node docs/evidence/p4a/real.mjs --real --accept-unknown-cost`；须由宿主私有环境提供已指定账户的OPENAI_API_KEY，不能粘入项目配置或证据。脚本只创建一项合成目标和一次授权，输出去凭据的来源/候选/媒体hash并保留临时项目及备份。浏览器没有真实模式开关。

真实联调后必须核验：实际端点/模型/参数/材料与授权一致；只有一次本机提交；官方remote identity可追溯；真实PNG解码、尺寸、字节数/hash及候选来源一致；任务成功不自动预览/批准/采用；对实际字节再做禁原根/禁网络恢复；报告实际可得usage/金额及unknown局限。实际失败应保留记录，不能自动补发或宣称P4a完成。
