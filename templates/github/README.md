# 仓库自动化

当前选定 `.github/workflows/release.yml` 与仅被调用的 `.github/workflows/verify.yml`。推送 `v*` 标签或显式恢复未发布标签时，先以只读权限验证该标签源码，随后在各自的 runner 打包 macOS Universal、Windows x64、Linux x64。三平台产物齐备且通过校验后才发布。
标签发布和手动验收共用只读的 `.github/workflows/linux.yml`。正式发布按相同提交构建 Linux x64 的 DEB 与 AppImage，经校验后由发布任务写入同一版本的 Release、下载清单与 SHA-256。手动构建仅保留 14 天的验收产物。Linux 任务不读取签名密钥，手动升级。

本目录保留一致参考副本。`workflows/ci.yml` 和 `dependabot.yml` 未启用；如启用 Check，它只调用共用验证工作流。

官网由根目录 `vercel.json` 和 Vercel Git 集成部署，只允许 main 推送；没有官网 Actions 或 Pages 配置，
无需 Vercel Token。导入仓库并绑定域名后即可使用。

不需要 PAT。发布前自动恢复公开版本历史，发布后自动核验下载、签名清单和中英文日志，由 github-actions[bot] 非强制回写日志和快照，保留并发改动，不改版本或标签。官网直接读取公开下载清单，构建自动生成兜底快照。 密钥、系统证书和首次发版步骤见[发布流程](../../docs/releases.md)，
Vercel 配置见[官网文档](../../docs/website.md)。Issue/PR 模板不运行任务。
