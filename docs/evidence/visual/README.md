# 视觉供体代码审计证据（2026-09-22）

目标目录：`/Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise`。本报告只读审计其可继承能力与边界，不修改供体、不实现新产品。代码版本标识为 `backend/main.py:43` 的 `VERSION = "2.3.5.4"`；46 个审计源文件 SHA-256 及审计后比较见 [source-hashes.json](source-hashes.json)，全部未变。以下源码位置均相对此目标目录。

**结论：视觉资产和镜头工作流具有可迁移价值；现状不能直接当作两人共享、可靠批量生产的服务。** 离线基线全绿，但实测有项目路由串写、明文凭据暴露、并发编辑覆盖、取消收尾覆盖以及配置和 mock 边界缺陷。60 集 1800 镜的合成入库可完成，只证明这一规模的入库/状态查询能工作，不能代表实际生成吞吐、浏览器体验或连续运行稳定性。

## 执行范围和隔离

- `isolate.py` 仅复制 backend/frontend/tests/docs 的指定文本扩展名及 README、requirements、run.py 到 `/private/tmp/visual-audit/source`；未复制或读取真实 `.env` 内容、data、Git、缓存、用户媒体。
- 临时 venv `/private/tmp/visual-audit-venv`，使用 bundled Python 3.12.14、macOS 15.7.4 x86_64。系统自带 Python 3.9.6 不满足 README 的 3.10+，未用于测试执行。
- 依赖安装阶段仅下载 Python 包：FastAPI 0.141.1、Starlette 1.6.0、httpx 0.28.1、Pydantic 2.13.5、OpenAI 3.17.0、Pillow 12.3.0、python-docx 1.2.0、pypdf 6.10.0、imageio-ffmpeg 0.6.0。已完成安装（exit 0）；精确版本见 [environment-freeze.txt](environment-freeze.txt)。安装过程日志不保留。requirements 只有下限，无锁文件，因此这次环境不能视为供体作者原始环境。
- 执行阶段 `env -i` 清空继承凭据，设置临时 HOME、`PYTHONDONTWRITEBYTECODE=1`，通过 [sitecustomize.py](sitecustomize.py) 的 Python audit hook 阻断 socket 连接/域名解析/sendto、subprocess/os.system/posix_spawn，并阻止供体目录文件写入。自行验证触发 `AUDIT_BLOCKED: socket.getaddrinfo` 和 `AUDIT_BLOCKED: subprocess.Popen`。这是针对已审查 Python 测试的进程内隔离，不声称是可抵御任意本地恶意代码的 OS 沙箱。
- 原测试自己分别设置临时 DATA_ROOT_OVERRIDE 和 MOCK_MODE。新增探针也独立临时 DATA_ROOT。只用合成图片、台词、假 key；未启动真实服务器或供应商、CLI、ffmpeg；未调用收费接口。ASGI TestClient HTTP 链路是真实应用路由，中间件/数据库均执行。
- 新增探针不用 TestClient lifespan 自动启队列；只显式验证生产队列函数，把 `_spawn_worker` 替换为记录器，避免供应商子线程。原回归/E2E按原有 lifespan 执行，未改其代码。

主要命令（cwd 均为 `/private/tmp/visual-audit/source`，文件路径按本机记录）：

```sh
/Users/xiaobaimac/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 -m venv --system-site-packages /private/tmp/visual-audit-venv
/private/tmp/visual-audit-venv/bin/python -m pip install -r /Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise/requirements.txt
python3 /Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual/isolate.py

env -i PATH=/private/tmp/visual-audit-venv/bin:/usr/bin:/bin HOME=/private/tmp/visual-audit PYTHONPATH=/Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual PYTHONDONTWRITEBYTECODE=1 /private/tmp/visual-audit-venv/bin/python tests/test_regression.py
env -i PATH=/private/tmp/visual-audit-venv/bin:/usr/bin:/bin HOME=/private/tmp/visual-audit PYTHONPATH=/Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual PYTHONDONTWRITEBYTECODE=1 /private/tmp/visual-audit-venv/bin/python tests/test_e2e_v1_4_26.py
env -i PATH=/private/tmp/visual-audit-venv/bin:/usr/bin:/bin HOME=/private/tmp/visual-audit PYTHONPATH=/Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual PYTHONDONTWRITEBYTECODE=1 /private/tmp/visual-audit-venv/bin/python /Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual/probe.py
/Users/xiaobaimac/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --check frontend/app.js
```

