# P09 · macOS 参考重放（C2，未达到预检条件）

2026-12-15（UTC+8）。对照 A：B01 `c27886ff8180c1e85006a567b66aeec6dd0991af`；对照 B：C2 源清单 `fdee5de9842987799d20c656ee13fc60829f6b4cf96ef365779feb9a7a52a065`。包含文档的 627 项输入前后校验一致。布局模块 `25f073bf19a360acd0db5b2a05f1bd745ab178dce413706f46abfea8e2a8d8d4`。B 按文件哈希而非分支名取值。

Apple M1 Pro，8 核，16 GiB，macOS 27.2.1（arm64，Darwin 27.2.0），Node v24.22.3，TypeScript 5.9.3。按[原工具](git-graph-ab-replay.md)逐一核验脚本 SHA-256，以 `seed.cjs actual`、`bench.cjs 20` 在 Node 中顺序执行两轮。仅测合成历史的计算成本，未启动应用，不是 WKWebView、React、Git、IPC 或实际显示的耗时。

历史 64 道布局 p95 两次回退，本轮观察到 +1.47% 和 +0.06%，40 对中没有一对慢 10% 或以上。本轮两次都慢至少 10% 的仅有相邻两次汇入的固定视口 p95；下方另列自比和换位诊断。

## 主机条件与方法

**仅供诊断，不计作通过。** 预检要求三个连续 10 秒区间全机 CPU 空闲均至少 70%、1 分钟负载不大于 6、内存压力正常。早先负载 17.79 时已停在预检；确认已知并发构建结束后，实测仍未全部达标。两轮均保留实际数值，不以本轮降低门槛。子任务开始和结束时记录负载、结束时核验压力正常。下列各列是主机本地时间、1 分钟负载和全机 CPU 空闲；不是应用占用率。

| 轮次 | 预检 CPU 空闲 / 1 分钟负载                  | 种子                                  | 布局与路径                            |
| ---- | ------------------------------------------- | ------------------------------------- | ------------------------------------- |
| 1    | 65.2% / 7.51、69.5% / 6.82、69.6% / 6.69    | 00:32:44–00:32:45，6.69→6.69，37.6%   | 00:32:46–00:32:55，6.69→6.80，40.2%   |
| 2    | 59.5% / 18.70、68.7% / 18.54、70.0% / 18.66 | 00:33:28–00:33:29，18.66→18.66，42.7% | 00:33:30–00:33:38，18.66→18.31，42.3% |

AB/BA 交替。种子预热 4 对后测量 12 对，布局与路径预热 7 对后测量 20 对；最近秩，不裁剪。下表单位为每次调用的 ms，A 的 p50/p95 → B 的 p50/p95（p95 相对变化）。末列列出两轮配对相对变化中位数及慢至少 10% 的对数。12 对的 p95 是最大值，20 对为第 19 小。

## 种子

| 场景              |                                          第一轮 |                                            第二轮 |         配对（第一轮；第二轮） |
| ----------------- | ----------------------------------------------: | ------------------------------------------------: | -----------------------------: |
| parallel24 × 600  | 3.365417/4.304375 → 1.439875/1.518209（-64.7%） |    3.352542/4.280375 → 1.395792/1.49925（-65.0%） | -59.4% · 0/12 ； -61.7% · 0/12 |
| nested24 × 1000   |  5.904083/6.907667 → 3.37775/3.766583（-45.5%） |    5.995334/7.039834 → 3.280333/3.64675（-48.2%） | -47.2% · 0/12 ； -44.5% · 0/12 |
| parallel64 × 2200 |  21.588/23.934209 → 8.899084/9.620833（-59.8%） | 21.090541/23.820834 → 8.911917/9.105166（-61.8%） | -59.2% · 0/12 ； -58.2% · 0/12 |

## 1,000 行历史及单独的调色

