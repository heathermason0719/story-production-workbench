# 富文本编辑器首次试写交付

这是基础编辑器节点，不是 MD/TXT/DOCX 全包完成。Tiptap 3.32.0、prosemirror-markdown 1.13.9、markdown-it 15.0.3、esbuild 0.28.2 已锁定；运行只加载本地 bundle，无 CDN 或付费/闭源扩展。60 个实际安装包的完整许可保存在 [editor.LICENSE.txt](../../../../web/editor.LICENSE.txt)，包括构建依赖；[锁定清单](dependencies.json)另列未安装的平台可选包。许可为 MIT、BSD-2-Clause、PSF-2.0、Python-2.0，不能把顶层 MIT 当作全部许可。

## 有效验证

- [专项 Chrome](browser.json)：9 项通过。正文打开/缩放/切视图零写入；对白局部修改、格式与撤销重做；组合期间修改不自动保存，结束后可保存/撤销；查看版本、比较和人审排版；关闭重开继续并恢复选区；明暗/窄屏；不兼容原文只读；Markdown 标题快捷、退格、粘贴换行；无浏览器异常或观察到的外部请求。组合和粘贴为合成事件回归，不能等同真人 IME 或系统剪贴板验收。
- [既有完整 UX](ux-browser.json)：10 项及命名弹窗重入增查通过，源码一致。合成执行器包含 7 轮讨论与 1 次写作，真实账号读取/模型调用均为 0。涵盖讨论材料引用、配置隔离、unknown 不重发、候选不覆盖草稿、批准/采用分离及旧写作间兼容。
- `node --test tests/studio-*.test.mjs tests/writing-client.test.mjs tests/editor-format.test.mjs`：39 项通过；最后只读状态显示修正后，直接相关 19 项再次通过。
- `node --test tests/drafts.test.mjs tests/collaboration.test.mjs tests/revision-names.test.mjs tests/workspace-application.test.mjs tests/review-storage.test.mjs`：32 项通过。
- `node --test tests/session-reentry.test.mjs tests/session-permissions-media.test.mjs tests/discussion.test.mjs tests/discussion-service.test.mjs tests/discussion-codex.test.mjs`：44 项通过。
- delivery 中五项有界核心 smoke：5 项通过；`npm run build:editor`、`npm run check`、`git diff --check`通过。check 仅语法，不称 lint。

[明亮](light-editor.png)、[暗色](dark-editor.png)、[窄屏](narrow-editor.png)、[人审](review.png)、[只读保全](unsupported-readonly.png)截图来自独立 Chrome 合成作品，已实际查看。旧供体与原样 vendor 未改，数据库/text-v1/会话权限未改。未运行无关全套压力、全仓供体核验或真实模型资格。

## 保留的失败与边界

运行物在 `tmp/u2/editor/browser-01`～`browser-06`、`browser-final`、`browser-visual-final` 及 `tmp/u2/ux-rebuild/browser/editor-01`～`editor-03`、`editor-final`、`editor-visual-final`。已保留页面加载等待/测试选区时序失败，以及实际修正的列表末尾空行、粘贴换行、人审正文宽度/嵌套列表及只读误显冲突操作问题；一次完整 UX 行为全通过但许可证文件在运行中改变，源码一致性未通过，最终已在冻结源码上完整复验。最初 localhost 监听被沙箱 EPERM 拒绝，随后经宿主权限运行成功。SQLite ExperimentalWarning 为现有 Node 环境提示。

真人中文输入法、用户持续试写、正式宿主接通仍待验。正式服务未被停止或重启；新资源路由需新宿主代码，不能把独立合成预览当正式已接通。MD/TXT/DOCX 完整进出仍按原计划继续，当前仅沿用原文 TXT 下载；无源码编辑、选区 Agent、标签页、复杂 Word 或整体 UI 重建。底层日志保留，诊断入口后续。
