# GitGT 产品与开发规格

本文以 0.1.8 已发布功能及当前未发布的工作区改动为基线，汇总软件功能、交互规则、工程边界与本轮交付调整，供开发、维护和验收使用。实现细节由对应领域文档维护；新增需求应先明确行为与边界，再更新代码、测试和文档。发布状态、平台实测结果以 [验收记录](verification.md) 和实际发布流程为准。

## 1. 产品定位

GitGT 是面向 macOS 和 Windows 的桌面 Git 客户端，用一个窗口管理多个仓库、分组和并行工作树，也支持按需打开独立窗口。

产品表达为「让每个仓库，优雅地各就其位！」，说明语为「GitGT · Git Turbo 在一个窗口中管理 Git 的一切」。核心目标是操作清晰、响应顺畅、资源有界，并保持 Git 数据与操作语义可靠。

软件使用已安装的系统 Git，不替用户托管凭据或密钥。Git LFS 等扩展由用户按需安装与开启；普通仓库功能不依赖这些扩展。浏览器开发预览只展示界面，不能代替原生应用操作真实仓库。

## 2. 项目组成与职责

| 模块       | 职责与入口                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------ |
| 产品配置   | `app.config.json` 统一管理名称、版本、平台身份、窗口、更新源、字体选项与资源预算                 |
| 原生应用   | `src-tauri/` 使用 Rust/Tauri 处理 Git、权限、平台菜单、窗口、配置文件和进程生命周期              |
| 平台壳     | `src/main.ts` 管理主页、分组与项目 tab、系统设置、更新及应用生命周期                             |
| Git 功能域 | `src/features/git/` 使用 React/Zustand，承载状态、历史、差异、操作与配置界面，打开仓库时按需加载 |
| 共享控件   | `src/shared/` 管理选择器、弹层、tooltip、复制与焦点规则、日期、配置转移及日志渲染                |
| 外观       | `src/theme/`、`src/font-faces.css` 管理本地主题和字体；所有桌面区域共享语义颜色                  |
| 官网       | `site/` 独立构建产品介绍、截图、下载、更新日志和常见问题，不进入桌面包                           |
| 构建与发布 | `scripts/`、`.github/workflows/release.yml`、`vercel.json` 管理配置生成、检查、打包、发布及部署  |
| 规格与证据 | `docs/`、`DESIGN.md`、`changes/` 分别记录领域行为、界面标准和版本变更                            |

平台壳保持无框架 TypeScript/Vite 实现，Git 渲染域与原生边界独立。业务通过类型化 API 调用原生命令；平台壳统一使用官方窗口与更新集成。详细职责见 [架构](architecture.md)。

## 3. 工作区与窗口

### 3.1 主页和仓库入口

主页提供打开本地仓库、克隆、创建仓库和扫描目录。最近项目按一行两个展示，最多六个；更多入口打开可搜索的完整最近项目列表。

克隆接受 HTTPS、SSH/scp 和 Git 协议地址。输入后执行可取消的远端校验，显示读取、有效或无效状态；当前地址通过校验后，才允许选择目标目录与执行克隆。默认目标由已配置文件夹与仓库名称组成；用户已经修改的名称和路径不会被新建议覆盖，过期校验结果不能授权另一个地址。

扫描有深度和数量上限，跳过常见依赖、构建及 Git 内部目录，不跟随目录符号链接。克隆失败时保留部分目标供用户检查，不静默删除目录。

### 3.2 分组和项目 tab

- 分组占第一行，项目占第二行；两行均可横向滚动，右侧操作按钮固定可见。
- 支持排序、固定左侧、分组移动，以及将项目直接拖入分组；变更同步至同一产品身份的其他窗口。
- 拖动元素保留实线边框，原占位显示虚线；双击行内空白区域打开新增入口。
- 项目和分组支持右键在新窗口打开。项目删除单独确认，默认只删除记录；删除本地目录必须额外勾选，并经过路径保护。
- 原生打开结果确认仓库规范路径后，合并别名对应的 tab 和最近记录，保留分组、固定状态及工作树关联。

### 3.3 生命周期与平台行为

关闭 tab 释放视图，工作树仍留在磁盘。最后一个窗口关闭后应用退出；显式隐藏保留窗口与进程，下次激活恢复已有窗口。重启需要确认，并等待配置保存与 Git 写操作完成后重新启动。

标题单击回到最近工作区，没有记录时显示短暂爱心反馈；双击回主页。版本号双击打开关于，没有更新时单击显示爱心，有更新时单击下载。下载进度在底部和关于页同步展示，切页仍保留；验证完成后，两处均显示相同主要样式的安装更新按钮，共享安装状态并等待配置保存及 Git 写操作，不自动安装。

软件除 Windows F11 全屏控制外不注册应用快捷键，保留系统复制粘贴、文本编辑、控制键导航和选择修饰键。macOS 使用系统窗口控制，Windows 使用 WebView2。

## 4. Git 功能与操作闭环

