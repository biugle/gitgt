# GitGT 历史图 · 离线复跑

这是[两轮测量](git-graph-ab-evidence.md)的自包含复跑说明。仅针对可信的本地 GitGT 源码和本地已安装的依赖，不启动用户日常应用，不读取用户仓库内容，不连网。运行前先检查脚本；SHA-256 只验证提取完整性，不证明来源可信。测试不是平台验收，也不接入 CI 或正式构建。

## 1. 取出测量工具与记录

在有 B01 提交对象和候选改动的仓库根目录执行。示例要求 RTK、仓库锁定依赖、项目 Node、Python 3.9+；原生部分只在 macOS 图形会话下使用本机 AppKit、WebKit、Clang 与 SDK。将 `DOC` 设为存放这两份 Markdown 的目录，`D` 为新建的私有临时目录。下面命令只提取，不运行附录。

```sh
set -e
DOC=docs/git-graph-review
D="$(rtk proxy mktemp -d -t gitgt-graph-ab)"
rtk proxy python3 - "$DOC" "$D" <<'PY'
from pathlib import Path
import hashlib, re, sys
doc, d = map(Path, sys.argv[1:])
assert d.is_dir() and not any(d.iterdir())
scripts = "fixture.cjs source.cjs seed.cjs bench.cjs native.cjs device.js native.m monitor.py report.cjs overview.py".split()
files = ["seed-prototype.json"]
for tag in ("", "-repeat"):
    files += ["seed"+tag+".json", "node"+tag+".json"]
    files += ["wk"+tag+"/"+p for p in ("inputs.json", "resource.json", "native.jsonl")]
fence = chr(96)*3
pattern = r'<!-- gitgt-ab ([a-zA-Z0-9./_-]+) ([a-f0-9]{64}) -->\s*'+fence+'text\n(.*?)'+fence
for kind, names, folder in (("evidence", files, d/"recorded"), ("replay", scripts, d)):
    md = (doc / ("git-graph-ab-"+kind+".md")).read_text(encoding="utf-8")
    blocks = re.findall(pattern, md, re.S)
    assert sorted(name for name, _, _ in blocks) == sorted(names)
    for name, checksum, body in blocks:
        value = body.encode()
        assert name in names and hashlib.sha256(value).hexdigest() == checksum, name
        p = folder/name
        p.parent.mkdir(exist_ok=True, parents=True)
        with p.open("xb") as f:
            f.write(value)
print("Extracted and checked", d)
PY
```

## 2. 复算已记录的指标

请先阅读附录。复算不会打开窗口，也不会执行 Git 命令。原生计时的单行 JSON 在 `native.jsonl`，宿主资源在 `resource.json`，最终汇总由脚本重算。`overview.py` 还按配对比值排序给出描述性范围，20 对时取第 6、15 个值；样本存在相关性，不据此做显著性断言。

```sh
for tag in '' '-repeat'; do
  r="$D/recorded"
  rtk proxy node "$D/report.cjs" "$r/wk$tag" > "$r/wk-summary$tag.json"
  rtk proxy python3 "$D/overview.py" "$r/seed$tag.json" "$r/node$tag.json" "$r/wk-summary$tag.json"
done
```

## 3. 新跑两轮

先确认空闲、退出并发构建，核对当前工作树文件 SHA-256 与记录的 `host.inputs.B` 一致。不要为了复跑而覆盖当前改动。A 按 `git show` 从 B01 取源码，B 读取工作树，不靠分支名判断；只有另做对照时才指定 `GITGT_AB_BASE`。比较有意义的前提是实例、机器、输入及版本一致。WebKit 测试会短暂弹出标题带“合成图渲染测试”的本地窗口，保持可见，自动关闭。

```sh
unset GITGT_AB_BASE GITGT_WK_CAPABILITY_ONLY
rtk proxy /usr/bin/clang -O1 -fobjc-arc -framework AppKit -framework WebKit -Wall -o "$D/wkprobe" "$D/native.m"
for tag in '' '-repeat'; do
  rtk proxy mkdir -m 700 "$D/wk$tag"
  rtk proxy node "$D/native.cjs" "$D/wk$tag"
  rtk proxy node --expose-gc "$D/seed.cjs" actual > "$D/seed$tag.json"
  rtk proxy node --expose-gc "$D/bench.cjs" 20 > "$D/node$tag.json"
  rtk proxy python3 "$D/monitor.py" "$D/wk$tag"
  rtk proxy node "$D/report.cjs" "$D/wk$tag" > "$D/wk-summary$tag.json"
  rtk proxy python3 "$D/overview.py" "$D/seed$tag.json" "$D/node$tag.json" "$D/wk-summary$tag.json"
done
```

## 4. 解释与清理

- `fixture.cjs` 构造确定性 DAG，`source.cjs` 取两版布局代码、真实 GraphLayer 和主题，使用项目 TypeScript 转译为 ES2022。不是整个应用打包过程。若图层边界或导入变化，先复查抽取器。只在本地可信源码上运行，不支持外部上传的任意脚本。
- `seed.cjs actual` 验证候选回放状态等价与返回结果体积；不带 actual 的模式只用于旧版原型，在新版本上会因源形态不符而停止。每个种子提交按 SHA 长度、每个父 SHA 再加 4 字节、固定 32 字节计算。
- `bench.cjs`：每轮交替 AB/BA。线性布局、构桶每次取 8 调用均值，其余布局和构桶只跑 1 次；每个正式布局、构桶样本前强制 GC。构桶共用基线行，固定视口取 100 调用均值，移动视口取连续 80 个窗口均值。曲线和每帧可见桶选择分别计时。表中 p50/p95 使用最近秩，不剔除离群值。
- `native.cjs` 和 `device.js` 用生产 React、GraphLayer、默认浅色变量及合成数据在内存中重放。AppKit 宿主只载入本地生成的 HTML 字符串，使用非持久化 WKWebView，禁止外部导航及网络，超时自动退出。无截图、无浏览器自动化、无私有 API。真实滚动输入到屏幕更新的耗时仍需单独测量。
- `commit` 含 props、构桶、选取、React 同步协调和 DOM 写入；`reactOnly` 为扣除构桶和选取的差值，仍含 props/DOM。`scroll` 包含可能触发的同步布局。`reactDOMAndScroll` 是合计，不可与子阶段重复求和。`rafInterval` 和 `nextRAF` 仅用于观察调度。
- 宿主原始资源计数来自 `proc_pid_rusage`。辅助工具只在文档 0、6、13 完成后取进程快照，并区分父子关系与可能同时出现的 WebKit 进程，不能当作应用完整进程树。原始记录保留计量值，不需要 PID。测试后只保留授权范围内的脚本、输入指纹和测量数据，不发布生成的 React 页面、本机二进制或临时目录。

