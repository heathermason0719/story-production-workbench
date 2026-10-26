# U2 编辑器与文件进出交付核验

同一 main 分支接续 b45dde7。新增本地 MD/TXT/DOCX 预览导入、新文稿草稿保存、当前草稿/准确历史版本导出；没有新正文存储、后端接口或数据库迁移。原有编辑、自动保存、版本、比较、人审及助手保留。原工作台使用原端口与作品库；不提供另一个体验包或预览入口。

- [文件浏览器](files-browser.json)：实际选择文件、预览取消零建稿、TXT/DOCX 新稿保存、准确历史与草稿分别下载、只读 Markdown 原字节导出；Escape 关闭再打开导出层通过。明暗主题、390 宽度与导入后的实际界面见本目录截图。测试宿主/独立 Chrome 在 finally 关闭，文件只在仓库 tmp。
- [转换](conversion.json)：DOCX 基础格式、从 3 开始的编号/嵌套列表导出重导；独立手写 OOXML 的标题、对白换行、连续空段和边缘空格按预期比对；含表格明确拒绝；尾行换行保留。另用 macOS `textutil -convert txt -stdout` 独立读出实际浏览器下载的 DOCX，正文完整；不据此宣称 Word 原样版式或真人验收。
- [编辑专项](editor-browser.json)：未编辑/缩放/切视图零写入、局部对白与格式、选区/撤销重做、合成 composition、关闭重开、独立版本/人审和明暗/窄屏等 9 项通过。此轮位于最后的导出弹窗收尾、错误文案调整之前；编辑适配器和转换内核此后未变，不把旧 bundle hash 冒充最终 hash。
- [既有 UX 与助手](ux-browser.json)：最终源码绑定一致，10 项及会话重入增查通过；合成写作 1 次、讨论 7 次，不读取真实账号或调用真实模型。历史、参考、草稿、批准/采用分离保持。

行为测试：`node --test tests/studio-*.test.mjs tests/writing-client.test.mjs tests/editor-format.test.mjs tests/document-files*.test.mjs tests/drafts.test.mjs tests/collaboration.test.mjs tests/revision-names.test.mjs tests/workspace-application.test.mjs tests/review-storage.test.mjs`，79/79 通过。包含创建/保存已接受但丢响应后的同键恢复、无重复文稿、旧稿不变、无版本/采用副作用和存储不可用时零写入。最末转换错误提示修正后，文件/导入恢复/格式 14 项复验通过。

5 项核心 smoke：`node --test --test-name-pattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent' tests/core.test.mjs tests/revisions.test.mjs tests/review-storage.test.mjs`。`npm run build:editor` 与 `npm run check` 通过；后者只是语法检查。普通源码差异检查通过；生成 bundle 中合法字符串和原样第三方许可证的行尾空格保留，不为通过空白检查改变它们。

依赖锁定见 [全部直接/传递清单](dependencies.json)，完整声明见 [editor.LICENSE.txt](../../../../web/editor.LICENSE.txt)。本轮 Mammoth 1.13.0 BSD-2-Clause、docx 9.14.0 MIT、DOMPurify 3.4.17 选择 Apache-2.0、JSZip 3.10.2 选择 MIT；其他依赖逐项记录，保留实际许可证，未假定顶层 MIT 覆盖传递依赖。运行使用本地 bundle，无 CDN、付费转换或闭源 Tiptap 扩展。

失败与限制：早期转换测试检出空格被 Markdown 吞掉，已加入带格式空格/制表符保全；文件下载被原全局导航拦截，已修复并以实际落盘验证。一次尾行测试表达式转义错误已修正；一次 UX 运行期间源文件变化导致绑定无效，最终冻结重跑通过。首次行为回归 9 项因沙箱 localhost EPERM 未执行 HTTP 验证，获准宿主复验 79 项全通过。相关失败原记录保留在 tmp，未覆盖。未重跑无关全仓组合/压力；真人中文输入法、长时间写作舒适度与真实模型质量留用户统一验收，合成事件不代签。复杂 Word 内容会说明限制并拒绝不完整导入；分隔线/代码块或多段列表项等无法安全导出 Word 时保留 MD 路径，不静默降级。
