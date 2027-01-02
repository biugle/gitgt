# GitGT 视频《一张小票》制作规划与双语分镜脚本

## 故事与节奏

观众第一次打开 GitGT，先让他们看到提交图和按行暂存，再带他们装好软件。用一次提交讲清 Tauri 2、Rust 和系统 Git 的分工。已经装好的观众可从 02:44 进入案例。

正文从周五 17:59 开始。米娅要把「免费续杯」改成「免费续一杯」。她追着一行代码找到了自己，整理提交时又接到线上急活。第 42 号问题让她发现真正的漏洞。片头没发出去的半句提示词，在结尾变成了可以用测试回答的问题。用五次请求只打印出一张小票收尾，呼应片名。

## 四个版本的剪辑取舍

| 版本       | 时长      | 内容安排                                                                                                                             |
| ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 教学版     | 27:58.800 | 18 章。安装、配置、案例操作、验证修复，最后介绍官网和仓库。                                                                          |
| 两分钟导览 | 02:00     | 从「AI 已经会写代码，为什么还用 Git GUI」切入。用两次点击和一个并发问题展示人和 AI 各自适合的工作。                                  |
| Pull 实验  | 01:29.166 | 取自教学版第 13 章 16:46.600 至 18:10.933，独立版另加 5 秒海报。从相同起点比较合并和变基，再用只有远端更新的例子演示快进和强制合并。 |
| 60 秒预告  | 01:00     | 把改文案、插单和五次请求串成一个悬念，最后用测试揭晓结果。                                                                           |

## 画面和声音