## 5. 复跑工具源码

<details>
<summary>fixture.cjs</summary>

<!-- gitgt-ab fixture.cjs 115a1e82ab6534d8cb40205aa16b6d90f08a80f620eb08e47118c4e537d65ac2 -->

```text
// Synthetic fixtures: P02 and the accepted adjacent-join sample only, no user data.
function history(scene, n = 1000) {
  const size = +(scene.match(/\d+$/) || [1])[0]
  const commit = (sha, ...parents) => ({ sha, parents, author: '', email: '', subject: 'synthetic', time: 0 })
  const slots = Array.from({length: size}, (_, i) => 'b'+i)
  if (scene === 'linear' || scene.startsWith('parallel')) {
    const open = slots.slice(), data = [commit('start', ...open)]
    while (data.length < n - size - 1) {
      const i = (data.length * 7) % size, parent = 's'+data.length
      data.push(commit(open[i], parent))
      open[i] = parent
    }
    return data.concat(open.map(s => commit(s, 'end')), commit('end'))
  }
  const block = scene.startsWith('nested') ? [
    commit('start', ...slots), commit('b0','top'), commit('b1','top'), commit('top','join'),
    commit('b2','join'), commit('b3','join'), commit('join','inner','b5','b6','b9'),
    commit('inner','next'), commit('b4','next'), commit('b5','next'), commit('b6','next'),
    commit('next','end'), ...slots.slice(7).map(s=>commit(s,'end')), commit('end')
  ] : (() => {
    const first = [0,4,7,10,12,13,15], second = [9,18]
    return [
      commit('fan', ...slots),
      ...slots.map((s,i)=>commit(s, first.includes(i)?'A':second.includes(i)?'B':'arm'+i)),
      commit('A','B'),commit('B','C'),
      ...slots.flatMap((s,i) => first.includes(i)||second.includes(i)?[]:[commit('arm'+i,'C')]),
      commit('C','D'),commit('D')
    ]
  })()
  const out = []
  for(let repeat = 0;out.length<n;repeat++){
    const sha = s=>repeat+':'+s
    for (const c of block) {
      out.push(commit(sha(c.sha),...c.parents.map(sha)))
      if(out.length===n)break
    }
  }
  return out
}
module.exports = history
```

</details>

<details>
<summary>source.cjs</summary>

<!-- gitgt-ab source.cjs 18c5111ff4ec64db09a3a9b8518ab45086c0c01bd37cf0ae4416ef6c20fdc10e -->

```text
// From trusted GitGT root only. Reads source tree or immutable commit with git show.
// No source changes, runtime checks, remote connections or project-local output.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const req = require('node:module').createRequire(path.resolve('package.json'))
const ts = req('typescript')
const sha = body=>createHash('sha256').update(body).digest('hex')
const baseline = process.env.GITGT_AB_BASE || 'c27886ff8180c1e85006a567b66aeec6dd0991af'
if(!/^[a-f0-9]{40}$/.test(baseline))throw Error('Use full baseline SHA')
function cmd(...args) {
  return execFileSync('rtk',['proxy',...args],{encoding:'utf8'})
}
const inputs = {A:{},B:{}}
const read = (side,file) => {
  const src = (side==='A'? cmd('git','show',baseline+':'+file) : fs.readFileSync(file,'utf8')).replaceAll('\r\n','\n')
  inputs[side][file]=sha(src)
  return src
}
const paths={
  layout:'src/features/git/lib/gitGraphLayout.ts',
  limits:'src/features/git/lib/gitUiLimits.json',
  layer:'src/features/git/components/GitGraphView.tsx',
  palette:'src/theme/graphPalette.ts',
  colors:'src/features/git/lib/gitGraphColors.ts',
  theme:'src/theme/palettes/default-light.json',
  styles:'src/styles.css',
}
const transpile=(body,tsx=false)=>ts.transpileModule(body,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},fileName:tsx?'layer.tsx':'input.ts',
}).outputText
const load=(body,imports={})=>{
  const exp={}
  require('node:vm').compileFunction(body,['exports','require'])(exp,source=>{
    if(!(source in imports))throw Error('Unexpected import '+source)
    return imports[source]
  })
  return exp
}
function source(side) {
  const layoutSource=read(side,paths.layout)
  const layoutJs=transpile(layoutSource)
  const limits=JSON.parse(read(side,paths.limits))
  const layout=load(layoutJs,{'./gitUiLimits.json':limits})
  const paletteJs=transpile(read(side,paths.palette))
  const palette=load(paletteJs)
  const theme=JSON.parse(read(side,paths.theme))
  const paletteArgs=[theme.ui.bg,theme.dark,{panel:theme.ui.panel,fg:theme.ui.fg,accent:theme.ui.accent,defaultLight:true}]
  const view=read(side,paths.layer)
  const layer=view.slice(view.indexOf('const GraphLayer = memo(function GraphLayer'),view.indexOf('\nexport function GitGraphView'))
  if(!layer.startsWith('const GraphLayer')||!layer.includes('data-git-graph-path'))throw Error('GraphLayer shape changed: audit before replay')
  const colorsJs=transpile(read(side,paths.colors))
  const layerJs=transpile(
    'import {memo,useMemo} from "react"; import {graphRowPathsByRow,graphVisiblePaths,graphNodeCenterY,graphLaneX} from "layout"; import {gitLaneColor} from "colors"; export '+layer,true)
  const layerCss={...palette.graphLanePaletteCssVars(...paletteArgs),'--c-bg':theme.ui.bg,'--c-muted':theme.ui.muted}
  return {layout,layoutJs,layerJs,colorsJs,paletteJs,limits,palette,paletteArgs,layerCss,layerHash:sha(layer),layoutHash:sha(layoutSource)}
}
const capture=()=>({time:new Date().toISOString(),memory:process.memoryUsage(),load:os.loadavg(),free:os.freemem(),
  cpu:os.cpus().reduce((sum,{times})=>{for(const k in times)sum[k]=(sum[k]||0)+times[k];return sum},{})})
const host=()=>({platform:os.platform(),arch:os.arch(),cpu:os.cpus()[0].model,cpuCount:os.cpus().length,release:os.release(),totalmem:os.totalmem(),
  node:process.version,ts:ts.version,react:req('react/package.json').version,base:baseline,head:cmd('git','rev-parse','HEAD').trim(),inputs})
const percentile=(values,q)=> values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1]
const round=n=>Number(n.toFixed(6))
const stats=values=>({p50:round(percentile(values,.5)),p95:round(percentile(values,.95))})
const compare=(a,b) => {
  const ratios=b.map((v,i)=>a[i]>0?v/a[i]:null).filter(x=>x!==null)
  const pct=x=>x===null?null:round((x-1)*100)
  const ratio=q=>{const base=percentile(a,q);return base>0?pct(percentile(b,q)/base):null}
  return {A:stats(a),B:stats(b),p50pct:ratio(.5),p95pct:ratio(.95),pairedPct:ratios.length?pct(percentile(ratios,.5)):null,
    pairedAbove:ratios.filter(r=>r>=1.10).length,pairedDefined:ratios.length,rounds:a.length}
}
module.exports={read,source,baseline,cmd,req,inputs,sha,transpile,load,host,capture,stats,compare,round}
```

