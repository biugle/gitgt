import type { Key } from '../i18n'
export const catalog: Record<Key, string> = {
  远程仓库: 'Dépôts distants',
  仓库分组说明:
    'Consultez GitHub, Gitee et GitLab sans cloner. Regroupez les projets par compte, cherchez-les et épinglez-les sur la page du groupe. Seul le projet ouvert se charge. Pour modifier le code, ouvrez une copie importée ou clonez le dépôt.',
  远程协作: 'Collaboration',
  远程协作说明:
    'Sur GitHub, choisissez vos dépôts personnels, partagés ou d’organisation. Chaque compte retrouve sa liste récente. Gérez branches, tags et PR/MR selon vos droits. Lisez les tickets et commentaires du fork ou du dépôt amont. Ouvrez ou copiez le lien en bas à droite.',
  提交历史: 'Historique',
  提交历史说明:
    'Affichez toutes les branches et, au choix, les tags. Changez de densité (trois niveaux) sans perdre votre place, verrouillez les filtres, copiez les commits et faites défiler la suite. En local, recherchez chaque commit par son SHA et suivez les renommages. La recherche de code respecte la casse, accepte les expressions régulières et affiche 10 résultats à la fois. Annulez à tout moment.',
  分支审查: 'Revue de branche',
  分支审查说明:
    'Examinez les changements depuis l’ancêtre commun, comparez deux versions ou votre copie de travail. Blame indique l’auteur de chaque côté. Retrouvez un commit sur une nouvelle branche sans toucher au travail en cours. Un clic droit exporte les sources en ZIP. Annulez en haut à gauche.',
  暂存与提交: 'Indexation et commits',
  暂存历史说明:
    'Choisissez Liste, Arborescence ou Groupes par type et nom. Depuis l’en-tête du groupe filtré, sélectionnez ou désindexez les fichiers indexés, indexez les autres ou confirmez leur abandon. Un clic droit agit sur la sélection. Le menu … permet de traiter un type, d’exclure ajouts et copies ou de confirmer l’abandon de tous les résultats. Survolez le nombre ou ciblez l’option pour voir les fichiers et leur état. Indexez lignes ou blocs dans les deux vues. Masquer les espaces conserve les totaux. Blame signale les modifications. Désindexer une copie préserve l’original. Le filtre limite l’aperçu. La validation inclut tout l’index.',
  多远端同步: 'Dépôts multiples',
  多远端同步说明:
    'Survolez ↑↓ pour voir les commits propres à chaque côté. Vérifiez le sens et les URL avant l’envoi ou la récupération. Modifiez ou retirez la branche suivie. Un tiret garde le commit en local. Actualiser ou un double-clic sur MeiMei lance par défaut fetch --all, configurable dans Git.',
  冲突处理: 'Conflits',
  冲突处理说明:
    'Avant la fusion, détectez les conflits en arrière-plan. Suivez le décompte, changez de fichier et gardez un côté ou les deux. Par défaut, un nouveau commit vérifie les sous-modules et lance les hooks. Une réécriture les ignore pour cette opération.',
  并行工作区: 'Worktrees parallèles',
  并行工作区说明:
    'Utilisez les worktrees et Git-flow. Fermer un onglet garde les fichiers. La suppression normale protège les fichiers ignorés. Déplacez les onglets ou ouvrez les groupes locaux dans une autre fenêtre. La réduction conserve la page et le brouillon. Ouvrez projets, terminaux et dossiers depuis le menu macOS.',
  '本地 AI Agent': 'AI Agent local',
  本地AI说明:
    'Activez l’assistant et choisissez par tâche Gemini CLI, Antigravity CLI (agy acp), DeepSeek Harness, ZCode ou Pi. Les modèles Codex et leurs réglages par défaut dépendent du CLI et du compte. Tab accepte le message proposé à partir de l’index. Examinez les changements, résolvez les conflits ou rédigez des scripts Actions. Validez chaque écriture de l’assistant. Sous Windows, relancez la détection après installation du CLI.',
  轻量设计: 'Une empreinte mémoire réduite',
  轻量设计说明:
    'Tauri 2 utilise la WebView du système. Rust limite la sortie de Git. L’historique se charge par pages et seules les lignes proches de la zone visible sont affichées. En changeant de projet, GitGT libère la vue précédente et termine les écritures.',
  个性外观: 'Apparence',
  个性外观说明:
    '21 palettes, thèmes clair et sombre, 8 langues, polices distinctes pour l’interface et les différences, animations réduites.',
  需要令牌: 'Faut-il un jeton ?',
  平台授权说明:
    'Push et pull réutilisent SSH ou HTTPS. Les réglages Git indiquent les assistants d’identification, les chemins des clés et l’état de ssh-agent. Pour l’API, ouvrez la page des jetons depuis ces réglages, même sur GitLab auto-hébergé, puis collez le jeton créé. L’œil l’affiche brièvement. Le mode public GitHub exclut les écritures et Blame authentifié. Les dépôts privés exigent un jeton autorisé. Si le jeton expire, l’export ZIP distant s’arrête.',
  需要安装Git: 'Git est-il requis ?',
  需要安装Git说明: 'Git système requis, Git LFS facultatif.',
  导航: 'Navigation',
  查看仓库: 'Voir le code sur GitHub',
  仓库收藏数: 'GitHub Stars : {count}',
  主页: 'Accueil',
  常见问题: 'FAQ',
  更新日志: 'Nouveautés',
  暂无更新日志: 'Aucune note de version publiée.',
  支持哪些系统: 'Quels systèmes ?',
  如何迁移设置: 'Comment migrer ?',
  迁移设置说明:
    'Transférez préférences, groupes locaux et réglages Git facultatifs en JSON. Les scripts exigent le même système. Projets, identifiants et clés restent sur place.',
  如何更新软件: 'Comment mettre à jour ?',
  软件更新说明:
    'Par défaut, GitGT vérifie et télécharge au lancement. Après vérification de la signature, confirmez l’installation et le redémarrage. Contrôle manuel dans Réglages → À propos.',
  配置数据保存在哪里: 'Où sont mes réglages ?',
  本地配置说明:
    'Les versions de développement et stable stockent leurs données séparément en local. Les échanges restent 3 jours par worktree par défaut. Les groupes distants gardent vos choix sans stocker les dépôts.',
  下载: 'Télécharger',
  语言: 'Langue',
  开源许可: 'Licence MIT',
  了解关联项目: 'Découvrir {name}',
  所有版本: 'Versions',
  反馈问题: 'Signaler un bug',
  官网标题: '{name} — Un client Git léger et multiplateforme',
  首页标题: 'Chaque dépôt,\nélégamment à sa place !',
  首页介绍:
    'Un client Git léger écrit en Rust. Examinez les changements distants et validez en local dans la même fenêtre.',
  下载平台: 'Télécharger pour {platform}',
  浏览界面: 'Voir l’interface',
  本地验收包: 'Test local',
  最新版本: 'Version {version}',
  未发布: 'Aucun paquet publié pour le moment',
  查看截图: 'Voir l’interface réelle',
  欢迎界面: 'Accueil',
  放大截图: 'Agrandir la capture',
  关闭: 'Fermer',
  跟随系统: 'Système',
  切换主题: 'Changer de thème ({theme})',
  暂停截图滚动: 'Pause du défilement',
  继续截图滚动: 'Reprendre le défilement',
  截图行: 'Rangée {row}',
  原始大小: 'Taille originale',
  适应窗口: 'Adapter à la fenêtre',
  上一张截图: 'Image précédente',
  下一张截图: 'Image suivante',
  截图位置: 'Image {current} sur {total}',
  查看截图细节: 'Examiner la capture',
  浅色: 'Clair',
  深色: 'Sombre',
  选择平台: 'Choisissez votre OS',
  选择下载平台: 'Choisir une plateforme',
  下载介绍:
    'Les captures peuvent montrer des fonctions en développement. Consultez les notes de la version disponible.',
  未提供平台包: 'Aucun paquet pour cette plateforme',
  未标注架构: 'Architecture non précisée',
  下载加载中: 'Chargement des versions…',
  下载失败: 'Impossible de charger les téléchargements. Réessayez.',
  重试: 'Réessayer',
  复制校验值: 'Copier le SHA-256',
  已复制: 'Copié',
  复制失败: 'Copie impossible. Copiez manuellement.',
  系统要求: 'macOS 12+ et Windows avec WebView2.',
  未配置仓库: 'Configurez un dépôt pour charger sa dernière version.',
}