- 官网选包用真实页面。安装与系统权限用示意图，分开讲首次打开和项目目录访问。实机演示使用 GitGT 开发版及示例仓库，平台数据和 AI 回复使用模拟内容。
- 先交代操作位置，镜头推近按钮或目标行，点击后停留到观众能看清结果。绿色框标出操作和结果，橙色框提示风险。分叉和变基用同一组提交画出两种走向。
- 中英文分别配音，共用时间轴和中英双语字幕。每句按较长的配音留足时间，点击声跟随落点，旁白期间压低音乐。
- 片尾用咖啡杯和 42 号小票呼应正文。左侧分两行排 [官网](https://gitgt.biugle.cn/) 和 [GitHub 仓库](https://github.com/biugle/gitgt) 的文字地址。旁白结束后海报静止 5 秒，去掉二维码和扫码引导。

## 分镜读法

每个版本从第 1 镜独立编号。时段按分、秒、毫秒记录。每行对应一句旁白，镜号对应各版本末尾的逐镜操作。逐镜表列出同一句内的操作顺序，时间为各镜起点。章节过场和片尾单列。

## 教学版 · 27:58.800 · 265 句 · 735 镜

### 00:00　认识 GitGT / Meet GitGT

| 时段                | 镜头 | 画面与动作                                                                      | 中文                                                          | English                                                                                       |
| ------------------- | ---- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 00:00.000–00:06.633 | 1    | 认识 GitGT · 应用图标展开为 Git Turbo 标题，右侧出现示例点单项目的提交图        | 今天给大家介绍 GitGT，一款免费的 Git 图形客户端。             | Today I’ll show you GitGT, a free desktop app for Git.                                        |
| 00:06.633–00:13.700 | 2–5  | 看历史，挑选要提交的行 · 从真实提交图切入选中行与暂存结果，先给观众一个具体用法 | 看图就知道分支在哪里合并。一个文件里，也能只挑这几行提交。    | Follow the graph to see where branches merge. Then pick just the lines you want to commit.    |
| 00:13.700–00:21.166 | 6    | 免费使用 · 全名、许可和免费使用范围，标注支持的桌面平台                         | GitGT 也叫 Git Turbo。Mac 和 Windows 都能用，私有仓库也能管。 | GitGT stands for Git Turbo. It works on Mac and Windows, including with private repositories. |

### 00:21　下载与安装 / Download and install

| 时段                | 镜头 | 画面与动作                                                                        | 中文                                                                | English                                                                                            |
| ------------------- | ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 00:21.166–00:27.966 | 7    | 官网与下载 · 实拍官网，放大平台菜单，从 macOS 切到 Windows 并指向下载按钮         | 打开屏幕上的 GitGT 官网。首页右边选系统，点下载。                   | Visit the GitGT website shown here. Choose your system on the right and click Download.            |
| 00:27.966–00:35.166 | 8    | 选择安装包 · 点击官网导航定位到双平台下载卡片，标出格式、校验位置和系统要求       | 也可以点顶部的下载。Mac 选通用版，Windows 选右边的安装包。          | Or click Download at the top. Pick the universal build for Mac or the installer for Windows.       |
| 00:35.166–00:43.166 | 9    | 检查系统 Git · 终端中逐字输入 git --version，给出版本回显示例，标注已安装可跳过   | 先看看电脑上有没有 Git。打开终端，输入这条命令。看到版本号就行。    | Let’s check for Git first. Run this in your terminal. Look for a version number.                   |
| 00:43.166–00:50.633 | 10   | 安装系统 Git · 分别显示 Mac 的安装命令和 Windows 官方下载地址，提醒重开终端再检查 | 没装 Git 的话，在 Mac 上装命令行工具，Windows 用户从 Git 官网下载。 | If Git is missing, install Command Line Tools on Mac, or get Git for Windows from the Git website. |
| 00:50.633–00:56.900 | 11   | 在 Windows 安装 GitGT · 用官网发布文件名示范打开 x64 安装程序，区分 Git 和 GitGT  | 在 Windows 上，双击刚下载的安装程序，跟着向导完成安装。             | On Windows, double-click the GitGT installer and follow the setup wizard.                          |

### 00:56　Mac 首次打开 / First launch on Mac

| 时段                | 镜头 | 画面与动作                                                                              | 中文                                                                     | English                                                                                           |
| ------------------- | ---- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 00:56.900–01:03.333 | 12   | 在 Mac 安装 GitGT · 根据校验过的 DMG 内容演示拖入应用程序，图标取自对应发布包           | 在 Mac 上，双击打开磁盘映像，把 GitGT 拖进「应用程序」。                 | On Mac, open the disk image and drag GitGT into Applications.                                     |
| 01:03.333–01:12.066 | 13   | 首次打开 · 应用程序内双击，显示正常启动可跳过的下一个时间点                             | 从「应用程序」打开 GitGT。如果能正常打开，接下来的安全设置就可以跳过了。 | Launch GitGT from Applications. If it opens normally, skip the next security steps.               |
| 01:12.066–01:20.500 | 14   | 核对来源与校验值 · 把官网校验值与下载文件的实际摘要放在一起，说明如何核对全部字符       | 如果系统提示无法验证开发者，先确认下载来源，再核对文件的校验值。         | If your Mac can’t verify the developer, check the source and compare the file’s checksum.         |
| 01:20.500–01:28.900 | 15   | 核对 SHA-256 · 用实际磁盘映像摘要核对官网显示的 SHA-256，使用拖入文件方式处理路径       | 在终端输入这条命令，空一格，拖入安装包，回车。对比完整结果。             | Type this command, add a space, drag in the installer and press Return. Compare every digit.      |
| 01:28.900–01:37.366 | 16   | 哪些情况要停止 · 用明确的停止示意区分风险警告与无法验证开发者，受管理设备请联系管理员   | 如果来源可疑、校验值不符，或系统提示损坏、有恶意软件，就别打开。         | Stop if you don’t trust the source, the checksum differs, or you see a damage or malware warning. |
| 01:37.366–01:44.533 | 17   | 苹果菜单与系统设置 · 菜单示意，只对来自可信渠道且已检查的文件说明打开方式               | 确认文件可信、完整，再点左上角的苹果菜单，打开「系统设置」。             | Once you trust the file and know it’s intact, open System Settings from the Apple menu.           |
| 01:44.533–01:51.166 | 18   | 隐私与安全性 · 系统设置导航示意，突出隐私与安全性及页面下方的安全性区域                 | 选「隐私与安全性」，向下滚动，找到「安全性」里的 GitGT。                 | Select Privacy & Security. Scroll down to Security and look for GitGT.                            |
| 01:51.166–01:58.733 | 19   | 只确认打开 GitGT · 显示系统版本间按钮文字差异，可能需密码或触控 ID，只为 GitGT 例外处理 | 在 GitGT 旁选「打开」，再确认「仍要打开」。按提示验证身份。              | Click Open Anyway for GitGT. Authenticate if asked, then confirm that you want to open it.        |

### 01:58　项目文件夹权限 / Folder access

| 时段                | 镜头 | 画面与动作                                                                    | 中文                                                             | English                                                                                     |
| ------------------- | ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 01:58.733–02:06.700 | 20   | 项目目录权限 · 区分启动检查和目录访问，以文稿下的模拟项目为例，不更改系统设置 | 访问项目文件夹是另一项权限。打开仓库时，只允许访问需要的目录。   | Folder access is separate. When you open a repository, allow access only where you need it. |
| 02:06.700–02:14.400 | 21   | 管理文件夹授权 · 展开 GitGT 的目录授权项，演示仅管理系统已经列出的项目位置    | 想改权限，在「隐私与安全性」里打开「文件和文件夹」，找到 GitGT。 | To change that later, go to Privacy & Security, then Files & Folders. Find GitGT.           |

### 02:14　软件架构 / Inside GitGT

| 时段                | 镜头 | 画面与动作                                                                   | 中文                                                                     | English                                                                                     |
| ------------------- | ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 02:14.400–02:22.733 | 22   | 从点击到提交 · 从图形界面的提交按钮出发，沿调用方向追踪到本机 Git 和提交记录 | 为什么还要装 Git？你点一次提交，真正把改动写进仓库的，就是电脑上的 Git。 | Why install Git too? Click Commit in GitGT and the Git on your computer records the change. |
| 02:22.733–02:29.866 | 23   | 软件架构 · 展开调用路径，说明 Tauri 2、Rust 核心和系统 Git 的分工            | GitGT 用 Tauri 2 连接界面和 Rust 后台。我们拿切换项目举个例子。          | GitGT uses Tauri 2 to connect its interface to a Rust core. Let’s switch projects.          |
| 02:29.866–02:37.033 | 24   | 按需加载 · 系统 WebView、Tauri 与 Rust 的路径示意                            | 界面用系统自带的浏览器组件。项目切走，过期的读取就取消了。               | The interface uses the system web view. Switch projects and outdated reads are cancelled.   |
| 02:37.033–02:44.200 | 25   | Rust 与系统 Git · Rust 调用系统 Git，历史按页读取，写入有序执行              | 后台的 Rust 核心限制输出量。写入排队执行，切走也能做完。                 | The Rust core limits output and queues writes. A write can finish after you switch away.    |

### 02:44　只加一个字 / One tiny change

| 时段                | 镜头  | 画面与动作                                                                  | 中文                                                           | English                                                                                           |
| ------------------- | ----- | --------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 02:44.200–02:49.066 | 26    | 还需要图形界面吗？ · 光标和分支线同时入场，提问，留下切分支的任务           | 代码都能让 AI 写了，还需要图形界面吗？                         | AI can write code. Who still needs a Git app?                                                     |
| 02:49.066–02:56.766 | 27–33 | 提示词还没打完 · 在真实对话框分段输入草稿，停在 fix/or，没有发送            | 比如，我正打字。帮我切到订单导出，昨天修过的那个分支，名字叫…… | I start typing. Switch to the branch that fixed order exports yesterday. It’s called…             |
| 02:56.766–03:01.933 | 34–37 | 双击切换本地分支 · 在干净的示例仓库双击本地分支，核对当前分支的圆点和提交图 | 分支名还没打完，左边双击，切好了。                             | Two clicks on the left. I’m there before I finish typing the name.                                |
| 03:01.933–03:07.500 | 38    | 留个问题 · 把未发出的半句提示词折成咖啡店的便签，接 17:59                   | 省下半句提示词。待会儿，有个更值钱的问题要问。                 | Half a prompt saved. In a minute, I’ll have a much better question for AI.                        |
| 03:07.500–03:12.566 | 39    | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出                                 | 周五，五点五十九。老板说，只加一个字。                         | Friday. Five fifty-nine. My boss needs one tiny change.                                           |
| 03:12.566–03:16.400 | 40    | 多了一个字 · 文案差异中出现「一」                                           | 把「免费续杯」改成「免费续一杯」。                             | Change “free refills” to “one free refill.”                                                       |
| 03:16.400–03:21.433 | 41    | 一单三张 · 三张序号不同的小票连打                                           | 我连点了三次。打印机吐了三张小票。                             | I tap three times. The printer spits out three tickets.                                           |
| 03:21.433–03:25.900 | 42    | 第 42 号订单 · 品牌标志沿提交线展开，接欢迎页                               | 看来，该请 GitGT 查查账了。                                    | Time to open GitGT and follow the paper trail.                                                    |
| 03:25.900–03:31.633 | 43    | 咖啡店练习项目 · 杯子与练习收据，产品演示场景说明                           | 这家咖啡店，还有它的订单和账号，都是演示数据。                 | The coffee shop, orders and accounts you’ll see here are all demo data.                           |
| 03:31.633–03:37.733 | 44    | 先看版本说明 · 明确开发版与正式版范围，给出下载和变更记录位置               | 今天演示的是开发版。下载正式版，先看更新说明。                 | We’re using a development build. Check the release notes for the version you download.            |
| 03:37.733–03:45.166 | 45    | 这节课怎么用 · 本课路线图，仓库、提交、协作、交付                           | 跟着做的话，先拿练习仓库试。我们从打开项目，一直走到发布。     | Use a practice repo if you’re following along. We’ll go from opening a project to shipping a fix. |

### 03:45　找到那一行 / Follow the change

| 时段                | 镜头    | 画面与动作                                                               | 中文                                                         | English                                                                                     |
| ------------------- | ------- | ------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 03:47.433–03:51.866 | 47      | 点单系统 · 双排项目栏与 Brew 历史全景，进入点单案例                      | 这是咖啡店的点单项目，名字叫 Brew。                          | This is Brew, the ordering app for our coffee shop.                                         |
| 03:51.866–03:57.066 | 48–50   | 欢迎页 · 打开、新建与克隆按钮                                            | 已有项目直接打开。也可以新建，或者克隆。                     | Open a local repository, start a new one, or clone it.                                      |
| 03:57.066–04:02.733 | 51–53   | 打开已有仓库 · 在加号菜单选打开本地仓库，显示当前项目                    | 已经有代码？选打开本地仓库，指向项目文件夹。                 | Already have the code? Choose Open local repository and pick its folder.                    |
| 04:02.733–04:09.333 | 54–56   | 新建空仓库 · 新建 Cups 并看到空的历史区                                  | 从零开始，就点创建本地仓库，选个空目录。历史还是空的。       | Starting fresh? Create a local repository in an empty folder. No commits yet.               |
| 04:09.333–04:15.400 | 57–60   | 从地址克隆 · 加号克隆入口，输入演示地址并完成连接检测                    | 同事发来一个仓库地址，那就选克隆，粘贴到第一栏。             | Got a repository link from a teammate? Choose Clone and paste it in the first field.        |
| 04:15.400–04:22.200 | 61–65   | 目录、分支和子模块 · 高级选项指定 main，展示递归选项，演示从本地镜像克隆 | 核对保存位置。高级选项里，还能指定分支和递归克隆子模块。     | Check the destination. Advanced options let you choose a branch and include submodules.     |
| 04:22.200–04:27.766 | 66–70   | 批量导入 · 扫描目录，选项目                                              | 一整个目录的仓库？扫描一次，挑出要用的。                     | A folder full of repos? Scan once and pick the ones you need.                               |
| 04:27.766–04:33.900 | 71–75   | 分组与置顶 · 分组与项目标签固定                                          | 上排按团队分组，下排切项目。常用的固定在左边。               | Group teams on top, switch projects below. Pin your favorites on the left.                  |
| 04:33.900–04:40.533 | 76–80   | 两排标签，十个仓库 · 分组各放五个示例仓库，切项目再切换分组和报表        | 点单和收银在门店这组。要查报表？点上面的运营工具。           | Orders and checkout live in Storefront. For reports, switch to Operations up top.           |
| 04:40.533–04:47.933 | 81–82   | 拖动排序与分窗 · 聚焦两排分组及项目，局部放大项目的右键菜单              | 这两排都能拖动排序。右键分组或项目，还能把它单独放到新窗口。 | Drag either row to reorder it. Right-click a group or project to open it in its own window. |
| 04:47.933–04:52.966 | 83–85   | 快速切换 · 标题检索并打开 Brew                                           | 项目一多，点标题，输入几个字母就能切换。                     | Click the title and type a few letters to switch projects.                                  |
| 04:52.966–04:58.433 | 86–89   | 认识工作区 · 由项目全景转到侧栏、历史和差异                              | 先认路。左边选分支，中间看历史，下方看改动。                 | A quick tour. Branches on the left, history in the middle, changes below.                   |
| 04:58.433–05:04.100 | 90–91   | 提交图 · 本地提交图的分叉、汇合与标签                                    | 进历史。每个点是一次提交，连线能追到父提交。                 | In History, dots are commits. Lines lead back to their parents.                             |
| 05:04.100–05:11.500 | 92      | 长列表按需显示 · 沿图线从最新提交下移到较早版本                          | 历史再长，也只渲染可见区域附近的行。店里的老电脑，松了口气。 | Only the visible rows need rendering. The old shop laptop can breathe again.                |
| 05:11.500–05:18.166 | 93–95   | 从提交到差异 · 选择提交，文件和代码联动                                  | 点击一条提交，下面就能看到它改了哪些文件，哪些代码。         | Select a commit to see its files and changes below.                                         |
| 05:18.166–05:24.800 | 96–101  | 来源、密度与时间 · 筛选区、密度和时间顺序                                | 分支太挤？筛选来源，调低行高，按时间翻转。                   | Filter by remote, tighten the rows, or reverse the date order.                              |
| 05:24.800–05:29.333 | 102–105 | 锁住筛选 · 筛选锁和分支顶端定位                                          | 锁住筛选，翻历史时就不会意外换了范围。                       | Lock the filters to keep your search in bounds.                                             |
| 05:29.333–05:36.033 | 106–107 | 加载与筛选 · 聚焦历史下沿和筛选器                                        | 提交很多，滚到底再加载。不想找错分支，先确认筛选范围。       | Scroll to the end for more history. Check your branch filter before you search.             |
| 05:36.033–05:42.933 | 108     | 普通搜索 · 普通搜索框列出可用条件                                        | 记得作者吗？用名字搜。也能查提交说明、标签和提交编号。       | Remember the author? Search by name, message, tag or commit ID.                             |
| 05:42.933–05:47.600 | 109–111 | 搜索代码改动 · 普通搜索切换至代码搜索                                    | 标题里搜不到续杯？直接查改过的代码。                         | No mention of refills in the title? Search the code changes.                                |
| 05:47.600–05:52.666 | 112–115 | 回车搜索 · 正则 · 搜索词与结果，正则入口                                 | 输入 refill，按回车。也能用正则匹配改动行。                  | Type “refill” and hit Return. Regular expressions work here too.                            |
| 05:52.666–05:58.200 | 116–117 | 每批 10 条 · Esc 停止 · 确认搜索模式，结果列表与键盘提示                 | 每次最多十条。搜错了？按退出键，就能停下来。                 | Results come in batches of ten. Wrong search? Press Escape to stop it.                      |
| 05:58.200–06:04.700 | 118–120 | 查看结果与定位 · 选中命中行，转到文件差异和原图的同一提交                | 单击结果看差异。没锁定筛选时，双击就能回到提交图。           | Click a result for the diff. With filters unlocked, double-click to locate it in the graph. |
| 06:04.700–06:09.800 | 121–124 | 追踪重命名 · 文件历史及重命名                                            | 打开文件历史。它改过名字，线索却没断。                       | File history follows the rename. Nice try, little file.                                     |
| 06:09.800–06:13.633 | 125–127 | 逐行归属 · 归属行聚焦作者                                                | 点逐行归属，看看是谁写的。                                   | Open Blame. Who wrote this line?                                                            |
| 06:13.633–06:15.866 | 128     | 作者揭晓 · 作者 Mia Chen 收近停顿                                        | 哦。是我。                                                   | Oh. Me.                                                                                     |

### 06:15　只提交该交的 / Stage just the fix

| 时段                | 镜头    | 画面与动作                                                                                  | 中文                                                             | English                                                                                             |
| ------------------- | ------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 06:18.133–06:24.066 | 130–134 | 新建修复分支 · 新建 fix/refill 分支                                                         | 从主分支新建修复分支，给这杯拿铁留条退路。                       | Branch off main. Even a latte deserves a backup plan.                                               |
| 06:24.066–06:31.166 | 135     | 工作区与暂存区 · 工作区、暂存区、历史的动态图示，突出选择                                   | 文件先在工作区改。暂存，就是把准备提交的部分放上托盘。           | Edit in the working tree. Staging puts just the changes you want on the tray.                       |
| 06:31.166–06:36.833 | 136–138 | 上下两个区 · 暂存区与未暂存区                                                               | 文件状态里，上面是已暂存，下面是未暂存。                         | Open File status. Staged files sit above the ones you’re still working on.                          |
| 06:36.833–06:41.500 | 139–142 | 树形与筛选 · 列表与树及过滤                                                                 | 文件多就切目录树，再按文件名筛选。                               | Switch to a tree and filter by filename to narrow the list.                                         |
| 06:41.500–06:47.633 | 143–145 | 按变更类型分组 · 实拍切换分组视图                                                           | 也能按类型分组。新增、修改、删除，分开看更清楚。                 | You can also group files by change type. See additions, edits and deletions separately.             |
| 06:47.633–06:55.300 | 146–150 | 加号暂存整组 · 在未暂存的修改组悬停加号，暂存两项后把上方也切到分组                         | 看组名右边。加号能暂存整组。修改这一组，刚好有两个文件。         | The plus beside a group name stages that group. Here, there are two modified files.                 |
| 06:55.300–07:04.000 | 151–155 | 选中整组或取消暂存 · 已暂存组全选并检查右键菜单，关闭后点减号取消暂存                       | 上面这个列表图标，只选中文件，方便右键操作。要取消暂存，点减号。 | The list icon selects the files for a right-click action. Use the minus to unstage them.            |
| 07:04.000–07:12.066 | 156–159 | 删除或恢复前先确认 · 悬停垃圾桶和恢复图标，打开恢复确认并取消                               | 红色按钮要看清。垃圾桶会删除新文件，恢复按钮能找回误删的文件。   | Watch the red buttons. The trash can deletes new files. Restore brings back deleted ones.           |
| 07:12.066–07:18.100 | 160–162 | 预览批量操作 · 按类型批量操作和悬停数量标签预览                                             | 点这三个小点，停在数字上。先看会动到哪些文件。                   | Open the three-dot menu. Hover over a count to see exactly which files it covers.                   |
| 07:18.100–07:24.600 | 163–164 | 只处理筛选结果 · 指向跳过新增和副本与当前筛选输入框                                         | 这里能跳过新增和副本。加了筛选，就只处理筛选出来的文件。         | You can skip new files and copies. With a filter on, only matching files are included.              |
| 07:24.600–07:32.266 | 165–168 | 丢弃前确认 · 展示批量丢弃确认并取消，文件全部保留                                           | 别拿丢弃当取消暂存。丢弃全部改动，连新文件也会删。这里取消。     | Discard is different. Discarding all changes can delete new files too. Let’s cancel.                |
| 07:32.266–07:38.800 | 169–172 | 按类型暂存与撤回 · 实拍两份修改按类型暂存、取消暂存并核对原文件                             | 只暂存修改过的两份文件。选错了，在上面按类型取消暂存。           | Stage just the two modified files. Change your mind? Unstage that group above.                      |
| 07:38.800–07:46.000 | 173–176 | 分组按钮只处理筛选结果 · 筛选 menu 后只暂存修改，清除筛选，核对 menu 已暂存且 refill 未暂存 | 在筛选框里输入 menu。点修改组的加号，就只会暂存这一项。          | Now filter for menu. Click plus for modified files. Only the matching edit gets staged.             |
| 07:46.000–07:52.000 | 177–178 | 拦住第二杯 · 合并差异展示 limit 和 guard                                                    | 上限改成一，还得加上这句判断，才能拦住第二杯。                   | The limit is one. This check is what actually stops a second refill.                                |
| 07:52.000–07:57.866 | 179–180 | 预览上限 · Git 配置的文本与图片预览上限                                                     | 要是差异太大，可以在配置里调整预览的行数和大小。                 | For a big diff, set size and line limits in the preview settings.                                   |
| 07:57.866–08:03.566 | 181–184 | 并排对比 · 忽略空白 · 差异菜单展开切换                                                      | 左右对比看新旧版本，空白改动也可以暂时隐藏。                     | Compare versions side by side, or hide whitespace noise.                                            |
| 08:03.566–08:08.300 | 185–186 | 修改分开交 · 合并视图下选取和不选的部分                                                     | 我还删掉了姓名里的空格。这行先留着。                             | I trimmed some customer names too. That cleanup can wait.                                           |
| 08:08.300–08:14.000 | 187–190 | 按行与按块暂存 · 按行选择和暂存按钮，保留未选变更                                           | 只选修复的这几行，点暂存。也可以整块暂存。                       | Select and stage just the lines you fixed. Or stage a whole hunk.                                   |
| 08:14.000–08:20.500 | 191–193 | 同一个文件，两种状态 · 同文件两个状态和未暂存的 trim 改动                                   | 同一份文件，上下各出现一次。修复和重构就分开了。                 | One file, two lists. I staged the fix and left the names alone.                                     |
| 08:20.500–08:26.433 | 194–197 | 暂存与取消暂存 · 勾选测试，取消暂存后再勾选                                                 | 勾上回归测试。暂存错了，取消暂存，文件还在。                     | Include the test. Unstage a file to take it out without losing it.                                  |
| 08:26.433–08:32.700 | 198–201 | 全局提交作者 · 从配置进入作者页，全局设置展示姓名与邮箱                                     | 点配置，选作者。打开全局，填写姓名和邮箱。                       | Before committing, open Configuration and choose Author. Set your global name and email.            |
| 08:32.700–08:39.533 | 202–204 | 给项目单独设置 · 项目级开关，说明仓库就近取值                                               | 公司项目要用工作邮箱？回到当前项目，关掉使用全局身份。           | Need a work email? Switch to Project and turn off Use global identity.                              |
| 08:39.533–08:46.533 | 205–207 | 项目优先，全局兜底 · 保存项目邮箱，显示保存成功                                             | 填好保存。这个仓库优先用工作邮箱，别的项目照旧。                 | Enter your work email and save. This repository uses it. Other projects keep their defaults.        |
| 08:46.533–08:53.200 | 208–209 | 按仓库设置身份 · 身份配置的项目覆盖和签名                                                   | 白天上班，晚上写自己的项目？作者和签名可以按仓库设置。           | Work by day, side projects by night? Set the author and signing key per repo.                       |
| 08:53.200–08:59.633 | 210–211 | 署名、签名与登录 · 签名设置页，强调作者身份与认证账号分别配置                               | 签名需要密钥。填好作者信息，也不代表登录了远程账号。             | Set up a signing key before you sign. Your commit author doesn’t sign you into the remote account.  |
| 08:59.633–09:06.033 | 212–215 | 临时提交作者 · 打开提交作者弹窗，显示两级默认值，切换为其他作者                             | 临时换个署名？点提交框上面的名字，选「使用其他作者」。           | Need a temporary author? Click the name above the message and choose Use alternative author.        |
| 09:06.033–09:13.533 | 216–219 | 临时身份只在当前标签生效 · 临时身份填入演示邮箱并保存                                       | 这份署名只跟着当前标签。关掉标签就清除，配置文件也不会改。       | The override lasts for this tab. Closing it clears the override and leaves Git config untouched.    |
| 09:13.533–09:19.233 | 220–222 | 提交选项与历史 · 提交选项与说明历史                                                         | 提交选项里可以签名。常用的提交说明也能复用。                     | Use commit options to sign the change, or reuse a previous message.                                 |
| 09:19.233–09:25.066 | 223     | 默认运行提交钩子 · 普通新提交的钩子选项默认关闭                                             | 普通提交会运行项目钩子。比如，自动检查代码格式。                 | New commits run project hooks by default. One might check your formatting.                          |
| 09:25.066–09:31.466 | 224–226 | 绕过提交钩子 · 测试库中点选绕过提交钩子并展示提交按钮状态                                   | 练习库里，演示一次绕过。勾上它，提交按钮会出现红色虚线。         | In our practice repo, check Bypass commit hooks. Watch for the red dashed border.                   |
| 09:31.466–09:39.133 | 227–229 | 只影响本次提交 · 临时署名实际提交后钩子选项恢复，下次新提交执行测试钩子                     | 只对这次提交生效。推送有自己的检查。团队要求的检查不能省。       | It applies to this commit. Push has its own checks. Follow your team’s rules.                       |
| 09:39.133–09:45.700 | 230–233 | 恢复默认作者 · 从临时身份切回项目身份                                                       | 要提前切回来，选默认作者。这里又是刚才的工作邮箱了。             | To switch back sooner, choose the default author. There’s the work address again.                   |
| 09:45.700–09:52.933 | 234–235 | 改写历史时的默认行为 · 已提交历史整理与冲突处理选项                                         | 整理已有提交时，默认会跳过钩子。冲突仍要自己处理。               | When rewriting existing commits, GitGT skips hooks by default. Conflicts still need your attention. |
| 09:52.933–09:59.333 | 236     | 第一次推送 · 半选状态                                                                       | 新分支还没上游。推送框里的一横，表示只提交到本地。               | No upstream yet. A dash in the push box keeps this commit local.                                    |
| 09:59.333–10:04.300 | 237–239 | 只交选中的修改 · 提交后的文件状态                                                           | 提交。这一次，只有修复和测试进了历史。                           | Commit. This time only the fix and its test go into history.                                        |
| 10:04.300–10:11.033 | 240     | 文件变成同名目录 · 目录和旧文件同名，修改列表展示删除和新增                                 | 还有个容易踩的坑。原来叫 notes 的文件，现在变成了同名目录。      | Watch out here. The file named notes has become a folder with the same name.                        |
| 10:11.033–10:18.066 | 241–243 | 补齐相关路径 · 真实拦截提示以及原有工作区                                                   | 单独暂存里面的新文件，软件会提醒，把原文件的删除也选上。         | Stage the new file alone and GitGT asks you to include the old file’s deletion too.                 |
| 10:18.066–10:24.100 | 244–246 | 保留完整重命名 · 关闭警告，选择两项暂存，识别 R 重命名                                      | 这次刚好只有这两项。一起暂存，就能看出这是一次改名。             | There are only two changes here. Stage both and Git can see the rename.                             |

### 10:24　插进来的急活 / The interruption

| 时段                | 镜头    | 画面与动作                                                                        | 中文                                                           | English                                                                                     |
| ------------------- | ------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 10:26.366–10:31.566 | 248     | 收银台的呼叫 · 插画小票跳出 TAX 及工作区脏状态                                    | 这时，收银台说，税率也错了。真会挑时间。                       | Now the register has the wrong tax rate. Perfect timing.                                    |
| 10:31.566–10:38.100 | 249–253 | 先贮藏起来 · 填写 stash                                                           | 先给改动起个名字，贮藏起来。没跟踪的新文件还在。               | Name the stash and put your edits aside. Untracked files stay here.                         |
| 10:38.100–10:43.666 | 254–258 | 预览再应用 · 贮藏预览及保留选项                                                   | 回来先看差异，再点应用。贮藏记录还在。                         | Preview what changed. Apply the stash and keep a copy for later.                            |
| 10:43.666–10:49.700 | 259–260 | 管理贮藏记录 · 底栏已贮藏菜单、按项删除                                           | 贮藏多了，从底栏打开列表。确认不再需要，再删掉。               | Find saved stashes in the bottom bar. Drop one only when you’re done with it.               |
| 10:49.700–10:55.100 | 261–263 | 并行处理 · 打开工具栏的工作树列表，定位新建入口                                   | 可我得同时看两个版本。这里用工作树更合适。                     | I need both versions open. That's a job for a worktree.                                     |
| 10:55.100–11:00.866 | 264–267 | 创建工作树 · 创建工作树表单，分支 hotfix/tax                                      | 从主分支创建工作树。分支名和目录都有默认值。                   | Create one from main. GitGT suggests a branch name and folder.                              |
| 11:00.866–11:05.000 | 268–269 | 独立目录 · 新标签激活                                                             | 确认，另一个目录就有了独立的工作区。                           | Confirm. The new folder has its own working files.                                          |
| 11:05.000–11:10.266 | 270–273 | 切换工作树 · 两个工作树的差异对照                                                 | 这边修税率，切回去，原来的改动还在。                           | Fix tax here. Switch back. The original edits are right where we left them.                 |
| 11:10.266–11:16.066 | 274–277 | 关标签，保留文件 · 关闭与重新打开入口                                             | 关闭标签只收起视图。删除工作树要单独确认。                     | Closing the tab leaves the files alone. Removal needs confirmation.                         |
| 11:16.066–11:21.600 | 278–280 | 谁建的工作树？ · 加号任务后切到 Kiosk，鼠标悬停显示外部工作树路径                 | 考考你。刚才明明只建了一个工作树，这个目录哪来的？             | Quick quiz. We only made one worktree. Where did this other directory come from?            |
| 11:21.600–11:28.766 | 281–284 | 外部工作树也能打开 · 外部用 Git 注册的工作树，路径模拟 Codex 目录，定位真实分支名 | 像 Codex 这样的助手，只要建的是标准 Git 工作树，这里就能找到。 | If an agent like Codex creates a standard Git worktree here, it appears in this list.       |
| 11:28.766–11:36.133 | 285–288 | 管理外部工作树 · 关闭视图、重新打开选择列表并右键查看管理操作，保留文件           | 点一下打开，右键可以管理。先确认助手已经停工，再考虑删除。     | Click to open it. Right-click to manage it. Make sure the agent is done before removing it. |

### 11:36　三条变一条 / Three commits, one story

| 时段                | 镜头    | 画面与动作                                                           | 中文                                                         | English                                                                                       |
| ------------------- | ------- | -------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 11:38.400–11:43.933 | 290     | 检查改写范围 · 三条未发布的本地提交                                  | 回到续杯分支。看看我这三条还没推送的提交。                   | Back to refills. Here are my three unpublished commits.                                       |
| 11:43.933–11:49.366 | 291–293 | 三条开发日记 · 近景逐条高亮                                          | 修复、再试一次、终于修好。像不像开发日记？                   | A fix, another try, and finally, success. Quite the diary.                                    |
| 11:49.366–11:56.000 | 294–299 | 修改上次提交 · 演示修改上次提交选项                                  | 漏了文件？暂存它，再勾选「合并到上一次提交」。               | Forgot a file? Stage it and check Amend last commit.                                          |
| 11:56.000–12:01.800 | 300–302 | 修改提交说明 · 编辑提交信息，显示新内容                              | 想改说明？右键这条提交，选「交互式整理提交」。               | To reword a commit, right-click it and choose Edit commits interactively.                     |
| 12:01.800–12:07.766 | 303–307 | 编辑与确认 · 修改单条说明，执行确认                                  | 点「修改说明」，写清楚改了什么。保存，再执行变基。           | Choose Edit message. Say what changed, save it and run the rebase.                            |
| 12:07.766–12:13.966 | 308–310 | 从最早一条开始 · 右键选中整理提交                                    | 三条想压成一条？这回，从最早那条打开同一个窗口。             | Want all three in one? Open the same window on the oldest of the three.                       |
| 12:13.966–12:18.466 | 311–313 | 连续选择三条 · 连续选择首三条                                        | 最近的排在最上面。连选前三条。                               | Newest comes first here. Select the top three in a row.                                       |
| 12:18.466–12:24.500 | 314–316 | 整理顺序与编辑 · 移动、删除、编辑列                                  | 上移、下移、删除，或者勾选编辑，中途停下改代码。             | You can reorder or drop commits. Check Edit to pause and change the code.                     |
| 12:24.500–12:31.100 | 317–320 | 与前一提交合并 · 压缩组形成与展开                                    | 点「与前一提交合并」。收起是一组，展开就能逐条看。           | Choose Squash with previous commit. Expand the group to check each entry.                     |
| 12:31.100–12:36.666 | 321–322 | 保留原始记录 · 显示自动生成的说明                                    | 说明里保留了原来的短编号和标题，可以直接改。                 | You can edit the list of short IDs and titles in the message.                                 |
| 12:36.666–12:41.966 | 323–326 | 写好一行标题 · 编辑最终消息                                          | 把标题写清楚，每笔订单只能免费续杯一次。                     | Give it a useful title. One free refill per order.                                            |
| 12:41.966–12:48.766 | 327–328 | 只改未共享的历史 · 变基确认和恢复引用                                | 执行前再看范围。改写会换提交编号，别擅改共享历史。           | Check the range. Rewriting changes IDs. Don't rewrite shared history on your own.             |
| 12:48.766–12:54.566 | 329–331 | 三条变一条 · 图上三条收成一条                                        | 执行。三条提交，变成一条。咖啡还没凉。                       | Run it. Three commits become one. The coffee's still warm.                                    |
| 12:54.566–12:59.966 | 332–334 | 找回旧提交 · 工作树记录和恢复点                                      | 想找回原稿？打开「找回旧提交」，选一条记录。                 | Need an earlier draft? Open commit recovery and pick an entry.                                |
| 12:59.966–13:05.766 | 335–339 | 恢复到新分支 · 恢复差异与新建分支                                    | 对比后，从旧提交创建分支。当前分支不用动。                   | Compare the two versions. Create a branch from the old one and stay where you are.            |
| 13:05.766–13:12.066 | 340–342 | 只借一条改动 · feature/pickup 有接单说明和早午餐两条提交，只需第一条 | 自助点单版只要东街店的接单说明。早午餐？今天还没开卖。       | The kiosk only needs the pickup notes. Brunch? We’re not serving that yet.                    |
| 13:12.066–13:18.400 | 343–345 | 挑拣到当前分支 · 确认接收分支 release/kiosk，右键东街店那条提交      | 先切到接收改动的分支。右键要借的那条提交，选挑拣。           | Check out the receiving branch first. Right-click the commit you want and choose Cherry-pick. |
| 13:18.400–13:25.166 | 346–349 | 保留来源编号 · 勾选来源提交 ID，执行并核对新提交和父提交             | 带上来源编号，方便以后追溯。确认，当前分支就多了一条。       | Keep the source ID for traceability. Confirm, and the current branch gains a commit.          |
| 13:25.166–13:32.966 | 350–354 | 回滚，保留历史 · 在演示分支回滚挑拣结果，新增撤销记录                | 如果已经发布的修改需要撤回，试试回滚。它会再加一条反向提交。 | To undo a published change, try Reverse commit. It adds a new commit that undoes the change.  |
| 13:32.966–13:39.033 | 355–357 | 先核对重置模式 · 重置模式，仅预览取消                                | 重置会移动分支。尤其是硬重置，先确认会丢什么。               | Reset moves the branch. Check what a hard reset would discard.                                |
| 13:39.033–13:45.566 | 358–360 | 给分支换个起点 · 开发分支 mia/notes 与 main 各一条，右键目标基底     | 整条开发分支要跟上主线呢？留在开发分支，右键主分支。         | Need to catch up with main? Stay on your feature branch and right-click main.                 |
| 13:45.566–13:52.833 | 361–363 | 确认基底和方向 · 变基方向、明确当前分支和基底，完成真实变基          | 看清方向。这条分支独有的提交，会接在主线最新版本之后。       | Check the direction. Git replays the current branch’s own commits on top of main.             |

### 13:52　合并前先看清 / Review before merging

| 时段                | 镜头    | 画面与动作                                                | 中文                                                   | English                                                                                           |
| ------------------- | ------- | --------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 13:55.100–14:00.033 | 365     | 对比两端 · 浏览分叉的历史，停在同事的 feature/sign 分支   | 同事也改了菜单。先看看，我们到底差在哪儿。             | Somebody else changed the menu. How far apart are we?                                             |
| 14:00.033–14:06.600 | 366–367 | 从分支或提交打开对比 · 从历史中两条分支到分支右键对比入口 | 右键分支，选对比。或者在历史里选中两条提交，右键对比。 | Right-click a branch and choose Compare. Or select two commits in History and compare them there. |
| 14:06.600–14:10.700 | 368–369 | 两端差异 · 两端差异和换向                                 | 两端差异，比较两个版本现在的文件。                     | Compare the two tips to see how the files differ today.                                           |
| 14:10.700–14:17.600 | 370–372 | 自共同起点审查 · 分支审查图例                             | 换到分支审查。中间是共同起点，两边是各自的提交。       | In branch review, the fork marks common ground. Each side has its own commits.                    |
| 14:17.600–14:23.666 | 373–375 | 交换对比方向 · 交换对比方向                               | 这里只看右边从分叉以来的变化。交换两边，就换了视角。   | See what the right branch introduced. Swap sides to reverse the question.                         |
| 14:23.666–14:28.933 | 376–377 | 含未跟踪文件 · 工作区对比                                 | 工作区对比，还能看没提交的改动和新文件。               | Compare your working tree too, including files Git hasn't tracked yet.                            |
| 14:28.933–14:34.700 | 378–380 | 两侧逐行归属 · 逐行归属版本切换                           | 看不懂某一行，就切到逐行归属，两边都能查。             | Wondering about a line? Check who wrote it on either side.                                        |
| 14:34.700–14:39.833 | 381–383 | 冲突预判 · 合并预判冲突路径                               | 准备合并，先看冲突预判。果然，菜单撞车了。             | Look at the merge preview. Sure enough, we both touched the menu.                                 |
| 14:39.833–14:45.833 | 384–385 | 同一行，两种写法 · 实际文本冲突                           | 一边说，会员免费续杯。另一边说，每单只能续一杯。       | One sign promises members free refills. Ours allows just one per order.                           |
| 14:45.833–14:50.833 | 386–387 | 定位剩余冲突 · 导航和剩余数                               | 这里能看还有几处冲突，也能跳到下一处。                 | This counter tracks the remaining conflicts. Jump straight to the next one.                       |
| 14:50.833–14:57.066 | 388–389 | 按块选择 · 选择一侧                                       | 按块选一侧，或者保留双方。菜单就别印两遍了。           | Choose either side or keep both per block. One sign is plenty.                                    |
| 14:57.066–15:02.533 | 390–393 | 完成或中止 · 暂存解决结果与继续操作                       | 核对结果，提交并完成合并。需要退回也能中止。           | Check the result, then commit to finish the merge. You can also abort.                            |

### 15:02　小心送错门 / Push to the right place

| 时段                | 镜头    | 画面与动作                                                                    | 中文                                                           | English                                                                                              |
| ------------------- | ------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 15:04.800–15:10.366 | 395–399 | 两个远端 · 仓库配置的多远端列表                                               | 门店一个库，备份一个库。推送前，先看地址。                     | We have a shop remote and a mirror. Check the address first.                                         |
| 15:10.366–15:15.800 | 400–401 | 独立推拉地址 · 查看拉取和推送地址列表                                         | 同一个远端，拉取和推送，可以用不同的地址。                     | Each remote can have separate fetch and push URLs.                                                   |
| 15:15.800–15:21.266 | 402–403 | 按项目管理刷新 · 项目刷新选项                                                 | 刷新时要不要获取所有远端，也能按项目设置。                     | You can choose whether a refresh should fetch every remote for this project.                         |
| 15:21.266–15:26.166 | 404–406 | 获取引用 · 获取选项                                                           | 先获取远端引用，工作文件保持原样。                             | Fetch updates remote references and leaves the working files alone.                                  |
| 15:26.166–15:32.500 | 407–409 | 推送的方向 · 推送方向预览                                                     | 推送时，顺着箭头读一遍。从本地哪条，到远端哪条？               | Read the push arrow out loud. Which local branch goes where?                                         |
| 15:32.500–15:38.933 | 410–414 | 建立或更换跟踪 · 推送与跟踪选项                                               | 首次推送可以设置上游，之后也能更换或解除跟踪。                 | Track the remote branch on your first push. You can switch or stop tracking later.                   |
| 15:38.933–15:45.300 | 415–417 | 首次推送的目标 · 另一个练习分支 docs/refill 半选到选中，提示首次推送目标      | 还记得提交框里那一横吗？要首次推送，点一下，看看目标。         | Remember the dash in the push box? Click it to preview your first push.                              |
| 15:45.300–15:52.133 | 418–421 | 成功后才建立跟踪 · 首次推送成功，图上出现上游标记                             | 确认提交并推送。成功之后，本地分支就跟踪这个远端分支了。       | Commit and push. Once it succeeds, the local branch tracks its remote counterpart.                   |
| 15:52.133–15:57.366 | 422–423 | 一次推多条分支 · 两个本地分支到同一个远端的方向提示                           | 一次推两条？停在箭头上，逐对核对目标。                         | Pushing two branches? Hover over the arrow and check each destination.                               |
| 15:57.366–16:04.766 | 424–425 | 个人分支改写以后 · mia/menu 已推送后修改说明，查看两个不同的提交编号          | 我的个人分支推过一次，后来又改了提交说明。现在两边的编号不同。 | I pushed my own branch, then edited the commit message. Now the IDs differ.                          |
| 16:04.766–16:12.233 | 426–429 | 强制推送前先核对 · 演示只选中 mia/menu，选择租约保护的强制推送                | 确定旧历史可以替换，再选强制推送。先核对目标，别动共享主线。   | Only force push if replacing that history is intentional. Check the target. Leave shared main alone. |
| 16:12.233–16:19.733 | 430–432 | 租约保护 · 确认风险，隔离裸库接收更新，图上分支汇合                           | 它有租约保护。远端还在刚才核对的位置，才会接受这次改写。       | A lease checks the remote tip. This rewrite goes through only if the tip still matches.              |
| 16:19.733–16:27.733 | 433–436 | 远端被别人更新了 · 第二次打开确认后由另一份副本推进上游，真实 stale info 错误 | 再试一次。我还没点确认，同事就抢先推了一条。看，推送被拒绝了。 | Try again. This time a teammate pushes just before I confirm. Our push is rejected.                  |
| 16:27.733–16:34.533 | 437–441 | 先获取，再复核 · 关闭错误、重新获取、悬停落后标记查看同事更新                 | 先别再推。点获取，看看同事改了什么。哦，东街店提前打烊。       | Don’t rush to retry. Fetch and inspect their commit. Ah, East Street is closing early.               |
| 16:34.533–16:41.200 | 442–444 | 先看双方各自多了什么 · 领先和落后预览                                         | 现在双方各多出一条提交。鼠标移到箭头上，先看内容。             | Now each side has one new commit. Hover over the arrows to preview both.                             |
| 16:41.200–16:46.766 | 445–447 | 选来源与合并方式 · 拉取来源与方向预览                                         | 拉取时选来源和分支，确认是合并还是变基。                       | For a pull, choose the source branch, then merge or rebase.                                          |

### 16:46　Pull 实验 / Pull lab

| 时段                | 镜头    | 画面与动作                                                              | 中文                                                       | English                                                                               |
| ------------------- | ------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 16:46.766–16:53.166 | 448     | 拉取，为什么多了一条？ · 用实测提交 ID 标出共同起点、本地和上游         | 拉一次，怎么多了一条提交？我们用同一个起点，走两遍。       | Why did one pull add a commit? Let’s start from the same place twice.                 |
| 16:53.166–16:59.466 | 449–450 | 先核对自己的默认值 · 聚焦全局的「立即提交合并的更改」与「合并时不快进」 | 先看拉取配置。每个人的设置可能不同。留意这两个开关。       | Check your pull settings first. Defaults can vary. Look closely at these two options. |
| 16:59.466–17:06.366 | 451–452 | 分叉的两条提交 · 定位菜单和东街店各自领先的一条提交                     | 我改了菜单，东街店改了接单说明。从这里开始，历史分叉了。   | I changed the menu. East Street added pickup notes. Our histories have split.         |
| 17:06.366–17:12.100 | 453–455 | 合并后自动提交 · 选中立即提交，说明此开关只控制提交时机                 | 先看合并。第一项管的是合并后是否自动提交。                 | First, merge. This first box controls whether a merge is committed automatically.     |
| 17:12.100–17:19.000 | 456–458 | 合并 · 保留两条路径 · 未选变基，实际合并后图上多一条双亲提交            | 这次双方都改了。保留两条记录，再加一条合并提交。           | Both sides have changed. Git keeps both commits and adds a merge commit.              |
| 17:19.000–17:25.033 | 459–461 | 重来一次 · 同样的分叉 · 第二份副本有完全相同的两个起点                  | 回到同一个起点。菜单这条还没推送，可以试试变基。           | Back to the same starting point. My menu change is still local. Let’s try a rebase.   |
| 17:25.033–17:30.466 | 462–464 | 使用变基代替合并 · 切换到变基，查看底部方向后执行                       | 勾选最下面的变基选项。核对分支，再点确定。                 | Check Rebase instead of merge. Verify the branches, then click OK.                    |
| 17:30.466–17:37.533 | 465–466 | 变基 · 本地提交接在后面 · 真实历史图和变基后的新提交编号                | 先是东街店，再是我。我的提交换了编号，历史排成一条线。     | My commit now follows East Street. New commit ID, one straight line.                  |
| 17:37.533–17:43.633 | 467     | 相同文件，不同历史 · 两份工作树根树哈希完全相同，动画比较图线和真实编号 | 两边最后的文件完全一样。看图，区别就在这里。               | Both versions have exactly the same files. Look at the difference in the graph.       |
| 17:43.633–17:49.866 | 468–471 | 只有远端更新 · 本地落后一个提交，保留自动提交选项，完成快进             | 如果只有远端更新呢？分支往前挪一步，这叫快进。             | What if only the remote changed? Moving the branch forward is a fast-forward.         |
| 17:49.866–17:56.433 | 472–475 | 即使能快进也创建提交 · 换到同一落后状态，实测禁用快进选项               | 勾上第三项，即使能快进，也会多出一条合并提交。             | Check the third box and Git adds a merge commit even when it could fast-forward.      |
| 17:56.433–18:02.700 | 476     | 快进与非快进 · 相同上游位置，图解快进和显式非快进                       | 这项留空，就能正常快进。前提是本地没有分叉。               | Leave that box off to allow a fast-forward. It only works if you haven’t diverged.    |
| 18:02.700–18:10.933 | 477     | 先看是否已经共享 · 用图解总结共享历史和未公开提交的选择                 | 已经共享的提交，别擅自变基。团队想保留分叉过程，就用合并。 | Avoid rebasing shared work. Merge when the team wants to keep the branch history.     |

### 18:10　标签与源码 ZIP / Tags and source ZIP

| 时段                | 镜头    | 画面与动作                                                                                    | 中文                                                       | English                                                                                      |
| ------------------- | ------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 18:10.933–18:16.733 | 478–482 | 创建本地标签 · 本地创建标签与远端选项                                                         | 给这个版本打个标签。要推到远端，就在这里勾选。             | Tag this version. Choose explicitly where to publish the tag.                                |
| 18:16.733–18:22.900 | 483–487 | 查找与推送标签 · 搜索 v1.3、标签右键菜单                                                      | 底栏还能搜标签。右键就能对比、检出、推送或删除。           | Search tags from the bottom bar. Right-click to compare, check out, push or delete.          |
| 18:22.900–18:29.400 | 488–491 | 确认同步影响 · 同步标签预览                                                                   | 同步以远端为准。这个本地标签会被删掉，先取消。             | Tag sync follows the remote. It would delete our local tag, so let’s cancel.                 |
| 18:29.400–18:34.700 | 492–493 | 导出指定提交 · 导出指定版本                                                                   | 老板只想看源码。右键指定提交，导出 ZIP。                   | The boss just wants the source. Right-click the commit and export a ZIP.                     |
| 18:34.700–18:42.133 | 494–497 | 在左上角查看或取消 · 由菜单到左上角取消与成功提示，模拟保存对话框响应，按所选提交验证真实 ZIP | 选好保存位置，左上角会显示进度。完成之前，可以点取消导出。 | Choose a destination. The top left shows progress and lets you cancel while the export runs. |
| 18:42.133–18:48.566 | 498     | 快照里有什么 · 按演示提交的 git archive 结果绘制文件清单，未提交的测试草稿排除在外            | 导出的是当时的快照。桌上那份草稿不会混进去。               | It's a snapshot of that commit. Today's scratch files stay out.                              |

### 18:48　不克隆也能查店 / Review without cloning

| 时段                | 镜头    | 画面与动作                                                     | 中文                                                           | English                                                                                                    |
| ------------------- | ------- | -------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 18:50.833–18:56.033 | 500–501 | 添加远程分组 · 进入添加远程分组                                | 另一家分店也报了问题。先别急着克隆仓库。                       | Another shop reports trouble. Let’s check before cloning the project.                                      |
| 18:56.033–19:01.066 | 502–504 | 沿用已有账号 · 分组名、已有身份                                | 点加号，添加远程分组。账号沿用 Git 配置。                      | Choose Add remote group. Use an identity from Git settings.                                                |
| 19:01.066–19:05.366 | 505     | 三个托管平台 · 平台名与认证入口                                | 可以连接 GitHub、Gitee 和 GitLab。                             | Connect to GitHub, Gitee or GitLab.                                                                        |
| 19:05.366–19:10.766 | 506–507 | 区分两种权限 · HTTPS、令牌、SSH 标签页                         | 推送代码和查看平台讨论，用的是两套权限。                       | Pushing code and reading discussions use different permissions.                                            |
| 19:10.766–19:16.633 | 508–510 | 复用已存凭据 · 空密码提示与测试连接按钮                        | 测试已保存的凭据时，密码这一栏留空就可以。                     | Using HTTPS? Leave the password blank to test your saved credentials.                                      |
| 19:16.633–19:21.966 | 511–512 | SSH 与密钥 · SSH 配置、当前有效程序和代理的密钥路径            | 这里能看生效的配置，还能查到代理加载的公钥。                   | For SSH, check the active settings and the keys loaded in your agent.                                      |
| 19:21.966–19:29.366 | 513–514 | 确认 SSH 的作用范围 · SSH 密钥文件、可选配置文件和恢复默认设置 | 改全局配置要当心。终端和别的项目，也可能受到影响。             | Check the scope first. Choosing a key or config file globally can affect your terminal and other projects. |
| 19:29.366–19:35.266 | 515–517 | 获取令牌与测试 · 令牌获取及测试按钮                            | 已有授权可以复用。缺令牌时，从这里打开平台页面。               | Reuse working credentials, or open the platform's token page here.                                         |
| 19:35.266–19:42.666 | 518     | 平台权限 · 配置平台访问令牌时按项目授权，说明只读限制          | 私有仓库要给令牌对应的权限。只看公开仓库，能用的功能会少一些。 | Give the token access to the private repos you need. Public read-only access has fewer features.           |
| 19:42.666–19:48.266 | 519–522 | 个人、协作与组织 · 仓库选择器与组织下拉                        | 在 GitHub，个人、协作、组织，三类仓库可以分开看。              | On GitHub, browse your own repos, shared projects and organization repos.                                  |
| 19:48.266–19:53.833 | 523–527 | 选择并创建 · 半选、创建与远程首页                              | 搜索，勾选，创建。首页只放这组项目。                           | Search, select and create. Your group has its own home.                                                    |
| 19:53.833–20:00.633 | 528–529 | 分组内快速切换 · 分组首页与标题栏提示                          | 找另一个项目，直接搜分组首页。切换仓库，还能点窗口标题。       | Use the group home page to find another project. Click the window title to switch repositories.            |
| 20:00.633–20:07.266 | 530–535 | 重新显示标签 · 隐藏和重新勾选                                  | 标签关了？点主页旁的展示列表，重新勾上。                       | Closed a tab? Open Visible repositories next to Home and check it again.                                   |
| 20:07.266–20:13.266 | 536–539 | 按需加载与同步 · 进入 Brew 仓库与同步                          | 点进项目才加载内容。需要最新数据，就点同步。                   | Content loads when you open a project. Click Sync for a fresh look.                                        |
| 20:13.266–20:19.966 | 540     | 浏览与本地分离 · 分组和提交图，按需读取                        | 保存的是分组和项目清单。远程历史和差异不会写到磁盘。           | The group and project list are saved. Remote history and diffs stay off disk.                              |
| 20:19.966–20:25.833 | 541–544 | 所有分支 · 标签 · 远程分支图                                   | 切到所有分支，打开标签。熟悉的提交图又回来了。                 | Show all branches and tags. There's our familiar graph.                                                    |
| 20:25.833–20:32.266 | 545–547 | 复制提交信息 · 远程历史行右键，区分完整信息与仅复制消息        | 要发给同事？右键复制整条提交信息，也能只复制说明。             | Sharing a commit? Right-click to copy all the information or just the message.                             |
| 20:32.266–20:38.666 | 548–550 | 复制与逐行归属 · 复制菜单及远程逐行归属                        | 复制提交编号，查看差异和逐行归属，都不用先克隆。               | Copy a commit ID, inspect a diff or load Blame without cloning.                                            |
| 20:38.666–20:45.433 | 551–552 | 翻页与导出 · 远程提交图和右键源码导出                          | 远程历史分批加载。右键一条提交，也能导出这个版本的源码。       | Scroll for more remote history. Right-click a commit to export its source as a ZIP.                        |
| 20:45.433–20:53.100 | 553     | 只读讨论与上游 · Issue 列表与只读正文，解释上游来源适用条件    | 问题和评论在这里只读。看派生仓库时，还能按平台信息切到上游。   | Issues and comments are read-only here. On a fork, check upstream if the host lists it.                    |
| 20:53.100–20:58.633 | 554–555 | 问题与评论 · Issue 正文和评论内容                              | 来看看第四十二号问题。店员补了一条关键线索。                   | Look at issue forty-two. The barista left a clue in the comments.                                          |
| 20:58.633–21:03.666 | 556     | 店员的证词 · 放大店员评论                                      | 他说，顾客点了几次？整整五次！                                 | “The customer didn’t tap three times. He tapped five!”                                                     |
| 21:03.666–21:09.366 | 557–559 | 分支、标签与请求 · 分支、标签与请求清单                        | 有权限就能管理分支、标签，还能处理合并请求。                   | With permission, manage branches and tags, and review pull requests.                                       |
| 21:09.366–21:14.433 | 560–562 | 核对合并请求 · PR 详情及变更列表                               | 核对来源、目标和文件改动，再决定合不合。                       | Check the source, target and file changes before merging.                                                  |
| 21:14.433–21:21.400 | 563     | 三种地址 · 仓库信息与地址                                      | 仓库信息里，可以复制网页链接，也能复制两种克隆地址。           | Repository info has the web address and both clone URLs, ready to copy.                                    |
| 21:21.400–21:27.400 | 564–566 | 打开已有副本 · 本地副本与网页地址                              | 右下角能复制地址。有导入过的副本，直接打开本地。               | Copy the URL at bottom right, or open the local copy you imported earlier.                                 |
| 21:27.400–21:32.166 | 567–569 | 预填克隆地址 · 预填克隆表单                                    | 本地还没有？点克隆，地址已经填好了。                           | No local copy yet? Clone it. The address is already filled in.                                             |

### 21:32　找个搭档挑刺 / Ask for a second opinion

| 时段                | 镜头    | 画面与动作                                                                                 | 中文                                                           | English                                                                                           |
| ------------------- | ------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 21:34.433–21:40.000 | 571–573 | 找个搭档 · 打开 AI 设置                                                                    | 轮到最后一道检查。给自己找个敢挑刺的搭档。                     | One last check. Let's bring in a second pair of eyes.                                             |
| 21:40.000–21:45.600 | 574–576 | 选择本机助手 · 已安装 Agent 与选择                                                         | AI 默认关闭。启用后，选本机装好的命令行助手。                  | AI starts off. Enable it and select an installed command-line agent.                              |
| 21:45.600–21:53.733 | 577     | 沿用自己的助手 · 列出开发版支持的十种 Agent。只显示名称，避免暗示已安装或免费调用          | 平时用哪款助手，就接哪款。账号、用量和费用，跟着你选的服务走。 | Bring the agent you already use. Your account, usage limits and fees depend on that service.      |
| 21:53.733–22:00.566 | 578–581 | 检测与测试助手 · 本机助手检测列表与模拟连接结果                                            | 先装好并登录本机助手，再点重新检测。选好模型，点测试。         | Install and sign in to your agent first. Detect it again, choose a model and test the connection. |
| 22:00.566–22:06.133 | 582–586 | 按任务选模型 · 任务模型配置                                                                | 写提交说明和审查代码，可以分别选模型。                         | Pick different models for commit messages and code reviews.                                       |
| 22:06.133–22:13.800 | 587     | 先确认数据如何处理 · 助手与服务商选择，提醒先核对数据处理方式                              | 助手装在你的电脑上。数据如何使用，取决于你选的工具和模型服务。 | The agent runs on your machine. How it handles data depends on the tool and its provider.         |
| 22:13.800–22:19.300 | 588–590 | 暂存后起草说明 · 自动提交说明                                                              | 暂存后，助手会根据这些改动，起草提交说明。                     | Stage the fix. The agent drafts a message from the staged changes.                                |
| 22:19.300–22:23.966 | 591–593 | 采纳并编辑 · 采纳并编辑                                                                    | 按 Tab 采纳，还可以再改。提交由你决定。                        | Press Tab to accept. Edit the draft and decide when to commit.                                    |
| 22:23.966–22:28.966 | 594–596 | 提交前风险检查 · AI 风险检查                                                               | 提交之前再问一句，这个限制还有什么漏洞？                       | Before committing, ask what could still break the limit.                                          |
| 22:28.966–22:35.133 | 597     | 同时读到零 · 响应并发风险定位                                                              | 两次请求同时到达，都可能读到零。糟了，还是两杯。               | Two requests can both read zero at the same time. That’s two refills.                             |
| 22:35.133–22:41.100 | 598–601 | 追问测试方法 · 连续追问并给出测试代码                                                      | 追问怎么测。让两个请求同时来，只能成功一个。                   | Ask for a test. Send two requests together and allow just one to succeed.                         |
| 22:41.100–22:46.633 | 602–604 | 查看用量 · 压缩对话 · 用量统计与压缩会话                                                   | 点这里查看用量。对话太长，可以压缩后继续聊。                   | Check token usage here. When the chat gets long, compact it and carry on.                         |
| 22:46.633–22:52.700 | 605–606 | 对话保留时间 · 展开上下文保留时间下拉列表                                                  | 换工作树，对话也会分开。默认保留三天，可以自己调。             | Each worktree has its own conversations. The default is three days. You can change it.            |
| 22:52.700–22:59.333 | 607–609 | 带着提交提问 · AI 引用和任务菜单                                                           | 把这次提交加进对话。分支对比、冲突分析，也能请它帮忙。         | Attach a commit to the chat. Ask for a branch comparison or help with a conflict.                 |
| 22:59.333–23:06.466 | 610–611 | 工作树与写入确认 · 工作树上下文与写入授权                                                  | 工作树各有自己的对话。助手写入要单独开启，每次都要确认。       | Each worktree has its own chat. Assistant writes need opt-in and confirmation.                    |
| 23:06.466–23:13.333 | 612–616 | 操作助手 · 给出范围 · 在真实操作助手输入请求，模拟返回两步计划                             | 打开操作助手。我只让它暂存价目表，再列出已暂存的文件。         | Switch to AI operations. I’ll ask it to stage only the price list, then show the staged files.    |
| 23:13.333–23:20.266 | 617–619 | 逐次确认写入 · 确认目标路径和分支，真实执行单文件暂存                                      | 先看操作计划。仓库、分支、文件都对，再确认这次写入。           | Review the plan. Check the repository, branch and file before approving the write.                |
| 23:20.266–23:26.166 | 620–621 | 核对结果 · 暂存区结果和未暂存列表，分别从界面与 Git 检查                                   | 核对一下，确实只有这一份。提交和推送还是由你完成。             | Look, just the one file. You still handle the commit and push yourself.                           |
| 23:26.166–23:33.433 | 622–623 | 04-Counter · 旧分支 · 练习项目 04-Counter 的 before 分支，定位实际测试文件                 | 打开练习包里的第四个项目。先别切分支，看看旧版会发生什么。     | Open practice project four. Stay on the before branch to see what goes wrong.                     |
| 23:33.433–23:41.200 | 624     | 练习只需要 Node.js · 练习命令 node tests/taps.mjs。片中额外的 rtk proxy 前缀只来自演示环境 | 装好 Node，在项目终端里运行这一行。我用的命令前缀可以省掉。    | With Node installed, run this in the project terminal. You can leave off my extra prefix.         |
| 23:41.200–23:47.400 | 625–629 | 运行已保存的测试 · 在真实的 04-Counter 练习项目中手动运行测试，核对结果                    | 我把它存进了 Actions。核对项目和命令，点这里就能跑。           | I saved it as an Action. Check the project and the command, then click to run it.                 |
| 23:47.400–23:54.100 | 630     | 修复前的测试 · 根据修复前真实的并发测试结果，动画重现五次领取均打印                        | 先跑修复前的版本。五个请求，打了五张。店员说对了。             | Here’s the old version under test. Five requests, five tickets. The barista was right.            |
| 23:54.100–24:00.966 | 631–634 | 从失败输出找线索 · 在真实失败输出上点 AI 修复错误，传入脚本、状态与输出。回复使用模拟数据  | 测试没通过？把报错交给助手，先找第一条有用的线索。             | When a test fails, ask your agent which part of the error actually matters.                       |
| 24:00.966–24:08.166 | 635–637 | 切到修复版 · 定位助手对断言的解释，双击 main，从实际结果进入修复代码                       | 预期一张，实际五张。回到左边，双击主分支，换成修好的版本。     | One ticket expected, five printed. Double-click main on the left to try the fix.                  |
| 24:08.166–24:14.633 | 638–639 | 一次领取，一次打印 · 订单计数改为单次占用，查看修改后的差异                                | 这次，我把检查和计数合成了一步。谁抢到名额，谁打印。           | I made the check and the update one operation. Only the winner prints a ticket.                   |

### 24:14　打烊前的工具箱 / The closing checklist

| 时段                | 镜头    | 画面与动作                                                                    | 中文                                                         | English                                                                                                       |
| ------------------- | ------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| 24:16.900–24:22.666 | 641–645 | 添加测试命令 · Actions 脚本和演示检测命令                                     | 来做个实验。在 Actions 里，填上并发测试命令。                | Let’s test the fix. I enter the command under Actions.                                                        |
| 24:22.666–24:28.333 | 646–649 | 让助手起草命令 · 用空草稿和 AI 创建 Actions 提示框描述命令，模拟脚本回复      | 也可以点这颗星星。告诉助手，你想跑哪个测试。                 | Or click the sparkle beside Commands. Tell the agent which test to run.                                       |
| 24:28.333–24:34.533 | 650–653 | 读完再运行 · 展示模拟的命令建议和写回草稿后的内容，执行需要自己确认           | 它填好的是草稿。先看懂命令，再决定要不要运行。               | It fills in a draft. Read the command before you decide to run it.                                            |
| 24:34.533–24:40.300 | 654–657 | 保存与运行 · Actions 保存与运行确认                                           | 保存后，每个项目都能用。脚本会在当前项目运行。               | Save it once. The action is available across projects and runs in the current one.                            |
| 24:40.300–24:45.866 | 658–661 | 指定触发条件 · 展示 Actions 的手动与自动触发选项，演示不写入自动触发规则      | 可以手动运行，也能按项目、分支和事件触发。                   | Run it by hand, or set a trigger by project, branch and event.                                                |
| 24:45.866–24:51.966 | 662–664 | 命令历史 · 命令历史与详情                                                     | 排查失败就看命令历史。参数、结果、耗时，都在这里。           | When something fails, inspect the command, output and duration.                                               |
| 24:51.966–24:58.400 | 665–666 | Git-flow 向导 · Git-flow 向导                                                 | 团队定期发版？Git Flow 有功能、发布和热修复三类向导。        | Shipping in releases? Git Flow guides features, releases and hotfixes.                                        |
| 24:58.400–25:04.333 | 667–670 | 子模块与子树 · 子模块与子树                                                   | 共享菜单组件，可以用子模块引用，也能用子树管理。             | Share the menu component as a submodule or manage it as a subtree.                                            |
| 25:04.333–25:09.366 | 671–672 | 图片并排对比 · 图片差异和 LFS 管理                                            | 给海报换个设计。图片也能并排对比。                           | The poster needs a new look. Review the artwork side by side.                                                 |
| 25:09.366–25:14.433 | 673–675 | 跟踪大文件 · Git LFS 文件模式示例                                             | 大文件交给 Git LFS，按文件类型跟踪。                         | Use Git LFS to track large files by type.                                                                     |
| 25:14.433–25:19.533 | 676–678 | 项目快捷入口 · 工具栏                                                         | 文件夹、终端、远端网页，都从当前项目打开。                   | Open the project folder, terminal or remote website right here.                                               |
| 25:19.533–25:26.333 | 679     | 菜单栏快捷入口 · 通用设置的菜单栏入口和可选图标                               | 在 Mac 上，还能开启菜单栏图标，快速打开项目、终端和文件夹。  | On Mac, turn on the menu bar icon for quick access to projects, terminals and folders.                        |
| 25:26.333–25:32.700 | 680     | 选择本地配色 · 外观的配色列表，到浅深色选择                                   | 喜欢浅色还是深色？二十一套配色，选一套看得舒服的。           | Light or dark? Pick from twenty-one color schemes and find one that feels right.                              |
| 25:32.700–25:38.800 | 681–685 | 配色与字号 · 浅深色与字号                                                     | 天黑了，换个配色。界面和代码的字号可以分开调。               | It's getting dark. Choose a palette and size the UI and code separately.                                      |
| 25:38.800–25:43.866 | 686–687 | 两套语言设置 · 通用设置语言与 Git 配置语言                                    | 界面可以换语言。Git 操作区也能单独设置。                     | The app and the Git workspace can use different languages.                                                    |
| 25:43.866–25:51.566 | 688–691 | 启用 AI 后的小美 · 悬停小美，打开聊天面板，双击后在已导入的仓库刷新           | 底下这个小家伙叫小美。点它可以打开对话，双击还能刷新项目。   | Meet MeiMei at the bottom. Click to chat, or double-click to refresh your project.                            |
| 25:51.566–25:58.700 | 692–694 | 自定义提示词 · 自定义提示词、生成提交说明                                     | 也给助手留张便条。写提交说明时，先讲用户能看到的变化。       | I’ll leave my agent a note. Start each commit message with what users will notice.                            |
| 25:58.700–26:05.000 | 695–696 | 导出配置 · 偏好迁移范围                                                       | 换电脑可以导出配置。已存凭据和私钥文件不会跟过去。           | Export your settings for a new machine. Saved credentials and private keys stay behind.                       |
| 26:05.000–26:12.366 | 697     | 偏好迁移范围 · 配置导出和导入范围，同一系统限制                               | 偏好可以导入新机器。同系统还能带上脚本，项目路径留在原机。   | Import your preferences on the new machine. Scripts need the same operating system. Project paths stay local. |
| 26:12.366–26:19.033 | 698–700 | 独立窗口 · 标签和分组移动到新窗口                                             | 最后整理一下。两个项目要并排看，就把一个放到新窗口。         | Time to tidy up. For a side-by-side view, open a project in a new window.                                     |
| 26:19.033–26:25.200 | 701–703 | 切到哪个，查看哪个 · 从运营工具切回门店系统，再点 Brew，展示按需读取的入口    | 十个项目一起开，内存里也不用存十份完整的历史。               | Ten projects open. We don’t need to keep ten full commit histories in memory.                                 |
| 26:25.200–26:31.600 | 704–706 | 设置 · 关于 · 实际设置面板和版本行                                            | 更新在哪儿？点右上角设置，再选关于，就能看到当前版本。       | To check your version, open Settings in the top right, then choose About.                                     |
| 26:31.600–26:38.366 | 707–708 | 自动检查和下载 · 关于页两个更新开关，演示关闭自动下载                         | 默认启动时检查并自动下载。想手动下载，在这里把它关掉。       | By default the app checks and downloads on launch. Turn this off to download manually.                        |
| 26:38.366–26:45.933 | 709–711 | 手动检查更新 · 模拟离线更新源，从检查中到已是最新版本，恢复原设置             | 随时可以点检查更新。新版本验签后，由你确认安装并重启。       | Check for updates anytime. Once the download is verified, you confirm installation and restart.               |
| 26:45.933–26:52.533 | 712–714 | 跨来源找分支 · 底栏查找分支                                                   | 燕麦奶分支在哪？在底栏输入几个字母，本地、远端一起找。       | Where’s the oat milk branch? Type “oat” below to find local and remote matches.                               |
| 26:52.533–26:58.066 | 715–718 | 分支快捷操作 · 分支菜单的检出、重命名和删除                                   | 右键可以切换、改名，或删除。先核对分支名。                   | Right-click to switch, rename or delete. Double-check the branch name first.                                  |
| 26:58.066–27:03.733 | 719–721 | Mac 快速查看 · 文件菜单、macOS 快速查看                                       | 收银日志先不提交。在 Mac 上，右键可以快速查看。              | This register log belongs on my machine. Quick Look is in the menu on Mac.                                    |
| 27:03.733–27:09.700 | 722–724 | 忽略与丢弃 · 丢弃、删除与添加到 .gitignore                                    | 丢弃会丢掉修改。这里选忽略，让日志留在原处。                 | Discard would lose changes. I’ll ignore the log so the file stays where it is.                                |
| 27:09.700–27:14.533 | 725–726 | 只留下忽略规则 · 新增 /register.log 和文件列表                                | 看，日志还在。变化的只是忽略规则。                           | The log is still there. Git just sees a new rule in the ignore file.                                          |
| 27:14.533–27:19.900 | 727–729 | 五次并发点击 · 同一个 04-Counter 在 main 分支复测，实际通过                   | 再跑最后一次。五个请求，一起上。                             | One last run before we close. Five taps at once.                                                              |
| 27:19.900–27:24.600 | 730     | 一张小票 · 根据实际通过的并发测试结果，只打印一张小票                         | 一张小票。好，今天就续到这儿！                               | One ticket. That’s enough refills for today.                                                                  |
| 27:24.600–27:32.166 | 731     | 两次点击，一个好问题 · 把开头的分支和最后的并发结果并置，落在五个请求一张小票 | 切分支，我点两下。五个请求撞在一起会怎样？这句，值得问 AI。  | I can switch branches in two clicks. What happens when five requests hit at once? That’s worth asking AI.     |
| 27:32.166–27:39.133 | 732     | 哪一行？ · 品牌尾卡与项目链接                                                 | 我是米娅。下次谁再说只加一个字，我先问，哪一行？             | I'm Mia. Next time someone says “one tiny change,” I'll ask, “Which line?”                                    |
| 27:39.133–27:46.600 | 733     | 你平时怎么用 Git？ · 征集使用习惯。给出官网与源码地址，邀请反馈               | 你平时怎么用 Git？命令行、编辑器、图形客户端，还是先问助手？ | How do you use Git? The terminal, your editor, a Git app, or do you ask AI first?                             |

### 27:46　官网与源码仓库 / Website and source

| 时段                | 镜头 | 画面与动作                                                              | 中文                                                           | English                                                                           |
| ------------------- | ---- | ----------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 27:46.600–27:53.800 | 734  | 官网与源码仓库 · 分两行介绍官网和 GitHub 仓库，最后定格五秒完整下载海报 | 到官网下载 GitGT。想看源码、提建议，欢迎来我们的 GitHub 仓库。 | Download GitGT from our website. For source code or feedback, visit us on GitHub. |

片尾 27:53.800 至 27:58.800　静态海报展示官网和源码仓库地址，共 150 帧。

### 教学版逐镜操作

| 镜号 | 起点      | 画面                     | 操作      |
| ---- | --------- | ------------------------ | --------- |
| 1    | 00:00.000 | 认识 GitGT               | 图解      |
| 2    | 00:06.633 | 看历史，挑选要提交的行   | 停留      |
| 3    | 00:08.966 | 看历史，挑选要提交的行   | 停留      |
| 4    | 00:10.333 | 看历史，挑选要提交的行   | 点击      |
| 5    | 00:12.233 | 看历史，挑选要提交的行   | 点击      |
| 6    | 00:13.700 | 免费使用                 | 图解      |
| 7    | 00:21.166 | 官网与下载               | 停留      |
| 8    | 00:27.966 | 选择安装包               | 停留      |
| 9    | 00:35.166 | 检查系统 Git             | 图解      |
| 10   | 00:43.166 | 安装系统 Git             | 图解      |
| 11   | 00:50.633 | 在 Windows 安装 GitGT    | 图解      |
| 12   | 00:56.900 | 在 Mac 安装 GitGT        | 图解      |
| 13   | 01:03.333 | 首次打开                 | 图解      |
| 14   | 01:12.066 | 核对来源与校验值         | 停留      |
| 15   | 01:20.500 | 核对 SHA-256             | 图解      |
| 16   | 01:28.900 | 哪些情况要停止           | 图解      |
| 17   | 01:37.366 | 苹果菜单与系统设置       | 图解      |
| 18   | 01:44.533 | 隐私与安全性             | 图解      |
| 19   | 01:51.166 | 只确认打开 GitGT         | 图解      |
| 20   | 01:58.733 | 项目目录权限             | 图解      |
| 21   | 02:06.700 | 管理文件夹授权           | 图解      |
| 22   | 02:14.400 | 从点击到提交             | 图解      |
| 23   | 02:22.733 | 软件架构                 | 图解      |
| 24   | 02:29.866 | 按需加载                 | 图解      |
| 25   | 02:37.033 | Rust 与系统 Git          | 图解      |
| 26   | 02:44.200 | 还需要图形界面吗？       | 图解      |
| 27   | 02:49.066 | 提示词还没打完           | 悬停      |
| 28   | 02:50.366 | 提示词还没打完           | 点击      |
| 29   | 02:51.566 | 提示词还没打完           | 输入      |
| 30   | 02:52.433 | 提示词还没打完           | 输入      |
| 31   | 02:53.333 | 提示词还没打完           | 输入      |
| 32   | 02:54.200 | 提示词还没打完           | 输入      |
| 33   | 02:55.066 | 提示词还没打完           | 输入      |
| 34   | 02:56.766 | 双击切换本地分支         | 停留      |
| 35   | 02:57.866 | 双击切换本地分支         | 悬停      |
| 36   | 02:58.666 | 双击切换本地分支         | 点击      |
| 37   | 03:00.066 | 双击切换本地分支         | 停留      |
| 38   | 03:01.933 | 留个问题                 | 图解      |
| 39   | 03:07.500 | 周五傍晚                 | 图解      |
| 40   | 03:12.566 | 多了一个字               | 图解      |
| 41   | 03:16.400 | 一单三张                 | 图解      |
| 42   | 03:21.433 | 第 42 号订单             | 图解      |
| 43   | 03:25.900 | 咖啡店练习项目           | 图解      |
| 44   | 03:31.633 | 先看版本说明             | 图解      |
| 45   | 03:37.733 | 这节课怎么用             | 图解      |
| 46   | 03:45.166 | 过场                     | 图解      |
| 47   | 03:47.433 | 点单系统                 | 停留      |
| 48   | 03:51.866 | 欢迎页                   | 悬停      |
| 49   | 03:53.600 | 欢迎页                   | 悬停      |
| 50   | 03:55.333 | 欢迎页                   | 悬停      |
| 51   | 03:57.066 | 打开已有仓库             | 悬停      |
| 52   | 03:58.333 | 打开已有仓库             | 悬停      |
| 53   | 04:00.533 | 打开已有仓库             | 停留      |
| 54   | 04:02.733 | 新建空仓库               | 停留      |
| 55   | 04:04.300 | 新建空仓库               | 悬停      |
| 56   | 04:06.600 | 新建空仓库               | 停留      |
| 57   | 04:09.333 | 从地址克隆               | 停留      |
| 58   | 04:10.566 | 从地址克隆               | 停留      |
| 59   | 04:12.000 | 从地址克隆               | 输入      |
| 60   | 04:13.933 | 从地址克隆               | 点击      |
| 61   | 04:15.400 | 目录、分支和子模块       | 点击      |
| 62   | 04:16.666 | 目录、分支和子模块       | 输入      |
| 63   | 04:18.266 | 目录、分支和子模块       | 悬停      |
| 64   | 04:19.600 | 目录、分支和子模块       | 悬停      |
| 65   | 04:20.666 | 目录、分支和子模块       | 停留      |
| 66   | 04:22.200 | 批量导入                 | 悬停      |
| 67   | 04:22.833 | 批量导入                 | 点击      |
| 68   | 04:24.433 | 批量导入                 | 点击      |
| 69   | 04:25.366 | 批量导入                 | 点击      |
| 70   | 04:26.433 | 批量导入                 | 点击      |
| 71   | 04:27.766 | 分组与置顶               | 停留      |
| 72   | 04:28.666 | 分组与置顶               | 停留      |
| 73   | 04:29.733 | 分组与置顶               | 右键      |
| 74   | 04:31.366 | 分组与置顶               | 点击      |
| 75   | 04:32.733 | 分组与置顶               | 点击      |
| 76   | 04:33.900 | 两排标签，十个仓库       | 停留      |
| 77   | 04:35.400 | 两排标签，十个仓库       | 点击      |
| 78   | 04:36.600 | 两排标签，十个仓库       | 悬停      |
| 79   | 04:37.666 | 两排标签，十个仓库       | 点击      |
| 80   | 04:39.133 | 两排标签，十个仓库       | 点击      |
| 81   | 04:40.533 | 拖动排序与分窗           | 停留      |
| 82   | 04:44.433 | 拖动排序与分窗           | 停留      |
| 83   | 04:47.933 | 快速切换                 | 悬停      |
| 84   | 04:48.900 | 快速切换                 | 停留      |
| 85   | 04:50.866 | 快速切换                 | 输入      |
| 86   | 04:52.966 | 认识工作区               | 停留      |
| 87   | 04:54.200 | 认识工作区               | 停留      |
| 88   | 04:55.600 | 认识工作区               | 停留      |
| 89   | 04:56.933 | 认识工作区               | 停留      |
| 90   | 04:58.433 | 提交图                   | 停留      |
| 91   | 05:00.966 | 提交图                   | 悬停      |
| 92   | 05:04.100 | 长列表按需显示           | 停留      |
| 93   | 05:11.500 | 从提交到差异             | 停留      |
| 94   | 05:12.866 | 从提交到差异             | 点击      |
| 95   | 05:15.000 | 从提交到差异             | 悬停      |
| 96   | 05:18.166 | 来源、密度与时间         | 停留      |
| 97   | 05:19.500 | 来源、密度与时间         | 点击      |
| 98   | 05:20.366 | 来源、密度与时间         | 点击      |
| 99   | 05:21.633 | 来源、密度与时间         | 点击      |
| 100  | 05:22.433 | 来源、密度与时间         | 点击      |
| 101  | 05:23.766 | 来源、密度与时间         | 点击      |
| 102  | 05:24.800 | 锁住筛选                 | 悬停      |
| 103  | 05:25.533 | 锁住筛选                 | 点击      |
| 104  | 05:27.200 | 锁住筛选                 | 点击      |
| 105  | 05:28.633 | 锁住筛选                 | 点击      |
| 106  | 05:29.333 | 加载与筛选               | 停留      |
| 107  | 05:32.700 | 加载与筛选               | 停留      |
| 108  | 05:36.033 | 普通搜索                 | 停留      |
| 109  | 05:42.933 | 搜索代码改动             | 悬停      |
| 110  | 05:43.766 | 搜索代码改动             | 点击      |
| 111  | 05:45.833 | 搜索代码改动             | 点击      |
| 112  | 05:47.600 | 回车搜索 · 正则          | 输入      |
| 113  | 05:48.500 | 回车搜索 · 正则          | Enter     |
| 114  | 05:50.133 | 回车搜索 · 正则          | 点击      |
| 115  | 05:51.333 | 回车搜索 · 正则          | 悬停      |
| 116  | 05:52.666 | 每批 10 条 · Esc 停止    | Enter     |
| 117  | 05:55.300 | 每批 10 条 · Esc 停止    | 停留      |
| 118  | 05:58.200 | 查看结果与定位           | 悬停      |
| 119  | 06:00.233 | 查看结果与定位           | 停留      |
| 120  | 06:02.200 | 查看结果与定位           | 停留      |
| 121  | 06:04.700 | 追踪重命名               | 停留      |
| 122  | 06:05.566 | 追踪重命名               | 右键      |
| 123  | 06:07.333 | 追踪重命名               | 停留      |
| 124  | 06:08.600 | 追踪重命名               | 点击      |
| 125  | 06:09.800 | 逐行归属                 | 停留      |
| 126  | 06:11.133 | 逐行归属                 | 点击      |
| 127  | 06:12.500 | 逐行归属                 | 悬停      |
| 128  | 06:13.633 | 作者揭晓                 | 悬停      |
| 129  | 06:15.866 | 过场                     | 图解      |
| 130  | 06:18.133 | 新建修复分支             | 悬停      |
| 131  | 06:18.866 | 新建修复分支             | 停留      |
| 132  | 06:20.166 | 新建修复分支             | 输入      |
| 133  | 06:21.900 | 新建修复分支             | 悬停      |
| 134  | 06:22.700 | 新建修复分支             | 停留      |
| 135  | 06:24.066 | 工作区与暂存区           | 图解      |
| 136  | 06:31.166 | 上下两个区               | 停留      |
| 137  | 06:33.533 | 上下两个区               | 悬停      |
| 138  | 06:35.200 | 上下两个区               | 悬停      |
| 139  | 06:36.833 | 树形与筛选               | 点击      |
| 140  | 06:38.100 | 树形与筛选               | 点击      |
| 141  | 06:39.166 | 树形与筛选               | 悬停      |
| 142  | 06:40.000 | 树形与筛选               | 输入      |
| 143  | 06:41.500 | 按变更类型分组           | 停留      |
| 144  | 06:42.800 | 按变更类型分组           | 点击      |
| 145  | 06:44.733 | 按变更类型分组           | 点击      |
| 146  | 06:47.633 | 加号暂存整组             | 停留      |
| 147  | 06:49.000 | 加号暂存整组             | 悬停      |
| 148  | 06:50.666 | 加号暂存整组             | 点击      |
| 149  | 06:52.400 | 加号暂存整组             | 点击      |
| 150  | 06:53.766 | 加号暂存整组             | 点击      |
| 151  | 06:55.300 | 选中整组或取消暂存       | 悬停      |
| 152  | 06:57.100 | 选中整组或取消暂存       | 点击      |
| 153  | 06:58.533 | 选中整组或取消暂存       | 右键      |
| 154  | 07:00.366 | 选中整组或取消暂存       | 悬停      |
| 155  | 07:02.233 | 选中整组或取消暂存       | 点击      |
| 156  | 07:04.000 | 删除或恢复前先确认       | 悬停      |
| 157  | 07:06.333 | 删除或恢复前先确认       | 悬停      |
| 158  | 07:08.300 | 删除或恢复前先确认       | 停留      |
| 159  | 07:10.666 | 删除或恢复前先确认       | 点击      |
| 160  | 07:12.066 | 预览批量操作             | 停留      |
| 161  | 07:13.666 | 预览批量操作             | 悬停      |
| 162  | 07:16.200 | 预览批量操作             | 悬停      |
| 163  | 07:18.100 | 只处理筛选结果           | 停留      |
| 164  | 07:21.633 | 只处理筛选结果           | 停留      |
| 165  | 07:24.600 | 丢弃前确认               | 悬停      |
| 166  | 07:26.800 | 丢弃前确认               | 停留      |
| 167  | 07:29.300 | 丢弃前确认               | 停留      |
| 168  | 07:30.700 | 丢弃前确认               | 停留      |
| 169  | 07:32.266 | 按类型暂存与撤回         | 停留      |
| 170  | 07:33.800 | 按类型暂存与撤回         | 点击      |
| 171  | 07:35.400 | 按类型暂存与撤回         | 点击      |
| 172  | 07:37.133 | 按类型暂存与撤回         | 点击      |
| 173  | 07:38.800 | 分组按钮只处理筛选结果   | 停留      |
| 174  | 07:40.733 | 分组按钮只处理筛选结果   | 悬停      |
| 175  | 07:42.466 | 分组按钮只处理筛选结果   | 点击      |
| 176  | 07:43.966 | 分组按钮只处理筛选结果   | 停留      |
| 177  | 07:46.000 | 拦住第二杯               | 点击      |
| 178  | 07:49.233 | 拦住第二杯               | 悬停      |
| 179  | 07:52.000 | 预览上限                 | 停留      |
| 180  | 07:53.800 | 预览上限                 | 点击      |
| 181  | 07:57.866 | 并排对比 · 忽略空白      | 停留      |
| 182  | 07:59.266 | 并排对比 · 忽略空白      | 点击      |
| 183  | 08:00.966 | 并排对比 · 忽略空白      | 悬停      |
| 184  | 08:02.333 | 并排对比 · 忽略空白      | 点击      |
| 185  | 08:03.566 | 修改分开交               | 悬停      |
| 186  | 08:06.033 | 修改分开交               | 悬停      |
| 187  | 08:08.300 | 按行与按块暂存           | 点击      |
| 188  | 08:09.566 | 按行与按块暂存           | 点击      |
| 189  | 08:11.300 | 按行与按块暂存           | 悬停      |
| 190  | 08:12.766 | 按行与按块暂存           | 点击      |
| 191  | 08:14.000 | 同一个文件，两种状态     | 停留      |
| 192  | 08:16.433 | 同一个文件，两种状态     | 悬停      |
| 193  | 08:18.466 | 同一个文件，两种状态     | 悬停      |
| 194  | 08:20.500 | 暂存与取消暂存           | 悬停      |
| 195  | 08:21.433 | 暂存与取消暂存           | 点击      |
| 196  | 08:23.166 | 暂存与取消暂存           | 点击      |
| 197  | 08:24.900 | 暂存与取消暂存           | 点击      |
| 198  | 08:26.433 | 全局提交作者             | 悬停      |
| 199  | 08:27.700 | 全局提交作者             | 停留      |
| 200  | 08:28.933 | 全局提交作者             | 点击      |
| 201  | 08:30.433 | 全局提交作者             | 点击      |
| 202  | 08:32.700 | 给项目单独设置           | 点击      |
| 203  | 08:34.900 | 给项目单独设置           | 点击      |
| 204  | 08:37.333 | 给项目单独设置           | 输入      |
| 205  | 08:39.533 | 项目优先，全局兜底       | 输入      |
| 206  | 08:42.533 | 项目优先，全局兜底       | 点击      |
| 207  | 08:44.266 | 项目优先，全局兜底       | 停留      |
| 208  | 08:46.533 | 按仓库设置身份           | 停留      |
| 209  | 08:50.033 | 按仓库设置身份           | 点击      |
| 210  | 08:53.200 | 署名、签名与登录         | 停留      |
| 211  | 08:56.700 | 署名、签名与登录         | 停留      |
| 212  | 08:59.633 | 临时提交作者             | 悬停      |
| 213  | 09:01.333 | 临时提交作者             | 停留      |
| 214  | 09:02.733 | 临时提交作者             | 悬停      |
| 215  | 09:04.266 | 临时提交作者             | 点击      |
| 216  | 09:06.033 | 临时身份只在当前标签生效 | 输入      |
| 217  | 09:07.533 | 临时身份只在当前标签生效 | 输入      |
| 218  | 09:10.000 | 临时身份只在当前标签生效 | 悬停      |
| 219  | 09:11.333 | 临时身份只在当前标签生效 | 停留      |
| 220  | 09:13.533 | 提交选项与历史           | 停留      |
| 221  | 09:15.433 | 提交选项与历史           | 点击      |
| 222  | 09:17.266 | 提交选项与历史           | 停留      |
| 223  | 09:19.233 | 默认运行提交钩子         | 停留      |
| 224  | 09:25.066 | 绕过提交钩子             | 悬停      |
| 225  | 09:26.866 | 绕过提交钩子             | 点击      |
| 226  | 09:29.033 | 绕过提交钩子             | 悬停      |
| 227  | 09:31.466 | 只影响本次提交           | 停留      |
| 228  | 09:33.933 | 只影响本次提交           | 停留      |
| 229  | 09:36.666 | 只影响本次提交           | 停留      |
| 230  | 09:39.133 | 恢复默认作者             | 停留      |
| 231  | 09:40.566 | 恢复默认作者             | 点击      |
| 232  | 09:42.366 | 恢复默认作者             | 悬停      |
| 233  | 09:43.566 | 恢复默认作者             | 停留      |
| 234  | 09:45.700 | 改写历史时的默认行为     | 停留      |
| 235  | 09:49.333 | 改写历史时的默认行为     | 停留      |
| 236  | 09:52.933 | 第一次推送               | 停留      |
| 237  | 09:59.333 | 只交选中的修改           | 悬停      |
| 238  | 10:00.433 | 只交选中的修改           | 停留      |
| 239  | 10:02.533 | 只交选中的修改           | 悬停      |
| 240  | 10:04.300 | 文件变成同名目录         | 停留      |
| 241  | 10:11.033 | 补齐相关路径             | 悬停      |
| 242  | 10:12.733 | 补齐相关路径             | 停留      |
| 243  | 10:15.566 | 补齐相关路径             | 停留      |
| 244  | 10:18.066 | 保留完整重命名           | 停留      |
| 245  | 10:19.400 | 保留完整重命名           | 悬停      |
| 246  | 10:21.266 | 保留完整重命名           | 点击      |
| 247  | 10:24.100 | 过场                     | 图解      |
| 248  | 10:26.366 | 收银台的呼叫             | 图解      |
| 249  | 10:31.566 | 先贮藏起来               | 悬停      |
| 250  | 10:32.433 | 先贮藏起来               | 停留      |
| 251  | 10:34.000 | 先贮藏起来               | 输入      |
| 252  | 10:35.800 | 先贮藏起来               | 悬停      |
| 253  | 10:36.966 | 先贮藏起来               | 停留      |
| 254  | 10:38.100 | 预览再应用               | 悬停      |
| 255  | 10:38.900 | 预览再应用               | 停留      |
| 256  | 10:40.433 | 预览再应用               | 点击      |
| 257  | 10:41.733 | 预览再应用               | 悬停      |
| 258  | 10:42.766 | 预览再应用               | 停留      |
| 259  | 10:43.666 | 管理贮藏记录             | 停留      |
| 260  | 10:46.133 | 管理贮藏记录             | 悬停      |
| 261  | 10:49.700 | 并行处理                 | 停留      |
| 262  | 10:51.266 | 并行处理                 | 悬停      |
| 263  | 10:53.033 | 并行处理                 | 点击      |
| 264  | 10:55.100 | 创建工作树               | 停留      |
| 265  | 10:56.300 | 创建工作树               | 输入      |
| 266  | 10:57.800 | 创建工作树               | 点击      |
| 267  | 10:59.100 | 创建工作树               | 点击      |
| 268  | 11:00.866 | 独立目录                 | 悬停      |
| 269  | 11:02.133 | 独立目录                 | 停留      |
| 270  | 11:05.000 | 切换工作树               | 停留      |
| 271  | 11:06.633 | 切换工作树               | 悬停      |
| 272  | 11:07.533 | 切换工作树               | 点击      |
| 273  | 11:08.800 | 切换工作树               | 点击      |
| 274  | 11:10.266 | 关标签，保留文件         | 悬停      |
| 275  | 11:11.466 | 关标签，保留文件         | 点击      |
| 276  | 11:12.800 | 关标签，保留文件         | 停留      |
| 277  | 11:14.200 | 关标签，保留文件         | 悬停      |
| 278  | 11:16.066 | 谁建的工作树？           | 停留      |
| 279  | 11:17.533 | 谁建的工作树？           | 点击      |
| 280  | 11:19.233 | 谁建的工作树？           | 悬停      |
| 281  | 11:21.600 | 外部工作树也能打开       | 停留      |
| 282  | 11:23.066 | 外部工作树也能打开       | 停留      |
| 283  | 11:25.266 | 外部工作树也能打开       | 点击      |
| 284  | 11:26.833 | 外部工作树也能打开       | 悬停      |
| 285  | 11:28.766 | 管理外部工作树           | 停留      |
| 286  | 11:30.333 | 管理外部工作树           | 停留      |
| 287  | 11:32.233 | 管理外部工作树           | 右键      |
| 288  | 11:34.300 | 管理外部工作树           | 悬停      |
| 289  | 11:36.133 | 过场                     | 图解      |
| 290  | 11:38.400 | 检查改写范围             | 停留      |
| 291  | 11:43.933 | 三条开发日记             | 点击      |
| 292  | 11:45.733 | 三条开发日记             | 点击      |
| 293  | 11:47.466 | 三条开发日记             | 点击      |
| 294  | 11:49.366 | 修改上次提交             | 停留      |
| 295  | 11:50.200 | 修改上次提交             | 点击      |
| 296  | 11:51.300 | 修改上次提交             | 悬停      |
| 297  | 11:52.266 | 修改上次提交             | 点击      |
| 298  | 11:53.700 | 修改上次提交             | 切镜      |
| 299  | 11:55.100 | 修改上次提交             | 停留      |
| 300  | 11:56.000 | 修改提交说明             | 停留      |
| 301  | 11:57.066 | 修改提交说明             | 悬停      |
| 302  | 11:59.800 | 修改提交说明             | 停留      |
| 303  | 12:01.800 | 编辑与确认               | 点击      |
| 304  | 12:02.833 | 编辑与确认               | 切镜      |
| 305  | 12:04.400 | 编辑与确认               | 悬停      |
| 306  | 12:05.533 | 编辑与确认               | 切镜      |
| 307  | 12:07.000 | 编辑与确认               | 停留      |
| 308  | 12:07.766 | 从最早一条开始           | 悬停      |
| 309  | 12:09.900 | 从最早一条开始           | 悬停      |
| 310  | 12:11.866 | 从最早一条开始           | 停留      |
| 311  | 12:13.966 | 连续选择三条             | 悬停      |
| 312  | 12:14.966 | 连续选择三条             | 点击      |
| 313  | 12:16.366 | 连续选择三条             | Shift     |
| 314  | 12:18.466 | 整理顺序与编辑           | 悬停      |
| 315  | 12:20.600 | 整理顺序与编辑           | 悬停      |
| 316  | 12:22.333 | 整理顺序与编辑           | 悬停      |
| 317  | 12:24.500 | 与前一提交合并           | 悬停      |
| 318  | 12:25.700 | 与前一提交合并           | 点击      |
| 319  | 12:27.666 | 与前一提交合并           | 点击      |
| 320  | 12:29.800 | 与前一提交合并           | 点击      |
| 321  | 12:31.100 | 保留原始记录             | 悬停      |
| 322  | 12:32.433 | 保留原始记录             | 停留      |
| 323  | 12:36.666 | 写好一行标题             | 悬停      |
| 324  | 12:37.433 | 写好一行标题             | 输入      |
| 325  | 12:40.100 | 写好一行标题             | 悬停      |
| 326  | 12:41.100 | 写好一行标题             | 点击      |
| 327  | 12:41.966 | 只改未共享的历史         | 悬停      |
| 328  | 12:43.766 | 只改未共享的历史         | 切镜      |
| 329  | 12:48.766 | 三条变一条               | 切镜      |
| 330  | 12:49.900 | 三条变一条               | 停留      |
| 331  | 12:51.966 | 三条变一条               | 悬停      |
| 332  | 12:54.566 | 找回旧提交               | 悬停      |
| 333  | 12:56.166 | 找回旧提交               | 停留      |
| 334  | 12:57.866 | 找回旧提交               | 点击      |
| 335  | 12:59.966 | 恢复到新分支             | 停留      |
| 336  | 13:01.066 | 恢复到新分支             | 悬停      |
| 337  | 13:02.100 | 恢复到新分支             | 输入      |
| 338  | 13:03.400 | 恢复到新分支             | 悬停      |
| 339  | 13:04.400 | 恢复到新分支             | 停留      |
| 340  | 13:05.766 | 只借一条改动             | 停留      |
| 341  | 13:07.733 | 只借一条改动             | 点击      |
| 342  | 13:09.700 | 只借一条改动             | 点击      |
| 343  | 13:12.066 | 挑拣到当前分支           | 停留      |
| 344  | 13:13.800 | 挑拣到当前分支           | 右键      |
| 345  | 13:15.900 | 挑拣到当前分支           | 悬停      |
| 346  | 13:18.400 | 保留来源编号             | 停留      |
| 347  | 13:20.133 | 保留来源编号             | 悬停      |
| 348  | 13:21.866 | 保留来源编号             | 悬停      |
| 349  | 13:22.966 | 保留来源编号             | 停留      |
| 350  | 13:25.166 | 回滚，保留历史           | 右键      |
| 351  | 13:26.366 | 回滚，保留历史           | 悬停      |
| 352  | 13:27.866 | 回滚，保留历史           | 停留      |
| 353  | 13:29.600 | 回滚，保留历史           | 停留      |
| 354  | 13:31.233 | 回滚，保留历史           | 停留      |
| 355  | 13:32.966 | 先核对重置模式           | 停留      |
| 356  | 13:34.700 | 先核对重置模式           | 点击      |
| 357  | 13:36.566 | 先核对重置模式           | 悬停      |
| 358  | 13:39.033 | 给分支换个起点           | 停留      |
| 359  | 13:41.033 | 给分支换个起点           | 右键      |
| 360  | 13:43.200 | 给分支换个起点           | 悬停      |
| 361  | 13:45.566 | 确认基底和方向           | 停留      |
| 362  | 13:48.533 | 确认基底和方向           | 悬停      |
| 363  | 13:50.166 | 确认基底和方向           | 停留      |
| 364  | 13:52.833 | 过场                     | 图解      |
| 365  | 13:55.100 | 对比两端                 | 停留      |
| 366  | 14:00.033 | 从分支或提交打开对比     | 悬停      |
| 367  | 14:02.900 | 从分支或提交打开对比     | 停留      |
| 368  | 14:06.600 | 两端差异                 | 点击      |
| 369  | 14:08.300 | 两端差异                 | 点击      |
| 370  | 14:10.700 | 自共同起点审查           | 停留      |
| 371  | 14:13.533 | 自共同起点审查           | 悬停      |
| 372  | 14:15.366 | 自共同起点审查           | 点击      |
| 373  | 14:17.600 | 交换对比方向             | 悬停      |
| 374  | 14:19.333 | 交换对比方向             | 点击      |
| 375  | 14:21.566 | 交换对比方向             | 点击      |
| 376  | 14:23.666 | 含未跟踪文件             | 点击      |
| 377  | 14:25.833 | 含未跟踪文件             | 点击      |
| 378  | 14:28.933 | 两侧逐行归属             | 停留      |
| 379  | 14:30.766 | 两侧逐行归属             | 点击      |
| 380  | 14:32.666 | 两侧逐行归属             | 点击      |
| 381  | 14:34.700 | 冲突预判                 | 悬停      |
| 382  | 14:36.033 | 冲突预判                 | 停留      |
| 383  | 14:37.700 | 冲突预判                 | 点击      |
| 384  | 14:39.833 | 同一行，两种写法         | 切镜      |
| 385  | 14:41.700 | 同一行，两种写法         | 停留      |
| 386  | 14:45.833 | 定位剩余冲突             | 悬停      |
| 387  | 14:48.233 | 定位剩余冲突             | 点击      |
| 388  | 14:50.833 | 按块选择                 | 悬停      |
| 389  | 14:53.766 | 按块选择                 | 点击      |
| 390  | 14:57.066 | 完成或中止               | 停留      |
| 391  | 14:58.300 | 完成或中止               | 悬停      |
| 392  | 14:59.633 | 完成或中止               | 悬停      |
| 393  | 15:00.933 | 完成或中止               | 停留      |
| 394  | 15:02.533 | 过场                     | 图解      |
| 395  | 15:04.800 | 两个远端                 | 悬停      |
| 396  | 15:05.633 | 两个远端                 | 停留      |
| 397  | 15:06.466 | 两个远端                 | 点击      |
| 398  | 15:07.966 | 两个远端                 | 点击      |
| 399  | 15:09.033 | 两个远端                 | 点击      |
| 400  | 15:10.366 | 独立推拉地址             | 点击      |
| 401  | 15:12.633 | 独立推拉地址             | 点击      |
| 402  | 15:15.800 | 按项目管理刷新           | 停留      |
| 403  | 15:17.733 | 按项目管理刷新           | 悬停      |
| 404  | 15:21.266 | 获取引用                 | 停留      |
| 405  | 15:23.033 | 获取引用                 | 点击      |
| 406  | 15:25.066 | 获取引用                 | 停留      |
| 407  | 15:26.166 | 推送的方向               | 停留      |
| 408  | 15:28.133 | 推送的方向               | 点击      |
| 409  | 15:29.966 | 推送的方向               | 悬停      |
| 410  | 15:32.500 | 建立或更换跟踪           | 悬停      |
| 411  | 15:34.033 | 建立或更换跟踪           | 悬停      |
| 412  | 15:34.966 | 建立或更换跟踪           | 停留      |
| 413  | 15:35.966 | 建立或更换跟踪           | 悬停      |
| 414  | 15:37.133 | 建立或更换跟踪           | 停留      |
| 415  | 15:38.933 | 首次推送的目标           | 停留      |
| 416  | 15:40.533 | 首次推送的目标           | 悬停      |
| 417  | 15:42.566 | 首次推送的目标           | 点击      |
| 418  | 15:45.300 | 成功后才建立跟踪         | 停留      |
| 419  | 15:46.900 | 成功后才建立跟踪         | 悬停      |
| 420  | 15:48.366 | 成功后才建立跟踪         | 停留      |
| 421  | 15:49.966 | 成功后才建立跟踪         | 停留      |
| 422  | 15:52.133 | 一次推多条分支           | 停留      |
| 423  | 15:54.200 | 一次推多条分支           | 悬停      |
| 424  | 15:57.366 | 个人分支改写以后         | 停留      |
| 425  | 16:01.066 | 个人分支改写以后         | 停留      |
| 426  | 16:04.766 | 强制推送前先核对         | 停留      |
| 427  | 16:06.966 | 强制推送前先核对         | 悬停      |
| 428  | 16:08.733 | 强制推送前先核对         | 点击      |
| 429  | 16:10.566 | 强制推送前先核对         | 悬停      |
| 430  | 16:12.233 | 租约保护                 | 停留      |
| 431  | 16:15.166 | 租约保护                 | 悬停      |
| 432  | 16:16.833 | 租约保护                 | 停留      |
| 433  | 16:19.733 | 远端被别人更新了         | 停留      |
| 434  | 16:21.066 | 远端被别人更新了         | 点击      |
| 435  | 16:22.533 | 远端被别人更新了         | 停留      |
| 436  | 16:24.700 | 远端被别人更新了         | 停留      |
| 437  | 16:27.733 | 先获取，再复核           | 停留      |
| 438  | 16:28.666 | 先获取，再复核           | 悬停      |
| 439  | 16:29.766 | 先获取，再复核           | 停留      |
| 440  | 16:31.000 | 先获取，再复核           | 停留      |
| 441  | 16:32.100 | 先获取，再复核           | 悬停      |
| 442  | 16:34.533 | 先看双方各自多了什么     | 停留      |
| 443  | 16:36.400 | 先看双方各自多了什么     | 悬停      |
| 444  | 16:38.733 | 先看双方各自多了什么     | 悬停      |
| 445  | 16:41.200 | 选来源与合并方式         | 停留      |
| 446  | 16:42.933 | 选来源与合并方式         | 点击      |
| 447  | 16:44.733 | 选来源与合并方式         | 停留      |
| 448  | 16:46.766 | 拉取，为什么多了一条？   | 图解      |
| 449  | 16:53.166 | 先核对自己的默认值       | 停留      |
| 450  | 16:56.466 | 先核对自己的默认值       | 停留      |
| 451  | 16:59.466 | 分叉的两条提交           | 停留      |
| 452  | 17:03.100 | 分叉的两条提交           | 悬停      |
| 453  | 17:06.366 | 合并后自动提交           | 悬停      |
| 454  | 17:07.700 | 合并后自动提交           | 停留      |
| 455  | 17:09.433 | 合并后自动提交           | 悬停      |
| 456  | 17:12.100 | 合并 · 保留两条路径      | 悬停      |
| 457  | 17:14.233 | 合并 · 保留两条路径      | 悬停      |
| 458  | 17:15.533 | 合并 · 保留两条路径      | 停留      |
| 459  | 17:19.000 | 重来一次 · 同样的分叉    | 停留      |
| 460  | 17:21.366 | 重来一次 · 同样的分叉    | 悬停      |
| 461  | 17:23.166 | 重来一次 · 同样的分叉    | 停留      |
| 462  | 17:25.033 | 使用变基代替合并         | 悬停      |
| 463  | 17:26.700 | 使用变基代替合并         | 点击      |
| 464  | 17:28.833 | 使用变基代替合并         | 悬停      |
| 465  | 17:30.466 | 变基 · 本地提交接在后面  | 停留      |
| 466  | 17:34.600 | 变基 · 本地提交接在后面  | 停留      |
| 467  | 17:37.533 | 相同文件，不同历史       | 图解      |
| 468  | 17:43.633 | 只有远端更新             | 停留      |
| 469  | 17:45.166 | 只有远端更新             | 停留      |
| 470  | 17:46.700 | 只有远端更新             | 悬停      |
| 471  | 17:47.900 | 只有远端更新             | 停留      |
| 472  | 17:49.866 | 即使能快进也创建提交     | 悬停      |
| 473  | 17:51.500 | 即使能快进也创建提交     | 点击      |
| 474  | 17:53.133 | 即使能快进也创建提交     | 悬停      |
| 475  | 17:54.266 | 即使能快进也创建提交     | 停留      |
| 476  | 17:56.433 | 快进与非快进             | 图解      |
| 477  | 18:02.700 | 先看是否已经共享         | 图解      |
| 478  | 18:10.933 | 创建本地标签             | 停留      |
| 479  | 18:11.833 | 创建本地标签             | 输入      |
| 480  | 18:12.933 | 创建本地标签             | 点击      |
| 481  | 18:14.266 | 创建本地标签             | 点击      |
| 482  | 18:15.533 | 创建本地标签             | 停留      |
| 483  | 18:16.733 | 查找与推送标签           | 停留      |
| 484  | 18:17.933 | 查找与推送标签           | 输入      |
| 485  | 18:19.133 | 查找与推送标签           | 右键      |
| 486  | 18:20.466 | 查找与推送标签           | 悬停      |
| 487  | 18:21.700 | 查找与推送标签           | 悬停      |
| 488  | 18:22.900 | 确认同步影响             | 悬停      |
| 489  | 18:24.233 | 确认同步影响             | 停留      |
| 490  | 18:25.966 | 确认同步影响             | 悬停      |
| 491  | 18:28.133 | 确认同步影响             | 悬停      |
| 492  | 18:29.400 | 导出指定提交             | 停留      |
| 493  | 18:31.833 | 导出指定提交             | 悬停      |
| 494  | 18:34.700 | 在左上角查看或取消       | 点击      |
| 495  | 18:36.033 | 在左上角查看或取消       | 停留      |
| 496  | 18:38.500 | 在左上角查看或取消       | 悬停      |
| 497  | 18:40.133 | 在左上角查看或取消       | 停留      |
| 498  | 18:42.133 | 快照里有什么             | 图解      |
| 499  | 18:48.566 | 过场                     | 图解      |
| 500  | 18:50.833 | 添加远程分组             | 悬停      |
| 501  | 18:52.366 | 添加远程分组             | 悬停      |
| 502  | 18:56.033 | 沿用已有账号             | 停留      |
| 503  | 18:57.300 | 沿用已有账号             | 输入      |
| 504  | 18:59.100 | 沿用已有账号             | 点击      |
| 505  | 19:01.066 | 三个托管平台             | 图解      |
| 506  | 19:05.366 | 区分两种权限             | 停留      |
| 507  | 19:07.933 | 区分两种权限             | 点击      |
| 508  | 19:10.766 | 复用已存凭据             | 停留      |
| 509  | 19:13.233 | 复用已存凭据             | 悬停      |
| 510  | 19:15.033 | 复用已存凭据             | 停留      |
| 511  | 19:16.633 | SSH 与密钥               | 停留      |
| 512  | 19:18.833 | SSH 与密钥               | 停留      |
| 513  | 19:21.966 | 确认 SSH 的作用范围      | 停留      |
| 514  | 19:26.733 | 确认 SSH 的作用范围      | 停留      |
| 515  | 19:29.366 | 获取令牌与测试           | 点击      |
| 516  | 19:31.133 | 获取令牌与测试           | 悬停      |
| 517  | 19:33.300 | 获取令牌与测试           | 点击      |
| 518  | 19:35.266 | 平台权限                 | 停留      |
| 519  | 19:42.666 | 个人、协作与组织         | 停留      |
| 520  | 19:43.766 | 个人、协作与组织         | 点击      |
| 521  | 19:45.166 | 个人、协作与组织         | 点击      |
| 522  | 19:46.600 | 个人、协作与组织         | 点击      |
| 523  | 19:48.266 | 选择并创建               | 输入      |
| 524  | 19:49.300 | 选择并创建               | 点击      |
| 525  | 19:50.266 | 选择并创建               | 点击      |
| 526  | 19:51.533 | 选择并创建               | 悬停      |
| 527  | 19:52.333 | 选择并创建               | 停留      |
| 528  | 19:53.833 | 分组内快速切换           | 停留      |
| 529  | 19:57.833 | 分组内快速切换           | 悬停      |
| 530  | 20:00.633 | 重新显示标签             | 悬停      |
| 531  | 20:01.633 | 重新显示标签             | 停留      |
| 532  | 20:02.733 | 重新显示标签             | 停留      |
| 533  | 20:03.433 | 重新显示标签             | 停留      |
| 534  | 20:04.833 | 重新显示标签             | 点击      |
| 535  | 20:06.233 | 重新显示标签             | 停留      |
| 536  | 20:07.266 | 按需加载与同步           | 停留      |
| 537  | 20:08.400 | 按需加载与同步           | 点击      |
| 538  | 20:09.433 | 按需加载与同步           | 停留      |
| 539  | 20:11.233 | 按需加载与同步           | 停留      |
| 540  | 20:13.266 | 浏览与本地分离           | 停留      |
| 541  | 20:19.966 | 所有分支 · 标签          | 停留      |
| 542  | 20:21.433 | 所有分支 · 标签          | 点击      |
| 543  | 20:22.733 | 所有分支 · 标签          | 点击      |
| 544  | 20:23.933 | 所有分支 · 标签          | 停留      |
| 545  | 20:25.833 | 复制提交信息             | 右键      |
| 546  | 20:27.500 | 复制提交信息             | 停留      |
| 547  | 20:29.766 | 复制提交信息             | 停留      |
| 548  | 20:32.266 | 复制与逐行归属           | 悬停      |
| 549  | 20:34.233 | 复制与逐行归属           | 停留      |
| 550  | 20:36.100 | 复制与逐行归属           | 切镜      |
| 551  | 20:38.666 | 翻页与导出               | 停留      |
| 552  | 20:41.533 | 翻页与导出               | 停留      |
| 553  | 20:45.433 | 只读讨论与上游           | 停留      |
| 554  | 20:53.100 | 问题与评论               | 停留      |
| 555  | 20:55.400 | 问题与评论               | 点击      |
| 556  | 20:58.633 | 店员的证词               | 停留      |
| 557  | 21:03.666 | 分支、标签与请求         | 停留      |
| 558  | 21:05.533 | 分支、标签与请求         | 点击      |
| 559  | 21:07.266 | 分支、标签与请求         | 点击      |
| 560  | 21:09.366 | 核对合并请求             | 点击      |
| 561  | 21:11.066 | 核对合并请求             | 悬停      |
| 562  | 21:13.200 | 核对合并请求             | 悬停      |
| 563  | 21:14.433 | 三种地址                 | 悬停      |
| 564  | 21:21.400 | 打开已有副本             | 悬停      |
| 565  | 21:23.433 | 打开已有副本             | 悬停      |
| 566  | 21:25.600 | 打开已有副本             | 停留      |
| 567  | 21:27.400 | 预填克隆地址             | 悬停      |
| 568  | 21:28.800 | 预填克隆地址             | 停留      |
| 569  | 21:30.600 | 预填克隆地址             | 输入      |
| 570  | 21:32.166 | 过场                     | 图解      |
| 571  | 21:34.433 | 找个搭档                 | 悬停      |
| 572  | 21:36.000 | 找个搭档                 | 停留      |
| 573  | 21:37.666 | 找个搭档                 | 点击      |
| 574  | 21:40.000 | 选择本机助手             | 停留      |
| 575  | 21:41.433 | 选择本机助手             | 点击      |
| 576  | 21:43.133 | 选择本机助手             | 点击      |
| 577  | 21:45.600 | 沿用自己的助手           | 图解      |
| 578  | 21:53.733 | 检测与测试助手           | 停留      |
| 579  | 21:55.900 | 检测与测试助手           | 停留      |
| 580  | 21:57.300 | 检测与测试助手           | 点击      |
| 581  | 21:58.600 | 检测与测试助手           | 停留      |
| 582  | 22:00.566 | 按任务选模型             | 停留      |
| 583  | 22:01.833 | 按任务选模型             | 点击      |
| 584  | 22:02.866 | 按任务选模型             | 点击      |
| 585  | 22:03.966 | 按任务选模型             | 点击      |
| 586  | 22:04.933 | 按任务选模型             | 点击      |
| 587  | 22:06.133 | 先确认数据如何处理       | 停留      |
| 588  | 22:13.800 | 暂存后起草说明           | 停留      |
| 589  | 22:15.033 | 暂存后起草说明           | 点击      |
| 590  | 22:16.800 | 暂存后起草说明           | 停留      |
| 591  | 22:19.300 | 采纳并编辑               | 停留      |
| 592  | 22:20.366 | 采纳并编辑               | Tab       |
| 593  | 22:21.900 | 采纳并编辑               | 输入      |
| 594  | 22:23.966 | 提交前风险检查           | 悬停      |
| 595  | 22:25.933 | 提交前风险检查           | 悬停      |
| 596  | 22:27.366 | 提交前风险检查           | 停留      |
| 597  | 22:28.966 | 同时读到零               | 停留      |
| 598  | 22:35.133 | 追问测试方法             | 停留      |
| 599  | 22:36.500 | 追问测试方法             | 点击      |
| 600  | 22:37.766 | 追问测试方法             | 停留      |
| 601  | 22:39.600 | 追问测试方法             | 点击      |
| 602  | 22:41.100 | 查看用量 · 压缩对话      | 停留      |
| 603  | 22:42.633 | 查看用量 · 压缩对话      | 点击      |
| 604  | 22:44.733 | 查看用量 · 压缩对话      | 悬停      |
| 605  | 22:46.633 | 对话保留时间             | 停留      |
| 606  | 22:49.100 | 对话保留时间             | 点击      |
| 607  | 22:52.700 | 带着提交提问             | 悬停      |
| 608  | 22:54.600 | 带着提交提问             | 停留      |
| 609  | 22:57.000 | 带着提交提问             | 悬停      |
| 610  | 22:59.333 | 工作树与写入确认         | 停留      |
| 611  | 23:02.800 | 工作树与写入确认         | 点击      |
| 612  | 23:06.466 | 操作助手 · 给出范围      | 悬停      |
| 613  | 23:07.500 | 操作助手 · 给出范围      | 停留      |
| 614  | 23:08.766 | 操作助手 · 给出范围      | 点击      |
| 615  | 23:10.300 | 操作助手 · 给出范围      | 输入      |
| 616  | 23:12.200 | 操作助手 · 给出范围      | 点击      |
| 617  | 23:13.333 | 逐次确认写入             | 停留      |
| 618  | 23:15.966 | 逐次确认写入             | 悬停      |
| 619  | 23:17.866 | 逐次确认写入             | 停留      |
| 620  | 23:20.266 | 核对结果                 | 停留      |
| 621  | 23:23.666 | 核对结果                 | 停留      |
| 622  | 23:26.166 | 04-Counter · 旧分支      | 停留      |
| 623  | 23:30.366 | 04-Counter · 旧分支      | 停留      |
| 624  | 23:33.433 | 练习只需要 Node.js       | 图解      |
| 625  | 23:41.200 | 运行已保存的测试         | 悬停      |
| 626  | 23:42.166 | 运行已保存的测试         | 点击      |
| 627  | 23:43.300 | 运行已保存的测试         | 悬停      |
| 628  | 23:44.166 | 运行已保存的测试         | 停留      |
| 629  | 23:45.666 | 运行已保存的测试         | 停留      |
| 630  | 23:47.400 | 修复前的测试             | 图解      |
| 631  | 23:54.100 | 从失败输出找线索         | 停留      |
| 632  | 23:56.033 | 从失败输出找线索         | 悬停      |
| 633  | 23:57.633 | 从失败输出找线索         | 点击      |
| 634  | 23:58.733 | 从失败输出找线索         | 停留      |
| 635  | 24:00.966 | 切到修复版               | 停留      |
| 636  | 24:03.366 | 切到修复版               | 悬停      |
| 637  | 24:05.333 | 切到修复版               | 点击      |
| 638  | 24:08.166 | 一次领取，一次打印       | 停留      |
| 639  | 24:10.366 | 一次领取，一次打印       | 停留      |
| 640  | 24:14.633 | 过场                     | 图解      |
| 641  | 24:16.900 | 添加测试命令             | 停留      |
| 642  | 24:18.200 | 添加测试命令             | 停留      |
| 643  | 24:19.066 | 添加测试命令             | 点击      |
| 644  | 24:20.100 | 添加测试命令             | 输入      |
| 645  | 24:21.233 | 添加测试命令             | 输入      |
| 646  | 24:22.666 | 让助手起草命令           | 停留      |
| 647  | 24:23.766 | 让助手起草命令           | 悬停      |
| 648  | 24:25.033 | 让助手起草命令           | 点击      |
| 649  | 24:26.333 | 让助手起草命令           | 输入      |
| 650  | 24:28.333 | 读完再运行               | 点击      |
| 651  | 24:29.433 | 读完再运行               | 停留      |
| 652  | 24:31.133 | 读完再运行               | 停留      |
| 653  | 24:33.133 | 读完再运行               | 悬停      |
| 654  | 24:34.533 | 保存与运行               | 停留      |
| 655  | 24:35.933 | 保存与运行               | 悬停      |
| 656  | 24:36.966 | 保存与运行               | 点击      |
| 657  | 24:38.566 | 保存与运行               | 点击      |
| 658  | 24:40.300 | 指定触发条件             | 停留      |
| 659  | 24:41.500 | 指定触发条件             | 悬停      |
| 660  | 24:42.833 | 指定触发条件             | 输入      |
| 661  | 24:44.233 | 指定触发条件             | 点击      |
| 662  | 24:45.866 | 命令历史                 | 悬停      |
| 663  | 24:47.200 | 命令历史                 | 停留      |
| 664  | 24:49.233 | 命令历史                 | 点击      |
| 665  | 24:51.966 | Git-flow 向导            | 悬停      |
| 666  | 24:54.266 | Git-flow 向导            | 停留      |
| 667  | 24:58.400 | 子模块与子树             | 停留      |
| 668  | 24:59.466 | 子模块与子树             | 停留      |
| 669  | 25:01.333 | 子模块与子树             | 停留      |
| 670  | 25:02.433 | 子模块与子树             | 停留      |
| 671  | 25:04.333 | 图片并排对比             | 停留      |
| 672  | 25:06.066 | 图片并排对比             | 停留      |
| 673  | 25:09.366 | 跟踪大文件               | 悬停      |
| 674  | 25:10.800 | 跟踪大文件               | 停留      |
| 675  | 25:12.600 | 跟踪大文件               | 输入      |
| 676  | 25:14.433 | 项目快捷入口             | 悬停      |
| 677  | 25:16.133 | 项目快捷入口             | 悬停      |
| 678  | 25:17.833 | 项目快捷入口             | 悬停      |
| 679  | 25:19.533 | 菜单栏快捷入口           | 停留      |
| 680  | 25:26.333 | 选择本地配色             | 停留      |
| 681  | 25:32.700 | 配色与字号               | 停留      |
| 682  | 25:33.666 | 配色与字号               | 点击      |
| 683  | 25:35.000 | 配色与字号               | 点击      |
| 684  | 25:36.566 | 配色与字号               | 停留      |
| 685  | 25:37.766 | 配色与字号               | 点击      |
| 686  | 25:38.800 | 两套语言设置             | 停留      |
| 687  | 25:41.500 | 两套语言设置             | 停留      |
| 688  | 25:43.866 | 启用 AI 后的小美         | 停留      |
| 689  | 25:46.266 | 启用 AI 后的小美         | 点击      |
| 690  | 25:47.400 | 启用 AI 后的小美         | 停留      |
| 691  | 25:49.533 | 启用 AI 后的小美         | 停留      |
| 692  | 25:51.566 | 自定义提示词             | 停留      |
| 693  | 25:53.266 | 自定义提示词             | 停留      |
| 694  | 25:55.533 | 自定义提示词             | 输入      |
| 695  | 25:58.700 | 导出配置                 | 停留      |
| 696  | 26:01.000 | 导出配置                 | 悬停      |
| 697  | 26:05.000 | 偏好迁移范围             | 停留      |
| 698  | 26:12.366 | 独立窗口                 | 停留      |
| 699  | 26:14.466 | 独立窗口                 | 悬停      |
| 700  | 26:16.833 | 独立窗口                 | 悬停      |
| 701  | 26:19.033 | 切到哪个，查看哪个       | 停留      |
| 702  | 26:20.800 | 切到哪个，查看哪个       | 点击      |
| 703  | 26:22.600 | 切到哪个，查看哪个       | 点击      |
| 704  | 26:25.200 | 设置 · 关于              | 悬停      |
| 705  | 26:26.700 | 设置 · 关于              | 悬停      |
| 706  | 26:28.833 | 设置 · 关于              | 停留      |
| 707  | 26:31.600 | 自动检查和下载           | 悬停      |
| 708  | 26:34.800 | 自动检查和下载           | 点击      |
| 709  | 26:38.366 | 手动检查更新             | 点击      |
| 710  | 26:40.966 | 手动检查更新             | 停留      |
| 711  | 26:43.933 | 手动检查更新             | 点击      |
| 712  | 26:45.933 | 跨来源找分支             | 悬停      |
| 713  | 26:47.233 | 跨来源找分支             | 停留      |
| 714  | 26:49.600 | 跨来源找分支             | 输入      |
| 715  | 26:52.533 | 分支快捷操作             | 停留      |
| 716  | 26:53.466 | 分支快捷操作             | 悬停      |
| 717  | 26:55.000 | 分支快捷操作             | 悬停      |
| 718  | 26:56.500 | 分支快捷操作             | 悬停      |
| 719  | 26:58.066 | Mac 快速查看             | 悬停      |
| 720  | 26:59.733 | Mac 快速查看             | 右键      |
| 721  | 27:01.766 | Mac 快速查看             | 悬停      |
| 722  | 27:03.733 | 忽略与丢弃               | 悬停      |
| 723  | 27:05.766 | 忽略与丢弃               | 悬停      |
| 724  | 27:07.300 | 忽略与丢弃               | 悬停      |
| 725  | 27:09.700 | 只留下忽略规则           | 停留      |
| 726  | 27:11.766 | 只留下忽略规则           | 悬停      |
| 727  | 27:14.533 | 五次并发点击             | 悬停      |
| 728  | 27:15.866 | 五次并发点击             | 点击      |
| 729  | 27:17.366 | 五次并发点击             | 停留      |
| 730  | 27:19.900 | 一张小票                 | 图解      |
| 731  | 27:24.600 | 两次点击，一个好问题     | 图解      |
| 732  | 27:32.166 | 哪一行？                 | 图解      |
| 733  | 27:39.133 | 你平时怎么用 Git？       | 图解      |
| 734  | 27:46.600 | 官网与源码仓库           | 图解      |
| 735  | 27:53.800 | 五秒下载海报             | 定格 5 秒 |

## 两分钟导览 · 02:00.000 · 25 句 · 59 镜

| 时段                | 镜头  | 画面与动作                                                                    | 中文                                                           | English                                                                                                   |
| ------------------- | ----- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 00:00.000–00:06.633 | 1     | 认识 GitGT · 应用图标展开为 Git Turbo 标题，右侧出现示例点单项目的提交图      | 今天给大家介绍 GitGT，一款免费的 Git 图形客户端。              | Today I’ll show you GitGT, a free desktop app for Git.                                                    |
| 00:06.633–00:11.500 | 2     | 还需要图形界面吗？ · 光标和分支线同时入场，提问，留下切分支的任务             | 代码都能让 AI 写了，还需要图形界面吗？                         | AI can write code. Who still needs a Git app?                                                             |
| 00:11.500–00:19.200 | 3–9   | 提示词还没打完 · 在真实对话框分段输入草稿，停在 fix/or，没有发送              | 比如，我正打字。帮我切到订单导出，昨天修过的那个分支，名字叫…… | I start typing. Switch to the branch that fixed order exports yesterday. It’s called…                     |
| 00:19.200–00:24.366 | 10–13 | 双击切换本地分支 · 在干净的示例仓库双击本地分支，核对当前分支的圆点和提交图   | 分支名还没打完，左边双击，切好了。                             | Two clicks on the left. I’m there before I finish typing the name.                                        |
| 00:24.366–00:29.933 | 14    | 留个问题 · 把未发出的半句提示词折成咖啡店的便签，接 17:59                     | 省下半句提示词。待会儿，有个更值钱的问题要问。                 | Half a prompt saved. In a minute, I’ll have a much better question for AI.                                |
| 00:29.933–00:36.066 | 15–19 | 分组与置顶 · 分组与项目标签固定                                               | 上排按团队分组，下排切项目。常用的固定在左边。                 | Group teams on top, switch projects below. Pin your favorites on the left.                                |
| 00:36.066–00:40.633 | 20    | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出                                   | 周五，五点五十九。老板说，只加一个字。                         | Friday. Five fifty-nine. My boss needs one tiny change.                                                   |
| 00:40.633–00:44.433 | 21    | 多了一个字 · 文案差异中出现「一」                                             | 把「免费续杯」改成「免费续一杯」。                             | Change “free refills” to “one free refill.”                                                               |
| 00:44.433–00:48.600 | 22    | 一单三张 · 三张序号不同的小票连打                                             | 我连点了三次。打印机吐了三张小票。                             | I tap three times. The printer spits out three tickets.                                                   |
| 00:48.600–00:51.933 | 23–24 | 提交图 · 本地提交图的分叉、汇合与标签                                         | 用 GitGT 翻翻提交图。                                          | I open the commit graph in GitGT.                                                                         |
| 00:51.933–00:54.100 | 25–27 | 逐行归属 · 归属行聚焦作者                                                     | 这行是谁写的？                                                 | Who wrote this line?                                                                                      |
| 00:54.100–00:55.900 | 28    | 作者揭晓 · 作者 Mia Chen 收近停顿                                             | 哦。是我。                                                     | Oh. Me.                                                                                                   |
| 00:55.900–00:59.633 | 29–32 | 只暂存选中行 · 按行选择和暂存按钮，保留未选变更                               | 选中这几行，只暂存修复。                                       | Select a few lines. Stage just the fix.                                                                   |
| 00:59.633–01:03.600 | 33–36 | 工作树 · 分支右键菜单                                                         | 插进来的急活？另开一棵工作树。                                 | A hotfix? Give it a separate worktree.                                                                    |
| 01:03.600–01:06.833 | 37–40 | 压缩提交 · 图上三条收成一条                                                   | 三条提交，压成一条。                                           | Squash three commits into one.                                                                            |
| 01:06.833–01:10.666 | 41–43 | 远程仓库 · Issue 正文和评论内容                                               | 不用克隆，直接看远程仓库的讨论。                               | No clone needed. Read the issue right here.                                                               |
| 01:10.666–01:13.400 | 44    | 问题 #42 · 放大店员评论                                                       | 店员说，顾客点了五次！                                         | The barista says he tapped five times!                                                                    |
| 01:13.400–01:19.000 | 45–47 | 选择本机助手 · 已安装 Agent 与选择                                            | AI 默认关闭。启用后，选本机装好的命令行助手。                  | AI starts off. Enable it and select an installed command-line agent.                                      |
| 01:19.000–01:24.000 | 48–49 | 提交前风险检查 · AI 风险检查                                                  | 提交之前再问一句，这个限制还有什么漏洞？                       | Before committing, ask what could still break the limit.                                                  |
| 01:24.000–01:27.800 | 50    | AI 风险检查 · 响应并发风险定位                                                | AI 发现，两个请求能同时读到零。                                | AI spots a race. Both requests can read zero.                                                             |
| 01:27.800–01:31.100 | 51–52 | 检查变更 · 订单计数改为单次占用，查看修改后的差异                             | 改成先抢到名额，才能打印。                                     | I change it so only the winner prints.                                                                    |
| 01:31.100–01:36.466 | 53–55 | 五次并发点击 · 同一个 04-Counter 在 main 分支复测，实际通过                   | 再跑最后一次。五个请求，一起上。                               | One last run before we close. Five taps at once.                                                          |
| 01:36.466–01:40.233 | 56    | 一张小票 · 单张小票，五次尝试一次成功                                         | 一张小票。好，今天就续到这儿！                                 | One ticket. That’s enough refills for today.                                                              |
| 01:40.233–01:47.800 | 57    | 两次点击，一个好问题 · 把开头的分支和最后的并发结果并置，落在五个请求一张小票 | 切分支，我点两下。五个请求撞在一起会怎样？这句，值得问 AI。    | I can switch branches in two clicks. What happens when five requests hit at once? That’s worth asking AI. |
| 01:47.800–01:55.000 | 58    | 官网与源码仓库 · 分两行介绍官网和 GitHub 仓库，最后定格五秒完整下载海报       | 到官网下载 GitGT。想看源码、提建议，欢迎来我们的 GitHub 仓库。 | Download GitGT from our website. For source code or feedback, visit us on GitHub.                         |

片尾 01:55.000 至 02:00.000　静态海报展示官网和源码仓库地址，共 150 帧。

### 两分钟导览逐镜操作

| 镜号 | 起点      | 画面                 | 操作      |
| ---- | --------- | -------------------- | --------- |
| 1    | 00:00.000 | 认识 GitGT           | 图解      |
| 2    | 00:06.633 | 还需要图形界面吗？   | 图解      |
| 3    | 00:11.500 | 提示词还没打完       | 悬停      |
| 4    | 00:12.800 | 提示词还没打完       | 点击      |
| 5    | 00:14.000 | 提示词还没打完       | 输入      |
| 6    | 00:14.866 | 提示词还没打完       | 输入      |
| 7    | 00:15.766 | 提示词还没打完       | 输入      |
| 8    | 00:16.633 | 提示词还没打完       | 输入      |
| 9    | 00:17.500 | 提示词还没打完       | 输入      |
| 10   | 00:19.200 | 双击切换本地分支     | 停留      |
| 11   | 00:20.300 | 双击切换本地分支     | 悬停      |
| 12   | 00:21.100 | 双击切换本地分支     | 点击      |
| 13   | 00:22.500 | 双击切换本地分支     | 停留      |
| 14   | 00:24.366 | 留个问题             | 图解      |
| 15   | 00:29.933 | 分组与置顶           | 停留      |
| 16   | 00:30.833 | 分组与置顶           | 停留      |
| 17   | 00:31.900 | 分组与置顶           | 右键      |
| 18   | 00:33.533 | 分组与置顶           | 点击      |
| 19   | 00:34.900 | 分组与置顶           | 点击      |
| 20   | 00:36.066 | 周五傍晚             | 图解      |
| 21   | 00:40.633 | 多了一个字           | 图解      |
| 22   | 00:44.433 | 一单三张             | 图解      |
| 23   | 00:48.600 | 提交图               | 停留      |
| 24   | 00:50.266 | 提交图               | 悬停      |
| 25   | 00:51.933 | 逐行归属             | 停留      |
| 26   | 00:52.800 | 逐行归属             | 点击      |
| 27   | 00:53.633 | 逐行归属             | 悬停      |
| 28   | 00:54.100 | 作者揭晓             | 悬停      |
| 29   | 00:55.900 | 只暂存选中行         | 停留      |
| 30   | 00:56.633 | 只暂存选中行         | 点击      |
| 31   | 00:57.833 | 只暂存选中行         | 悬停      |
| 32   | 00:58.666 | 只暂存选中行         | 点击      |
| 33   | 00:59.633 | 工作树               | 停留      |
| 34   | 01:00.433 | 工作树               | 悬停      |
| 35   | 01:01.633 | 工作树               | 停留      |
| 36   | 01:02.333 | 工作树               | 停留      |
| 37   | 01:03.600 | 压缩提交             | 停留      |
| 38   | 01:04.433 | 压缩提交             | 悬停      |
| 39   | 01:04.966 | 压缩提交             | 点击      |
| 40   | 01:05.800 | 压缩提交             | 停留      |
| 41   | 01:06.833 | 远程仓库             | 停留      |
| 42   | 01:07.733 | 远程仓库             | 停留      |
| 43   | 01:08.900 | 远程仓库             | 点击      |
| 44   | 01:10.666 | 问题 #42             | 停留      |
| 45   | 01:13.400 | 选择本机助手         | 停留      |
| 46   | 01:14.833 | 选择本机助手         | 点击      |
| 47   | 01:16.533 | 选择本机助手         | 点击      |
| 48   | 01:19.000 | 提交前风险检查       | 悬停      |
| 49   | 01:20.966 | 提交前风险检查       | 悬停      |
| 50   | 01:24.000 | AI 风险检查          | 停留      |
| 51   | 01:27.800 | 检查变更             | 停留      |
| 52   | 01:28.833 | 检查变更             | 停留      |
| 53   | 01:31.100 | 五次并发点击         | 悬停      |
| 54   | 01:32.433 | 五次并发点击         | 点击      |
| 55   | 01:33.933 | 五次并发点击         | 停留      |
| 56   | 01:36.466 | 一张小票             | 图解      |
| 57   | 01:40.233 | 两次点击，一个好问题 | 图解      |
| 58   | 01:47.800 | 官网与源码仓库       | 图解      |
| 59   | 01:55.000 | 五秒下载海报         | 定格 5 秒 |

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

| 时段                | 镜头  | 画面与动作                                        | 中文                                    | English                                                 |
| ------------------- | ----- | ------------------------------------------------- | --------------------------------------- | ------------------------------------------------------- |
| 00:00.000–00:04.400 | 1     | 认识 GitGT · 品牌与示例项目同框                   | 这是 GitGT，一款免费的 Git 图形客户端。 | Meet GitGT, a free desktop app for Git.                 |
| 00:04.400–00:08.966 | 2     | 周五傍晚 · 时钟跳到 17:59，一张咖啡小票滑出       | 周五，五点五十九。老板说，只加一个字。  | Friday. Five fifty-nine. My boss needs one tiny change. |
| 00:08.966–00:12.766 | 3     | 多了一个字 · 文案差异中出现「一」                 | 把「免费续杯」改成「免费续一杯」。      | Change “free refills” to “one free refill.”             |
| 00:12.766–00:16.933 | 4     | 一单三张 · 三张序号不同的小票连打                 | 我连点了三次。打印机吐了三张小票。      | I tap three times. The printer spits out three tickets. |
| 00:16.933–00:20.066 | 5–6   | 提交图 · 本地提交图的分叉、汇合与标签             | 用 GitGT 翻翻提交图。                   | I open the commit graph in GitGT.                       |
| 00:20.066–00:22.233 | 7–9   | 逐行归属 · 归属行聚焦作者                         | 这行是谁写的？                          | Who wrote this line?                                    |
| 00:22.233–00:24.033 | 10    | 作者揭晓 · 作者 Mia Chen 收近停顿                 | 哦。是我。                              | Oh. Me.                                                 |
| 00:24.033–00:27.566 | 11–14 | 只暂存选中行 · 按行选择和暂存按钮，保留未选变更   | 选中这几行，只暂存修复。                | Select a few lines. Stage just the fix.                 |
| 00:27.566–00:31.533 | 15–18 | 工作树 · 分支右键菜单                             | 插进来的急活？另开一棵工作树。          | A hotfix? Give it a separate worktree.                  |
| 00:31.533–00:34.566 | 19–22 | 压缩提交 · 图上三条收成一条                       | 三条提交，压成一条。                    | Squash three commits into one.                          |
| 00:34.566–00:38.400 | 23–25 | 远程仓库 · Issue 正文和评论内容                   | 不用克隆，直接看远程仓库的讨论。        | No clone needed. Read the issue right here.             |
| 00:38.400–00:41.133 | 26    | 问题 #42 · 放大店员评论                           | 店员说，顾客点了五次！                  | The barista says he tapped five times!                  |
| 00:41.133–00:44.933 | 27–28 | AI 风险检查 · 响应并发风险定位                    | AI 发现，两个请求能同时读到零。         | AI spots a race. Both requests can read zero.           |
| 00:44.933–00:48.233 | 29–30 | 检查变更 · 订单计数改为单次占用，查看修改后的差异 | 改成先抢到名额，才能打印。              | I change it so only the winner prints.                  |
| 00:48.233–00:51.233 | 31–33 | 运行测试 · 暗色界面复测                           | 跑个测试。五个请求。                    | Run the test. Five requests.                            |
| 00:51.233–00:55.000 | 34    | 一张小票 · 单张小票，五次尝试一次成功             | 一张小票。好，今天就续到这儿！          | One ticket. That’s enough refills for today.            |

片尾 00:55.000 至 01:00.000　静态海报展示官网和源码仓库地址，共 150 帧。

### 60 秒预告逐镜操作

| 镜号 | 起点      | 画面         | 操作      |
| ---- | --------- | ------------ | --------- |
| 1    | 00:00.000 | 认识 GitGT   | 图解      |
| 2    | 00:04.400 | 周五傍晚     | 图解      |
| 3    | 00:08.966 | 多了一个字   | 图解      |
| 4    | 00:12.766 | 一单三张     | 图解      |
| 5    | 00:16.933 | 提交图       | 停留      |
| 6    | 00:18.500 | 提交图       | 悬停      |
| 7    | 00:20.066 | 逐行归属     | 停留      |
| 8    | 00:20.933 | 逐行归属     | 点击      |
| 9    | 00:21.766 | 逐行归属     | 悬停      |
| 10   | 00:22.233 | 作者揭晓     | 悬停      |
| 11   | 00:24.033 | 只暂存选中行 | 停留      |
| 12   | 00:24.733 | 只暂存选中行 | 点击      |
| 13   | 00:25.866 | 只暂存选中行 | 悬停      |
| 14   | 00:26.666 | 只暂存选中行 | 点击      |
| 15   | 00:27.566 | 工作树       | 停留      |
| 16   | 00:28.366 | 工作树       | 悬停      |
| 17   | 00:29.566 | 工作树       | 停留      |
| 18   | 00:30.266 | 工作树       | 停留      |
| 19   | 00:31.533 | 压缩提交     | 停留      |
| 20   | 00:32.300 | 压缩提交     | 悬停      |
| 21   | 00:32.800 | 压缩提交     | 点击      |
| 22   | 00:33.600 | 压缩提交     | 停留      |
| 23   | 00:34.566 | 远程仓库     | 停留      |
| 24   | 00:35.466 | 远程仓库     | 停留      |
| 25   | 00:36.633 | 远程仓库     | 点击      |
| 26   | 00:38.400 | 问题 #42     | 停留      |
| 27   | 00:41.133 | AI 风险检查  | 悬停      |
| 28   | 00:42.200 | AI 风险检查  | 停留      |
| 29   | 00:44.933 | 检查变更     | 停留      |
| 30   | 00:45.966 | 检查变更     | 停留      |
| 31   | 00:48.233 | 运行测试     | 停留      |
| 32   | 00:49.100 | 运行测试     | 停留      |
| 33   | 00:49.900 | 运行测试     | 切镜      |
| 34   | 00:51.233 | 一张小票     | 图解      |
| 35   | 00:55.000 | 五秒下载海报 | 定格 5 秒 |
