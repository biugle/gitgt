import type { Key } from '../i18n'
export const catalog: Record<Key, string> = {
  远程仓库: 'Repositorios remotos',
  仓库分组说明:
    'Explora GitHub, Gitee y GitLab sin clonar. Agrupa proyectos por cuenta, búscalos y fíjalos en la página del grupo. Solo se cargan al abrirlos. Para editar, abre una copia importada o clona el proyecto.',
  远程协作: 'Colaboración',
  远程协作说明:
    'En GitHub, elige repositorios personales, compartidos o de una organización. Cada cuenta recupera su lista reciente. Gestiona ramas, etiquetas y PR/MR según tus permisos. Lee incidencias y comentarios del fork o del original. Abre o copia el enlace abajo a la derecha.',
  提交历史: 'Historial de commits',
  提交历史说明:
    'Consulta todas las ramas y, si quieres, las etiquetas. Cambia entre tres densidades sin perder tu posición, fija filtros, copia commits y desplázate para ver más. Busca cada commit local por su SHA y sigue los cambios de nombre. La búsqueda de código distingue mayúsculas y admite expresiones regulares. Carga 10 resultados a la vez o cancela.',
  分支审查: 'Revisión de ramas',
  分支审查说明:
    'Revisa los cambios desde el ancestro común, compara versiones o examina el árbol de trabajo. Consulta la autoría de ambos lados. Recupera un commit en otra rama sin tocar tus cambios. Con el botón derecho, exporta el código en ZIP. Cancela arriba a la izquierda.',
  暂存与提交: 'Preparación y commits',
  暂存历史说明:
    'Elige Lista, Árbol o Grupos por tipo y nombre. La cabecera actúa sobre el grupo filtrado. Selecciona o retira lo preparado, prepara el resto o confirma su descarte. Haz clic derecho en la selección o usa … para actuar por tipo, omitir archivos nuevos y copias o confirmar el descarte total. Pasa el cursor por la cifra o enfoca la opción para ver archivos y estados. Prepara líneas o bloques en ambas vistas. Ocultar espacios conserva los totales. Blame marca los cambios. Retirar una copia conserva el original. El filtro limita la vista. Se confirman todos los archivos preparados.',
  多远端同步: 'Varios remotos',
  多远端同步说明:
    'Pasa el cursor por ↑↓ para ver los commits exclusivos de cada lado. Comprueba la dirección y las URL de push y pull. Puedes cambiar o quitar la rama de seguimiento. Un guion indica commit solo local. Actualizar o hacer doble clic en MeiMei ejecuta fetch --all por defecto. Puedes cambiarlo en los ajustes de Git.',
  冲突处理: 'Conflictos',
  冲突处理说明:
    'Detecta conflictos en segundo plano antes de fusionar. Revisa el recuento, cambia de archivo y conserva uno o ambos lados. Cada commit nuevo comprueba submódulos y ejecuta hooks por defecto. Al reescribir, se omiten los hooks solo esa vez.',
  并行工作区: 'Worktrees paralelos',
  并行工作区说明:
    'Usa worktrees y Git-flow. Cerrar pestañas conserva archivos. El borrado normal respeta los ignorados. Arrastra pestañas o abre grupos locales en otra ventana. Minimizar conserva la página y el borrador. Abre proyectos, terminales y carpetas desde el menú de macOS.',
  '本地 AI Agent': 'AI Agent local',
  本地AI说明:
    'Activa el asistente y elige Gemini CLI, Antigravity CLI (agy acp), DeepSeek Harness, ZCode o Pi por tarea. Los modelos y ajustes predeterminados de Codex dependen de la CLI y la cuenta. Tab acepta el mensaje basado en el índice. Revisa cambios, resuelve conflictos o redacta scripts de Actions. Autoriza cada escritura del asistente. En Windows, repite la detección tras instalar la CLI.',
  轻量设计: 'Menor uso de memoria',
  轻量设计说明:
    'Tauri 2 usa la WebView del sistema. Rust limita la salida de Git. El historial se carga por páginas y solo se dibujan las filas cercanas a la vista. Al cambiar de proyecto se libera la vista anterior y se completan las escrituras.',
  个性外观: 'Apariencia',
  个性外观说明:
    '21 paletas, temas claro y oscuro, 8 idiomas, fuentes distintas para interfaz y diferencias y opción de reducir el movimiento.',
  需要令牌: '¿Necesito un token?',
  平台授权说明:
    'Push y pull reutilizan SSH o HTTPS. Consulta asistentes de credenciales, rutas de claves y estado de ssh-agent en los ajustes de Git. Para la API, abre allí la página de tokens, incluso en GitLab autogestionado, y pega el token generado. El ojo lo muestra temporalmente. El modo público de GitHub excluye escrituras y Blame autenticado. Los repositorios privados requieren un token autorizado. Si caduca el token, se cancela la exportación ZIP remota.',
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
    'Por defecto, GitGT busca y descarga actualizaciones al iniciar. Tras verificar la firma, confirma la instalación y el reinicio. También puedes buscar en Ajustes → Acerca de.',
  配置数据保存在哪里: '¿Dónde están mis ajustes?',
  本地配置说明:
    'Las versiones de desarrollo y estable guardan sus datos por separado en el equipo. Los chats duran 3 días por worktree por defecto. Los grupos remotos guardan tu selección sin almacenar los repositorios.',
  下载: 'Descargar',
  语言: 'Idioma',
  开源许可: 'Licencia MIT',
  了解关联项目: 'Conoce {name}',
  所有版本: 'Versiones',
  反馈问题: 'Avisar de un fallo',
  官网标题: '{name} — Un cliente Git ligero y multiplataforma',
  首页标题: 'Cada repositorio,\ncon elegancia en su lugar!',
  首页介绍:
    'Un cliente Git ligero hecho con Rust. Revisa cambios remotos y haz commits locales en una ventana.',
  下载平台: 'Descargar para {platform}',
  浏览界面: 'Ver interfaz',
  本地验收包: 'Prueba local',
  最新版本: 'Última versión {version}',
  未发布: 'Aún no hay paquetes publicados',
  查看截图: 'Explorar la interfaz real',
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
    'Las capturas pueden mostrar funciones en desarrollo. Consulta las notas de la versión disponible.',
  未提供平台包: 'Aún no hay paquete para esta plataforma',
  未标注架构: 'Arquitectura sin indicar',
  下载加载中: 'Cargando versiones…',
  下载失败: 'No se pudieron cargar las descargas. Inténtalo de nuevo.',
  重试: 'Reintentar',
  复制校验值: 'Copiar SHA-256',
  已复制: 'Copiado',
  复制失败: 'No se pudo copiar. Cópialo manualmente.',
  系统要求: 'macOS 12+ y Windows con WebView2.',
  未配置仓库: 'Configura un repositorio para cargar su última versión.',
}
