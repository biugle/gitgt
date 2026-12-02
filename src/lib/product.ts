import { name, identifier, version, development } from '../../app.config.json'
/** Compile-time selection; development metadata is removed from production frontend assets. */
export const developmentBuild =
  import.meta.env.DEV || import.meta.env.VITE_GITGT_DEVELOPMENT === 'true'
export const productName = developmentBuild ? development.name : name
export const productIdentifier = developmentBuild ? development.identifier : identifier
export const productVersion = version
