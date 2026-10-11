# P4b-03 百炼双路径资格验证证据

当前人声资格候选为qwen-audio-3.1-tts-flash/xieshurou_v3.1，见文末当前主线；旧v1与v3.5摘要均不作为Flash调用授权。v3.5设计工程保留但因本账户无可用免费额度暂缓。

本目录独立绑定本包源码、合同、协议 fixture 与结果；不覆盖 P4b-01/02 或此前真实调用记录。常规验收只用注入 transport，两个真实 provider 默认禁用。工程通过只表示 Ready for Real Call；真实视频、人声、媒体兼容性和费用各自独立报告。

## 复核入口

```sh
node --test tests/bailian.test.mjs tests/bailian-transport.test.mjs tests/bailian-probe-authorization.test.mjs
node docs/evidence/p4b03/demo.mjs
npm run evidence:p4b03 -- <不存在的新结果目录>
node docs/evidence/p4b03/verify-free-only.mjs <不存在的新结果目录>
node docs/evidence/p4b03/real.mjs
```

另有 `real.mjs --fixture --video|--speech --output <新目录>` 只使用注入transport，覆盖真实宿主的留存/备份/隔离恢复/预览全路径；与 `--real` 互斥，不读取Key，不报告真实资格。

最后一个无 flag 命令只打印授权边界，不读 Key、不发网络请求。真实探针每次只选一种模态；用户已给出条件性的仅免费授权，但本轮禁止真实调用；下列命令仅供后续明确继续真实联调时使用，须先逐模型确认控制台条件。flag 本身不代替会话授权：

```sh
node docs/evidence/p4b03/real.mjs --real --video --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --output <新结果目录>
node docs/evidence/p4b03/real.mjs --real --speech --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --output <另一新结果目录>
```

宿主只从用户明确配置的 `DASHSCOPE_API_KEY` 取凭据。业务空间ws-bbvmt4369h4054cj、cn-beijing；不扫描其他目录、不读取 mammoth-brain、不切换账户/模型、不写全局配置。探针保存获准合成输入、原始产物、散列、原作品备份、去秘密协议事实；临时供应商 URL/凭据/原始错误文本不保存。私有恢复定位器仅保留在临时宿主项目内，不写共享日志。真实媒体成功后，探针在禁原根/禁网络及仅localhost两种模式自动复核原字节/事实恢复与可信媒体取回/预览（不调用人审批准或采用），两者都成功才报告providerProductionQualified；最终providerQualified仍为false并标明humanReviewPending，须另行完成可信人审及其后备份恢复；听感/视觉质量仍待人审，不把传输成功单独称为整包PASS。

## 业务空间纠正与历史适用边界

用户控制台确认当前 Workspace ID 为 `ws-bbvmt4369h4054cj`；此前的 `6969398` 实为 API Key 记录 ID，不能作为业务空间或域名。旧 `acceptance-final/`、`acceptance-1/`、`host-video-1/` 与其他已保存结果保持原字节，仅证明当时注入协议、媒体与恢复工程行为，不证明正确账户空间配置或真实资格。纠正后的独立复验使用 `workspace-correction/` 新目录。

本轮修正冻结fixture、真实探针及授权文字，增加完整HTTP提交/查询地址、WebSocket地址/空间请求头、错误空间在取凭据和发送前拒绝、无flag授权输出的断言。既有持久化配置合同未收紧或迁移，旧错误配置作为历史事实仍可恢复；不会重写旧授权或将其用于当前正确空间的提交。为覆盖修正后的宿主留存/恢复链，复用现有完整P4b-03离线验收器，不跳内部gate，不追加无关压力测试。

## 冻结的首次联调摘要（v1历史配置）

