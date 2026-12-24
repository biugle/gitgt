export type MascotProject = {
  root: string
  available: boolean
  busy: string | null
  refreshing: boolean
  refreshAndFetch: () => void
}

export const MASCOT_PROJECT_EVENT = 'gitgt:mascot-project'
let project: MascotProject | null = null

export function currentMascotProject() {
  return project
}

export function publishMascotProject(value: MascotProject) {
  project = value
  window.dispatchEvent(new Event(MASCOT_PROJECT_EVENT))
  return () => {
    if (project !== value) return
    project = null
    window.dispatchEvent(new Event(MASCOT_PROJECT_EVENT))
  }
}