| 执行项 | 结果、退出码 | 证据与限制 |
|---|---|---|
| 原 regression | 42/42，exit 0 | [regression.log](regression.log)。是 HTTP+SQLite 回归；日志有故意不完整 queued payload 被后台 worker 报 `prompt` 缺失，suite 未将所有后台任务结果计入失败。 |
| 原 E2E | A–E 5 场景，exit 0 | [e2e.log](e2e.log)。A–D 为 TestClient 与合成数据库资产，E 仅 app.js 字符串审计；没有真实浏览器。 |
| 新增探针 | 最终 exit 0 | [probe.py](probe.py)、[probe-results.json](probe-results.json)、[probe.log](probe.log)。最初一次因未捕获重复集号的 SQLite 异常而 exit 1，保留 [probe-initial.log](probe-initial.log)；之后把预期异常改用 raise_server_exceptions=False 记录 HTTP500，未改供体。 |
| JS 语法 | exit 0 | `node --check`；不等于交互、布局或用户流程验收。 |
| 60集/1800镜 | 上传200；状态200；1800镜落库 | 规模是60×3场×10镜=1800镜的独立合成探针，不是主方案未来60×20=1200镜的验收。最新耗时见 probe-results，约入库0.08秒、refs-status0.05秒；无媒体/生成/多人负载，不是性能承诺。 |

原42项覆盖分组：上传/beat/JSON/MD及拆分导入、错误消息、空镜头（`tests/test_regression.py:117,605,689,790,1091,1204,1287,1297`）；行编辑释放/重新占用/模式隔离/重排及原始编号（`:130–166,560–592,1223,1246,1309`）；道具CRUD与图像参数/缩略图/路径穿越（`:208,487,575,950,1064,1082,1265`）；任务活跃状态、跨项目ID、网络暂错、全局LLM并发、删除/重导入取消、未知kind（`:327,394,419,855,915,1131,1152,1177`）；跨集前情/首镜/模式/尾帧陈旧检测（`:352,516,1027,1193`）；删除引用和结构替换（`:266,1104`）。入口 `:1377` 按独立/改状态分组执行。

## 核心对象和工作流

