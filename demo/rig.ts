import { Group, Vector3, MathUtils } from 'three'

export const regions = {
  body:'全身', head:'头颈', trunk:'躯干', arm:'手臂', hand:'手部', leg:'腿部', foot:'足部'
}
export type Region = keyof typeof regions
export type Side = 'L'|'R'|'both'
export type XYZ = [number, number, number]
export type Pose = Record<string, number>
export type Axis = 'x'|'y'|'z'
type Spec = [Axis, string, number, number, number?, number?]
export const fingers = ['拇指','食指','中指','无名指','小指']
export const toes = ['拇趾','二趾','三趾','四趾','小趾']
export const sides = ['L','R'] as const
export const clamp = MathUtils.clamp

export interface Channel {
  key:string
  label:string
  axis:Axis
  min:number
  max:number
  initial:number
  sign:number
}
export interface Joint {
  id:string
  node:Group
  skin:Group
  group:string
  side:Side
  region:Region
  channels:Channel[]
  tip:Vector3
  parent?:Joint
}

// +X is the model's left, +Y up, +Z forward. Dimensions are in cm.
// A pose stores anatomical angles. Channel signs mirror them across the body.
export class Human {
  root = new Group()
  joints:Joint[] = []
  index = new Map<string,Joint>()
  channels = new Map<string,Channel>()
  pose:Pose = {}

