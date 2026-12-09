import { name, identifier, version, development } from '../../app.config.json'
/** Compile-time selection; development metadata is removed from production frontend assets. */
const developmentBuild = import.meta.env.DEV || import.meta.env.VITE_GITGT_DEVELOPMENT === 'true'
export const productName = developmentBuild ? development.name : name
/** Browser-only cache keys stay short so the isolated development identity fits the startup budget. */
export const productStorageNamespace = developmentBuild ? 'd' : identifier
export const productVersion = version