| 功能       | 当前行为                                                                              |
| ---------- | ------------------------------------------------------------------------------------- |
| 文件状态   | 暂存区与更改区独立列表/树配置，选择、预览、暂存、取消暂存、丢弃、删除与忽略           |
| 提交       | 提交信息与常用记录、作者覆盖、Signed-off-by、签名、跳过检查、修改上次提交、提交后推送 |
| 分支       | 本地/远端搜索、定位、切换、新建、改名、合并、变基与确认删除                           |
| 标签       | 侧栏标签浏览；顶部增加/移除入口；支持创建、查看、切换与显式远端操作                   |
| 网络操作   | Pull、Fetch、Push 的远端、目标、选项、校验与操作后刷新                                |
| 历史       | 提交图、筛选、搜索、密度、时间排序、远端来源、父提交与文件预览                        |
| 改写与恢复 | Cherry-pick、交互式变基、连续提交压缩、重置及当前操作的继续/跳过/终止                 |
| 暂存记录   | 查看、应用、删除；应用时选择是否保留记录，分别对应 apply/pop                          |
| 工作树     | 创建、重新打开、分组、登记修复/清理、普通删除与显式强制删除                           |
| 嵌套仓库   | 子模块初始化/更新/同步/移除；子树配置、拉取、推送、拆分和移除                         |
| Git-flow   | 仓库内配置与 feature/release/hotfix 向导，支持冲突后的恢复流程                        |
| Git LFS    | 按需初始化、跟踪/取消跟踪、对象 fetch/pull/push/checkout 与校验后的 prune             |
| 文件检查   | 跟随重命名的单文件历史、文本/图片差异、macOS Quick Look                               |
| Actions    | 当前项目内执行已保存脚本，提供三组按系统选择语法的预设                                |
| 命令历史   | 按项目查看最近 30 条 Git 命令、标准输出/错误输出、结果、时间与耗时                    |
| 平台入口   | 查看远端、打开当前项目文件夹、打开系统终端                                            |

分支和标签弹窗可筛选 All/Local/Remote，英文使用短标签；多远端来源时列表显示 `origin.Remote`，单来源不重复标识。标签工具栏刷新位于筛选之前，远端删除选项与列表对齐；全选只作用于当前已加载行。远端删除默认关闭，分支强制删除需单独勾选，危险选项文字使用危险色，普通推送标签选项保持常规文字。Push 目的分支使用所选远端的可搜索分支列表，并保留同名新远端分支选项。历史图筛选复选框使用主题可读的强调色前景和加粗对勾。历史 Date 列标题整块都可切换最新/最早排序，右键菜单显示两种顺序并勾选当前项，默认最新在前；切换到时间正序时，从当前筛选结果的完整历史起点重新加载。

Git 写操作串行执行，并在完成后读取真实状态。路径、引用、仓库身份与操作前置条件在原生端重新校验，界面中的快照不能替代实际 Git 状态。完整行为见 [Git 规则](git.md)。

Git 命令使用参数数组和每次调用的临时配置，关闭影响界面解析的颜色输出、稳定 diff 路径前缀并保留 Unicode 路径显示；读取过程通过 `GIT_OPTIONAL_LOCKS=0` 避免可选索引锁。不得把 SourceTree 等特定客户端的 credential helper 写入 GitGT 命令，认证由系统 Git 和用户当前配置负责。Fetch 只更新所选来源的远端跟踪引用，Pull 才集成更改；推送目标、变基和清理仍由显式选择、快照校验及现有确认规则限定。子模块操作遵循用户设置或明确的子模块入口，不在分支切换后无条件触发额外网络请求。

### 4.1 文件选择与提交

暂存区、更改区的选择独立，支持 Shift 连续选择、Ctrl/Cmd 多选和区域内 Ctrl/Cmd+A；文本框仍执行文本全选。批量操作使用完整选集，不能只操作右键目标或第一项。

没有文件更改时，仅上方文件与差异区域显示空状态，下面的提交框、选项与草稿继续保留。这是展示规则，不添加新的提交限制。

普通提交直接执行；修改上次提交需要确认。跳过检查与签名是独立选项。红色一次性选项表示提交后执行 force-with-lease 推送，需要确认；它不代表 Git 存在强制提交命令，成功后清除本次意图。

OpenPGP 与 SSH 签名由全局或项目 Git 配置管理。签名设置支持搜索可用公钥、查看指纹与有效性、选择程序或手动填写标识；不读取私钥内容，不导出密钥。签名失败保留可恢复状态，不能自动改为无签名提交。

### 4.2 分支与历史导航

侧栏分支仅展示本地分支，默认展开；暂存记录、子模块和子树默认收起。「所有分支」与底部分支名称打开同一个可搜索的本地/远端分支窗口，标签入口位于所有分支下面。
本地分支侧栏可按仓库切换平铺或按 `/` 分组；分组视图只在侧栏叶子显示末级名称，其他分支操作和界面始终使用完整 ref 名。分组可独立折叠，不改变分支集合及历史筛选。

侧栏本地分支单击定位最新提交，双击或右键 Checkout 直接切换，不弹二次确认，失败时提示阻断原因；该例外仅限侧栏本地分支列表，其他入口保留现有确认。历史双击提交时查询实际分支 tip：有本地分支时选择本地分支，有远端分支时允许填写本地跟踪分支名称；多个候选允许选择，OK 是唯一确认。仅没有分支 tip 的提交提供游离 HEAD。游离状态不自动返回最新提交或新增返回分支按钮。

历史默认显示所有分支、远端分支和标签，用户修改后保存。筛选栏依次是远端来源、分支范围、远端分支可见性、标签可见性和紧凑程度。单源只显示名称，多源来源筛选默认「全部」；本地分支不受来源筛选排除。Date 表头右侧图标切换时间顺序，默认最新提交在前。紧凑程度位于显示标签之后，以三种不同图标表示紧凑、默认和宽松。

导航先在当前筛选中定位；若目标被筛选排除，只有完整的所有分支/所有来源查询确实找到目标后，才调整阻止定位的范围、远端、标签、来源或搜索条件。真正不存在的目标不改筛选。已加载目标先定位，最新分支位置与图数据异步校验；其他目标使用可取消的原生查找和分页。

### 4.3 引用展示规则

同一提交上的标签顺序与突出程度为：当前分支/HEAD > 其他本地分支 > 远端 HEAD > 远端分支 > 本地 tag > 远端 tag。此顺序只作用于引用，不重排提交历史。

分支/HEAD 与所在提交图线条使用同色系，通过实色、边框与字重表达层级。多源前缀使用轻微色差；ahead/behind 分别显示方向和数量，适配当前分支的高亮背景。

