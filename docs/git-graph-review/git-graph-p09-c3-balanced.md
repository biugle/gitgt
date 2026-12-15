# P09 · C3 固定窗口预注册

此为归因试验，既不取代前两轮超线的原始证据，也不代替应用的前台计时。A 是 B01，B 是 C3（612 项清单 4d3e5ac4），沿用相同的编译器、语料和 28 px 行高。两侧分别生成两套无共享路径对象的数组，核对编译后选择函数文字、命中条件、路径 ID 及输出次序完全相同。固定 joins20 × 1,000 行的 [489,511) 窗口，379 条路径。主要指标为最近秩的 p95 比值（B/A − 1）；同时报告 p50、每对变化中位数、慢至少 10% 的配对数。

仅一次 Node 进程。开始前、三个连续 10 秒区间末、计时起止以及完成检查时，1 分钟负载均须不高于 6；三个区间 CPU 空闲均须至少 70%；预检和完成检查内存压力等级为 1。预检未过不计时。计时后环境不合格，仅作参考，不再加测挑样。

固定 Xorshift32 种子 0x6d5a0281，生成 8 个重复组，每组预热 2 块后测 10 块。每块 8 对打乱先后：AB 覆盖两侧副本的 4 种组合，各副本先、后各一次；AA 与 BB 各两对左右互换。每侧每次 100 次连续选择，预分配并填充测量缓冲，计时区间外才构造结果对象。只在全部预热前回收一次；保留重复、预热、所有尾值、GC 时间段及重叠标记，不剔除、不扣除 GC。预热不计入预先规定的统计量。

AB 主结果为 320 对，前后手各 160 对；AA、BB 分别 160 对。左右两侧定义不随执行先后变化。另报每组和先后手结果。每种比较共用 Python 随机种子 0x4f353b11，按 8 个完整重复组配对有放回抽取 2,000 次，取 p95 变化的最近秩 2.5% 和 97.5% 分位。该区间只描述同一进程内的波动，不外推为不同机器或不同进程置信区间。

判读：固定 10% 不变。若 AB 总体、任一先后手、区间上界达到 10%，或两组及以上 AB 的 p95 达到 10%，不得消除疑点。若区间下界和两种先后手都至少 10%，自比正常且多组同向，则优先按产品回退排查。若自比中总体、任一先后手或两组及以上 p95 比值超出 [1/1.10,1.10] 的内部，说明噪声可达门槛；不可据此宣称通过。即使没有再次超线也只能称本次未重现，不等于 P09 或 §7 通过。

## 本次记录

**未运行。** 2026-12-15（UTC+8）01:11:04–01:12:45，Mac Apple M1 Pro 在独立窗口每约 10 秒取一组，11 项 1 分钟负载 7.59–14.74，内存压力均为 1。最小负载仍大于上限 6，未进入连续 30 秒空闲预检，未执行任一计时调用，故无 p50、p95、区间或结论。未修改系统或造负载。11 项环境记录 SHA-256：`3782e7108d9efdc3cecadde0511d1a6abb8fae4005183049fe6682c30f6bc84f`。另见[C2 原始超线结果](git-graph-p09-rc.md)及[换位与自比](git-graph-p09-rc-reference.md)。

## 复跑边界

预注册文档（前五段及标题，未格式化）SHA-256：`2e1e887b80d042fbb38c566c469dd0ed2c42a1e5d105e728a174c28446833610`。按[原复跑说明](git-graph-ab-replay.md)在可信仓库中提取 `source.cjs`（`18c5111ff4ec64db09a3a9b8518ab45086c0c01bd37cf0ae4416ef6c20fdc10e`）和 `fixture.cjs`（`115a1e82ab6534d8cb40205aa16b6d90f08a80f620eb08e47118c4e537d65ac2`）。将后续三个代码块写至同一私有临时目录。验证脚本摘要后从已核对的 C3 输入根工作，目录上一级需有对应的 `c3-runtime.sha256`。A 由只读本机 `git show` 提供，B 读取可信 C3 文件，清单和输入哈希不符即停止。以下脚本不进入产品、CI 或日常应用。

在验收壳层使用已有的隔离环境与本机依赖、禁用远端协议及 Git 全局配置，依次运行 `rtk proxy node "$D/gate.cjs"`，仅退出 0 才用 `rtk proxy node --expose-gc "$D/balanced.cjs" > "$D/balanced.json"`。用独立新目录，避免覆盖。复核压力和两端负载后，执行 `rtk proxy python3 -B "$D/bootstrap.py" "$D/balanced.json"`。host.head 为提供 Git 对象的仓库 HEAD，不代表 B 的输入身份。

