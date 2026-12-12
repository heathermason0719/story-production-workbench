# Codex 托管试做：指定一场戏，装配候选预览

这条流程复用现有的生成分镜、素材接收和看片功能。创作者明确指定一个已保存的剧本版本、原文字段范围、一次分镜调用和可用于预览的素材。可让 Codex 执行工具步骤，但不会因使用此入口就自动生成图片、视频或声音。保留人工审批、正式采用和最终交付的原有入口。

## 使用

先启动原「打开统一工作台.command」。以下命令由受信 Mac 用户或其明确委派的 Codex 从项目根目录执行，使用已启动的本机工作台身份，不需要提供或复制浏览器 Cookie。JSON 请求文件属于具体作品，不要提交到 Git。可用第三个参数指定其他已启动的本机宿主数据目录。

1. 在「影视制作 → 生成分镜方案」中指定准确的已保存剧本与选段，确认模型及本次调用次数。已有成功的生成请求可以直接跳到下一步。也可以从 CLI 发起：`node scripts/production-preview.mjs start <请求.json>`。该 JSON 是现有 `startProductionGeneration` 请求：`projectId`、`commandId`、`title`、`instruction`、一条 `sources: [{objectId, revisionId, start, end}]`（Unicode 码点、半开范围）、`selection`（当前界面实际模型配置）、`maxCalls: 1`、`expiresAt`（毫秒时间戳）。此步是唯一会调用分镜模型的命令，使用前须有该项目、范围及模型的一次调用许可。
2. 查询状态：`node scripts/production-preview.mjs status <状态请求.json>`，填写 `{projectId, generationId}`。其中 `generationId` 是那次分镜生成的请求号。成功后结果会列出具体镜头、声音和与该方案版本绑定的候选素材；缺少素材先在现有「媒体准备」接收本地素材，或通过现有授权流程准备。此工具不会替你接受来源许可或发起供应商生成。
3. 装配：`node scripts/production-preview.mjs assemble <装配请求.json>`，填写 `{projectId, commandId, generationId, mediaRevisionIds}`，最后一项是本次委托允许使用的准确候选修订。每镜最多选择一个可读画面，每个声音只允许一个可读候选；选中的静帧是显式画面，不会替代缺失的视频。缺素材或有歧义会返回具体未办项，不会保存残缺计划。返回 `status: ready` 后，在已连接此工作台的浏览器打开 `localUrl`，点击「读取准确素材」「从头连续播放」。如果浏览器未连接，从原启动器进入，再打开预览链接。重试相同装配请求应沿用原 `commandId`，不新建一份重复计划。

分镜、选素材、预览都沿用现有版本和来源。输出是与剧本及素材准确版本绑定的候选看片计划，可再编辑。它没有人工认可或正式采用，不是成片导出，也不是后台无人值守的供应商编排。首版只组装一份已成功的单场分镜，不批量处理整集、跨作品、失败后重发模型，或偷偷走旧来源。

## 验证

`node --test tests/production-preview.test.mjs`：在独立本机宿主，用合成执行器通过既有分镜登记端提交两镜方案，然后接收本地 PNG/WAV、验证候选不足和歧义被阻断、装配成功、同键续办以及无正式采用。测试不访问供应商、真实作品、真实账号或凭据；不能代替真实模型质量验证。