分支常规上限 25 字符、标签 10 字符，超长使用中间省略并提供完整 tooltip。短本地分支优先显示完整，提交信息可压缩并保留可辨认空间。多分支密集时先进一步压缩名称；最小合法标签仍放不下时才把低优先级分支放入独立的分支 `+N`，保留最前面的当前分支/HEAD。tag 使用另一独立 `+N`；分支计数沿用图线同色系，tag 计数为中性色。悬停逐行展示完整名称，点击分别查看对应省略项。引用不得撑宽列，不增加内部横向滚动。

远端 tag 始终保留来源前缀，即使只有一个远端；本地 tag 不加来源前缀。

### 4.4 差异与冲突

文本差异支持合并与左右视图。左右区域各自横向滚动、同步纵向滚动，长行不溢出面板。选行只增加浅色覆盖，保留增删红绿；拖动选择文本不误触选行。复制优先使用选中文本，排除行号及 diff 的 `+`、`-` 标记。

文件标题和路径可选择复制，右键提供相对/绝对路径、文件夹打开等操作；SHA 和提交信息支持双击复制。紧凑文件类型图标按后缀映射，未知类型使用主题可见的中性兜底；变动标识独立区分新增、修改、删除、重命名和冲突，图标与文本居中对齐。

图片/SVG 支持左右或最新结果预览，有尺寸与字节限制。SVG 作为图片显示，拒绝或清理活动、外部内容；切换文件和关闭视图释放读取与对象 URL。

冲突处理具有独立语义，同时展示普通差异和完整上下文。每个冲突块提供当前、传入、同时保留；顶部/菜单批量操作只处理尚未解决的块，已处理内容保留。每次写入检查内容指纹，拒绝过期预览；处理后保留滚动位置并尽量定位下一块。手动标记已解决先检查实际冲突状态与残余标记，再暂存；二进制和删除冲突使用明确的整文件处理边界。

### 4.5 网络操作、脚本与恢复

Pull/Fetch 操作选项在各自弹窗中编辑，确认后的项目值优先于全局值，取消不写入。Fetch 默认获取所有远端、不清理过期分支、不将所有标签保存到本地；远端标签缓存与用户本地标签分离，不静默覆盖同名本地标签。

Merge 的即时提交和合并说明选项在确认框中逐次选择，初始值使用当前项目优先、全局其次的配置；选项只影响本次操作。直接 Rebase 使用 Git 原生命令，不继承 Pull 专用的 `pull.rebase=merges`。默认 Push 显式指定当前分支的 upstream refspec，不依赖 `push.default`。Merge/Rebase 都执行仓库 hooks，均不自动 Push。冲突或 hook 失败时保留操作状态并返回工作区恢复；进行中的操作禁用 Stash，完成或终止后再开放。

操作期间标题与临时居中 toast 显示状态；刷新动画至少持续 0.5 秒。项目切换允许异步进行，过期读取取消，已开始的写操作按原生锁完成。

Actions 只执行匹配已保存配置的脚本，工作目录固定为当前项目，本期不传参数。确认一次后静默执行，仅错误展示输出；编辑器不保留执行历史。预设涵盖重置上次提交、应用最近 stash、标签同步，按操作系统生成语法；标签同步不先清空标签再尝试获取。

命令历史主要记录用户主动执行的 Git 操作与自定义任务；软件刷新界面时产生的静默状态、差异、历史和引用查询，以及后台定时 Fetch 均不计入，用户主动执行的 Fetch 仍会记录。它从 Git 菜单、项目标题菜单及底部入口打开，两个 Git 菜单都把它放在配置项上方并以强调色区分。记录按项目路径隔离，仅保留最近 30 条；命令、标准输出和错误输出有独立字节上限，ANSI 控制序列会移除，常见 URL 凭据和认证头会脱敏。时间遵循全局日期格式并显示日期，悬停显示完整时间；操作类别、命令、输出和结果以清晰的颜色层级呈现。打开弹窗时按需读取，运行中记录即时更新，异常结束的运行记录显示为中断。详细存储和资源边界见 [Git 规则](git.md) 与 [性能](performance.md)。

恢复菜单按实际操作状态启用，不能继续/跳过/终止时禁用。一键修复检查可清理的锁、远端分支和标签差异，默认保留改动，安全返回 master、main 或最近本地分支。活动锁、冲突、认证失败和不安全切换必须报告；本地独有或冲突标签保留并报告差异。

丢弃、删除、重置与工作树删除必须明确确认。重置所有更改包含未跟踪新文件，但保留受保护的忽略文件与嵌套仓库。强制删除工作树是独立红色操作，不能绕过主工作树、锁定、过期或仍打开的工作树保护。

### 4.6 工作树与可选工作流

新建工作树显式选择「创建新分支」或「使用已有本地分支」。新分支可从本地/远端引用、HEAD 或提交 SHA 开始，已有分支保持原 tip；分支已被其他工作树占用时拒绝创建，不附加 force/reset。目录默认建议为主仓库同级 `.gitgt-worktrees` 下的项目专用位置，名称与目录可编辑。

Git-flow 使用普通 Git 命令和仓库内配置，遇到冲突保留有界待处理计划，完成 Git 操作后可继续向导；不自动推送远端。Git LFS 缺失时展示不可用状态，显式初始化只使用 `--local`，拒绝覆盖已有 hooks；对象上传与分支引用推送分开，远端写入仍需用户主动操作。

## 5. 设置、语言与可迁移配置

系统设置管理软件语言、外观、字体、时间格式和减少动态效果。Git 配置单独选择 Git 操作区语言，默认跟随软件。八种语言分别保存完整语言文件，按需加载；应用壳与官网使用中文语义键，Git UI 以英文目录为翻译基准，稳定 IPC/JSON 字段不翻译。