</details>

<details>
<summary>seed.cjs</summary>

<!-- gitgt-ab seed.cjs 8dfd0d9eb1c9ae9ab45ffd2be56269fa1e3775ed70cda7b8f0995cca5a938f3f -->

```text
// Isolated preview only; never writes source. Requires trusted current source tree.
// Full materialization vs skipping row emission on an otherwise identical seed/append replay.
const {read,load,transpile,sha,compare,stats,host,capture}=require('./source.cjs')
const assert=require('node:assert/strict'), history=require('./fixture.cjs')
if (!global.gc) throw Error('Use --expose-gc')
const src=read('B','src/features/git/lib/gitGraphLayout.ts')
const limits=JSON.parse(read('B','src/features/git/lib/gitUiLimits.json'))
function variant(source){
  const marker='    const parentLanes = rawParentLanes.map('
  const split='      truncated = true\n      const edges: GraphEdge[] = before.flatMap('
  const start='  initialTruncated = false,\n): GraphLayoutState {'
  for(const token of [marker,split,start])assert.equal(source.split(token).length,2)
  return source.replace(start,'  initialTruncated = false,\n  mode = "rows",\n): GraphLayoutState {')
    .replace(split, '      truncated = true\n      if (mode === "lanes") continue\n      const edges: GraphEdge[] = before.flatMap(')
    .replace(marker, '    if (mode === "lanes") {\n      lanes = nextLanes.slice(0, GRAPH_MAX_LANES)\n      continue\n    }\n'+marker)
}
const final=process.argv[2]==='actual'
const [old,next]=final?[read('A','src/features/git/lib/gitGraphLayout.ts'),src]:[src,variant(src)]
const compile=s=>load(transpile(s),{'./gitUiLimits.json':limits})
const [base,cand]=[compile(old),compile(next)]
const full=(data,baseline)=>base.layoutGitGraphWithState(data,false,false,false,[],baseline)
const thin=(data,baseline)=>cand.layoutGitGraphWithState(data,false,false,false,[],baseline,false,'lanes')
const report={start:capture(),inputs:{old:sha(old),next:sha(next)},scope:final?'actual':'virtual variant, product unmodified',host:host(),samples:[]}
const runs=12, warmups=4
let keep
function timeIt(fn,data,head,heap){
  if(heap){keep=null;global.gc()}
  const bytes=process.memoryUsage().heapUsed
  const t=process.hrtime.bigint()
  const value=fn(data,head)
  const dt=Number(process.hrtime.bigint()-t)/1e6
  const edges=value.rows.reduce((sum,r)=>sum+r.incomingEdges.length+r.edges.length,0)
  keep=value
  if(heap)global.gc()
  return {elapsed:dt,edges,retained:heap?process.memoryUsage().heapUsed-bytes:null}
}
for (const [scene,n] of [['parallel24',600],['nested24',1000],['parallel64',2200]]){
  const hash=s=>sha(s).slice(0,40)
  const data=history(scene,n+120).slice(0,n).map(c=>({...c,sha:hash(c.sha),parents:c.parents.map(hash)}))
  const bytes=data.reduce((sum,row)=>sum+row.sha.length+row.parents.length*44+32,0)
  assert.ok(bytes<=limits.normal.outputBytes/4)
  const head=data[0].sha
  const control=full(data,head), preview=thin(data,head)
  assert.ok(preview.rows.length===0)
  assert.deepStrictEqual(preview.lanes,control.lanes)
  assert.equal(preview.truncated,control.truncated)
  const raw=[[],[]], fns=[full,thin]
  for(let i=-warmups;i<runs;i++){
    for(const side of (i%2===0?[0,1]:[1,0])){
      const sample=timeIt(fns[side],data,head,i>=0)
      if(i>=0)raw[side].push(sample)
    }
  }
  const measure={scene,n,bytes,edges:raw[0][0].edges,retainedBytes:raw.map(samples=>stats(samples.map(s=>s.retained))),
    duration:compare(...raw.map(samples=>samples.map(s=>s.elapsed))),raw}
  report.samples.push(measure)
  const {raw:_raw,...summary}=measure
  console.error(JSON.stringify(summary))
}
report.end=capture()
console.log(JSON.stringify(report,null,2))
```

</details>

<details>
<summary>bench.cjs</summary>