  constructor() {
    const add = (id:string, parent:string, region:Region, group:string, at:XYZ, end:XYZ, specs:Spec[], side:Side='both') => {
      const node = new Group(), skin = new Group()
      const owner = this.index.get(parent)
      if (parent && !owner) throw Error(parent)
      node.name = id
      node.position.set(...at)
      node.rotation.order = 'ZXY'
      node.add(skin)
      ;(owner?.node ?? this.root).add(node)
      const channels = specs.map(([axis,label,min,max,initial=0,sign=1]) => {
        const key = id + '.' + axis
        const channel = {key,label,axis,min,max,initial,sign}
        this.channels.set(key,channel)
        this.pose[key] = initial
        return channel
      })
      const joint = {id,node,skin,group,side,region,channels,tip:new Vector3(...end),parent:owner}
      this.index.set(id,joint)
      this.joints.push(joint)
    }
    const spine = (x:number,y:number,z:number):Spec[] =>
      [['x','前屈后伸',-x,x],['y','左右转动',-y,y],['z','左右侧弯',-z,z]]
    add('hips','','trunk','骨盆',[0,95,0],[0,8,0],spine(40,55,28))
    add('lumbar','hips','trunk','腰部',[0,8,0],[0,14,0],spine(32,32,25))
    add('chest','lumbar','trunk','胸背',[0,14,0],[0,24,0],spine(28,42,25))
    add('neck','chest','head','颈部',[0,24,0],[0,9,0],spine(28,35,25))
    add('head','neck','head','头部',[0,9,0],[0,17,0],
      [['x','低头仰头',-42,48],['y','左右转头',-70,70],['z','左右倾斜',-35,35]])
    add('jaw','head','head','下颌',[0,3,3],[0,-5,6],
      [['x','张口',0,27],['y','左右偏移',-8,8]])
    for (const side of sides) {
      const d = side === 'L' ? 1 : -1
      const limb = (name:string, parent:string, region:Region, group:string, at:XYZ, end:XYZ, specs:Spec[]) =>
        add(side+name,parent.startsWith('/') ? parent.slice(1) : side+parent,region,group,at,end,specs,side)
      limb('clavicle','/chest','arm','锁骨',[d*3,21,0],[d*16,-2,0],
        [['z','提肩沉肩',-12,24,0,d],['y','肩部前伸',-25,30,0,-d]])
      limb('upper','clavicle','arm','肩部',[d*16,-2,0],[0,-29,0],
        [['z','侧平举',-20,175,14,d],['x','向前抬臂',-50,165,2,-1],['y','旋转',-85,85,0,d]])
      limb('lower','upper','arm','肘部',[0,-29,0],[0,-25,0],
        [['x','屈肘',0,148,9,-1],['y','前臂旋转',-90,90,0,d]])
      limb('palm','lower','hand','手腕',[0,-25,0],[0,-8.7,0],
        [['x','手腕屈伸',-70,75,0,-1],['z','左右摆动',-35,30,0,d]])
      const fingerLengths = [[3.8,3.1,2.6],[4.2,2.6,2.1],[4.6,3,2.3],[4.25,2.8,2.15],[3.4,2.2,1.9]]
      fingers.forEach((name,i) => {
        const lens = fingerLengths[i]
        lens.forEach((len,k) => {
          const id = 'f'+i+k
          const axes:Spec[] = [['x',['指根弯曲','中节弯曲','末节弯曲'][k],-8,[84,105,80][k],i===0 ? [12,8,5][k] : [5,7,4][k],-1]]
          if (!k) {
            axes.push(['z','左右摆动',i ? -38 : -8,i ? 38 : 80,[53,10,2,-6,-16][i],d])
            if (!i) axes.push(['y','拇指对掌',0,85,24,-d])
          }
          limb(id,k ? 'f'+i+(k-1) : 'palm','hand',name,
            k ? [0,-lens[k-1],0] : [d*[3,3.02,1.02,-1.03,-2.91][i],-[2.4,8.4,8.9,8.53,7.6][i],i===0 ? 0.6 : 0],
            [0,-len,0],axes)
        })
      })
      limb('thigh','/hips','leg','髋部',[d*9,0,0],[0,-44,0],
        [['x','大腿前抬',-37,130,1,-1],['z','向外抬腿',-24,92,3,d],['y','髋部旋转',-48,48,0,d]])
      limb('shin','thigh','leg','膝部',[0,-44,0],[0,-43,0],[['x','膝盖弯曲',0,150,2]])
      limb('ankle','shin','foot','脚踝',[0,-43,0],[0,-4,13],
        [['x','脚尖下压',-38,57,-1],['z','足部侧倾',-32,32,0,d],['y','脚尖外转',-30,35,5,d]])
      limb('ball','ankle','foot','前掌',[0,-4,13],[0,0,4],[['x','前掌屈伸',-45,38]])
      toes.forEach((name,i)=>{
        const lengths = [[3.15,2.9],[2.5,1.75,1.65],[2.35,1.65,1.45],[2,1.53,1.36],[1.95,1.36,1.11]][i]
        lengths.forEach((len,k)=>{
          const axes:Spec[] = [['x',k===0?'趾根弯曲':k===lengths.length-1?'末节弯曲':'中节弯曲',k ? 0 : -53,k ? 65 : 55]]
          if (!k) axes.push(['y','左右摆动',-18,18,(i-2)*2,d])
          limb('t'+i+k,k ? 't'+i+(k-1) : 'ball','foot',name,
            k ? [0,0,lengths[k-1]] : [d*[-3.12,-0.7,1.24,3,4.57][i],-0.7,3.38-i*i*0.15],[0,0,len],axes)
        })
      })
    }
    this.sync()
  }

  sync() {
    for (const j of this.joints) this.apply(j)
    this.root.updateMatrixWorld(true)
  }
  apply(j:Joint) {
    for (const c of j.channels) {
      this.pose[c.key] = clamp(this.pose[c.key],c.min,c.max)
      j.node.rotation[c.axis] = MathUtils.degToRad(this.pose[c.key]*c.sign)
    }
  }
  load(input:unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== this.channels.size) throw Error('Invalid pose')
    const data = input as Pose
    for (const c of this.channels.values()) {
      if (!Number.isFinite(data[c.key]) || data[c.key]<c.min || data[c.key]>c.max) throw Error(c.key)
    }
    this.pose = {...data}
    this.sync()
  }
  reset(joints=this.joints) {
    for (const j of joints) for (const c of j.channels) this.pose[c.key]=c.initial
    this.sync()
  }
  local(region:Region,side:Side) {
    return this.joints.filter(j => (side==='both'||j.side==='both'||j.side===side) &&
      (region==='body' || j.region===region || (region==='arm'&&j.region==='hand') || (region==='leg'&&j.region==='foot')))
  }
  key(id:string) { return this.index.get(id)! }
}