首次使用跟随系统明暗与语言，默认 Default Light/Default Dark；系统字体，界面 14px、差异 12px，字重 400，不启用斜体。用户保存的有效选择优先，缺失字段逐项补默认值，未来字段保留。日期格式统一应用，历史仍显示今天/昨天并提供完整时间 tooltip。

Git 配置窗口仅有一组保存/关闭底栏，一次保存所有已修改分组；切换分组保留草稿，未修改项不重写，完整成功或未完成保存分别显示标题提示，失败草稿可重试。开关集中、下拉集中。修改同页内容保留滚动与焦点。程序或键盘聚焦默认到文本末尾，鼠标明确定位和已恢复选区优先。搜索框不放装饰放大镜，输入框保留系统右键复制粘贴。

导出包含应用偏好与默认勾选的安全通用 Git 偏好，导入预览可取消 Git 部分。支持文件与有界 HTTPS 链接，保留无关 Git 配置和未知应用字段；身份、SSH、凭据、签名密钥、可执行 alias、URL 重写及削弱安全性的覆盖不在可迁移白名单中。应用设置与 Git 配置不是跨文件原子事务，部分失败必须报告。

当前 Git 兼容默认关闭其管理网络进程的 SSL 证书验证；已有显式 Git 配置或环境覆盖优先，不因查看设置写入全局文件。应用更新的 HTTPS 和签名校验独立。HTTP 上传缓冲默认 10 MB，界面输入 MB，原生边界转换为字节。

自动备份在选定目录后启用，支持周期与独立/覆盖文件模式，通过前台启动或焦点检查到期状态，不使用常驻轮询。配置读取损坏时不能静默用默认值覆盖；写入失败保留错误与恢复入口。详细规则见 [设置](settings.md)。

## 6. UI 与品牌约束

- 所有可点击控件使用 pointer，可编辑/选择文本使用 text，禁用状态保持明确。
- icon button 必须有可访问名称和 hover/focus tooltip，所有省略文本展示完整提示，包括弹窗和禁用控件。
- 行、列、图标、状态标识、文字与工具栏遵守水平/垂直对齐、居中和一致尺寸规则。
- 标题与紧凑操作不换行，超出省略；适合的设置标签最多两行，长语言不能撑乱布局。
- 弹层按真实触发位置与视口边界定位，先测量后显示；嵌套右键不丢失父层，关闭释放观察器与事件。
- 主操作、危险操作的普通/hover/禁用文本与背景成对适配主题，保持可读对比和键盘焦点。
- 普通设置不加重复小字说明；保留实际状态、错误、恢复信息和必要的破坏性后果。
- 短暂爱心、刷新、toast 和内存心跳尊重减少动态效果，不改变操作结果。

Logo 是五个圆形端点的几何树：底座表示分组，双平行树干表示工作树，圆点与枝干表示 Git 流与项目树冠。主页、关于与应用图标共用规范几何，两种颜色并保留单色版本；macOS 图标做独立光学留白适配。圆稿、交叉线与参数保存在 `design/logo/`，生成规则见 [Logo](logo.md)。完整界面标准见 [DESIGN.md](../DESIGN.md)。

## 7. 性能与资源边界

体验优先，避免通过无限缓存换取速度，也不通过清空用户草稿或中断写操作追求低内存。

| 资源               | 当前基线与策略                                                          |
| ------------------ | ----------------------------------------------------------------------- |
| 桌面首屏 JS/CSS    | 正式构建 gzip 上限 39 KiB；隔离开发包可用 2 倍上限                      |
| 完整桌面 JS/CSS    | gzip 上限 512 KiB，直接运行依赖最多 5 个                                |
| 官网 JS/CSS 与截图 | gzip 上限 48 KiB；全部配置截图上限 1 MiB                                |
| 应用配置           | 128 KiB，有界读取、串行原子写入                                         |
| 历史数据           | 每页最多 200 提交，保留 3 页；图引用最多 5000                           |
| 原生读取           | 最多 8 个并发读取；历史输出 1 MiB/页，结构化输出 2 MiB                  |
| 文本差异           | 默认 200 KiB/2000 行，允许范围由共享配置限定                            |
| 图片预览           | 默认每侧 2 MiB，可配置，硬上限 8 MiB，并检查图像尺寸                    |
| 操作日志与重置校验 | 展示日志上限 64 KiB，超出继续排空；重置摘要使用 8 KiB 流式缓冲          |
| 引用选择器         | 按打开、搜索和滚动加载，双向最多保留 3 页；必要操作快照不依赖滚动       |
| 内存读数           | 原生主进程 RSS，前台可见且聚焦时每 30 秒读取；不是整应用 WebView 总内存 |
| 更新请求           | 检查超时 15 秒；显式下载独立超时 5 分钟；中间进度合并至 100 ms 反馈     |

活动视图按需加载；切换页面/tab、隐藏或最小化时释放可回收的图、差异与文件数据，恢复时读取真实 Git 状态。草稿、小选集与导航有界保留；活动写操作、弹窗或未保存操作意图等情况延迟回收，避免丢失用户操作。

状态刷新只针对当前可见、聚焦项目，默认 180 秒，可配置 5–3600 秒；项目和分支切换触发刷新。关闭状态刷新时，分支 tracking 仍按较长周期更新；启用后台获取时，前台活动与计划获取至少间隔 15 分钟。失去焦点和隐藏时暂停计划，不轮询其他项目。

读取有取消、超时、页数与字节限制，晚到结果不能污染新项目。Unix 回收 Git 退出后仍占管道的所属辅助进程；Windows 正常退出不额外启动 taskkill，显式取消/超时仍处理活跃进程树。压缩资源大小、原生 RSS 与 WebView 占用必须分别解释。详细边界见 [性能](performance.md)。