| 场景                          |                                            第一轮 |                                           第二轮 |         配对（第一轮；第二轮） |
| ----------------------------- | ------------------------------------------------: | -----------------------------------------------: | -----------------------------: |
| linear · layout               |    0.534333/0.620359 → 0.531792/0.603885（-2.7%） |   0.513531/0.525557 → 0.515375/0.545219（+3.7%） |   -2.7% · 2/20 ； -0.7% · 0/20 |
| linear · buckets              |   0.611578/0.707089 → 0.365042/0.487229（-31.1%） |  0.597761/0.630453 → 0.337479/0.730386（+15.9%） | -40.5% · 1/20 ； -43.7% · 2/20 |
| linear · viewport22           |    0.002592/0.004151 → 0.002348/0.00506（+21.9%） |    0.002465/0.006784 → 0.002588/0.00704（+3.8%） |   -5.3% · 2/20 ； +0.1% · 6/20 |
| linear · slide46              |     0.002149/0.004055 → 0.002208/0.00409（+0.9%） |   0.002748/0.004921 → 0.002741/0.004474（-9.1%） |   +0.6% · 3/20 ； -0.6% · 5/20 |
| parallel24 · layout           |      4.33025/4.613125 → 4.318375/4.66675（+1.2%） |   4.182792/4.329167 → 4.185583/4.385542（+1.3%） |   -0.7% · 3/20 ； +0.3% · 0/20 |
| parallel24 · buckets          |   7.235583/7.543875 → 3.535792/4.060458（-46.2%） |  7.199917/7.330792 → 3.638916/3.753667（-48.8%） | -51.2% · 0/20 ； -49.6% · 0/20 |
| parallel24 · viewport22       |    0.012933/0.014414 → 0.013224/0.015146（+5.1%） |   0.012645/0.014187 → 0.012655/0.014005（-1.3%） |   +1.2% · 2/20 ； -0.8% · 2/20 |
| parallel24 · slide46          |    0.025961/0.028777 → 0.025617/0.027726（-3.7%） |   0.025173/0.027056 → 0.025185/0.027202（+0.5%） |   -2.5% · 1/20 ； +0.1% · 0/20 |
| joins20 · layout              |    4.309375/5.028208 → 4.298542/4.632667（-7.9%） |   4.132125/4.652792 → 4.127375/4.337834（-6.8%） |   +0.1% · 4/20 ； -1.1% · 1/20 |
| joins20 · buckets             |    5.524791/5.78875 → 2.871541/3.628875（-37.3%） |      5.577334/6.14 → 2.983125/3.573667（-41.8%） | -47.6% · 0/20 ； -46.3% · 0/20 |
| joins20 · viewport22          |   0.007842/0.008268 → 0.007892/0.009582（+15.9%） |  0.008188/0.008741 → 0.008142/0.009616（+10.0%） |   -0.4% · 2/20 ； -1.0% · 2/20 |
| joins20 · slide46             |     0.017891/0.020302 → 0.01834/0.019673（-3.1%） |    0.01931/0.02236 → 0.018664/0.025299（+13.1%） |   +3.3% · 3/20 ； -0.4% · 4/20 |
| nested24 · layout             |     5.533625/6.384667 → 5.635292/6.42525（+0.6%） |       5.378959/6.3445 → 5.479417/6.3945（+0.8%） |  +0.5% · 9/20 ； -3.1% · 10/20 |
| nested24 · buckets            |    7.027209/7.327291 → 3.892791/4.07425（-44.4%） |  7.202375/8.929167 → 3.839667/6.588625（-26.2%） | -44.7% · 0/20 ； -46.9% · 0/20 |
| nested24 · viewport22         |    0.01551/0.016772 → 0.015357/0.018547（+10.6%） |   0.015826/0.016835 → 0.015713/0.017118（+1.7%） |   -1.3% · 2/20 ； -1.0% · 1/20 |
| nested24 · slide46            |    0.036303/0.039017 → 0.035698/0.037592（-3.7%） |    0.035075/0.037211 → 0.03497/0.037019（-0.5%） |   -2.0% · 0/20 ； -0.3% · 0/20 |
| nested64 · layout             |  11.62525/12.26125 → 11.696459/12.441792（+1.5%） |  11.446/11.539167 → 11.407458/11.546667（+0.1%） |   +0.5% · 0/20 ； -0.4% · 0/20 |
| nested64 · buckets            | 18.009625/18.290125 → 9.015667/9.579083（-47.6%） | 18.319375/18.589125 → 9.385667/10.3655（-44.2%） | -49.9% · 0/20 ； -48.7% · 0/20 |
| nested64 · viewport22         |     0.051945/0.05464 → 0.051766/0.053375（-2.3%） |   0.050374/0.053527 → 0.049641/0.052527（-1.9%） |   -0.0% · 0/20 ； -1.5% · 0/20 |
| nested64 · slide46            |     0.09473/0.098029 → 0.093916/0.097509（-0.5%） |   0.091639/0.094297 → 0.090166/0.095002（+0.7%） |   -1.1% · 0/20 ； -0.8% · 0/20 |
| light · palette-creation-only |    0.16356/0.168239 → 0.074571/0.077409（-54.0%） |  0.158491/0.163463 → 0.072918/0.075782（-53.6%） | -54.3% · 0/20 ； -54.1% · 0/20 |

