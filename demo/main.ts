import { Stage } from './stage.js'
import { clamp, preset, presets, regions, type Joint, type Pose, type Side, type Region } from './rig.js'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const btn=(id:string)=>el<HTMLButtonElement>(id)
const input=(id:string)=>el<HTMLInputElement>(id)
for(const svg of document.querySelectorAll('button svg,.top svg')) svg.setAttribute('viewBox','0 0 24 24')
const overlay=el<HTMLCanvasElement>('overlay')
const stage=new Stage(el('gl'),overlay)
const h=stage.model
const storageKey='bonekit.human.1'
const views:Record<string,[number,number]>={
  正面:[0,0],侧面:[90,0],背面:[180,0],俯视:[0,89],掌心:[0,0],手背:[180,0],
  内侧:[-90,0],外侧:[90,0],脚背:[0,80],脚底:[0,-89]
}
const starts:Record<Region,string>={body:'整臂',head:'头部',trunk:'腰部',hand:'食指',arm:'整臂',leg:'整腿',foot:'脚踝'}
let part:Region='arm', group=starts.arm, side:Side='both'
let selected=-1, view='', spin=false, mode=stage.renderer?0:2
let timer=0
function toast(text:string) {
  window.clearTimeout(timer)
  el('tip').textContent=text
  timer=window.setTimeout(()=>el('tip').textContent='',1800)
}
const back:Pose[]=[],forward:Pose[]=[]
const copy=()=>({...h.pose})
function historyButtons() {
  btn('undo').disabled=!back.length
  btn('redo').disabled=!forward.length
}
function record(previous:Pose) {
  if (!Object.keys(previous).some(k=>previous[k]!==h.pose[k])) return
  back.push(previous)
  if(back.length>80) back.shift()
  forward.length=0
  historyButtons()
}
function undo(from:Pose[],to:Pose[]) {
  if (!from.length) return
  to.push(copy())
  h.load(from.pop())
  selected=-1
  historyButtons()
  stage.fit()
  refresh()
}
btn('undo').onclick=()=>undo(back,forward)
btn('redo').onclick=()=>undo(forward,back)

function choices(id:string,values:string[],current:string,choose:(v:string)=>void,labels:string[]=values) {
  const items=values.map((v,i)=>{
    const b=document.createElement('button')
    b.textContent=labels[i]
    b.dataset.value=v
    b.setAttribute('aria-pressed',String(current===v))
    b.onclick=()=>choose(v)
    return b
  })
  el(id).replaceChildren(...items)
}
function mark(id:string,value:string) {
  for(const b of el(id).querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.value===value))
}
function visibleControls() {
  return h.joints.filter(j=>j.region===part && (j.group===group || (group==='整腿' || group==='整臂' && j.group!=='锁骨')) && (j.side==='both'||side==='both'||j.side===side))
}
function refresh() {
  mark('presets',String(selected))
  mark('views',view)
  el('zoom').textContent=Math.round(stage.zoom*100)+'%'
  for(const range of el('controls').querySelectorAll('input')) {
    const keys=range.dataset.keys!.split(',')
    const value=h.pose[keys[0]]
    range.value=String(value)
    range.style.setProperty('--p',(value-Number(range.min))/(Number(range.max)-Number(range.min))*100+'%')
    range.parentElement!.querySelector('output')!.textContent=keys.some(k=>Math.abs(value-h.pose[k])>0.5)?'—°':Math.round(value)+'°'
  }
  stage.draw()
}
function panel() {
  stage.focus=group==='整臂'?'肩部':group==='整腿'?'膝部':group
  stage.focusSide=side
  const all=stage.region==='body'
  el('title').textContent=regions[part]+'调节'
  const individual=part==='hand'||part==='foot'
  const sided=!['head','trunk'].includes(part)
  const options=sided?(individual&&!all?['L','R']:['both','L','R']):[]
  const noun=({arm:'臂',leg:'腿',foot:'足',hand:'手'} as Partial<Record<Region,string>>)[part]||''
  choices('sides',options,side,v=>{
    side=v as Side
    if(!all) {
      const previousGroup=group
      const angle={yaw:stage.yaw,pitch:stage.pitch,zoom:stage.zoom}
      const oldView=view
      changeRegion(stage.region,side)
      group=previousGroup
      view=oldView
      Object.assign(stage,angle)
      stage.fit()
      panel()
    }
    else panel()
  },options.map(k=>(k==='L'?'左':k==='R'?'右':'双')+noun))
  const parts=all?Object.keys(regions).slice(1):[]
  choices('parts',parts,part,v=>{
    part=v as Region
    group=starts[part]
    side='both'
    panel()
  },parts.map(k=>regions[k as Region]))
  const groups=Array.from(new Set(h.joints.filter(j=>j.region===part).map(j=>j.group)))
  if(part==='leg'||part==='arm') groups.unshift(starts[part])
  choices('groups',groups,group,v=>{group=v;panel()})
  const controls=el('controls')
  controls.replaceChildren()
  const joints=visibleControls()
  if(group==='整腿') joints.sort((a,b)=>Number(b.group==='膝部')-Number(a.group==='膝部'))
  const seen=new Set<string>()
  const items=joints.flatMap(j=>j.channels)
  // Keep the three bend controls together when editing a digit.
  if(part==='hand'||part==='foot') items.sort((a,b)=>Number(a.axis!=='x')-Number(b.axis!=='x'))
  for(const c of items) {
    if(seen.has(c.label)) continue
    seen.add(c.label)
    const keys=joints.flatMap(j=>j.channels.filter(d=>d.label===c.label).map(d=>d.key))
    const label=document.createElement('label'), row=document.createElement('div')
    row.className='row'
    row.textContent=c.label
    row.append(document.createElement('output'))
    const range=document.createElement('input')
    range.type='range'
    range.min=String(c.min); range.max=String(c.max)
    range.dataset.keys=keys.join(',')
    range.setAttribute('aria-label',c.label)
    let previous:Pose|undefined
    range.oninput=()=>{
      previous??=copy()
      for(const k of keys) h.pose[k]=range.valueAsNumber
      selected=-1
      h.sync()
      refresh()
    }
    range.onchange=()=>{
      if(previous) record(previous)
      previous=undefined
      stage.fit()
      refresh()
    }
    label.append(row,range)
    controls.append(label)
  }
  refresh()
}