- 视频：`wan3.0-video`；POST `https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis`。输入「清晨的公园里，一片绿色树叶随微风轻轻摇动，背景是柔和的阳光。固定镜头，画面平稳，无人物，无文字，无声音。」；480P、1:1、5秒、audio=false、prompt_extend=false、seed=1、watermark=false。最多一次生成提交；GET `/api/v1/tasks/{task_id}`及无凭据结果下载不是新提交。
- 人声：`cosyvoice-v1`；`wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference`。准确 Cue 台词「你好。」；longxiaobai、PlainText、wav、22050Hz、单声道预期、rate=1、pitch=1、volume=50。最多一个 run-task，一次 continue-task 和 finish-task，无克隆/声音样本。
- 仅上述合成文字及协议参数外发；作品ID/剧本/VoiceProfile正文/完整ContextSnapshot不外发。准确作品来源仍在本机作品链中核验；系统音色参数不冒充实现 VoiceProfile 创作质量。
- 费用授权仅为 **free-only**：不接受任何额外付费风险。用户须逐模型确认此北京空间及实际Key对应账户的免费余额足以覆盖冻结的一次任务、额度仍有效、对应“免费额度用完即停”已开启且生效；仅知公开赠送额度或估算用量不算确认。任何条件缺失或不明均不得调用；不接受付费风险选项，不重试或切换。

## 仅免费探针检查

`--free-only`声明费用限制，`--user-confirm-free-balance`和`--user-confirm-free-stop-effective`分别记录受信用户对本次所选模型控制台状态的确认；程序不替用户生成这些确认。缺任一项、旧`--accept-unknown-cost`（包括与free-only混用）、未知/重复参数、缺模态或输出目录均在读取Key、建结果目录和发起网络请求之前拒绝。fixture不接受确认参数，避免将合成测试写成真实账户确认。

意图与结果保存`costAuthorization`：`additionalPaidChargesAuthorized:false`，用户确认以`source:user-declaration-via-trusted-host`绑定workspace/region/model；`accountStateVerifiedByProgram:false`、`providerZeroCostGuaranteeVerified:false`始终如实保留。`freeQuotaVerified:false`和`amount:null`不因参数齐全、用户声明或合成成功改为已验证/0元。ProductionAuthorization正文同步记录仅免费条件与事实来源，不再写接受费用不确定性。

当前没有账户余额/开关读取能力或逐请求供应商侧free-only强制参数；本地检查能证明参数齐备、冻结配置和单次提交边界，不能自行证实供应商计费保护实际生效。确认过期、账户不一致、存在并发耗额或保护范围不明时停下，不能通过补参数绕过，也不能用接受不确定费用解决。仅当用户确认实际前置条件并明确继续时，才可使用上述真实命令；运行仍可能报告供应商失败/unknown，不能据此自动获得第二次机会。

本次窄修使用`verify-free-only.mjs`：费用拒绝/凭据与网络陷阱测试、原Bailian协议测试、相关控制授权回归、五项核心smoke、双模态注入宿主完整留存与OS隔离恢复、语法/历史字节保全。未改src媒体/执行/存储核心，不重跑旧全套、Chrome或压力组合。历史结果保留，但其中接受费用不确定性的文字和命令不再适用于当前授权。

## 工程边界与验证选择

原 schema v16、媒体字节库、Run/Attempt/额度/人审保持唯一事实。仅新增 native provider 配置与认证 transport；已有事件的 bounded JSON message 保存状态、task/request ID、数字 usage 和原字节 hash，不伪造 token 或金额。Wan 提交结果不带媒体：后续对账只用原 Attempt 已记录的 task_id，远端 PENDING/RUNNING/UNKNOWN 均不触发新生成。Cosy task_id 由客户端 Attempt UUID 建立，task-started 是远端建立证据；没有可靠查询，断流或本地停止保持 unknown/cancel_requested。

MP4 原有解码与容量边界保持（未声明SAR窄增量见下节）：完整无声 H.264/yuv420p 解码，≤640偶数边长、≤10秒/16MiB。Wan原生480P/1:1不是预先声称实际像素；接收匹配方形480～640、30fps/150帧/5秒，实际尺寸写入清单。超界或其他编码先保留原产物、报告不兼容，不转码。Cosy先按顺序拼接binary帧并保留原流散列；完整RIFF PCM16才可直接接收，显式长度修正时原流与派生文件散列分开。通用接收器不猜测WAV头；实测完整流的显式长度派生见下节。

原 lease 上限5分钟未改；真实视频探针有界查询到约4.5分钟，未完成保持unknown，之后人工只查询可保留late，不能自动重发或宣称候选。脚本完成时的原始字节及备份不依赖临时URL；进程在成功下载前死亡且URL过期仍是未取得素材，不能冒充恢复成功。

