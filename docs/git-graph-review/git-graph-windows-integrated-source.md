# GitGT｜Windows x64 整合候选 · 原生后端与源码补测

> **版本对应：** 本文的“最终 B”指本轮 Windows 整合源，清单 `41a4a53d…`，即[验收总表](git-graph-acceptance.md)的 **C**。本批只补源码和原生后端，不重算[深页窗口复验](git-graph-windows-precise-deep.md)。

2026-12-14 · UTC+08 · 本轮为无前景、合成历史、隔离目录。**不等于 Windows 真实界面全流程完成。**

## 结果

| 编号  | 范围                                 | 结果                                                                                                                                                             |
| ----- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W-B01 | 最终 B 源码                          | 前后均按 612 项 SHA-256 逐文件核验。与先前冻结版共有 22 处差异：2 个 Rust 文件、4 个前端文件（含 2 个测试）、16 个词条文件。                                     |
| W-B02 | 已编译 Windows MSVC 原生测试，标准组 | 212 通过，0 失败，5 个显式 opt-in 单独执行，278.41 秒。                                                                                                          |
| W-B03 | 同一二进制显式 ds_web_ 组            | 5/5 通过，42.32 秒。合并 W-B02、03，217 个不同测试名，无重复项目。                                                                                               |
| W-B04 | pnpm check                           | 格式、语言、应用和官网 TypeScript、Vitest 104 文件 454 项（201.89s）、脚本 46 项与静态契约通过。无跳过脚本。                                                     |
| W-B05 | 此前同一份 B 上的 pnpm build         | 私有 Dev 身份的 Vite 构建（初始门槛显示 79,872 B）。实际首载 gzip 39,372 B，总计 442,533 B，绝对数也小于 39,936 / 524,288 B；不把 Dev 当作签名发布，不重复打包。 |

- 标识：以 352569eb5625f85b0238be8bea3e38b6a0e4a4df 为起点；冻结清单 0fe24b838a3f4f3d6ad39d350c1bdcd67ae11fa9e4657d0d10b907a79695cdc0，**整合 B 清单 41a4a53dd8bd88f1d496d6b52d288382eec9ad6026835d83f9371cf5d14dfa42**。冻结版的 210+5、439 条 Vitest 及 Windows Dev 局部界面观察不计入本轮；同一整合 B 此前已单跑的 56 项前端和 3 项原生测试也不重复计数。
- 工具：Windows x64 26300.9974、Git 2.55.0.windows.5、Git LFS 3.7.1、Rust 1.100.1 x86_64-pc-windows-msvc、Node 24.20.0、pnpm 10.20.0。5 catalogs, 8 languages, 1133 source entries.
- 本次运行已有 B 的原生测试程序，不是调试应用或基准观察器。其编译记录显示 B，冒烟初次仅执行 working_repository_ 3 项，217 的完整列表也含新增的 2 个用例。本轮不重复编译，直接执行两个互补集合。217 项指当前 Windows 条件编译后的完整清单。Unix 专属 OpenPGP 以及 commit hook/Bypass 和 merge hook 恢复的原生测试未编入；不因此认定 Windows 上相应功能通过。
- 未改产品、未操作真实工作区、未与真实远端交互。单元/组件测试与原生应用窗口交互分别计。该补测不是整条 pnpm verify 的再次执行，check:rust、站点构建、AI 门禁不在这里重复认定。

## 真实 Git 与保护条件

准备：标准组使用项目自带临时仓库；显式组使用 git-acceptance-prepare.py 构造的隔离 F01。检查主种子为 main / 09b10811256a5b823c9c933f404a92b8ab7661fc，状态为空，origin 读写目标均指向同一无上游本地裸库。每个 ds_web_ 用例拷贝一对独立仓库再测试，自带强制身份和临时地址核验。执行前后种子 HEAD、状态不变。

复现顺序（不要把源仓、工作目录或任何真实项目当作 fixture）：

