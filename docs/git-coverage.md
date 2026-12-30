# GitGT 内建 Git 能力覆盖审计

**基线为 GitGT `a93a60e` 和 Git 2.50.1（Apple Git-155）。** Git 官方的 45 个主要用户命令中，GitGT 可直接完成 23 项的主要任务，另有 4 项只支持部分场景。客户端已经覆盖从克隆、暂存、提交、同步到历史改写的常见流程。缺口更多集中在补丁交换、对象维护、大仓库管理与专项分析。

下表和逐项清单均按基线统计。[本轮改后源码](#本轮改后源码)新增 `archive` 源码 ZIP 和部分 `reflog` 功能，直接或部分覆盖 **35/74（47.3%）**。主要命令为 **28/45（62.2%）**。

| 统计范围     | 直接 | 部分 | 未覆盖 |      仅计直接 |    直接或部分 |
| ------------ | ---: | ---: | -----: | ------------: | ------------: |
| 主要用户命令 |   23 |    4 |     18 | 23/45 = 51.1% | 27/45 = 60.0% |
| 辅助命令     |    4 |    2 |     23 |  4/29 = 13.8% |  6/29 = 20.7% |
| 两组合计     |   27 |    6 |     41 | 27/74 = 36.5% | 33/74 = 44.6% |

这是**命令族覆盖率**。每个命令权重相同。即使任务重叠，`switch` 和 `checkout` 也分别计数。GitGT 的图形历史不会额外算作接入了 `gitk`。这些数字不能推算参数覆盖、用户日常任务占比或实机验收结果。

## 统计办法

采用 [Git 手册的主要和辅助命令分组](https://git-scm.com/docs/git/2.50.0#_main_porcelain_commands)，以 [Git v2.50.1 的 command-list.txt](https://github.com/git/git/blob/v2.50.1/command-list.txt) 锁定名单。保留 Git 随附的独立工具，排除底层命令、与其他版本控制系统交互、外部扩展和别名。Git LFS、Git Flow、子树管理等额外能力不加入分子。换用其他 Git 版本时，应先检查名单差异。

在对应版本的 Git 下可复核分类。

```sh
rtk proxy git --version
rtk proxy git help --all --no-external-commands --no-aliases
rtk proxy git --list-cmds=list-mainporcelain
rtk proxy git --list-cmds=list-ancillarymanipulators,list-ancillaryinterrogators
```

- 有内建入口可完成该命令的主要任务，计为**直接**。允许使用等效 Git 操作，不要求全部参数。
- 只能接续某阶段、处理特定对象，或仅作为明确的组合操作提供，计为**部分**。
- 未找到相应内建任务，计为**未覆盖**。终端、Git Actions 自定义脚本、AI 代执行、测试夹具及内部探测均不计入。

证据来自基线源码的静态核对。由 [Git 工作区](../src/features/git/GitWorkspace.tsx)、[工作区外壳](../src/workspace-shell.ts)、[Git 状态与操作](../src/features/git/store/git.ts)、[类型化接口](../src/features/git/lib/ipc.ts) 及 [原生注册表](../src-tauri/src/main.rs) 交叉检查。未覆盖项列出核对范围或最容易混淆的相邻实现。表中链接指向当前路径，历史复核可用 `rtk proxy git show a93a60e:路径` 查看基线。

## 主要用户命令（45）

| 命令              | 判定   | 可操作范围、限制及代码证据                                                                                                                                           |
| ----------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add`             | 直接   | [文件暂存][files]和[按行暂存][lines]。                                                                                                                               |
| `am`              | 部分   | [操作状态][files]识别外部开始的补丁应用，支持[继续、跳过和中止][git]，缺少从邮箱补丁开始导入。                                                                       |
| `archive`         | 未覆盖 | [版本预览][comparison]可查看内容，无按版本导出 ZIP/TAR 的入口。                                                                                                      |
| `backfill`        | 未覆盖 | [获取][fetch]没有按部分克隆规则补齐缺失对象的操作。                                                                                                                  |
| `bisect`          | 未覆盖 | [历史操作][history]没有标记好坏版本和二分定位流程。                                                                                                                  |
| `branch`          | 直接   | [分支管理][repo]可浏览、创建、重命名和删除分支。                                                                                                                     |
| `bundle`          | 未覆盖 | [仓库操作][repos]没有 Git 对象与引用包的生成、校验流程。                                                                                                             |
| `checkout`        | 直接   | [历史检出][history]支持按提交检出、切到分支及创建分支后检出。                                                                                                        |
| `cherry-pick`     | 直接   | 从[提交菜单][graph]挑选提交并[应用到当前分支][actions]。                                                                                                             |
| `citool`          | 未覆盖 | [提交编辑器][files]可自行提交，无启动 Git 随附 `citool` 的入口。                                                                                                     |
| `clean`           | 部分   | [全部重置][actions]包含清理普通未跟踪文件，[文件操作][files]可移除选中项。缺少独立的全仓清理预演和执行流程。                                                         |
| `clone`           | 直接   | [克隆窗口](../src/workspace-clone.ts)支持地址、目标、分支和递归子模块。                                                                                              |
| `commit`          | 直接   | [提交编辑器][files]支持提交、修订、签名与钩子选择。                                                                                                                  |
| `describe`        | 未覆盖 | [图形历史][graph]显示已有标签，未提供从最近可达标签生成提交描述的操作。                                                                                              |
| `diff`            | 直接   | [工作区差异][files]、[版本对比][comparison]及[提交差异][graph]。                                                                                                     |
| `fetch`           | 直接   | [获取弹窗][fetch]支持单个或全部远端及相关选项。                                                                                                                      |
| `format-patch`    | 未覆盖 | [Git 实现][git]中的命令命中位于测试夹具，无导出邮件补丁的产品入口。                                                                                                  |
| `gc`              | 未覆盖 | [本地清理][cleanup]处理分支、标签与贮藏，无对象库垃圾回收入口。                                                                                                      |
| `gitk`            | 未覆盖 | [内建历史图][graph]没有启动 `gitk`。                                                                                                                                 |
| `grep`            | 未覆盖 | [代码历史搜索](../src-tauri/src/commands/git_code_search.rs)按 `log -S/-G` 找提交，缺少[按工作树、索引或指定版本查匹配行](https://git-scm.com/docs/git-grep)的入口。 |
| `gui`             | 未覆盖 | [工作区][workspace]没有启动 Git 随附 `git gui` 的入口。                                                                                                              |
| `init`            | 直接   | [创建本地仓库](../src/workspace-shell.ts)调用 [git_init_repository][repos]。                                                                                         |
| `log`             | 直接   | [历史图][graph]与[文件历史](../src/features/git/components/GitFileHistoryDialog.tsx)展示提交记录并支持筛选。                                                         |
| `maintenance`     | 未覆盖 | [工作树修复][repos]不包含 Git 对象库维护任务及调度。                                                                                                                 |
| `merge`           | 直接   | [合并预览][mergepreview]、[合并执行][actions]和[冲突处理][files]。                                                                                                   |
| `mv`              | 未覆盖 | [文件历史](../src-tauri/src/commands/git_file_history.rs)会跟踪改名，无用户发起的文件移动和暂存改名操作。                                                            |
| `notes`           | 未覆盖 | [提交详情][graph]没有 Git notes 的查看和编辑入口。                                                                                                                   |
| `pull`            | 直接   | [拉取窗口](../src/features/git/components/GitPullDialog.tsx)选择来源、分支和整合方式。                                                                               |
| `push`            | 直接   | [推送窗口][repo]可选远端、目标分支、跟踪和受保护的强制推送。                                                                                                         |
| `range-diff`      | 未覆盖 | [版本对比][comparison]比较文件内容，未对两组补丁进行逐提交匹配。                                                                                                     |
| `rebase`          | 直接   | [历史操作][history]支持普通变基和交互式重排、改写、合并与丢弃。                                                                                                      |
| `reset`           | 直接   | [历史重置][actions]支持 soft、mixed、hard。                                                                                                                          |
| `restore`         | 直接   | [丢弃改动][git]可从索引恢复工作文件，[按行丢弃][lines]支持局部恢复。                                                                                                 |
| `revert`          | 直接   | [提交菜单][graph]调用[反向提交][actions]。                                                                                                                           |
| `rm`              | 部分   | [移除文件][git]删除工作文件，普通删除仍需另行暂存。[子模块或子树移除][nested]有专用的 `git rm` 路径。                                                                |
| `scalar`          | 未覆盖 | [仓库操作][repos]不提供 Scalar 登记和管理。                                                                                                                          |
| `shortlog`        | 未覆盖 | [历史图][graph]可按作者查找提交，缺少按贡献者汇总的短日志。                                                                                                          |
| `show`            | 部分   | [提交详情][graph]可看说明、文件和差异，未提供[通用对象查看](https://git-scm.com/docs/git-show)以任意查询树、标签对象和 blob。                                        |
| `sparse-checkout` | 未覆盖 | [工作树管理][worktrees]没有按目录定义稀疏检出范围的入口。                                                                                                            |
| `stash`           | 直接   | [贮藏浏览器](../src/features/git/components/GitStashBrowser.tsx)及[工作区][workspace]支持保存、查看、应用、弹出和删除。                                              |
| `status`          | 直接   | [文件状态][files]展示已暂存、未暂存、未跟踪、冲突和进行中的操作。                                                                                                    |
| `submodule`       | 直接   | [子模块面板](../src/features/git/components/GitNestedPanel.tsx)支持查看、初始化、更新、同步及移除。                                                                  |
| `switch`          | 直接   | [分支切换][git]支持切换已有本地分支、从远程分支新建跟踪分支。                                                                                                        |
| `tag`             | 直接   | [标签管理](../src/features/git/components/GitTagsDialog.tsx)可查看、创建、删除及推送标签。                                                                           |
| `worktree`        | 直接   | [工作树管理][worktrees]支持列出、创建、打开、修复与确认移除。                                                                                                        |

## 辅助命令（29）

辅助命令分为操作类 12 项和查询类 17 项。按 Git 名单逐项计数。[`annotate` 与 `blame` 的区别主要在输出格式](https://git-scm.com/docs/git-annotate)，这里两项共用同一个逐行追溯入口。

| 命令            | 判定   | 可操作范围、限制及代码证据                                                                  |
| --------------- | ------ | ------------------------------------------------------------------------------------------- |
| `config`        | 直接   | [项目配置][settings]与[全局配置][global]。                                                  |
| `fast-export`   | 未覆盖 | [配置导出][transfer]不导出 Git 对象流。                                                     |
| `fast-import`   | 未覆盖 | [配置导入][transfer]不导入 Git 对象流。                                                     |
| `filter-branch` | 未覆盖 | [交互式变基][history]没有按任意过滤器批量改写历史的入口。                                   |
| `mergetool`     | 未覆盖 | [内建冲突预览][conflict]不调度配置的 Git 合并工具。                                         |
| `pack-refs`     | 未覆盖 | [本地清理][cleanup]不打包引用。                                                             |
| `prune`         | 未覆盖 | [获取时修剪][fetch]针对过期远程跟踪引用，无清理不可达 Git 对象的入口。                      |
| `reflog`        | 未覆盖 | [恢复逻辑][recovery]内部查询近期检出记录，基线没有通用引用日志浏览。                        |
| `refs`          | 未覆盖 | [分支管理][repo]未提供低层引用存储检查或迁移。                                              |
| `remote`        | 直接   | [远端配置][settings]已可新增、修改地址、改名和移除。                                        |
| `repack`        | 未覆盖 | [本地清理][cleanup]不重新打包对象库。                                                       |
| `replace`       | 未覆盖 | [历史操作][history]没有对象替换引用的管理入口。                                             |
| `annotate`      | 直接   | [逐行追溯][blame]显示每行的来源提交。                                                       |
| `blame`         | 直接   | [逐行追溯][blame]展示作者、提交及代码。                                                     |
| `bugreport`     | 未覆盖 | [诊断][repair]未生成 Git 缺陷报告模板。                                                     |
| `count-objects` | 未覆盖 | [合并预览实现][mergenative]中的对象统计只用于测试。                                         |
| `diagnose`      | 未覆盖 | [诊断][repair]检查锁文件，未生成 Git 诊断压缩包。                                           |
| `difftool`      | 未覆盖 | [内建对比][comparison]没有启动 Git 配置的外部差异工具。                                     |
| `fsck`          | 未覆盖 | [诊断][repair]没有对象库完整性检查入口。                                                    |
| `gitweb`        | 未覆盖 | [查看远端][tools]仅打开仓库网页，不提供 Gitweb 服务。                                       |
| `help`          | 未覆盖 | [工作区][workspace]不提供 Git 命令手册。                                                    |
| `instaweb`      | 未覆盖 | [查看远端][tools]不会启动本地 Gitweb 服务器。                                               |
| `merge-tree`    | 部分   | [合并预览][mergepreview]利用[临时对象目录][mergenative]预测冲突，限定当前 HEAD 与所选来源。 |
| `rerere`        | 部分   | [全局设置][global]可切换复用冲突解决方案，未提供逐条查看与忘记。                            |
| `show-branch`   | 未覆盖 | [历史图][graph]未提供多分支提交归属矩阵。                                                   |
| `verify-commit` | 未覆盖 | [签名模块][signing]可签名，验签命令仅出现在测试中。                                         |
| `verify-tag`    | 未覆盖 | [标签管理](../src-tauri/src/commands/git_tags.rs)未提供标签验签。                           |
| `version`       | 未覆盖 | [原生接口][registry]未提供系统 Git 版本查看入口。                                           |
| `whatchanged`   | 未覆盖 | [历史图][graph]未提供逐提交输出原始文件变化的兼容命令视图。                                 |

## 本轮改后源码

沿用相同的命令名单和计分规则。以下结果来自工作区源码核对和本轮专项测试，尚未发布。实际验证范围见[验证记录](verification.md)。按优先级整理的设计方案见[功能候选](git-next.md)。

| 统计范围     | 直接 | 部分 | 未覆盖 |      仅计直接 |    直接或部分 |
| ------------ | ---: | ---: | -----: | ------------: | ------------: |
| 主要用户命令 |   24 |    4 |     17 | 24/45 = 53.3% | 28/45 = 62.2% |
| 辅助命令     |    4 |    3 |     22 |  4/29 = 13.8% |  7/29 = 24.1% |
| 两组合计     |   28 |    7 |     39 | 28/74 = 37.8% | 35/74 = 47.3% |

| 能力                                                                                                     | 可核对的行为                                                                                                                                                                               | 计数变化                                                    |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| [导出源码 ZIP](../src-tauri/src/commands/git_archive.rs)                                                 | 右键单条提交即可直接完成 `archive` 的主要任务。仅 ZIP，最大 1 GiB，不递归子模块，LFS 保留指针。                                                                                            |
| [上游管理](../src-tauri/src/commands/git_upstream.rs)与[标签保护](../src-tauri/src/commands/git_tags.rs) | 独立跟踪、临时刷新、忽略空白与标签冲突保护完善已有命令，不重复计分。                                                                                                                       |
| [分支审查][comparison]                                                                                   | 在「自分叉以来」中查看共同祖先到右侧版本的净变化，交换两侧可审查另一方。[原生用例](../src-tauri/src/commands/git_comparison.rs)也检查无法确定共同祖先时的行为。                            | 复用 `diff`，不涉及 `range-diff` 的补丁序列匹配。           |
| [找回旧提交](../src/features/git/components/GitRescueDialog.tsx)                                         | 分页查看当前工作树的 HEAD、本地分支记录或 GitGT 恢复点。对比后从旧提交建分支。[真实仓库用例](../src-tauri/src/commands/git_rescue.rs)检查跨页定位及建分支后 HEAD、索引和工作文件保持不变。 | `reflog` 由未覆盖变为部分。未提供日志删除、过期清理和改写。 |
| [当前项目远端管理](../src/features/git/components/GitRemoteSettings.tsx)                                 | 管理简单配置、查看跟踪关系、测试读取并配置多个推送地址。[推送窗口][repo]展示实际目标，[原生实现](../src-tauri/src/commands/git_remote.rs)在写入前复核。                                    | 基线已有 `remote`、`push`，不重复计数。                     |

## SourceTree 的远端操作流程

以从上游 `upstream/main` 拉取、向个人仓库 `origin` 推送为例。远端名称决定访问哪个仓库，分支决定读写哪个引用，历史图筛选决定当前展示哪些记录。三者可以独立选择。

| 步骤     | SourceTree 官方说明                                                                                                                                                                                                                                                        | GitGT 中对应的操作                                                                                                                                                         |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 配置远端 | 在[仓库设置](https://support.atlassian.com/sourcetree/kb/changing-remote-repository-path-on-sourcetree-using-git-or-mercurial/)中添加名称和地址，也可编辑或移除。                                                                                                          | 从「配置 → 远端」或「查看远端」旁的入口添加 `upstream`，保留 `origin`。测试读取不更新引用，也无法证明有推送权限。                                                          |
| 查看来源 | [历史图](https://support.atlassian.com/sourcetree/kb/viewing-log-history-of-a-repository/)可选全部或当前分支，单独控制远端分支可见性。在侧栏点远端分支会跳到其最新提交。                                                                                                   | 先[获取][fetch]上游引用。在[历史图][graph]中，多远端可按名称选 `upstream` 或全部来源，再选隐藏远端、仅显示本地分支跟踪的远端分支或显示全部远端分支。筛选不会改写跟踪关系。 |
| 拉取     | [Pull](https://support.atlassian.com/sourcetree/kb/commit-push-and-pull-a-repository-on-sourcetree/)先选远端仓库，再选远端分支。                                                                                                                                           | 在[拉取窗口](../src/features/git/components/GitPullDialog.tsx)选 `upstream` 和 `main`，确认要接收变化的本地分支和整合方式。仅想先看变化时，获取即可。                      |
| 推送     | [Push](https://support.atlassian.com/sourcetree/kb/commit-push-and-pull-a-repository-on-sourcetree/)选择要推送的本地分支和目标远端分支，可用[下拉列表选择其他已有远端分支](https://product-downloads.atlassian.com/software/sourcetree/ReleaseNotes/Sourcetree_3.0.html)。 | 在[推送窗口][repo]选 `origin`，确认本地分支、目标分支、跟踪选项和实际推送地址。此前查看的 `upstream` 不会替用户决定推送目标。                                              |

推送、拉取窗口的远端菜单底部均可打开同一管理界面。改名后保留选择，删除后需重新选择。两个窗口内刷新都只获取当前来源，不更改项目的获取偏好。

需要**每次任选一个目标**时，给两个仓库起不同的远端名。需要**一次推到多个地址**时，可为同一远端配置多个 `pushurl`。[Git 的远端配置](https://git-scm.com/docs/git-config#Documentation/git-config.txt-remoteltnamegtpushurl)会把推送发往全部配置的推送地址，可能部分成功。可以通过 [`git remote get-url --push --all origin`](https://git-scm.com/docs/git-remote)核对实际地址。多推送地址不会产生多个可单独筛选的远端来源。

## 20 款客户端及相关工具的工作流对比

覆盖桌面客户端、编辑器集成、终端界面、移动端和资产协作工具。各选有官方资料的代表性做法。右栏说明 GitGT 现有入口或建议取舍。未列出的功能不作有无判断。此处没有同机性能测试，不据此排名。

| 客户端及出处                                                                                                                                                                  | 可借鉴的操作                                            | GitGT 的取舍                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- |
| [SourceTree](https://support.atlassian.com/sourcetree/kb/viewing-log-history-of-a-repository/)                                                                                | 设置、同步窗口和历史图围绕同一组远端协作。              | 见上表。沿用已有窗口，区分浏览来源和写入目标。                              |
| [GitKraken Desktop](https://help.gitkraken.com/gitkraken-desktop/pushing-and-pulling/)                                                                                        | 侧栏可添加远端，也能将分支拖到远端分支触发推送。        | 保留远端快捷入口，写入前用推送窗口核对地址，避免拖放误发。                  |
| [Fork](https://git-fork.com/)                                                                                                                                                 | 图形化交互式变基可编辑、排序和合并提交。                | 编辑继续用现有变基流程，分支审查只读，减少误改历史。                        |
| [Tower](https://www.git-tower.com/help/guides/commit-history/reflog/windows)                                                                                                  | 切换 HEAD 或指定分支的引用日志，从旧记录建分支。        | 找回时先与当前提交对比，新建分支后留在原工作树。                            |
| [GitHub Desktop](https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/creating-an-issue-or-pull-request-from-github-desktop) | 发起拉取请求前预览当前分支相对基准分支的改动。          | 本地完成分支审查，托管平台登录和提交拉取请求另行评估。                      |
| [SmartGit](https://docs.syntevo.com/SmartGit/Latest/Manual/GUI/Branches-view)                                                                                                 | 勾选分支或整个远端组，控制提交图展示范围。              | 复用来源筛选和远端可见性，暂不增加逐引用的常驻选择树。                      |
| [VS Code](https://code.visualstudio.com/docs/sourcecontrol/history)                                                                                                           | 提交图区分待拉取、待推送的提交，可展开检查改动文件。    | 保留领先和落后提示，详细差异按需查看。                                      |
| [Sublime Merge](https://www.sublimemerge.com/)                                                                                                                                | 可按提交消息、作者、路径和内容搜索。                    | 复用历史和代码搜索，内容查询显式触发，避免每次输入都扫描仓库。              |
| [IntelliJ IDEA](https://www.jetbrains.com/help/idea/log-tab.html)                                                                                                             | 可让历史列表自动跟随所选分支过滤。                      | 区分定位和筛选，跳转时只在确认找到目标后放宽必要条件。                      |
| [TortoiseGit](https://tortoisegit.org/docs/tortoisegit/tgit-dug-bisect.html)                                                                                                  | 用正常、故障或跳过逐步二分定位引入问题的提交。          | 需要切换版本并处理暂停、退出和恢复，优先级低于只读查询。                    |
| [Lazygit](https://github.com/jesseduffield/lazygit#undo)                                                                                                                      | 基于引用日志撤销、重做部分提交和分支操作。              | 找回旧提交明确展示可恢复记录，避免让人误以为未提交内容也能恢复。            |
| [Magit](https://docs.magit.vc/magit/Staging-and-Unstaging.html)                                                                                                               | 选取整个差异块或其中一部分进行暂存和取消暂存。          | 沿用按行操作，在同一差异视图完成选择和核对。                                |
| [GitButler](https://docs.gitbutler.com/parallel-branches)                                                                                                                     | 在同一目录并行处理多条分支。                            | 用 Git 原生工作树隔离任务，保持与其他 Git 工具共享的工作目录语义。          |
| [Git Extensions](https://git-extensions-documentation.readthedocs.io/en/main/browse_repository.html)                                                                          | 在图中选择两个提交直接比较，也能按分支或标签跳转。      | 复用同一对比窗口切换两端差异和自分叉以来的变化。                            |
| [Git Cola](https://git-cola.readthedocs.io/en/latest/git-cola.html#archive)                                                                                                   | 可把版本导出为压缩包。                                  | 当前缺少 `archive`。若增加，需处理导出大小、覆盖确认、取消和残留文件。      |
| [SourceGit](https://github.com/sourcegit-scm/sourcegit#highlights)                                                                                                            | 远端分别指定 SSH 访问，支持保存与应用补丁、二分定位。   | 优先核对每个远端的实际读写地址，补丁与二分分别见候选 34 和 38。             |
| [GitLens](https://www.gitkraken.com/gitlens)                                                                                                                                  | 在编辑器中结合逐行溯源、文件历史和提交图。              | 当前选中行只保留一个“继续查历史”的入口。适合做候选 23。                     |
| [GitUp](https://gitup.co/)                                                                                                                                                    | 仓库快照和撤销便于回到此前的状态。                      | 先用 Git 已有的引用日志找回提交，减少自动记录和落盘，明确未提交内容的限制。 |
| [Anchorpoint](https://www.anchorpoint.app/)                                                                                                                                   | 为游戏资产提供团队文件锁和二进制文件协作。              | 当前优先选单文件属性检查和推送前大对象查询，服务端锁另行评估。              |
| [Working Copy](https://workingcopyapp.com/)                                                                                                                                   | 在 iOS 上与文件提供程序、外部编辑器配合，支持签名提交。 | 桌面保留系统工具衔接，可先增加复制代码位置与另存旧文件。                    |

## 对产品选择的影响

| 用户任务                   | 借鉴对象                             | GitGT 应优先保留的体验               | 可以领先一步的设计目标                                   |
| -------------------------- | ------------------------------------ | ------------------------------------ | -------------------------------------------------------- |
| 从上游拉取，向个人仓库发布 | SourceTree、GitKraken、SmartGit      | 查看、拉取、推送三种选择相互独立。   | 从确认按钮就能核对完整来源和目标，不需要来回打开设置。   |
| 第二次审查同一个分支       | GitHub Desktop、Fork、Git Extensions | 比较、交换和按文件阅读共用一个窗口。 | 记住上次看至哪个版本，提示历史被重写，允许只看新增改动。 |
| 线上修复是否合进多个版本   | VS Code、GitLens、IntelliJ IDEA      | 选中提交仍可回到原来的图和筛选。     | 同时查提交归属和等效补丁，解释两种结果为何不同。         |
| 改写后找回旧版本           | Tower、Lazygit、GitUp                | 先预览，再建分支，保留工作区。       | 在同一个窗口看懂旧版和新版之间丢失了哪些补丁。           |
| 大型仓库日常协作           | GitButler、SourceGit、Anchorpoint    | 工作树分离、手动触发耗时查询。       | 在推送前按需定位体积异常文件，避免全仓常驻扫描。         |

## 三项按需查询建议

以下尚未计入覆盖率。推荐沿用现有弹窗或菜单，不新增常驻面板、索引、定时扫描和后台网络请求。只在用户触发时运行，切换目标或关闭视图时取消并回收子进程。限定运行时间、返回条数和输出字节数，截断或超时要明确提示。部分克隆应[禁用隐式获取](https://git-scm.com/docs/git#Documentation/git.txt---no-lazy-fetch)，缺对象时提示先获取。

| 顺序 | 用户能解决的问题                     | 入口与实现                                                                                                                                                        | 开销及误判边界                                                                                                               |
| ---- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1    | 哪些分支或标签已包含这个修复？       | 提交详情按需展开「包含此提交」，用 [`git for-each-ref --contains=<提交>`](https://git-scm.com/docs/git-for-each-ref) 查询本地分支、远端跟踪分支和标签，分组显示。 | 查的是提交祖先关系，挑选后换了哈希可能查不到。远端结果以本地已获取的引用为准。限制输出仍可能遍历较长历史，禁止逐行自动查询。 |
| 2    | 为什么这个文件没出现在改动中？       | 在文件页的忽略操作旁提供路径输入，用 [`git check-ignore -v -z --stdin`](https://git-scm.com/docs/git-check-ignore) 展示命中规则的文件、行号和内容。               | 一次只查选中的路径，不扫目录。区分已跟踪、未匹配与 `!` 反向规则，避免误改忽略文件。                                          |
| 3    | 哈希变了，目标分支是否已有同一补丁？ | 在分支审查中主动点「检查等效补丁」，用 [`git cherry <基准> <待审分支>`](https://git-scm.com/docs/git-cherry) 标记 `-` 已有等效补丁、`+` 未发现等效补丁。          | 先用已有提交数限制两侧范围，超限跳过。计算需读取差异，成本高于前两项。压缩或冲突改写会影响结果，不据此自动丢弃提交。         |

[workspace]: ../src/features/git/GitWorkspace.tsx
[files]: ../src/features/git/components/GitFilesPage.tsx
[history]: ../src/features/git/components/GitHistoryDialogs.tsx
[graph]: ../src/features/git/components/GitGraphView.tsx
[repo]: ../src/features/git/components/GitRepositoryDialog.tsx
[comparison]: ../src/features/git/components/GitComparisonDialog.tsx
[cleanup]: ../src/features/git/components/GitCleanupDialog.tsx
[fetch]: ../src/features/git/components/GitFetchDialog.tsx
[settings]: ../src/features/git/components/GitSettings.tsx
[global]: ../src/features/git/components/GitGlobalSettings.tsx
[conflict]: ../src/features/git/components/GitConflictPreview.tsx
[mergepreview]: ../src/features/git/components/GitMergePreview.tsx
[blame]: ../src/features/git/components/GitBlameView.tsx
[worktrees]: ../src/workspace-worktrees.ts
[registry]: ../src-tauri/src/main.rs
[git]: ../src-tauri/src/commands/git.rs
[actions]: ../src-tauri/src/commands/git_graph_actions.rs
[repos]: ../src-tauri/src/commands/git_repositories.rs
[lines]: ../src-tauri/src/commands/git_lines.rs
[nested]: ../src-tauri/src/commands/git_nested.rs
[transfer]: ../src-tauri/src/commands/git_transfer.rs
[recovery]: ../src-tauri/src/commands/git_recovery.rs
[repair]: ../src-tauri/src/commands/git_repair.rs
[tools]: ../src-tauri/src/commands/project_tools.rs
[mergenative]: ../src-tauri/src/commands/git_merge_preview.rs
[signing]: ../src-tauri/src/commands/git_signing.rs
