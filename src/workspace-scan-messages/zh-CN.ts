import type { ScanCatalog } from '../workspace-scan-copy'
export const catalog = {
  是否导入: '是否导入',
  项目名称: '项目名称',
  分组: '分组',
  确认导入: '确认导入',
  正在扫描目录: '正在扫描目录',
  导入: '导入',
  导入并打开: '导入并打开',
  请选择项目: '请至少选择一个项目。',
  导入数量上限: '一次最多选择 {count} 个项目。',
  分组已删除: '目标分组已删除，请重新扫描选择分组。',
  全选: '全选',
  项目已存在: '部分项目已导入，请重新扫描。',
} satisfies ScanCatalog
