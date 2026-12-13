import { checkI18n } from './i18n-check.mjs'

const report = checkI18n()
if (report.errors.length) {
  console.error(report.errors.map((error) => `i18n: ${error}`).join('\n'))
  process.exitCode = 1
} else {
  console.log(
    `i18n check passed: ${report.groupCount} catalogs, ${report.localeCount} languages, ${report.entryCount} source entries.`,
  )
}