### gate.cjs

代码块 SHA-256：`9ac1dbb429e5c928e0221318acf38e8b7edc7406dad827e3f8136fc6c1b358b2`。使用 UTF-8、LF，保留末尾换行。

<!-- prettier-ignore -->
```js
'use strict'
const os=require('node:os'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{setTimeout:delay}=require('node:timers/promises')
const now=()=>new Date().toISOString()
const readcpu=()=>os.cpus().reduce(([idle,total],x)=>[idle+x.times.idle,total+Object.values(x.times).reduce((s,t)=>s+t,0)],[0,0])
const health=()=>({stamp:now(),load:os.loadavg(),pressure:Number(execFileSync('rtk',['proxy','/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],{encoding:'utf8'}).trim())})
const ok=s=>s.pressure===1&&s.load[0]<=6
;(async()=>{
  const start=health();console.log(JSON.stringify(start));if(!ok(start))process.exit(75)
  let [i,t]=readcpu()
  for(let n=0;n<3;n++){
    await delay(10000)
    const [ni,nt]=readcpu(),idle=100*(ni-i)/Math.max(nt-t,1)
    const x={...health(),idle};console.log(JSON.stringify(x))
    if(!ok(x)||idle<70)process.exit(75)
    i=ni;t=nt
  }
})().catch(err=>{console.error(err);process.exitCode=1})
```

### balanced.cjs

预注册运行脚本为 `265e2b2709116a90ad2806cc25618cc4779daf0e0c51f14cb29de236243c1032`；下方仅删去第 32 行注释末尾一个空格。代码块 SHA-256：`bc98ee8dac28b8fa40fa60fa4d0c5fe69637b3284c8e771c4b476fd3020c3010`。使用 UTF-8、LF，保留末尾换行。