<!-- gitgt-ab bench.cjs e23ebd916282cff5d3f06654c95b16be08db25bcb037e67902317933294b0ebb -->

```text
// node --expose-gc $D/bench.cjs [rounds] > $D/<new>.json
const test = require('node:assert/strict')
const history = require('./fixture.cjs')
const {source,inputs,host,capture,compare,sha,stats} = require('./source.cjs')
const A=source('A'), B=source('B')
test.deepStrictEqual(A.limits,B.limits)
const count=Number(process.argv[2]||20), warm=Math.ceil(count/3)
test.ok(Number.isInteger(count)&&count>=6&&count<=80&&count%2===0 && !!global.gc)
const report={host:host(),start:capture(),warm,count,unit:'milliseconds/call',samples:[],visibility:[],overhead:[],note:'Synthetic component cost, not Tauri, IPC or frame timing. Compare matched rows, AB/BA, no outlier trimming.'}
const timer=process.hrtime.bigint
let sink=0
function pulse(fn,loops) {
  let result=0
  const s=timer()
  for(let j=0;j<loops;j++)result+=fn(j)
  const elapsed=Number(timer()-s)*1e-6
  sink=(sink+result)|0
  return elapsed/loops
}
function pair(scene,phase,fnA,fnB,loops,heap=false){
  const samples=[[],[]], fns=[fnA,fnB]
  for(let i=-warm;i<count;i++){
    for(const side of (i%2===0?[0,1]:[1,0])){
      if(heap&&i>=0)global.gc()
      const value=pulse(fns[side],loops)
      if(i>=0)samples[side].push(value)
    }
  }
  const stats=compare(...samples)
  const entry={scene,phase,loops,stats,samples}
  report.samples.push(entry)
  console.error(scene,phase,JSON.stringify(stats))
}
function verify(scene){
  const data=history(scene)
  test.equal(data.length,1000)
  const l=A.layout.layoutGitGraphWithState(data,false,false)
  const r=B.layout.layoutGitGraphWithState(data,false,false)
  const compact=rows=>rows.map(row=>[row.commit.sha,row.lane,row.colorLane,row.width,row.edges.length,row.incomingEdges.length])
  test.deepStrictEqual(compact(l.rows),compact(r.rows))
  test.ok(!l.truncated&&!r.truncated)
  const rows=l.rows
  const a=A.layout.graphRowPathsByRow(rows,false,28)
  const b=B.layout.graphRowPathsByRow(rows,false,28)
  const flat=a.reduce((s,p)=>s+p.length,0)
  const n=+(scene.match(/\d+/)||[1])[0]
  test.equal(Math.max(...rows.map(r=>r.width)),n)
  test.deepStrictEqual(a.map(paths=>paths.length),b.map(paths=>paths.length))
  let changed=0
  for(let j=0;j<a.length;j++){
    const old=a[j], next=b[j]
    const byID=new Map(old.map(p=>[p.id,p]))
    for(const seg of next) {
      const prior=byID.get(seg.id)
      if(!prior||seg.toSha!==prior.toSha||seg.fromSha!==prior.fromSha||seg.colorLane!==prior.colorLane||seg.startLane!==prior.startLane||seg.endLane!==prior.endLane)
        throw Error('identity drift '+scene+' r'+j+' '+seg.id)
      if(seg.d!==prior.d)changed++
    }
  }
  const visible=[]
  for(const [start,end] of [[0,1],[32,70],[489,511],[477,523],[999,1000]]){
    const expect=A.layout.graphVisiblePaths(a,start,end,28,false)
    const touched=new Set()
    const wrapped=new Proxy(b,{get(target,key){
      if(typeof key==='string' && /^\d+$/.test(key))touched.add(+key)
      return target[key]
    }})
    const actual=B.layout.graphVisiblePaths(wrapped,start,end,28,false)
    test.deepStrictEqual(actual.map(p=>p.id).sort(),expect.map(p=>p.id).sort())
    test.ok([...touched].every(i=>i>=start-1&&i<=end))
    test.ok(actual.every(p=>p.minY<=end*28&&p.maxY>=start*28))
    visible.push({start,end,buckets:touched.size,paths:actual.length})
  }
  report.visibility.push({scene,paths:flat,changed,visible})
  return {data,rows,a,b}
}
function fixture(scene){
  const {data,rows,a,b}=verify(scene)
  const lay=impl=>()=>impl.layout.layoutGitGraph(data,false,false).length
  const build=impl=>()=>impl.layout.graphRowPathsByRow(rows,false,28).length
  const slide=(impl,groups)=>j=>{
    const start=420+(j%80)
    return impl.layout.graphVisiblePaths(groups,start,start+46,28,false).length
  }
  const fixed=(impl,groups)=>()=>impl.layout.graphVisiblePaths(groups,489,511,28,false).length
  pair(scene,'layout',lay(A),lay(B),scene==='linear'?8:1,true)
  pair(scene,'buckets',build(A),build(B),scene==='linear'?8:1,true)
  pair(scene,'viewport22',fixed(A,a),fixed(B,b),100)
  pair(scene,'slide46',slide(A,a),slide(B,b),80)
  const subset=rows.slice(0,B.limits.pages*B.limits.normal.page)
  const selected=subset.at(-1).commit.sha, cs=subset.map(row=>row.commit)
  const scan=()=>Math.max(1,...subset.map(r=>r.width))+(subset.some(r=>r.commit.sha==='*')?1:0)+(cs.find(c=>c.sha===selected)?1:0)
  const prep=Array.from({length:count+warm},()=>pulse(scan,512)).slice(warm)
  report.overhead.push({scene,rows:subset.length,name:'three extant scans under worst-case absent * + last selected',...stats(prep)})
  report['after_'+scene]=capture()
}
for(const scene of ['linear','parallel24','joins20','nested24','nested64'])fixture(scene)
function palette(impl){return ()=>Object.keys(impl.palette.graphLanePaletteCssVars(...impl.paletteArgs)).length}
pair('light','palette-creation-only',palette(A),palette(B),80)
report.end=capture(); report.sink=sink
report.status='observations only: host load + paired repeat check required; microbenchmark never clears P01'
console.log(JSON.stringify(report,null,2))
```