| 能力 | 真实代码及关系 | 可继承边界 |
|---|---|---|
| 标准剧本入库 | `main.py:1056 upload_script` → `services/script_ingest.py:278 _ingest_raw_script` → parser → `:144 _build_script_structure`。JSON/MD中JSON、文本、docx/pdf文本抽取；JSON支持先角色/场景框架后补集。 | 推荐复用解析/验证/映射经验；必须补重复编号、时长范围的入口校验和稳定跨系统ID。 |
| 项目存储 | `project_meta.py:35–42,130`：data/scripts/uuid8-title/project.db + project.json，机器runtime.json；每项目整数子ID从1开始，ContextVar选库。 | 数据边界清晰，但整数ID不能跨项目独立使用；项目文件夹拷贝也会遇到 manifest script_id 冲突，`project_meta.py:206` 重建索引会保留前者忽略后者。 |
| 当前有效schema | `migration_v2.py:45 PROJECT_DB_SCHEMA` 才是新建项目真源；scripts→episodes→scenes→shots/script_lines，角色/场景/道具按script关联；images为owner_type/id多态；videos→shot；selected/base/tail-frame等为整数引用；refs/lines/config为JSON。 | `db.py:46 SCHEMA` 是旧schema，含FK但并非新建库执行源。新库实测六个主要表 `PRAGMA foreign_key_list` 全空。关系大部分由业务代码维护，不能因 `db.py:270 PRAGMA foreign_keys=ON` 推断有约束。 |
| 镜头与行 | `services/script_ingest.py:190` 按beat建omni shot；`routes/lines.py:111 create_shot_from_lines` 手工组合/释放行；omni/fcfe各自占用列。`routes/episodes.py` 保留启发式拆镜接口。 | 双模式、行池、原始/当前集镜号值得保留。无统一修订ID，数组快照更新不适合无冲突共享编辑。 |
| 角色/场景/道具资产 | `main.py:4341–5676` CRUD/base/diff/upload/voice；`services/image_gen.py:183 _update_owner_after_image`；image role、label、star、base_image_id。 | 图像历史、人工主选、变体标签、角色声音参考均已有可用领域逻辑；道具没有与角色/场景同等JSON结构化自动关联合同。 |
| 结构化引用 | `main.py:1643 _find_asset_image_for_variant` 按角色/地点名字找到资产，variant精确匹配image.label，取最新匹配；`:1733 auto_link_refs`写omni_refs并带声音；`:1919 refs-status`报告缺失。 | 能自动装配已有资产；依赖可变名字/标签，未形成稳定asset-variant ID及批准版本。自动关联不是视觉一致性检测或艺术审核。 |
| 前端工作台 | 9251行原生JS，单state `app.js:5`；首页/项目 `:3973,4082`；Tab `:3163`角色、场景、道具、omni、fcfe、导出。分集/行池 `:5114,5782`，抽屉 `ShotExpansion:57`，引用 `:6878`，视频候选画廊 `:6965`，批量 `:5430`。 | 可借鉴交互结构和已有修复；局部DOM/指纹更新/展开token说明作者处理过大集卡顿，但没有浏览器测试支持当前完整可靠性。 |
| 自动保存与轮询 | `app.js:800 _makeShotAutoSave` 600ms防抖；`:466 api`自动附项目query；任务面板`:2832`每1.2秒，shot/asset/owner有独立轮询与局部刷新。 | 没有用户身份、编辑锁/修订冲突判定/共同审定状态，两个浏览器不具备安全协同语义。 |
| 更新剧本 | `main.py:1399 update_script_content` 全量替换结构，保留同名角色/场景库；`:2130 import_episode_json`同集号删旧建新；`:2170 import_scene_json`同场号删旧建新；`:2007`手动级联删除元数据。 | 已生成镜头、图像、视频的元数据会被重导入删除，不能当作非破坏性“同步新版创作”。文件与元数据也不是统一事务/版本历史。 |

## 供应商、队列和本地工具

- 图像：`clients/gpt_image.py:379 text_to_image,399 image_edit,432 submit_image_task`，OpenAI兼容generations/edits；万擎按已知URL切同步适配；异步submit→poll→download。`services/image_gen.py:439`单次调度，队列worker `:286`，结果落images。真实响应、收费、模型质量均未验证；回归万擎路径为假httpx响应。
- 视频：`main.py:2866 _resolve_video_client,3048 generate_shot_video_v2`支持Seedance、Kling、Wanqing、Dreamina CLI。omni多参考/首尾帧模式、provider特定ratio/resolution；Dreamina明确拒绝fcfe（`:3059`）。单次真实提交发生在job落库之前（`:3159–3219`），崩溃于提交后写库前存在远端任务丢踪/重提风险（静态，未崩溃复现）。
- LLM：`clients/llm.py:64 _get_config,186 chat,205 chat_vision`支持OpenAI/Anthropic兼容；`:175 _llm_gate`进程级按api_key信号量，可跨项目控制LLM并发，原测试覆盖。图像/视频不是同样的全局key限流。
- Dreamina：`clients/dreamina_cli.py:43 _run`为参数数组subprocess，无shell=True；`:71,87`列/建会话；`:148 submit_omni_task`需1–9张本地图片，CLI时长clamp4–15s；`:185 query_video_task`下载临时cache；`:209 download_video`复制；`:231 extract_last_frame_url`调用系统或imageio ffmpeg。是依赖外部安装/登录态的本地适配器，未运行或确认安装、认证、服务可用性。会话选择只在前端`:5604`及localStorage中管理，不是多用户隔离。
- 资产服务：`clients/volc_asset.py`和`main.py:5029,5481`使用火山AK/SK上传资产，未触发真实上传。服务端文件选择 `main.py:6016`用osascript/PowerShell/zenity，本次未启动；暴露该路由会在服务器电脑弹窗，不能等同远端浏览器选客户端目录。
- 队列：`job_queue.py:31`runner注册、`:131 _tick_project`每项目每池限额、`:268 start_queue_dispatcher`2秒daemon循环；`:202 resume_orphan_jobs`重启running；`main.py:3932 cancel_job`用failed+error表示取消，没有独立cancelled状态或远端取消；`:3889 retry_job`只在有task_id时查询同任务。queued/running/done/failed保存在SQLite；不含lease、幂等提交键、worker所属、取消令牌和状态CAS。
- 视频worker `main.py:3305`约30分钟轮询；轮询/下载暂错分别累计30次，尾帧失败不阻主结果，删除owner有存在性守卫。图像同步提交没有初始status检查（`image_gen.py:313–340`），正在请求期间取消不是中止远端生成。