const thumbnails=new Map<string,HTMLCanvasElement[]>()
function preview() {
  const {region,side:which,width,height,zoom,yaw,pitch}=stage
  const key=region+which
  if(!thumbnails.has(key)) {
    const pose=copy(), skeleton=stage.skeletonOnly, lines=stage.overlay
    stage.thumbnail=true
    stage.skeletonOnly=!stage.renderer
    stage.overlay=false
    stage.resize(108,108,1)
    const images=presets[region].map((_,n)=>{
      h.reset()
      preset(h,region,which,n)
      stage.select(region,which)
      if(region==='leg'||region==='trunk') stage.yaw=region==='leg'?72:36
      if(region==='hand') { stage.yaw=which==='L'?14:-14; stage.pitch=4 }
      if(region==='arm') stage.yaw=44
      if(region==='body'&&n>=3) stage.yaw=60
      stage.fit()
      stage.draw()
      const img=document.createElement('canvas')
      img.width=img.height=108
      img.getContext('2d')!.drawImage(stage.renderer?stage.canvas:overlay,0,0)
      return img
    })
    thumbnails.set(key,images)
    h.load(pose)
    stage.thumbnail=false
    stage.skeletonOnly=skeleton
    stage.overlay=lines
    stage.select(region,which)
    Object.assign(stage,{zoom,yaw,pitch})
    stage.resize(width,height)
  }
  const names=presets[region]
  choices('presets',names.map((_,i)=>String(i)),String(selected),v=>{
    const previous=copy()
    selected=Number(v)
    preset(h,region,which,selected)
    record(previous)
    stage.fit()
    refresh()
  },names)
  const images=thumbnails.get(key)!
  el('presets').querySelectorAll('button').forEach((b,i)=>b.prepend(images[i]))
}
function setSpin(on:boolean) {
  spin=on
  btn('spin').setAttribute('aria-pressed',String(on))
  btn('spin').querySelector('path')!.setAttribute('d',on?'M8 6v12m8-12v12':'M9 6 18 12 9 18Z')
  if(on) {view='';mark('views','')}
}
function changeRegion(region:Region,which:Side=(region==='foot'||region==='hand'?'L':'both')) {
  setSpin(false)
  side=which
  part=region==='body'?'arm':region
  group=starts[part]
  selected=-1
  stage.select(region,which)
  mark('regions',region)
  const labels=region==='hand'?['掌心','手背','侧面']:region==='foot'?['脚背','外侧','脚底']:['正面','侧面','背面']
  view=region==='hand'?'掌心':region==='body'?'正面':''
  choices('views',labels,view,v=>{
    setSpin(false)
    view=v
    stage.yaw=views[v][0]*(side==='R'?-1:1)
    stage.pitch=views[v][1]
    stage.fit()
    refresh()
  })
  preview()
  panel()
}
function reset(only:boolean) {
  const old=copy()
  h.reset(only?visibleControls():stage.visible)
  record(old)
  selected=-1
  stage.fit()
  refresh()
  toast(only?'已复位'+group:'已重置'+regions[stage.region])
}
btn('single').onclick=()=>reset(true)
btn('reset').onclick=()=>reset(false)
btn('wire').onclick=()=>{
  if(!stage.renderer){toast('当前设备使用骨骼模式');return}
  mode=(mode+1)%3
  stage.overlay=mode===1
  stage.skeletonOnly=mode===2
  btn('wire').dataset.mode=String(mode)
  btn('wire').setAttribute('aria-pressed',String(mode!==0))
  toast(['模型','骨骼叠加','纯骨骼'][mode])
  stage.draw()
}
btn('spin').onclick=()=>setSpin(!spin)
btn('expand').onclick=()=>{
  const on=el('stage').classList.toggle('large')
  document.body.style.overflow=on?'hidden':''
  btn('expand').setAttribute('aria-pressed',String(on))
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&el('stage').classList.contains('large')) btn('expand').click()
})
function zoom(n:number) {
  stage.zoom=clamp(n,0.5,3)
  refresh()
}
btn('minus').onclick=()=>zoom(stage.zoom-0.15)
btn('plus').onclick=()=>zoom(stage.zoom+0.15)
btn('zoom').onclick=()=>{setSpin(false);stage.home();view='';refresh()}
overlay.onwheel=e=>{e.preventDefault();zoom(stage.zoom*(e.deltaY>0?0.9:1.1))}