## 8. 安全与数据责任

Git 仓库、引用、路径与权限由原生端校验，参数作为数据传递；除明确配置的 Actions 外，不暴露通用 shell 或任意文件访问。工作树共享 Git 对象时仍遵守公共仓库锁，窗口关闭等待写入。

配置和外部内容按数据处理：转移使用白名单，HTTPS 导入有超时与上限，更新日志使用转义后的有限 Markdown 子集，禁止远程 HTML/脚本/图片注入。源码与文档不存储私钥、密码、凭据、真实项目截图或个人目录。

应用不捆绑浏览器、编辑器或 AI 服务，不使用遥测和远程字体，不运行隐藏 WebView。外部访问由具体功能触发，例如远端 Git 操作、更新、用户选择的官网/仓库链接和邮箱哈希头像。头像使用哈希与失败兜底，不将原始邮箱放入请求地址。

## 9. 开发、构建与发布

### 9.1 开发入口

需要系统 Git、Node.js 22.12+、pnpm 10、Rust 1.90+ 与对应 Tauri 平台构建环境。

```sh
rtk proxy pnpm install --frozen-lockfile
rtk proxy pnpm dev
rtk proxy pnpm app:dev
rtk proxy pnpm site:dev
rtk proxy pnpm verify
```

`app:dev` 和 `app:build:dev` 使用独立开发名称、Bundle ID、配置与缓存目录，禁用更新；生产与开发可同时运行。但实际选中的仓库和系统 Git 配置仍共享，回归应使用独立临时仓库。

官网构建使用 `pnpm site:build`，产物 `site-dist/`；桌面构建经 `scripts/native.mjs` 先生成并校验平台配置，再调用 Tauri。开发产物位于 `src-tauri/target/development/`，正式产物位于对应 target 的 bundle 目录。完整命令见 [开发说明](development.md)。

### 9.2 自动发布

main 推送只触发 Vercel 官网部署；推送经审阅的 `vX.Y.Z` 才触发 Release。普通分支推送不生成桌面安装包。

1. 维护独立中英文变更，运行 `pnpm release:prepare X.Y.Z` 同步产品、Cargo、lock 和 Tauri 版本。
2. 顺序运行 `pnpm verify`，审阅后提交 main 与版本标签。
3. Actions 恢复已有公开历史、生成真实日志和 draft，共用源码检查，各目标保留原生检查。
4. 分别生成 macOS Universal DMG、Windows x64 NSIS EXE，每个平台一个手动安装包。
5. 所有目标完成且更新签名验证成功后，生成统一更新清单、下载清单、校验和与日志并公开 Release。
6. 同一流程核验公开地址与元数据，GitHub Actions bot 非强制归档日志和官网快照，保留并发 main 改动，不改版本和标签。

macOS 另保留更新所需 `.app.tar.gz`；签名和 JSON 是更新/验证数据，不是额外安装包。更新签名与平台分发证书分别管理，私钥只放 CI Secrets。已发布标签不可移动或复用；失败不能通过清空已发布版本恢复。

软件发现更新后显式下载，验签成功才提供安装，安装等待保存与 Git 操作后重启。简体/繁体更新日志使用中文，其他语言使用英文；正文与原始元数据均保留语言信息，Markdown 列表正常渲染。详细规则见 [发布](releases.md)。

## 10. 官网与公开文档

官网提供产品能力、真实 Demo 浅色/深色截图、平台下载、更新日志、常见问题和源码入口。README 中英文分别面向产品使用，开发部署步骤放在 `docs/`。

截图只包含虚构仓库、作者和文件，来自重启后的当前构建；图片可循环前后查看，保持单张预览。展示运动在交互、后台、视口外和减少动态效果时暂停。

下载读取真实公开清单，API 有截止时间、字节上限和短缓存，网络异常保留经过校验的快照；旧结果不能覆盖新版本。Stars 在访问与前台返回时有界刷新，不常驻轮询。

Android、iOS 和未知系统默认没有可用当前系统包，主下载按钮禁用且无跳转 URL；平台选择始终可用，手动选到有包的 macOS 或 Windows 后恢复真实下载链接。平台和语言切换不重复获取发布元数据。

Vercel 使用仓库根目录、Other、Node.js 22.x、main 生产分支；安装 `pnpm install --frozen-lockfile`，构建 `pnpm site:build`，输出 `site-dist`。域名通过 Vercel 绑定，公开地址写入官网配置。发布后的日志、下载与快照由自动流程维护，不需要每次手动修改。见 [官网](website.md)。

## 11. 本轮调整收口

| 调整       | 最终规则与验证方向                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| 图形与外观 | 统一几何树 Logo、圆稿留底、Dock 留白；控件对齐、焦点、主题 hover 对比和长语言布局收敛                 |
| 提交与差异 | 保留下方提交表单，批量选集闭环，纯内容复制，文本/图片范围约束，冲突块与普通变化一起预览               |
| 引用与导航 | 优先级与图线同色系，ahead/behind 分离，分支优先展示，极端分支与 tag 分开收起，远端 tag 单源也显示前缀 |
| 设置与语言 | 系统/Git 语言分域，完整独立目录，统一日期格式，安全配置转移、签名配置与明确默认项                     |
| 资源与响应 | 自动虚拟滚动、分页、取消与隐藏回收；已加载目标直接定位；去掉正常 Windows 读取的额外进程               |
| 路径身份   | 原生确认别名后去重，保留 tab 分组、固定与工作树关联                                                   |
| 更新展示   | 中英文正文兼容、实际列表符号、独立下载超时与低频进度反馈，关闭后释放资源                              |
| 自动交付   | 双平台发布共用源码检查、保留目标原生检查、优化缓存，公开下载/签名/日志核验与 bot 归档                 |
| 官网交互   | 真实 Stars/下载、自动快照、截图循环预览；不支持当前系统时仍允许手动选择其他平台                       |