1. 设 TMP 与 TEMP 为隔离目录；GIT_CONFIG_GLOBAL=NUL、GIT_CONFIG_NOSYSTEM=1、GIT_ALLOW_PROTOCOL=file、GIT_TERMINAL_PROMPT=0、GIT_DEFAULT_HASH=sha1；GITGT_ACCEPTANCE_ROOT 指向以上已准备的合成目录。
2. 在 Windows x64 按项目锁文件生成 bin gitgt 的测试程序（本轮复用），在 src-tauri 下先以参数 ds_web_ --ignored --test-threads=1 运行。以下 5 行直接对应五份独立断言记录。
3. 常规组打开本地 GIT_TRACE2_EVENT，移除 GIT_LFS_SKIP_SMUDGE，用 --test-threads=2 运行同一个测试程序。复核 Git 子命令、传输与条件分支，再关闭追踪。
4. 回到整合 B 根目录，使用缓存锁版依赖，COREPACK_ENABLE_NETWORK=0，npm_config_offline=true，执行 pnpm check。Rust 与 JS 阶段不并行。

| 显式组    | 真实断言                                                                                                                                                              |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| graph     | 5,028 个 refs，2,001 个标签；连续三页各 200 个不同提交，轻量首 100 个；SHA 搜索、分支与标签。                                                                         |
| workflow  | 4 个受控修改文件，按行混合变更、暂存/取消、拒绝过期 patch、签署声明与临时身份、Amend 作者、stash apply/drop/pop、向隔离裸库写标签与删除、本地新建检出/改名/删除分支。 |
| conflicts | merge 选择 ours/theirs/both、单边删除、rebase 的 stage 2/3 对应与索引中无未解决项。                                                                                   |
| recovery  | 真 rebase、恢复引用、软/混合/硬 reset、拒绝脏树恢复及过时 HEAD。                                                                                                      |
| worktrees | 默认与自定义命名/路径、独立提交不动主仓 HEAD、主/锁定/仍打开/过时/脏树拒绝、显式强制、回收授权与链接；此项是后端状态，不是实际多窗口 UI。                             |

常规组包括 Git Graph 20、Graph Actions 14、Git UI 选择事务 9、命令历史 10 项。检查了 linked → main 跨范围定位、非驻留页 SHA 与排序、标签来源、子进程取消，checkout 冲突与引用更新，Fetch 修剪、Pull 单远端与落后/领先 rebase、Push 保护、空白提交二次许可、允许/拒绝的 reset、合并选项、工作树保护和名称路径。分组数据不是窗口验收数。

常规组 Trace2（只统计本地后端常规运行，不含显式组）：6,553 个 start 事件；6,093 个 def_repo 工作树记录均位于合成临时目录。59 个 transport/file；其他传输类型 0。参数可包含模拟 URL 字符串（例如配置与远端校验），不等同于发起网络传输。6,553 个 start 均有对应进程 exit 计数；725 条 child_start、723 条 child_exit，其中 worktree 和测试缺失目标 push 两条父命令以 128 退出，未依此推断资源回收。以下为 cmd_name 事件，含准备、内部调用、负例与重试，不按成功交易计数：

checkout × 44、switch × 79、fetch × 22、pull × 2、merge × 38、rebase × 7、reset × 43、commit × 261、stash × 61、tag × 243、branch × 59、worktree × 49、push × 13。

LFS 实际走过 install（测试仓本地）、track、push、fetch、checkout、pull、prune、untrack，subtree 走过 add/pull/split/push，交互式 rebase 走过 sequence 和 message 两个编辑子进程，并非仅检测可执行文件存在。保护失败、拒绝与异常是测试输入，是否通过看最终断言而非命令总数。

## 下一轮必须使用真实窗口的步骤

1. 最终 B 打开合成 history 与 linked；Current / 指定分支 → 定位主仓 tip → 核对改为可见范围、选中 SHA、父、文件和 diff，且不切分支。再走远端、标签、外部入口、最早优先页尾、筛选/并发切仓与过时响应。保留此前 v3 已验证的深搜索、退出搜索并居中、回 HEAD、刷新数据，不用以重复搜索替代缺项。
2. 用独立复制的仓和本地裸远端，确认空提交、Amend、强推、冲突、恢复、工作树保护的界面提示；每次变更后核对 HEAD、范围、星号脏行、详情及恢复。在专门合成仓以拒绝用 hook 测试失败、重试和显式 Bypass，确认下一次不继承绕过；补 Terminal、命令历史、设置、重开持久化。
3. 原生标题栏、F11/任务栏、多窗口切换关闭，系统语言/主题、最小窗口与常用尺寸、1×/高 DPI、三档密度、21 palette 与自定义色、长文本、焦点/提示与减少动画，需要实际目标环境。启停和切仓资源、冷热采样另列，不由上述源码测试推出。

