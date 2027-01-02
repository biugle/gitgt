import type { Key } from '../i18n'
export const catalog: Record<Key, string> = {
  远程仓库: 'Repositorios remotos',
  仓库分组说明:
    'Añade cuentas de GitHub, Gitee, GitLab y Gitea propio en un mismo flujo. Agrupa, busca y fija repositorios. Se cargan al abrirlos, sin clonar; pasa a una copia local para editar.',
  远程协作: 'Colaboración',
  远程协作说明:
    'Ramas, etiquetas y PR/MR según permisos; issues/comentarios de lectura. GitHub: repos propios/compartidos/org e issues del origen. Algunas acciones Gitee abren la web; Blame Gitea es local.',
  提交历史: 'Historial de commits',
  提交历史说明:
    'Gráfico con todas las ramas, etiquetas bajo demanda, tres densidades, filtros fijos, búsqueda SHA y copia múltiple. Renombrados entre páginas; búsqueda de código literal/regex cancelable.',
  分支审查: 'Revisión de ramas',
  分支审查说明:
    'Commits comunes/propios entre ramas, versiones o árbol de trabajo. Vistas unificada, por palabras, paralela, flujo o Blame; paneles apilados, resaltado/espacios opcionales, ZIP y recuperación de commits.',
  暂存与提交: 'Preparación y commits',
  暂存历史说明:
    'Prepara líneas, bloques o archivos arrastrados para separar arreglos y depuración. Filtros por lista/árbol/tipo y lotes. Despreparar copias conserva originales. Confirma descartar; el commit incluye todo el índice.',
  多远端同步: 'Varios remotos',
  多远端同步说明:
    'Pasa por ↑↓ para commits entrantes/salientes y direcciones. Push multi-URL, seguimientos distintos o commits solo locales. Actualizar obtiene todos los remotos por defecto; se cambia en Git.',
  冲突处理: 'Conflictos',
  冲突处理说明:
    'Previsualiza conflictos antes de fusionar y resuelve bloques entre archivos. Compara Base/Ours/Theirs y conserva un lado o ambos.',
  并行工作区: 'Worktrees paralelos',
  并行工作区说明:
    'Worktree para urgencias sin interrumpir tareas. Cuatro accesos: base, selección filtrada y borrado normal/forzado. Borrado remoto apagado, dos confirmaciones. Bloquea worktrees y previsualiza limpieza de directorios limpios fusionados.',
  '本地 AI Agent': 'AI Agent local',
  本地AI说明:
    'IA apagada por defecto. Agentes locales como Codex, Claude Code o Gemini CLI, modelo/razonamiento por tarea. Commits/Actions, revisión y conflictos; confirma cada escritura.',
  轻量设计: 'Menor uso de memoria',
  轻量设计说明:
    'Rust + WebView del sistema. Repositorios, diferencias y editor bajo demanda. Oculta la codificación para ahorrar recursos.',
  个性外观: 'Apariencia',
  个性外观说明:
    '21 paletas, temas claro y oscuro, 8 idiomas, fuentes distintas para interfaz y diferencias y opción de reducir el movimiento.',
  需要令牌: '¿Necesito un token?',
  平台授权说明:
    'Git local: SSH/HTTPS; remoto: tokens, incluso GitLab/Gitea propios. Privados requieren acceso. Modo público GitHub impide escritura/Blame autenticado. Tokens caducados detienen ZIP.',
  需要安装Git: '¿Necesito Git?',
  需要安装Git说明: 'Git del sistema obligatorio, Git LFS opcional.',
  导航: 'Navegación',
  查看仓库: 'Ver código en GitHub',
  仓库收藏数: 'GitHub Stars: {count}',
  主页: 'Inicio',
  常见问题: 'Preguntas frecuentes',
  更新日志: 'Cambios',
  暂无更新日志: 'Aún no hay notas de versión publicadas.',
  支持哪些系统: '¿Sistemas compatibles?',
  如何迁移设置: '¿Cómo migro ajustes?',
  迁移设置说明:
    'Transfiere preferencias, grupos locales y ajustes opcionales de Git en JSON. Los scripts requieren el mismo sistema. Proyectos, credenciales y claves se quedan en el equipo.',
  如何更新软件: '¿Cómo actualizo?',
  软件更新说明:
    'Mac y Windows buscan al iniciar. Confirma tras verificar la firma. En Linux, descarga aquí el paquete nuevo.',
  配置数据保存在哪里: '¿Dónde están mis ajustes?',
  本地配置说明:
    'Ajustes locales, Dev/producción separados. Grupos remotos: configuración, no historial/diferencias. Tokens de plataforma en almacén del sistema. Contexto IA al CLI/proveedor elegido; chats por worktree: 3 días por defecto.',
  下载: 'Descargar',
  语言: 'Idioma',
  使用许可: 'Uso personal gratis · Reutilización comercial con permiso',
  了解关联项目: 'Conoce {name}',
  所有版本: 'Versiones',
  反馈问题: 'Avisar de un fallo',
  官网标题: '{name} — Un cliente Git ligero y multiplataforma',
  首页标题: 'Cada repositorio,\ncon elegancia en su lugar!',
  首页介绍:
    'Cliente Git ligero en Rust. Revisa cambios remotos y haz commits locales en una ventana. Cambia de rama con doble clic y prepara líneas sin IA ni gasto de tokens.',
  下载平台: 'Descargar para {platform}',
  浏览界面: 'Ver interfaz',
  本地验收包: 'Prueba local',
  最新版本: 'Última versión {version}',
  未发布: 'Aún no hay paquetes publicados',
  查看截图: 'Capturas',
  演示视频: 'Vídeo demo',
  在哔哩哔哩观看: 'Ver en Bilibili',
  欢迎界面: 'Bienvenida',
  放大截图: 'Ampliar captura',
  关闭: 'Cerrar',
  跟随系统: 'Sistema',
  切换主题: 'Cambiar tema ({theme})',
  暂停截图滚动: 'Pausar desplazamiento',
  继续截图滚动: 'Reanudar desplazamiento',
  截图行: 'Fila {row}',
  原始大小: 'Tamaño original',
  适应窗口: 'Ajustar a la ventana',
  上一张截图: 'Imagen anterior',
  下一张截图: 'Imagen siguiente',
  截图位置: 'Imagen {current} de {total}',
  查看截图细节: 'Ver detalles de la captura',
  浅色: 'Claro',
  深色: 'Oscuro',
  选择平台: 'Elige plataforma',
  选择下载平台: 'Elegir plataforma',
  下载介绍:
    'Elige el paquete y verifica SHA-256. Las capturas pueden incluir funciones sin publicar.',
  未提供平台包: 'Aún no hay paquete para esta plataforma',
  未标注架构: 'Arquitectura sin indicar',
  下载加载中: 'Cargando versiones…',
  下载失败: 'No se pudieron cargar las descargas. Inténtalo de nuevo.',
  重试: 'Reintentar',
  复制校验值: 'Copiar SHA-256',
  已复制: 'Copiado',
  复制失败: 'No se pudo copiar. Cópialo manualmente.',
  系统要求: 'macOS 12+ Universal; Windows x64 requiere WebView2; Linux x64 con AppImage / DEB.',
  未配置仓库: 'Configura un repositorio para cargar su última versión.',
  文件编辑与对比: 'Edición y comparación de textos',
  文件编辑与对比说明:
    'Editor UTF-8 opcional: edición/comparación de 2–3 textos al pie, multicursor, regex, formato/compresión JSON e historial de líneas/archivos. Revisa cambios externos al guardar; 16 MiB/archivo.',
  免费与AI费用: '¿Es gratis? ¿Necesito IA?',
  免费与AI费用说明:
    'Uso personal siempre gratis, con código disponible. Usa, aprende, modifica y comparte respetando la licencia. Reutilización comercial con permiso. IA opcional con tu Agent local. GitGT no ofrece IA integrada ni cobra por IA. Tarifas del Agent/proveedor según tu plan.',
  Linux如何选包: '¿AppImage o DEB en Linux?',
  Linux选包说明:
    'AppImage portátil: da permiso y abre. Incluye dependencias, por eso ocupa más. DEB: Ubuntu/Debian, dependencias por el gestor. Ambos x64 con Git del sistema. Tamaño descargado no es memoria usada.',
  AppImage用途: 'Portátil entre distribuciones · permiso de ejecución',
  DEB用途: 'Ubuntu / Debian · instalación del sistema',
}