function coords(e:PointerEvent) {
  const rect=overlay.getBoundingClientRect()
  return {x:e.clientX-rect.left,y:e.clientY-rect.top}
}
let gesture:{id:number,j?:Joint,old:Pose,x:number,y:number,px:number,py:number,tx:number,ty:number,moved:boolean}|undefined
overlay.onpointerdown=e=>{
  if(gesture||e.button!==0) return
  setSpin(false)
  const {x,y}=coords(e)
  const j=stage.hit({x,y})
  gesture={id:e.pointerId,j,old:copy(),x,y,px:x,py:y,tx:x,ty:y,moved:false}
  overlay.setPointerCapture(e.pointerId)
  if(j) {
    part=j.region
    group=j.group
    if(stage.region==='body') side=j.side
    panel()
  }
}
function follow(factor:number) {
  const g=gesture
  if(!g?.j||!g.moved)return
  g.px+=(g.tx-g.px)*factor
  g.py+=(g.ty-g.py)*factor
  stage.drag(g.j,{x:g.px,y:g.py})
  if(stage.region!=='body'&&side==='both'&&g.j.side!=='both') {
    const other=g.j.side==='L'?'R':'L'
    for(const j of stage.visible.filter(j=>j.side===g.j!.side)) for(const c of j.channels) {
      if(h.pose[c.key]!==g.old[c.key]) h.pose[other+c.key.slice(1)]=h.pose[c.key]
    }
    h.sync()
  }
  selected=-1
  refresh()
}
overlay.onpointermove=e=>{
  const g=gesture
  if(!g||g.id!==e.pointerId) return
  const {x,y}=coords(e)
  g.tx=x;g.ty=y
  if(!g.moved&&Math.hypot(x-g.x,y-g.y)<3)return
  g.moved=true
  if(!g.j) {
    stage.yaw+=(x-g.x)*0.65
    stage.pitch=clamp(stage.pitch+(y-g.y)*0.55,-90,90)
    g.x=x;g.y=y
    view=''
    mark('views','')
    stage.fit()
    stage.draw()
  } else if(!input('follow').checked) follow(1)
}
overlay.onlostpointercapture=e=>{
  if(!gesture||gesture.id!==e.pointerId)return
  const g=gesture
  if(g.j&&g.moved) {
    follow(1)
    if(input('spring').checked) h.load(g.old)
    else record(g.old)
    stage.fit()
    refresh()
  }
  gesture=undefined
}
let last=0
function tick(t:number) {
  const dt=Math.min(48,t-last)
  last=t
  if(spin) {
    stage.yaw+=dt*0.034
    stage.fit()
    stage.draw()
  }
  const g=gesture
  if(g?.j&&g.moved&&Math.hypot(g.tx-g.px,g.ty-g.py)>0.3) follow(0.38)
  requestAnimationFrame(tick)
}
const dialog=el<HTMLDialogElement>('files')
const pack=()=>JSON.stringify({format:'bonekit-human-1',angles:h.pose},null,2)
function load(text:string) {
  const data=JSON.parse(text)
  if(data.format!=='bonekit-human-1') throw Error()
  const old=copy()
  h.load(data.angles)
  record(old)
  selected=-1
  stage.fit()
  refresh()
  toast('已恢复全身姿势')
}
btn('save').onclick=()=>dialog.showModal()
btn('close').onclick=()=>dialog.close()
btn('snapshot').onclick=()=>{
  dialog.close()
  try{localStorage.setItem(storageKey,pack());toast('已保存到本地')}
  catch{toast('本地存储不可用，请导出 JSON')}
}
btn('restore').onclick=()=>{
  dialog.close()
  try{load(localStorage.getItem(storageKey)??'')}
  catch{toast('没有可恢复的快照')}
}
btn('download').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([pack()],{type:'application/json'}))
  a.download='BoneKit-pose.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  dialog.close()
}
btn('upload').onclick=()=>{dialog.close();input('file').click()}
input('file').onchange=async()=>{
  const file=input('file').files?.[0]
  input('file').value=''
  if(!file)return
  try{
    if(file.size>65536) throw Error()
    load(await file.text())
  }catch{toast('请选择有效的人体姿势 JSON')}
}
function resize() {
  stage.resize(overlay.clientWidth,overlay.clientHeight)
  stage.draw()
}
choices('regions',Object.keys(regions),'body',v=>changeRegion(v as Region),Object.values(regions))
resize()
changeRegion('body')
historyButtons()
new ResizeObserver(resize).observe(el('stage'))
requestAnimationFrame(tick)
if(!stage.renderer) toast('此设备未启用 WebGL，已切换纯骨骼模式')