## 实测缺陷与可达条件

下表的“HTTP”均执行真实FastAPI路由+中间件+SQLite，但经内存ASGI传输，不是向用户正在运行的服务发送请求。所有key、路径和媒体均为合成。严重度面向两位创作者共用局域网实例；未据此声称公网已暴露。

| ID / 优先级 | 结果与可达条件 | 源码证据 / 复现条目 |
|---|---|---|
| V01 / P1 数据和凭据可直接下载 | 无认证GET `/files/scripts/<项目目录>/project.db`返回200、SQLite头；下载副本可读全套合成api_env key。恶意Origin响应仍`Access-Control-Allow-Origin:*`。需要能连接应用且知道目录；媒体URL中本身暴露目录。默认监听局域网加大可达面。 | `main.py:56 CORS,*;509 StaticFiles(DATA_ROOT)`，`run.py:63 HOST=0.0.0.0`；probe `static_database_exposure`。现有thumb路由防db下载（`routes/thumb.py:33`）不保护/files。 |
| V02 / P1 API脱敏可绕过 | HTTP PUT项目title返回200及完整api_env字典；GET专门api-env接口仍原文返短key（<=12）和未列入集合的WANQING_API_KEY。需可访问API；无需secret unlock。 | `main.py:1552 update_script` SELECT*返回`_resp(result)`，与`:1351 get_script`显式pop不同；`:1210 SENSITIVE_KEYS,1218 length>12`。probe `metadata_update_secret_leak`,`api_env_mask`。WANQING拼名并非当前UI主用WQ字段，但接口允许任意键，真实短key也会泄露。 |
| V03 / P1 跨项目明确query被忽略 | A有独有shot ID、B没有；HTTP PUT `/api/shots/{A-id}?script_id=B`回200，A.notes被修改。不是仅调用内部helper；中间件先全库反查得到唯一A，仅sid为空才读query B。B旧/错误ID、跨项目切换残留请求或外部客户端均可触发。 | `main.py:77–94 _project_env_middleware,101 _lookup_script_id_by_subentity`；probe `project_query_overridden`。两项目都有同一ID时会退query，原测试主要覆盖的是这一碰撞情形。 |
| V04 / P1 两作者编辑静默丢失 | 两端都读取同一lines；A改首行并PUT成功，B用旧快照加行再PUT成功；最后首行恢复旧文本，A修改消失，无409。无需并发线程，只需先读后写交错即可。 | `main.py:1618 update_shot`，`app.js:800–829 _makeShotAutoSave`累积edits、发整个lines；probe `two_creator_lost_update`。没有修订号/条件更新。 |
| V05 / P1 配置“原子fallback”在client层失效 | 项目只设LLM key，进程有全局base/model。project getter针对同组缺字段返回None，但llm `_env`再回退os.environ，实际组合项目key+全局endpoint/model。仅配置解析，未发网络。可能将项目请求和key送到另一配置的endpoint。 | `project_env.py:86 get_project_env_var` vs `clients/llm.py:39 _env,64 _get_config`；gpt_image`:16`、seedance`:17`同模式。probe `atomic_config_fallback_bypass`。此外_CONFIG_GROUPS的SEEDANCE/WANQING命名与UI VIDEO_*/WQ_*并不完全相同。 |
| V06 / P1 mock总开关不约束LLM | MOCK_MODE=true且存在key时，`llm.chat`仍进入真实OpenAI兼容transport分支。探针只把该分支替换成假返回并记录被调用，未调用收费服务。 | `clients/llm.py:186–203`不检查MOCK_MODE；probe `llm_mock_mode_does_not_gate_calls`。因此本次不能只依靠原tests的MOCK_MODE，清空凭据和网络阻断是必要隔离。 |
| V07 / P1 取消可被在途成功覆盖 | 先HTTP cancel获200，DB确实failed；再模拟已在途provider完成，调用生产`_save_image_job_done`，DB变done，error仍“用户手动取消”，且新增image。模拟的是生产worker调用的收尾函数，不是对DB手动改回done；未声称真实远端取消。 | `main.py:3932`，`services/image_gen.py:248–275`只查owner存在，不查job仍running；视频收尾`main.py:3488–3520`类似无状态CAS（后者静态）。probe `cancel_overwritten_by_completion`。 |
| V08 / P1 多调度器会重复派发同一job | 两线程执行同一生产_tick_project；仅在cap读取插barrier让两者读到同一queued快照，spy替代spawn。相同job被spawn两次：第二次UPDATE rowcount=0仍启动。可达条件是同一库有多个调度器：startup函数没有单例/停止，反复lifespan会启动多个永久线程；多服务进程也会各自调度。**不声称默认单进程只启动一次就必然出现。** | `job_queue.py:138 queued SELECT,170 guarded UPDATE但不检查rowcount,173 spawn;268–286 每次start新线程`；`main.py:153` startup；probe `duplicate_dispatch_same_job`。原回归反复lifespan的日志确实重复打印调度器启动，未把这个生产风险当作原测试失败。 |
| V09 / P2 恢复/重试绕过限额 | 设置cap函数返回1，3条running orphan仍立即spawn3次。是恢复函数实测和spawn spy，无真实进程重启；实际重启从SQLite恢复即走此函数。retry及普通单镜生成也直接启动worker，静态可见不经过cap。 | `job_queue.py:202–237 resume_orphan_jobs`；`main.py:3889 retry_job,3218+单次生成`。probe `orphan_recovery_cap_bypass`。既有“批量受cap”不能泛化所有入口。 |
| V10 / P2 选择资源允许悬空引用 | HTTP select-video/987654返回200，shot.selected_video_id存不存在值。不存在外键，只有UI通常送合法值。可影响only_missing过滤和前后镜头关联。 | `main.py:4025 select_video`，`:4018 select_image`同模式；有效schema `migration_v2.py:84`；probe `dangling_selected_video`,`actual_v2_foreign_keys`。 |
| V11 / P2 非法剧本语义穿透到不同层 | 同ep_num重复：parser接受，但上传API最终500（UNIQUE冲突），新项目正确清理，项目数不变；**没有实际落库错误refs**。单独duration=-9：API上传200且shots.duration=-9.0（`probe.py:upload`先断言HTTP200，才返回script_id继续查库，故不是直接INSERT产生）。 | `migration_v2.py:263 UNIQUE`，`services/script_ingest.py:307–318 rollback cleanup`；`parser.py:556–563`仅float转换，`script_ingest.py:_build_script_structure`存值。probe `duplicate_episode_ingest`,`negative_duration_ingest`。 |
| V12 / P2 real模式缺配置仍出mock“视频” | MOCK_MODE=false、Seedance无key、有合成本地图：generate-video-v2返回200、provider=mock、扩展名.mp4但内容为PNG。标星后普通export与export-zip均200，ZIP内仍该PNG假mp4，无格式检查。 | `main.py:3153–3155`条件`is_mock or not client.is_available()`；`:3246 _v2_mock_fallback`；`clients/seedance.py:67 _mock_generate`直接复制图；`:6099,6155`导出。probe `real_mode_unconfigured_video_mock`,`export_synthetic_mock_asset`。这是缺配置路径，不是正常供应商出片质量结论。 |

