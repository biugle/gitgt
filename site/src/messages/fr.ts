import type { Key } from '../i18n'
export const catalog: Record<Key, string> = {
  远程仓库: 'Dépôts distants',
  仓库分组说明:
    'Un même ajout de compte pour GitHub, Gitee, GitLab et Gitea auto-hébergé. Regroupez, cherchez et épinglez vos dépôts. Chargement à l’ouverture, sans clone ; passez au local pour modifier.',
  远程协作: 'Collaboration',
  远程协作说明:
    'Branches, tags et PR/MR selon les droits ; issues/commentaires en lecture. GitHub : dépôts personnels/partagés/org et issues amont. Certaines actions Gitee ouvrent le Web ; Blame Gitea reste local.',
  提交历史: 'Historique',
  提交历史说明:
    'Graphe toutes branches, tags à la demande, trois densités, filtres fixes, recherche SHA et copie multiple. Renommages entre pages ; recherche de code littérale/regex annulable.',
  分支审查: 'Revue de branche',
  分支审查说明:
    'Commits communs/propres entre branches, versions ou arbre de travail. Vues unifiée, mots, parallèle, flux ou Blame ; volets empilés, coloration/espaces optionnels, ZIP et récupération d’anciens commits.',
  暂存与提交: 'Indexation et commits',
  暂存历史说明:
    'Indexez lignes, blocs ou fichiers glissés pour séparer correctifs et débogage. Filtrez listes/arbres/types et agissez en lot. Désindexer une copie garde l’original. Confirmez l’abandon ; le commit inclut tout l’index.',
  多远端同步: 'Dépôts multiples',
  多远端同步说明:
    'Survolez ↑↓ pour commits entrants/sortants et adresses. Push multi-URL, suivis distincts ou commits locaux seuls. Actualisation : tous les distants par défaut, modifiable dans Git.',
  冲突处理: 'Conflits',
  冲突处理说明:
    'Prévisualisez les conflits avant fusion, puis résolvez les blocs entre fichiers. Comparez Base/Ours/Theirs ; gardez un côté ou les deux.',
  并行工作区: 'Worktrees parallèles',
  并行工作区说明:
    'Un worktree pour l’urgence, sans interrompre le travail. Quatre accès : base, sélection filtrée, suppression normale/forcée. Suppression distante désactivée, deux confirmations. Verrouillage et aperçu du nettoyage des dossiers propres fusionnés.',
  '本地 AI Agent': 'AI Agent local',
  本地AI说明:
    'IA désactivée par défaut. Agents locaux comme Codex, Claude Code ou Gemini CLI, modèles/raisonnement par tâche. Commits/Actions, revue et conflits ; confirmez chaque écriture.',
  轻量设计: 'Une empreinte mémoire réduite',
  轻量设计说明:
    'Rust + WebView système. Dépôts, différences et éditeur se chargent à la demande. Masquez l’encodage pour économiser.',
  个性外观: 'Apparence',
  个性外观说明:
    '21 palettes, thèmes clair et sombre, 8 langues, polices distinctes pour l’interface et les différences, animations réduites.',
  需要令牌: 'Faut-il un jeton ?',
  平台授权说明:
    'Git local : SSH/HTTPS ; distant : jetons, dont GitLab/Gitea auto-hébergés. Privé : droits requis. Le mode public GitHub interdit écritures/Blame authentifié. Un jeton expiré arrête les ZIP.',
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
    'Mac et Windows vérifient au démarrage. Confirmez après vérification de la signature. Sur Linux, téléchargez le nouveau paquet ici.',
  配置数据保存在哪里: 'Où sont mes réglages ?',
  本地配置说明:
    'Réglages locaux, Dev/production séparés. Groupes distants : configuration, pas d’historique/différences. Jetons de plateforme au coffre système. Contexte IA au CLI/fournisseur choisi ; chats par worktree : 3 jours par défaut.',
  下载: 'Télécharger',
  语言: 'Langue',
  使用许可: 'Usage personnel gratuit · Réemploi commercial sur accord',
  了解关联项目: 'Découvrir {name}',
  所有版本: 'Versions',
  反馈问题: 'Signaler un bug',
  官网标题: '{name} — Un client Git léger et multiplateforme',
  首页标题: 'Chaque dépôt,\nélégamment à sa place !',
  首页介绍:
    'Client Git léger en Rust. Examinez les changements distants et validez en local dans une même fenêtre. Changez de branche d’un double-clic et indexez ligne par ligne sans IA ni jetons.',
  下载平台: 'Télécharger pour {platform}',
  浏览界面: 'Voir l’interface',
  本地验收包: 'Test local',
  最新版本: 'Version {version}',
  未发布: 'Aucun paquet publié pour le moment',
  查看截图: 'Captures',
  演示视频: 'Démo vidéo',
  在哔哩哔哩观看: 'Voir sur Bilibili',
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
    'Choisissez le paquet et vérifiez SHA-256. Les captures peuvent montrer des fonctions non publiées.',
  未提供平台包: 'Aucun paquet pour cette plateforme',
  未标注架构: 'Architecture non précisée',
  下载加载中: 'Chargement des versions…',
  下载失败: 'Impossible de charger les téléchargements. Réessayez.',
  重试: 'Réessayer',
  复制校验值: 'Copier le SHA-256',
  已复制: 'Copié',
  复制失败: 'Copie impossible. Copiez manuellement.',
  系统要求: 'macOS 12+ Universal ; Windows x64 avec WebView2 ; Linux x64 en AppImage / DEB.',
  未配置仓库: 'Configurez un dépôt pour charger sa dernière version.',
  文件编辑与对比: 'Édition et comparaison de textes',
  文件编辑与对比说明:
    'Éditeur UTF-8 optionnel : édition/comparaison de 2–3 textes en bas, multicurseur, regex, format/compression JSON, historique ligne/fichier. Vérification externe avant sauvegarde ; 16 Mio/fichier.',
  免费与AI费用: 'Gratuit ? L’IA est-elle obligatoire ?',
  免费与AI费用说明:
    'Usage personnel toujours gratuit, sources disponibles. Utilisez, étudiez, modifiez et partagez en respectant la licence. Réemploi commercial sur autorisation. IA facultative via votre Agent local. GitGT ne fournit aucun service IA intégré et ne facture pas l’IA. Frais Agent/fournisseur selon votre offre.',
  Linux如何选包: 'AppImage ou DEB sous Linux ?',
  Linux选包说明:
    'AppImage portable : autorisez l’exécution puis ouvrez. Dépendances incluses, donc plus gros. DEB : Ubuntu/Debian, dépendances par le gestionnaire. Tous deux x64 avec Git système. Téléchargement et mémoire diffèrent.',
  AppImage用途: 'Portable entre distributions · autoriser l’exécution',
  DEB用途: 'Ubuntu / Debian · installation système',
}
