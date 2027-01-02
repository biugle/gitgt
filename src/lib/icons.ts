import { commonPaths, createIcon } from '../shared/icons'
const paths = {
  ...commonPaths,
  eye: '<path d="M2.8 12S6.4 6.4 12 6.4 21.2 12 21.2 12 17.6 17.6 12 17.6 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.6"/>',
  cloud: '<path d="M6.5 18a4.5 4.5 0 1 1 .7-8.95 6 6 0 0 1 11.72 1.14A4 4 0 0 1 18 18Z"/>',
  hosted: '<path d="M5 19V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0 0 4h12v-4M9 3v8l2-1.5 2 1.5V3"/>',
  warning: '<path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3h.01"/>',
  pin: '<path d="m9 3 6 0-1 6 4 4v2H6v-2l4-4zM12 15v6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.3 1.7L12 12.5V14m0 3h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  branch:
    '<path d="M7 7v10M17 7v2a7 7 0 0 1-7 7H7"/><circle cx="7" cy="5" r="2"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="5" r="2"/>',
  worktree:
    '<path stroke-dasharray="2 2" d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  worktreeLock:
    '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  worktreeUnlock:
    '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0m-4 8v2"/>',
  worktreeClear: '<path d="m14 10 6-7M5 12l5-5 8 6-3 6q-6 3-13-2zM6 19l3-4m2 5 2-4"/>',
  worktreeCreate:
    '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v3M3 7v11a2 2 0 0 0 2 2h5"/><path d="M8 11h3a3 3 0 0 1 3 3v1"/><circle cx="17" cy="18" r="3"/><path d="M17 16.5v3m-1.5-1.5h3"/>',
  folder:
    '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  box: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.3l8 4.5"/>',
  server:
    '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6"/>',
  groupManage:
    '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/><path d="M14 14h7m-7 4h7"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',
  hello: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  settings:
    '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m10 2-.5 3-2 1-3-.7-2 3 2.1 2v3L2.5 15l2 3 3-.7 2 1 .5 3h4l.5-3 2-1 3 .7 2-3-2.1-1.7v-3l2.1-2-2-3-3 .7-2-1L14 2Z"/>',
  listCheck:
    '<path d="M9 6h11.5M9 12h11.5M9 18h11.5"/><path d="m3.5 6 .8.8L5.8 5m-2.3 7 .8.8 1.5-1.6m-2.3 7 .8.8 1.5-1.6"/>',
  minimize: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  restore: '<path d="M8 4h12v12h-4M4 8h12v12H4Z"/>',
  fullscreen: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  refresh: '<path d="M20 10a8 8 0 0 0-14-5L3 8m0-5v5h5m-4 6a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/>',
  restart:
    '<rect x="3" y="4" width="13" height="12" rx="2"/><path d="M7 20h5m-2.5-4v4m8-10a5.5 5.5 0 0 1 1.5 10.8M19 18v3h-3"/>',
} as const
export type Icon = keyof typeof paths | 'gitgt'
export const icon = createIcon(paths)