</details>

<details>
<summary>native.cjs</summary>

<!-- gitgt-ab native.cjs 2773182aa878e759b6aa021ac012f27df72332166c50abbdf11ce19dd57eae5c -->

```text
// Extract exactly the production GraphLayer, React DOM and palette from each trusted source.
// Keep generated desktop WebKit pages private and ephemeral. No local or remote Git data.
const {source,req,host,sha}=require('./source.cjs')
const {createRequire}=require('node:module')
const fs=require('node:fs'), path=require('node:path')
const hist=require('./fixture.cjs')
const out=process.argv[2]
if(!out||!fs.statSync(out).isDirectory())throw Error('give an empty private output dir')
const domReq=createRequire(req.resolve('react-dom/package.json'))
function runtime(loader,pkg,file=pkg){
  return fs.readFileSync(path.join(path.dirname(loader.resolve(pkg+'/package.json')),'cjs',file+'.production.js'),'utf8')
}
const deps={
  react:runtime(req,'react'),
  'react/jsx-runtime':runtime(req,'react','react-jsx-runtime'),
  scheduler:runtime(domReq,'scheduler'),
  'react-dom':runtime(req,'react-dom'),
  'react-dom/client':runtime(req,'react-dom','react-dom-client')
}
const data={}
const runner=fs.readFileSync(path.join(__dirname,'device.js'),'utf8')
for(const side of ['A','B']) {
  const impl=source(side)
  const modules={
    ...deps,'./gitUiLimits.json':'module.exports = '+JSON.stringify(impl.limits),
    layout:impl.layoutJs,'../../../theme/graphPalette':impl.paletteJs,colors:impl.colorsJs,layer:impl.layerJs
  }
  const code=Object.entries(modules).map(([key,src])=>JSON.stringify(key)+': function(module,exports,require){\n'+src+'\n}').join(',\n')
  const css=Object.entries(impl.layerCss).map(([name,val])=>{
    if(!/^--c-[\w-]+$/.test(name)||!/^#[\da-f]{3,8}$/i.test(val))throw Error('bad style '+name+' '+val)
    return name+':'+val
  }).join(';')
  const js='const SIDE="'+side+'", historyData='+hist.toString()+';\n'+
    'const defs={'+code+'},cache=Object.create(null); function require(k){if(cache[k])return cache[k].exports;const m={exports:{}};cache[k]=m;defs[k](m,m.exports,require);return m.exports}\n'+runner
  const html='<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<style>:root{'+css+'}html,body,#app{margin:0;width:100%;height:100%;overflow:hidden;background:var(--c-bg)}#app{position:relative;overflow:auto} [data-git-graph-layer]{position:absolute;inset:0 auto auto 0} [data-git-graph]{display:block;overflow:hidden}</style>'+
    '<div id="app"></div><script>'+js.replace(/<\/script/ig,'<\\/script')+'</script>'
  fs.writeFileSync(path.join(out,side+'.html'),html,{flag:'wx',mode:0o600})
  data[side]={layerHash:impl.layerHash,layoutHash:impl.layoutHash,htmlHash:sha(html),bytes:Buffer.byteLength(html)}
}
fs.writeFileSync(path.join(out,'inputs.json'),JSON.stringify({host:host(),data},null,2),{flag:'wx'})
```

</details>

<details>
<summary>device.js</summary>

<!-- gitgt-ab device.js 7e776d1bf185220ea6a76697e45bcbe52c4fb66e8a5faa36aefbd0bdd8908db4 -->

```text
// Synthetic, offline, actual production React + GraphLayer. rAF is not a paint event.
(() => {
  const start = performance.now()
  const send = record=>window.webkit.messageHandlers.bench.postMessage(record)
  const fail=e=>send({error:String(e?.message||e).slice(0,200),side:SIDE})
  window.addEventListener('error',fail,{once:true})
  const now=()=>performance.now()
  const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(now())))
  async function compare(){
    const React=require('react'), {createRoot}=require('react-dom/client'), {flushSync}=require('react-dom')
    const graph=require('layout')
    const counts={bucket:0,visible:0}, cpu={bucket:0,visible:0}
    for(const [phase,method] of [['bucket','graphRowPathsByRow'],['visible','graphVisiblePaths']]){
      const original=graph[method]
      graph[method]=function(...args) {
        counts[phase]++
        const s=now(),value=original(...args)
        cpu[phase]+=now()-s
        return value
      }
    }
    const {GraphLayer}=require('layer')
    const app=document.getElementById('app')
    const root=createRoot(app)
    const out={side:SIDE,width:innerWidth,height:innerHeight,scale:devicePixelRatio,react:React.version,visibility:[],actions:[],scriptStart:start,
      entries:globalThis.PerformanceObserver?.supportedEntryTypes||[]}
    const height=28, rowsVisible=Math.ceil(innerHeight/height)
    function render(scene,rows,ascending,index,phase,layout){
      const base=counts.bucket,pick=counts.visible
      const bucket=cpu.bucket,visible=cpu.visible
      const head=rows[0].commit.sha
      const t=now()
      const props={rows,width:graph.graphColumnWidthForLanes(Math.max(...rows.map(row=>row.width))),ascending,head,
        visibleStart:index-12,visibleEnd:index+rowsVisible+12,showWorkingNode:false,rowHeight:height}
      flushSync(()=>root.render(React.createElement(GraphLayer,props)))
      const commitEnd=now()
      app.scrollTop=index*height
      const end=now()
      if(counts.bucket-base!==(phase==='mount'?1:0)||counts.visible-pick!==1)throw Error('unexpected geometry memoization')
      const shape={scene,phase,ascending,layout,bucket:cpu.bucket-bucket,select:cpu.visible-visible,commit:commitEnd-t,scroll:end-commitEnd,reactDOMAndScroll:end-t,end}
      out.actions.push(shape)
      return shape
    }
    let frame
    for(const [scene,ascending] of [['joins20',false],['parallel24',false],['nested24',true],['nested64',false]]){
      let data=historyData(scene,graphDataSize())
      if(ascending)data.reverse()
      const t=now()
      const layout=graph.layoutGitGraphWithState(data,ascending,false)
      const elapsed=now()-t
      if(layout.truncated||layout.rows.length!==data.length)throw Error('unexpected layout')
      const focus=scene==='joins20'?267:287
      const rows=layout.rows
      for(const [index,phase] of [[focus,'mount'],[focus+1,'shift1'],[focus+14,'shift14'],[focus-1,'back']]){
        out.visibility.push(document.visibilityState)
        const action=render(scene,rows,ascending,index,phase,phase==='mount'?elapsed:null)
        const step=await tick()
        action.nextRAF=step-action.end
        if(frame!==undefined)action.rafInterval=step-frame
        frame=step
        const paths=app.querySelectorAll('path[data-git-graph-path]')
        action.paths=paths.length
        action.circles=app.querySelectorAll('circle[data-git-sha]').length
        if(action.circles!==rowsVisible+24||action.paths<20||app.scrollTop!==index*height)throw Error('invalid graph viewport: '+JSON.stringify(action))
      }
    }
    function graphDataSize(){const cfg=require('./gitUiLimits.json');return cfg.pages*cfg.normal.page}
    await tick()
    out.paint=performance.getEntriesByType('paint').map(({name,startTime,duration})=>({name,startTime,duration}))
    out.counts=counts
    const t=now();flushSync(()=>root.unmount());out.unmount=now()-t
    if(app.children.length!==0)throw Error('mount did not release DOM')
    out.finish=now();out.emptyAfterClose=true
    send(out)
  }
  compare().catch(fail)
})()
```

