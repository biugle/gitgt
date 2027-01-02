# GitGT 视频《一张小票》制作规划与双语分镜脚本

## 故事与节奏

观众第一次打开 GitGT，先让他们看到提交图和按行暂存，再带他们装好软件。用一次提交讲清 Tauri 2、Rust 和系统 Git 的分工。已经装好的观众可从 03:37 进入案例。

正文从周五 17:59 开始。米娅要把「免费续杯」改成「免费续一杯」。她追着一行代码找到了自己，整理提交时又接到线上急活。第 42 号问题让她发现真正的漏洞。片头没发出去的半句提示词，在结尾变成了可以用测试回答的问题。用五次请求只打印出一张小票收尾，呼应片名。

## 四个版本的剪辑取舍

| 版本       | 时长      | 内容安排                                                                                                                             |
| ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 教学版     | 34:10.800 | 19 章。先分平台安装，再跟着米娅从文案改动走到并发测试。                                                                              |
| 两分钟导览 | 02:00     | 从「AI 已经会写代码，为什么还用 Git GUI」切入。用两次点击和一个并发问题展示人和 AI 各自适合的工作。                                  |
| Pull 实验  | 01:29.166 | 取自教学版第 14 章 20:11.266 至 21:35.433，独立版另加 5 秒海报。从相同起点比较合并和变基，再用只有远端更新的例子演示快进和强制合并。 |
| 60 秒预告  | 01:00     | 把改文案、插单和五次请求串成一个悬念，最后用测试揭晓结果。                                                                           |

## 本版平台与录制基线

本轮脚本对应 v0.1.28。录屏使用 GitGT Dev、临时 Demo 仓库和模拟的平台/AI 内容，安装包镜头使用实际发布资料。素材必须标明实拍、模拟或示意，CI 构建成功不能替代目标系统的安装和交互验收。

| 范围         | 画面与口径                                                                                                     | 中文台词基线                                          | English line baseline                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------- |
| macOS        | macOS 12+ Universal，包含 Apple Silicon 与 Intel；DMG，签名更新后由用户确认安装                                | Mac 通用版，同时包含 Apple Silicon 和 Intel。         | The Universal Mac app includes Apple Silicon and Intel.             |
| Windows      | Windows x64 EXE，依赖 WebView2；系统权限镜头只在 Windows 拍摄                                                  | Windows 下载 EXE，运行时需要 WebView2。               | Download the Windows EXE. It needs WebView2.                        |
| Linux        | 官网 Linux x64 AppImage 与 amd64 DEB 并列；系统 Git、桌面依赖和 Secret Service 分开说明，手动升级              | Linux 直接下载 AppImage，也可选 DEB，更新时手动换包。 | Download the Linux AppImage or DEB. Update it manually.             |
| 托管服务     | 通用添加账号选择 GitHub、Gitee、GitLab、Gitea；GitLab 支持自建主机，Gitea 支持端口和部署子路径，API 使用 HTTPS | 四种托管服务，都从添加账号进入。                      | One Add account entry for all four services.                        |
| 平台能力差异 | Gitea Blame 使用本地副本；Gitee 删除引用、审批、合并到网页；Issue 与评论只读，其他操作按权限                   | 平台权限不同，部分操作要到网页完成。                  | Actions depend on platform permissions. Some open the website.      |
| 本机工具     | AI 默认关闭，依赖用户安装的 CLI 和账号；Mac 菜单栏、Dock、Quick Look 不拍成三平台共同功能                      | AI 使用本机助手，模型跟随 CLI 和账号。                | AI uses your installed agent. Models depend on its CLI and account. |

所有版本的首屏或片尾显示三个桌面下载平台；不把 Windows ARM、Linux ARM 或移动端浏览器拍成有对应原生安装包。字幕中明确区分“桌面系统”和“四种托管服务”。两分钟导览和预告采用换镜，Pull 实验沿用更新后的母版起止点，均保留五秒静态片尾。

## 画面和声音