## 等价性与边界

种子的末端车道与截断状态相同，候选只返回边界状态。2,200 行 × 64 道回放返回的边数由 140,800 降为 0；强制 GC 前后仅保留结果对象的堆差中位数（A → B，字节）分别为 11995120 → 3200、11995240 → 3544。不是应用峰值或常驻内存。

核对行 SHA、车道、颜色、宽度、入出边数量，以及各段路径 ID、两端 SHA 和车道。五个视口检查了首末边界和中部：不越过窗口两侧各一个桶，所有返回路径均与视口相交。固定 22 行窗口从第 489 个零基索引起。

| 场景       | 全量路径 | 几何变化 | 22 行命中路径 / 桶 | 46 行命中路径 / 桶 |
| ---------- | -------: | -------: | -----------------: | -----------------: |
| linear     |     1998 |        0 |            46 / 24 |            94 / 48 |
| parallel24 |    24998 |       46 |           598 / 24 |          1198 / 48 |
| joins20    |    17632 |     1557 |           379 / 24 |           883 / 48 |
| nested24   |    21369 |     3634 |           488 / 24 |          1049 / 48 |
| nested64   |    60051 |     4563 |          1484 / 24 |          2900 / 48 |

### 两轮均达到 10% 回退线的分项

- p50：无。
- p95：joins20 · viewport22。
- 配对中位数：无。

这些是本轮观察，不删除[旧高负载记录](git-graph-ab-evidence.md)。组件层不能替代 P01、Windows、资源回收或平台验收。

## 固定视口的顺序对照（诊断，非门禁）

两轮 20 路相邻汇入、固定 22 行的 p95 差值分别为 +1.314 和 +0.875 微秒，分别慢 15.894% 和 10.010%；未舍弃。每轮 B 最慢的两项都在第 6、13 对，第 20 对的 A 最慢。检查两版选择函数：TypeScript 原文 SHA-256 同为 `f4e524fb18726445a4218c58e8842cec97cc1041971c4c891d603d31c3ce9b30`，预处理的路径对象并不相同。

再单独载入两版各两份互不共享的桶数组与路径对象，逐项校验视口内路径的筛选条件、工作区及覆盖标记、输出顺序和 379 个路径 ID 一致。转译后选择函数的文本 SHA-256 也相同：`ae6ea4960caab657aab3af6640f6602cd8c09981c4388201e0b12d2b629c3dae`。在同一进程按 AA、AB、BA、BB 顺序分组，每组仅开始前主动 GC，然后 7 对预热和 20 对正式样本，组内左右交替先执行，每次为 100 次选择的均值。Node 观察器分开记录 GC 起止，只标出与测量区间相交的事件，不剔除样本。负载 5.33→5.33。下表单位为微秒，比较右侧相对左侧；换位 BA 中候选在左。

| 顺序 |   左 p50/p95 |   右 p50/p95 | p95 变化 | 配对中位 | 与 GC 相交（左；右，按配对序号） |
| ---- | -----------: | -----------: | -------: | -------: | -------------------------------- |
| AA   | 8.742/11.082 | 8.789/11.097 |   +0.14% |   +0.48% | 13；5、20                        |
| AB   |  7.801/7.877 |  7.870/9.776 |  +24.11% |   +0.71% | 13；6、20                        |
| BA   |  7.799/8.065 |  7.800/9.667 |  +19.87% |   +0.27% | 1；8、15                         |
| BB   |  7.757/7.981 |  7.868/9.903 |  +24.08% |   +1.33% | 1；8、15                         |

AB 换成 BA 后，较慢的一侧从候选变成基线。BB 中两侧都是候选，右侧 p95 仍慢 24.08%。AB、BA、BB 三组右侧最慢的两项均与 GC 重合。160 个正式样本均保留，其中 12 个与 GC 相交。这表明本次顺序和 GC 足以出现同量级差异，不证明原始两次超线全部由 GC 造成。没有据此改相同的可见性选择代码；视口路径选择的微秒差异不等于屏幕帧率。

诊断脚本 SHA-256：`aa787db1b5e9d25ea4f778a2159cfc8749168da629e1590452925721625952d2`；包含全部样本和 GC 区间的原始输出 SHA-256：`3e0626579760df5d1a997f843b7b4098c6f47c8dc8ed70c6abb6576beece3943`。

## 原始输出 SHA-256

