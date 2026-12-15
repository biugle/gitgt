# GitGT · C3 macOS N06 独立签名补测

**通过。** 2026-12-15 09:22:02 至 09:22:06（UTC+8），macOS 27.2.1 arm64，Apple Git 2.54.0，GnuPG 2.5.24。前次 Mac 台账的“未运行”是当时状态；本次直接执行 C3 的原测试二进制，不借用旧包结果、不重编译、不改产品源码。Windows 对本条 `#[cfg(unix)]` 测试不适用；本结果不替代任一平台的原生界面、签名设置或发行签名验收。

## 实测

`src-tauri/src/commands/git_signing.rs` 中的隔离用例创建一次性仓库和权限为 0700 的独立密钥目录，生成 Ed25519 测试密钥并核对可用密钥及身份。走产品 `commit_with_options` 路径要求签名，检查提交对象存在 `gpgsig` 且 `git verify-commit HEAD` 成功；切到无效密钥时必须失败，逐一断言 HEAD 和索引树未变化。未使用个人密钥或提交业务代码。

```text
running 1 test
test commands::git_signing::tests::openpgp_commit_and_key_metadata_use_only_an_isolated_keyring ... ok

test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 228 filtered out; finished in 4.00s
```

退出码 0。结束后复查测试仓库、独立密钥目录、备用密钥环内容、本次工具的代理及 keyboxd 进程，均无残留。另 228 项在本次命令中被过滤，不计入本条结果。

## 复跑与证据

先核实新候选自己的测试程序和源清单，绝不跨版本套用。仅在一次性隔离环境执行：空 HOME、独立临时目录和 GNUPGHOME、禁用系统及全局 Git 配置、仅 file 传输、禁止终端交互。用 `gpgconf --list-dirs` 确认组件路径指向临时工具。此处 TEST_BIN 表示经核对的本次候选 Rust 测试程序。

```sh
rtk proxy "$TEST_BIN" --ignored --exact commands::git_signing::tests::openpgp_commit_and_key_metadata_use_only_an_isolated_keyring --test-threads=1
```

以下全部为 SHA-256：

- C3 运行清单 612/612：`4d3e5ac45572d66becab1773b290e9ecf96b7bb625dc087504c1ade4e77df798`。
- C3 完整清单 627/627：`2f76df026c441546c25aeba01fbac0a18d2e7fd67c11e67addbe24151364bdc3`。
- 签名实现及用例：`b65037486b116a532b60cdce1dfeff5a2723da10d38b6ee1d130751c042ad5ce`。
- 前次 N01–05 日志（核对相同的测试程序名）：`ef94ae7e7bdc7f0d7baa7ad8be8d47ea03f3dcad5e76e7429a47dc3545f8aeae`。
- Mach-O arm64 测试程序 `gitgt-ffe8bfc678a09bb5`：`5c9691dabb802acf72647f8215557faeba5a275f16443e5df8831c32fdb728f0`。
- 本次 N06 原始测试输出：`f1d124f2405d219c5e901e04d8ff96d44db5c9a10d92b181bdae121818674b25`。

## 隔离工具来源

从 conda-forge osx-arm64 主渠道下载，逐包与 Anaconda 包元数据的 SHA-256 对照后只提取所需可执行文件和动态库。使用临时 `gpgconf.ctl` 指定工具根目录；仅在启动 gpg 的子进程内指定该目录的库路径以解析 ncurses 依赖，参数原样传递。没有系统安装、没有执行包的安装脚本。下表列出校验的归档，不代表每个组件均在运行时被加载。

```text
8ec22f0ba25cbfc2e64d70cf29459eccd7ffdf6436f6a6ff15bbfef799f7d4f6  bzip2-1.0.8-h4e30115_10.conda
3e1b9115df3d4213b19b1fe10022b0584cbf3134348e60335346c7ee5359438d  gnupg-2.5.24-h1775f82_0.conda
45c4961b3bdf4e95b9f37f69fe9531449789a3737dc4006b8e582747c6c2dc09  icu-79.1-py311h7f96da7_0.conda
0d8ec81850417d106df2cd4d4cb21e1597c8ce9a930bc86857ea504eb8e08dd4  libassuan-3.0.2-h286801f_0.conda
16f8f5fff8f2c67b46309dff79388bcb0967790dca51204cf4e862bad80e0964  libcxx-23.1.7-hc645fd0_0.conda
45b1b91ff0b7dcfb2d31ffcdc156be2cb93998d80764f9a1f4bbd6a51e5a318a  libgcrypt-lib-1.12.2-hb001647_2.conda
064b977cb718c601e67522bf592238ec5053dc0dbc366f0b2ac306a634818299  libgpg-error-1.62-hf1ae617_0.conda
689a14968267f2f97c07112fca5636e7d756036b9aee969911267c20bd3eea1f  libiconv-1.18-he4c29f2_3.conda
50cd23514846dd057c5d3d4f38e29a7948909e51b3b53b99fe4b8a541971edb0  libintl-1.0-hae62183_1.conda
1fb2da81dd151baf940bfb90b9bfe8b14a57ab75d28b95fd5adde89e14b8b288  libksba-1.6.7-h00cdb27_0.conda
060e8003d4f7ecf22b05e520114f7bcb8492a5faacd6c11a47efe28d0e37a4d4  libsqlite-3.55.0-he18a9e5_0.conda
0e4f1c06ab6a229b88e87ae0bb0359303cd6ee0d61e26bdeb93fd63e4c321d6e  libzlib-1.3.2-hd9a3630_4.conda
7024a48c8c0d0114ed4ab53c76bf9275d50e91ba7cea367a9aead638d3c29c68  ncurses-6.6-he64c551_1.conda
e6f12cee635860a2f70dc40ad28d20d80cdabf566dfab2db1ca0489b1fb891a9  npth-1.8-h286801f_0.conda
3b2343fb4120dd864ceb050123a84943c4cce3f65c0d010d82950af873d6e3f0  ntbtls-0.3.2-h1059232_0.conda
a27eb4b71e187e72b493fb9cae4276566bbaf5a3c243a01bf51019294c010e88  readline-8.3-hf868849_2.conda
```