</details>

<details>
<summary>native.m</summary>

<!-- gitgt-ab native.m b2e68d396d264089257d2243edeeefabb7969d351537bdc7d95530a206d652bd -->

```text
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <libproc.h>
#import <sys/resource.h>
#import <sys/time.h>
#import <unistd.h>

// Short-lived, local development fixture. No AppleScript, browser session, network or screen captures.
static NSDictionary *stats(void) {
    struct rusage_info_v4 ru = {0};
    int ok=proc_pid_rusage(getpid(),RUSAGE_INFO_V4,(rusage_info_t*)&ru);
    double load[3]={0};
    getloadavg(load,3);
    return @{@"uptime":@([NSProcessInfo processInfo].systemUptime),@"load":@[@(load[0]),@(load[1]),@(load[2])],
      @"ok":@(ok==0),@"rss":@(ru.ri_resident_size),@"footprint":@(ru.ri_phys_footprint),
      @"cpuUser":@(ru.ri_user_time),@"cpuKernel":@(ru.ri_system_time)};
}
static void emit(NSDictionary *result) {
    NSData *json=[NSJSONSerialization dataWithJSONObject:result options:0 error:NULL];
    if(json) fwrite(json.bytes,1,json.length,stdout);
    fputc('\n', stdout);
    fflush(stdout);
}
@interface Harness: NSObject<WKScriptMessageHandler,WKNavigationDelegate,NSWindowDelegate>
@property(nonatomic,strong) WKWebView *view;
@property(nonatomic,strong) NSWindow *window;
@property(nonatomic,strong) NSDictionary<NSString*,NSString*> *files;
@property(nonatomic,assign) int run;
@property(nonatomic,assign) BOOL stopped;
@property(nonatomic,assign) int status;
@property(nonatomic,copy) NSString *side;
@property(nonatomic,assign) double started;
@end
@implementation Harness
-(void)start {
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    config.preferences.javaScriptCanOpenWindowsAutomatically=NO;
    [config.userContentController addScriptMessageHandler:self name:@"bench"];
    NSRect frame=NSMakeRect(0,0,764,448);
    self.window=[[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
    self.window.releasedWhenClosed=NO;
    self.window.delegate=self;
    self.window.title=@"GitGT · 合成图渲染测试（自动关闭）";
    self.view=[[WKWebView alloc] initWithFrame:frame configuration:config];
    self.view.navigationDelegate=self;
    self.window.contentView=self.view;
    [self.window center];
    [self.window orderFrontRegardless];
    emit(@{@"begin":stats(),@"pid":@(getpid()),@"product":NSProcessInfo.processInfo.operatingSystemVersionString,
      @"webkit":[[NSBundle bundleForClass:[WKWebView class]] objectForInfoDictionaryKey:@"CFBundleVersion"]?:@"unknown"});
    [self next];
}
-(void)next {
    if(self.stopped)return;
    if(self.run>=(getenv("GITGT_WK_CAPABILITY_ONLY")?1:14)){ [self finish:0 reason:@"sampled"];return; }
    self.side = @[@"A",@"B",@"B",@"A"][self.run%4];
    self.started=NSProcessInfo.processInfo.systemUptime;
    [self.view loadHTMLString:self.files[self.side] baseURL:nil];
}
-(void)finish:(int)code reason:(NSString*)why {
    if(self.stopped)return;
    self.stopped=YES;
    self.status=code;
    [self.view stopLoading];
    [self.view.configuration.userContentController removeScriptMessageHandlerForName:@"bench"];
    self.view.navigationDelegate=nil;
    self.window.delegate=nil;
    [self.window orderOut:nil];
    self.window.contentView=nil;
    [self.window close];
    self.view=nil;self.window=nil;
    emit(@{@"end":stats(),@"status":why,@"count":@(self.run)});
    [NSApp stop:nil];
    [NSApp postEvent:[NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil subtype:0 data1:0 data2:0] atStart:NO];
}
-(void)windowWillClose:(NSNotification*)note { [self finish:2 reason:@"closed"]; }
-(void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)nav withError:(NSError*)error {
    [self finish:3 reason:@"failed preliminary navigation"]; }
-(void)webView:(WKWebView*)view didFailNavigation:(WKNavigation*)nav withError:(NSError*)error {
    [self finish:3 reason:@"failed navigation"]; }
-(void)webViewWebContentProcessDidTerminate:(WKWebView*)view { [self finish:4 reason:@"terminated"]; }
-(void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    NSURL *url=action.request.URL;
    BOOL ok=(!url||[url.absoluteString isEqual:@"about:blank"])&&action.targetFrame.mainFrame;
    handler(ok?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
    if(!ok)[self finish:5 reason:@"unexpected nonblank navigation rejected"];
}
-(void)userContentController:(WKUserContentController*)controller didReceiveScriptMessage:(WKScriptMessage*)message {
    if(self.stopped)return;
    if(!message.frameInfo.mainFrame||message.webView!=self.view||![message.body isKindOfClass:NSDictionary.class]||![message.body[@"side"] isEqual:self.side]){
        [self finish:6 reason:@"unexpected response"];return;
    }
    emit(@{@"run":@(self.run),@"pair":@(self.run/2),@"warmup":@(self.run<2),@"sample":message.body,@"host":stats(),
      @"visible":@((self.window.occlusionState&NSWindowOcclusionStateVisible)!=0),
      @"navigationMs":@((NSProcessInfo.processInfo.systemUptime-self.started)*1000)});
    if(message.body[@"error"]){ [self finish:7 reason:@"fixture error"];return; }
    self.run++;
    dispatch_async(dispatch_get_main_queue(),^{ [self next]; });
}
@end
int main(int argc,const char**argv) {
    @autoreleasepool {
        if(argc!=2)return 9;
        NSString *dir=[NSString stringWithUTF8String:argv[1]];
        NSMutableDictionary *files=[NSMutableDictionary dictionary];
        for(NSString *side in @[@"A",@"B"]){
            NSString *f=[dir stringByAppendingPathComponent:[side stringByAppendingPathExtension:@"html"]];
            NSString *body=[NSString stringWithContentsOfFile:f encoding:NSUTF8StringEncoding error:NULL];
            if(!body||body.length>3000000)return 10;
            files[side]=body;
        }
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        [NSApp finishLaunching];
        Harness *h=[Harness new]; h.files=files;
        dispatch_async(dispatch_get_main_queue(),^{ [h start]; });
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,50*NSEC_PER_SEC),dispatch_get_main_queue(),^{ [h finish:8 reason:@"timed out"]; });
        [NSApp run];
        return h.status;
    }
}
```

