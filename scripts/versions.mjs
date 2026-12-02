export function validVersion(value) {
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(
      value,
    )
  return Boolean(
    match &&
    (!match[4] ||
      match[4]
        .split('.')
        .every((part) => !/^\d+$/.test(part) || part === '0' || !part.startsWith('0'))),
  )
}
export function compareVersions(a, b) {
  const parse = (value) => {
    const [core, ...pre] = value.replace(/^v/, '').split('+')[0].split('-')
    return { core: core.split('.').map(Number), pre: pre.join('-').split('.').filter(Boolean) }
  }
  const x = parse(a),
    y = parse(b)
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i]
  if (!x.pre.length || !y.pre.length) return x.pre.length ? -1 : y.pre.length ? 1 : 0
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === undefined) return -1
    if (y.pre[i] === undefined) return 1
    if (x.pre[i] === y.pre[i]) continue
    const xn = /^\d+$/.test(x.pre[i]),
      yn = /^\d+$/.test(y.pre[i])
    if (xn && yn) return Number(x.pre[i]) - Number(y.pre[i])
    if (xn !== yn) return xn ? -1 : 1
    return x.pre[i] < y.pre[i] ? -1 : 1
  }
  return 0
}