- 官网选包用真实页面。安装与系统权限用示意图，分开讲首次打开和项目目录访问。实机演示使用 GitGT 开发版及示例仓库，平台数据和 AI 回复使用模拟内容。
- 先交代操作位置，镜头推近按钮或目标行，点击后停留到观众能看清结果。绿色框标出操作和结果，橙色框提示风险。分叉和变基用同一组提交画出两种走向。
- 中英文分别配音，共用时间轴和中英双语字幕。每句按较长的配音留足时间，点击声跟随落点，旁白期间压低音乐。
- 片尾用咖啡杯和 42 号小票呼应正文。左侧分两行排 [官网](https://gitgt.biugle.cn/) 和 [GitHub 仓库](https://github.com/biugle/gitgt) 的文字地址。旁白结束后海报静止 5 秒，去掉二维码和扫码引导。

## 复剪准备与素材定位

本轮以 33:34.800 的教学版为底稿，正式接入远端读取 6 秒、分支与工作树整理 30 秒，总长 34:10.800。按 30 fps 同步更新全部时码、镜号和中英台词。导览、Pull 实验和预告维持原时长换镜；旧片按动作找切点，不按旧时码硬切。

- **随身素材。** 准备两个未登记的 Brew 副本，演示从菜单打开和拖入各用一份，后者落在默认组后再移到门店组。练习分支先保持干净；拍完编辑时保留文案，切至带上限、判断和清理姓名空格的练习副本，再演示按行暂存。作者揭晓前裁掉提交人列。
- **三份菜单。** 先比较「免费续杯」与「会员免费续杯」，再把「免费续一杯」粘进第三栏。三份保持同屏，第三份最后试写「会员免费续一杯」。英文录屏依次用 “Free refills”, “Free refills for members”, “One free refill”，再补 “for members”。素材只放草稿；合并冲突那一镜另用真实的共同版本和两个分支。
- **店外文件。** 在临时目录放 UTF-8 的 `kiosk.json`，内容是 `{"member":{"limit":2},"guest":{"limit":0},"price":18}`。替换演示属于废稿，撤销后恢复原值。全局配置与日志用独立账号和虚构路径，开拍前清除令牌和剪贴板。
- **Linux 取景。** 主路线拍官网 Linux 卡片中并列的 AppImage、DEB，以及同版本发布页的 SHA256SUMS.txt，不要求观众登录或自行编译。在 Ubuntu 22.04 x86-64 的拍摄环境核对系统 Git、WebKitGTK 4.1 等桌面依赖，凭据保存需要 Secret Service。下载后执行 `sha256sum --check --ignore-missing SHA256SUMS.txt`，确认下载的文件逐一显示 OK；再演示 `sudo apt install ./GitGT_*_amd64.deb` 或 `chmod +x ./GitGT_*_amd64.AppImage`。需要自建时才进入源码和工具链说明。独立手动 Linux 工作流产物只用于测试，不能拍成正式发布；版本更新回到官网或正式发布页手动换包。
- **取证条件。** 从可信源码和对应的构建记录取材。没有 Linux 实机或运行记录时，可实拍官网下载和正式发布资料；安装、启动镜头保留「安装示意」字卡，不宣称实际运行通过。产物镜换成清单示意，启动镜换成架构图，不使用模拟成功画面。只有在 Linux 实际完成安装、启动和打开仓库后，才加入对应的实拍。其他系统也按[已验证范围](verification.md)标明实拍和示意。
- **录音与字幕。** 每次新增画面同时核对中英两列；先试听「续杯」「打印机」、Gitea、AppImage 和 Git 术语。命令、正则、文件路径及校验值按原样上屏，不逐字符念。动作字幕让开文件名后的控件、三栏表头和行号。

| 教学版取材点     | 新时间轴            | 新镜号  | 接回原片   |
| ---------------- | ------------------- | ------- | ---------- |
| Linux 下载与安装 | 00:56.900–01:49.900 | 12–25   | Mac DMG    |
| 仓库拖入         | 04:55.733–05:02.733 | 68–69   | 创建与克隆 |
| 编码与高亮       | 06:18.166–06:34.666 | 112–116 | 历史筛选   |
| 行历史           | 07:26.300–07:42.800 | 146–151 | 作者揭晓   |
| 编辑项目文件     | 07:57.066–08:29.066 | 162–172 | 暂存原理   |
| 双击与工作区历史 | 08:41.833–09:07.333 | 177–185 | 状态筛选   |
| 差异视图         | 10:34.066–10:59.066 | 232–239 | 按行暂存   |
| 版本对比视图     | 17:02.100–17:09.100 | 423–424 | 两端差异   |
| 三方冲突预览     | 17:48.333–18:04.333 | 443–447 | 剩余冲突   |
| Gitea            | 22:29.866–22:45.866 | 570–574 | 凭据管理   |
| AI 右键入口      | 26:09.466–26:17.466 | 666–668 | 并发风险   |
| 编辑器和三份文案 | 29:44.833–31:31.333 | 764–799 | 外观设置   |
| Linux 手动更新   | 32:50.933–32:57.933 | 832–833 | 分支查找   |

Windows 安装完成后、Linux 观众看完下载和安装说明后，均可跳到 **03:07 软件架构**；已有软件从 **03:37 只加一个字** 进入案例。

### 需要按录制条件换词的镜头

| 镜号    | 可用素材与剪法                                                                               | 中文备用旁白                                                     | Alternate English                                                               |
| ------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 18–20   | 从同一版本发布页比对 AppImage、DEB 和 SHA256SUMS.txt；只有实测完成后演示安装。               | 不用登录就能下载安装包，核对版本和校验值。                       | Download the installer without signing in. Match its version and checksum.      |
| 21–23   | 没有 Linux 桌面实拍时，只用已记录的包格式、校验命令和架构信息。图角保留「安装示意」          | 下载后先核对校验值。可以选 deb，也可以给 AppImage 加上执行权限。 | Verify the download. Choose the Debian package or make the AppImage executable. |
| 763     | 没有 Mac 菜单栏素材时切到应用文件菜单，指向编辑和对比入口，保持原 6.8 秒                     | 没打开仓库，文件菜单也能编辑和对比文本。                         | Without a repo, the File menu can open both tools.                              |
| 767–768 | 没有 Dock 素材，或录制 Windows/Linux 时只拍应用文件菜单；保持 8 秒，保留前面的左下角工具镜头 | 还可以从文件菜单打开。两项功能和左下角相同。                     | Use the File menu too. Both actions match the lower-left buttons.               |

**短版复用。** 两分钟导览用教学版的拖入仓库、单字改动、三份文案和行历史结果，裁成第 15–27 镜；第 41–43 镜展示通用添加账号的四种服务，再切回原问题页面。预告只取插字和三份同屏结果，左右两侧都保留，作者仍在第 10 镜揭晓。Pull 实验的菜单、提交编号和五秒片尾可直接沿用；若从新母版截取，使用上方表中的新起止点。短版海报仍然只显示文字链接。

### 录屏衔接

- 第 170–172 镜只录一个字的改动。第 173 镜用暂存托盘图解作遮罩，切到同一分支的多文件练习样本。开关关闭的双击演示只在一次性副本里做，以免下一镜菜单已被暂存。
- 第 763 镜拍 Mac 菜单栏图标；第 764–766 镜拍三平台共用的左下角对比、编辑按钮，顺序紧随贮藏；第 767–768 镜展示 Mac Dock 和文件菜单。没有 Mac 素材时仅替换相应系统镜头，不删掉跨平台的底栏工具。录制前开启内置编辑器，两枚按钮只留图标，悬停显示完整操作名。
- 第 788–796 镜用项目外的 `original.txt`，只有一行「免费续杯」。在第三栏查找替换，暂停后确认其余两份仍是原文。对比结束再打开磁盘上的原稿核对。不要把这组草稿对比剪成合并冲突界面的三方预览。

- **三栏编辑补拍（可替换 794–796，保留 8.5 秒）。** 每栏用两行相同文案，分别标明中文和英文。只在第三栏操作：查找原词，按 ⌘/Ctrl+D 多选，输入会员限定，撤销；点背景复查三栏。 / **Three-pane editing.** Repeat the same phrase on two lines in each draft. In pane three, find a match, add the next match, change both and undo. Click the backdrop to check all drafts. 旁白：「多选只改这一栏。点撤销，另两份草稿原封不动。」 / “Multi-cursor edits stay in this pane. Undo them and the other two drafts are untouched.”

## 分镜读法

每个版本从第 1 镜独立编号。时段按分、秒、毫秒记录。每行对应一句旁白，镜号对应各版本末尾的逐镜操作。逐镜表列出同一句内的操作顺序，时间为各镜起点。章节过场和片尾单列。

## 教学版 · 34:10.800 · 312 句 · 857 镜

### 00:00　认识 GitGT / Meet GitGT

| 时段                | 镜头 | 画面与动作                                                                                           | 中文                                                        | English                                                                                    |
| ------------------- | ---- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 00:00.000–00:06.633 | 1    | 认识 GitGT · 图标展开为 Git Turbo 与示例提交图，角标「个人免费开源 · 商业复用需授权」和 License 链接 | 今天介绍 GitGT：个人免费使用，源码开放，遵守 License 就好。 | Meet GitGT. Personal use is always free, with source available under the License.          |
| 00:06.633–00:13.700 | 2–5  | 看历史，挑选要提交的行 · 从真实提交图切入选中行与暂存结果，先给观众一个具体用法                      | 看图就知道分支在哪里合并。一个文件里，也能只挑这几行提交。  | Follow the graph to see where branches merge. Then pick just the lines you want to commit. |
| 00:13.700–00:21.166 | 6    | 三种桌面入口 · macOS 通用版、Windows x64、Linux x64                                                  | GitGT 也叫 Git Turbo，三个平台都能从官网直接下载。          | GitGT stands for Git Turbo. Download it directly for all three platforms.                  |

### 00:21　下载与安装 / Download and install

| 时段                | 镜头 | 画面与动作                                                                                     | 中文                                                                | English                                                                                            |
| ------------------- | ---- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 00:21.166–00:27.966 | 7    | 官网下载 · 展示平台自动识别，依次选择 macOS、Windows、Linux                                    | 官网会识别系统，也可以手动选平台。                                  | The website detects your system. You can also pick a platform.                                     |
| 00:27.966–00:35.166 | 8    | 三张下载卡片 · DMG、EXE、AppImage/DEB，指向各自 SHA-256                                        | Mac 选 DMG，Windows 选 EXE，Linux 有两种包。                        | DMG for Mac, EXE for Windows, two formats for Linux.                                               |
| 00:35.166–00:43.166 | 9    | 检查系统 Git · 终端中逐字输入 git --version，给出版本回显示例，标注已安装可跳过                | 先看看电脑上有没有 Git。打开终端，输入这条命令。看到版本号就行。    | Let’s check for Git first. Run this in your terminal. Look for a version number.                   |
| 00:43.166–00:50.633 | 10   | 安装系统 Git · 分别显示 Mac 的安装命令和 Windows 官方下载地址，提醒重开终端再检查              | 没装 Git 的话，在 Mac 上装命令行工具，Windows 用户从 Git 官网下载。 | If Git is missing, install Command Line Tools on Mac, or get Git for Windows from the Git website. |
| 00:50.633–00:56.900 | 11   | 在 Windows 安装 GitGT · 在 Windows x64 上运行已核对的安装程序，完成后标注可跳至 03:07 软件架构 | 在 Windows 上，双击刚下载的安装程序，跟着向导完成安装。             | On Windows, double-click the GitGT installer and follow the setup wizard.                          |

### 00:56　Linux 下载与安装 / Linux packages

| 时段                | 镜头  | 画面与动作                                                                                                              | 中文                                                           | English                                                                            |
| ------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 00:56.900–01:04.900 | 12–13 | 官网 Linux 卡片并列 AppImage/DEB，停在用途与大小说明                                                                    | Linux 两种包：便携用 AppImage，Debian 系用 DEB。               | On Linux, use AppImage for portability or DEB for Debian-based systems.            |
| 01:04.900–01:13.400 | 14–15 | 先看环境 · 核对 Linux x64、系统 Git、WebKitGTK 4.1 和桌面依赖；Ubuntu 22.04 是构建环境示例，凭据保存需要 Secret Service | Linux 包是 x64 版。先准备系统 Git 和桌面依赖。                 | Linux packages target x64. Install Git and the desktop dependencies.               |
| 01:13.400–01:22.400 | 16–17 | 按需自行打包 · 从对应源码提交展示工具链、锁定依赖和 pnpm app:build --bundles deb,appimage；注明直接下载安装无需编译     | 只有需要自己打包时，才准备源码和工具链。直接下载不需要这一步。 | Build from source only if you need to. Downloads need no build tools.              |
| 01:22.400–01:31.900 | 18–20 | 正式下载 · 从同一版本发布页取 DEB、AppImage 和 SHA256SUMS.txt                                                           | 正式发布会同时打包。下载后，按文件名对照校验值。               | Each release builds both files. Check the hash for the package you downloaded.     |
| 01:31.900–01:41.900 | 21–23 | 选一种安装 · 对照官网校验值，展示 DEB 安装与 AppImage 执行权限                                                          | 可以安装 DEB，也可以给 AppImage 加上执行权限，直接运行。       | Install the DEB or make the AppImage executable and launch it.                     |
| 01:41.900–01:49.900 | 24–25 | 更新渠道 · 并排卡片标明 Linux 手动换包、Mac 和 Windows 签名更新；画面角标提示非 Mac 观众可跳至 03:07                    | Linux 更新时重新取包。接下来的首次打开提示，只讲 Mac。         | Get a fresh package to update Linux. The next first-launch steps are for Mac only. |

### 01:49　Mac 首次打开 / First launch on Mac

| 时段                | 镜头 | 画面与动作                                                                              | 中文                                                                     | English                                                                                           |
| ------------------- | ---- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 01:49.900–01:56.333 | 26   | 在 Mac 安装 GitGT · 根据校验过的 DMG 内容演示拖入应用程序，图标取自对应发布包           | 在 Mac 上，双击打开磁盘映像，把 GitGT 拖进「应用程序」。                 | On Mac, open the disk image and drag GitGT into Applications.                                     |
| 01:56.333–02:05.066 | 27   | 首次打开 · 应用程序内双击，显示正常启动可跳过的下一个时间点                             | 从「应用程序」打开 GitGT。如果能正常打开，接下来的安全设置就可以跳过了。 | Launch GitGT from Applications. If it opens normally, skip the next security steps.               |
| 02:05.066–02:13.500 | 28   | 核对来源与校验值 · 把官网校验值与下载文件的实际摘要放在一起，说明如何核对全部字符       | 如果系统提示无法验证开发者，先确认下载来源，再核对文件的校验值。         | If your Mac can’t verify the developer, check the source and compare the file’s checksum.         |
| 02:13.500–02:21.900 | 29   | 核对 SHA-256 · 用实际磁盘映像摘要核对官网显示的 SHA-256，使用拖入文件方式处理路径       | 在终端输入这条命令，空一格，拖入安装包，回车。对比完整结果。             | Type this command, add a space, drag in the installer and press Return. Compare every digit.      |
| 02:21.900–02:30.366 | 30   | 哪些情况要停止 · 用明确的停止示意区分风险警告与无法验证开发者，受管理设备请联系管理员   | 如果来源可疑、校验值不符，或系统提示损坏、有恶意软件，就别打开。         | Stop if you don’t trust the source, the checksum differs, or you see a damage or malware warning. |
| 02:30.366–02:37.533 | 31   | 苹果菜单与系统设置 · 菜单示意，只对来自可信渠道且已检查的文件说明打开方式               | 确认文件可信、完整，再点左上角的苹果菜单，打开「系统设置」。             | Once you trust the file and know it’s intact, open System Settings from the Apple menu.           |
| 02:37.533–02:44.166 | 32   | 隐私与安全性 · 系统设置导航示意，突出隐私与安全性及页面下方的安全性区域                 | 选「隐私与安全性」，向下滚动，找到「安全性」里的 GitGT。                 | Select Privacy & Security. Scroll down to Security and look for GitGT.                            |
| 02:44.166–02:51.733 | 33   | 只确认打开 GitGT · 显示系统版本间按钮文字差异，可能需密码或触控 ID，只为 GitGT 例外处理 | 在 GitGT 旁选「打开」，再确认「仍要打开」。按提示验证身份。              | Click Open Anyway for GitGT. Authenticate if asked, then confirm that you want to open it.        |

### 02:51　项目文件夹权限 / Folder access

| 时段                | 镜头 | 画面与动作                                                                    | 中文                                                             | English                                                                                     |
| ------------------- | ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 02:51.733–02:59.700 | 34   | 项目目录权限 · 区分启动检查和目录访问，以文稿下的模拟项目为例，不更改系统设置 | 访问项目文件夹是另一项权限。打开仓库时，只允许访问需要的目录。   | Folder access is separate. When you open a repository, allow access only where you need it. |
| 02:59.700–03:07.400 | 35   | 管理文件夹授权 · 展开 GitGT 的目录授权项，演示仅管理系统已经列出的项目位置    | 想改权限，在「隐私与安全性」里打开「文件和文件夹」，找到 GitGT。 | To change that later, go to Privacy & Security, then Files & Folders. Find GitGT.           |

### 03:07　软件架构 / Inside GitGT

| 时段                | 镜头 | 画面与动作                                                                   | 中文                                                                     | English                                                                                     |
| ------------------- | ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 03:07.400–03:15.733 | 36   | 从点击到提交 · 从图形界面的提交按钮出发，沿调用方向追踪到本机 Git 和提交记录 | 为什么还要装 Git？你点一次提交，真正把改动写进仓库的，就是电脑上的 Git。 | Why install Git too? Click Commit in GitGT and the Git on your computer records the change. |
| 03:15.733–03:22.866 | 37   | 软件架构 · 展开调用路径，说明 Tauri 2、Rust 核心和系统 Git 的分工            | GitGT 用 Tauri 2 连接界面和 Rust 后台。我们拿切换项目举个例子。          | GitGT uses Tauri 2 to connect its interface to a Rust core. Let’s switch projects.          |
| 03:22.866–03:30.033 | 38   | 按需加载 · 系统 WebView、Tauri 与 Rust 的路径示意                            | 界面用系统自带的浏览器组件。项目切走，过期的读取就取消了。               | The interface uses the system web view. Switch projects and outdated reads are cancelled.   |
| 03:30.033–03:37.200 | 39   | Rust 与系统 Git · Rust 调用系统 Git，历史按页读取，写入有序执行              | 后台的 Rust 核心限制输出量。写入排队执行，切走也能做完。                 | The Rust core limits output and queues writes. A write can finish after you switch away.    |

### 03:37　只加一个字 / One tiny change

| 时段                | 镜头  | 画面与动作                                                                  | 中文                                                           | English                                                                                           |
| ------------------- | ----- | --------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 03:37.200–03:42.066 | 40    | 还需要图形界面吗？ · 光标和分支线同时入场，提问，留下切分支的任务           | 代码都能让 AI 写了，还需要图形界面吗？                         | AI can write code. Who still needs a Git app?                                                     |
| 03:42.066–03:49.766 | 41–47 | 提示词还没打完 · 在真实对话框分段输入草稿，停在 fix/or，没有发送            | 比如，我正打字。帮我切到订单导出，昨天修过的那个分支，名字叫…… | I start typing. Switch to the branch that fixed order exports yesterday. It’s called…             |
| 03:49.766–03:54.933 | 48–51 | 双击切换本地分支 · 在干净的示例仓库双击本地分支，核对当前分支的圆点和提交图 | 分支名还没打完，左边双击，切好了。                             | Two clicks on the left. I’m there before I finish typing the name.                                |
| 03:54.933–04:00.500 | 52    | 留个问题 · 把未发出的半句提示词折成咖啡店的便签，接 17:59                   | 省下半句提示词。待会儿，有个更值钱的问题要问。                 | Half a prompt saved. In a minute, I’ll have a much better question for AI.                        |
| 04:00.500–04:05.566 | 53    | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出                                 | 周五，五点五十九。老板说，只加一个字。                         | Friday. Five fifty-nine. My boss needs one tiny change.                                           |
| 04:05.566–04:09.400 | 54    | 多了一个字 · 文案差异中出现「一」                                           | 把「免费续杯」改成「免费续一杯」。                             | Change “free refills” to “one free refill.”                                                       |
| 04:09.400–04:14.433 | 55    | 一单三张 · 三张序号不同的小票连打                                           | 我连点了三次。打印机吐了三张小票。                             | I tap three times. The printer spits out three tickets.                                           |
| 04:14.433–04:18.900 | 56    | 第 42 号订单 · 品牌标志沿提交线展开，接欢迎页                               | 看来，该请 GitGT 查查账了。                                    | Time to open GitGT and follow the paper trail.                                                    |
| 04:18.900–04:24.633 | 57    | 咖啡店练习项目 · 杯子与练习收据，产品演示场景说明                           | 这家咖啡店，还有它的订单和账号，都是演示数据。                 | The coffee shop, orders and accounts you’ll see here are all demo data.                           |
| 04:24.633–04:30.733 | 58    | 先看版本说明 · 明确开发版与正式版范围，给出下载和变更记录位置               | 今天演示的是开发版。下载正式版，先看更新说明。                 | We’re using a development build. Check the release notes for the version you download.            |
| 04:30.733–04:38.166 | 59    | 这节课怎么用 · 本课路线图，仓库、提交、协作、交付                           | 跟着做的话，先拿练习仓库试。我们从打开项目，一直走到发布。     | Use a practice repo if you’re following along. We’ll go from opening a project to shipping a fix. |

### 04:40　找到那一行 / Follow the change

| 时段                | 镜头    | 画面与动作                                                                                                            | 中文                                                               | English                                                                                                |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| 04:40.433–04:44.866 | 61      | 点单系统 · 双排项目栏与 Brew 历史全景，进入点单案例                                                                   | 这是咖啡店的点单项目，名字叫 Brew。                                | This is Brew, the ordering app for our coffee shop.                                                    |
| 04:44.866–04:50.066 | 62–64   | 欢迎页 · 打开、新建与克隆按钮                                                                                         | 已有项目直接打开。也可以新建，或者克隆。                           | Open a local repository, start a new one, or clone it.                                                 |
| 04:50.066–04:55.733 | 65–67   | 打开已有仓库 · 在加号菜单选打开本地仓库，显示当前项目                                                                 | 已经有代码？选打开本地仓库，指向项目文件夹。                       | Already have the code? Choose Open local repository and pick its folder.                               |
| 04:55.733–05:02.733 | 68–69   | 把仓库拖进来 · 换一份未登记的 Brew 副本，从文件管理器拖入仓库根目录；默认组出现并自动打开。随后切回准备分组练习的窗口 | 也可以把仓库文件夹拖进窗口。看，Brew 就在默认分组里。              | Or drop the repository folder into GitGT. There’s Brew in the default group.                           |
| 05:02.733–05:09.333 | 70–72   | 新建空仓库 · 新建 Cups 并看到空的历史区                                                                               | 从零开始，就点创建本地仓库，选个空目录。历史还是空的。             | Starting fresh? Create a local repository in an empty folder. No commits yet.                          |
| 05:09.333–05:15.400 | 73–76   | 从地址克隆 · 加号克隆入口，输入演示地址并完成连接检测                                                                 | 同事发来一个仓库地址，那就选克隆，粘贴到第一栏。                   | Got a repository link from a teammate? Choose Clone and paste it in the first field.                   |
| 05:15.400–05:22.200 | 77–81   | 目录、分支和子模块 · 高级选项指定 main，展示递归选项，演示从本地镜像克隆                                              | 核对保存位置。高级选项里，还能指定分支和递归克隆子模块。           | Check the destination. Advanced options let you choose a branch and include submodules.                |
| 05:22.200–05:27.766 | 82–86   | 批量导入 · 扫描目录，选项目                                                                                           | 一整个目录的仓库？扫描一次，挑出要用的。                           | A folder full of repos? Scan once and pick the ones you need.                                          |
| 05:27.766–05:33.900 | 87–91   | 分组与置顶 · 分组与项目标签固定                                                                                       | 上排按团队分组，下排切项目。常用的固定在左边。                     | Group teams on top, switch projects below. Pin your favorites on the left.                             |
| 05:33.900–05:40.533 | 92–96   | 两排标签，十个仓库 · 分组各放五个示例仓库，切项目再切换分组和报表                                                     | 点单和收银在门店这组。要查报表？点上面的运营工具。                 | Orders and checkout live in Storefront. For reports, switch to Operations up top.                      |
| 05:40.533–05:47.933 | 97–98   | 拖动排序与分窗 · 聚焦两排分组及项目，局部放大项目的右键菜单                                                           | 这两排都能拖动排序。右键分组或项目，还能把它单独放到新窗口。       | Drag either row to reorder it. Right-click a group or project to open it in its own window.            |
| 05:47.933–05:52.966 | 99–101  | 快速切换 · 标题检索并打开 Brew                                                                                        | 项目一多，点标题，输入几个字母就能切换。                           | Click the title and type a few letters to switch projects.                                             |
| 05:52.966–05:58.433 | 102–105 | 认识工作区 · 由项目全景转到侧栏、历史和差异                                                                           | 先认路。左边选分支，中间看历史，下方看改动。                       | A quick tour. Branches on the left, history in the middle, changes below.                              |
| 05:58.433–06:04.100 | 106–107 | 提交图 · 本地提交图的分叉、汇合与标签                                                                                 | 进历史。每个点是一次提交，连线能追到父提交。                       | In History, dots are commits. Lines lead back to their parents.                                        |
| 06:04.100–06:11.500 | 108     | 长列表按需显示 · 沿图线从最新提交下移到较早版本                                                                       | 历史再长，也只渲染可见区域附近的行。店里的老电脑，松了口气。       | Only the visible rows need rendering. The old shop laptop can breathe again.                           |
| 06:11.500–06:18.166 | 109–111 | 从提交到差异 · 选择提交，文件和代码联动                                                                               | 点击一条提交，下面就能看到它改了哪些文件，哪些代码。               | Select a commit to see its files and changes below.                                                    |
| 06:18.166–06:26.166 | 112–113 | 预览标题 · 提交历史图选带 CRLF 的源文件，放大文件名后的编码、换行和高亮。匹配剪到工作区和分支对比的同名文件标题       | 文件名后面是编码、换行和高亮。切到工作区，位置还是一样。           | Look after the filename for encoding, line endings and highlighting. File status uses the same layout. |
| 06:26.166–06:34.666 | 114–116 | 给预览上色 · Git 配置的预览选项先勾选「显示语法高亮按钮」，回历史点亮当前文件高亮；切换文件验证初始状态，再切回       | 这个按钮默认藏着。到预览设置里把它调出来，想看哪份代码，再点亮它。 | Enable the button in Preview settings. Then switch on highlighting for the file you’re reading.        |
| 06:34.666–06:41.300 | 117–122 | 来源、密度与时间 · 筛选区、密度和时间顺序                                                                             | 分支太挤？筛选来源，调低行高，按时间翻转。                         | Filter by remote, tighten the rows, or reverse the date order.                                         |
| 06:41.300–06:45.833 | 123–126 | 锁住筛选 · 筛选锁和分支顶端定位                                                                                       | 锁住筛选，翻历史时就不会意外换了范围。                             | Lock the filters to keep your search in bounds.                                                        |
| 06:45.833–06:52.533 | 127–128 | 加载与筛选 · 聚焦历史下沿和筛选器                                                                                     | 提交很多，滚到底再加载。不想找错分支，先确认筛选范围。             | Scroll to the end for more history. Check your branch filter before you search.                        |
| 06:52.533–06:59.433 | 129     | 普通搜索 · 普通搜索框列出可用条件                                                                                     | 记得作者吗？用名字搜。也能查提交说明、标签和提交编号。             | Remember the author? Search by name, message, tag or commit ID.                                        |
| 06:59.433–07:04.100 | 130–132 | 搜索代码改动 · 普通搜索切换至代码搜索                                                                                 | 标题里搜不到续杯？直接查改过的代码。                               | No mention of refills in the title? Search the code changes.                                           |
| 07:04.100–07:09.166 | 133–136 | 回车搜索 · 正则 · 搜索词与结果，正则入口                                                                              | 输入 refill，按回车。也能用正则匹配改动行。                        | Type “refill” and hit Return. Regular expressions work here too.                                       |
| 07:09.166–07:14.700 | 137–138 | 每批 10 条 · Esc 停止 · 确认搜索模式，结果列表与键盘提示                                                              | 每次最多十条。搜错了？按退出键，就能停下来。                       | Results come in batches of ten. Wrong search? Press Escape to stop it.                                 |
| 07:14.700–07:21.200 | 139–141 | 查看结果与定位 · 选中命中行，转到文件差异和原图的同一提交                                                             | 单击结果看差异。没锁定筛选时，双击就能回到提交图。                 | Click a result for the diff. With filters unlocked, double-click to locate it in the graph.            |
| 07:21.200–07:26.300 | 142–145 | 追踪重命名 · 文件历史及重命名                                                                                         | 打开文件历史。它改过名字，线索却没断。                             | File history follows the rename. Nice try, little file.                                                |
| 07:26.300–07:34.300 | 146–148 | 从文件缩小到一行 · 右键续杯判断点行历史，拍图标、后缀和行号。关 AI，遮住姓名，保留日期和短编号                        | 这份文件改过很多次。右键这行，只看它怎么变过。                     | That file changed many times. Right-click this line to see its own history.                            |
| 07:34.300–07:42.800 | 149–151 | 先看补丁 · 左侧切换两条真实变更记录，右侧高亮对应补丁；构图只露改动，暂时遮住作者，关闭回到归属入口                   | 左边选一次提交，右边就能看到，那一次把这行改成了什么。             | Pick a commit on the left. The patch on the right shows what changed on that line.                     |
| 07:42.800–07:46.633 | 152–154 | 逐行归属 · 归属行聚焦作者                                                                                             | 点逐行归属，看看是谁写的。                                         | Open Blame. Who wrote this line?                                                                       |
| 07:46.633–07:48.866 | 155     | 作者揭晓 · 作者 Mia Chen 收近停顿                                                                                     | 哦。是我。                                                         | Oh. Me.                                                                                                |

### 07:51　只提交该交的 / Stage just the fix

| 时段                | 镜头    | 画面与动作                                                                                                                  | 中文                                                             | English                                                                                             |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 07:51.133–07:57.066 | 157–161 | 新建修复分支 · 新建 fix/refill 分支                                                                                         | 从主分支新建修复分支，给这杯拿铁留条退路。                       | Branch off main. Even a latte deserves a backup plan.                                               |
| 07:57.066–08:05.066 | 162–163 | 先选编辑方式 · 悬停问号，开启后拍全「编辑文件」「文本对比」和编码开关                                                       | 打开内置编辑器，就能改文件、比文本。编码显示也能单独关。         | Enable the editor to edit files or compare texts. You can hide encoding separately.                 |
| 08:05.066–08:13.066 | 164–166 | 编辑项目文件 · 在干净分支选项目的菜单文件，标题只指文件名后的查找图标；镜头下移至左下角编码、换行和高亮                     | 点「编辑项目文件」。还没改过的文件也能开，查找就在文件名旁边。   | Choose Edit project file, even for unchanged code. Find is right next to the filename.              |
| 08:13.066–08:21.066 | 167–169 | 追溯当前草稿 · 在编辑器里右键判断行，打开行历史并关闭；再右键文件历史，核对之前的版本后关闭。保留编辑位置                   | 在编辑器里，右键也能查这行。想看整个文件，就选文件历史。         | Right-click in the editor to follow a line, or choose File History to see the whole file.           |
| 08:21.066–08:29.066 | 170–172 | 改一字，保留原样 · 在菜单插入「一」，切换编辑器自身高亮并显示编码与换行，工具栏保存、关闭。下镜前切到同分支准备好的改动样本 | 加上这个「一」。点保存，回到文件状态，改动已经在这儿了。         | I’ll add “one” and save. Back in File status, there’s the change.                                   |
| 08:29.066–08:36.166 | 173     | 工作区与暂存区 · 工作区、暂存区、历史的动态图示，突出选择                                                                   | 文件先在工作区改。暂存，就是把准备提交的部分放上托盘。           | Edit in the working tree. Staging puts just the changes you want on the tray.                       |
| 08:36.166–08:41.833 | 174–176 | 上下两个区 · 多选两行，从先选的行起拖，拍数字 2；按 Esc 后重拖并拖回                                                        | 从先选的那行拖，两份一起暂存，再拖回来。                         | Drag the first row you selected to stage both. Drag back to unstage.                                |
| 08:41.833–08:50.333 | 177–179 | 双击前先看设置 · 双击刚才改过的文本，看到编辑器后关闭；插入录好的关闭开关对照镜头，结束时恢复开启状态                       | 开着编辑器，双击就能改文件。关掉它，双击还是暂存或取消暂存。     | With the editor on, double-click to edit. Turn it off to stage or unstage as before.                |
| 08:50.333–08:58.833 | 180–182 | 历史文件与磁盘文件 · 本地旧提交中选仍存在的文件，右键「打开编辑」与「打开方式」同框；用已加「一」的磁盘版本作证，关闭       | 从历史里点「打开编辑」，打开的是磁盘上的文件。新加的「一」还在。 | Choose Edit from history and you get the file on disk. Our new word is still there.                 |
| 08:58.833–09:07.333 | 183–185 | 从文件状态定位 · 文件状态列表右键目标文件，行历史输入实际行号；再在差异行右键选文件历史。两次打开后均关闭弹窗               | 记得行号就从文件列表输入。看得见代码？直接右键这行。             | Enter a line number from the file list, or right-click the line in the diff.                        |
| 09:07.333–09:12.000 | 186–189 | 树形与筛选 · 列表与树及过滤                                                                                                 | 文件多就切目录树，再按文件名筛选。                               | Switch to a tree and filter by filename to narrow the list.                                         |
| 09:12.000–09:18.133 | 190–192 | 按变更类型分组 · 实拍切换分组视图                                                                                           | 也能按类型分组。新增、修改、删除，分开看更清楚。                 | You can also group files by change type. See additions, edits and deletions separately.             |
| 09:18.133–09:25.800 | 193–197 | 加号暂存整组 · 在未暂存的修改组悬停加号，暂存两项后把上方也切到分组                                                         | 看组名右边。加号能暂存整组。修改这一组，刚好有两个文件。         | The plus beside a group name stages that group. Here, there are two modified files.                 |
| 09:25.800–09:34.500 | 198–202 | 选中整组或取消暂存 · 已暂存组全选并检查右键菜单，关闭后点减号取消暂存                                                       | 上面这个列表图标，只选中文件，方便右键操作。要取消暂存，点减号。 | The list icon selects the files for a right-click action. Use the minus to unstage them.            |
| 09:34.500–09:42.566 | 203–206 | 删除或恢复前先确认 · 悬停垃圾桶和恢复图标，打开恢复确认并取消                                                               | 红色按钮要看清。垃圾桶会删除新文件，恢复按钮能找回误删的文件。   | Watch the red buttons. The trash can deletes new files. Restore brings back deleted ones.           |
| 09:42.566–09:48.600 | 207–209 | 预览批量操作 · 按类型批量操作和悬停数量标签预览                                                                             | 点这三个小点，停在数字上。先看会动到哪些文件。                   | Open the three-dot menu. Hover over a count to see exactly which files it covers.                   |
| 09:48.600–09:55.100 | 210–211 | 只处理筛选结果 · 指向跳过新增和副本与当前筛选输入框                                                                         | 这里能跳过新增和副本。加了筛选，就只处理筛选出来的文件。         | You can skip new files and copies. With a filter on, only matching files are included.              |
| 09:55.100–10:02.766 | 212–215 | 丢弃前确认 · 展示批量丢弃确认并取消，文件全部保留                                                                           | 别拿丢弃当取消暂存。丢弃全部改动，连新文件也会删。这里取消。     | Discard is different. Discarding all changes can delete new files too. Let’s cancel.                |
| 10:02.766–10:09.300 | 216–219 | 按类型暂存与撤回 · 实拍两份修改按类型暂存、取消暂存并核对原文件                                                             | 只暂存修改过的两份文件。选错了，在上面按类型取消暂存。           | Stage just the two modified files. Change your mind? Unstage that group above.                      |
| 10:09.300–10:16.500 | 220–223 | 分组按钮只处理筛选结果 · 筛选 menu 后只暂存修改，清除筛选，核对 menu 已暂存且 refill 未暂存                                 | 在筛选框里输入 menu。点修改组的加号，就只会暂存这一项。          | Now filter for menu. Click plus for modified files. Only the matching edit gets staged.             |
| 10:16.500–10:22.500 | 224–225 | 拦住第二杯 · 合并差异展示 limit 和 guard                                                                                    | 上限改成一，还得加上这句判断，才能拦住第二杯。                   | The limit is one. This check is what actually stops a second refill.                                |
| 10:22.500–10:28.366 | 226–227 | 预览上限 · Git 配置的文本与图片预览上限                                                                                     | 要是差异太大，可以在配置里调整预览的行数和大小。                 | For a big diff, set size and line limits in the preview settings.                                   |
| 10:28.366–10:34.066 | 228–231 | 并排对比 · 忽略空白 · 差异菜单展开切换                                                                                      | 左右对比看新旧版本，空白改动也可以暂时隐藏。                     | Compare versions side by side, or hide whitespace noise.                                            |
| 10:34.066–10:42.066 | 232–233 | 一个字的差异 · 合并差异下切词级差异，框出「一」及英文 one；保留相邻未变文本                                                 | 整行都变色了，到底改在哪？切到词级差异。就这个字。               | The whole line lit up. Switch to Word Diff. There’s the one word we added.                          |
| 10:42.066–10:50.566 | 234–236 | 长行换个方向 · 切到左右对比，悬停当前布局图标。单击切上下，放大长表达式。切回左右；只在此视图拍布局按钮                     | 长行看不全？点这个左右箭头，改成上下两排。再点就切回来。         | Long line? Click the horizontal arrows to stack the panes. Click again to switch back.              |
| 10:50.566–10:59.066 | 237–239 | 只在一边出现的代码 · 保持同一补丁，悬停新增判断的空白侧虚线；选择流式对比，放大色带末端横线；回到合并差异                   | 看这条虚线。另一边没有对应代码。切到流式对比，沿着色带看就行。   | The dashed line marks a gap on the other side. In Flow Diff, follow the ribbon.                     |
| 10:59.066–11:03.800 | 240–241 | 修改分开交 · 合并视图下选取和不选的部分                                                                                     | 我还删掉了姓名里的空格。这行先留着。                             | I trimmed some customer names too. That cleanup can wait.                                           |
| 11:03.800–11:09.500 | 242–245 | 按行与按块暂存 · 按行选择和暂存按钮，保留未选变更                                                                           | 只选修复的这几行，点暂存。也可以整块暂存。                       | Select and stage just the lines you fixed. Or stage a whole hunk.                                   |
| 11:09.500–11:16.000 | 246–248 | 同一个文件，两种状态 · 同文件两个状态和未暂存的 trim 改动                                                                   | 同一份文件，上下各出现一次。修复和重构就分开了。                 | One file, two lists. I staged the fix and left the names alone.                                     |
| 11:16.000–11:21.933 | 249–252 | 暂存与取消暂存 · 勾选测试，取消暂存后再勾选                                                                                 | 勾上回归测试。暂存错了，取消暂存，文件还在。                     | Include the test. Unstage a file to take it out without losing it.                                  |
| 11:21.933–11:28.200 | 253–256 | 全局提交作者 · 从配置进入作者页，全局设置展示姓名与邮箱                                                                     | 点配置，选作者。打开全局，填写姓名和邮箱。                       | Before committing, open Configuration and choose Author. Set your global name and email.            |
| 11:28.200–11:35.033 | 257–259 | 给项目单独设置 · 项目级开关，说明仓库就近取值                                                                               | 公司项目要用工作邮箱？回到当前项目，关掉使用全局身份。           | Need a work email? Switch to Project and turn off Use global identity.                              |
| 11:35.033–11:42.033 | 260–262 | 项目优先，全局兜底 · 保存项目邮箱，显示保存成功                                                                             | 填好保存。这个仓库优先用工作邮箱，别的项目照旧。                 | Enter your work email and save. This repository uses it. Other projects keep their defaults.        |
| 11:42.033–11:48.700 | 263–264 | 按仓库设置身份 · 身份配置的项目覆盖和签名                                                                                   | 白天上班，晚上写自己的项目？作者和签名可以按仓库设置。           | Work by day, side projects by night? Set the author and signing key per repo.                       |
| 11:48.700–11:55.133 | 265–266 | 署名、签名与登录 · 签名设置页，强调作者身份与认证账号分别配置                                                               | 签名需要密钥。填好作者信息，也不代表登录了远程账号。             | Set up a signing key before you sign. Your commit author doesn’t sign you into the remote account.  |
| 11:55.133–12:01.533 | 267–270 | 临时提交作者 · 打开提交作者弹窗，显示两级默认值，切换为其他作者                                                             | 临时换个署名？点提交框上面的名字，选「使用其他作者」。           | Need a temporary author? Click the name above the message and choose Use alternative author.        |
| 12:01.533–12:09.033 | 271–274 | 临时身份只在当前标签生效 · 临时身份填入演示邮箱并保存                                                                       | 这份署名只跟着当前标签。关掉标签就清除，配置文件也不会改。       | The override lasts for this tab. Closing it clears the override and leaves Git config untouched.    |
| 12:09.033–12:14.733 | 275–277 | 提交选项与历史 · 提交选项与说明历史                                                                                         | 提交选项里可以签名。常用的提交说明也能复用。                     | Use commit options to sign the change, or reuse a previous message.                                 |
| 12:14.733–12:20.566 | 278     | 默认运行提交钩子 · 普通新提交的钩子选项默认关闭                                                                             | 普通提交会运行项目钩子。比如，自动检查代码格式。                 | New commits run project hooks by default. One might check your formatting.                          |
| 12:20.566–12:26.966 | 279–281 | 绕过提交钩子 · 测试库中点选绕过提交钩子并展示提交按钮状态                                                                   | 练习库里，演示一次绕过。勾上它，提交按钮会出现红色虚线。         | In our practice repo, check Bypass commit hooks. Watch for the red dashed border.                   |
| 12:26.966–12:34.633 | 282–284 | 只影响本次提交 · 临时署名实际提交后钩子选项恢复，下次新提交执行测试钩子                                                     | 只对这次提交生效。推送有自己的检查。团队要求的检查不能省。       | It applies to this commit. Push has its own checks. Follow your team’s rules.                       |
| 12:34.633–12:41.200 | 285–288 | 恢复默认作者 · 从临时身份切回项目身份                                                                                       | 要提前切回来，选默认作者。这里又是刚才的工作邮箱了。             | To switch back sooner, choose the default author. There’s the work address again.                   |
| 12:41.200–12:48.433 | 289–290 | 改写历史时的默认行为 · 已提交历史整理与冲突处理选项                                                                         | 整理已有提交时，默认会跳过钩子。冲突仍要自己处理。               | When rewriting existing commits, GitGT skips hooks by default. Conflicts still need your attention. |
| 12:48.433–12:54.833 | 291     | 第一次推送 · 半选状态                                                                                                       | 新分支还没上游。推送框里的一横，表示只提交到本地。               | No upstream yet. A dash in the push box keeps this commit local.                                    |
| 12:54.833–12:59.800 | 292–294 | 只交选中的修改 · 提交后的文件状态                                                                                           | 提交。这一次，只有修复和测试进了历史。                           | Commit. This time only the fix and its test go into history.                                        |
| 12:59.800–13:06.533 | 295     | 文件变成同名目录 · 目录和旧文件同名，修改列表展示删除和新增                                                                 | 还有个容易踩的坑。原来叫 notes 的文件，现在变成了同名目录。      | Watch out here. The file named notes has become a folder with the same name.                        |
| 13:06.533–13:13.566 | 296–298 | 补齐相关路径 · 真实拦截提示以及原有工作区                                                                                   | 单独暂存里面的新文件，软件会提醒，把原文件的删除也选上。         | Stage the new file alone and GitGT asks you to include the old file’s deletion too.                 |
| 13:13.566–13:19.600 | 299–301 | 保留完整重命名 · 关闭警告，选择两项暂存，识别 R 重命名                                                                      | 这次刚好只有这两项。一起暂存，就能看出这是一次改名。             | There are only two changes here. Stage both and Git can see the rename.                             |

### 13:21　插进来的急活 / The interruption

| 时段                | 镜头    | 画面与动作                                                                        | 中文                                                           | English                                                                                     |
| ------------------- | ------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 13:21.866–13:27.066 | 303     | 收银台的呼叫 · 插画小票跳出 TAX 及工作区脏状态                                    | 这时，收银台说，税率也错了。真会挑时间。                       | Now the register has the wrong tax rate. Perfect timing.                                    |
| 13:27.066–13:33.600 | 304–308 | 先贮藏起来 · 填写 stash                                                           | 先给改动起个名字，贮藏起来。没跟踪的新文件还在。               | Name the stash and put your edits aside. Untracked files stay here.                         |
| 13:33.600–13:39.166 | 309–313 | 预览再应用 · 贮藏预览及保留选项                                                   | 回来先看差异，再点应用。贮藏记录还在。                         | Preview what changed. Apply the stash and keep a copy for later.                            |
| 13:39.166–13:45.200 | 314–315 | 管理贮藏记录 · 底栏已贮藏菜单、按项删除                                           | 贮藏多了，从底栏打开列表。确认不再需要，再删掉。               | Find saved stashes in the bottom bar. Drop one only when you’re done with it.               |
| 13:45.200–13:50.600 | 316–318 | 并行处理 · 打开工具栏的工作树列表，定位新建入口                                   | 可我得同时看两个版本。这里用工作树更合适。                     | I need both versions open. That's a job for a worktree.                                     |
| 13:50.600–13:56.366 | 319–322 | 创建工作树 · 创建工作树表单，分支 hotfix/tax                                      | 从主分支创建工作树。分支名和目录都有默认值。                   | Create one from main. GitGT suggests a branch name and folder.                              |
| 13:56.366–14:00.500 | 323–324 | 独立目录 · 新标签激活                                                             | 确认，另一个目录就有了独立的工作区。                           | Confirm. The new folder has its own working files.                                          |
| 14:00.500–14:05.766 | 325–328 | 切换工作树 · 两个工作树的差异对照                                                 | 这边修税率，切回去，原来的改动还在。                           | Fix tax here. Switch back. The original edits are right where we left them.                 |
| 14:05.766–14:11.566 | 329–332 | 关标签，保留文件 · 关闭与重新打开入口                                             | 关闭标签只收起视图。删除工作树要单独确认。                     | Closing the tab leaves the files alone. Removal needs confirmation.                         |
| 14:11.566–14:17.100 | 333–335 | 谁建的工作树？ · 加号任务后切到 Kiosk，鼠标悬停显示外部工作树路径                 | 考考你。刚才明明只建了一个工作树，这个目录哪来的？             | Quick quiz. We only made one worktree. Where did this other directory come from?            |
| 14:17.100–14:24.266 | 336–339 | 外部工作树也能打开 · 外部用 Git 注册的工作树，路径模拟 Codex 目录，定位真实分支名 | 像 Codex 这样的助手，只要建的是标准 Git 工作树，这里就能找到。 | If an agent like Codex creates a standard Git worktree here, it appears in this list.       |
| 14:24.266–14:31.633 | 340–343 | 管理外部工作树 · 关闭视图、重新打开选择列表并右键查看管理操作，保留文件           | 点一下打开，右键可以管理。先确认助手已经停工，再考虑删除。     | Click to open it. Right-click to manage it. Make sure the agent is done before removing it. |

### 14:33　三条变一条 / Three commits, one story

| 时段                | 镜头    | 画面与动作                                                           | 中文                                                         | English                                                                                       |
| ------------------- | ------- | -------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 14:33.900–14:39.433 | 345     | 检查改写范围 · 三条未发布的本地提交                                  | 回到续杯分支。看看我这三条还没推送的提交。                   | Back to refills. Here are my three unpublished commits.                                       |
| 14:39.433–14:44.866 | 346–348 | 三条开发日记 · 近景逐条高亮                                          | 修复、再试一次、终于修好。像不像开发日记？                   | A fix, another try, and finally, success. Quite the diary.                                    |
| 14:44.866–14:51.500 | 349–354 | 修改上次提交 · 演示修改上次提交选项                                  | 漏了文件？暂存它，再勾选「合并到上一次提交」。               | Forgot a file? Stage it and check Amend last commit.                                          |
| 14:51.500–14:57.300 | 355–357 | 修改提交说明 · 编辑提交信息，显示新内容                              | 想改说明？右键这条提交，选「交互式整理提交」。               | To reword a commit, right-click it and choose Edit commits interactively.                     |
| 14:57.300–15:03.266 | 358–362 | 编辑与确认 · 修改单条说明，执行确认                                  | 点「修改说明」，写清楚改了什么。保存，再执行变基。           | Choose Edit message. Say what changed, save it and run the rebase.                            |
| 15:03.266–15:09.466 | 363–365 | 从最早一条开始 · 右键选中整理提交                                    | 三条想压成一条？这回，从最早那条打开同一个窗口。             | Want all three in one? Open the same window on the oldest of the three.                       |
| 15:09.466–15:13.966 | 366–368 | 连续选择三条 · 连续选择首三条                                        | 最近的排在最上面。连选前三条。                               | Newest comes first here. Select the top three in a row.                                       |
| 15:13.966–15:20.000 | 369–371 | 整理顺序与编辑 · 移动、删除、编辑列                                  | 上移、下移、删除，或者勾选编辑，中途停下改代码。             | You can reorder or drop commits. Check Edit to pause and change the code.                     |
| 15:20.000–15:26.600 | 372–375 | 与前一提交合并 · 压缩组形成与展开                                    | 点「与前一提交合并」。收起是一组，展开就能逐条看。           | Choose Squash with previous commit. Expand the group to check each entry.                     |
| 15:26.600–15:32.166 | 376–377 | 保留原始记录 · 显示自动生成的说明                                    | 说明里保留了原来的短编号和标题，可以直接改。                 | You can edit the list of short IDs and titles in the message.                                 |
| 15:32.166–15:37.466 | 378–381 | 写好一行标题 · 编辑最终消息                                          | 把标题写清楚，每笔订单只能免费续杯一次。                     | Give it a useful title. One free refill per order.                                            |
| 15:37.466–15:44.266 | 382–383 | 只改未共享的历史 · 变基确认和恢复引用                                | 执行前再看范围。改写会换提交编号，别擅改共享历史。           | Check the range. Rewriting changes IDs. Don't rewrite shared history on your own.             |
| 15:44.266–15:50.066 | 384–386 | 三条变一条 · 图上三条收成一条                                        | 执行。三条提交，变成一条。咖啡还没凉。                       | Run it. Three commits become one. The coffee's still warm.                                    |
| 15:50.066–15:55.466 | 387–389 | 找回旧提交 · 工作树记录和恢复点                                      | 想找回原稿？打开「找回旧提交」，选一条记录。                 | Need an earlier draft? Open commit recovery and pick an entry.                                |
| 15:55.466–16:01.266 | 390–394 | 恢复到新分支 · 恢复差异与新建分支                                    | 对比后，从旧提交创建分支。当前分支不用动。                   | Compare the two versions. Create a branch from the old one and stay where you are.            |
| 16:01.266–16:07.566 | 395–397 | 只借一条改动 · feature/pickup 有接单说明和早午餐两条提交，只需第一条 | 自助点单版只要东街店的接单说明。早午餐？今天还没开卖。       | The kiosk only needs the pickup notes. Brunch? We’re not serving that yet.                    |
| 16:07.566–16:13.900 | 398–400 | 挑拣到当前分支 · 确认接收分支 release/kiosk，右键东街店那条提交      | 先切到接收改动的分支。右键要借的那条提交，选挑拣。           | Check out the receiving branch first. Right-click the commit you want and choose Cherry-pick. |
| 16:13.900–16:20.666 | 401–404 | 保留来源编号 · 勾选来源提交 ID，执行并核对新提交和父提交             | 带上来源编号，方便以后追溯。确认，当前分支就多了一条。       | Keep the source ID for traceability. Confirm, and the current branch gains a commit.          |
| 16:20.666–16:28.466 | 405–409 | 回滚，保留历史 · 在演示分支回滚挑拣结果，新增撤销记录                | 如果已经发布的修改需要撤回，试试回滚。它会再加一条反向提交。 | To undo a published change, try Reverse commit. It adds a new commit that undoes the change.  |
| 16:28.466–16:34.533 | 410–412 | 先核对重置模式 · 重置模式，仅预览取消                                | 重置会移动分支。尤其是硬重置，先确认会丢什么。               | Reset moves the branch. Check what a hard reset would discard.                                |
| 16:34.533–16:41.066 | 413–415 | 给分支换个起点 · 开发分支 mia/notes 与 main 各一条，右键目标基底     | 整条开发分支要跟上主线呢？留在开发分支，右键主分支。         | Need to catch up with main? Stay on your feature branch and right-click main.                 |
| 16:41.066–16:48.333 | 416–418 | 确认基底和方向 · 变基方向、明确当前分支和基底，完成真实变基          | 看清方向。这条分支独有的提交，会接在主线最新版本之后。       | Check the direction. Git replays the current branch’s own commits on top of main.             |

### 16:50　合并前先看清 / Review before merging

| 时段                | 镜头    | 画面与动作                                                                                       | 中文                                                       | English                                                                                           |
| ------------------- | ------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 16:50.600–16:55.533 | 420     | 对比两端 · 浏览分叉的历史，停在同事的 feature/sign 分支                                          | 同事也改了菜单。先看看，我们到底差在哪儿。                 | Somebody else changed the menu. How far apart are we?                                             |
| 16:55.533–17:02.100 | 421–422 | 从分支或提交打开对比 · 从历史中两条分支到分支右键对比入口                                        | 右键分支，选对比。或者在历史里选中两条提交，右键对比。     | Right-click a branch and choose Compare. Or select two commits in History and compare them there. |
| 17:02.100–17:09.100 | 423–424 | 同一套视图 · 在版本对比弹窗点开差异模式，下方短切文件状态下拉作对应；别改变下一镜的对比方向      | 刚才看文件用的差异菜单，比较两个分支时也能用。             | The same diff menu works here when comparing branches.                                            |
| 17:09.100–17:13.200 | 425–426 | 两端差异 · 两端差异和换向                                                                        | 两端差异，比较两个版本现在的文件。                         | Compare the two tips to see how the files differ today.                                           |
| 17:13.200–17:20.100 | 427–429 | 自共同起点审查 · 分支审查图例                                                                    | 换到分支审查。中间是共同起点，两边是各自的提交。           | In branch review, the fork marks common ground. Each side has its own commits.                    |
| 17:20.100–17:26.166 | 430–432 | 交换对比方向 · 交换对比方向                                                                      | 这里只看右边从分叉以来的变化。交换两边，就换了视角。       | See what the right branch introduced. Swap sides to reverse the question.                         |
| 17:26.166–17:31.433 | 433–434 | 含未跟踪文件 · 工作区对比                                                                        | 工作区对比，还能看没提交的改动和新文件。                   | Compare your working tree too, including files Git hasn't tracked yet.                            |
| 17:31.433–17:37.200 | 435–437 | 两侧逐行归属 · 逐行归属版本切换                                                                  | 看不懂某一行，就切到逐行归属，两边都能查。                 | Wondering about a line? Check who wrote it on either side.                                        |
| 17:37.200–17:42.333 | 438–440 | 冲突预判 · 合并预判冲突路径                                                                      | 准备合并，先看冲突预判。果然，菜单撞车了。                 | Look at the merge preview. Sure enough, we both touched the menu.                                 |
| 17:42.333–17:48.333 | 441–442 | 同一行，两种写法 · 实际文本冲突                                                                  | 一边说，会员免费续杯。另一边说，每单只能续一杯。           | One sign promises members free refills. Ours allows just one per order.                           |
| 17:48.333–17:57.333 | 443–445 | 三方对比 · 冲突工具栏右侧开启「三方对比」，按实拍顺序依次框出 Base、Ours、Theirs，停在同一冲突行 | 先看共同的原文，再看我们和同事各改了什么。三份都在这一屏。 | Start with the common base, then compare our change with theirs. All three are on screen.         |
| 17:57.333–18:04.333 | 446–447 | 回到解决区 · 点上一处或下一处差异，镜头下移至解决区；关掉开关后停在未解决冲突，接冲突导航        | 上面用来核对版本。最后菜单怎么写，还是在下面决定。         | The three panes show the originals. Decide what goes on the menu below.                           |
| 18:04.333–18:09.333 | 448–449 | 定位剩余冲突 · 导航和剩余数                                                                      | 这里能看还有几处冲突，也能跳到下一处。                     | This counter tracks the remaining conflicts. Jump straight to the next one.                       |
| 18:09.333–18:15.566 | 450–451 | 按块选择 · 选择一侧                                                                              | 按块选一侧，或者保留双方。菜单就别印两遍了。               | Choose either side or keep both per block. One sign is plenty.                                    |
| 18:15.566–18:21.033 | 452–455 | 完成或中止 · 暂存解决结果与继续操作                                                              | 核对结果，提交并完成合并。需要退回也能中止。               | Check the result, then commit to finish the merge. You can also abort.                            |

### 18:23　小心送错门 / Push to the right place

| 时段                | 镜头    | 画面与动作                                                                           | 中文                                                           | English                                                                                              |
| ------------------- | ------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 18:23.300–18:28.866 | 457–461 | 两个远端 · 仓库配置的多远端列表                                                      | 门店一个库，备份一个库。推送前，先看地址。                     | We have a shop remote and a mirror. Check the address first.                                         |
| 18:28.866–18:34.300 | 462–463 | 独立推拉地址 · 查看拉取和推送地址列表                                                | 同一个远端，拉取和推送，可以用不同的地址。                     | Each remote can have separate fetch and push URLs.                                                   |
| 18:34.300–18:40.300 | 464–465 | 远端读取测试 · 在配置 → 远端卡片右下角测试读取；模拟成功显示在按钮左侧，取消仍在右侧 | 右下角测试读取权限，结果显示在按钮左侧。                       | Test read access at the lower right. Its result appears to the left.                                 |
| 18:40.300–18:45.766 | 466–467 | 按项目管理刷新 · 项目刷新选项                                                        | 刷新时要不要获取所有远端，也能按项目设置。                     | You can choose whether a refresh should fetch every remote for this project.                         |
| 18:45.766–18:50.666 | 468–470 | 获取引用 · 获取选项                                                                  | 先获取远端引用，工作文件保持原样。                             | Fetch updates remote references and leaves the working files alone.                                  |
| 18:50.666–18:57.000 | 471–473 | 推送的方向 · 推送方向预览                                                            | 推送时，顺着箭头读一遍。从本地哪条，到远端哪条？               | Read the push arrow out loud. Which local branch goes where?                                         |
| 18:57.000–19:03.433 | 474–478 | 建立或更换跟踪 · 推送与跟踪选项                                                      | 首次推送可以设置上游，之后也能更换或解除跟踪。                 | Track the remote branch on your first push. You can switch or stop tracking later.                   |
| 19:03.433–19:09.800 | 479–481 | 首次推送的目标 · 另一个练习分支 docs/refill 半选到选中，提示首次推送目标             | 还记得提交框里那一横吗？要首次推送，点一下，看看目标。         | Remember the dash in the push box? Click it to preview your first push.                              |
| 19:09.800–19:16.633 | 482–485 | 成功后才建立跟踪 · 首次推送成功，图上出现上游标记                                    | 确认提交并推送。成功之后，本地分支就跟踪这个远端分支了。       | Commit and push. Once it succeeds, the local branch tracks its remote counterpart.                   |
| 19:16.633–19:21.866 | 486–487 | 一次推多条分支 · 两个本地分支到同一个远端的方向提示                                  | 一次推两条？停在箭头上，逐对核对目标。                         | Pushing two branches? Hover over the arrow and check each destination.                               |
| 19:21.866–19:29.266 | 488–489 | 个人分支改写以后 · mia/menu 已推送后修改说明，查看两个不同的提交编号                 | 我的个人分支推过一次，后来又改了提交说明。现在两边的编号不同。 | I pushed my own branch, then edited the commit message. Now the IDs differ.                          |
| 19:29.266–19:36.733 | 490–493 | 强制推送前先核对 · 演示只选中 mia/menu，选择租约保护的强制推送                       | 确定旧历史可以替换，再选强制推送。先核对目标，别动共享主线。   | Only force push if replacing that history is intentional. Check the target. Leave shared main alone. |
| 19:36.733–19:44.233 | 494–496 | 租约保护 · 确认风险，隔离裸库接收更新，图上分支汇合                                  | 它有租约保护。远端还在刚才核对的位置，才会接受这次改写。       | A lease checks the remote tip. This rewrite goes through only if the tip still matches.              |
| 19:44.233–19:52.233 | 497–500 | 远端被别人更新了 · 第二次打开确认后由另一份副本推进上游，真实 stale info 错误        | 再试一次。我还没点确认，同事就抢先推了一条。看，推送被拒绝了。 | Try again. This time a teammate pushes just before I confirm. Our push is rejected.                  |
| 19:52.233–19:59.033 | 501–505 | 先获取，再复核 · 关闭错误、重新获取、悬停落后标记查看同事更新                        | 先别再推。点获取，看看同事改了什么。哦，东街店提前打烊。       | Don’t rush to retry. Fetch and inspect their commit. Ah, East Street is closing early.               |
| 19:59.033–20:05.700 | 506–508 | 先看双方各自多了什么 · 领先和落后预览                                                | 现在双方各多出一条提交。鼠标移到箭头上，先看内容。             | Now each side has one new commit. Hover over the arrows to preview both.                             |
| 20:05.700–20:11.266 | 509–511 | 选来源与合并方式 · 拉取来源与方向预览                                                | 拉取时选来源和分支，确认是合并还是变基。                       | For a pull, choose the source branch, then merge or rebase.                                          |

### 20:11　Pull 实验 / Pull lab

| 时段                | 镜头    | 画面与动作                                                              | 中文                                                       | English                                                                               |
| ------------------- | ------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 20:11.266–20:17.666 | 512     | 拉取，为什么多了一条？ · 用实测提交 ID 标出共同起点、本地和上游         | 拉一次，怎么多了一条提交？我们用同一个起点，走两遍。       | Why did one pull add a commit? Let’s start from the same place twice.                 |
| 20:17.666–20:23.966 | 513–514 | 先核对自己的默认值 · 聚焦全局的「立即提交合并的更改」与「合并时不快进」 | 先看拉取配置。每个人的设置可能不同。留意这两个开关。       | Check your pull settings first. Defaults can vary. Look closely at these two options. |
| 20:23.966–20:30.866 | 515–516 | 分叉的两条提交 · 定位菜单和东街店各自领先的一条提交                     | 我改了菜单，东街店改了接单说明。从这里开始，历史分叉了。   | I changed the menu. East Street added pickup notes. Our histories have split.         |
| 20:30.866–20:36.600 | 517–519 | 合并后自动提交 · 选中立即提交，说明此开关只控制提交时机                 | 先看合并。第一项管的是合并后是否自动提交。                 | First, merge. This first box controls whether a merge is committed automatically.     |
| 20:36.600–20:43.500 | 520–522 | 合并 · 保留两条路径 · 未选变基，实际合并后图上多一条双亲提交            | 这次双方都改了。保留两条记录，再加一条合并提交。           | Both sides have changed. Git keeps both commits and adds a merge commit.              |
| 20:43.500–20:49.533 | 523–525 | 重来一次 · 同样的分叉 · 第二份副本有完全相同的两个起点                  | 回到同一个起点。菜单这条还没推送，可以试试变基。           | Back to the same starting point. My menu change is still local. Let’s try a rebase.   |
| 20:49.533–20:54.966 | 526–528 | 使用变基代替合并 · 切换到变基，查看底部方向后执行                       | 勾选最下面的变基选项。核对分支，再点确定。                 | Check Rebase instead of merge. Verify the branches, then click OK.                    |
| 20:54.966–21:02.033 | 529–530 | 变基 · 本地提交接在后面 · 真实历史图和变基后的新提交编号                | 先是东街店，再是我。我的提交换了编号，历史排成一条线。     | My commit now follows East Street. New commit ID, one straight line.                  |
| 21:02.033–21:08.133 | 531     | 相同文件，不同历史 · 两份工作树根树哈希完全相同，动画比较图线和真实编号 | 两边最后的文件完全一样。看图，区别就在这里。               | Both versions have exactly the same files. Look at the difference in the graph.       |
| 21:08.133–21:14.366 | 532–535 | 只有远端更新 · 本地落后一个提交，保留自动提交选项，完成快进             | 如果只有远端更新呢？分支往前挪一步，这叫快进。             | What if only the remote changed? Moving the branch forward is a fast-forward.         |
| 21:14.366–21:20.933 | 536–539 | 即使能快进也创建提交 · 换到同一落后状态，实测禁用快进选项               | 勾上第三项，即使能快进，也会多出一条合并提交。             | Check the third box and Git adds a merge commit even when it could fast-forward.      |
| 21:20.933–21:27.200 | 540     | 快进与非快进 · 相同上游位置，图解快进和显式非快进                       | 这项留空，就能正常快进。前提是本地没有分叉。               | Leave that box off to allow a fast-forward. It only works if you haven’t diverged.    |
| 21:27.200–21:35.433 | 541     | 先看是否已经共享 · 用图解总结共享历史和未公开提交的选择                 | 已经共享的提交，别擅自变基。团队想保留分叉过程，就用合并。 | Avoid rebasing shared work. Merge when the team wants to keep the branch history.     |

### 21:35　标签与源码 ZIP / Tags and source ZIP

| 时段                | 镜头    | 画面与动作                                                                                    | 中文                                                       | English                                                                                      |
| ------------------- | ------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 21:35.433–21:41.233 | 542–546 | 创建本地标签 · 本地创建标签与远端选项                                                         | 给这个版本打个标签。要推到远端，就在这里勾选。             | Tag this version. Choose explicitly where to publish the tag.                                |
| 21:41.233–21:47.400 | 547–551 | 查找与推送标签 · 搜索 v1.3、标签右键菜单                                                      | 底栏还能搜标签。右键就能对比、检出、推送或删除。           | Search tags from the bottom bar. Right-click to compare, check out, push or delete.          |
| 21:47.400–21:53.900 | 552–555 | 确认同步影响 · 同步标签预览                                                                   | 同步以远端为准。这个本地标签会被删掉，先取消。             | Tag sync follows the remote. It would delete our local tag, so let’s cancel.                 |
| 21:53.900–21:59.200 | 556–557 | 导出指定提交 · 导出指定版本                                                                   | 老板只想看源码。右键指定提交，导出 ZIP。                   | The boss just wants the source. Right-click the commit and export a ZIP.                     |
| 21:59.200–22:06.633 | 558–561 | 在左上角查看或取消 · 由菜单到左上角取消与成功提示，模拟保存对话框响应，按所选提交验证真实 ZIP | 选好保存位置，左上角会显示进度。完成之前，可以点取消导出。 | Choose a destination. The top left shows progress and lets you cancel while the export runs. |
| 22:06.633–22:13.066 | 562     | 快照里有什么 · 按演示提交的 git archive 结果绘制文件清单，未提交的测试草稿排除在外            | 导出的是当时的快照。桌上那份草稿不会混进去。               | It's a snapshot of that commit. Today's scratch files stay out.                              |

### 22:15　不克隆也能查店 / Review without cloning

| 时段                | 镜头    | 画面与动作                                                                                                       | 中文                                                            | English                                                                                                    |
| ------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 22:15.333–22:20.533 | 564–565 | 添加远程分组 · 进入添加远程分组                                                                                  | 另一家分店也报了问题。先别急着克隆仓库。                        | Another shop reports trouble. Let’s check before cloning the project.                                      |
| 22:20.533–22:25.566 | 566–568 | 沿用已有账号 · 分组名、已有身份                                                                                  | 点加号，添加远程分组。账号沿用 Git 配置。                       | Choose Add remote group. Use an identity from Git settings.                                                |
| 22:25.566–22:29.866 | 569     | 统一添加账号 · 在远程分组中点「添加账号」，展示居左的 GitHub、Gitee、GitLab、Gitea 选项；不显示私有账号          | 四种托管服务，都从添加账号进入。                                | One Add account entry for all four services.                                                               |
| 22:29.866–22:37.866 | 570–571 | 分店自建 Gitea · 录本地测试实例；在共用表单中选 Gitea，填写 HTTPS 子路径地址，始终遮挡令牌                       | 分店自己架了 Gitea。它装在子目录里，地址要带上这段路径。        | The branch runs Gitea under a subpath. Include that path in the server address.                            |
| 22:37.866–22:45.866 | 572–574 | 先看远程改动 · 在准备好的 Gitea 项目打开 PR，切换词级差异，再切回 GitHub 演示账号；角标注明 Gitea 归属需本地副本 | 不用克隆就能看这份改动。想查 Gitea 的逐行归属，再打开本地副本。 | Review this patch without cloning. For Gitea blame, open a local copy.                                     |
| 22:45.866–22:51.266 | 575–576 | 区分两种权限 · HTTPS、令牌、SSH 标签页                                                                           | 推送代码和查看平台讨论，用的是两套权限。                        | Pushing code and reading discussions use different permissions.                                            |
| 22:51.266–22:57.133 | 577–579 | 复用已存凭据 · 空密码提示与测试连接按钮                                                                          | 测试已保存的凭据时，密码这一栏留空就可以。                      | Using HTTPS? Leave the password blank to test your saved credentials.                                      |
| 22:57.133–23:02.466 | 580–581 | SSH 与密钥 · SSH 配置、当前有效程序和代理的密钥路径                                                              | 这里能看生效的配置，还能查到代理加载的公钥。                    | For SSH, check the active settings and the keys loaded in your agent.                                      |
| 23:02.466–23:09.866 | 582–583 | 确认 SSH 的作用范围 · SSH 密钥文件、可选配置文件和恢复默认设置                                                   | 改全局配置要当心。终端和别的项目，也可能受到影响。              | Check the scope first. Choosing a key or config file globally can affect your terminal and other projects. |
| 23:09.866–23:15.766 | 584–586 | 获取、测试与保存 · 共用表单打开令牌页，以模拟令牌测试，保存才绑定账号，始终遮挡令牌                              | 打开令牌页，粘贴回来测试，保存后绑定账号。                      | Get a token, test it, then save to link the account.                                                       |
| 23:15.766–23:23.166 | 587     | 平台权限 · 配置平台访问令牌时按项目授权，说明只读限制                                                            | 私有仓库要给令牌对应的权限。只看公开仓库，能用的功能会少一些。  | Give the token access to the private repos you need. Public read-only access has fewer features.           |
| 23:23.166–23:28.766 | 588–591 | 个人、协作与组织 · 仓库选择器与组织下拉                                                                          | 在 GitHub，个人、协作、组织，三类仓库可以分开看。               | On GitHub, browse your own repos, shared projects and organization repos.                                  |
| 23:28.766–23:34.333 | 592–596 | 选择并创建 · 半选、创建与远程首页                                                                                | 搜索，勾选，创建。首页只放这组项目。                            | Search, select and create. Your group has its own home.                                                    |
| 23:34.333–23:41.133 | 597–598 | 分组内快速切换 · 分组首页与标题栏提示                                                                            | 找另一个项目，直接搜分组首页。切换仓库，还能点窗口标题。        | Use the group home page to find another project. Click the window title to switch repositories.            |
| 23:41.133–23:47.766 | 599–604 | 重新显示标签 · 隐藏和重新勾选                                                                                    | 标签关了？点主页旁的展示列表，重新勾上。                        | Closed a tab? Open Visible repositories next to Home and check it again.                                   |
| 23:47.766–23:53.766 | 605–608 | 按需加载与同步 · 进入 Brew 仓库与同步                                                                            | 点进项目才加载内容。需要最新数据，就点同步。                    | Content loads when you open a project. Click Sync for a fresh look.                                        |
| 23:53.766–24:00.466 | 609     | 浏览与本地分离 · 分组和提交图，按需读取                                                                          | 保存的是分组和项目清单。远程历史和差异不会写到磁盘。            | The group and project list are saved. Remote history and diffs stay off disk.                              |
| 24:00.466–24:06.333 | 610–613 | 所有分支 · 标签 · 远程分支图                                                                                     | 切到所有分支，打开标签。熟悉的提交图又回来了。                  | Show all branches and tags. There's our familiar graph.                                                    |
| 24:06.333–24:12.766 | 614–616 | 复制提交信息 · 远程历史行右键，区分完整信息与仅复制消息                                                          | 要发给同事？右键复制整条提交信息，也能只复制说明。              | Sharing a commit? Right-click to copy all the information or just the message.                             |
| 24:12.766–24:19.166 | 617–619 | 复制与逐行归属 · 在 GitHub 项目复制提交编号并打开 Blame；注明 Gitea 使用本地副本                                 | 支持的平台，不用克隆就能查看逐行归属。                          | Read Blame without cloning where the provider supports it.                                                 |
| 24:19.166–24:25.933 | 620–621 | 翻页与导出 · 远程提交图和右键源码导出                                                                            | 远程历史分批加载。右键一条提交，也能导出这个版本的源码。        | Scroll for more remote history. Right-click a commit to export its source as a ZIP.                        |
| 24:25.933–24:33.600 | 622     | 只读讨论与上游 · Issue 列表与只读正文，解释上游来源适用条件                                                      | 问题和评论在这里只读。看派生仓库时，还能按平台信息切到上游。    | Issues and comments are read-only here. On a fork, check upstream if the host lists it.                    |
| 24:33.600–24:39.133 | 623–624 | 问题与评论 · Issue 正文和评论内容                                                                                | 来看看第四十二号问题。店员补了一条关键线索。                    | Look at issue forty-two. The barista left a clue in the comments.                                          |
| 24:39.133–24:44.166 | 625     | 店员的证词 · 放大店员评论                                                                                        | 他说，顾客点了几次？整整五次！                                  | “The customer didn’t tap three times. He tapped five!”                                                     |
| 24:44.166–24:49.866 | 626–628 | 分支、标签与请求 · 按平台权限展示，角标注明 Gitee 删除引用、审批和合并到平台网页完成                             | 平台权限不同，部分操作要到网页完成。                            | Actions depend on platform permissions. Some open the website.                                             |
| 24:49.866–24:54.933 | 629–631 | 核对合并请求 · PR 详情及变更列表                                                                                 | 核对来源、目标和文件改动，再决定合不合。                        | Check the source, target and file changes before merging.                                                  |
| 24:54.933–25:01.900 | 632     | 三种地址 · 仓库信息与地址                                                                                        | 仓库信息里，可以复制网页链接，也能复制两种克隆地址。            | Repository info has the web address and both clone URLs, ready to copy.                                    |
| 25:01.900–25:07.900 | 633–635 | 打开已有副本 · 本地副本与网页地址                                                                                | 右下角能复制地址。有导入过的副本，直接打开本地。                | Copy the URL at bottom right, or open the local copy you imported earlier.                                 |
| 25:07.900–25:12.666 | 636–638 | 预填克隆地址 · 预填克隆表单                                                                                      | 本地还没有？点克隆，地址已经填好了。                            | No local copy yet? Clone it. The address is already filled in.                                             |

### 25:14　找个搭档挑刺 / Ask for a second opinion

| 时段                | 镜头    | 画面与动作                                                                                                       | 中文                                                           | English                                                                                           |
| ------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 25:14.933–25:20.500 | 640–642 | 找个搭档 · 打开 AI 设置                                                                                          | 轮到最后一道检查。给自己找个敢挑刺的搭档。                     | One last check. Let's bring in a second pair of eyes.                                             |
| 25:20.500–25:26.100 | 643–645 | 选择本机助手 · 已安装 Agent 与选择                                                                               | AI 默认关闭。启用后，选本机装好的命令行助手。                  | AI starts off. Enable it and select an installed command-line agent.                              |
| 25:26.100–25:34.233 | 646     | 沿用自己的助手 · 列出十种 Agent，标注「GitGT 不提供内置 AI 服务、不收 AI 费用；Agent/模型费用按账号方案」        | AI 可选，接本机 Agent。GitGT 不内置 AI 服务，也不收 AI 费用。  | Optional AI uses your local Agent. GitGT provides no AI service and charges no AI fees.           |
| 25:34.233–25:41.066 | 647–650 | 检测与测试助手 · 本机助手检测列表与模拟连接结果                                                                  | 先装好并登录本机助手，再点重新检测。选好模型，点测试。         | Install and sign in to your agent first. Detect it again, choose a model and test the connection. |
| 25:41.066–25:46.633 | 651–655 | 按任务选模型 · 任务模型配置                                                                                      | 写提交说明和审查代码，可以分别选模型。                         | Pick different models for commit messages and code reviews.                                       |
| 25:46.633–25:54.300 | 656     | 先确认数据如何处理 · 助手与服务商选择，提醒先核对数据处理方式                                                    | 助手装在你的电脑上。数据如何使用，取决于你选的工具和模型服务。 | The agent runs on your machine. How it handles data depends on the tool and its provider.         |
| 25:54.300–25:59.800 | 657–659 | 暂存后起草说明 · 自动提交说明                                                                                    | 暂存后，助手会根据这些改动，起草提交说明。                     | Stage the fix. The agent drafts a message from the staged changes.                                |
| 25:59.800–26:04.466 | 660–662 | 采纳并编辑 · 采纳并编辑                                                                                          | 按 Tab 采纳，还可以再改。提交由你决定。                        | Press Tab to accept. Edit the draft and decide when to commit.                                    |
| 26:04.466–26:09.466 | 663–665 | 从暂存判断发问 · 选中已暂存的判断行，右键放大顶部 AI 操作，选提问入口，先不露回答                                | 选中刚才暂存的判断语句，右键就能找到 AI。                      | Select the check we staged and right-click to find the AI tools.                                  |
| 26:09.466–26:17.466 | 666–668 | 从那一行发问 · 匹配切至历史提交图同一行的右键菜单，AI 在顶部，两项历史在下；回到工作区填入并发场景发问，标明模拟 | 要是两个人同时点，这行还能拦住第二杯吗？                       | What if two customers tap at once? Can this guard stop the second refill?                         |
| 26:17.466–26:23.633 | 669     | 同时读到零 · 响应并发风险定位                                                                                    | 两次请求同时到达，都可能读到零。糟了，还是两杯。               | Two requests can both read zero at the same time. That’s two refills.                             |
| 26:23.633–26:29.600 | 670–673 | 追问测试方法 · 连续追问并给出测试代码                                                                            | 追问怎么测。让两个请求同时来，只能成功一个。                   | Ask for a test. Send two requests together and allow just one to succeed.                         |
| 26:29.600–26:35.133 | 674–676 | 查看用量 · 压缩对话 · 用量统计与压缩会话                                                                         | 点这里查看用量。对话太长，可以压缩后继续聊。                   | Check token usage here. When the chat gets long, compact it and carry on.                         |
| 26:35.133–26:41.200 | 677–678 | 对话保留时间 · 展开上下文保留时间下拉列表                                                                        | 换工作树，对话也会分开。默认保留三天，可以自己调。             | Each worktree has its own conversations. The default is three days. You can change it.            |
| 26:41.200–26:47.833 | 679–681 | 带着提交提问 · AI 引用和任务菜单                                                                                 | 把这次提交加进对话。分支对比、冲突分析，也能请它帮忙。         | Attach a commit to the chat. Ask for a branch comparison or help with a conflict.                 |
| 26:47.833–26:54.966 | 682–683 | 工作树与写入确认 · 工作树上下文与写入授权                                                                        | 工作树各有自己的对话。助手写入要单独开启，每次都要确认。       | Each worktree has its own chat. Assistant writes need opt-in and confirmation.                    |
| 26:54.966–27:01.833 | 684–688 | 操作助手 · 给出范围 · 在真实操作助手输入请求，模拟返回两步计划                                                   | 打开操作助手。我只让它暂存价目表，再列出已暂存的文件。         | Switch to AI operations. I’ll ask it to stage only the price list, then show the staged files.    |
| 27:01.833–27:08.766 | 689–691 | 逐次确认写入 · 确认目标路径和分支，真实执行单文件暂存                                                            | 先看操作计划。仓库、分支、文件都对，再确认这次写入。           | Review the plan. Check the repository, branch and file before approving the write.                |
| 27:08.766–27:14.666 | 692–693 | 核对结果 · 暂存区结果和未暂存列表，分别从界面与 Git 检查                                                         | 核对一下，确实只有这一份。提交和推送还是由你完成。             | Look, just the one file. You still handle the commit and push yourself.                           |
| 27:14.666–27:21.933 | 694–695 | 04-Counter · 旧分支 · 练习项目 04-Counter 的 before 分支，定位实际测试文件                                       | 打开练习包里的第四个项目。先别切分支，看看旧版会发生什么。     | Open practice project four. Stay on the before branch to see what goes wrong.                     |
| 27:21.933–27:29.700 | 696     | 练习只需要 Node.js · 练习命令 node tests/taps.mjs。片中额外的 rtk proxy 前缀只来自演示环境                       | 装好 Node，在项目终端里运行这一行。我用的命令前缀可以省掉。    | With Node installed, run this in the project terminal. You can leave off my extra prefix.         |
| 27:29.700–27:35.900 | 697–701 | 运行已保存的测试 · 在真实的 04-Counter 练习项目中手动运行测试，核对结果                                          | 我把它存进了 Actions。核对项目和命令，点这里就能跑。           | I saved it as an Action. Check the project and the command, then click to run it.                 |
| 27:35.900–27:42.600 | 702     | 修复前的测试 · 根据修复前真实的并发测试结果，动画重现五次领取均打印                                              | 先跑修复前的版本。五个请求，打了五张。店员说对了。             | Here’s the old version under test. Five requests, five tickets. The barista was right.            |
| 27:42.600–27:49.466 | 703–706 | 从失败输出找线索 · 在真实失败输出上点 AI 修复错误，传入脚本、状态与输出。回复使用模拟数据                        | 测试没通过？把报错交给助手，先找第一条有用的线索。             | When a test fails, ask your agent which part of the error actually matters.                       |
| 27:49.466–27:56.666 | 707–709 | 切到修复版 · 定位助手对断言的解释，双击 main，从实际结果进入修复代码                                             | 预期一张，实际五张。回到左边，双击主分支，换成修好的版本。     | One ticket expected, five printed. Double-click main on the left to try the fix.                  |
| 27:56.666–28:03.133 | 710–711 | 一次领取，一次打印 · 订单计数改为单次占用，查看修改后的差异                                                      | 这次，我把检查和计数合成了一步。谁抢到名额，谁打印。           | I made the check and the update one operation. Only the winner prints a ticket.                   |

### 28:05　打烊前的工具箱 / The closing checklist

| 时段                | 镜头    | 画面与动作                                                                                                                        | 中文                                                             | English                                                                                                       |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 28:05.400–28:11.166 | 713–717 | 添加测试命令 · Actions 脚本和演示检测命令                                                                                         | 来做个实验。在 Actions 里，填上并发测试命令。                    | Let’s test the fix. I enter the command under Actions.                                                        |
| 28:11.166–28:16.833 | 718–721 | 让助手起草命令 · 用空草稿和 AI 创建 Actions 提示框描述命令，模拟脚本回复                                                          | 也可以点这颗星星。告诉助手，你想跑哪个测试。                     | Or click the sparkle beside Commands. Tell the agent which test to run.                                       |
| 28:16.833–28:23.033 | 722–725 | 读完再运行 · 展示模拟的命令建议和写回草稿后的内容，执行需要自己确认                                                               | 它填好的是草稿。先看懂命令，再决定要不要运行。                   | It fills in a draft. Read the command before you decide to run it.                                            |
| 28:23.033–28:28.800 | 726–729 | 保存与运行 · Actions 保存与运行确认                                                                                               | 保存后，每个项目都能用。脚本会在当前项目运行。                   | Save it once. The action is available across projects and runs in the current one.                            |
| 28:28.800–28:34.366 | 730–733 | 指定触发条件 · 展示 Actions 的手动与自动触发选项，演示不写入自动触发规则                                                          | 可以手动运行，也能按项目、分支和事件触发。                       | Run it by hand, or set a trigger by project, branch and event.                                                |
| 28:34.366–28:40.466 | 734–736 | 命令历史 · 命令历史与详情                                                                                                         | 排查失败就看命令历史。参数、结果、耗时，都在这里。               | When something fails, inspect the command, output and duration.                                               |
| 28:40.466–28:45.466 | 737–738 | 四个分支整理入口 · 侧栏分支标题、所有分支、左下角当前分支右键及分支弹窗右上角；用四格画面连到同一整理弹窗                         | 四个入口，打开同一个分支整理窗口。                               | Four entry points open the same branch organizer.                                                             |
| 28:45.466–28:51.466 | 739–740 | 切换合并基准 · 从当前分支改为 origin/main，状态重新检查；项目路径亮色，展示上游领先和落后数                                       | 切换基准重新检查合并，也能看领先和落后几个提交。                 | Switch the base to recheck merges and see commits ahead or behind.                                            |
| 28:51.466–28:58.466 | 741–743 | 筛选和混选删除 · 全选跳过保留项；两条已合并、一条未合并分别计数；远端默认关闭，勾选与执行分别确认后取消                           | 普通删已合并，强制删全部勾选。远端删除要确认两次。               | Delete merged picks or force all picks. Confirm remote deletion twice.                                        |
| 28:58.466–29:05.466 | 744–746 | 锁定与清理工作树 · 右键锁定出现亮色锁，删除禁用；创建下方预览清理已合入的干净且关闭的工作树，确认时取消                           | 锁定常用工作树。清理前核对目录，分支会保留。                     | Lock long-lived worktrees. Review folders before cleanup. Branches stay.                                      |
| 29:05.466–29:10.466 | 747–748 | 丢弃前再核对 · 在示例仓库制造外部文件变更，显示停止提示；未变化时无额外提示                                                       | 文件变了，先检查再丢弃。                                         | The file changed. Review it before discarding.                                                                |
| 29:10.466–29:16.900 | 749–750 | Git-flow 向导 · Git-flow 向导                                                                                                     | 团队定期发版？Git Flow 有功能、发布和热修复三类向导。            | Shipping in releases? Git Flow guides features, releases and hotfixes.                                        |
| 29:16.900–29:22.833 | 751–754 | 子模块与子树 · 子模块与子树                                                                                                       | 共享菜单组件，可以用子模块引用，也能用子树管理。                 | Share the menu component as a submodule or manage it as a subtree.                                            |
| 29:22.833–29:27.866 | 755–756 | 图片并排对比 · 图片差异和 LFS 管理                                                                                                | 给海报换个设计。图片也能并排对比。                               | The poster needs a new look. Review the artwork side by side.                                                 |
| 29:27.866–29:32.933 | 757–759 | 跟踪大文件 · Git LFS 文件模式示例                                                                                                 | 大文件交给 Git LFS，按文件类型跟踪。                             | Use Git LFS to track large files by type.                                                                     |
| 29:32.933–29:38.033 | 760–762 | 项目快捷入口 · 工具栏                                                                                                             | 文件夹、终端、远端网页，都从当前项目打开。                       | Open the project folder, terminal or remote website right here.                                               |
| 29:38.033–29:44.833 | 763     | 菜单栏快捷入口 · Mac 设置里开启「显示菜单栏图标」，停在系统屏幕右上角的新图标，勿拍成窗口标题栏                                   | 在 Mac 上，先打开这个开关。看，右上角多了个小图标。              | On Mac, enable the menu bar icon. There it is at the top right.                                               |
| 29:44.833–29:52.833 | 764–766 | 左下角编辑工具 · 提前开启内置编辑器；在贮藏后依次悬停对比与编辑图标，打开对比后关闭，再打开文件选择器并取消                       | 开着内置编辑器，左下角也能对比文本、编辑文件。                   | With the editor enabled, compare text or edit a file from the lower left.                                     |
| 29:52.833–30:00.833 | 767–768 | 不开仓库也能使用 · 回欢迎页，指向 Mac 菜单栏、Dock 与文件菜单的同名入口；不在 Windows 或 Linux 模拟 Dock                          | 没打开仓库，也能从菜单栏、Dock 或文件菜单打开。                  | No repo open? Use the menu bar, Dock or File menu.                                                            |
| 30:00.833–30:08.833 | 769–771 | 一份店外菜单 · 在「设置 → 通用」点「编辑文件」并取消选择，再把同一份 kiosk.json 拖进窗口，核对文件名                              | 收银机的菜单放在仓库外。开着编辑器，选文件或者拖进来都行。       | The register menu lives outside the repo. With editing enabled, pick the file or drop it here.                |
| 30:08.833–30:16.833 | 772–773 | 一长串 JSON · 标题只指文件名后的查找图标。下移至左下角指向编码、换行、高亮、格式化和压缩；点格式化对照 member 和 guest            | 这一长串谁看得懂？点左下角的格式化，两套规则就分开了。           | All that JSON on one line! Format it at the bottom left to separate the rules.                                |
| 30:16.833–30:25.333 | 774–776 | 一次改两个位置 · 选中第一处 limit，按 ⌘/Ctrl+D 选下一处，改成 refillLimit，撤销再重做，保持示例草稿                               | 选一个，再按这个快捷键选下一个。现在两处能一起改。               | Select one match and use this shortcut for the next. Now I can edit both at once.                             |
| 30:25.333–30:34.333 | 777–779 | 给续杯次数设上限 · 按 ⌘/Ctrl+F 点击箭头展开替换，开启正则。查找 `"refillLimit": [0-9]+`，替换为 `"refillLimit": 1`，演示后撤销    | 用正则只改续杯上限。等等，顾客也能续了！点撤销，两处一起恢复。   | Replace only the limits. Wait, now even guests get refills! One Undo restores both values.                    |
| 30:34.333–30:42.333 | 780–782 | 草稿与保存 · 压缩草稿后撤销，重新点格式化再保存；打开格式选项，选择压缩保存。关闭后重开同一临时文件检验单行输出                   | 压缩随时可以撤销。点过格式化再保存，就能选压缩还是分行。         | Undo brings the spacing back. After Format, choose compact or formatted output on save.                       |
| 30:42.333–30:50.833 | 783–785 | 把路径说清楚 · 改一字，点背景保留草稿；关窗选取消，再选不保存。回 Brew 打开项目内菜单文件，右键复制相对和绝对路径，核对剪贴板内容 | 可以取消关闭，保留草稿。回到项目，右键能复制相对路径和完整路径。 | Cancel to keep the draft. In a project, right-click to copy either the relative or the full path.             |
| 30:50.833–30:57.833 | 786–787 | 从草稿到文件夹 · 双击标题，Finder 定位文件；展示右键定位，关弹窗，保留设置开关                                                    | 双击文件名，文件夹就打开了。右键也能找到它。                     | Double-click the filename to reveal it. The context menu does that too.                                       |
| 30:57.833–31:05.833 | 788–790 | 两份文案先对照 · 从文件状态点对比，左选 original.txt，右键粘贴同事版，点对比。角标「读取副本」                                    | 左边选原稿，右边粘贴同事的文案。这里改的是副本，原文件还在。     | Load the original on the left and paste the new draft on the right. Edits here leave the file intact.         |
| 31:05.833–31:14.833 | 791–793 | 三张菜单一起看 · 拍图标和后缀，点编辑加一栏，粘贴「免费续一杯」。点对比，关中栏高亮。后两栏多「会员」和「一」。停三秒             | 再加上我的。跟第一份比，同事改了谁能续，我改了能续几杯。         | Add my version. Against the first draft, my teammate changed who qualifies. I changed how many refills.       |
| 31:14.833–31:23.333 | 794–796 | 检查第三份 · 点编辑，在第三份内查找「免费」替换成「会员免费」，撤销再重做。点背景后三份仍在；再对比，复制草稿后主动关窗           | 两处都要留。会员，免费续一杯。点到窗外，三份文案还在。           | Keep both: members get one free refill. Click outside and all three drafts stay put.                          |
| 31:23.333–31:31.333 | 797–799 | 只读演示配置 · Git 配置中点忽略文件名前的眼睛，只看不改；切换至关于页演示设置路径和 error.log 两个入口，点击日志后关闭            | 配置文件和错误日志都能从眼睛图标打开。查问题时，我先看日志。     | The eye opens configuration files and logs. I’ll check the log first.                                         |
| 31:31.333–31:37.700 | 800     | 选择本地配色 · 外观的配色列表，到浅深色选择                                                                                       | 喜欢浅色还是深色？二十一套配色，选一套看得舒服的。               | Light or dark? Pick from twenty-one color schemes and find one that feels right.                              |
| 31:37.700–31:43.800 | 801–805 | 配色与字号 · 浅深色与字号                                                                                                         | 天黑了，换个配色。界面和代码的字号可以分开调。                   | It's getting dark. Choose a palette and size the UI and code separately.                                      |
| 31:43.800–31:48.866 | 806–807 | 两套语言设置 · 通用设置语言与 Git 配置语言                                                                                        | 界面可以换语言。Git 操作区也能单独设置。                         | The app and the Git workspace can use different languages.                                                    |
| 31:48.866–31:56.566 | 808–811 | 启用 AI 后的小美 · 悬停小美，打开聊天面板，双击后在已导入的仓库刷新                                                               | 底下这个小家伙叫小美。点它可以打开对话，双击还能刷新项目。       | Meet MeiMei at the bottom. Click to chat, or double-click to refresh your project.                            |
| 31:56.566–32:03.700 | 812–814 | 自定义提示词 · 自定义提示词、生成提交说明                                                                                         | 也给助手留张便条。写提交说明时，先讲用户能看到的变化。           | I’ll leave my agent a note. Start each commit message with what users will notice.                            |
| 32:03.700–32:10.000 | 815–816 | 导出配置 · 偏好迁移范围                                                                                                           | 换电脑可以导出配置。已存凭据和私钥文件不会跟过去。               | Export your settings for a new machine. Saved credentials and private keys stay behind.                       |
| 32:10.000–32:17.366 | 817     | 偏好迁移范围 · 配置导出和导入范围，同一系统限制                                                                                   | 偏好可以导入新机器。同系统还能带上脚本，项目路径留在原机。       | Import your preferences on the new machine. Scripts need the same operating system. Project paths stay local. |
| 32:17.366–32:24.033 | 818–820 | 独立窗口 · 标签和分组移动到新窗口                                                                                                 | 最后整理一下。两个项目要并排看，就把一个放到新窗口。             | Time to tidy up. For a side-by-side view, open a project in a new window.                                     |
| 32:24.033–32:30.200 | 821–823 | 切到哪个，查看哪个 · 从运营工具切回门店系统，再点 Brew，展示按需读取的入口                                                        | 十个项目一起开，内存里也不用存十份完整的历史。                   | Ten projects open. We don’t need to keep ten full commit histories in memory.                                 |
| 32:30.200–32:36.600 | 824–826 | 设置 · 仅在 macOS 或 Windows 拍摄；关于 · 实际设置面板和版本行                                                                    | 更新在哪儿？点右上角设置，再选关于，就能看到当前版本。           | To check your version, open Settings in the top right, then choose About.                                     |
| 32:36.600–32:43.366 | 827–828 | 自动检查和下载 · 仅在 macOS 或 Windows 拍摄；关于页两个更新开关，演示关闭自动下载                                                 | 默认启动时检查并自动下载。想手动下载，在这里把它关掉。           | By default the app checks and downloads on launch. Turn this off to download manually.                        |
| 32:43.366–32:50.933 | 829–831 | 手动检查更新 · 仅在 macOS 或 Windows 拍摄；模拟离线更新源，从检查中到已是最新版本，恢复原设置                                     | 随时可以点检查更新。新版本验签后，由你确认安装并重启。           | Check for updates anytime. Once the download is verified, you confirm installation and restart.               |
| 32:50.933–32:57.933 | 832–833 | Linux 手动更新 · Mac/Windows 展示验签后确认安装；再从官网或同版本发布页下载新 AppImage/DEB，核对校验值                            | Mac 和 Windows 验签后确认安装。Linux 手动下载新包。              | Confirm signed updates on Mac and Windows. Download a new package for Linux.                                  |
| 32:57.933–33:04.533 | 834–836 | 跨来源找分支 · 底栏查找分支                                                                                                       | 燕麦奶分支在哪？在底栏输入几个字母，本地、远端一起找。           | Where’s the oat milk branch? Type “oat” below to find local and remote matches.                               |
| 33:04.533–33:10.066 | 837–840 | 分支快捷操作 · 分支菜单的检出、重命名和删除                                                                                       | 右键可以切换、改名，或删除。先核对分支名。                       | Right-click to switch, rename or delete. Double-check the branch name first.                                  |
| 33:10.066–33:15.733 | 841–843 | Mac 快速查看 · 文件菜单、macOS 快速查看                                                                                           | 收银日志先不提交。在 Mac 上，右键可以快速查看。                  | This register log belongs on my machine. Quick Look is in the menu on Mac.                                    |
| 33:15.733–33:21.700 | 844–846 | 忽略与丢弃 · 丢弃、删除与添加到 .gitignore                                                                                        | 丢弃会丢掉修改。这里选忽略，让日志留在原处。                     | Discard would lose changes. I’ll ignore the log so the file stays where it is.                                |
| 33:21.700–33:26.533 | 847–848 | 只留下忽略规则 · 新增 /register.log 和文件列表                                                                                    | 看，日志还在。变化的只是忽略规则。                               | The log is still there. Git just sees a new rule in the ignore file.                                          |
| 33:26.533–33:31.900 | 849–851 | 五次并发点击 · 同一个 04-Counter 在 main 分支复测，实际通过                                                                       | 再跑最后一次。五个请求，一起上。                                 | One last run before we close. Five taps at once.                                                              |
| 33:31.900–33:36.600 | 852     | 一张小票 · 根据实际通过的并发测试结果，只打印一张小票                                                                             | 一张小票。好，今天就续到这儿！                                   | One ticket. That’s enough refills for today.                                                                  |
| 33:36.600–33:44.166 | 853     | 两次点击，一个好问题 · 把开头的分支和最后的并发结果并置，落在五个请求一张小票                                                     | 切分支，我点两下。五个请求撞在一起会怎样？这句，值得问 AI。      | I can switch branches in two clicks. What happens when five requests hit at once? That’s worth asking AI.     |
| 33:44.166–33:51.133 | 854     | 哪一行？ · 品牌尾卡与项目链接                                                                                                     | 我是米娅。下次谁再说只加一个字，我先问，哪一行？                 | I'm Mia. Next time someone says “one tiny change,” I'll ask, “Which line?”                                    |
| 33:51.133–33:58.600 | 855     | 你平时怎么用 Git？ · 征集使用习惯。给出官网与源码地址，邀请反馈                                                                   | 你平时怎么用 Git？命令行、编辑器、图形客户端，还是先问助手？     | How do you use Git? The terminal, your editor, a Git app, or do you ask AI first?                             |

### 33:58　官网与源码仓库 / Website and source

| 时段                | 镜头 | 画面与动作                                                                            | 中文                                           | English                                                         |
| ------------------- | ---- | ------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| 33:58.600–34:05.800 | 856  | 官网与源码仓库 · 官网三平台下载卡片，Linux 两包与独立校验值，五秒海报沿用两个文字链接 | 官网下载三平台安装包，Linux 两种格式都在这里。 | Download for all three platforms, with both Linux formats here. |

片尾 34:05.800 至 34:10.800　静态海报展示官网和源码仓库地址，共 150 帧。

### 教学版逐镜操作

| 镜号 | 起点      | 画面                     | 操作                               |
| ---- | --------- | ------------------------ | ---------------------------------- |
| 1    | 00:00.000 | 认识 GitGT               | 图解                               |
| 2    | 00:06.633 | 看历史，挑选要提交的行   | 停留                               |
| 3    | 00:08.966 | 看历史，挑选要提交的行   | 停留                               |
| 4    | 00:10.333 | 看历史，挑选要提交的行   | 点击                               |
| 5    | 00:12.233 | 看历史，挑选要提交的行   | 点击                               |
| 6    | 00:13.700 | 三种桌面入口             | 图解                               |
| 7    | 00:21.166 | 官网下载                 | 停留                               |
| 8    | 00:27.966 | 选择安装包               | 停留                               |
| 9    | 00:35.166 | 检查系统 Git             | 图解                               |
| 10   | 00:43.166 | 安装系统 Git             | 图解                               |
| 11   | 00:50.633 | 在 Windows 安装 GitGT    | 图解                               |
| 12   | 00:56.900 | 两条获取路线             | 官网标出正式安装包                 |
| 13   | 01:00.900 | 同版本 DEB               | 指向官网 DEB 与用途说明            |
| 14   | 01:04.900 | 先看环境                 | 核对架构、Git 和桌面依赖           |
| 15   | 01:09.133 | 先看环境                 | 停在系统依赖清单                   |
| 16   | 01:13.400 | 本机打包                 | 放大本机命令，不读参数             |
| 17   | 01:17.900 | 按需自行打包             | 指向 deb 和 appimage 输出目录      |
| 18   | 01:22.400 | 独立构建                 | 选分支并核对权限                   |
| 19   | 01:25.566 | 独立构建                 | 演示手动触发（有权限时）           |
| 20   | 01:28.733 | 独立构建                 | 核对提交，查看产物清单             |
| 21   | 01:31.900 | 选一种安装               | 核对两行 SHA-256                   |
| 22   | 01:35.233 | 选一种安装               | 选择安装格式                       |
| 23   | 01:38.566 | 选一种安装               | 按验收情况展示实拍或示意           |
| 24   | 01:41.900 | 更新渠道                 | 标出各自的更新方式                 |
| 25   | 01:45.900 | 更新渠道                 | 转回 Mac 桌面                      |
| 26   | 01:49.900 | 在 Mac 安装 GitGT        | 图解                               |
| 27   | 01:56.333 | 首次打开                 | 图解                               |
| 28   | 02:05.066 | 核对来源与校验值         | 停留                               |
| 29   | 02:13.500 | 核对 SHA-256             | 图解                               |
| 30   | 02:21.900 | 哪些情况要停止           | 图解                               |
| 31   | 02:30.366 | 苹果菜单与系统设置       | 图解                               |
| 32   | 02:37.533 | 隐私与安全性             | 图解                               |
| 33   | 02:44.166 | 只确认打开 GitGT         | 图解                               |
| 34   | 02:51.733 | 项目目录权限             | 图解                               |
| 35   | 02:59.700 | 管理文件夹授权           | 图解                               |
| 36   | 03:07.400 | 从点击到提交             | 图解                               |
| 37   | 03:15.733 | 软件架构                 | 图解                               |
| 38   | 03:22.866 | 按需加载                 | 图解                               |
| 39   | 03:30.033 | Rust 与系统 Git          | 图解                               |
| 40   | 03:37.200 | 还需要图形界面吗？       | 图解                               |
| 41   | 03:42.066 | 提示词还没打完           | 悬停                               |
| 42   | 03:43.366 | 提示词还没打完           | 点击                               |
| 43   | 03:44.566 | 提示词还没打完           | 输入                               |
| 44   | 03:45.433 | 提示词还没打完           | 输入                               |
| 45   | 03:46.333 | 提示词还没打完           | 输入                               |
| 46   | 03:47.200 | 提示词还没打完           | 输入                               |
| 47   | 03:48.066 | 提示词还没打完           | 输入                               |
| 48   | 03:49.766 | 双击切换本地分支         | 停留                               |
| 49   | 03:50.866 | 双击切换本地分支         | 悬停                               |
| 50   | 03:51.666 | 双击切换本地分支         | 点击                               |
| 51   | 03:53.066 | 双击切换本地分支         | 停留                               |
| 52   | 03:54.933 | 留个问题                 | 图解                               |
| 53   | 04:00.500 | 周五傍晚                 | 图解                               |
| 54   | 04:05.566 | 多了一个字               | 图解                               |
| 55   | 04:09.400 | 一单三张                 | 图解                               |
| 56   | 04:14.433 | 第 42 号订单             | 图解                               |
| 57   | 04:18.900 | 咖啡店练习项目           | 图解                               |
| 58   | 04:24.633 | 先看版本说明             | 图解                               |
| 59   | 04:30.733 | 这节课怎么用             | 图解                               |
| 60   | 04:38.166 | 过场                     | 图解                               |
| 61   | 04:40.433 | 点单系统                 | 停留                               |
| 62   | 04:44.866 | 欢迎页                   | 悬停                               |
| 63   | 04:46.600 | 欢迎页                   | 悬停                               |
| 64   | 04:48.333 | 欢迎页                   | 悬停                               |
| 65   | 04:50.066 | 打开已有仓库             | 悬停                               |
| 66   | 04:51.333 | 打开已有仓库             | 悬停                               |
| 67   | 04:53.533 | 打开已有仓库             | 停留                               |
| 68   | 04:55.733 | 把仓库拖进来             | 拖入未登记的仓库根目录             |
| 69   | 04:59.233 | 把仓库拖进来             | 停在默认分组                       |
| 70   | 05:02.733 | 新建空仓库               | 停留                               |
| 71   | 05:04.300 | 新建空仓库               | 悬停                               |
| 72   | 05:06.600 | 新建空仓库               | 停留                               |
| 73   | 05:09.333 | 从地址克隆               | 停留                               |
| 74   | 05:10.566 | 从地址克隆               | 停留                               |
| 75   | 05:12.000 | 从地址克隆               | 输入                               |
| 76   | 05:13.933 | 从地址克隆               | 点击                               |
| 77   | 05:15.400 | 目录、分支和子模块       | 点击                               |
| 78   | 05:16.666 | 目录、分支和子模块       | 输入                               |
| 79   | 05:18.266 | 目录、分支和子模块       | 悬停                               |
| 80   | 05:19.600 | 目录、分支和子模块       | 悬停                               |
| 81   | 05:20.666 | 目录、分支和子模块       | 停留                               |
| 82   | 05:22.200 | 批量导入                 | 悬停                               |
| 83   | 05:22.833 | 批量导入                 | 点击                               |
| 84   | 05:24.433 | 批量导入                 | 点击                               |
| 85   | 05:25.366 | 批量导入                 | 点击                               |
| 86   | 05:26.433 | 批量导入                 | 点击                               |
| 87   | 05:27.766 | 分组与置顶               | 停留                               |
| 88   | 05:28.666 | 分组与置顶               | 停留                               |
| 89   | 05:29.733 | 分组与置顶               | 右键                               |
| 90   | 05:31.366 | 分组与置顶               | 点击                               |
| 91   | 05:32.733 | 分组与置顶               | 点击                               |
| 92   | 05:33.900 | 两排标签，十个仓库       | 停留                               |
| 93   | 05:35.400 | 两排标签，十个仓库       | 点击                               |
| 94   | 05:36.600 | 两排标签，十个仓库       | 悬停                               |
| 95   | 05:37.666 | 两排标签，十个仓库       | 点击                               |
| 96   | 05:39.133 | 两排标签，十个仓库       | 点击                               |
| 97   | 05:40.533 | 拖动排序与分窗           | 停留                               |
| 98   | 05:44.433 | 拖动排序与分窗           | 停留                               |
| 99   | 05:47.933 | 快速切换                 | 悬停                               |
| 100  | 05:48.900 | 快速切换                 | 停留                               |
| 101  | 05:50.866 | 快速切换                 | 输入                               |
| 102  | 05:52.966 | 认识工作区               | 停留                               |
| 103  | 05:54.200 | 认识工作区               | 停留                               |
| 104  | 05:55.600 | 认识工作区               | 停留                               |
| 105  | 05:56.933 | 认识工作区               | 停留                               |
| 106  | 05:58.433 | 提交图                   | 停留                               |
| 107  | 06:00.966 | 提交图                   | 悬停                               |
| 108  | 06:04.100 | 长列表按需显示           | 停留                               |
| 109  | 06:11.500 | 从提交到差异             | 停留                               |
| 110  | 06:12.866 | 从提交到差异             | 点击                               |
| 111  | 06:15.000 | 从提交到差异             | 悬停                               |
| 112  | 06:18.166 | 预览标题                 | 放大提交图标题编码和换行           |
| 113  | 06:22.166 | 预览标题                 | 匹配切工作区相同文件               |
| 114  | 06:26.166 | 给预览上色               | 在预览设置显示按钮                 |
| 115  | 06:29.000 | 给预览上色               | 回历史点亮高亮                     |
| 116  | 06:31.833 | 给预览上色               | 切换文件核对初始状态               |
| 117  | 06:34.666 | 来源、密度与时间         | 停留                               |
| 118  | 06:36.000 | 来源、密度与时间         | 点击                               |
| 119  | 06:36.866 | 来源、密度与时间         | 点击                               |
| 120  | 06:38.133 | 来源、密度与时间         | 点击                               |
| 121  | 06:38.933 | 来源、密度与时间         | 点击                               |
| 122  | 06:40.266 | 来源、密度与时间         | 点击                               |
| 123  | 06:41.300 | 锁住筛选                 | 悬停                               |
| 124  | 06:42.033 | 锁住筛选                 | 点击                               |
| 125  | 06:43.700 | 锁住筛选                 | 点击                               |
| 126  | 06:45.133 | 锁住筛选                 | 点击                               |
| 127  | 06:45.833 | 加载与筛选               | 停留                               |
| 128  | 06:49.200 | 加载与筛选               | 停留                               |
| 129  | 06:52.533 | 普通搜索                 | 停留                               |
| 130  | 06:59.433 | 搜索代码改动             | 悬停                               |
| 131  | 07:00.266 | 搜索代码改动             | 点击                               |
| 132  | 07:02.333 | 搜索代码改动             | 点击                               |
| 133  | 07:04.100 | 回车搜索 · 正则          | 输入                               |
| 134  | 07:05.000 | 回车搜索 · 正则          | Enter                              |
| 135  | 07:06.633 | 回车搜索 · 正则          | 点击                               |
| 136  | 07:07.833 | 回车搜索 · 正则          | 悬停                               |
| 137  | 07:09.166 | 每批 10 条 · Esc 停止    | Enter                              |
| 138  | 07:11.800 | 每批 10 条 · Esc 停止    | 停留                               |
| 139  | 07:14.700 | 查看结果与定位           | 悬停                               |
| 140  | 07:16.733 | 查看结果与定位           | 停留                               |
| 141  | 07:18.700 | 查看结果与定位           | 停留                               |
| 142  | 07:21.200 | 追踪重命名               | 停留                               |
| 143  | 07:22.066 | 追踪重命名               | 右键                               |
| 144  | 07:23.833 | 追踪重命名               | 停留                               |
| 145  | 07:25.100 | 追踪重命名               | 点击                               |
| 146  | 07:26.300 | 从文件缩小到一行         | 右键旧版判断行                     |
| 147  | 07:28.966 | 从文件缩小到一行         | 从文件历史移至行历史               |
| 148  | 07:31.633 | 从文件缩小到一行         | 打开行历史                         |
| 149  | 07:34.300 | 先看补丁                 | 切换左栏提交                       |
| 150  | 07:37.133 | 先看补丁                 | 指向右栏变化                       |
| 151  | 07:39.966 | 先看补丁                 | 关闭并回到代码                     |
| 152  | 07:42.800 | 逐行归属                 | 停留                               |
| 153  | 07:44.133 | 逐行归属                 | 点击                               |
| 154  | 07:45.500 | 逐行归属                 | 悬停                               |
| 155  | 07:46.633 | 作者揭晓                 | 悬停                               |
| 156  | 07:48.866 | 过场                     | 图解                               |
| 157  | 07:51.133 | 新建修复分支             | 悬停                               |
| 158  | 07:51.866 | 新建修复分支             | 停留                               |
| 159  | 07:53.166 | 新建修复分支             | 输入                               |
| 160  | 07:54.900 | 新建修复分支             | 悬停                               |
| 161  | 07:55.700 | 新建修复分支             | 停留                               |
| 162  | 07:57.066 | 先选编辑方式             | 悬停问号，开启编辑器               |
| 163  | 08:01.066 | 先选编辑方式             | 打开并展示编辑文件                 |
| 164  | 08:05.066 | 编辑项目文件             | 从空状态进入编辑项目文件           |
| 165  | 08:07.733 | 编辑项目文件             | 选取菜单文件                       |
| 166  | 08:10.400 | 编辑项目文件             | 框出标题后查找与左下角编码         |
| 167  | 08:13.066 | 追溯当前草稿             | 打开行历史                         |
| 168  | 08:15.733 | 追溯当前草稿             | 切文件历史                         |
| 169  | 08:18.400 | 追溯当前草稿             | 关闭后返回草稿                     |
| 170  | 08:21.066 | 改一字，保留原样         | 插入「一」                         |
| 171  | 08:23.733 | 改一字，保留原样         | 切换左下角高亮                     |
| 172  | 08:26.400 | 改一字，保留原样         | 保存并关闭                         |
| 173  | 08:29.066 | 工作区与暂存区           | 图解                               |
| 174  | 08:36.166 | 上下两个区               | 按住 ⌘ 多选两行                    |
| 175  | 08:38.533 | 上下两个区               | 首行起拖，Esc 后重拖               |
| 176  | 08:40.200 | 上下两个区               | 多选后再拖回下方                   |
| 177  | 08:41.833 | 双击前先看设置           | 双击工作区文本                     |
| 178  | 08:44.666 | 双击前先看设置           | 对照旧的双击行为                   |
| 179  | 08:47.500 | 双击前先看设置           | 还原开启状态                       |
| 180  | 08:50.333 | 历史文件与磁盘文件       | 圈出历史里的旧文案                 |
| 181  | 08:53.166 | 历史文件与磁盘文件       | 右键点打开编辑                     |
| 182  | 08:56.000 | 历史文件与磁盘文件       | 核对当前内容并关闭                 |
| 183  | 08:58.833 | 从文件状态定位           | 从文件列表指定行号                 |
| 184  | 09:01.666 | 从文件状态定位           | 右键预览中的实际行                 |
| 185  | 09:04.500 | 从文件状态定位           | 从该行打开文件历史                 |
| 186  | 09:07.333 | 树形与筛选               | 点击                               |
| 187  | 09:08.600 | 树形与筛选               | 点击                               |
| 188  | 09:09.666 | 树形与筛选               | 悬停                               |
| 189  | 09:10.500 | 树形与筛选               | 输入                               |
| 190  | 09:12.000 | 按变更类型分组           | 停留                               |
| 191  | 09:13.300 | 按变更类型分组           | 点击                               |
| 192  | 09:15.233 | 按变更类型分组           | 点击                               |
| 193  | 09:18.133 | 加号暂存整组             | 停留                               |
| 194  | 09:19.500 | 加号暂存整组             | 悬停                               |
| 195  | 09:21.166 | 加号暂存整组             | 点击                               |
| 196  | 09:22.900 | 加号暂存整组             | 点击                               |
| 197  | 09:24.266 | 加号暂存整组             | 点击                               |
| 198  | 09:25.800 | 选中整组或取消暂存       | 悬停                               |
| 199  | 09:27.600 | 选中整组或取消暂存       | 点击                               |
| 200  | 09:29.033 | 选中整组或取消暂存       | 右键                               |
| 201  | 09:30.866 | 选中整组或取消暂存       | 悬停                               |
| 202  | 09:32.733 | 选中整组或取消暂存       | 点击                               |
| 203  | 09:34.500 | 删除或恢复前先确认       | 悬停                               |
| 204  | 09:36.833 | 删除或恢复前先确认       | 悬停                               |
| 205  | 09:38.800 | 删除或恢复前先确认       | 停留                               |
| 206  | 09:41.166 | 删除或恢复前先确认       | 点击                               |
| 207  | 09:42.566 | 预览批量操作             | 停留                               |
| 208  | 09:44.166 | 预览批量操作             | 悬停                               |
| 209  | 09:46.700 | 预览批量操作             | 悬停                               |
| 210  | 09:48.600 | 只处理筛选结果           | 停留                               |
| 211  | 09:52.133 | 只处理筛选结果           | 停留                               |
| 212  | 09:55.100 | 丢弃前确认               | 悬停                               |
| 213  | 09:57.300 | 丢弃前确认               | 停留                               |
| 214  | 09:59.800 | 丢弃前确认               | 停留                               |
| 215  | 10:01.200 | 丢弃前确认               | 停留                               |
| 216  | 10:02.766 | 按类型暂存与撤回         | 停留                               |
| 217  | 10:04.300 | 按类型暂存与撤回         | 点击                               |
| 218  | 10:05.900 | 按类型暂存与撤回         | 点击                               |
| 219  | 10:07.633 | 按类型暂存与撤回         | 点击                               |
| 220  | 10:09.300 | 分组按钮只处理筛选结果   | 停留                               |
| 221  | 10:11.233 | 分组按钮只处理筛选结果   | 悬停                               |
| 222  | 10:12.966 | 分组按钮只处理筛选结果   | 点击                               |
| 223  | 10:14.466 | 分组按钮只处理筛选结果   | 停留                               |
| 224  | 10:16.500 | 拦住第二杯               | 点击                               |
| 225  | 10:19.733 | 拦住第二杯               | 悬停                               |
| 226  | 10:22.500 | 预览上限                 | 停留                               |
| 227  | 10:24.300 | 预览上限                 | 点击                               |
| 228  | 10:28.366 | 并排对比 · 忽略空白      | 停留                               |
| 229  | 10:29.766 | 并排对比 · 忽略空白      | 点击                               |
| 230  | 10:31.466 | 并排对比 · 忽略空白      | 悬停                               |
| 231  | 10:32.833 | 并排对比 · 忽略空白      | 点击                               |
| 232  | 10:34.066 | 一个字的差异             | 点开词级差异                       |
| 233  | 10:38.066 | 一个字的差异             | 定位增补文字                       |
| 234  | 10:42.066 | 长行换个方向             | 停在左右箭头                       |
| 235  | 10:44.900 | 长行换个方向             | 切上下并核对图标                   |
| 236  | 10:47.733 | 长行换个方向             | 恢复并排                           |
| 237  | 10:50.566 | 只在一边出现的代码       | 框出新增行对侧空白                 |
| 238  | 10:53.400 | 只在一边出现的代码       | 切到流式对比看色带                 |
| 239  | 10:56.233 | 只在一边出现的代码       | 切回合并差异                       |
| 240  | 10:59.066 | 修改分开交               | 悬停                               |
| 241  | 11:01.533 | 修改分开交               | 悬停                               |
| 242  | 11:03.800 | 按行与按块暂存           | 点击                               |
| 243  | 11:05.066 | 按行与按块暂存           | 点击                               |
| 244  | 11:06.800 | 按行与按块暂存           | 悬停                               |
| 245  | 11:08.266 | 按行与按块暂存           | 点击                               |
| 246  | 11:09.500 | 同一个文件，两种状态     | 停留                               |
| 247  | 11:11.933 | 同一个文件，两种状态     | 悬停                               |
| 248  | 11:13.966 | 同一个文件，两种状态     | 悬停                               |
| 249  | 11:16.000 | 暂存与取消暂存           | 悬停                               |
| 250  | 11:16.933 | 暂存与取消暂存           | 点击                               |
| 251  | 11:18.666 | 暂存与取消暂存           | 点击                               |
| 252  | 11:20.400 | 暂存与取消暂存           | 点击                               |
| 253  | 11:21.933 | 全局提交作者             | 悬停                               |
| 254  | 11:23.200 | 全局提交作者             | 停留                               |
| 255  | 11:24.433 | 全局提交作者             | 点击                               |
| 256  | 11:25.933 | 全局提交作者             | 点击                               |
| 257  | 11:28.200 | 给项目单独设置           | 点击                               |
| 258  | 11:30.400 | 给项目单独设置           | 点击                               |
| 259  | 11:32.833 | 给项目单独设置           | 输入                               |
| 260  | 11:35.033 | 项目优先，全局兜底       | 输入                               |
| 261  | 11:38.033 | 项目优先，全局兜底       | 点击                               |
| 262  | 11:39.766 | 项目优先，全局兜底       | 停留                               |
| 263  | 11:42.033 | 按仓库设置身份           | 停留                               |
| 264  | 11:45.533 | 按仓库设置身份           | 点击                               |
| 265  | 11:48.700 | 署名、签名与登录         | 停留                               |
| 266  | 11:52.200 | 署名、签名与登录         | 停留                               |
| 267  | 11:55.133 | 临时提交作者             | 悬停                               |
| 268  | 11:56.833 | 临时提交作者             | 停留                               |
| 269  | 11:58.233 | 临时提交作者             | 悬停                               |
| 270  | 11:59.766 | 临时提交作者             | 点击                               |
| 271  | 12:01.533 | 临时身份只在当前标签生效 | 输入                               |
| 272  | 12:03.033 | 临时身份只在当前标签生效 | 输入                               |
| 273  | 12:05.500 | 临时身份只在当前标签生效 | 悬停                               |
| 274  | 12:06.833 | 临时身份只在当前标签生效 | 停留                               |
| 275  | 12:09.033 | 提交选项与历史           | 停留                               |
| 276  | 12:10.933 | 提交选项与历史           | 点击                               |
| 277  | 12:12.766 | 提交选项与历史           | 停留                               |
| 278  | 12:14.733 | 默认运行提交钩子         | 停留                               |
| 279  | 12:20.566 | 绕过提交钩子             | 悬停                               |
| 280  | 12:22.366 | 绕过提交钩子             | 点击                               |
| 281  | 12:24.533 | 绕过提交钩子             | 悬停                               |
| 282  | 12:26.966 | 只影响本次提交           | 停留                               |
| 283  | 12:29.433 | 只影响本次提交           | 停留                               |
| 284  | 12:32.166 | 只影响本次提交           | 停留                               |
| 285  | 12:34.633 | 恢复默认作者             | 停留                               |
| 286  | 12:36.066 | 恢复默认作者             | 点击                               |
| 287  | 12:37.866 | 恢复默认作者             | 悬停                               |
| 288  | 12:39.066 | 恢复默认作者             | 停留                               |
| 289  | 12:41.200 | 改写历史时的默认行为     | 停留                               |
| 290  | 12:44.833 | 改写历史时的默认行为     | 停留                               |
| 291  | 12:48.433 | 第一次推送               | 停留                               |
| 292  | 12:54.833 | 只交选中的修改           | 悬停                               |
| 293  | 12:55.933 | 只交选中的修改           | 停留                               |
| 294  | 12:58.033 | 只交选中的修改           | 悬停                               |
| 295  | 12:59.800 | 文件变成同名目录         | 停留                               |
| 296  | 13:06.533 | 补齐相关路径             | 悬停                               |
| 297  | 13:08.233 | 补齐相关路径             | 停留                               |
| 298  | 13:11.066 | 补齐相关路径             | 停留                               |
| 299  | 13:13.566 | 保留完整重命名           | 停留                               |
| 300  | 13:14.900 | 保留完整重命名           | 悬停                               |
| 301  | 13:16.766 | 保留完整重命名           | 点击                               |
| 302  | 13:19.600 | 过场                     | 图解                               |
| 303  | 13:21.866 | 收银台的呼叫             | 图解                               |
| 304  | 13:27.066 | 先贮藏起来               | 悬停                               |
| 305  | 13:27.933 | 先贮藏起来               | 停留                               |
| 306  | 13:29.500 | 先贮藏起来               | 输入                               |
| 307  | 13:31.300 | 先贮藏起来               | 悬停                               |
| 308  | 13:32.466 | 先贮藏起来               | 停留                               |
| 309  | 13:33.600 | 预览再应用               | 悬停                               |
| 310  | 13:34.400 | 预览再应用               | 停留                               |
| 311  | 13:35.933 | 预览再应用               | 点击                               |
| 312  | 13:37.233 | 预览再应用               | 悬停                               |
| 313  | 13:38.266 | 预览再应用               | 停留                               |
| 314  | 13:39.166 | 管理贮藏记录             | 停留                               |
| 315  | 13:41.633 | 管理贮藏记录             | 悬停                               |
| 316  | 13:45.200 | 并行处理                 | 停留                               |
| 317  | 13:46.766 | 并行处理                 | 悬停                               |
| 318  | 13:48.533 | 并行处理                 | 点击                               |
| 319  | 13:50.600 | 创建工作树               | 停留                               |
| 320  | 13:51.800 | 创建工作树               | 输入                               |
| 321  | 13:53.300 | 创建工作树               | 点击                               |
| 322  | 13:54.600 | 创建工作树               | 点击                               |
| 323  | 13:56.366 | 独立目录                 | 悬停                               |
| 324  | 13:57.633 | 独立目录                 | 停留                               |
| 325  | 14:00.500 | 切换工作树               | 停留                               |
| 326  | 14:02.133 | 切换工作树               | 悬停                               |
| 327  | 14:03.033 | 切换工作树               | 点击                               |
| 328  | 14:04.300 | 切换工作树               | 点击                               |
| 329  | 14:05.766 | 关标签，保留文件         | 悬停                               |
| 330  | 14:06.966 | 关标签，保留文件         | 点击                               |
| 331  | 14:08.300 | 关标签，保留文件         | 停留                               |
| 332  | 14:09.700 | 关标签，保留文件         | 悬停                               |
| 333  | 14:11.566 | 谁建的工作树？           | 停留                               |
| 334  | 14:13.033 | 谁建的工作树？           | 点击                               |
| 335  | 14:14.733 | 谁建的工作树？           | 悬停                               |
| 336  | 14:17.100 | 外部工作树也能打开       | 停留                               |
| 337  | 14:18.566 | 外部工作树也能打开       | 停留                               |
| 338  | 14:20.766 | 外部工作树也能打开       | 点击                               |
| 339  | 14:22.333 | 外部工作树也能打开       | 悬停                               |
| 340  | 14:24.266 | 管理外部工作树           | 停留                               |
| 341  | 14:25.833 | 管理外部工作树           | 停留                               |
| 342  | 14:27.733 | 管理外部工作树           | 右键                               |
| 343  | 14:29.800 | 管理外部工作树           | 悬停                               |
| 344  | 14:31.633 | 过场                     | 图解                               |
| 345  | 14:33.900 | 检查改写范围             | 停留                               |
| 346  | 14:39.433 | 三条开发日记             | 点击                               |
| 347  | 14:41.233 | 三条开发日记             | 点击                               |
| 348  | 14:42.966 | 三条开发日记             | 点击                               |
| 349  | 14:44.866 | 修改上次提交             | 停留                               |
| 350  | 14:45.700 | 修改上次提交             | 点击                               |
| 351  | 14:46.800 | 修改上次提交             | 悬停                               |
| 352  | 14:47.766 | 修改上次提交             | 点击                               |
| 353  | 14:49.200 | 修改上次提交             | 切镜                               |
| 354  | 14:50.600 | 修改上次提交             | 停留                               |
| 355  | 14:51.500 | 修改提交说明             | 停留                               |
| 356  | 14:52.566 | 修改提交说明             | 悬停                               |
| 357  | 14:55.300 | 修改提交说明             | 停留                               |
| 358  | 14:57.300 | 编辑与确认               | 点击                               |
| 359  | 14:58.333 | 编辑与确认               | 切镜                               |
| 360  | 14:59.900 | 编辑与确认               | 悬停                               |
| 361  | 15:01.033 | 编辑与确认               | 切镜                               |
| 362  | 15:02.500 | 编辑与确认               | 停留                               |
| 363  | 15:03.266 | 从最早一条开始           | 悬停                               |
| 364  | 15:05.400 | 从最早一条开始           | 悬停                               |
| 365  | 15:07.366 | 从最早一条开始           | 停留                               |
| 366  | 15:09.466 | 连续选择三条             | 悬停                               |
| 367  | 15:10.466 | 连续选择三条             | 点击                               |
| 368  | 15:11.866 | 连续选择三条             | Shift                              |
| 369  | 15:13.966 | 整理顺序与编辑           | 悬停                               |
| 370  | 15:16.100 | 整理顺序与编辑           | 悬停                               |
| 371  | 15:17.833 | 整理顺序与编辑           | 悬停                               |
| 372  | 15:20.000 | 与前一提交合并           | 悬停                               |
| 373  | 15:21.200 | 与前一提交合并           | 点击                               |
| 374  | 15:23.166 | 与前一提交合并           | 点击                               |
| 375  | 15:25.300 | 与前一提交合并           | 点击                               |
| 376  | 15:26.600 | 保留原始记录             | 悬停                               |
| 377  | 15:27.933 | 保留原始记录             | 停留                               |
| 378  | 15:32.166 | 写好一行标题             | 悬停                               |
| 379  | 15:32.933 | 写好一行标题             | 输入                               |
| 380  | 15:35.600 | 写好一行标题             | 悬停                               |
| 381  | 15:36.600 | 写好一行标题             | 点击                               |
| 382  | 15:37.466 | 只改未共享的历史         | 悬停                               |
| 383  | 15:39.266 | 只改未共享的历史         | 切镜                               |
| 384  | 15:44.266 | 三条变一条               | 切镜                               |
| 385  | 15:45.400 | 三条变一条               | 停留                               |
| 386  | 15:47.466 | 三条变一条               | 悬停                               |
| 387  | 15:50.066 | 找回旧提交               | 悬停                               |
| 388  | 15:51.666 | 找回旧提交               | 停留                               |
| 389  | 15:53.366 | 找回旧提交               | 点击                               |
| 390  | 15:55.466 | 恢复到新分支             | 停留                               |
| 391  | 15:56.566 | 恢复到新分支             | 悬停                               |
| 392  | 15:57.600 | 恢复到新分支             | 输入                               |
| 393  | 15:58.900 | 恢复到新分支             | 悬停                               |
| 394  | 15:59.900 | 恢复到新分支             | 停留                               |
| 395  | 16:01.266 | 只借一条改动             | 停留                               |
| 396  | 16:03.233 | 只借一条改动             | 点击                               |
| 397  | 16:05.200 | 只借一条改动             | 点击                               |
| 398  | 16:07.566 | 挑拣到当前分支           | 停留                               |
| 399  | 16:09.300 | 挑拣到当前分支           | 右键                               |
| 400  | 16:11.400 | 挑拣到当前分支           | 悬停                               |
| 401  | 16:13.900 | 保留来源编号             | 停留                               |
| 402  | 16:15.633 | 保留来源编号             | 悬停                               |
| 403  | 16:17.366 | 保留来源编号             | 悬停                               |
| 404  | 16:18.466 | 保留来源编号             | 停留                               |
| 405  | 16:20.666 | 回滚，保留历史           | 右键                               |
| 406  | 16:21.866 | 回滚，保留历史           | 悬停                               |
| 407  | 16:23.366 | 回滚，保留历史           | 停留                               |
| 408  | 16:25.100 | 回滚，保留历史           | 停留                               |
| 409  | 16:26.733 | 回滚，保留历史           | 停留                               |
| 410  | 16:28.466 | 先核对重置模式           | 停留                               |
| 411  | 16:30.200 | 先核对重置模式           | 点击                               |
| 412  | 16:32.066 | 先核对重置模式           | 悬停                               |
| 413  | 16:34.533 | 给分支换个起点           | 停留                               |
| 414  | 16:36.533 | 给分支换个起点           | 右键                               |
| 415  | 16:38.700 | 给分支换个起点           | 悬停                               |
| 416  | 16:41.066 | 确认基底和方向           | 停留                               |
| 417  | 16:44.033 | 确认基底和方向           | 悬停                               |
| 418  | 16:45.666 | 确认基底和方向           | 停留                               |
| 419  | 16:48.333 | 过场                     | 图解                               |
| 420  | 16:50.600 | 对比两端                 | 停留                               |
| 421  | 16:55.533 | 从分支或提交打开对比     | 悬停                               |
| 422  | 16:58.400 | 从分支或提交打开对比     | 停留                               |
| 423  | 17:02.100 | 同一套视图               | 打开分支对比模式菜单               |
| 424  | 17:05.600 | 同一套视图               | 匹配文件状态下拉位置               |
| 425  | 17:09.100 | 两端差异                 | 点击                               |
| 426  | 17:10.800 | 两端差异                 | 点击                               |
| 427  | 17:13.200 | 自共同起点审查           | 停留                               |
| 428  | 17:16.033 | 自共同起点审查           | 悬停                               |
| 429  | 17:17.866 | 自共同起点审查           | 点击                               |
| 430  | 17:20.100 | 交换对比方向             | 悬停                               |
| 431  | 17:21.833 | 交换对比方向             | 点击                               |
| 432  | 17:24.066 | 交换对比方向             | 点击                               |
| 433  | 17:26.166 | 含未跟踪文件             | 点击                               |
| 434  | 17:28.333 | 含未跟踪文件             | 点击                               |
| 435  | 17:31.433 | 两侧逐行归属             | 停留                               |
| 436  | 17:33.266 | 两侧逐行归属             | 点击                               |
| 437  | 17:35.166 | 两侧逐行归属             | 点击                               |
| 438  | 17:37.200 | 冲突预判                 | 悬停                               |
| 439  | 17:38.533 | 冲突预判                 | 停留                               |
| 440  | 17:40.200 | 冲突预判                 | 点击                               |
| 441  | 17:42.333 | 同一行，两种写法         | 切镜                               |
| 442  | 17:44.200 | 同一行，两种写法         | 停留                               |
| 443  | 17:48.333 | 三方对比                 | 开启三方对比                       |
| 444  | 17:51.333 | 三方对比                 | 圈出共同版本                       |
| 445  | 17:54.333 | 三方对比                 | 依次照亮双方改动                   |
| 446  | 17:57.333 | 回到解决区               | 从预览下移至解决区                 |
| 447  | 18:00.833 | 回到解决区               | 关闭开关保留冲突位置               |
| 448  | 18:04.333 | 定位剩余冲突             | 悬停                               |
| 449  | 18:06.733 | 定位剩余冲突             | 点击                               |
| 450  | 18:09.333 | 按块选择                 | 悬停                               |
| 451  | 18:12.266 | 按块选择                 | 点击                               |
| 452  | 18:15.566 | 完成或中止               | 停留                               |
| 453  | 18:16.800 | 完成或中止               | 悬停                               |
| 454  | 18:18.133 | 完成或中止               | 悬停                               |
| 455  | 18:19.433 | 完成或中止               | 停留                               |
| 456  | 18:21.033 | 过场                     | 图解                               |
| 457  | 18:23.300 | 两个远端                 | 悬停                               |
| 458  | 18:24.133 | 两个远端                 | 停留                               |
| 459  | 18:24.966 | 两个远端                 | 点击                               |
| 460  | 18:26.466 | 两个远端                 | 点击                               |
| 461  | 18:27.533 | 两个远端                 | 点击                               |
| 462  | 18:28.866 | 独立推拉地址             | 点击                               |
| 463  | 18:31.133 | 独立推拉地址             | 点击                               |
| 464  | 18:34.300 | 远端读取测试             | 指向右下角测试按钮                 |
| 465  | 18:37.300 | 远端读取测试             | 模拟成功与取消，按钮保持居右       |
| 466  | 18:40.300 | 按项目管理刷新           | 停留                               |
| 467  | 18:42.233 | 按项目管理刷新           | 悬停                               |
| 468  | 18:45.766 | 获取引用                 | 停留                               |
| 469  | 18:47.533 | 获取引用                 | 点击                               |
| 470  | 18:49.566 | 获取引用                 | 停留                               |
| 471  | 18:50.666 | 推送的方向               | 停留                               |
| 472  | 18:52.633 | 推送的方向               | 点击                               |
| 473  | 18:54.466 | 推送的方向               | 悬停                               |
| 474  | 18:57.000 | 建立或更换跟踪           | 悬停                               |
| 475  | 18:58.533 | 建立或更换跟踪           | 悬停                               |
| 476  | 18:59.466 | 建立或更换跟踪           | 停留                               |
| 477  | 19:00.466 | 建立或更换跟踪           | 悬停                               |
| 478  | 19:01.633 | 建立或更换跟踪           | 停留                               |
| 479  | 19:03.433 | 首次推送的目标           | 停留                               |
| 480  | 19:05.033 | 首次推送的目标           | 悬停                               |
| 481  | 19:07.066 | 首次推送的目标           | 点击                               |
| 482  | 19:09.800 | 成功后才建立跟踪         | 停留                               |
| 483  | 19:11.400 | 成功后才建立跟踪         | 悬停                               |
| 484  | 19:12.866 | 成功后才建立跟踪         | 停留                               |
| 485  | 19:14.466 | 成功后才建立跟踪         | 停留                               |
| 486  | 19:16.633 | 一次推多条分支           | 停留                               |
| 487  | 19:18.700 | 一次推多条分支           | 悬停                               |
| 488  | 19:21.866 | 个人分支改写以后         | 停留                               |
| 489  | 19:25.566 | 个人分支改写以后         | 停留                               |
| 490  | 19:29.266 | 强制推送前先核对         | 停留                               |
| 491  | 19:31.466 | 强制推送前先核对         | 悬停                               |
| 492  | 19:33.233 | 强制推送前先核对         | 点击                               |
| 493  | 19:35.066 | 强制推送前先核对         | 悬停                               |
| 494  | 19:36.733 | 租约保护                 | 停留                               |
| 495  | 19:39.666 | 租约保护                 | 悬停                               |
| 496  | 19:41.333 | 租约保护                 | 停留                               |
| 497  | 19:44.233 | 远端被别人更新了         | 停留                               |
| 498  | 19:45.566 | 远端被别人更新了         | 点击                               |
| 499  | 19:47.033 | 远端被别人更新了         | 停留                               |
| 500  | 19:49.200 | 远端被别人更新了         | 停留                               |
| 501  | 19:52.233 | 先获取，再复核           | 停留                               |
| 502  | 19:53.166 | 先获取，再复核           | 悬停                               |
| 503  | 19:54.266 | 先获取，再复核           | 停留                               |
| 504  | 19:55.500 | 先获取，再复核           | 停留                               |
| 505  | 19:56.600 | 先获取，再复核           | 悬停                               |
| 506  | 19:59.033 | 先看双方各自多了什么     | 停留                               |
| 507  | 20:00.900 | 先看双方各自多了什么     | 悬停                               |
| 508  | 20:03.233 | 先看双方各自多了什么     | 悬停                               |
| 509  | 20:05.700 | 选来源与合并方式         | 停留                               |
| 510  | 20:07.433 | 选来源与合并方式         | 点击                               |
| 511  | 20:09.233 | 选来源与合并方式         | 停留                               |
| 512  | 20:11.266 | 拉取，为什么多了一条？   | 图解                               |
| 513  | 20:17.666 | 先核对自己的默认值       | 停留                               |
| 514  | 20:20.966 | 先核对自己的默认值       | 停留                               |
| 515  | 20:23.966 | 分叉的两条提交           | 停留                               |
| 516  | 20:27.600 | 分叉的两条提交           | 悬停                               |
| 517  | 20:30.866 | 合并后自动提交           | 悬停                               |
| 518  | 20:32.200 | 合并后自动提交           | 停留                               |
| 519  | 20:33.933 | 合并后自动提交           | 悬停                               |
| 520  | 20:36.600 | 合并 · 保留两条路径      | 悬停                               |
| 521  | 20:38.733 | 合并 · 保留两条路径      | 悬停                               |
| 522  | 20:40.033 | 合并 · 保留两条路径      | 停留                               |
| 523  | 20:43.500 | 重来一次 · 同样的分叉    | 停留                               |
| 524  | 20:45.866 | 重来一次 · 同样的分叉    | 悬停                               |
| 525  | 20:47.666 | 重来一次 · 同样的分叉    | 停留                               |
| 526  | 20:49.533 | 使用变基代替合并         | 悬停                               |
| 527  | 20:51.200 | 使用变基代替合并         | 点击                               |
| 528  | 20:53.333 | 使用变基代替合并         | 悬停                               |
| 529  | 20:54.966 | 变基 · 本地提交接在后面  | 停留                               |
| 530  | 20:59.100 | 变基 · 本地提交接在后面  | 停留                               |
| 531  | 21:02.033 | 相同文件，不同历史       | 图解                               |
| 532  | 21:08.133 | 只有远端更新             | 停留                               |
| 533  | 21:09.666 | 只有远端更新             | 停留                               |
| 534  | 21:11.200 | 只有远端更新             | 悬停                               |
| 535  | 21:12.400 | 只有远端更新             | 停留                               |
| 536  | 21:14.366 | 即使能快进也创建提交     | 悬停                               |
| 537  | 21:16.000 | 即使能快进也创建提交     | 点击                               |
| 538  | 21:17.633 | 即使能快进也创建提交     | 悬停                               |
| 539  | 21:18.766 | 即使能快进也创建提交     | 停留                               |
| 540  | 21:20.933 | 快进与非快进             | 图解                               |
| 541  | 21:27.200 | 先看是否已经共享         | 图解                               |
| 542  | 21:35.433 | 创建本地标签             | 停留                               |
| 543  | 21:36.333 | 创建本地标签             | 输入                               |
| 544  | 21:37.433 | 创建本地标签             | 点击                               |
| 545  | 21:38.766 | 创建本地标签             | 点击                               |
| 546  | 21:40.033 | 创建本地标签             | 停留                               |
| 547  | 21:41.233 | 查找与推送标签           | 停留                               |
| 548  | 21:42.433 | 查找与推送标签           | 输入                               |
| 549  | 21:43.633 | 查找与推送标签           | 右键                               |
| 550  | 21:44.966 | 查找与推送标签           | 悬停                               |
| 551  | 21:46.200 | 查找与推送标签           | 悬停                               |
| 552  | 21:47.400 | 确认同步影响             | 悬停                               |
| 553  | 21:48.733 | 确认同步影响             | 停留                               |
| 554  | 21:50.466 | 确认同步影响             | 悬停                               |
| 555  | 21:52.633 | 确认同步影响             | 悬停                               |
| 556  | 21:53.900 | 导出指定提交             | 停留                               |
| 557  | 21:56.333 | 导出指定提交             | 悬停                               |
| 558  | 21:59.200 | 在左上角查看或取消       | 点击                               |
| 559  | 22:00.533 | 在左上角查看或取消       | 停留                               |
| 560  | 22:03.000 | 在左上角查看或取消       | 悬停                               |
| 561  | 22:04.633 | 在左上角查看或取消       | 停留                               |
| 562  | 22:06.633 | 快照里有什么             | 图解                               |
| 563  | 22:13.066 | 过场                     | 图解                               |
| 564  | 22:15.333 | 添加远程分组             | 悬停                               |
| 565  | 22:16.866 | 添加远程分组             | 悬停                               |
| 566  | 22:20.533 | 沿用已有账号             | 停留                               |
| 567  | 22:21.800 | 沿用已有账号             | 输入                               |
| 568  | 22:23.600 | 沿用已有账号             | 点击                               |
| 569  | 22:25.566 | 统一添加账号             | 点击添加账号并展示四个平台         |
| 570  | 22:29.866 | 分店自建 Gitea           | 在共用表单选择 Gitea               |
| 571  | 22:33.866 | 分店自建 Gitea           | 放大实例子路径                     |
| 572  | 22:37.866 | 先看远程改动             | 选择分店 PR                        |
| 573  | 22:40.533 | 先看远程改动             | 切换差异视图                       |
| 574  | 22:43.200 | 先看远程改动             | 切回 GitHub                        |
| 575  | 22:45.866 | 区分两种权限             | 停留                               |
| 576  | 22:48.433 | 区分两种权限             | 点击                               |
| 577  | 22:51.266 | 复用已存凭据             | 停留                               |
| 578  | 22:53.733 | 复用已存凭据             | 悬停                               |
| 579  | 22:55.533 | 复用已存凭据             | 停留                               |
| 580  | 22:57.133 | SSH 与密钥               | 停留                               |
| 581  | 22:59.333 | SSH 与密钥               | 停留                               |
| 582  | 23:02.466 | 确认 SSH 的作用范围      | 停留                               |
| 583  | 23:07.233 | 确认 SSH 的作用范围      | 停留                               |
| 584  | 23:09.866 | 获取令牌与测试           | 点击                               |
| 585  | 23:11.633 | 获取令牌与测试           | 悬停                               |
| 586  | 23:13.800 | 获取令牌与测试           | 点击                               |
| 587  | 23:15.766 | 平台权限                 | 停留                               |
| 588  | 23:23.166 | 个人、协作与组织         | 停留                               |
| 589  | 23:24.266 | 个人、协作与组织         | 点击                               |
| 590  | 23:25.666 | 个人、协作与组织         | 点击                               |
| 591  | 23:27.100 | 个人、协作与组织         | 点击                               |
| 592  | 23:28.766 | 选择并创建               | 输入                               |
| 593  | 23:29.800 | 选择并创建               | 点击                               |
| 594  | 23:30.766 | 选择并创建               | 点击                               |
| 595  | 23:32.033 | 选择并创建               | 悬停                               |
| 596  | 23:32.833 | 选择并创建               | 停留                               |
| 597  | 23:34.333 | 分组内快速切换           | 停留                               |
| 598  | 23:38.333 | 分组内快速切换           | 悬停                               |
| 599  | 23:41.133 | 重新显示标签             | 悬停                               |
| 600  | 23:42.133 | 重新显示标签             | 停留                               |
| 601  | 23:43.233 | 重新显示标签             | 停留                               |
| 602  | 23:43.933 | 重新显示标签             | 停留                               |
| 603  | 23:45.333 | 重新显示标签             | 点击                               |
| 604  | 23:46.733 | 重新显示标签             | 停留                               |
| 605  | 23:47.766 | 按需加载与同步           | 停留                               |
| 606  | 23:48.900 | 按需加载与同步           | 点击                               |
| 607  | 23:49.933 | 按需加载与同步           | 停留                               |
| 608  | 23:51.733 | 按需加载与同步           | 停留                               |
| 609  | 23:53.766 | 浏览与本地分离           | 停留                               |
| 610  | 24:00.466 | 所有分支 · 标签          | 停留                               |
| 611  | 24:01.933 | 所有分支 · 标签          | 点击                               |
| 612  | 24:03.233 | 所有分支 · 标签          | 点击                               |
| 613  | 24:04.433 | 所有分支 · 标签          | 停留                               |
| 614  | 24:06.333 | 复制提交信息             | 右键                               |
| 615  | 24:08.000 | 复制提交信息             | 停留                               |
| 616  | 24:10.266 | 复制提交信息             | 停留                               |
| 617  | 24:12.766 | 复制与逐行归属           | 悬停                               |
| 618  | 24:14.733 | 复制与逐行归属           | 停留                               |
| 619  | 24:16.600 | 复制与逐行归属           | 切镜                               |
| 620  | 24:19.166 | 翻页与导出               | 停留                               |
| 621  | 24:22.033 | 翻页与导出               | 停留                               |
| 622  | 24:25.933 | 只读讨论与上游           | 停留                               |
| 623  | 24:33.600 | 问题与评论               | 停留                               |
| 624  | 24:35.900 | 问题与评论               | 点击                               |
| 625  | 24:39.133 | 店员的证词               | 停留                               |
| 626  | 24:44.166 | 分支、标签与请求         | 停留                               |
| 627  | 24:46.033 | 分支、标签与请求         | 点击                               |
| 628  | 24:47.766 | 分支、标签与请求         | 点击                               |
| 629  | 24:49.866 | 核对合并请求             | 点击                               |
| 630  | 24:51.566 | 核对合并请求             | 悬停                               |
| 631  | 24:53.700 | 核对合并请求             | 悬停                               |
| 632  | 24:54.933 | 三种地址                 | 悬停                               |
| 633  | 25:01.900 | 打开已有副本             | 悬停                               |
| 634  | 25:03.933 | 打开已有副本             | 悬停                               |
| 635  | 25:06.100 | 打开已有副本             | 停留                               |
| 636  | 25:07.900 | 预填克隆地址             | 悬停                               |
| 637  | 25:09.300 | 预填克隆地址             | 停留                               |
| 638  | 25:11.100 | 预填克隆地址             | 输入                               |
| 639  | 25:12.666 | 过场                     | 图解                               |
| 640  | 25:14.933 | 找个搭档                 | 悬停                               |
| 641  | 25:16.500 | 找个搭档                 | 停留                               |
| 642  | 25:18.166 | 找个搭档                 | 点击                               |
| 643  | 25:20.500 | 选择本机助手             | 停留                               |
| 644  | 25:21.933 | 选择本机助手             | 点击                               |
| 645  | 25:23.633 | 选择本机助手             | 点击                               |
| 646  | 25:26.100 | 沿用自己的助手           | 图解                               |
| 647  | 25:34.233 | 检测与测试助手           | 停留                               |
| 648  | 25:36.400 | 检测与测试助手           | 停留                               |
| 649  | 25:37.800 | 检测与测试助手           | 点击                               |
| 650  | 25:39.100 | 检测与测试助手           | 停留                               |
| 651  | 25:41.066 | 按任务选模型             | 停留                               |
| 652  | 25:42.333 | 按任务选模型             | 点击                               |
| 653  | 25:43.366 | 按任务选模型             | 点击                               |
| 654  | 25:44.466 | 按任务选模型             | 点击                               |
| 655  | 25:45.433 | 按任务选模型             | 点击                               |
| 656  | 25:46.633 | 先确认数据如何处理       | 停留                               |
| 657  | 25:54.300 | 暂存后起草说明           | 停留                               |
| 658  | 25:55.533 | 暂存后起草说明           | 点击                               |
| 659  | 25:57.300 | 暂存后起草说明           | 停留                               |
| 660  | 25:59.800 | 采纳并编辑               | 停留                               |
| 661  | 26:00.866 | 采纳并编辑               | Tab                                |
| 662  | 26:02.400 | 采纳并编辑               | 输入                               |
| 663  | 26:04.466 | 从暂存判断发问           | 选中判断行                         |
| 664  | 26:06.433 | 从暂存判断发问           | 右键放大顶部 AI 入口               |
| 665  | 26:07.866 | 从暂存判断发问           | 选择助手动作                       |
| 666  | 26:09.466 | 从那一行发问             | 提交图右键同一行                   |
| 667  | 26:12.133 | 从那一行发问             | 框出置顶 AI 与两项历史             |
| 668  | 26:14.800 | 从那一行发问             | 回到草稿发问，接模拟答案           |
| 669  | 26:17.466 | 同时读到零               | 停留                               |
| 670  | 26:23.633 | 追问测试方法             | 停留                               |
| 671  | 26:25.000 | 追问测试方法             | 点击                               |
| 672  | 26:26.266 | 追问测试方法             | 停留                               |
| 673  | 26:28.100 | 追问测试方法             | 点击                               |
| 674  | 26:29.600 | 查看用量 · 压缩对话      | 停留                               |
| 675  | 26:31.133 | 查看用量 · 压缩对话      | 点击                               |
| 676  | 26:33.233 | 查看用量 · 压缩对话      | 悬停                               |
| 677  | 26:35.133 | 对话保留时间             | 停留                               |
| 678  | 26:37.600 | 对话保留时间             | 点击                               |
| 679  | 26:41.200 | 带着提交提问             | 悬停                               |
| 680  | 26:43.100 | 带着提交提问             | 停留                               |
| 681  | 26:45.500 | 带着提交提问             | 悬停                               |
| 682  | 26:47.833 | 工作树与写入确认         | 停留                               |
| 683  | 26:51.300 | 工作树与写入确认         | 点击                               |
| 684  | 26:54.966 | 操作助手 · 给出范围      | 悬停                               |
| 685  | 26:56.000 | 操作助手 · 给出范围      | 停留                               |
| 686  | 26:57.266 | 操作助手 · 给出范围      | 点击                               |
| 687  | 26:58.800 | 操作助手 · 给出范围      | 输入                               |
| 688  | 27:00.700 | 操作助手 · 给出范围      | 点击                               |
| 689  | 27:01.833 | 逐次确认写入             | 停留                               |
| 690  | 27:04.466 | 逐次确认写入             | 悬停                               |
| 691  | 27:06.366 | 逐次确认写入             | 停留                               |
| 692  | 27:08.766 | 核对结果                 | 停留                               |
| 693  | 27:12.166 | 核对结果                 | 停留                               |
| 694  | 27:14.666 | 04-Counter · 旧分支      | 停留                               |
| 695  | 27:18.866 | 04-Counter · 旧分支      | 停留                               |
| 696  | 27:21.933 | 练习只需要 Node.js       | 图解                               |
| 697  | 27:29.700 | 运行已保存的测试         | 悬停                               |
| 698  | 27:30.666 | 运行已保存的测试         | 点击                               |
| 699  | 27:31.800 | 运行已保存的测试         | 悬停                               |
| 700  | 27:32.666 | 运行已保存的测试         | 停留                               |
| 701  | 27:34.166 | 运行已保存的测试         | 停留                               |
| 702  | 27:35.900 | 修复前的测试             | 图解                               |
| 703  | 27:42.600 | 从失败输出找线索         | 停留                               |
| 704  | 27:44.533 | 从失败输出找线索         | 悬停                               |
| 705  | 27:46.133 | 从失败输出找线索         | 点击                               |
| 706  | 27:47.233 | 从失败输出找线索         | 停留                               |
| 707  | 27:49.466 | 切到修复版               | 停留                               |
| 708  | 27:51.866 | 切到修复版               | 悬停                               |
| 709  | 27:53.833 | 切到修复版               | 点击                               |
| 710  | 27:56.666 | 一次领取，一次打印       | 停留                               |
| 711  | 27:58.866 | 一次领取，一次打印       | 停留                               |
| 712  | 28:03.133 | 过场                     | 图解                               |
| 713  | 28:05.400 | 添加测试命令             | 停留                               |
| 714  | 28:06.700 | 添加测试命令             | 停留                               |
| 715  | 28:07.566 | 添加测试命令             | 点击                               |
| 716  | 28:08.600 | 添加测试命令             | 输入                               |
| 717  | 28:09.733 | 添加测试命令             | 输入                               |
| 718  | 28:11.166 | 让助手起草命令           | 停留                               |
| 719  | 28:12.266 | 让助手起草命令           | 悬停                               |
| 720  | 28:13.533 | 让助手起草命令           | 点击                               |
| 721  | 28:14.833 | 让助手起草命令           | 输入                               |
| 722  | 28:16.833 | 读完再运行               | 点击                               |
| 723  | 28:17.933 | 读完再运行               | 停留                               |
| 724  | 28:19.633 | 读完再运行               | 停留                               |
| 725  | 28:21.633 | 读完再运行               | 悬停                               |
| 726  | 28:23.033 | 保存与运行               | 停留                               |
| 727  | 28:24.433 | 保存与运行               | 悬停                               |
| 728  | 28:25.466 | 保存与运行               | 点击                               |
| 729  | 28:27.066 | 保存与运行               | 点击                               |
| 730  | 28:28.800 | 指定触发条件             | 停留                               |
| 731  | 28:30.000 | 指定触发条件             | 悬停                               |
| 732  | 28:31.333 | 指定触发条件             | 输入                               |
| 733  | 28:32.733 | 指定触发条件             | 点击                               |
| 734  | 28:34.366 | 命令历史                 | 悬停                               |
| 735  | 28:35.700 | 命令历史                 | 停留                               |
| 736  | 28:37.733 | 命令历史                 | 点击                               |
| 737  | 28:40.466 | 四个分支整理入口         | 四格依次标明三个右键菜单与分支弹窗 |
| 738  | 28:42.966 | 四个分支整理入口         | 匹配切到同一整理弹窗               |
| 739  | 28:45.466 | 切换合并基准             | 指向默认当前分支与亮色路径         |
| 740  | 28:48.466 | 切换合并基准             | 改选 origin/main 并显示上游数      |
| 741  | 28:51.466 | 筛选和混选删除           | 筛选后全选，保留行跳过             |
| 742  | 28:53.799 | 筛选和混选删除           | 展示普通删除 (2) 与强制删除 (3)    |
| 743  | 28:56.132 | 筛选和混选删除           | 远端默认关闭，展示两次确认后取消   |
| 744  | 28:58.466 | 锁定与清理工作树         | 指向亮色锁和禁用删除               |
| 745  | 29:00.799 | 锁定与清理工作树         | 创建 worktree 下打开清理预览       |
| 746  | 29:03.132 | 锁定与清理工作树         | 核对目录后取消，保留分支           |
| 747  | 29:05.466 | 丢弃前再核对             | 外部编辑示例文件                   |
| 748  | 29:07.966 | 丢弃前再核对             | 展示内容变化停止提示               |
| 749  | 29:10.466 | Git-flow 向导            | 悬停                               |
| 750  | 29:12.766 | Git-flow 向导            | 停留                               |
| 751  | 29:16.900 | 子模块与子树             | 停留                               |
| 752  | 29:17.966 | 子模块与子树             | 停留                               |
| 753  | 29:19.833 | 子模块与子树             | 停留                               |
| 754  | 29:20.933 | 子模块与子树             | 停留                               |
| 755  | 29:22.833 | 图片并排对比             | 停留                               |
| 756  | 29:24.566 | 图片并排对比             | 停留                               |
| 757  | 29:27.866 | 跟踪大文件               | 悬停                               |
| 758  | 29:29.300 | 跟踪大文件               | 停留                               |
| 759  | 29:31.100 | 跟踪大文件               | 输入                               |
| 760  | 29:32.933 | 项目快捷入口             | 悬停                               |
| 761  | 29:34.633 | 项目快捷入口             | 悬停                               |
| 762  | 29:36.333 | 项目快捷入口             | 悬停                               |
| 763  | 29:38.033 | 菜单栏快捷入口           | 停留                               |
| 764  | 29:44.833 | 左下角编辑工具           | 悬停贮藏后的对比图标               |
| 765  | 29:47.500 | 左下角编辑工具           | 打开文本对比并关闭                 |
| 766  | 29:50.166 | 左下角编辑工具           | 点编辑文件并取消系统选框           |
| 767  | 29:52.833 | 不开仓库也能使用         | 回欢迎页展示 Mac 菜单栏与 Dock     |
| 768  | 29:56.833 | 不开仓库也能使用         | 匹配切到文件菜单                   |
| 769  | 30:00.833 | 一份店外菜单             | 从设置选文件后取消                 |
| 770  | 30:03.500 | 一份店外菜单             | 拖入 kiosk.json                    |
| 771  | 30:06.166 | 一份店外菜单             | 核对内容和标题                     |
| 772  | 30:08.833 | 一长串 JSON              | 从标题查找切至左下角按钮           |
| 773  | 30:12.833 | 一长串 JSON              | 格式化，停在两条规则               |
| 774  | 30:16.833 | 一次改两个位置           | 选中首个 limit                     |
| 775  | 30:19.666 | 一次改两个位置           | 追加下一处光标                     |
| 776  | 30:22.500 | 一次改两个位置           | 改字段后撤销并重做                 |
| 777  | 30:25.333 | 给续杯次数设上限         | 搜索框展开正则替换                 |
| 778  | 30:28.333 | 给续杯次数设上限         | 全部替换并核对价格                 |
| 779  | 30:31.333 | 给续杯次数设上限         | 撤销整批替换                       |
| 780  | 30:34.333 | 草稿与保存               | 点击压缩后撤销                     |
| 781  | 30:37.000 | 草稿与保存               | 点格式化再保存                     |
| 782  | 30:39.666 | 草稿与保存               | 选压缩保存，重开核对               |
| 783  | 30:42.333 | 把路径说清楚             | 关闭时取消，保留草稿               |
| 784  | 30:45.166 | 把路径说清楚             | 不保存，重新打开 Brew              |
| 785  | 30:48.000 | 把路径说清楚             | 核对复制的两种路径                 |
| 786  | 30:50.833 | 从草稿到文件夹           | 双击标题并核对选中文件             |
| 787  | 30:54.333 | 从草稿到文件夹           | 右键定位后回到项目                 |
| 788  | 30:57.833 | 两份文案先对照           | 打开默认两栏                       |
| 789  | 31:00.500 | 两份文案先对照           | 选文件副本，右键粘贴第二份         |
| 790  | 31:03.166 | 两份文案先对照           | 点击两份对比                       |
| 791  | 31:05.833 | 三张菜单一起看           | 返回编辑，增加第三份               |
| 792  | 31:08.833 | 三张菜单一起看           | 对比后关中栏高亮                   |
| 793  | 31:11.833 | 三张菜单一起看           | 三份同屏，突出会员和数量           |
| 794  | 31:14.833 | 检查第三份               | 第三份内查找替换、撤销、重做       |
| 795  | 31:17.666 | 检查第三份               | 点背景后重新对比                   |
| 796  | 31:20.500 | 检查第三份               | 复制结果文案并关闭                 |
| 797  | 31:23.333 | 只读演示配置             | 用眼睛查看全局忽略文件             |
| 798  | 31:26.000 | 只读演示配置             | 在关于页指向两个入口               |
| 799  | 31:28.666 | 只读演示配置             | 查看示例错误后关闭                 |
| 800  | 31:31.333 | 选择本地配色             | 停留                               |
| 801  | 31:37.700 | 配色与字号               | 停留                               |
| 802  | 31:38.666 | 配色与字号               | 点击                               |
| 803  | 31:40.000 | 配色与字号               | 点击                               |
| 804  | 31:41.566 | 配色与字号               | 停留                               |
| 805  | 31:42.766 | 配色与字号               | 点击                               |
| 806  | 31:43.800 | 两套语言设置             | 停留                               |
| 807  | 31:46.500 | 两套语言设置             | 停留                               |
| 808  | 31:48.866 | 启用 AI 后的小美         | 停留                               |
| 809  | 31:51.266 | 启用 AI 后的小美         | 点击                               |
| 810  | 31:52.400 | 启用 AI 后的小美         | 停留                               |
| 811  | 31:54.533 | 启用 AI 后的小美         | 停留                               |
| 812  | 31:56.566 | 自定义提示词             | 停留                               |
| 813  | 31:58.266 | 自定义提示词             | 停留                               |
| 814  | 32:00.533 | 自定义提示词             | 输入                               |
| 815  | 32:03.700 | 导出配置                 | 停留                               |
| 816  | 32:06.000 | 导出配置                 | 悬停                               |
| 817  | 32:10.000 | 偏好迁移范围             | 停留                               |
| 818  | 32:17.366 | 独立窗口                 | 停留                               |
| 819  | 32:19.466 | 独立窗口                 | 悬停                               |
| 820  | 32:21.833 | 独立窗口                 | 悬停                               |
| 821  | 32:24.033 | 切到哪个，查看哪个       | 停留                               |
| 822  | 32:25.800 | 切到哪个，查看哪个       | 点击                               |
| 823  | 32:27.600 | 切到哪个，查看哪个       | 点击                               |
| 824  | 32:30.200 | 设置 · 关于              | 悬停                               |
| 825  | 32:31.700 | 设置 · 关于              | 悬停                               |
| 826  | 32:33.833 | 设置 · 关于              | 停留                               |
| 827  | 32:36.600 | 自动检查和下载           | 悬停                               |
| 828  | 32:39.800 | 自动检查和下载           | 点击                               |
| 829  | 32:43.366 | 手动检查更新             | 点击                               |
| 830  | 32:45.966 | 手动检查更新             | 停留                               |
| 831  | 32:48.933 | 手动检查更新             | 点击                               |
| 832  | 32:50.933 | Linux 手动更新           | 指向 Mac/Windows 验签后安装        |
| 833  | 32:54.433 | Linux 手动更新           | 官网取新 AppImage 或 DEB           |
| 834  | 32:57.933 | 跨来源找分支             | 悬停                               |
| 835  | 32:59.233 | 跨来源找分支             | 停留                               |
| 836  | 33:01.600 | 跨来源找分支             | 输入                               |
| 837  | 33:04.533 | 分支快捷操作             | 停留                               |
| 838  | 33:05.466 | 分支快捷操作             | 悬停                               |
| 839  | 33:07.000 | 分支快捷操作             | 悬停                               |
| 840  | 33:08.500 | 分支快捷操作             | 悬停                               |
| 841  | 33:10.066 | Mac 快速查看             | 悬停                               |
| 842  | 33:11.733 | Mac 快速查看             | 右键                               |
| 843  | 33:13.766 | Mac 快速查看             | 悬停                               |
| 844  | 33:15.733 | 忽略与丢弃               | 悬停                               |
| 845  | 33:17.766 | 忽略与丢弃               | 悬停                               |
| 846  | 33:19.300 | 忽略与丢弃               | 悬停                               |
| 847  | 33:21.700 | 只留下忽略规则           | 停留                               |
| 848  | 33:23.766 | 只留下忽略规则           | 悬停                               |
| 849  | 33:26.533 | 五次并发点击             | 悬停                               |
| 850  | 33:27.866 | 五次并发点击             | 点击                               |
| 851  | 33:29.366 | 五次并发点击             | 停留                               |
| 852  | 33:31.900 | 一张小票                 | 图解                               |
| 853  | 33:36.600 | 两次点击，一个好问题     | 图解                               |
| 854  | 33:44.166 | 哪一行？                 | 图解                               |
| 855  | 33:51.133 | 你平时怎么用 Git？       | 图解                               |
| 856  | 33:58.600 | 官网与源码仓库           | 图解                               |
| 857  | 34:05.800 | 五秒下载海报             | 定格 5 秒                          |

## 两分钟导览 · 02:00.000 · 25 句 · 59 镜

| 时段                | 镜头  | 画面与动作                                                                                      | 中文                                                           | English                                                                                                   |
| ------------------- | ----- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 00:00.000–00:06.633 | 1     | 认识 GitGT · 实拍提交图，保留三平台下载角标，加「个人免费开源 · 商业复用需授权」和 License 链接 | GitGT 个人免费使用，源码开放。三个平台都能直接下载。           | GitGT is free for personal use, with source available. Download for all three platforms.                  |
| 00:06.633–00:11.500 | 2     | 还需要图形界面吗？ · 光标和分支线同时入场，提问，留下切分支的任务                               | 代码都能让 AI 写了，还需要图形界面吗？                         | AI can write code. Who still needs a Git app?                                                             |
| 00:11.500–00:19.200 | 3–9   | 提示词还没打完 · 在真实对话框分段输入草稿，停在 fix/or，没有发送                                | 比如，我正打字。帮我切到订单导出，昨天修过的那个分支，名字叫…… | I start typing. Switch to the branch that fixed order exports yesterday. It’s called…                     |
| 00:19.200–00:24.366 | 10–13 | 双击切换本地分支 · 在干净的示例仓库双击本地分支，核对当前分支的圆点和提交图                     | 分支名还没打完，左边双击，切好了。                             | Two clicks on the left. I’m there before I finish typing the name.                                        |
| 00:24.366–00:29.933 | 14    | 留个问题 · 把未发出的半句提示词折成咖啡店的便签，接 17:59                                       | 省下半句提示词。待会儿，有个更值钱的问题要问。                 | Half a prompt saved. In a minute, I’ll have a much better question for AI.                                |
| 00:29.933–00:36.066 | 15–19 | 拖入店铺项目 · 拖入新的演示仓库后，剪至已分组的 Brew，特写分组、项目两排标签                    | 拖进仓库文件夹就能打开。上面选分组，下面切项目。               | Drop in a repo folder. Groups are on top, projects below.                                                 |
| 00:36.066–00:40.633 | 20    | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出                                                     | 周五，五点五十九。老板说，只加一个字。                         | Friday. Five fifty-nine. My boss needs one tiny change.                                                   |
| 00:40.633–00:44.433 | 21    | 只加一个字 · 在编辑器插入「一」，匹配剪至词级差异高亮，接打印机                                 | 把「免费续杯」改成「免费续一杯」。                             | Change “free refills” to “one free refill.”                                                               |
| 00:44.433–00:48.600 | 22    | 一单三张 · 三张序号不同的小票连打                                                               | 我连点了三次。打印机吐了三张小票。                             | I tap three times. The printer spits out three tickets.                                                   |
| 00:48.600–00:51.933 | 23–24 | 三份菜单 · 先拍三份文本同屏，第二、三份分别突出「会员」和「一」，再切提交图的同一判断行         | 三份文案，两个改动。                                           | Three drafts, two changes.                                                                                |
| 00:51.933–00:54.100 | 25–27 | 右键看行历史 · 右键实际预览行，点行历史，聚焦确切补丁；随后归属镜揭晓作者                       | 这行谁改的？                                                   | Who changed this line?                                                                                    |
| 00:54.100–00:55.900 | 28    | 作者揭晓 · 作者 Mia Chen 收近停顿                                                               | 哦。是我。                                                     | Oh. Me.                                                                                                   |
| 00:55.900–00:59.633 | 29–32 | 只暂存选中行 · 按行选择和暂存按钮，保留未选变更                                                 | 选中这几行，只暂存修复。                                       | Select a few lines. Stage just the fix.                                                                   |
| 00:59.633–01:03.600 | 33–36 | 工作树 · 分支右键菜单                                                                           | 插进来的急活？另开一棵工作树。                                 | A hotfix? Give it a separate worktree.                                                                    |
| 01:03.600–01:06.833 | 37–40 | 压缩提交 · 图上三条收成一条                                                                     | 三条提交，压成一条。                                           | Squash three commits into one.                                                                            |
| 01:06.833–01:10.666 | 41–43 | 远程项目 · 从添加远程分组点添加账号，展示 GitHub、Gitee、GitLab、Gitea，再匹配剪入问题 42       | 不用克隆，直接看远程仓库的讨论。                               | No clone needed. Read the issue right here.                                                               |
| 01:10.666–01:13.400 | 44    | 问题 #42 · 放大店员评论                                                                         | 店员说，顾客点了五次！                                         | The barista says he tapped five times!                                                                    |
| 01:13.400–01:19.000 | 45–47 | 选择本机助手 · 已安装 Agent 与选择                                                              | AI 默认关闭。启用后，选本机装好的命令行助手。                  | AI starts off. Enable it and select an installed command-line agent.                                      |
| 01:19.000–01:24.000 | 48–49 | 提交前风险检查 · AI 风险检查                                                                    | 提交之前再问一句，这个限制还有什么漏洞？                       | Before committing, ask what could still break the limit.                                                  |
| 01:24.000–01:27.800 | 50    | AI 风险检查 · 响应并发风险定位                                                                  | AI 发现，两个请求能同时读到零。                                | AI spots a race. Both requests can read zero.                                                             |
| 01:27.800–01:31.100 | 51–52 | 检查变更 · 订单计数改为单次占用，查看修改后的差异                                               | 改成先抢到名额，才能打印。                                     | I change it so only the winner prints.                                                                    |
| 01:31.100–01:36.466 | 53–55 | 五次并发点击 · 同一个 04-Counter 在 main 分支复测，实际通过                                     | 再跑最后一次。五个请求，一起上。                               | One last run before we close. Five taps at once.                                                          |
| 01:36.466–01:40.233 | 56    | 一张小票 · 单张小票，五次尝试一次成功                                                           | 一张小票。好，今天就续到这儿！                                 | One ticket. That’s enough refills for today.                                                              |
| 01:40.233–01:47.800 | 57    | 两次点击，一个好问题 · 把开头的分支和最后的并发结果并置，落在五个请求一张小票                   | 切分支，我点两下。五个请求撞在一起会怎样？这句，值得问 AI。    | I can switch branches in two clicks. What happens when five requests hit at once? That’s worth asking AI. |
| 01:47.800–01:55.000 | 58    | 官网与源码仓库 · 分两行介绍官网和 GitHub 仓库，最后定格五秒完整下载海报                         | 官网下载三平台安装包，Linux 两种格式都在这里。                 | Download for all three platforms, with both Linux formats here.                                           |

片尾 01:55.000 至 02:00.000　静态海报展示官网和源码仓库地址，共 150 帧。

### 两分钟导览逐镜操作

| 镜号 | 起点      | 画面                 | 操作                       |
| ---- | --------- | -------------------- | -------------------------- |
| 1    | 00:00.000 | 认识 GitGT           | 图解                       |
| 2    | 00:06.633 | 还需要图形界面吗？   | 图解                       |
| 3    | 00:11.500 | 提示词还没打完       | 悬停                       |
| 4    | 00:12.800 | 提示词还没打完       | 点击                       |
| 5    | 00:14.000 | 提示词还没打完       | 输入                       |
| 6    | 00:14.866 | 提示词还没打完       | 输入                       |
| 7    | 00:15.766 | 提示词还没打完       | 输入                       |
| 8    | 00:16.633 | 提示词还没打完       | 输入                       |
| 9    | 00:17.500 | 提示词还没打完       | 输入                       |
| 10   | 00:19.200 | 双击切换本地分支     | 停留                       |
| 11   | 00:20.300 | 双击切换本地分支     | 悬停                       |
| 12   | 00:21.100 | 双击切换本地分支     | 点击                       |
| 13   | 00:22.500 | 双击切换本地分支     | 停留                       |
| 14   | 00:24.366 | 留个问题             | 图解                       |
| 15   | 00:29.933 | 拖入店铺项目         | 拖入示例仓库               |
| 16   | 00:30.833 | 拖入店铺项目         | 指默认组                   |
| 17   | 00:31.900 | 拖入店铺项目         | 移至门店分组               |
| 18   | 00:33.533 | 拖入店铺项目         | 点分组                     |
| 19   | 00:34.900 | 拖入店铺项目         | 切到 Brew                  |
| 20   | 00:36.066 | 周五傍晚             | 图解                       |
| 21   | 00:40.633 | 只加一个字           | 输入「一」并切词级差异     |
| 22   | 00:44.433 | 一单三张             | 图解                       |
| 23   | 00:48.600 | 三份菜单             | 定格三份菜单               |
| 24   | 00:50.266 | 三份菜单             | 切回提交图                 |
| 25   | 00:51.933 | 右键看行历史         | 右键变更行                 |
| 26   | 00:52.800 | 右键看行历史         | 点行历史                   |
| 27   | 00:53.633 | 右键看行历史         | 聚焦补丁后切逐行归属       |
| 28   | 00:54.100 | 作者揭晓             | 悬停                       |
| 29   | 00:55.900 | 只暂存选中行         | 停留                       |
| 30   | 00:56.633 | 只暂存选中行         | 点击                       |
| 31   | 00:57.833 | 只暂存选中行         | 悬停                       |
| 32   | 00:58.666 | 只暂存选中行         | 点击                       |
| 33   | 00:59.633 | 工作树               | 停留                       |
| 34   | 01:00.433 | 工作树               | 悬停                       |
| 35   | 01:01.633 | 工作树               | 停留                       |
| 36   | 01:02.333 | 工作树               | 停留                       |
| 37   | 01:03.600 | 压缩提交             | 停留                       |
| 38   | 01:04.433 | 压缩提交             | 悬停                       |
| 39   | 01:04.966 | 压缩提交             | 点击                       |
| 40   | 01:05.800 | 压缩提交             | 停留                       |
| 41   | 01:06.833 | 远程项目             | 展示通用添加账号的四种服务 |
| 42   | 01:07.733 | 远程项目             | 进入示例仓库               |
| 43   | 01:08.900 | 远程项目             | 打开问题讨论               |
| 44   | 01:10.666 | 问题 #42             | 停留                       |
| 45   | 01:13.400 | 选择本机助手         | 停留                       |
| 46   | 01:14.833 | 选择本机助手         | 点击                       |
| 47   | 01:16.533 | 选择本机助手         | 点击                       |
| 48   | 01:19.000 | 提交前风险检查       | 悬停                       |
| 49   | 01:20.966 | 提交前风险检查       | 悬停                       |
| 50   | 01:24.000 | AI 风险检查          | 停留                       |
| 51   | 01:27.800 | 检查变更             | 停留                       |
| 52   | 01:28.833 | 检查变更             | 停留                       |
| 53   | 01:31.100 | 五次并发点击         | 悬停                       |
| 54   | 01:32.433 | 五次并发点击         | 点击                       |
| 55   | 01:33.933 | 五次并发点击         | 停留                       |
| 56   | 01:36.466 | 一张小票             | 图解                       |
| 57   | 01:40.233 | 两次点击，一个好问题 | 图解                       |
| 58   | 01:47.800 | 官网与源码仓库       | 图解                       |
| 59   | 01:55.000 | 五秒下载海报         | 定格 5 秒                  |

## Pull 实验 · 01:29.166 · 13 句 · 31 镜

| 时段                | 镜头  | 画面与动作                                                              | 中文                                                       | English                                                                               |
| ------------------- | ----- | ----------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 00:00.000–00:06.400 | 1     | 拉取，为什么多了一条？ · 用实测提交 ID 标出共同起点、本地和上游         | 拉一次，怎么多了一条提交？我们用同一个起点，走两遍。       | Why did one pull add a commit? Let’s start from the same place twice.                 |
| 00:06.400–00:12.700 | 2–3   | 先核对自己的默认值 · 聚焦全局的「立即提交合并的更改」与「合并时不快进」 | 先看拉取配置。每个人的设置可能不同。留意这两个开关。       | Check your pull settings first. Defaults can vary. Look closely at these two options. |
| 00:12.700–00:19.600 | 4–5   | 分叉的两条提交 · 定位菜单和东街店各自领先的一条提交                     | 我改了菜单，东街店改了接单说明。从这里开始，历史分叉了。   | I changed the menu. East Street added pickup notes. Our histories have split.         |
| 00:19.600–00:25.333 | 6–8   | 合并后自动提交 · 选中立即提交，说明此开关只控制提交时机                 | 先看合并。第一项管的是合并后是否自动提交。                 | First, merge. This first box controls whether a merge is committed automatically.     |
| 00:25.333–00:32.233 | 9–11  | 合并 · 保留两条路径 · 未选变基，实际合并后图上多一条双亲提交            | 这次双方都改了。保留两条记录，再加一条合并提交。           | Both sides have changed. Git keeps both commits and adds a merge commit.              |
| 00:32.233–00:38.266 | 12–14 | 重来一次 · 同样的分叉 · 第二份副本有完全相同的两个起点                  | 回到同一个起点。菜单这条还没推送，可以试试变基。           | Back to the same starting point. My menu change is still local. Let’s try a rebase.   |
| 00:38.266–00:43.700 | 15–17 | 使用变基代替合并 · 切换到变基，查看底部方向后执行                       | 勾选最下面的变基选项。核对分支，再点确定。                 | Check Rebase instead of merge. Verify the branches, then click OK.                    |
| 00:43.700–00:50.766 | 18–19 | 变基 · 本地提交接在后面 · 真实历史图和变基后的新提交编号                | 先是东街店，再是我。我的提交换了编号，历史排成一条线。     | My commit now follows East Street. New commit ID, one straight line.                  |
| 00:50.766–00:56.866 | 20    | 相同文件，不同历史 · 两份工作树根树哈希完全相同，动画比较图线和真实编号 | 两边最后的文件完全一样。看图，区别就在这里。               | Both versions have exactly the same files. Look at the difference in the graph.       |
| 00:56.866–01:03.100 | 21–24 | 只有远端更新 · 本地落后一个提交，保留自动提交选项，完成快进             | 如果只有远端更新呢？分支往前挪一步，这叫快进。             | What if only the remote changed? Moving the branch forward is a fast-forward.         |
| 01:03.100–01:09.666 | 25–28 | 即使能快进也创建提交 · 换到同一落后状态，实测禁用快进选项               | 勾上第三项，即使能快进，也会多出一条合并提交。             | Check the third box and Git adds a merge commit even when it could fast-forward.      |
| 01:09.666–01:15.933 | 29    | 快进与非快进 · 相同上游位置，图解快进和显式非快进                       | 这项留空，就能正常快进。前提是本地没有分叉。               | Leave that box off to allow a fast-forward. It only works if you haven’t diverged.    |
| 01:15.933–01:24.166 | 30    | 先看是否已经共享 · 用图解总结共享历史和未公开提交的选择                 | 已经共享的提交，别擅自变基。团队想保留分叉过程，就用合并。 | Avoid rebasing shared work. Merge when the team wants to keep the branch history.     |

片尾 01:24.166 至 01:29.166　静态海报展示官网和源码仓库地址，共 150 帧。

### Pull 实验逐镜操作

| 镜号 | 起点      | 画面                    | 操作      |
| ---- | --------- | ----------------------- | --------- |
| 1    | 00:00.000 | 拉取，为什么多了一条？  | 图解      |
| 2    | 00:06.400 | 先核对自己的默认值      | 停留      |
| 3    | 00:09.700 | 先核对自己的默认值      | 停留      |
| 4    | 00:12.700 | 分叉的两条提交          | 停留      |
| 5    | 00:16.333 | 分叉的两条提交          | 悬停      |
| 6    | 00:19.600 | 合并后自动提交          | 悬停      |
| 7    | 00:20.933 | 合并后自动提交          | 停留      |
| 8    | 00:22.666 | 合并后自动提交          | 悬停      |
| 9    | 00:25.333 | 合并 · 保留两条路径     | 悬停      |
| 10   | 00:27.466 | 合并 · 保留两条路径     | 悬停      |
| 11   | 00:28.766 | 合并 · 保留两条路径     | 停留      |
| 12   | 00:32.233 | 重来一次 · 同样的分叉   | 停留      |
| 13   | 00:34.600 | 重来一次 · 同样的分叉   | 悬停      |
| 14   | 00:36.400 | 重来一次 · 同样的分叉   | 停留      |
| 15   | 00:38.266 | 使用变基代替合并        | 悬停      |
| 16   | 00:39.933 | 使用变基代替合并        | 点击      |
| 17   | 00:42.066 | 使用变基代替合并        | 悬停      |
| 18   | 00:43.700 | 变基 · 本地提交接在后面 | 停留      |
| 19   | 00:47.833 | 变基 · 本地提交接在后面 | 停留      |
| 20   | 00:50.766 | 相同文件，不同历史      | 图解      |
| 21   | 00:56.866 | 只有远端更新            | 停留      |
| 22   | 00:58.400 | 只有远端更新            | 停留      |
| 23   | 00:59.933 | 只有远端更新            | 悬停      |
| 24   | 01:01.133 | 只有远端更新            | 停留      |
| 25   | 01:03.100 | 即使能快进也创建提交    | 悬停      |
| 26   | 01:04.733 | 即使能快进也创建提交    | 点击      |
| 27   | 01:06.366 | 即使能快进也创建提交    | 悬停      |
| 28   | 01:07.500 | 即使能快进也创建提交    | 停留      |
| 29   | 01:09.666 | 快进与非快进            | 图解      |
| 30   | 01:15.933 | 先看是否已经共享        | 图解      |
| 31   | 01:24.166 | 五秒下载海报            | 定格 5 秒 |

## 60 秒预告 · 01:00.000 · 16 句 · 35 镜

| 时段                | 镜头  | 画面与动作                                                                                    | 中文                                   | English                                                 |
| ------------------- | ----- | --------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------- |
| 00:00.000–00:04.400 | 1     | 认识 GitGT · 品牌与示例项目同框，三平台角标及「个人免费开源 · 商业复用需授权」和 License 链接 | GitGT，个人免费使用，源码开放。        | GitGT. Free for personal use, with source available.    |
| 00:04.400–00:08.966 | 2     | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出                                                   | 周五，五点五十九。老板说，只加一个字。 | Friday. Five fifty-nine. My boss needs one tiny change. |
| 00:08.966–00:12.766 | 3     | 只加一个字 · 在编辑器插入「一」，匹配剪至词级差异高亮，接打印机                               | 把「免费续杯」改成「免费续一杯」。     | Change “free refills” to “one free refill.”             |
| 00:12.766–00:16.933 | 4     | 一单三张 · 三张序号不同的小票连打                                                             | 我连点了三次。打印机吐了三张小票。     | I tap three times. The printer spits out three tickets. |
| 00:16.933–00:20.066 | 5–6   | 三份文案 · 全幅三栏分别显示三份文案，停在「一」，接提交图同一行                               | 三份菜单，放一起看。                   | Three drafts, side by side.                             |
| 00:20.066–00:22.233 | 7–9   | 逐行归属 · 归属行聚焦作者                                                                     | 这行是谁写的？                         | Who wrote this line?                                    |
| 00:22.233–00:24.033 | 10    | 作者揭晓 · 作者 Mia Chen 收近停顿                                                             | 哦。是我。                             | Oh. Me.                                                 |
| 00:24.033–00:27.566 | 11–14 | 只暂存选中行 · 按行选择和暂存按钮，保留未选变更                                               | 选中这几行，只暂存修复。               | Select a few lines. Stage just the fix.                 |
| 00:27.566–00:31.533 | 15–18 | 工作树 · 分支右键菜单                                                                         | 插进来的急活？另开一棵工作树。         | A hotfix? Give it a separate worktree.                  |
| 00:31.533–00:34.566 | 19–22 | 压缩提交 · 图上三条收成一条                                                                   | 三条提交，压成一条。                   | Squash three commits into one.                          |
| 00:34.566–00:38.400 | 23–25 | 远程仓库 · 打开问题讨论，角标列 GitHub、Gitee、GitLab、Gitea                                  | 不用克隆，直接看远程仓库的讨论。       | No clone needed. Read the issue right here.             |
| 00:38.400–00:41.133 | 26    | 问题 #42 · 放大店员评论                                                                       | 店员说，顾客点了五次！                 | The barista says he tapped five times!                  |
| 00:41.133–00:44.933 | 27–28 | AI 风险检查 · 响应并发风险定位                                                                | AI 发现，两个请求能同时读到零。        | AI spots a race. Both requests can read zero.           |
| 00:44.933–00:48.233 | 29–30 | 检查变更 · 订单计数改为单次占用，查看修改后的差异                                             | 改成先抢到名额，才能打印。             | I change it so only the winner prints.                  |
| 00:48.233–00:51.233 | 31–33 | 运行测试 · 暗色界面复测                                                                       | 跑个测试。五个请求。                   | Run the test. Five requests.                            |
| 00:51.233–00:55.000 | 34    | 一张小票 · 单张小票，五次尝试一次成功                                                         | 一张小票。好，今天就续到这儿！         | One ticket. That’s enough refills for today.            |

片尾 00:55.000 至 01:00.000　静态海报展示官网和源码仓库地址，共 150 帧。

### 60 秒预告逐镜操作

| 镜号 | 起点      | 画面         | 操作                   |
| ---- | --------- | ------------ | ---------------------- |
| 1    | 00:00.000 | 认识 GitGT   | 图解                   |
| 2    | 00:04.400 | 周五傍晚     | 图解                   |
| 3    | 00:08.966 | 只加一个字   | 插入「一」后切词级差异 |
| 4    | 00:12.766 | 一单三张     | 图解                   |
| 5    | 00:16.933 | 三份文案     | 停在三份文本           |
| 6    | 00:18.500 | 三份文案     | 切到提交图             |
| 7    | 00:20.066 | 逐行归属     | 停留                   |
| 8    | 00:20.933 | 逐行归属     | 点击                   |
| 9    | 00:21.766 | 逐行归属     | 悬停                   |
| 10   | 00:22.233 | 作者揭晓     | 悬停                   |
| 11   | 00:24.033 | 只暂存选中行 | 停留                   |
| 12   | 00:24.733 | 只暂存选中行 | 点击                   |
| 13   | 00:25.866 | 只暂存选中行 | 悬停                   |
| 14   | 00:26.666 | 只暂存选中行 | 点击                   |
| 15   | 00:27.566 | 工作树       | 停留                   |
| 16   | 00:28.366 | 工作树       | 悬停                   |
| 17   | 00:29.566 | 工作树       | 停留                   |
| 18   | 00:30.266 | 工作树       | 停留                   |
| 19   | 00:31.533 | 压缩提交     | 停留                   |
| 20   | 00:32.300 | 压缩提交     | 悬停                   |
| 21   | 00:32.800 | 压缩提交     | 点击                   |
| 22   | 00:33.600 | 压缩提交     | 停留                   |
| 23   | 00:34.566 | 远程仓库     | 展示四个平台标签       |
| 24   | 00:35.466 | 远程仓库     | 切到远程讨论           |
| 25   | 00:36.633 | 远程仓库     | 打开问题               |
| 26   | 00:38.400 | 问题 #42     | 停留                   |
| 27   | 00:41.133 | AI 风险检查  | 悬停                   |
| 28   | 00:42.200 | AI 风险检查  | 停留                   |
| 29   | 00:44.933 | 检查变更     | 停留                   |
| 30   | 00:45.966 | 检查变更     | 停留                   |
| 31   | 00:48.233 | 运行测试     | 停留                   |
| 32   | 00:49.100 | 运行测试     | 停留                   |
| 33   | 00:49.900 | 运行测试     | 切镜                   |
| 34   | 00:51.233 | 一张小票     | 图解                   |
| 35   | 00:55.000 | 五秒下载海报 | 定格 5 秒              |
