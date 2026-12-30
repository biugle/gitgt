# GitGT 与 Sourcetree 功能核对

**多远端日常操作已能走通。** GitGT 在当前项目里可以配置多个远端，从一个仓库拉取，向另一个仓库推送，再按来源查看提交图。两款软件在跟踪关系、图的排列方式和托管平台集成上仍有差异。管理本地 Git 远端与登录托管平台是两项独立能力。

本文比对 GitGT 本轮工作区源码和 Atlassian 公开资料，包含尚未发布的改动。按用户能完成的任务分类，单独列出操作差异。未做两款客户端的双平台实机对照，不按清单行数计算覆盖率。Git 原生命令的计数见[功能审计](git-coverage.md)。

官方证据优先使用产品页和知识库，另查阅[版本归档](https://www.sourcetreeapp.com/download-archives)中的 [Mac 4.2.21 累计记录][mac]和 [Windows 3.4.33 累计记录][win]。表中「Mac 记录」「Windows 记录」表示该平台曾明确记载此行为，具体版本的入口、默认值和另一平台的支持情况需分别判断。

## 已对齐

### 从上游拉取，向自己的仓库推送

假设 `upstream` 是上游仓库，`origin` 是个人仓库，本地开发分支是 `topic`。表中每一步都可以独立执行。

| 用户任务         | Sourcetree 官方依据                                                                     | GitGT 当前行为和源码                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 添加或修改远端   | [仓库设置][remote]可按名称添加地址、修改或移除远端。                                    | [配置 → 远端][settings]管理项目里的简单远端配置。[查看远端][workspace]直接打开唯一仓库，多个时按名称选择。                                         |
| 获取远端记录     | [Mac 记录][mac]记载 Fetch All 和修剪失效的远端跟踪分支。                                | [获取窗口][fetch]可选全部远端，也可关闭「全部」后选 `upstream`，分别控制修剪和标签。只更新引用，不把代码合入工作文件。                             |
| 查看历史范围     | [历史图说明][history]可选所有分支或当前分支，单独显示或隐藏远端分支。                   | [提交图][graph]支持上述范围。多个远端时还可选「全部」或只看 `upstream` 来源的远端引用。本地分支继续显示，远端分支、标签各自控制可见性。            |
| 定位分支与提交   | [历史图说明][history]可定位分支最新提交，查看领先、落后及选中提交的文件、父提交和标签。 | [本地分支列表][workspace]和[所有分支][push]可定位提交。[领先与落后提示][tracking]展开本地已知的双方独有提交，[提交详情][graph]展示文件和差异。     |
| 选择拉取来源     | [Pull 操作][sync]先选远端，再选远端分支。[Mac 记录][mac]记载了拉取时的变基选项。        | [拉取窗口][pull]可选 `upstream`、`main` 和接收改动的本地 `topic`，再选合并或变基。[原生操作][native]会先检查状态，必要时切到目标本地分支。         |
| 选择推送目标     | [Push 操作][sync]配对本地和远端分支。[Mac 记录][mac]还记载全选和改选其他已有目标分支。  | [推送窗口][push]可单独选 `origin`，逐行指定本地分支与目标，如 `topic → origin/review`。支持多选、全选、创建同名目标和附带标签。                    |
| 推拉候选分支刷新 | [Mac 记录][mac]提供按需刷新。                                                           | [拉取][pull]和[推送][push]窗口刷新仅获取所选来源，切换选择不联网。                                                                                 |
| 切换远端来源     | [仓库设置][remote]和[同步操作][sync]使用仓库中配置的远端。                              | [共享远端选择逻辑][choice]会跟随[配置][manager]中改动的远端名称，选中的远端被移除后清空选择。[提交图][graph]同步来源名称，移除当前来源后回到全部。 |

**方向预览（04）** 已接入[拉取][pull]和[推送][push]窗口。确认前可以看见 `upstream/main → 本地 topic` 或 `本地 topic → origin/review`。[预览组件][direction]根据当前选择生成文字，多分支汇总数量并在提示中列出前几项，多地址显示数量。它不会为预览额外访问服务器。此处仅描述 GitGT 源码中可见的行为，未认定 Sourcetree 使用相同的方向提示。

**多远端和多推送地址的区别** 在于用户是否能逐次选目标。两个独立远端可以分别拉取、推送和筛选。一个远端配有多个 `pushurl` 时，一次推送会尝试所有地址，可能部分成功，也只对应一个图来源。[地址解析与测试][targets]和[推送窗口][push]显示并复核实际目标。测试读取只探测获取端，不能证明拥有推送权限。

**图里选择的来源不会改写同步目标。** [获取和拉取的初始选择][native]优先参考当前分支的 `branch.<分支>.remote`。推送优先参考 `branch.<分支>.pushRemote` 和 `remote.pushDefault`。像 `team` 与 `team/fork` 这样重叠的名称按[最长完整前缀][choice]区分。[获取和修复](../src-tauri/src/commands/git_recovery.rs)排除子来源的引用范围。[远端缓存处理](../src-tauri/src/commands/git_remote_cache.rs)在获取地址或名称变更时清理相关私有标签缓存，并拦截可能影响其他来源的改名或移除。复杂地址配置在[设置][settings]里只读。

### 文件、提交与高级 Git

| 用户任务                   | Sourcetree 官方依据                                                                                                                                                                            | GitGT 当前行为和源码                                                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 版本归档导出               | [Mac 记录][mac]列出导出源码压缩包。                                                                                                                                                            | [历史菜单](../src/features/git/components/useCommitArchive.ts)右键提交导出源码 ZIP。                                                                                                                 |
| 忽略空白差异               | [Windows 记录][win]列出 Ignore Whitespace。                                                                                                                                                    | [文本预览](../src/features/git/components/useGitWhitespace.tsx)可临时忽略空白，恢复后才可操作行和块。                                                                                                |
| 多项目管理                 | [仓库书签](https://support.atlassian.com/sourcetree/kb/bookmarks-column-repository-browser-overview/)和[克隆](https://support.atlassian.com/sourcetree/kb/clone-a-repository-into-sourcetree/) | [打开、创建、分组和拖动排序](../src/workspace-shell.ts)，[按地址克隆](../src/workspace-clone.ts)。                                                                                                   |
| 暂存与提交                 | [产品页][product]说明按文件、差异块或行暂存和丢弃。[Windows 记录][win]列出修订最近提交和提交后推送。                                                                                           | [文件页][files]配合[差异预览][patch]与[选行操作](../src-tauri/src/commands/git_lines.rs)，支持局部暂存、取消暂存、丢弃、修订和提交后推送。                                                           |
| 提交签名                   | [GPG 签名说明](https://support.atlassian.com/sourcetree/kb/setup-gpg-to-sign-commits-within-sourcetree/)                                                                                       | [签名设置](../src/features/git/components/GitSigningSettings.tsx)支持配置 OpenPGP 或 SSH 密钥，[文件页][files]可选签名。                                                                             |
| 浏览历史和追溯文件         | [产品页][product]列出历史搜索，[Mac 记录][mac]列出 Log Selected 和 Blame。                                                                                                                     | [历史搜索][graph]、[文件历史](../src/features/git/components/GitFileHistoryDialog.tsx)和[逐行追溯](../src/features/git/components/GitBlameView.tsx)。                                                |
| 分支及历史操作             | [分支管理][branches]列出创建、删除、检出和合并。[产品页][product]列出贮藏、挑拣和交互式变基。                                                                                                  | [分支窗口][push]、[历史操作](../src/features/git/components/GitHistoryDialogs.tsx)、[贮藏浏览器](../src/features/git/components/GitStashBrowser.tsx)及[冲突处理][conflicts]。                        |
| Git-flow、依赖仓库与大文件 | [产品页][product]列出 Git-flow、子模块和 LFS，[Mac 记录][mac]列出子树。                                                                                                                        | [Git-flow](../src-tauri/src/commands/git_flow.rs)支持功能、发布和热修复分支。[子模块和子树](../src-tauri/src/commands/git_nested.rs)及 [LFS](../src-tauri/src/commands/git_lfs.rs)依赖本机相应工具。 |
| 回看执行记录               | [Mac 记录][mac]记载命令输出历史。                                                                                                                                                              | [命令记录](../src/features/git/components/GitCommandHistoryDialog.tsx)展示应用记录的 Git 操作。[记录规则](../src-tauri/src/commands/git_command_history.rs)限制内容并保护敏感参数。                  |

## 部分对齐

| 范围           | Sourcetree 已有依据                                                                                            | GitGT 的具体差异                                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 分支跟踪       | [分支管理][branches]允许对已有本地分支单独设置上游。[Mac 记录][mac]记载 Track 有设置、保持原状、解除三种状态。 | 右键本地分支可[单独设置、更换或解除跟踪](../src/features/git/components/GitUpstreamDialog.tsx)。推送时的 Track 仍为二态，不勾选保留原关系。 |
| 强制推送       | [Mac 记录][mac]记载偏好设置和强推复选框，并提及 `--force-with-lease`。                                         | [推送窗口][push]有显式确认，[原生实现][native]逐分支校验预期目标提交并用租约限制强推。不能据此判断各版 Sourcetree 使用相同的校验策略。      |
| 分支、标签导航 | [历史图说明][history]列出侧栏分支、标签和远端树。                                                              | [工作区侧栏][workspace]主要展示本地分支，远端分支和标签分别从[分支窗口][push]及[标签窗口][tags]查看，入口布局不同。                         |
| 标签创建与维护 | [标签说明][sttags]支持轻量标签、附注标签及移动已有标签。                                                       | [标签界面][tags]和[原生命令][tagimpl]保留普通标签创建、推送、检出、删除与同步。可原样处理已有附注标签，未增加附注编辑或强制移动同名标签。   |
| SSH 与凭据     | [SSH 说明][ssh]包括生成密钥和连接托管账号，Windows 示例使用 PuTTY 与 Pageant。                                 | [认证配置][auth]可选择已有密钥、SSH 配置文件，管理和测试 Git 凭据。未提供生成 SSH 密钥对或托管账号授权流程。                                |
| 自定义工具     | [Mac 记录][mac]记载自定义动作可根据文件、提交参数出现在相应上下文菜单。                                        | [Git Actions](../src/features/git/components/GitActionsDialog.tsx)可配置脚本和触发方式。参数、菜单位置与 Sourcetree 不完全对应。            |

## 明确缺失

此处指 GitGT 当前没有对应的内建操作。核查范围包括[工作区入口][workspace]、[前端接口](../src/features/git/lib/ipc.ts)、[原生命令注册](../src-tauri/src/main.rs)以及表内相邻实现。终端和用户自编脚本不计。

| 功能                         | Sourcetree 官方依据                                                                                                                    | GitGT 的边界                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 临时指定未保存的远端路径     | [Mac 记录][mac]在推拉窗口中提到自定义远端路径。                                                                                        | [推送][push]和[拉取][pull]都从已配置远端选择。地址需要先加入项目配置。                                                                                                     |
| 历史图按祖先优先排列         | [历史图说明][history]列出 Date Order 与 Ancestor Order。                                                                               | [查询实现](../src-tauri/src/commands/git_graph.rs)沿用 `--date-order`。[切换最新或最早在前][graph]只改变显示方向，不切换到拓扑排序。                                       |
| 创建和应用外部补丁           | [Mac 记录][mac]与 [Windows 记录][win]均记载创建及应用补丁窗口。                                                                        | [差异预览][patch]和[操作状态][files]可以处理局部改动或接续已有操作，无通用补丁导出和文件导入窗口。                                                                         |
| 调用外部差异或合并工具       | [Windows 记录][win]列出 External Diff 和 External Merge。                                                                              | [差异预览][patch]与[冲突界面][conflicts]未提供这些开关或工具调用。                                                                                                         |
| 托管平台账号和远程项目列表   | [托管仓库说明][accounts]可添加多个账号。[产品页][product]说明可搜索和克隆托管项目。                                                    | [远端设置][settings]只管理当前项目的 Git 远端。[打开仓库网页](../src-tauri/src/commands/project_tools.rs)和[按地址克隆](../src/workspace-clone.ts)均不提供跨账号项目列表。 |
| 在托管平台建库、创建拉取请求 | [Mac 记录][mac]记载 GitHub 远程建库及创建拉取请求，[Windows 记录][win]记载 Bitbucket 拉取请求。                                        | [本地建库](../src/workspace-shell.ts)和[分支审查](../src/features/git/components/GitComparisonDialog.tsx)只处理本地仓库。[拉取][pull]整合改动，不会发起 PR。               |
| 提交关联的构建状态           | [Mac 记录][mac]列出 Bitbucket Pipelines 状态列、构建记录和通知。                                                                       | [提交图][graph]未接入托管平台 CI 状态。                                                                                                                                    |
| 内嵌 Git 与系统 Git 切换     | [Git 版本选择说明](https://support.atlassian.com/sourcetree/kb/using-embedded-git-or-system-git-in-sourcetree/)覆盖 Windows 和 macOS。 | [Git 调用](../src-tauri/src/commands/git.rs)依赖已安装的 Git，无随客户端分发的可切换 Git。                                                                                 |
| Mercurial 仓库               | [产品页][product]列出 Git 和 Mercurial。                                                                                               | [仓库实现](../src-tauri/src/commands/git_repositories.rs)以 Git 为对象。Mercurial 属于另一种版本控制系统，不计入 Git 覆盖率。                                              |

## 版本或平台待确认

- **按远端名称筛选整张图。** [Sourcetree 历史图说明][history]确认能开关远端分支、点选远端分支定位。没有据此断定它具备与 [GitGT 来源筛选][graph]完全相同的行为。
- **一个远端的多个推送地址。** [远端设置说明][remote]确认可增改路径，未说明各版本是否能列出、编辑并复核全部 `pushurl`。[GitGT 的多地址设置][settings]与选择多个独立远端应分开判断。
- **平台和版本差异。** [Mac 记录][mac]中的 Track 三态、临时路径、源码归档和 Bitbucket 构建列，以及 [Windows 记录][win]中的忽略空白，均只按相应平台的文档记载比较。当前安装版本是否仍有相同入口、默认行为和支持的服务范围，未做实机确认。
- **本地历史与工作树。** GitGT 有[从共同祖先审查](../src/features/git/components/GitComparisonDialog.tsx)、[找回旧提交](../src/features/git/components/GitRescueDialog.tsx)及[工作树管理](../src/workspace-worktrees.ts)。现有公开资料不足以确认 Sourcetree 在两平台提供相同流程，不推断其缺失。

[product]: https://www.sourcetreeapp.com/
[mac]: https://product-downloads.atlassian.com/software/sourcetree/ReleaseNotes/Sourcetree_4.2.21.html
[win]: https://product-downloads.atlassian.com/software/sourcetree/windows/ga/ReleaseNotes_3.4.33.html
[remote]: https://support.atlassian.com/sourcetree/kb/changing-remote-repository-path-on-sourcetree-using-git-or-mercurial/
[sync]: https://support.atlassian.com/sourcetree/kb/commit-push-and-pull-a-repository-on-sourcetree/
[history]: https://support.atlassian.com/sourcetree/kb/viewing-log-history-of-a-repository/
[branches]: https://support.atlassian.com/sourcetree/kb/branch-management/
[sttags]: https://support.atlassian.com/sourcetree/kb/adding-moving-and-removing-tags-in-sourcetree/
[ssh]: https://support.atlassian.com/bitbucket-cloud/docs/set-up-ssh-with-sourcetree/
[accounts]: https://support.atlassian.com/sourcetree/kb/viewing-remote-hosted-repositories/
[workspace]: ../src/features/git/GitWorkspace.tsx
[settings]: ../src/features/git/components/GitRemoteSettings.tsx
[manager]: ../src/features/git/components/GitRemoteSettings.tsx
[choice]: ../src/features/git/lib/remoteBranches.ts
[fetch]: ../src/features/git/components/GitFetchDialog.tsx
[pull]: ../src/features/git/components/GitPullDialog.tsx
[push]: ../src/features/git/components/GitRepositoryDialog.tsx
[direction]: ../src/features/git/components/GitSyncDirection.tsx
[graph]: ../src/features/git/components/GitGraphView.tsx
[tracking]: ../src/features/git/components/GitTrackingBadges.tsx
[files]: ../src/features/git/components/GitFilesPage.tsx
[patch]: ../src/features/git/components/GitPatchPreview.tsx
[conflicts]: ../src/features/git/components/GitConflictPreview.tsx
[tags]: ../src/features/git/components/GitTagsDialog.tsx
[tagimpl]: ../src-tauri/src/commands/git_tags.rs
[native]: ../src-tauri/src/commands/git_ui.rs
[targets]: ../src-tauri/src/commands/git_remote.rs
[auth]: ../src-tauri/src/commands/git_environment.rs
