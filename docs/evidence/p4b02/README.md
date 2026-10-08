# P4b-02 声音工程证据

本目录只记录最小人声生产与非人声显式接收的可复现合成工程证据。执行边界和gate见[delivery](../../delivery.md#p4b-02-人声生产与非人声素材接入)，字段见[domain](../../domain.md#p4b-02-人声与非人声接收合同)。真实人声供应商资格与Alpha仍未成立。

## 复现

固定 `.node-version` 的Node v22.23.2，无npm依赖。需要目标macOS已安装`/usr/bin/say`的Tingting声音、已有Chrome、ffmpeg/ffprobe以及sandbox-exec宿主能力。使用合成台词“你好。”；本机声音引擎输出WAV，禁止联网/付费服务/真实资产。接收支持RIFF/WAVE PCM16，具体边界由domain维护。

```sh
node --test tests/audio*.test.mjs tests/local-audio.test.mjs tests/workspace-audio.test.mjs tests/workspace-local-audio.test.mjs
node docs/evidence/p4b02/browser.mjs
node docs/evidence/p4b02/local-browser.mjs
node docs/evidence/p4b02/demo.mjs
npm run evidence:p4b02 -- <新的结果目录>
```

验收器要求新目录，写入results.json与两组双作品截图，不覆盖旧结果；绑定全部实际实现、测试、合同与验收脚本hash并核对运行期间不变。输出含命令、退出码、原始日志、断言/测试统计、七项隔离变异、工具版本和限制。最终目标与已保存结果由[证据索引](../README.md#e36-p4b-02-人声与非人声最小工程链)和CURRENT定位。

## 证据组成

- `codec-*`：离线已安装声音的合成探针、实际WAV及原始元数据。浏览器/PCM实际解码与非静音，不等同真人听感、台词读音/音色达成验收。
- `tests/audio*.test.mjs`：准确重复台词/Voice/Cue/相邻集与作品，当前依赖/明确retain，实际人声与manifest交叉核验，正常/失败/unknown/cancel/late，无自动重提；双worker、八进程重放、受理后SIGKILL和五表升级/事务故障。
- `tests/local-audio.test.mjs`、`tests/workspace-local-audio.test.mjs`：三类非人声原字节、来源许可/身份、人审/CAS、伪造拒绝、备份关系校验及超过1MiB JSON的合法WAV接收。
- `browser.mjs`：双形态准确需求、两个目标、局部返修三候选、独立拒用/批准/采用、慢读取防人审刷新竞态、WebAudio全PCM解码、关页/服务重开。
- `local-browser.mjs`：显式文件选择器、原WAV一致、HTML audio可播放/时钟推进、同需求两份与重开后第三份、旧采用保留；独立宿主SIGKILL。静音播放用于工程解码，未声称人工试听。
- `demo.mjs`、`restore.mjs`：原图片/本地图片、视频及声音生成/三类非人声共同备份，short/serial × 禁原根全禁网络/仅localhost四组，全表/字节/查询相等，旧unknown/取消/晚到保留，恢复后继续声音生产和接收并分别人审。
- `verify.mjs`：本包、相关图像/视频/P2/P3、当前全套、五项原smoke、语法、当前双声音浏览器与混合恢复、原生成图/本地图/视频浏览器及原本地图/P2控制恢复、针对共享接收/声音身份/时基/备份的变异。

## 失败与边界

`development-*`与`host-*`保持首次事实，不重写为通过。已发现并修正：声音解码错误未纳入受控终态；系统语速相差1可输出相同音频，改为范围内两端交替并记录；初版工作区导入HTTP沿1MiB而不能接收合法WAV，补23MiB专属路由和大文件回归。默认沙箱不能启动Chrome时转宿主运行同一合成测试，未移除gate。初版浏览器探针尝试fetch Blob被既有CSP阻止，改为从原同源字节接口取数据进行WebAudio验证，未放宽产品CSP。

复用限于`media-runner`和`media-reception`内已稳定的准备/查询/接收及来源守卫；三个媒介的真实性、配置、时间/来源规则保持独立。当前回归覆盖实际改变风险，不声称本轮重跑旧P0百轮或P1f/P2i阶段组合。原历史验收日志/脚本保留，不把其旧变异源码补丁当新目标证据。

未实现真实TTS/provider资格、真实非人声素材许可验证、真人创作/表达评价、EditPlan、连续播放/混音/口型/字幕/NLE。Tingting是固定mock渲染声音，不证明准确VoiceProfile的目标音色可生成。没有真实调用、材料外发、供体修改、资产迁移或Git历史/发布操作。

首次统一验收`acceptance/results.json`保留：本包56项、相关97项、smoke5项及全部浏览器/隔离恢复通过；当前全套366项中项目bootstrap并发用例一次失败，旧断言未输出子进程详情。保留失败并增加断言诊断后，对同一实现运行30轮×8进程初始化均通过（`bootstrap-diagnostic.log`原始输出，退出0），未据此臆测根因或修改产品锁策略；最终统一复验另存新目录，若再次失败会包含实际子进程错误。另一个未检出的变异是脚本仍替换共享接收中较早的同名错误点，未移除候选守卫；新脚本限定准确守卫表达式，不改产品以迁就变异。