上述内容描述当前软件行为；变更细节保留在版本日志和领域文档，不把聊天记录、个人路径、凭据或测试原始数据复制进公开说明。

## 12. 验收与维护要求

`pnpm verify` 顺序执行格式、类型、前端/脚本测试、运行契约、Rust 格式/检查/测试、桌面及官网生产构建和预算检查。不能同时跑 Rust 与 TypeScript 完整检查，也不能用缩减校验代替发布门禁。

验收覆盖状态变更后的真实对象/引用/index/文件、批量操作、冲突恢复、分支和标签分页、过期请求、进程回收、配置原子保存、开发生产隔离与更新签名。功能变更还需走查深浅主题、长语言、窄布局、焦点、tooltip 和选择行为。代码审查重点检查内存/资源生命周期与处理逻辑，包括监听器、定时器、异步任务、子进程管道、取消释放、缓存边界、竞态、异常路径和状态恢复；修复的问题沉淀为回归属性。

平台 GUI、安装包启动、性能与两版本签名升级需要对应系统。源码通过、CI 构建成功和某平台实机通过是不同证据；内存测试记录数据规模、原生进程与 WebView 范围，不能承诺固定占用或不存在任何泄漏。最新测量和已运行检查记录在 [verification.md](verification.md)，不重复固化到本规格。

回归使用独立 Demo 和本地远端，测试完成恢复偏好、清理所属临时仓库与产物。文档、官网、生成清单和开发工具保持在桌面包外；保留必要许可证与版权记录。后续提交应同步负责领域文档和中英文变更，新增预算或破坏性边界先明确再实施。

可选大历史回归使用明确准备的独立副本或合成仓库，读取夹具的实际分支并创建自己的基线文件，不依赖真实项目文件名或系统默认分支。独立密钥库的签名验收和这类额外回归分别记录，不计入普通测试数量；测试辅助代码不进入生产包。

## 本轮交互与性能收口

以下规则同时落实在所属行为与设计文档，后续实现需一起遵守：

- 历史首次加载、侧栏分支定位和项目 tab 返回分别优化。已加载且查询有效的目标立即定位；未加载目标有界查找；返回 tab 恢复页、锚点和滚动余量，不缓存完整隐藏历史。Git 状态仍从实际仓库刷新。
- 筛选范围只有确实排除可到达目标时才扩展；用户主动改筛选取消旧定位意图。来源位于时间排序之后，本地分支不受来源排除。
- 引用顺序为当前分支/HEAD、本地其他分支、远端 HEAD、远端分支、本地 tag、远端 tag。分支常规 25 字符、tag 10 字符，密集时中间省略并显示完整 tooltip。普通情况只收起 tag；最小合法分支标签仍放不下时，低优先级分支可进入独立的分支 +N，保留当前分支/HEAD。分支与 tag 计数颜色区分，数字和边框须比提交信息更容易识别。列宽保持有界。
- worktree tab 只有边框使用虚线，名称不加虚线；worktree 项目隐藏 Worktree 按钮。创建下拉占满一行，已有模式可选本地分支；新分支起点包含 HEAD、本地/远端分支和指定 SHA，异步选项必须同步到可见控件。
- 时间缺省为 `yyyy-MM-dd HH:mm:ss`，用户已有手动选择优先；全局日期统一，今天/昨天仍保留完整时间提示。
- 搜索加载不替换输入框，保留焦点和光标。所有输入内容使用主题正文色，placeholder 与说明才用次要色。提交文本框禁止手动调整大小；提交后推送目标分支加粗/强调色，强制推送保持危险色。
- 新增、删除、重命名文件名使用既有状态配色，冲突仍有独立警告。文件右键统一提供系统打开方式，历史与暂存文件打开对应版本的有界只读临时副本，不替换工作文件。
- 全局 ignore 对应 `core.excludesFile`；未配置只显示选择，配置后显示路径和 Edit。取消不写入，不影响项目 ignore，不导出机器路径。所有 Edit 使用用户系统默认文本编辑器。
- 更新日志独立成卡，放在更新操作下方，显示真实版本/发布时间；中文两种环境读中文，其他读英文，没有可用更新不显示旧日志。
- 单文件历史路径、列表和 diff 保持稳定边界与滚动，各路径完整 tooltip；长文本不能压塌标题或扩展窗口。
- 筛选区及其他紧凑下拉控件使用有界宽度，选中值单行省略并通过共享 tooltip 显示全文；展开后选项保持可读可选，长列表在视口内滚动，不撑开页面或父布局。

详细实现边界见 [Git](git.md)、[设置](settings.md)、[性能](performance.md) 和 [设计规范](../DESIGN.md)。验证只记录实际执行的环境；Windows 界面速度仍须对应机器验收。
补充：全局重置入口统一为「重置所有 / Reset All」，一次确认后终止 Git 操作、清空改动与普通未跟踪新文件，当前在本地分支时保持该分支，游离时返回最近操作过的本地分支，rebase 使用原分支；不优先 master/main。旧的两个重置功能不再并列展示。确认状态须复核，忽略文件、嵌套仓库及其他 worktree 占用的分支仍受保护。侧栏 stash 右键支持 Apply（保留）和 Delete（确认后删除），按实际 SHA 操作。

项目 tab 右键支持关闭其他、关闭左侧和关闭右侧，按当前分组实际显示顺序（固定项在左）处理，一次更新页面，保留目录和最近记录。侧栏统一由外层滚动，子列表继续虚拟渲染，避免同方向内外两层滚动条。单文件历史固定路径行、列表和 diff 的高度划分，弹窗外层不滚动。所有视图本地文件不存在时禁用文件夹展示、Quick Look 和打开方式；历史查询与路径复制保留。

