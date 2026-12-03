const { readFileSync, statSync } = require('node:fs')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

module.exports = async function archiveRelease({
  github,
  context,
  core,
  version,
  directory = process.cwd(),
}) {
  const { mergeRecords, consumeSummary } = await import(
    pathToFileURL(join(__dirname, 'archive-release.mjs')).href
  )
  const { releaseHistoryMarkdown } = await import(
    pathToFileURL(join(__dirname, 'release-history.mjs')).href
  )
  const { validVersion, compareVersions } = await import(
    pathToFileURL(join(__dirname, 'versions.mjs')).href
  )
  if (!validVersion(version)) throw new Error('Invalid archive version')
  const local = (path) => {
    const file = join(directory, path)
    if (statSync(file).size > 8 * 1024 * 1024)
      throw new Error('Release history exceeds archive limit')
    return readFileSync(file, 'utf8')
  }
  const incoming = JSON.parse(local('changes/releases.json'))
  if (!Array.isArray(incoming) || incoming[0]?.version !== version)
    throw new Error('Missing published record')
  const downloads = JSON.parse(local('downloads.json'))
  if (downloads.version !== version || downloads.local)
    throw new Error('Missing published downloads')
  const fragments = { en: local('release-fragment.md'), zh: local('release-fragment.zh.md') }
  const repo = context.repo
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: ref } = await github.rest.git.getRef({ ...repo, ref: 'heads/main' })
    const parent = ref.object.sha
    const { data: commit } = await github.rest.git.getCommit({ ...repo, commit_sha: parent })
    const readCache = new Map()
    const read = async (path) => {
      if (readCache.has(path)) return readCache.get(path)
      try {
        const { data } = await github.rest.repos.getContent({ ...repo, path, ref: parent })
        if (data.type !== 'file' || data.encoding !== 'base64' || data.size > 8 * 1024 * 1024)
          throw new Error('Invalid archive source')
        const text = Buffer.from(data.content, 'base64').toString('utf8')
        readCache.set(path, text)
        return text
      } catch (error) {
        if (error.status === 404) {
          readCache.set(path, null)
          return null
        }
        throw error
      }
    }
    const contents = new Map()
    const previous = await read('changes/releases.json')
    const records = mergeRecords(previous ? JSON.parse(previous) : [], incoming)
    contents.set('changes/releases.json', JSON.stringify(records, null, 2) + '\n')
    for (const language of ['en', 'zh']) {
      const markdown = releaseHistoryMarkdown(records, language)
      contents.set(`CHANGELOG.${language}.md`, markdown)
      if (language === 'en') contents.set('CHANGELOG.md', markdown)
      const path = `changes/unreleased${language === 'zh' ? '.zh' : ''}.md`
      const current = await read(path)
      if (current != null) contents.set(path, consumeSummary(current, fragments[language]))
    }
    if (!version.split('+')[0].includes('-')) {
      const current = JSON.parse((await read('site/published-release.json')) || '{}')
      if (
        !current.version ||
        (validVersion(current.version) && compareVersions(version, current.version) >= 0)
      )
        contents.set(
          'site/published-release.json',
          JSON.stringify(
            { ...current, ...downloads, repository: `${repo.owner}/${repo.repo}` },
            null,
            2,
          ) + '\n',
        )
    }
    const tree = []
    for (const [path, content] of contents) {
      if (content !== (await read(path))) tree.push({ path, mode: '100644', type: 'blob', content })
    }
    if (!tree.length) {
      core.info('Published release already archived')
      return
    }
    const { data: nextTree } = await github.rest.git.createTree({
      ...repo,
      base_tree: commit.tree.sha,
      tree,
    })
    const author = {
      name: 'github-actions[bot]',
      email: '41898282+github-actions[bot]@users.noreply.github.com',
    }
    const { data: nextCommit } = await github.rest.git.createCommit({
      ...repo,
      message: `docs(release): archive v${version}`,
      tree: nextTree.sha,
      parents: [parent],
      author,
      committer: author,
    })
    try {
      await github.rest.git.updateRef({
        ...repo,
        ref: 'heads/main',
        sha: nextCommit.sha,
        force: false,
      })
      core.info(`Archived v${version} with github-actions[bot]`)
      return
    } catch (error) {
      if (attempt === 2 || ![409, 422].includes(error.status)) throw error
      // Re-read main and recompute only owned files; never force over concurrent work.
    }
  }
}
