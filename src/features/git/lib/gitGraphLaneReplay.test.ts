import { expect, it } from 'vitest'
import {
  GRAPH_MAX_LANES,
  GRAPH_MAX_PARENTS_PER_COMMIT,
  layoutGitGraphWithState,
  type GraphLaneSlots,
} from './gitGraphLayout'
import type { GitGraphCommit } from './ipc'

const commit = (sha: string, ...parents: string[]): GitGraphCommit => ({
  sha,
  parents,
  author: '',
  email: '',
  subject: sha,
  time: 0,
})

function checkReplay(
  commits: GitGraphCommit[],
  ascending: boolean,
  filtered: boolean,
  baseline: string,
  lanes: GraphLaneSlots = [],
  truncated = false,
) {
  const args = [commits, ascending, filtered, lanes.length > 0, lanes, baseline, truncated] as const
  const full = layoutGitGraphWithState(...args)
  const replay = layoutGitGraphWithState(...args, 'lanes')
  expect(replay).toStrictEqual({ rows: [], lanes: full.lanes, truncated: full.truncated })
  return replay
}

it('replays page boundaries with identical lane colors, overlays and next-page rows', () => {
  const history = [
    commit('side', 'shared'),
    commit('merge', 'main', 'shared'),
    commit('main', 'base'),
    commit('shared', 'base'),
    commit('base'),
  ]
  for (const ascending of [true, false]) {
    const order = (page: GitGraphCommit[]) => (ascending ? [...page].reverse() : page)
    for (const filtered of [true, false]) {
      for (let split = 0; split <= history.length; split++) {
        const prefix = order(history.slice(0, split))
        const suffix = order(history.slice(split))
        const seed = checkReplay(prefix, ascending, filtered, 'shared')
        const preceding = layoutGitGraphWithState(prefix, ascending, filtered, false, [], 'shared')
        const render = ({ lanes, truncated }: typeof seed) =>
          layoutGitGraphWithState(suffix, ascending, filtered, false, lanes, 'shared', truncated)
        expect(render(seed)).toStrictEqual(render(preceding))
        checkReplay(suffix, ascending, filtered, 'shared', seed.lanes, seed.truncated)
      }
    }
  }
})

it('keeps a dirty HEAD route in lane zero while replaying a middle-page seed', () => {
  const history = [
    commit('remote-uat-tip', 'remote-uat-parent'),
    commit('head', 'head-parent'),
    commit('remote-uat-parent', 'shared-parent'),
    commit('head-parent', 'shared-parent'),
  ]
  const working = commit('*', 'head')
  const complete = layoutGitGraphWithState([working, ...history], false, false)

  for (let split = 0; split <= history.length; split++) {
    const prefix = history.slice(0, split)
    const suffix = history.slice(split)
    const replay = layoutGitGraphWithState(
      [working, ...prefix],
      false,
      false,
      false,
      [],
      'head',
      false,
      'lanes',
    )
    const fullPrefix = layoutGitGraphWithState([working, ...prefix], false, false)
    const nextPage = layoutGitGraphWithState(
      [working, ...suffix],
      false,
      false,
      false,
      replay.lanes,
      'head',
      replay.truncated,
    )

    expect(replay.lanes).toEqual(fullPrefix.lanes)
    expect(replay.lanes[0]?.sha).toBe(
      split < 2 ? 'head' : split < history.length ? 'head-parent' : 'shared-parent',
    )
    expect(nextPage.rows.slice(1)).toEqual(complete.rows.slice(split + 1))
    if (prefix.some((commit) => commit.sha === 'head')) expect(nextPage.rows[0].edges).toEqual([])
    else expect(nextPage.rows[0].edges[0]).toMatchObject({ from: 0, to: 0, toSha: 'head' })
  }
})

it('keeps truncation sticky even for omitted nodes and does not emit a working marker', () => {
  for (const count of [1, 24, GRAPH_MAX_LANES, GRAPH_MAX_LANES + 1]) {
    const tips = Array.from({ length: count }, (_, i) => commit('tip' + i, 'parent' + i))
    const seed = checkReplay([commit('*', 'tip0'), ...tips], false, false, 'tip0')
    expect(seed.truncated).toBe(count > GRAPH_MAX_LANES)
    const next = checkReplay([commit('parent0')], false, false, '', seed.lanes, seed.truncated)
    expect(next.truncated).toBe(seed.truncated)
  }
  const parents = Array.from({ length: GRAPH_MAX_PARENTS_PER_COMMIT + 1 }, (_, i) => 'p' + i)
  expect(checkReplay([commit('merge', ...parents)], false, false, '').truncated).toBe(true)
})