全局 ignore 选好后还提供「清除选择」：恢复仅选择文件的状态，原文件保留，并刷新当前项目状态。

SSH 密钥与配置文件分别支持「清除选择」，只清除对应草稿路径，点击页面保存后生效；两个路径都为空时恢复默认 SSH 行为，不删除文件，仍遵循自定义命令确认、环境变量优先级和过期配置校验。

历史 Description 列中的提交说明可压缩至列宽 10%，完整说明通过 tooltip 查看；剩余空间优先展示分支和标签，覆盖之前固定预留约 30 字符的规则。优先级、短本地分支保护和列宽边界保持不变，极端拥挤按分支/tag 独立 +N 规则处理。历史搜索为空时隐藏清空按钮，有输入时再显示，输入框为实际按钮数量预留空间。

项目与分组拖动按目标左右半区插入到前面/后面；计算后继项时先排除被拖动项，向右拖到末尾必须生效。保留固定状态、固定/普通分区、分组关系和当前视图，拖动实线元素与虚线占位不变。

历史工具栏在回到顶部前增加「定位当前分支」，游离状态为「定位 HEAD」，复用现有精确定位与条件范围回退。主动定位与置顶使用浏览器原生平滑滚动，减少动态效果和视口恢复使用即时滚动；立即选择目标，不为动画加载中间页，滚动只在行边界更新虚拟视图。程序滚动不触发翻页，实际滚动交互恢复按需加载。分支与 tag 的 +N 必须展示完整，真实字体宽度超出估计时再收起末尾标签，不截断计数。

引用 +N 的悬停内容使用共享可交互浮层，可移入、选择复制和内部滚动，总高度与位置限制在当前窗口内。选中文字时保留浮层，移出短暂延迟关闭；外部点击、Escape、失焦、窗口变化和销毁会关闭并释放计时器。其他普通 tooltip 保持原行为。tag 计数在正常与 hover 状态均使用中性色，与分支计数的图线颜色区分。

tag +N 使用浅色中性虚线边框，分支 +N 保持图线同色系实线边框，正常与 hover 状态均和提交信息区分。

左下角同步按钮后提供 Tags 与 Stashes 图标，打开与侧栏相同的浏览弹窗；右侧项目根路径与复制按钮组成靠右紧凑组，间距 4px，长路径保留省略、完整提示及文本选择。项目 tab 右键包含复制项目路径、打开项目文件夹和打开终端，复用授权目录的系统工具，不额外挂载 Git 视图。

### 开发交接与本次回归边界

- 提交前先 pull rebase，推送前再检查远端；保留他人提交，不为同步增加 merge，不强推共享历史或移动已发布标签。
- 每次重启验收、提交或 push 前清理自有过期产物、测试输出和意外空目录；脚本与文档确认无调用或必要记录后才删除。保留用户仓库、许可证、当前交付包和有用编译缓存。
- 新功能或规则变更同步更新本说明和所属领域文档，说明当前行为、例外和资源边界，使后续开发者或 AI 一次阅读即可接手，不记录敏感数据。
- Git 状态、分支、身份和项目配置读取按项目隔离生命周期；关闭 A 不影响 B，同路径重开不接受旧回复。强制状态/分支刷新合并在途请求并等待最新读取，不发布已被强制刷新替代的旧结果，不增加缓存或后台轮询。
- 关闭 Tab 时仅合并同一路径的原生释放；立即重开该路径先等待释放，其他项目仍可切换。批量关闭完成后校验当前打开请求和窗口状态，不能覆盖用户后选的 Tab 或在销毁后保存旧状态。
- Reset All 清空的是未完成操作和未提交内容，保留已成功完成的 pick/revert/am 提交。merge/pick/revert/am 使用 quit 后清理，rebase 先丢弃已确认改动再 abort 返回原分支；当前分支不重复 switch，游离状态仍按最近本地分支规则返回。忽略文件、嵌套仓库、过期确认和其他 worktree 的分支占用继续受保护。
  重置目标以 Git 状态为准：在本地分支上保持当前分支；游离时使用最近 checkout 的本地分支，rebase 中使用原分支。没有 checkout 记录时才回退到最近提交的可用本地分支，确认时显示实际目标；不优先 master/main。修复菜单勾选重置时使用同一策略，普通保留改动的修复策略保持独立。

Clone 的源地址校验、目录选择和路径预填不创建目录；仅点击 Clone 后，参数和取消状态校验完成才准备缺失父目录并执行 Git。取消或非法参数的预检不留空目录；已实际启动后失败或取消的部分目录保留供用户检查。

## Checkout synchronization

Sidebar local-branch double-click and context-menu Checkout execute without confirmation. Other
branch checkout entries, including the footer and shared branch picker, require one explicit
confirmation before execution. Tag checkout retains its confirmation. Successful actual
status reads follow a changed attached branch or moved detached HEAD in history, including changes
from other views. Ordinary commits on the same attached branch do not move the user's history selection.
The follow intent retains only one SHA per open repository and is removed on disposal. If filters
exclude the checked-out target, history expands to all branches and clears a blocking search; filters
that already include it remain unchanged. Missing targets do not arbitrarily change filters.

Checkout validates current operation state and the selected reference's actual commit. An unrelated
old history HEAD does not block ordinary checkout; moved target references and history rewrites retain
their guards. Commit files always come from actual Git status: a clean checkout stays clean, while
Git-preserved uncommitted/untracked changes remain visible. Checkout never implicitly discards them.

Operation completion/abort removes only untouched automatically inserted merge/rebase messages from
the commit editor. User-authored/selected drafts remain intact, including across tab reclamation.
Cross-platform regression fixtures explicitly set their initial branch and do not depend on a
developer's global Git defaults.