复测时可复用 v3 观察器规则，不能用单一 Git 返回值判成功：在同一 .git-workspace 下检查当前目标、[role=row][aria-selected=true]、[data-git-graph-row] SVG 节点 SHA、页脚区间、详情、文件、[data-diff-side] 新旧文本与锚点偏移；保留失败或未定位时的独立分支。嵌入态刷新入口从外层 toolbar 的 data-git-action=refresh 取，核验先忙后闲。切仓期间隔离每个窗口和仓库，以最后一次有效导航为准。停留至少 3 次渲染回调且跨 30 ms 后才取稳定值。以上为重放约束，不表示这轮开启了应用或执行新界面用例。

## 证据索引

测试二进制 SHA-256：78e91f43198583e8bc83a7a320eccdcff905fc889f050626e0d9aeb641a53998。217 个通过测试名的排序摘要（UTF-8，LF，含末尾换行）：5910d226fe3dcb78c42ccbc1e87671dd7b72c95394e5f8bf31fcf81b684f1b54。独立合成记录仅提取断言；不转发含本机绝对路径的原始轨迹。

| 记录                    | 本机完成时间 | SHA-256                                                          |
| ----------------------- | ------------ | ---------------------------------------------------------------- |
| 编译记录与 3 项冒烟     | 21:51:28     | 5d816aaecd86d24519ed208461329241fd8b4c9cc745279c4a9037db75ae2fdf |
| 显式 5 项               | 22:27:07     | db9f06343fe9966d00d19edd921b80e27ef339f550589d45acd6af9df0cb4704 |
| 常规 212 项             | 22:32:16     | 8406890b4ccc9cecb20e84866bc55088a3199b28eb5b10610373ac1f0132b856 |
| 常规 Git Trace2         | 22:32:16     | 7a5d0b4f26ab3089630726522379ed6d9bffaddc0f6a3edf7c0aafe2124409cb |
| pnpm check              | 22:36:15     | f1bcfd3f2517a1a254a01d7721a6af3f96427b3f1a07943370485d4ccfcbc48c |
| 较早同一构建 pnpm build | 21:40:23     | 3e493f07547678f604b06e358a08b30dad1a78151a43daaebc5fed35a0b352a0 |

下列 5 份记录仅保留 checks 字段，去除本机路径。

```json
{
  "conflicts": {
    "authoritativeIndexHasNoUnmergedEntries": true,
    "deleteSideResolution": true,
    "mergeOursTheirsBoth": true,
    "rebaseOursIsUpstreamStage2": true,
    "rebaseTheirsIsReplayedStage3": true
  },
  "graph": {
    "branchFilter": "main",
    "currentHead": "09b10811256a5b823c9c933f404a92b8ab7661fc",
    "lightPageSize": 100,
    "normalPageSizes": [200, 200, 200],
    "realRefs": 5028,
    "realTags": 2001,
    "shaSearch": true,
    "tagPageSize": 200,
    "uniqueCommits": 600
  },
  "recovery": {
    "dirtyRecoveryRejectedBeforeExplicitCleanup": true,
    "originalHeadRecoveryRef": "b68e6be42144c9552dea5106aa43bf936a29c3ca",
    "rebase": true,
    "recoverRestoredHead": true,
    "resetModes": ["soft", "mixed", "hard"],
    "staleHeadRejected": true
  },
  "workflow": {
    "amendAuthor": true,
    "branchCreateCheckoutRenameDelete": true,
    "commitSignOffTemporaryIdentity": true,
    "controlledModifiedFiles": 4,
    "selectedLinesAndMixedChanges": true,
    "stageUnstage": true,
    "stalePatchRejected": true,
    "stashApplyDropPop": true,
    "tagCreateLocalOriginPushAtomicDelete": true
  },
  "worktrees": {
    "allLinkedWorktreesRemoved": true,
    "customNameBranchPath": true,
    "defaultUuidName": true,
    "dirtyRemovalDefaultRejected": true,
    "explicitForceRemoval": true,
    "grantsReleased": true,
    "independentCommitDoesNotChangeMainHead": true,
    "mainLockedAndOpenWindowDeletionRejected": true,
    "staleHeadDeletionRejected": true
  }
}
```
