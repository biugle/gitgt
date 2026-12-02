import limits from './gitUiLimits.json'
import preview from './gitPreviewLimits.json'
import { useSettings } from '../store/settings'
export const lightMemory = () => useSettings.getState().lightweightMode
const mode = () => (lightMemory() ? limits.light : limits.normal)
export const budget = {
  gitGraphPage: () => mode().page,
  gitGraphPages: () => limits.pages,
  gitGraphRefs: () => mode().refs,
  gitGraphOutputBytes: () => mode().outputBytes,
  gitGraphRefBadges: () => limits.refBadges,
  gitRebaseCommits: () => mode().rebaseCommits,
  gitRebaseMessageBytes: () => limits.rebaseMessageBytes,
  gitRebasePlanBytes: () => limits.rebasePlanBytes,
  gitBlameMetaWidth: () => limits.blameMetaWidth,
  gitPreviewBytes: () =>
    Math.floor(
      useSettings.getState().gitDiffPreviewBytes / (lightMemory() ? preview.lightDivisor : 1),
    ),
  gitPreviewLines: () =>
    Math.floor(
      useSettings.getState().gitDiffPreviewLines / (lightMemory() ? preview.lightDivisor : 1),
    ),
  diffRows: () => (lightMemory() ? 1500 : 3000),
  gitErrorChars: () => 16384,
}