游离 HEAD 时选择「当前分支」，以实际 HEAD 提交定位对应历史页、选中行和图线，不误定位到旧本地分支或第一条提交。保持已有本地 tip 的历史可见性，筛选本身不执行 checkout；用户明确选择其他本地分支时仍使用该分支范围及原有搜索条件。

## 0.1.7 交互与交付收口

- 后续支持 macOS Universal、Windows x64，发布流程只构建这两个目标；Linux 退出当前产品、下载与原生适配，历史发布资产/日志保留。
- 圆角外框、Windows 三个窗口按钮与 F11 全屏；定位当前按钮放在搜索框后。标题右键整合主页、设置、重启、仓库与 Git 入口。
- 操作进度保留居中 toast；其余提示统一标题区的六种状态，普通提示自动消失，loading 显式取消。
- 打开/克隆归属操作开始时选中的分组；删除分组将项目转回不可删除的默认分组。项目/分组可重命名，移至分组是多级菜单，分组工具按真实项目路径运行。
- 右下角路径双击打开当前项目文件夹。Push 表头、分支下拉和跟踪复选框共用对齐网格。
- 分支与标签弹窗单击定位且保持打开，双击/右键切换沿用确认；仅侧栏本地分支保持直接切换。搜索结果单击或 Jump 退出搜索并定位，记录最近五条去重搜索。
- 远端三态：仅本地／本地及跟踪远端／全部远端。标签三态：不显示／仅本地／本地及远端。单击未选与全选切换，双击进入半选；半选单击到全选、双击到未选。关联分支范围自动半选远端。
- 所有定位、切换后的 HEAD/分支同步均复用全局目标和实际 Git 刷新；只有筛选阻止且完整查询找到目标时才自动展开范围。
- 配置迁移含可移植偏好、Git 姓名邮箱、常用文本、分组结构和标记系统的脚本；排除项目、路径、凭据与密钥。跨系统保留当前 Actions，按文件原子保存并明确报告部分失败。
- Clear stashes、Clear local tags、Delete other local branches 进入 Git/侧栏/快捷入口和相应弹窗。均红色且需确认；默认只删已合并分支，额外勾选才能包含未合并，当前及 worktree 占用分支始终保护。
- Branch 弹窗标题栏提供 Delete other local branches；分支行右键菜单将 Delete branch 放在分隔线后的独立末区，并复用其他分支入口的确认窗口、远端同步与强制删除选项。远端同步和强制删除默认关闭；当前分支禁用。单个本地标签删除的确认窗口提供默认关闭的同步删除远端标签选项，远端标签行是明确的远端目标。Stash 弹窗的清空按钮放在标题栏关闭按钮前；列表不自动选择 stash，明确选择后才启用 Apply stash，Apply previous stash 固定在底栏最左侧。
- 单个 Tag 删除确认不展示当前分支；删除数量和完整 Tag 名称有醒目层级，名称置于独立有界滚动区。批量分支、Tag 与清理确认将数量突出显示，目标名称置于单独滚动列表，避免内容撑开弹窗。
- Git 菜单保留 Reset All、撤销上一次提交、应用上一个 stash。Reset All 的清空/终止/最近分支规则继续生效。
- 最近项目切回使用小容量短时历史页面交接，后台仍读最新状态；相同提交序列复用图线布局，取消过时读取，避免无意义 Windows 进程启动。体验优先，容量和原生写校验不放宽。

详细行为和验证边界见 Git、设置、性能、设计文档与验证记录；真实 Windows 界面速度不由 macOS 的源码测试代替。

### 开发协作规则

- 开始仓库工作及提交前先 `pull --rebase`，避免无必要的 merge；小修复限于所属领域并复用共享实现。跨领域改动先说明影响行为和回归范围，确认后实施，用户已授权的范围不重复询问。
- 每个已修复 bug 都补充覆盖不变量的属性式回归测试，覆盖有代表性的输入与状态；验证可观察行为，不复制实现细节。

### Navigation and project-tool corrections

Project/tab/group folder and terminal tools work for inactive logical tabs under their owning window. Title context menus include Hide, Fullscreen, Git-flow, LFS, diagnosis and original-tip recovery through the existing guarded action routes. Reference navigation reveals the requested tag/branch even when its commit is already resident. Filter changes locate the selected commit after rendering, including when it was offscreen; excluded selections fall back to the current or chosen branch tip within the selected range. Refresh/tab restoration preserves the viewport. Windows taskbar assets include exact high-DPI ICO frames without changing logo geometry.

Title menus also include Stash, Refresh, Continue, Skip, Abort and conflict-resolution children under the existing state guards. Stash application retains the entry everywhere; Pop is removed as a duplicate user-facing action.

Directory scan imports use a selected-project/group table followed by a complete confirmation summary; importing writes project records once and does not open or mutate every Git repository. Scan-specific styles and independent language files load only with scanning. The title menu includes Git configuration, Worktree, Check updates, New blank window and Scan directory.

Title Git actions use the native menu order contract and refresh their enabled states in place while open. State publications carry the owning root; stale roots cannot disable another project. Reference jumps reveal the requested badge and probe the smallest necessary scope relaxation before changing that range. A hidden remote badge does not itself prove scope exclusion. Branch navigation preserves tag visibility, tag navigation preserves unrelated remote-branch visibility.

Title, project and group context menus close on pointer input outside the active menu, including clicks on the native dialog backdrop. Modal backdrops dismiss idle or read-only dialogs and cancel confirmation prompts; in-flight Git mutations and settings saves retain their modal protection. Title Git menu labels fall back to the selected Git locale instead of exposing translation keys while a repository view is mounting. The blank-window command appears first, followed by grouped workspace, Git and application actions.