export const presets = {
  body:['自然','平举','举手','迈步','深蹲','奔跑'],
  head:['自然','低头','仰头','左看','右看','歪头'],
  trunk:['自然','前屈','后仰','左转','右转','侧弯'],
  arm:['自然','平举','前伸','屈肘','高举','展开'],
  hand:['张开','放松','握拳','比耶','指向','摇滚'],
  leg:['自然','迈步','屈膝','抬腿','后勾','踮脚'],
  foot:['自然','下压','勾脚','踮脚','蜷趾','张趾']
}

// Presets write the same channels as the sliders, restricted to the current part.
export function preset(h:Human, region:Region, side:Side, n:number) {
  const both = side === 'both'
  h.reset(h.local(region,side).filter(j=>region==='body'||region===j.region||region==='leg'&&j.group==='脚踝'))
  const put = (id:string, x?:number,y?:number,z?:number) => {
    for (const c of h.key(id).channels) {
      const v = {x,y,z}[c.axis]
      if (v!==undefined) h.pose[c.key]=v
    }
  }
  if (region==='head') put('head',[0,36,-32,0,0,3][n],[0,0,0,54,-54,0][n],n===5 ? 29 : 0)
  if (region==='trunk') {
    put('lumbar',[0,24,-16,0,0,0][n],n===3?16:n===4?-16:0,n===5?18:0)
    put('chest',[0,19,-16,0,0,0][n],n===3?32:n===4?-32:0,n===5?20:0)
  }
  for (const s of sides) {
    if (!both&&s!==side) continue
    const lead = s==='L'||!both
    const arm = (lift:number,forward:number,bend:number,twist=0) => {
      put(s+'upper',forward,twist,lift)
      put(s+'lower',bend)
    }
    const leg = (lift:number,bend:number,ankle=bend===0?0:lift-bend) => {
      put(s+'thigh',lift)
      put(s+'shin',bend)
      put(s+'ankle',ankle)
    }
    if (region==='arm') {
      if (n===1) arm(90,0,0)
      if (n===2) arm(0,90,0)
      if (n===3) arm(5,10,115)
      if (n===4) arm(165,0,4)
      if (n===5) arm(86,0,90,-90)
    }
    if (region==='leg'||region==='body') {
      if (region==='body') {
        if (n===1) arm(90,0,0)
        if (n===2) arm(160,0,6)
        if (n===3) arm(8,lead?-30:25,15)
        if (n===4) { arm(8,63,3); put('lumbar',24); leg(72,104) }
        if (n===5) { arm(6,lead?-47:46,85); put('lumbar',16); leg(lead?64:-23,lead?74:73,lead?-10:28) }
      }
      if (region==='leg') {
        if (n===2) leg(32,53)
        if (n===3&&lead) leg(85,97)
        if (n===4&&lead) leg(-7,90,10)
        if (n===5) leg(1,2,36)
      }
      if (n===(region==='leg'?1:3)) leg(lead?32:-22,lead?12:24,lead?1:10)
    }
    if (region==='hand') {
      fingers.forEach((_,i)=>{
        const curled = n>=2 && ![[],[],[],[1,2],[1],[1,4]][n].includes(i)
        const angles = curled ? (i ? [76,94,56] : [36,40,32]) : n===1 ? [20,27,14] : [2,2,1]
        const spread = i===0 ? (curled?2:53) : curled ? 0 : [0,15,3,-9,-21][i]
        put(s+'f'+i+'0',angles[0],curled?78:24,spread)
        put(s+'f'+i+'1',angles[1])
        put(s+'f'+i+'2',angles[2])
      })
    }
    if (region==='foot') {
      put(s+'ankle', [0,46,-30,38,0,0][n])
      put(s+'ball',n===3?-38:0)
      toes.forEach((_,i)=>{
        put(s+'t'+i+'0',n===4?40:0,n===5?(i-2)*8:(i-2)*2)
        put(s+'t'+i+'1',n===4?45:0)
        if (i) put(s+'t'+i+'2',n===4?32:0)
      })
    }
  }
  h.sync()
}