</details>

<details>
<summary>monitor.py</summary>

<!-- gitgt-ab monitor.py 6e3097e7d06a6310711470643da827efcd42f5681dae65442a7bca8f043e7ed6 -->

```text
"""Collect only aggregate resource evidence for our own offline fixture on macOS.
The process is started once, from the same private directory as the source.
XPC candidates are not credited as known WebKit descendants.
"""
import json, os, sys, subprocess, time
from pathlib import Path
d=Path(__file__).resolve().parent
out=Path(sys.argv[1]).resolve()
if not out.is_relative_to(d) or not (out/'inputs.json').is_file():raise RuntimeError('Unprepared private sample')
def procview():
    raw=subprocess.check_output(['rtk','proxy','/bin/ps','-axo','pid=,ppid=,pgid=,rss=,pcpu=,comm='],text=True)
    result={}
    for row in raw.splitlines():
        fields=row.split(maxsplit=5)
        if len(fields)!=6:continue
        pid,ppid,pgid,rss,cpu,command=fields
        if not pid.isdigit(): continue
        name=command.rsplit('/',1)[-1]
        if name not in ['com.apple.WebKit.WebContent','com.apple.WebKit.GPU','com.apple.WebKit.Networking','wkprobe']:continue
        result[int(pid)]=(name,int(ppid),int(pgid),int(rss),float(cpu))
    return result
def sample(pid,older):
    procs=procview()
    out=[]
    for k,(name,parent,group,rss,cpu) in procs.items():
        if k in older:continue
        if name=='wkprobe' and k!=pid:continue
        out.append(dict(name=name,pid=k,own=(k==pid),direct=(parent==pid),rssKiB=rss,cpu=cpu))
    return out
with (out/'native.jsonl').open('x') as log,(out/'resource.json').open('x') as f:
    before=procview()
    phases=[]
    start=time.monotonic()
    p=subprocess.Popen([str(d/'wkprobe'),str(out)],stdout=subprocess.PIPE,text=True)
    for line in p.stdout:
        log.write(line);log.flush()
        row=json.loads(line)
        if row.get('run') in (0,6,13):
            phases.append(dict(run=row['run'],elapsed=time.monotonic()-start,processes=sample(p.pid,before)))
        if 'error' in row.get('sample',{}):print(row['sample']['error'],file=sys.stderr)
    status=p.wait(timeout=12)
    finish=time.monotonic()-start
    time.sleep(1.5)
    last=sample(p.pid,before)
    gone={r['pid'] for rec in phases for r in rec['processes'] if r['name']!='wkprobe'}-{r['pid'] for r in last}
    # Keep values but remove OS PIDs from deliverables.
    for rec in phases:
        for r in rec['processes']:
            r['exitedInWindow']=r.pop('pid') in gone
    assert all(not r['own'] for r in last)
    report=dict(durationSec=finish,status=status,hostExited=True,measurements=phases,
      note='Host RSS/pcpu and coappearing WebKit candidate RSS/pcpu. New XPC not verifiably owned unless parent matches. No user process identities stored.')
    json.dump(report,f,indent=2)
    print('native session',status,'duration',round(finish,2),'s')
    sys.exit(status)
```

</details>

<details>
<summary>report.cjs</summary>

<!-- gitgt-ab report.cjs 292c5380be9b4b55ec301f566c2943dac76992aa3d1f739c34a91dddbd2ee4f1 -->

