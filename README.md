<p align="center"><img src="assets/icon.svg" width="96" height="96" alt="GitGT logo"></p>
<h1 align="center">GitGT</h1>
<p align="center"><strong>让每个仓库，优雅地各就其位！</strong><br>GitGT · Git Turbo 在一个窗口中管理 Git 的一切</p>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center"><a href="https://github.com/biugle/gitgt/releases/latest">下载</a> · <a href="https://github.com/biugle/gitgt/releases/latest/download/CHANGELOG.zh.md">更新日志</a> · <a href="https://github.com/biugle/gitgt/issues">问题反馈</a></p>

GitGT 是适用于 macOS 和 Windows 的轻量 Git 图形客户端。在清晰的工作区里管理仓库、分支、提交、差异与工作树，完成日常 Git 操作。

## 为什么选择 GitGT

- **轻量架构**：使用系统 WebView 与已安装的 Git；Git 页面按需加载，布局更新按帧合并，长列表虚拟滚动，非活动项目回收历史、差异和图片。读取可取消且有界，Git 写操作保留校验和锁保护。
- **多仓库与多窗口**：双层分组和项目标签支持拖动、固定和排序；在一个窗口切换项目，也能独立打开项目或整组仓库。macOS 可选菜单栏图标，十款单色图标可随时更换，直接打开项目、终端和文件夹。
- **清晰的 Git 工作流**：暂存、提交、Fetch、Pull、Push、分支、标签、储藏、合并、变基、挑拣、回退、子模块和子树。普通新建提交默认运行项目 hooks，改写或整合已提交历史时单次绕过；确认阻断型 hook 失败后提供对应操作的一次性恢复。
- **历史与差异**：提交图保留 Git 日期顺序和真实父提交关系，以稳定车道绘制对齐的直线组，净空充分且均匀的过渡采用短曲线。支持三种密度、可锁定的筛选条件、分支定位、作者与提交者溯源和跟随重命名的文件历史。统一差异及并排差异支持 Hunk 与块内选行暂存，Blame 高亮本次改动；支持文本、图片与 SVG 对比及逐块处理冲突。
- **文件类型图标**：常见代码、配置、文档、图片与归档类型各有对应图标，未知类型有清晰兜底；变动状态独立展示。
- **并行工作树**：建议分支名称和目录，关闭标签保留工作树，随时重新打开；另有 Git-flow、可选 Git LFS 和 macOS 快速查看。
- **本地 AI Agent**：可在设置中开启，连接本机 Codex、Claude Code、OpenCode、Gemini CLI、GitHub Copilot、Cursor Agent，使用已有账户或自定义模型供应商。每个工作树拥有独立对话，提供提交说明建议、变更总结与风险检查、冲突协助、分支对比、错误分析和 Actions 脚本草稿。
- **精美界面与体验**：紧凑对齐、圆角控件、流畅分支定位和项目切换，兼容两种系统与浅深色主题。
- **随心外观与语言**：浅色、深色与 21 套本地配色，独立界面和差异字体；通用界面与 Git 操作区可分别选择语言。
- **一键配置迁移**：导出、导入软件偏好，可包含安全的通用 Git 配置；包含 Git 姓名和邮箱、常用文本、分组结构与同系统脚本；项目路径、SSH、凭据和签名密钥不随配置迁移。
- **自动更新**：默认在启动时检查并自动下载验签；安装前仍由你确认，可在设置中关闭自动下载。

## 看看界面

### 浅色

![GitGT 浅色提交历史](site/public/screenshots/history-light.webp)

### 提交说明建议

![GitGT 自动生成提交说明，按 Tab 或双击接受](site/public/screenshots/commit-light.webp)

### 深色

![GitGT 深色 AI Agent 提交前风险检查](site/public/screenshots/ai-dark.webp)

截图来自虚构的演示仓库，AI 回复由本地模拟 Agent 提供。

## 开始使用

从 Releases 下载 macOS Universal DMG、Windows x64 EXE。**需要另外安装 Git**；GitGT 使用系统 Git，已经安装可用的 Git 时无需重复安装。Git LFS 仅在需要时自行安装与开启。

打开现有仓库、克隆仓库或新建仓库，然后在欢迎页和分组标签中管理项目。Git 凭据与 SSH 解锁由系统 Git、凭据管理器和代理管理。

AI 功能默认关闭。开启后自动检测本地 Agent，选择已安装的 Agent、模型和推理强度后可点击「测试」检查连接，再从 Git 工作区底部打开项目对话。小美（[Powered by AoraBot](https://github.com/sam70361/aora-bot)）默认开启，可在 AI 功能下方单独关闭。即使关闭 AI，小美也会反馈 Git 操作和软件更新进度。当前项目的 AI 任务运行时，小美持续显示思考气泡，直到任务结束。前台空闲时每 40 秒随机问候并做一个动作。AI 可用时，单击小美打开或收起对话。引用回复可在输入框上方展开或移除，生成期间可将引用和附件一起排队发送。自动提交说明可按 Tab 或双击接受。AI 总结解释变更目的和影响，提交前风险检查单独检查暂存内容并给出风险等级。上下文默认保留 3 天，可在设置中调整。会话复用未变化的项目上下文，支持查看 Token 用量、压缩及失效恢复。Actions 脚本支持在对话中连续修改并回填草稿，提交说明接受、脚本回填、冲突及补丁处理的实际结果会成为后续项目对话的上下文。

## 更多信息

[功能与行为规范](docs/spec.md) · [AI Agent](docs/ai.md) · [Git 操作及 hooks](docs/git.md) · [提交图绘制规范](docs/git-graph.md) · [开发与构建](docs/development.md) · [发布流程](docs/releases.md) · [官网部署](docs/website.md) · [实机与源码验证记录](docs/verification.md) · [架构](docs/architecture.md)

GitGT 使用 [MIT](LICENSE) 许可。第三方来源及必要版权记录见 [NOTICE.md](NOTICE.md)。

<p align="center"><sub>向 VS Code、SourceTree、GitKraken 看齐并超越～</sub></p>
