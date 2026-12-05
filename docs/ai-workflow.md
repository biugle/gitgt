# AI 开发工作流

所有 AI 工具先遵循根目录 `AGENTS.md`、架构和改动所属领域文档。`CLAUDE.md` 与
`.cursor/rules/gitgt.mdc` 只指向这份规则；不维护另一套代码、UI 或发布标准。
Skills 提供具体工作流，不能扩大用户授权或覆盖产品行为约束。普通开发直接遵循规范，
不必加载所有 skills，也不启动整站 UI 扫描。

## 共享与发现

唯一可编辑源是 `.skillshare/skills/`，项目配置是 `.skillshare/config.yaml`。
采用 [Skillshare](https://github.com/runkids/skillshare) 项目模式，copy 模式避免 Windows
符号链接权限和 Git checkout 差异。Codex 的 `.agents/skills/` 同步副本提交到仓库，
让新 checkout 可直接发现；Claude/Cursor 的本地同步副本忽略提交。其他 AI 工具直接读取
源目录，或在项目配置里添加自己的目标。规则始终读取根目录文档，不依赖某个人的绝对路径。

`pnpm skills:sync` 通过本地包装脚本调用 Skillshare。`.skillshare/codex-manifest.json`
只保存已同步副本的内容身份，帮助新 checkout 安全接管已有 Codex 副本并更新；机器时间
保留在忽略的本地 manifest。它由同步生成，不手工编辑。不同的本地副本不会被强制覆盖，
同步后还会检查 Codex 内容一致性。

包装脚本在调用 copy 同步前比较三种目标的已审阅文件快照；存在本地修改或额外文件时
直接拒绝，避免 Skillshare copy 覆盖用户内容。新增工具目标时也要同步更新包装脚本的
目标检查范围；目标为空或不存在时允许首次创建。

当前配置已用 Skillshare 0.20.20 的项目模式验证。Skillshare 是可选开发者 CLI，
不属于 npm/runtime 依赖、桌面服务或 CI 前置条件。安装由开发者选择，参考上游说明；
不要自动安装全局工具、修改全局 agent 配置、同步 hooks/MCP，或执行远程安装脚本。

```sh
rtk proxy skillshare sync -p --dry-run
rtk proxy pnpm skills:sync
rtk proxy pnpm skills:check
```

只在维护或接入 skills 时同步。先审阅 dry-run；目标有不同的本地内容时解决冲突，
不要加 `--force` 覆盖。修改源后同步并审阅 Codex 副本；检查会拒绝内容、文件集合、命名
或本地链接漂移。外部 skills 固定来源版本并保留许可证，升级作为独立的规则变更审阅。
同步不意味着允许 skill 中的外部发布、发信、安装或破坏性动作。

## 可用 skills 与触发

| Skill                 | 用户触发                           | 执行范围                                               |
| --------------------- | ---------------------------------- | ------------------------------------------------------ |
| `gitgt-ui-review`     | UI 评审、审美/布局优化，或接受提议 | 评审只报告；润色只修改同意的 UI 范围                   |
| `gitgt-ui-copy`       | 精简文案、去掉多余提示，或接受提议 | 保留风险、错误、恢复、可访问名称和所有翻译             |
| `gitgt-code-cleanup`  | 死代码分析、依赖清理、代码精简     | 报告候选；清理前核实真实调用和稳定协议                 |
| `gitgt-verify`        | 验证、校验、verify                 | 完整现有源码门禁，按顺序执行                           |
| `gitgt-release-check` | 发布前检查、release check          | 本地 AI 检查、版本/双语说明/流程检查、源码验证         |
| `gitgt-release`       | 明确发布版本、发版                 | 现有版本准备、精确范围提交、新标签与推送，交给 CI 发包 |

Codex 可直接使用 `$gitgt-ui-review` 等名称；其他工具使用其 skill 调用方式或直接指定源文件。
UI review/copy 的 Codex metadata 禁止隐式调用，其他工具由 `AGENTS.md` 中相同的确认规则约束。

看到“可能准备发版”“接近发布”等倾向时，只提供具体提议，不运行检查或修改版本。
例如：“这次改了设置页面，要不要做一次 UI 一致性和文案评审？”提议只针对当前改动，
用户接受后再执行；明确请求评审已经是授权。接受/拒绝决定在本次会话中保留，不重复问。
用户不选择 UI 评审时，技术发布流程仍可继续。

明确请求发布前检查或发布时，在本地 AI 流程执行 `pnpm check:ai` 与源码门禁。
本地门禁失败可以修复授权范围内的根因；不得降低检查或把别人的修改一起提交。
用户只问发布方案时提供方案，不把提问当成发版授权。

## Knip 的使用边界

[Knip](https://knip.dev/) 通过 `pnpm dlx knip@6.50.0` 固定版本按需运行，首次运行需网络，
后续复用 pnpm 缓存。不增加根目录 dependencies/devDependencies 或 CI 安装成本。
它分析 JS/TS 文件、导出和 npm 依赖，不检查 Rust 的真实可达性，也不能证明 Git IPC、
JSON 默认文件、兼容性别名或未来设置字段可以删除。

```sh
rtk proxy pnpm report:unused  # 保留候选报告；执行/配置错误仍失败
rtk proxy pnpm check:unused   # 有未使用候选就返回失败
rtk proxy pnpm check:ai       # 本地 skill 一致性 + Knip 报告
```

`report:unused` 使用 Knip 的 `--no-exit-code`，仅把候选保留为建议；配置加载/执行错误
仍返回失败。不要使用 `--fix`、`--allow-remove-files`，不要为了通过而扩大 ignore。
核实动态 import、locale 注册、HTML/public 入口、Tauri 注册与 Rust include、工作流命令
后再做用户授权的清理；本次接入只建立规则和报告，不删除业务代码。

`knip.json` 显式补充 Vercel handlers 和 workflow 通过 `require` 调用的 archive bot。
package scripts、桌面/网站 HTML 入口、首屏 bootstrap、Vite/Vitest 和其他 workflow
命令由 Knip 插件识别；CSS import 也纳入分析。明确保留以下检测例外：

- `@tauri-apps/cli`：`scripts/native.mjs` 通过固定 node_modules 路径调用原生 CLI。
- `lipo`、`skillshare`：Apple 系统工具和开发者 CLI，非 npm binary。

新增入口或例外必须对应真实外部调用并更新这段记录。未使用候选不会成为新产品需求。

## CI、发布与开发资源

AI skill 同步/一致性检查、Knip 报告和 UI 评审均不加入 Actions，不加入 CI 已使用的
`pnpm check`、`pnpm verify`。现有标签、双平台构建、签名校验和自动归档流程保持其职责。
本地显式 release 流程组合这些工具；相同源与配置上的成功检查不重复运行。

开发 skills、许可证、同步配置与 CLI 不进入桌面或网站产物；Vite 开发服务器拒绝这些
目录的文件访问。运行 UI 评审不新增产品 hooks、运行时引擎、后台服务、遥测或远程字体。

Impeccable 仅作为 `gitgt-ui-review` 的固定版本设计参考，针对 GitGT 的紧凑原生界面
重新编写。保留 Apache-2.0 许可证和来源；不安装它的 engine、live overlay、hooks、遥测
或在线目录。现有 `PRODUCT.md`、两份 `DESIGN.md`、语义 tokens 与共享控件优先。
