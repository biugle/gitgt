# GitGT 下一步建议：让分支审查更准确

**原始提案，已实现。** 「对比…」弹窗可切换「两端差异」「分支审查」「工作区对比」。「找回旧提交」复用差异预览。下文保留最初方案，当前行为见 [Git 操作说明](git.md#read-only-comparisons)。

## 为什么先做分支审查

一次提审前，开发者想知道自己要交付的内容。现有两端对比适合核对两个版本最终有哪些文件不同。当主线也在前进时，主线单独加入的代码可能以删除行出现在对比中。

在隔离仓库中，`main` 单独改了时区，`feat/export` 增加了导出字段和测试。用系统 Git 得到以下结果。

| 查看目的                     | Git 对比范围                  | 文件                               | 新增 / 删除 |
| ---------------------------- | ----------------------------- | ---------------------------------- | ----------- |
| 两端当前的内容差异           | `git diff main..feat/export`  | `csv.ts`、`csv.test.ts`、`time.ts` | +4 / −2     |
| 导出分支引入的改动           | `git diff main...feat/export` | `csv.ts`、`csv.test.ts`            | +3 / −1     |
| 交换方向，查看主线引入的改动 | `git diff feat/export...main` | `time.ts`                          | +1 / −1     |

这里最有价值的是少审一个文件。时区从上海变回 UTC 的表象消失了。若两边都改了同一文件，仍须逐行看差异，不能靠过滤文件名实现。

## 第一阶段只改现有对比窗口

保留「两端差异」为默认项。对两个能解析成提交的版本提供「本分支引入」，明确显示实际目标名称和共同祖先。用户交换两端时同步改变审查方向。涉及工作区时只允许现有两端对比。首版不改合并、推送、AI 检查或历史导航的默认行为。

1. 在 [原生对比](../src-tauri/src/commands/git_comparison.rs) 中先把选中的 A、B 固定为完整提交 ID。两端已分叉时，历史视图通过 `git merge-base --all A B` 查询最近共同提交。分支审查要求唯一的最佳共同祖先 M，使用 M 和 B 计算文件、行数、文本与图片。结果表示分叉以来 B 的净变化，无法预测冲突解决后的最终内容。[Git diff 文档](https://git-scm.com/docs/git-diff)与 [Git merge-base 文档](https://git-scm.com/docs/git-merge-base)给出了方向和多个基点的语义。
2. [类型接口](../src/features/git/lib/gitComparison.ts)保留原始 A、B 和实际差异端点 M、B。两边独有的提交数和提交列表仍用 A、B。分页快照包含两端、模式和实际基点。旧请求省略模式时沿用原行为。
3. 在[现有窗口](../src/features/git/components/GitComparisonDialog.tsx)切换模式或方向时取消旧读，从第一页重新计算，文件仍存在时保留选择。关闭即释放，沿用每页 100 个路径和现有预览上限。无网络请求、无后台轮询、无本地写入。
4. 若历史不完整、没有共同祖先或有多个最佳共同祖先，显示具体原因并让用户主动切回两端差异。引用在翻页间移动时要求刷新，不混用旧列表和新补丁。

**验收重点**　上述三个方向的文件、行数和补丁与 Git 一致。再覆盖两边改同一行、快进、同一提交、同名分支与标签、图片、浅克隆及多基点。反复交换、翻页和关闭时，旧结果不能覆盖新选择。全程验证 HEAD、暂存区、工作文件和引用不变。

## 第二阶段候选：找回旧提交

GitGT 已有[按分支保存的恢复引用](../src-tauri/src/commands/git_graph_actions.rs)，部分 Reset 和 Rebase 会覆盖这个位置。现有恢复动作需要干净的工作区并执行硬重置。下一步可提供更温和的找回方式。

- 在已有恢复入口按需列出当前工作树的 HEAD reflog、所选分支的 reflog 和 GitGT 已有的恢复点。显示来源、操作时间、摘要与短提交 ID，按页读取。重名引用或多个工作树不能混淆。
- 先与当前提交对比。确认后只在旧提交处新建本地分支，保留原分支、当前检出、暂存和未提交改动。执行前重新检查对象可读且新名称未被占用，不覆盖现有分支。已有的破坏性恢复保留独立确认。
- 只展示实际能找到的提交。[Reflog 会过期](https://git-scm.com/docs/git-reflog)，也不能找回从未记录到 Git 的工作文件。记录过期、对象缺失或引用已变化时说明限制。

## 取舍依据

| 参考产品                                                                                                                                                                                                                                                  | 官方资料反映的工作方式                         | 对 GitGT 的启发                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| [GitHub Desktop](https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/creating-an-issue-or-pull-request-from-github-desktop) 与 [GitHub PR](https://docs.github.com/en/pull-requests/reference/branches) | 提审前预览差异，PR 用三点对比聚焦主题分支      | 相同问题可以用本地 Git 回答，无需绑定托管平台                |
| [Tower](https://www.git-tower.com/help/guides/commit-history/compare-branches-revisions/mac)                                                                                                                                                              | 分支历史可集中查看特性提交、落后数量和潜在冲突 | 复用已有独有提交列表。文件审查范围和合并冲突预测各自说明含义 |
| [Fork](https://git-fork.com/) 与 [Tower Reflog](https://www.git-tower.com/help/guides/commit-history/reflog/windows)                                                                                                                                      | 从引用历史找回旧提交，Tower 可据此新建分支     | 让用户先验证旧内容，再决定是否保留                           |
| [GitKraken Desktop](https://help.gitkraken.com/gitkraken-desktop/undo-and-redo/)                                                                                                                                                                          | 撤销与重做面向能追踪的操作，存在适用范围       | 首版只承诺能验证的恢复结果                                   |

先不做通用撤销栈，也暂缓把变基前后逐提交配对做成自动结论。[Git range-diff](https://git-scm.com/docs/git-range-diff) 适合人工复核两组补丁，输出格式可能随 Git 版本变化，默认还会忽略合并提交。
