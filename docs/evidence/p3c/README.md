# P3c 剧本到镜头与声音

施工范围为 [delivery P3c-01～04](../../delivery.md#p3c-编剧到制作的可审阅交接)。[智能转换及最终工程证据](intelligent-20261028/README.md)记录普通剧本经原受控Agent形成实质镜头/声音需求并自动登记Shot/AV；[前期本地交接基础](engineering-20261028/README.md)仅证明本地整理及人工编辑，不代替智能能力。正文、实体、Shot、AV、人审与执行继续属于原Core。

可复验命令已登记在 [AGENTS](../../../AGENTS.md#p3c-剧本到镜头与声音的交接验证)：

```sh
node --test tests/production-draft.test.mjs tests/production-service.test.mjs tests/studio-production.test.mjs
node docs/evidence/p3c/browser.mjs <tmp/u2/p3c/内的新短路径目录>
node docs/evidence/p3c/recovery.mjs <本轮成功browser结果.json> <tmp/u2/p3c/内的新短路径目录>
node --test tests/production-model.test.mjs tests/production-generation.test.mjs tests/studio-production-generation.test.mjs
node docs/evidence/p3c/generation-browser.mjs <tmp/u2/p3c/内的新短路径目录>
node docs/evidence/p3c/generation-recovery.mjs <本轮成功generation-browser结果.json> <tmp/u2/p3c/内的新短路径目录>
node docs/evidence/p3c/native-entry.mjs <tmp/u2/p3c/内的新私有目录> --native [--open] [--no-backup]
```

`fixtures.mjs`与`generation-fixtures.mjs`只含合成故事、内存账号与受控合成执行器；两集自动剧本和镜头提案通过原Run/Attempt、准确快照、候选与任务绑定形成，模型返回为替身。浏览器从原`/studio`操作，故障在真实Core事务和传输边界注入。两个oracle直接核原表、冻结请求、字节与准确关系，不调用生产转换/解码/备份校验器作为真值；完成、停止及无效模型返回的冻结额度均独立核对。

恢复按成功浏览器源码绑定，操作系统禁原合成库、私有配置和账号缓存，在完全断网及仅localhost下继续人工编辑和独立人审；没有模型runtime，不自动生成。自建宿主及独立Chrome结束关闭，不新增持久体验入口。`native-entry`属于原入口交付，另须当前明确授权。此前调用在执行前被自动审批拒绝，原[拒绝记录](intelligent-20261028/native-entry-status.json)保留。2026-10-29用户明确批准只更新原服务并排除备份/还原，使用`--no-backup`完成[原入口交付](native-entry-20261029.json)：9作品无活动/未知任务，原49529加载功能版本`0a3962c`，页面及新后端可读，事实/正文/私有配置相同，未备份还原或打开用户Chrome。

合成通过不证明真实模型的创作质量、实际账号资格、真人IME或长期体验；当前真实调用与目录刷新为0，P4新输入的媒体生产资格另行承接。
