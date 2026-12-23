import { Skeleton, type Rig, type Point, type Pose } from '../src/index'
import hand from '../rigs/hand.json'
import leg from '../rigs/leg.json'
import arm from '../rigs/arm.json'

const rigs = new Map<string, Rig>([hand, leg, arm].map(data => [data.id, { ...data, origin: [data.origin[0], data.origin[1]] }]))
const model = new Skeleton()
const snapshots = new Map<string, Pose>()
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const view = document.querySelector<SVGSVGElement>('#view')!
const drawing = document.querySelector<SVGGElement>('#drawing')!
const joint = byId<HTMLSelectElement>('joint')
const range = byId<HTMLInputElement>('angle')
const restore = byId<HTMLButtonElement>('restore')
const file = byId<HTMLInputElement>('file')
const tabs = document.querySelectorAll<HTMLButtonElement>('[data-rig]')
let drag: number | null = null
let target: Point | undefined
const message = (text: string) => { byId('message').textContent = text }
const degrees = (v: number) => Number(v.toFixed(1)) + '°'

function switchRig(name: string) {
  model.load(rigs.get(name)!)
  tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.rig === name)))
  byId('label').textContent = name.toUpperCase() + ' / 2D'
  byId('count').textContent = model.ids.length + ' 根骨骼'
  joint.replaceChildren(...model.ids.map(id => new Option(id, id)))
  joint.value = model.ids.includes('index_tip') ? 'index_tip' : model.ids.at(-1)!
  restore.disabled = !snapshots.has(name)
  message('')
  resetView()
}

function resetView() {
  view.setAttribute('viewBox', '0 -15 400 430')
  draw()
}

function fit() {
  const points = model.ids.flatMap(id => {
    const b = model.bone(id)
    return [b.start, b.end]
  })
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const w = Math.max(...xs)-minX, h = Math.max(...ys)-minY
  const size = Math.max(w,h) * 1.37
  view.setAttribute('viewBox', [minX+(w-size)/2, minY+(h-size)/2, size, size].join(' '))
  draw()
}

function draw() {
  const current = model.bone(joint.value)
  const svg = (tag: string, attrs: Record<string, number | string>) => {
    const element = document.createElementNS(view.namespaceURI!, tag)
    for (const [key,value] of Object.entries(attrs)) element.setAttribute(key,String(value))
    drawing.append(element)
  }
  drawing.replaceChildren()
  const bones = model.ids.map(id => model.bone(id))
  for (const b of bones) {
    const active = b.id === current.id
    const color = active ? '#5df7c8' : b.min === b.max ? '#6e85a6' : '#95b7ff'
    const [x,y] = b.start, [u,v] = b.end
    const a = b.world * Math.PI / 180
    const width = Math.min(10,b.length * 0.14)
    const dx = Math.sin(a)*width, dy = -Math.cos(a)*width
    const cx = x+(u-x)*0.24, cy = y+(v-y)*0.24
    svg('polygon',{points:[x,y,cx+dx,cy+dy,u,v,cx-dx,cy-dy].join(' '),
      stroke:color, fill:color, 'fill-opacity':active ? 0.8 : 0.37, 'stroke-width':1.5})
  }
  const [x,y] = bones[0].start
  svg('rect',{x:x-6,y:y-6,width:12,height:12,rx:2,stroke:'#8ba2c6',fill:'#142039','stroke-width':2})
  for (const b of bones) {
    const active = current.id === b.id
    const [cx,cy] = b.end
    if (active) svg('circle',{cx,cy,r:16,fill:'#50ffcd','fill-opacity':0.16,stroke:'#51e6bd'})
    svg('circle',{cx,cy,r:active ? 7 : 5,fill:active ? '#5df7c8' : '#101b30',
      stroke:active ? 'white' : b.min === b.max ? '#8396b6' : '#bbd3ff','stroke-width':2.5})
  }
  if (target) {
    const [cx,cy] = target
    svg('line',{x1:current.end[0],y1:current.end[1],x2:cx,y2:cy,stroke:'#ffa87b','stroke-dasharray':'4 4'})
    svg('circle',{cx,cy,r:5,fill:'none',stroke:'#ffa87b'})
  }
  // Use a larger invisible hit area for touch screens.
  for (const b of bones) svg('circle',{cx:b.end[0],cy:b.end[1],r:14,fill:'transparent','data-bone':b.id})
  range.min = String(current.min)
  range.max = String(current.max)
  range.value = String(current.angle)
  range.disabled = current.min === current.max
  byId('value').textContent = degrees(current.angle)
  byId('min').textContent = degrees(current.min)
  byId('max').textContent = degrees(current.max)
  byId('xy').textContent = current.end.map(n => n.toFixed(1)).join(' , ')
  if (drag === null) byId('hint').textContent = range.disabled ? '固定骨骼 · 选择其他关节' : '拖动圆点 · 逆向求解'
}

view.onpointerdown = e => {
  const id = (e.target as Element).getAttribute('data-bone')
  if (!id || drag !== null) return
  joint.value = id
  draw()
  if (range.disabled) return
  view.setPointerCapture(e.pointerId)
  drag = e.pointerId
}
view.onpointermove = e => {
  if (drag !== e.pointerId) return
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(view.getScreenCTM()!.inverse())
  target = [p.x,p.y]
  const result = model.moveTo(joint.value, target, {tolerance: 0.5})
  byId('hint').textContent = result.reached ? '已到达目标' : '目标偏差 ' + result.error.toFixed(1)
  draw()
}
view.onlostpointercapture = e => {
  if (drag !== e.pointerId) return
  target = undefined
  drag = null
  draw()
}
tabs.forEach(b => { b.onclick = () => { if (model.id !== b.dataset.rig) switchRig(b.dataset.rig!) } })
joint.onchange = draw
range.oninput = () => { model.setAngle(joint.value, range.valueAsNumber); draw() }
byId('fit').onclick = fit
byId('reset').onclick = () => { model.reset(); resetView(); message('已重置为初始姿势') }
byId('save').onclick = () => {
  snapshots.set(model.id, model.exportPose())
  restore.disabled = false
  message('快照已保存，刷新前可恢复')
}
restore.onclick = () => {
  model.importPose(snapshots.get(model.id)!)
  fit()
  message('已恢复快照')
}
byId('download').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(model.exportPose(), null, 2)], {type:'application/json'}))
  const a = document.createElement('a')
  a.href = url
  a.download = model.id + '-pose.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
byId('upload').onclick = () => file.click()
file.onchange = async () => {
  const input = file.files?.[0]
  if (!input) return
  file.value = ''
  try {
    if (input.size > 65536) throw new Error()
    model.importPose(JSON.parse(await input.text()))
    fit()
    message('已导入姿势')
  } catch {
    message('导入失败，请选择当前模型的姿势 JSON（≤64 KB）')
  }
}
switchRig('hand')