<!-- prettier-ignore -->
```js
'use strict'
// Isolated diagnostic only: original 1,000-shape × 20 fan-in, 22-row fixed window.
const assert = require('node:assert/strict')
const {performance,PerformanceObserver}=require('node:perf_hooks')
const {setImmediate:tick}=require('node:timers/promises')
const {source,host,capture,sha,compare}=require('./source.cjs')
const history=require('./fixture.cjs')
const A=source('A'),B=source('B')
assert.equal(typeof global.gc,'function')
assert.equal(A.layout.graphVisiblePaths.toString(),B.layout.graphVisiblePaths.toString())
const run=(which)=>{
  const rows=A.layout.layoutGitGraphWithState(history('joins20'),false,false).rows
  assert.equal(rows.length,1000)
  const impl=which==='A'?A:B
  const all=impl.layout.graphRowPathsByRow(rows,false,28)
  const opened=()=>impl.layout.graphVisiblePaths(all,489,511,28,false)
  const details=all.slice(488,512).map(xs=>xs.map(x=>[x.id,x.maxY>=489*28,x.minY<=511*28,!!x.working,!!x.overlay]))
  const ordered=opened().map(x=>x.id)
  assert.equal(ordered.length,379)
  return {opened,all,summary:{input:sha(JSON.stringify(details)),ordered:sha(JSON.stringify(ordered)),paths:ordered.length}}
}
const arms=['A','A','B','B'].map(run)
const seen=new Set()
for (const x of arms){
  for(const row of x.all){
    assert.equal(seen.has(row),false); seen.add(row)
    for(const p of row){assert.equal(seen.has(p),false);seen.add(p)}
  }
  assert.deepEqual(x.summary,arms[0].summary)
}
seen.clear()
// Balanced controls: 8 repetitions, separate arrays always.
const fs=require('node:fs')
const manifest=fs.readFileSync('../c3-runtime.sha256')
assert.equal(sha(manifest),'4d3e5ac45572d66becab1773b290e9ecf96b7bb625dc087504c1ade4e77df798')
for(const [file,hash] of Object.entries(host().inputs.B)) assert.ok(manifest.toString().includes(hash+'  '+file+'\n'))
const seed=0x6d5a0281, reps=8, warm=2, perRep=10, loops=100
let rng=seed
function draw(n){
  rng ^= rng<<13; rng ^= rng>>>17; rng ^= rng<<5
  return Math.floor((rng>>>0)*n/4294967296)
}
const plan=[]
for(let rep=0;rep<reps;rep++)for(let block=-warm;block<perRep;block++) {
  let d=draw(2)
  const pairs = [[0,1,0],[0,1,1],[2,3,0],[2,3,1],[0,2,d],[0,3,1-d],[1,2,1-d],[1,3,d]]
  for(let j=7;j>0;j--){
    const k=draw(j+1); [pairs[j],pairs[k]] = [pairs[k],pairs[j]]
  }
  for(const [left,right,rev] of pairs)
    plan.push({rep,block,left,right,rev,group:(left<2?'A':'B')+(right<2?'A':'B')})
}
const len=plan.length*2
const starts=new Float64Array(len),ends=new Float64Array(len),values=new Float64Array(len)
starts.fill(-1);ends.fill(-1);values.fill(-1)
const funcs=plan.flatMap(({left,right,rev})=> (rev?[right,left]:[left,right]).map(x=>arms[x].opened))
const events=[]
const obs=new PerformanceObserver(list=>{
  for(const item of list.getEntries()) events.push([item.startTime,item.startTime+item.duration,item.detail.kind])
})
const timer=process.hrtime.bigint,now=performance.now.bind(performance)
let sink=0
function pulse(fn) {
  let n=0
  const a=timer()
  for(let j=0;j<loops;j++) n+=fn(j).length
  const delta=Number(timer()-a)*1e-6
  sink+=n
  return delta/loops
}
;(async()=>{
  const info={name:'C3 joins20 fixed [489,511); 1 process, paired and blocked',seed,reps,warm,perRep,loops,units:'ms per call; starts/ends in ms relative to process time origin',host:host(),manifest:sha(manifest),input:arms[0].summary,selector:sha(A.layout.graphVisiblePaths.toString()),events}
  global.gc()
  await tick(); await tick()
  obs.observe({entryTypes:['gc']})
  info.before=capture()
  for(let i=0;i<len;i++){
    starts[i]=now();values[i]=pulse(funcs[i]);ends[i]=now()
  }
  info.after=capture()
  assert.equal(sink,len*loops*379)
  for(let i=0;i<4;i++) await tick()
  obs.disconnect()
  const pairs=info.pairs=plan.map((x,j)=>{
    const trace=i=>({start:starts[i],end:ends[i],ms:values[i],gc:events.flatMap(([a,b],k)=>a<ends[i]&&b>starts[i]?[k]:[])})
    return {...x,l:trace(2*j+x.rev),r:trace(2*j+1-x.rev)}
  })
  const stats=xs=>({...compare(xs.map(x=>x.l.ms),xs.map(x=>x.r.ms)),gc:[xs.filter(x=>x.l.gc.length).length,xs.filter(x=>x.r.gc.length).length]})
  const measured=pairs.filter(x=>x.block>=0)
  info.results=['AB','AA','BB'].map(group=>{
    const g=measured.filter(x=>x.group===group)
    return {group,all:stats(g),order:[0,1].map(r=>stats(g.filter(x=>x.rev===r))),reps:Array.from({length:reps},(_,r)=>stats(g.filter(x=>x.rep===r)))}
  })
  info.sink=sink
  console.log(JSON.stringify(info,null,2))
})().catch(e=>{obs.disconnect();console.error(e);process.exitCode=1})
```

### bootstrap.py

代码块 SHA-256：`06af1c58411029317f1ee2fed3c7e6ca81d6667b7ecafa4e3eaf30aafeeb06f2`。使用 UTF-8、LF，保留末尾换行。

<!-- prettier-ignore -->
```python
from pathlib import Path
import json,sys,random,math
raw=json.loads(Path(sys.argv[1]).read_text())
v=raw['pairs']
assert len(v)==768
stats={}
def pct(x,q):
    return sorted(x)[math.ceil(len(x)*q)-1]
def pp(x):
    return 100*(pct([k['r']['ms'] for k in x],.95)/pct([k['l']['ms'] for k in x],.95)-1)
for g in ['AB','AA','BB']:
    b=[[x for x in v if x['rep']==i and x['block']>=0 and x['group']==g] for i in range(8)]
    assert all(len(r)==(40 if g=='AB' else 20) and sum(x['rev'] for x in r)*2==len(r) for r in b)
    r=random.Random(0x4f353b11)
    results=[pp([x for j in range(8) for x in b[r.randrange(8)]]) for i in range(2000)]
    stats[g]=[pct(results,.025),pct(results,.975)]
print(json.dumps(stats,ensure_ascii=False,indent=2))
```