## 导出和跨仓入库

- `main.py:5956 _compute_export_plan`默认只取 `videos.is_starred=1`，include_all时取全部；并非每shot的selected_video_id。按ep_num、scene数据库ID、shot_idx、生成时间/ID排序；同镜多个标星候选全导出。包含omni/fcfe两模式，查询没有mode过滤。导出时长来自videos.duration，未读取真实媒体探测结果。
- `main.py:6099 execute_export`将片段copy到用户提供的**服务器路径**，路径为项目/第N集/集-场-镜-序号.ext，已存在同名文件会copy2覆盖；`main.py:6155 export_zip`临时ZIP及响应后清理。无合成成片、字幕/音频混合、时间线/剪辑工程、交付验证或正式版本清单。
- `docs/pr_plugin_design.md`是设计材料，不证明存在Premiere集成；当前routes枚举只见片段拷贝和ZIP。
- 主线程提供的合成桥接 `../bridge/synthetic-export.json` 与 `.md`，各自HTTP上传和再上传均200：每项目2集、2镜；每镜required_refs精确为“小林/常服”和“书房/日”；refs-status各required=2/linked=0，两项都明确缺素材。两格式形成相同关系，重复上传分别新建不同script_id而非去重更新。记录在probe的两个bridge_ingest条目中。供体未创建/验证真实视觉资产。
- 原E2E A用手写假PNG头/假MP3入库验证label与variant匹配、自动配图+声音，再把refs-status变绿（`tests/test_e2e_v1_4_26.py:45`）；能证明引用逻辑，不能证明这些文件可播放、实际视觉一致或音色正确。