```text
const fs=require('node:fs'), assert=require('node:assert/strict'), path=require('node:path')
const {compare,stats}=require('./source.cjs')
const root=process.argv[2]
const read=p=>fs.readFileSync(path.join(root,p),'utf8')
const inputs=JSON.parse(read('inputs.json')), resource=JSON.parse(read('resource.json'))
const raw=read('native.jsonl').trim().split('\n').map(line=>JSON.parse(line))
const begin=raw[0],end=raw.at(-1),runs=raw.slice(1,-1)
assert.equal(end.status,'sampled')
assert.equal(end.count,14)
assert.equal(resource.status,0)
const pairs=runs.filter(r=>!r.warmup)
assert.equal(pairs.length,12)
const grouped=['A','B'].map(s=>pairs.filter(row=>row.sample.side===s))
for(let i=0;i<grouped[0].length;i++){
  const a=grouped[0][i], b=grouped[1][i]
  assert.equal(a.pair,b.pair)
  for(const v of [a,b]){
    assert.ok(v.sample.emptyAfterClose)
    assert.deepEqual(v.sample.counts,{bucket:4,visible:16})
    assert.equal(v.sample.actions.length,16)
    assert.equal(v.sample.width,764);assert.equal(v.sample.height,448)
  }
  const key=({scene,phase,paths,circles})=>[scene,phase,paths,circles]
  assert.deepEqual(a.sample.actions.map(key),b.sample.actions.map(key))
}
const valid = pairs.every(r=>r.visible&&r.sample.visibility.every(v=>v==='visible'))
const report={inputs,scope:'isolated WebKit, production React GraphLayer only; no Git, shell, IPC or hardware display timing',
  runs:pairs.length,warmups:runs.length-pairs.length,allVisible:valid,
  webkit:begin.webkit,system:begin.product,scale:pairs[0].sample.scale,entries:pairs[0].sample.entries,load:[begin.begin.load,end.end.load],
  resource,results:[]}
function add(group,metric,get) {
  const values=grouped.map(rows=>rows.flatMap(r=>get(r)))
  if(values.some(a=>a.some(x=>typeof x!=='number'))||!values[0].length||values[0].length!==values[1].length)return
  report.results.push({group,metric,...compare(...values)})
}
for (const paint of ['first-paint','first-contentful-paint'])add('synthetic navigation',paint,r=>r.sample.paint.find(p=>p.name===paint)?.startTime)
add('synthetic navigation','interval including parse/warmup + 16 actions',r=>r.navigationMs)
add('synthetic navigation','unmount',r=>r.sample.unmount)
for(const scene of ['parallel24','joins20','nested24','nested64','all']){
  for(const mount of [true,false]){
    for(const k of ['layout','bucket','select','commit','scroll','reactDOMAndScroll','rafInterval','reactOnly']){
      if (!mount && ['layout','bucket'].includes(k))continue
      add(scene+(mount?':set':':scroll'),k,r=>r.sample.actions
        .filter(v=>(scene==='all'||v.scene===scene)&&((v.phase==='mount')===mount))
        .map(a=>k==='reactOnly'?Math.max(0,a.commit-a.bucket-a.select):a[k]))
    }
  }
}
report.paths=pairs[0].sample.actions.map(({scene,phase,paths,circles})=>({scene,phase,paths,circles}))
console.log(JSON.stringify(report,null,2))
```

</details>

<details>
<summary>overview.py</summary>

<!-- gitgt-ab overview.py 5e066c708ae149cb6418098264442f7d0a8e2433095395037713cb58f47c2974 -->

```text
"""Generate compact A/B summaries. Input JSON only; no app or network required."""
from pathlib import Path
import sys, json, math

def load(path):
    return json.loads(path.read_text())

def noise(a,b):
    values=sorted((y/x-1)*100 for x,y in zip(a,b) if x>0)
    if len(values)<6:return 'small sample'
    # Nonparametric sample order range, computed on matched ratios only. Descriptive, not
    # an i.i.d. confidence claim: concurrent system loads and serial observations correlate.
    n=len(values)
    k=0
    while 2*sum(math.comb(n,j) for j in range(k+1)) <= 0.05*2**n:
        k+=1
    return f'[{values[k-1]:+.1f},{values[n-k]:+.1f}]%'

def pct(v):
    return f'{v:+.1f}%' if v is not None else 'n/a'

def row(name, stats, raw=None):
    def pair(q):
        return f"{stats['A'][q]:.5f}→{stats['B'][q]:.5f} ({pct(stats[q+'pct'])})"
    print(f"{name:33} {pair('p50'):<29}  {pair('p95'):<29}  {pct(stats['pairedPct']):>8} ≥10%: {stats['pairedAbove']}/{stats['pairedDefined']} {noise(*raw) if raw is not None else ''}")

def host(record):
    a,b=record['start'],record['end']
    cpu={k:b['cpu'][k]-a['cpu'][k] for k in a['cpu']}
    print('Load1m %.2f→%.2f CPU idle %.1f%% (whole system), node RSS %.1f→%.1f MiB (not product)'%(a['load'][0],b['load'][0],cpu['idle']*100/max(1,sum(cpu.values())),a['memory']['rss']/1048576,b['memory']['rss']/1048576))

def render(path):
    print(path.name,' ms p50, p95, matched median change, paired order range if available')
    data=load(path)
    if 'results' in data:
        print('Visible:',data['allVisible'],'load',data['load'],'system',data['system'],'WebKit',data['webkit'])
        for item in data['results']:
            if item['group'] in ['synthetic navigation','all:scroll','all:set'] or item['metric']=='reactDOMAndScroll':
                row(item['group']+' '+item['metric'],item)
        for m in data['resource']['measurements']:
            print('run',m['run'],', '.join(f"{r['name']}: {r['rssKiB']/1024:.1f}MiB"+(' candidate' if not r['own'] and not r['direct'] else '') for r in m['processes']))
    elif 'visibility' in data:
        host(data)
        print('Paths: [all, changed, fixed22, buckets22, slide46]',{v['scene']:[v['paths'],v['changed'],v['visible'][2]['paths'],v['visible'][2]['buckets'],v['visible'][3]['paths']] for v in data['visibility']})
        for item in data['samples']:
            row(item['scene']+' '+item['phase'],item['stats'],item['samples'])
        print('Highest p95 of 600-row scans',max(v['p95'] for v in data['overhead']),'ms')
    else:
        host(data)
        for v in data['samples']:
            row(f"{v['scene']} {v['n']} / {v['bytes']}B",v['duration'],[[r['elapsed'] for r in rs] for rs in v['raw']])
            print('   Result edge count:',v['edges'],'→0. Retained p50 bytes:',[q['p50'] for q in v['retainedBytes']])

for arg in sys.argv[1:]:
    render(Path(arg))
```

</details>
