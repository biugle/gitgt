# AI 开发工作流

所有 AI 工具先遵循根目录 `AGENTS.md`、架构和改动所属领域文档。`CLAUDE.md` 与
`.cursor/rules/gitgt.mdc` 只指向这份规则；不维护另一套代码、UI 或发布标准。
Skills 提供具体工作流，不能扩大用户授权或覆盖产品行为约束。普通开发直接遵循规范，
不必加载所有 skills，也不启动整站 UI 扫描。

## 命令运行工具

Shell 命令按根目录 `AGENTS.md` 使用 RTK 前缀；没有专用适配器时用 `rtk proxy`。RTK 官方项目为
[rtk-ai/rtk](https://github.com/rtk-ai/rtk)。RTK 是可选的开发者命令包装器，不是 GitGT 依赖；
若当前环境没有 RTK，遵循用户对安装或本次直接运行命令的明确授权，不要让包装器缺失阻塞工作。

## Windows 实机性能排查

性能调查先遵循 [Windows 实机性能排查清单](windows-performance-checklist.md)：使用源码 Dev 和代表性数据，
把 Git 命令、输入反馈、内容绘制、自动化截图和主机负载分开计时；内存采样覆盖原生进程与 WebView2
进程树。真实仓库只读检查，Fetch/Pull/变基等写操作用临时隔离仓库和本地 remote 测试。没有同机对照或帧
时间证据时，不宣称达到其他系统的流畅度；自动化 click/screenshot 耗时不能代替 UI latency。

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
| `gitgt-ui-review`     | UI 评审、审美/布局优化，或接受提议 | 联合两类设计参考提出方案；修改前由用户选择范围         |
| `gitgt-ui-copy`       | 精简文案、去掉多余提示，或接受提议 | 保留风险、错误、恢复、可访问名称和所有翻译             |
| `gitgt-code-cleanup`  | 死代码分析、依赖清理、代码精简     | Knip 候选由 AI 核实；无风险的行为保持型清理可自主完成  |
| `gitgt-verify`        | 验证、校验、verify                 | 完整现有源码门禁，按顺序执行                           |
| `gitgt-release-check` | 发布前检查、release check          | 本地 AI 检查、版本/双语说明/流程检查、源码验证         |
| `gitgt-release`       | 明确发布版本、发版                 | 现有版本准备、精确范围提交、新标签与推送，交给 CI 发包 |

Codex 可直接使用 `$gitgt-ui-review` 等名称；其他工具使用其 skill 调用方式或直接指定源文件。
UI review/copy 的 Codex metadata 禁止隐式调用，其他工具由 `AGENTS.md` 中相同的确认规则约束。

每次功能新增或调整都同步更新中英文 README、产品规范、相关领域文档和官网八种语言。发版前按上个版本以来的实际改动核对入口、默认值、使用条件和限制，并核对中英文发布说明。

看到“可能准备发版”“接近发布”等倾向时，只提供具体提议，不运行检查或修改版本。
例如：“这次改了设置页面，要不要做一次 UI 一致性和文案评审？”提议只针对当前改动，
用户接受后再执行；明确请求评审已经是授权。接受/拒绝决定在本次会话中保留，不重复问。
用户不选择 UI 评审时，技术发布流程仍可继续。

明确请求发布前检查或发布时，在本地 AI 流程执行 `pnpm check:ai` 与源码门禁。
本地门禁失败可以修复授权范围内的根因；不得降低检查或把别人的修改一起提交。
用户只问发布方案时提供方案，不把提问当成发版授权。

## UI review 的组合方法

接受一次完整 UI review 后，先查看实际目标界面和 GitGT 的 `PRODUCT.md`、所属 `DESIGN.md`、
共享 tokens 与控件，再组合两种互补的参考：固定快照的 Apple Design Skill 用于相关平台的
HIG、可访问性、键盘/指针和系统交互检查；GitGT 已改写的 Impeccable design lens 用于信息层级、
布局节奏、视觉细节、响应式边界和成品感。只按目标加载少量相关资料，不扫描全站。

Apple 的 macOS 建议只用于 macOS 对应行为；跨平台原则可转译到 Tauri/WebView，不能把 macOS
控件模式硬套到 Windows。GitGT 的行为、密度、颜色、交互和无障碍规范优先于外部风格建议。
输出按影响排序的发现和具体优化方案，注明界面证据、适用原则、受影响任务、建议改动及风险；
review 保持只读，广泛润色须由用户选择方案后再做。用户明确指定的小范围 UI 修复仍可直接执行。

本地只读引用 Apple Design Skill 快照 `f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb` 与现有
Impeccable 适配快照；不安装其运行引擎、hooks、在线目录或遥测，不自动抓取指南，也不复制
Apple HIG 原文。升级或加入其他上游资产要单独审阅版本与许可证。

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

`report:unused` 使用 Knip 的 `--no-exit-code`，将候选交给 AI 逐项核实；配置加载/执行错误
仍返回失败。不要使用 `--fix`、`--allow-remove-files`，不要为了通过而扩大 ignore。显式 Knip
走查或发布流程中，核实动态 import、locale 注册、HTML/public 入口、Tauri 注册与 Rust include、
工作流命令及兼容协议后，可自主清理证据充分且不改变行为的死代码。无法确认真实调用、兼容性、
所有权或用户期望时才暂停询问。报告本身不代表必须删除全部候选。

`knip.json` 显式补充 Vercel handlers、workflow 通过 `require` 调用的 archive bot，以及该 bot
通过 `pathToFileURL` 加载的发布历史模块。package scripts、桌面/网站 HTML 入口、首屏
bootstrap、Vite/Vitest 和 GitHub Actions 中直接调用的脚本由 Knip 识别；CSS import 也纳入分析。
测试入口 `scripts/testing/run.mjs` 动态枚举 `scripts/*.test.mjs`，因此在 `entry` 显式声明这批实际执行的测试文件。仅当外部调用方无法被 Knip 发现时，才显式加入 `entry`。明确保留以下检测例外：

- `@tauri-apps/cli`：`scripts/native.mjs` 通过固定 node_modules 路径调用原生 CLI。
- `lipo`、`skillshare`：Apple 系统工具和开发者 CLI，非 npm binary。
- `releaseHistoryMarkdown`：`scripts/archive-release-bot.cjs` 通过 `pathToFileURL` 动态导入，Knip 无法静态识别；它由归档 workflow 实际调用，必须保留。

新增入口或例外必须对应真实外部调用并更新这段记录。未使用候选不会成为新产品需求。

## CI、发布与开发资源

AI skill 同步/一致性检查、Knip 报告和 UI 评审均不加入 Actions，不加入 CI 已使用的
`pnpm check`、`pnpm verify`。标签验证由只读 `verify.yml` 执行，正式签名打包使用独立 runner、缓存和发布元数据。本地验收、检查和清理按 [开发流程](development.md) 执行。
本地显式 release 流程组合这些工具；相同源与配置上的成功检查不重复运行。

开发 skills、许可证、同步配置与 CLI 不进入桌面或网站产物；Vite 开发服务器拒绝这些
目录的文件访问。运行 UI 评审不新增产品 hooks、运行时引擎、后台服务、遥测或远程字体。

Impeccable 仅以固定版本的改写设计参考参与 `gitgt-ui-review`；保留 Apache-2.0 许可证和来源，
不安装 engine、live overlay、hooks、遥测或在线目录。Apple Design Skill 以固定版本作为只读
HIG/无障碍参考，技能源为 MIT，HIG 原文仍属 Apple 且不复制到仓库。现有 `PRODUCT.md`、两份
`DESIGN.md`、语义 tokens 与共享控件优先。