## 文档和实现偏差、继承建议

- README标题V1、目录称全局duanju.db；实际每项目project.db（`project_meta.py:1–24`）。README“五步”及“双格式”没反映结构化JSON、拆分导入、双模式、任务队列/四视频provider、道具、声音、批量、导出等现状。
- README“永不删”的抽卡表述与 `main.py:5843 delete_image,5887 delete_video,1377 delete_script,1399 update-content`不一致：可显式删、强制清引用、重导入删元数据、删项目rmtree。不能据README承诺可追溯全历史。
- `project_env.py`声称组原子fallback，但client第二次fallback绕开，已有实测V05。`image_gen.py:289`注释称worker有with_project_env装饰，函数本身没有；主要启动通过job_queue._spawn_worker预设上下文，因此不能脱离dispatcher直接复用并假设它自带上下文。
- `db.py`旧SCHEMA有外键不代表有效v2库有FK。明确执行链是 `services/script_ingest.py:create_empty_project` → `db.init_project_db`（`db.py:319`）→ `migration_v2.init_project_db`（`:268`）→ `conn.executescript(PROJECT_DB_SCHEMA)`（`:273`）；该schema的episodes/scenes/shots/videos等定义仅有整数列，没有REFERENCES。不是本次连接忘开foreign_keys；`db.get_conn`实际上已ON，只是无约束可执行。`main.py:2009`作者注释也明确“v2 schema 没 CASCADE，手动”。未推测作者为何省略FK。
- 可继承程度较高：JSON/文本解析和详细错误提示、line/shot双模式占用、角色/场景变体+声音引用、素材缺失反馈、图像/视频历史和主选交互、分集/镜头工作台、局部DOM更新经验、provider适配分层。
- 需修复后继承：显式项目路由、凭据/文件暴露面、共同编辑冲突、生成与取消状态机、统一任务限额/幂等与恢复、真实mock边界、配置一致性、有效媒体验证和交付合同。
- 不宜直接继承为两作者工作流承诺：现有单机状态/localStorage secret unlock、按名字匹配的可变引用、重导入的删除重建语义，以及没有审定版本/稳定ID的原地修改。此处只是供体边界，不提出新产品整体架构。

未验证：真实LLM/图像/视频provider协议及额度/费用、Dreamina登录或会话、本地ffmpeg和尾帧实际质量、真实成片/声音一致性、浏览器整流程/布局/键盘与拖动、迁移真实旧库/备份恢复、服务硬重启/断电、两台设备共同使用、30–60集长期媒体存储和批量生成负载。静态指出的风险已分别标明，不能用现有42个回归全部通过替代这些验收。

主审计补充：上述本报告隔离测试未执行ffmpeg；其后 [bridge B10](../bridge/README.md)另以本地合成视频运行原抽帧函数，证实函数可运行但提取点比末帧提前约1秒。完整provider/worker链路及真实素材质量仍未验证。