验收运行本包双形态协议/故障/身份/完整字节/人审分离/重开恢复、直接P2/P3/P4a/P4b回归、当前全套、五项既有核心smoke、原视频/声音真实Chrome、本包及旧声音混合媒体OS隔离恢复、P2f恢复及五项隔离变异。共享runner的修改使原控制/媒体故障与并发测试纳入本包；无schema/锁/lease机制改变，不机械重跑旧P0百轮/P1f/P2i阶段组合。macOS sandbox-exec与Chrome不能跳过。真实调用从不作为常规自动测试的一部分。

开发失败 `development-1.log` 是新测试调用恢复API参数错误，修正测试后通过；`development-isolation-1.log` 是外层沙箱拒绝嵌套隔离器，宿主同gate补验保留新结果。没有因此放宽产品边界。

## 官方依据

- [Wan 3.0 API](https://help.aliyun.com/zh/model-studio/wan3-video-generation-api-reference)：北京业务空间endpoint、异步提交/查询、状态、usage和临时结果生命周期。
- [CosyVoice WebSocket接入](https://help.aliyun.com/zh/model-studio/cosyvoice-websocket-api)、[客户端事件](https://help.aliyun.com/zh/model-studio/cosyvoice-client-events)、[服务端事件](https://help.aliyun.com/zh/model-studio/cosyvoice-server-events)：认证、事件顺序、参数、二进制帧及实际字符usage。
- [系统音色](https://help.aliyun.com/zh/model-studio/cosyvoice-voice-list)：cosyvoice-v1的北京中文longxiaobai。
- [官方价格](https://help.aliyun.com/zh/model-studio/model-pricing)：公开费率与免费额度条件，不等于本账户余额或实际账单。

## 已完成真实流的WAV长度兼容

用户提供的既有真实CosyVoice v1任务已记录task-started/task-finished，19,500字节原流hash为`050da229864b9a1cc3903edd86cbe8bfb57630073655ca4a477dd8dc375a9ba7`。实测44字节PCM16/22050Hz/单声道头以RIFF=0x7fffffbf、data=0x7fffff9b作为流式占位。只有这两个字可显式替换；PCM全部原样，9728帧约0.441秒，不重采样/转码/增删chunk。原探针unknown/not-qualified不改写。

`cosy-wav.mjs`输出可逆packaging事实，最终hash指派生文件，另记录原hash/长度/PCM hash/原字段。适配器先留存原产物；受信接收器再次检查原Attempt的真实完成事件与原字节hash/长度，逆向恢复并按hash验证后将完整原流作为独立blob保存。备份原始/派生两份都必须存在且一致；没有完成证据不能以修补文件形成候选。正常严格WAV沿原合同，不放宽inspectAudio。

`recover-wav.mjs <显式本机真实结果目录> <新结果目录>`只在原备份的新恢复副本中补接收，使用原task/Attempt/准确目标，不联网、不取凭据、不回放伪协议或创建新生成。原lease已失效，结果依既有合同为late，无候选/人审/采用；通过可信localhost字节接口可取回派生音频。真实格式/来源/恢复成立与完整可采用候选资格必须分别报告，不能把该离线补验冒充首次真实探针PASS。

`verify-wav.mjs <显式本机真实结果目录> <新结果目录>`运行窄兼容/未完成流拒绝/原hash篡改/回滚/八进程重放，相关音频、媒体可靠性、备份与控制回归，五项smoke、旧混合/P2恢复及真实原产物两种OS隔离恢复。音频接收新增原blob与备份引用是专项升级依据；无schema/lease改变，不机械重跑全套、Chrome或P0百轮。`wav-recovery-real-1`保留首次离线恢复验证脚本成员字段错误（非媒体故障），`wav-recovery-real-2`为修正字段后的独立补验；后续有效源码绑定以新验收结果为准。


## 既有真实视频兼容与最终资格边界

原MP4为3,126,185字节，SHA256 `dd2784c0980be1d6451476ef5c3fa98cec9b6c0b2cb3f1004ff094cd96770472`，H.264/yuv420p、640×640、30fps、150帧、5秒、无声。供应商原文件未声明SAR；没有转码或封装修补。单avc1样本/轨道/解码尺寸相等、movie/track单位矩阵、无pasp/clap/track aperture或未知样本扩展，全帧无相反SAR声明并完整解码，构成本包接受原生显示的明确依据；不推定任意未知SAR为1:1。

依据：[Apple pasp扩展](https://developer.apple.com/documentation/quicktime-file-format/pixel_aspect_ratio)说明非方形像素的比例扩展，[track width](https://developer.apple.com/documentation/quicktime-file-format/track_header_atom/track_width)说明轨道显示尺寸，[FFprobe](https://ffmpeg.org/ffprobe.html)提供逐帧信息。此处是结合实测容器和逐帧证据制定的窄接收策略，不能从“没有pasp”单独推导任何视频都符合。

正式Wan adapter仅加白名单主机`dashscope-a717.oss-accelerate.aliyuncs.com`，不放开全部OSS加速域；HTTPS、无userinfo/非默认端口、无重定向、下载headers为空。原真实探针保存了task SUCCEEDED，但实际文件由外部工具下载后由用户指认；离线补接收记录这一区别，不补造历史下载事件、签名URL或original-bytes回调。

```sh
node --test tests/video-display.test.mjs tests/wan-download.test.mjs
node docs/evidence/p4b03/recover-video.mjs <既有私有视频结果目录> <新私有输出目录>
node docs/evidence/p4b03/replay-media.mjs <既有视频目录> <既有人声目录> <新私有输出目录>
node docs/evidence/p4b03/verify-video.mjs <既有视频目录> <既有人声目录> <新私有运行目录> <新公开证据目录>
node docs/evidence/p4b03/seal.mjs <新私有归档目录> <新公开脱敏目录>
```

这些入口无真实联网/凭据读取。recover-video仅在原备份新副本中追加late，旧unknown和无候选/人审不变；replay-media明确使用真实字节和**合成任务/协议**，短片/连载各验证候选、普通入口不能签发人审、备份及两种OS隔离恢复。不得把其新合成Attempt当作新真实任务。verify-video按codec/下载修改面运行针对性协议/拒绝、相关P2/P3/P4a/P4b、五项核心smoke、原混合与控制恢复、两份旧真实late接收和四组真实字节合成候选恢复；不机械重跑完整历史压力或无变化UI的Chrome矩阵。

新真实调用仍需当前明确授权，每模态最多一次，只免费、禁止重试/模型切换；冻结摘要仍适用。成功后的真实探针仅提供候选及预览恢复，私有输出的`review-policy.json`只允许批准/采用，不允许启动模型。用户可用现有`npm run workspace -- <私有输出/restored-preview> <私有输出/review-policy.json>`打开/videos或/audio进行可信人审；Agent不代答确认。之后另建备份、验证人审记录与媒体恢复，才能报告最终资格，不预先声称用户已采用。

seal只复制并校验本目录原件，不删除/迁移/覆盖历史；生成完整文件hash清单及注明原hash的路径脱敏副本。`.gitignore`排除媒体、数据库、完整备份/工作副本/base64恢复输入及含私有路径的旧原报告；公开脱敏副本与脚本进入版本管理候选集。私有归档位置不写入共享日志。没有git add/commit/push动作。


## CosyVoice v3.5-flash文字设计迁移

旧v1首次真实WAV与失败/late证据保持原样；用户提供的第二次真实结果为task-failed/InvalidParameter、无音频，原JSON SHA256为`8deb86e3acb909f7507366fd11ff2df99920f16a49d264a21e5794bdd5e590cd`。此错误本身不能证明正式下线或具体失败原因。Wan本轮不改。独立离线结果见[cosy35-offline-final/results.json](cosy35-offline-final/results.json)，原资格未提升为PASS。

[官方声音设计](https://help.aliyun.com/zh/model-studio/voice-design-user-guide)及[API](https://help.aliyun.com/zh/model-studio/voice-design-api-references)支持用文字创建v3.5音色，无需录音；v3.5没有内置系统音色。设计能力底层名称不作为请求model，HTTP仍使用`voice-enrollment`。本轮不做声音复刻、音色列表管理或删除。新入口默认关闭真实网络，设计与合成两步各一次机会、各自结果目录；未知不重试，设计返回OK也不自动调用TTS。真实voice_id尚未创建，不能预先拿合成fixture身份冒充真实音色。

两阶段均用cn-beijing、Workspace `ws-bbvmt4369h4054cj`，只从用户另行配置的受信`DASHSCOPE_API_KEY`环境取Key；不搜索凭据，Key不写作品/日志。冻结待审查清单：

| 阶段 | API与模型 | 外发文字与参数 | 调用上限 |
|---|---|---|---|
| 文字设计 | POST `https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization`；model=`voice-enrollment`，action=`create_voice`，target_model=`cosyvoice-v3.5-flash` | voice_prompt：**成年女性的中文普通话声音，音色温暖清晰，中等音调，语速自然平稳，吐字准确，适合简短对白。不模仿任何具体人物。** preview_text：**你好，今天阳光很好，我们一起开始这段简短的声音测试。** prefix=`p4b03vd`、language_hints=`[zh]`、response_format=`wav`、sample_rate=`24000` | 创建1次；随后同API以返回voice_id执行query_voice最多1次，仅就绪核验，不重复创建 |
| 对白合成 | WSS `wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference`；model=`cosyvoice-v3.5-flash` | 文本：**你好。** voice为前一步实际返回、查询OK、用户试听接受且再次授权的准确voice_id；PlainText、WAV、22050Hz、volume=50、rate=1、pitch=1 | run-task 1次、task-started后continue-task 1次、finish-task 1次；不自动重连/重发 |

设计试听选官方支持的24000Hz，不能沿用TTS默认22050Hz；两个采样合同显式分开。[WS客户端参数](https://help.aliyun.com/zh/model-studio/cosyvoice-client-events)与[服务端事件](https://help.aliyun.com/zh/model-studio/cosyvoice-server-events)按完整任务验证二进制音频、累计characters及可得request_uuid。新模型严格检查原PCM16 WAV，单声道为本机接收要求；如输出不符或出现旧v1占位值，只保存原流并报告unknown，不预先宣称兼容或静默套用v1封装修正。

公开中国站[设计价格说明](https://help.aliyun.com/zh/model-studio/voice-design-user-guide)列CosyVoice音色创建免费；[模型价格](https://help.aliyun.com/zh/model-studio/model-pricing)列北京v3.5-flash每万输入字符0.8元、输出不收费，并列1万字符/有效期90天的免费额度。实际账户是否已获额度、余额是否有效足够不能由公开表推断。[免费额度规则](https://help.aliyun.com/zh/model-studio/new-free-quota)说明额度显示与开关生效有延迟、不同模型额度不通用；不能把旧v1余额或刚点开关视作新模型保护生效。

创建阶段须用户确认本账户、空间和创建/一次查询适用免费规则；合成阶段须确认v3.5-flash免费余额有效足够、对应“用完即停”已开启且生效，并接受准确新音色。任何条件不明均停止；不授权额外付费、不切模型、不自动重试。公开价格不是本次付费许可。`accountStateVerifiedByProgram`和`providerZeroCostGuaranteeVerified`保持false、amount为null；用户声明不会被改写成程序核验或供应商保证。

只有在取得对应阶段的当前明确授权后，受信宿主才可执行（当前不执行）：

```sh
node docs/evidence/p4b03/real-cosy35.mjs --real --design --free-only --user-confirm-design-free --output <不存在的新私有设计目录>
# 到此停止，用户试听并审查返回的准确voice_id；另获合成授权后：
node docs/evidence/p4b03/real-cosy35.mjs --real --speech --voice-result <前一步私有results.json> --voice-id <获准的准确voice_id> --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --user-accept-designed-voice --output <不存在的新私有合成目录>
```

设计回执绑定原试听hash、描述、模型/空间、两次request_id和OK状态；新建VoiceProfile准确修订进入Cue和冻结请求，不改旧longxiaobai。合成阶段拒绝fixture冒充真实结果、换voice_id、试听hash篡改、缺确认及付费风险选项，均在读凭据前终止。私有结果文件需当前用户所有且不可组/其他用户读取；外发仅表中文字、voice_id和协议参数，不外发真实录音/剧本/照片、完整ContextSnapshot或本机路径。

设计试听原字节是私有运行附件，不是Cue候选，也不声称包含在Core内容备份；完整运行包包含该附件、设计回执和作品备份，隔离恢复分别校验。Core备份中保留准确VoiceProfile/配置/回执来源和真实合成字节。新候选仍不等于批准采用；真实探针只做保全、无自动人审。离线测试的本机合成音频不证明新provider能力/音色质量，真实创建与真实合成资格继续pending。


## Qwen Flash当前人声资格主线

用户报告北京账户`qwen-audio-3.1-tts-flash`有100万Token免费额度、有效期剩71天；`cosyvoice-v3.5-flash`无可用免费额度暂缓。`qwen-audio-3.1-tts-next`的余额不用于本轮调用，也不实现其声景能力。原v1成功WAV/InvalidParameter/unknown/late及v3.5设计工程证据保持。新[独立验收](qwen-offline-final/results.json)仅证明离线工程，不代表真实供应商资格。

选择官方非流式[HTTP协议](https://help.aliyun.com/zh/model-studio/qwen-audio-tts-http-api)完成短句，不依赖创建自定义音色。`xieshurou_v3.1`（谢舒柔）是Flash支持的中文普通话[系统音色](https://help.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list)，不能与longxiaobai或设计voice_id混用。新建准确系统VoiceProfile，沿原Cue/台词来源、冻结请求及ProductionAuthorization执行；原候选和采用保留。

待授权单次调用：

- 地域：cn-beijing，Workspace：`ws-bbvmt4369h4054cj`。
- API：POST `https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer`，非流式JSON，不设置SSE Header。
- 请求体：`{"model":"qwen-audio-3.1-tts-flash","input":{"text":"你好。","voice":"xieshurou_v3.1","format":"wav","sample_rate":22050,"rate":1,"pitch":1,"volume":50}}`。
- 最多1次生成POST，成功响应后最多1次初始结果下载；下载不是新生成。无音色创建、WS会话、Next调用或模型切换。保留下载原WAV；实测固定占位头允许下述显式长度派生，接收要求PCM16/22050Hz/单声道、有界非静音和实际时长/采样/hash验证。新输出不兼容先保留原字节并停下，不静默转换。
- 凭据只取用户另行配置的受信`DASHSCOPE_API_KEY`；只向百炼API发送Key，OSS下载无认证且不跟随重定向。下载只接受文档示例的准确主机`dashscope-result-bj.oss-cn-beijing.aliyuncs.com`；若返回HTTP locator，显式改用HTTPS并记录原/下载URL hash，签名URL不落共享日志。未知主机拒绝并等待核实，不为兼容而放开任意OSS域名。
- 外发仅上述合成文字和协议参数，不发送真实录音/剧本/照片、VoiceProfile正文、完整ContextSnapshot或私人目录。
- 费用仅免费，不授权额外付费；用户已提供免费余额观察，实际调用前还需对应“用完即停”已开启且生效及新单次调用明确授权。公开[北京标价](https://help.aliyun.com/zh/model-studio/qwen-audio-3-1-tts-flash)为输入1.5元/百万Token、输出12元/百万Token，不按旧Cosy字符价估算，不使用Next免费额度。余额有效性/账户匹配及保护生效以当前用户确认记录，程序核验与供应商零费用保证均false、金额null。若状态变化或不明即停止，不用付费风险flag绕过。

```sh
# 审查摘要：不读凭据、不联网
node docs/evidence/p4b03/real-qwen.mjs
# 只在取得当前明确授权并满足免费条件后使用；当前不执行
node docs/evidence/p4b03/real-qwen.mjs --real --free-only --user-confirm-free-balance --user-confirm-free-stop-effective --output <不存在的新私有目录>
```

两项确认参数表达用户来源，不替代会话授权，也不证明控制台状态已由程序读取。缺确认、付费风险参数、模型/模态覆盖或fixture冒充账户确认在读Key前拒绝。余额/开关有更新或生效延迟，规则见[官方免费额度说明](https://help.aliyun.com/zh/model-studio/new-free-quota)。严禁自动第二次机会。

HTTP 200之外还须`finish_reason=stop`、供应商request_id/audio.id与严格最终字节接收及原/派生来源核验。request_id记录为供应商身份，音频ID与可得input_tokens/output_tokens/total_tokens进入持久Attempt事件；无缓存Token字段时不拼造旧Core usage。临时URL不是产物；失联/丢响应/下载失败保持unknown，HTTP鉴权或免费额度明确拒绝记录failed；无可靠任务查询/远端取消时不宣称支持，取消仅本地停止。

真实接收成功后只报告providerProductionQualified，最终providerQualified保持false。用户可在私有`restored-preview`副本上用生成的只读媒体/人审policy启动既有工作区，独立试听、批准与采用；探针不调用这些动作。随后对用户实际决定另建备份并隔离恢复核验，方可关闭最终资格。当前离线探针的合成音频、自动合成测试中的人审动作不代表真人审阅。

新运行原始媒体、SQLite、完整备份和日志只保存在仓库外新私有目录；Git证据仅收录脱敏JSON/散列/复现脚本。历史结果不覆盖。修改只涉及Qwen配置/适配、音频身份与完成守卫、事件白名单，无schema/锁/lease/通用路由变化；选择针对性、直接相关回归和隔离恢复，不重跑无关压力/浏览器矩阵，不调整Wan。


## Qwen首次真实WAV兼容与最终调用准备

[独立验收](qwen-wav-compatibility-final/results.json)、[原产物接收恢复](qwen-wav-compatibility-final/existing-qwen.json)、[真实字节合成协议候选](qwen-wav-compatibility-final/real-byte-replay.json)分别保留工程、真实来源/晚到事实及离线模拟边界。首次真实报告原hash为`63f27b04c600f998617ee0f50bb85116a250a22344fe49fc7223698886b73473`，HTTP200及input3/output13Token已记录；旧unknown/not-qualified不覆盖。用户试听头修正副本满意只为主观观察，不是正式人审。

原hash `83731ee098f0f9bb714fa52f1b84e041065ddc7928c53e69339f6806b7b06359`，45,908字节；派生hash `24c85ff687d54c57ab22a6022906f5cf2ca713f60e76a41048cec674167d927e`。PCM16/22050Hz/单声道、22,932帧/1040ms，PCM hash `d97acf90a98b742c82b422e372a84e8c4bae2e28edc7d1812b7a838bd5c42c80`；只修改偏移4～7、40～43，共8字节长度字段（其余字节保持）。共享算法未放宽inspectAudio；Qwen封装明确`qwen-tts-wav-lengths/v1`，Cosy保留旧schema/WS，v3.5仍仅严格原WAV。原始/派生字节、准确Cue/VoiceProfile/配置及真实HTTP身份在原Attempt新恢复副本接收为late，无候选、人审或采用；两种OS恢复与可信读取可查上述结果。

双形态离线候选复用实际原字节，HTTP协议/新Attempt/供应商身份明确为合成；origin记录实际原报告、原Attempt及原remote ID与hash，不将新合成事件冒充真实调用。候选各1、人审0、Selection空，普通入口批准/采用拒绝；恢复保持原/派生关系、事实和预览。合成字节测试另验证独立批准采用与其后恢复，不能作为用户对真实候选的决定。

无需新调用即可证明本原件兼容、来源和恢复。最终真实资格仍需新的有效Attempt形成provider→接收→候选，用户对准确候选独立批准/采用，再核验其后备份恢复。修复后为Ready for Final Real Call；本轮真实调用0，禁止自动第二次机会。

下一轮仍使用上节冻结的北京空间、Flash/xieshurou_v3.1、“你好。”及WAV22050/rate1/pitch1/volume50；仅一次POST/最多一次初始下载，外发范围和仅免费条件不变。用户须重新明确批准这一次，并确认本模型账户当前免费额度有效且足够、用完即停已开启生效；程序不能验证供应商零费用保证，金额未知仍null。命令flag不代替授权；未经确认不执行上述真实命令。

成功后停止在独立候选，用户执行 `npm run workspace -- <新私有输出>/restored-preview <新私有输出>/review-policy.json`，使用临时本机访问链接进入/audio、试听准确候选，分别执行批准和采用；探针/Agent不执行。用户决定后再用 `node src/backup-cli.mjs create <新私有输出>/restored-preview <results.json中的projectId> <另一个不存在的私有备份目录>`，由受信离线验收核对真实候选/两份字节/用户决定和Selection，并禁该原数据根/禁网络恢复至新目录。最终providerQualified必须写新独立结果，不能改原探针报告。
