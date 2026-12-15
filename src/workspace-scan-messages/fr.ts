import type { ScanCatalog } from '../workspace-scan-copy'
export const catalog = {
  是否导入: 'Importer',
  项目名称: 'Projet',
  分组: 'Groupe',
  确认导入: 'Confirmer l’importation',
  正在扫描目录: 'Analyse du dossier',
  导入: 'Importer',
  导入并打开: 'Importer et ouvrir',
  请选择项目: 'Sélectionnez au moins un projet.',
  导入数量上限: 'Sélectionnez au maximum {count} projets.',
  分组已删除: 'Le groupe cible a été supprimé. Relancez l’analyse pour choisir un groupe.',
  全选: 'Tout sélectionner',
  项目已存在: 'Certains projets ont déjà été importés. Relancez l’analyse.',
} satisfies ScanCatalog
