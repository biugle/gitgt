# v0.1.28 UI 与文案评审

## 范围和方法

范围为 v0.1.20 之后到本次发布的用户界面改动，以及本轮远程分组、认证、分支整理、底栏编辑工具和视频脚本。按实际提交范围检查入口、布局、状态、反馈、键盘、tooltip、语言与资源释放。所有更改遵循 GitGT 的 PRODUCT、DESIGN 和所属领域规范。

参考 GitGT 的 [设计检查视角](../.skillshare/skills/gitgt-ui-review/references/design-lens.md)，以及 Apple Design Skill 固定快照 f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb 的 [Accessibility / Vision](https://raw.githubusercontent.com/dickwu/apple-design-skill/f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb/references/hig/accessibility.md)、[Layout / Visual hierarchy 与 Adaptability](https://raw.githubusercontent.com/dickwu/apple-design-skill/f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb/references/hig/layout.md)、[Buttons / Content](https://raw.githubusercontent.com/dickwu/apple-design-skill/f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb/references/hig/buttons.md)。仅采用控件命名、层级、适应窗口和键盘可用性等原则，平台特有行为按对应系统核验。

源码扫描覆盖本范围内 101 个非测试 TSX 文件、342 个按钮、112 个纯图标按钮和 198 处省略显示。四个编辑器按钮的无障碍名称由共享 actionProps 提供；批量文件预览的完整路径由行级 tooltip 提供，不作为缺陷。扫描用于定位候选，不能替代实际界面和屏幕阅读器验收。

## 发现与处理范围

| 优先级   | 位置与证据                                                                     | 影响及最小改动                                                          | 状态                                      |
| -------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------- |
| P2       | 认证平台选项、远端测试及分支整理入口                                           | 平台选项居左，测试结果与右侧按钮一组，四处入口共用整理弹窗              | 已按用户指定范围修复并在 macOS Dev 验收   |
| P2       | GitWorkspace 当前分支省略、GitFilePreviewTitle 空标题、GitFilesPage 无远端提示 | 省略后缺完整 tooltip；补充现有共享提示，不改变布局与 Git 操作           | 用户已选择本版修复，已补齐并增加回归      |
| P2       | 视频英文仍将 Linux 描述为自行构建，PRODUCT 与开发说明仍列两个平台              | 统一实际三平台下载、Linux 手动升级和四种托管服务的能力边界              | 已修复，随本版校验                        |
| 用户指定 | 贮藏后的底栏工具                                                               | 内置编辑器开启时显示对比、编辑两个纯图标，复用 shell 入口和完整 tooltip | macOS Dev 两个入口与开关隐藏/恢复实测通过 |

## 功能检查矩阵

自动化与源码检查包括相应模块的现有回归测试；实际界面列单独记录本轮操作，不把模拟 API 或源码检查写成目标系统实测。

| 功能域             | 本轮重点                                                             | 源码与自动化证据                                                          | 实际界面记录                                                                                      |
| ------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 工作区、分组与窗口 | 两层标签、标题导航、独立窗口、当前窗口路由、关闭与返回               | workspace-shell、window-lifecycle、window-controls、title-menu            | 本地标签、设置往返及关闭恢复实测；独立窗口路由由回归覆盖                                          |
| 文件状态与批量操作 | 列表/树/分组、筛选、组按钮、批量预览、拖动数量、写前复核             | GitFilesPage、GitFileBatchMenu、GitStatusFiles、gitFileBatches            | 列表/分组、暂存/未暂存、并排/上下差异实测；拖动与写前复核由回归覆盖                               |
| 历史与搜索         | 普通/代码搜索、附近进度、分页、筛选锁、定位、密度和多选复制          | GitGraphView、gitGraphState、history 搜索与导航测试                       | 查询命中一条、清空恢复 18 条历史与当前分支导航实测；分页由回归覆盖                                |
| 版本与分支对比     | 两端/分叉差异、共同提交、独有提交、工作区、找回旧提交                | GitComparisonDialog、ComparisonRail、GitRescueDialog                      | 分支审查的共同点、独有提交和文件统计实测；找回/工作区由回归覆盖                                   |
| 差异与冲突         | 合并/词级/并排/堆叠/流式、空侧指引、语法按钮、三方预览和未解决块定位 | GitPatchPreview、usePreviewSyntax、conflictStages、conflictDiff           | JSON 并排/上下和差异模式实测；流式与三方冲突由回归覆盖                                            |
| 分支、标签、贮藏   | 单项操作、上游、保护、批量动作、确认与关闭                           | GitRepositoryDialog、branchContextMenu、GitTagsDialog、GitStashBrowser    | 新建分支表单、单项菜单和标签/贮藏入口实测；写入由回归覆盖                                         |
| 分支整理与工作树   | 四入口、基准、筛选全选、混选数量、远端双确认、锁定和清理预览         | GitCleanupDialog、GitWorkspace、worktree 回归                             | 新版四入口逐一打开；混选数量、基准重查、锁定禁删和取消确认实测                                    |
| 远端与同步         | 地址、多推送目的地、读取测试与取消、跟踪、领先/落后预览              | GitRemoteSettings、GitTrackingBadges、GitSyncDirection、GitUpstreamDialog | 新版本地 bare 远端读取成功，结果与按钮位置实测；取消/错误由回归覆盖                               |
| 远程分组与平台认证 | 四服务入口、HTTPS/令牌/SSH 草稿、取消恢复、分页选择、只读限制        | GitSettingsBatch、GitSshSettings、hosted-shell、hosted/workspace          | 通用四服务、左对齐和取消恢复实测；新版新增账号与自建地址复核                                      |
| 远程历史与协作     | 相同图/差异、标签按需、PR/MR 和只读 Issue、导出、平台限制            | hosted/History、catalog、workspace；原生 provider 测试                    | 已有 GitHub 账号只读历史/差异与 Issues 空态实测；其他平台由回归覆盖，未新增授权                   |
| 文件编辑           | 项目/独立/配置入口、编码换行、JSON、查找替换、多光标、保存与外部变化 | editor/document、search、surface、EditorDialog、WorkspaceEditor           | 底栏选文件、JSON 压缩与撤销、查找控件、设置开关实测                                               |
| 文本与行/文件历史  | 两/三栏、逐栏编辑、粘贴一次、撤销、历史、关闭保留                    | ManualDiffDialog、CompareEditor、LineHistoryDialog、GitFileHistoryDialog  | 两栏编辑、粘贴、对比与草稿确认实测；三栏与行/文件历史由回归覆盖                                   |
| AI 设置            | CLI 检测、模型来源、任务选择、自定义供应商、推理强度                 | ai/settings-view、provider-settings、models、preferences、原生 Agent 测试 | Codex/Claude 检测结果、模型与推理设置实测；未发付费请求                                           |
| AI 对话与任务      | 会话、草稿、流式停止、确认每次写入、并发/过期任务                    | AiHost、assistant、conflict、commit-suggestion、motion                    | 会话空闲态、发送禁用、模型/强度与关闭实测；流式/写入由回归覆盖                                    |
| Actions 与工具     | 脚本草稿、触发设置、历史详情、反馈归属、Git-flow/LFS/恢复入口        | GitActionsDialog、GitCommandHistoryDialog、GitOptionalTools、gitActions   | Actions 管理、高级触发器、命令历史空态实测；未执行脚本                                            |
| 设置与更新         | 偏好迁移、路径、签名、编辑入口、系统差异、确认安装                   | settings、config-transfer、updates、update-runtime、native-menu           | 已有 GitHub 账号只读历史/差异与 Issues 空态实测；其他平台由回归覆盖，未新增授权；签名升级单独记录 |
| 外观与可访问性     | 21 配色、八语言、长值、窄/宽窗口、焦点、tooltip、减少动态            | palettes、i18n、Picker、ContextMenu、select-control、tooltip、motion      | 明暗、完整长值、原生控件焦点和 tooltip 实测；八语言/窄布局由回归覆盖                              |
| 官网与下载         | 三平台直接下载、DEB、按需视频、截图、语言、真实版本和校验值          | site、downloads、release、marquee、GitHub API 与发布脚本测试              | 八语言与三平台下载回归通过；公开版本在发布后单独核验                                              |

## 视频结构核验

教学版正式接入远端读取测试 6 秒和分支/工作树整理 30 秒，保留 19 章。逐镜编号、台词区间、镜头起点与顺序均已程序核对，中英两列非空。短版只换镜与台词，不改变时长。

| 版本       | 时长      | 中英台词行 | 镜头 |
| ---------- | --------- | ---------- | ---- |
| 教学版     | 34:10.800 | 312        | 857  |
| 两分钟导览 | 02:00.000 | 25         | 59   |
| Pull 实验  | 01:29.166 | 13         | 31   |
| 60 秒预告  | 01:00.000 | 16         | 35   |

## 验收边界

当前宿主是 Apple Silicon macOS。Windows WebView2、Intel Mac、Linux 桌面交互、真实外部平台授权、各 Agent 的付费生成和新一轮两版本签名升级需各自环境或账号，不能从本次 macOS 操作或模拟 API 推定通过。CI 对不可变标签的源码、跨系统原生检查、三平台打包、签名与公开下载另行记录。
