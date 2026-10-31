# 只读补查：真实参考运行条件与旧版复制来源

2026-10-31；未安装、未启动新服务、未调用模型、未读取Key/聊天记录/原项目内容。下列运行方案是待批准后可执行的准备，不是已运行命令或功能证明。

## 真实参考最小启动条件

| 项目 | 必需环境 | 独立数据、无Key运行方式 | 无模型能实际观察 | 无模型不能证明 |
|---|---|---|---|---|
| 外部编剧1.8.8 | package要求Node>=18；express ^4.19.2、ws ^8.16.0、chokidar ^3.6.0、mammoth ^1.7.0、pdfjs-dist ^4.10.38。预检还要求完整server文件、client/vendor内markdown-it和diff、有效workbench.config.json。根README标题仍为1.7.6，应以package/VERSION/源码核版本 | 仅复制客户端/server/scripts等源码和vendor到新的调查目录，不带data/真实config/账号缓存；**新写空providers配置**和独立data_root，设置临时HOME、清空继承凭据。无Claude/Gemini可执行能力时普通CRUD仍能运行，生成失败路径可观察。npm生命周期脚本可能下载vendor/写config；既有vendor齐全时应显式禁生命周期脚本，不能悄悄扩下载范围。PORT可另选；原server.listen(p)没有指定host，不能冒称仅localhost，须按授权隔离网络后运行 | 真项目创建、模块编辑/自动保存/版本、空稿/错误版本/非剧本导出报错；转换弹窗本身、前N集输入、提交后原事件错误反馈；有外部模型缺失时的原失败路径。规则validate/auditContent是纯函数，可用独立合成数据核诊断，但这不等于浏览器完成修复 | convertScriptToJson首先调用Claude抽注册表，再让LLM给集边界、逐集拆镜并调用模型自愈。成功转换、真实局部返修、自愈后复查和成果下载的完整链均需实际模型。**没有Key不代表安全**：Claude CLI可能消费现有订阅，因此必须禁继承账号/CLI能力，不点真实生成来补PASS |
| 外部漫剧2.3.5.4 | README要求Python>=3.10；requirements列fastapi、uvicorn[standard]、python-multipart、openai、httpx、pydantic、Pillow、PyJWT、python-docx、pypdf、imageio-ffmpeg（均下限，未锁版）。不把只装fastapi称为完整可启动环境 | 新复制backend/frontend到调查目录，**不复制.env/data**；独立venv和DATA_ROOT_OVERRIDE；清空继承密钥，临时HOME。直接uvicorn backend.main:app绑定127.0.0.1及独立端口，避免run.py自动浏览器和默认0.0.0.0。main启动会恢复孤儿任务/开调度器，必须使用空隔离库。无Key可跑标准剧本与手工操作；不得把MOCK_MODE当所有通道总保险 | 标准A/B合成剧本上传、真parser/启发式拆镜、分集/场/镜头CRUD、手工行编辑、提示词预览、格式错误422（FORMAT_INVALID携reason/episodes_found/scenes_found）、缺配置失败路径、导入本地素材与候选操作。可看实际错误如何呈现和纠正再导入 | 非标稿AI转换、智能前情/反推prompt等成功路径需要真实LLM。llm.chat无Key只返回“[LLM 未配置 - 跳过]”和截短prompt，不是成功推理；MOCK_MODE主要控制图像/视频客户端，不能代替LLM保护。原生mock生成本地占位图/视频也不是创作结果，本次补测不靠它证明真正生成、转换或修复 |

关键源码：W `server/index.js:25–117`（preflight）、`:525–548`（端口/监听），`scripts/postinstall.js:36–53`（vendor下载），`server/video-export-api.js:8–38`（入参/空稿/异步事件）、`server/video-export-engine.js:19–39,186–223`（真实CLI与转换链），`client/js/views/versioned-module.js:557–607`（原导出弹窗、错误/诊断/下载）。V `backend/project_meta.py:39`（DATA_ROOT_OVERRIDE）、`backend/main.py:140–157`（恢复及调度）、`backend/services/script_ingest.py:73–83`（真实格式失败）、`backend/clients/llm.py:186–200`（无Key行为）、`backend/clients/gpt_image.py:75,380`与`seedance.py:48`（媒体mock）。这些是**源码确认**，尚未运行后端。

补测可先完成不依赖模型的真实导入/拆镜/编辑/失败再纠正/提示词/服务空配置与中断回到原结果。真实模型修复必须单列未测，依赖安装许可不会自动授予模型或现有订阅调用许可。不能造一个新的返回替身再宣布原转换成功。

## 已找到我们旧版的回复复制实现

定位：`/Users/xiaobaimac/Developer/story-workbench-prototype/app/agent.mjs`，不是外部编剧参考，也不是当前仓库的`web/writing.js`。

- `:23`：每条已完成的Agent消息footer含图标按钮，`data-agent-action="copy-reply"`、`aria-label="复制回复"`、title“复制准确正文”。同排有“存入笔记”“存为文稿”（真实作品scope）和“以此继续”。进行中消息不显示这组完成态工具。
- `:20`：`replyAt`按消息节点上的turn身份和agentMessage索引定位原item；缺项抛“回复尚未完整读取，请稍候”。
- `:52`：复制写入`item.text`，不是渲染后DOM；成功通知“已复制回复正文”。此分支未见局部clipboard失败兜底，复用时需沿当前反馈机制处理失败，不照搬缺陷。
- Git首次引入证据：该原型仓库 `32ed0e2`，2026-10-18 14:09:19 +0800，`Add creative notes and explicit Agent manuscript handoff`；`git log -S 'copy-reply' -- app/agent.mjs`返回该提交。
- 原型README:3明确称“映间”，从其本目录启动器进入`http://127.0.0.1:4317`；server.mjs:11默认4317。它是用户可能实际体验过的旧版交付，**旧版确有该功能已有直接源码及历史证据**。
- 当前仓库对`web/writing.js/html`、`studio-assistant.js`的Git历史检索没有定位到这枚逐消息复制；当前保留的/write界面实操也没有讨论聊天。旧原型4317与现在右上角/write之间的确切历史入口关联尚无证据，不能宣称用户一定经过哪条URL，也不能再把“当前/write没找到”写成“我们旧版没有”。本轮不读取私人聊天、浏览历史或凭据来猜。

建议施工来源现已明确：以旧原型这组**完成态回复工具及准确正文复制语义**为参照，接当前讨论turn身份/assistantText及错误提示，保留现有笔记/作品依据/准确授权合同。无需为了一个复制按钮迁入旧原型的账号、聊天正文缓存或任务系统。
