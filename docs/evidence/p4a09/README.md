# P4a-09 本地图片接收证据

本目录只记录P4a-09新目标；原P0～P4a记录及原验收脚本保持历史，不覆盖或重新绑定。目标合同见[domain](../../domain.md#p4a-09-显式本地图片接收合同)、[architecture](../../architecture.md#p4a-09-本地图片入口)和[delivery](../../delivery.md#p4a-真实图片入口与provider资格)，当前结果由[CURRENT](../../CURRENT.md)与本次结果说明。

```sh
node --test tests/local-images.test.mjs tests/workspace-local-images.test.mjs
node docs/evidence/p4a09/browser.mjs <新的截图目录>
node docs/evidence/p4a09/demo.mjs
npm run evidence:p4a09 -- <新的结果目录>
```

完整验收必须给不存在的结果目录。验收器绑定package、Node版本、AGENTS、README、PROJECT/domain/architecture/delivery、本说明、src/web/tests及证据脚本的SHA256，运行前后核对不变；CURRENT和总证据索引用于验收后状态同步，不纳入实现目标。结果保存每条实际命令、退出、stdout/stderr、断言计数、环境、变异及限制，旧结果不覆盖。语法检查不冒充行为测试。

针对性测试覆盖受信成员与HTTP权限、显式字节/准确需求、原作者未知与接收者分离、幂等、旧head竞争、四进程增量升级及八进程重放、通用写入伪造拒绝、过时/跨项目/错需求/不支持PNG/损坏拒绝、目标/Revision/接收来源/收据/事件回滚，以及write/fsync/rename失败。已填充v13的生成候选/采用/unknown在升级及旧包恢复后保全，接收另一个准确需求不影响既有目标。

真实Chrome只操作**合成工程PNG**：通过文件选择器接收、解码比较、拒用、单独批准采用、关页/服务进程SIGKILL/新宿主重开并继续局部替换。恢复把本地图片和原fake任务放在同一库，两个作品形态各执行全禁网络/禁原根和仅localhost/禁原根两种OS隔离；逐表逐blob比较（只排除按原规则禁用的凭据hash），核对unknown/cancel，继续同一接收、人审及原fake执行入口。没有用户作品或真实生成调用。

schema与人审接缝影响共享Core，故运行当前全套、原P4a针对性测试和浏览器、五项核心smoke及本包隔离故障/变异。当前全套含P2领取/控制/取消/对账、P3a准确来源、P3b视听/权限/事务及旧schema fixture；没有调用原全阶段验收器，也不声称重新完成其完整压力或真实模型gate。原SQLite锁/sidecar算法未改，不重跑无关P0百轮/P1f/P2i组合。

## 最终材料边界

仓库可见的本地图片为历史UI验收截图，未发现已明确获准且足以用于本gate的两份真实创作图片。本轮不寻找、下载或生成外部替代图片，工程fixture与截图不能填补该缺口。自动验收结果必须为 `engineeringPassed` 与 `realCreativeSamples:false / gatePassed:false / pending-authorized-real-image-samples` 分列，绝不由fixture PASS推导P4a-09最终通过。

补最终gate仅需用户明确选择至少两份获准PNG（符合现有profile），说明可用于本地验收的作品/用途、来源与许可，原作者/渠道未知可如实保留null；再在零Episode及连载局部完成同需求两图片比较、拒用/返修、单独批准采用、重开、原字节/来源/人审与旧任务共同恢复并继续。新增实际材料证据绑定届时目标及确切图片hash，私有文件内容/路径不自动进入共享日志或仓库。无需图像API、付费授权或外发许可，因为该路径无外部调用；原OpenAI Images P4a-08资格pending不受影响。若届时格式不兼容，应明确拒绝，不能静默转换或改称真实gate通过。

文件系统与SQLite并非单一原子事务：失败可留下未引用/pending内容，沿原备份规则保全，但不会成为候选/媒体接收成功。来源/许可是成员声明，不是版权鉴定。会话沿原30分钟限制；没有通用Asset库、自动转换、批量导入或跨生成来源统一选片器。治理检查保留既有供体`.DS_Store`差异，不能把它刷新成整体保全PASS。
