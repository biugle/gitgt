import { afterEach, expect, it } from 'vitest'
import { commitIdentity, useGit } from './git'

const initialGit = useGit.getState()
const project = '/identity/project'
const other = '/identity/other'
const globalIdentity = { name: 'Global', email: 'global@example.test' }
const projectIdentity = { name: 'Project', email: 'project@example.test' }
const temporaryIdentity = { name: 'Temporary', email: 'temporary@example.test' }

afterEach(() => {
  useGit.setState(initialGit, true)
})

it('scopes temporary author overrides by repository and falls back to saved project/global identity', () => {
  useGit.setState({
    identities: {
      [project]: {
        global: globalIdentity,
        effective: projectIdentity,
        useGlobal: false,
      },
      [other]: {
        global: globalIdentity,
        effective: globalIdentity,
        useGlobal: true,
      },
    },
    temporaryIdentities: {},
  })

  useGit.getState().setTemporaryIdentity(project, temporaryIdentity)
  expect(commitIdentity(project)).toEqual(temporaryIdentity)
  expect(commitIdentity(other)).toEqual(globalIdentity)

  useGit.getState().clearTemporaryIdentity(project)
  expect(commitIdentity(project)).toEqual(projectIdentity)
  expect(commitIdentity(other)).toEqual(globalIdentity)

  useGit.getState().setTemporaryIdentity(other, temporaryIdentity)
  useGit.getState().clearTemporaryIdentity(project)
  expect(commitIdentity(other)).toEqual(temporaryIdentity)
})