- 第 1 轮 before.jsonl：`1b93764ad4cb0a40968408a1f93f3c7dd7358b554e967f3822f856e52b1e710e`
- 第 1 轮 health.jsonl：`7241c701c573918b2ef7a61433683c44a926e79efcf6ebaa30bd36e340601d17`
- 第 1 轮 seed.json：`79b51b4b5f196a353841418986ca510ad2cc2cbfc344e821282b411866b4ddde`
- 第 1 轮 bench.json：`bc75a59da48646a0887c8e0a941df82a14242d7b9faaf90b83d15a5a9bfbf066`
- 第 2 轮 before.jsonl：`2e67c7848c46eb7c9b8f98184edce12038cc569c3cc36ec35200de6c30920b58`
- 第 2 轮 health.jsonl：`eed2c7ff56659be2f18617161c9dd2ea0a543a6b056a29294656c9f2fb04a021`
- 第 2 轮 seed.json：`d53d5bab45449979259638b4cfaccb1f66ab564d6af3a31040d5784e3e4cd83d`
- 第 2 轮 bench.json：`903f8c31de5f8b9c0e4bbdb9514e4b5e677b5de4518c4d622f21fdab10530024`

## 附：顺序对照复跑

<details>
<summary>独立诊断脚本（只读本地合成数据）</summary>

按[原工具](git-graph-ab-replay.md)取出并核对 `fixture.cjs`、`source.cjs`。复查下面代码后，原样写到同一私有临时目录的 `selector.cjs`。在具有 B01 对象和对应依赖的可信候选根目录执行 `rtk proxy node --expose-gc "$D/selector.cjs"`。默认基线不可用时停止，不要换成另一提交后沿用本表结果。输出仅留在候选目录外，不纳入发行包。

```text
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
const groups=[['AA',0,1],['AB',0,3],['BA',2,1],['BB',2,3]]
const events=[]
const obs=new PerformanceObserver(list=>{
  for(const item of list.getEntries()) events.push([item.startTime,item.startTime+item.duration,item.detail.kind])
})
const now=performance.now.bind(performance)
const samples=[]
const p50=xs=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length/2)-1]
const timer=process.hrtime.bigint
let sum=0
function pulse(fn){
 let n=0
 const start=timer()
 for(let j=0;j<100;j++)n+=fn(j).length
 const elapsed=Number(timer()-start)*1e-6
 sum=(sum+n)|0
 return elapsed/100
}
;(async()=>{
 const info={name:'joins20 fixed [489,511); in-process AA/AB/BA/BB controls',host:host(),start:capture(),input:arms[0].summary,selectorJs:sha(A.layout.graphVisiblePaths.toString()),warm:7,rounds:20,loops:100,unit:'milliseconds per selection, timestamps relative to process time origin',groups:[],samples,events}
 obs.observe({entryTypes:['gc']})
 for(const [group,l,r] of groups){
   const fns=[arms[l].opened,arms[r].opened]
   const vals=[[],[]]
   global.gc()
   for(let i=-7;i<20;i++){
     const order=i%2===0?[0,1]:[1,0]
     for(const side of order){
       const start=now(),ms=pulse(fns[side]),end=now()
       if(i>=0){
         vals[side].push(ms)
         samples.push({group,arm:[l,r][side],side,position:order.indexOf(side),i:i+1,start,end,ms})
       }
     }
   }
   info.groups.push({group,stats:compare(...vals)})
 }
 assert.equal(sum,4*2*27*100*379)
 for(let j=0;j<4;j++) await tick()
 obs.disconnect()
 for(const s of samples){
   s.overlap=events.flatMap(([a,b],i)=>a<s.end&&b>s.start?[i]:[])
 }
 for(const g of info.groups){
   const members=samples.filter(s=>s.group===g.group)
   g.overlapBySide=[0,1].map(k=>members.filter(s=>s.side===k&&s.overlap.length).map(s=>s.i))
   g.slowest=[0,1].map(k=>members.filter(s=>s.side===k).sort((a,b)=>b.ms-a.ms).slice(0,2).map(s=>[s.i,s.ms,s.overlap]))
 }
 info.end=capture()
 info.sum=sum
 info.noise={gcCount:events.length, gcWithin:samples.filter(s=>s.overlap.length).length, firstP50:p50(samples.filter(s=>!s.position).map(s=>s.ms)),secondP50:p50(samples.filter(s=>s.position).map(s=>s.ms))}
 console.log(JSON.stringify(info,null,2))
})().catch(e=>{obs.disconnect();console.error(e);process.exitCode=1})
```

</details>
