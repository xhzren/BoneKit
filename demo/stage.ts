import {
  DirectionalLight, Euler, HemisphereLight, MathUtils, OrthographicCamera,
  Quaternion, Scene, Vector3, WebGLRenderer
} from 'three'
import { clamp, Human, type Joint, type Region, type Side } from './rig.js'
import { dress } from './model.js'

const rad=MathUtils.degToRad
type XY={x:number,y:number}
const origin=(j:Joint)=>new Vector3().setFromMatrixPosition(j.node.matrixWorld)
const end=(j:Joint)=>j.tip.clone().applyMatrix4(j.node.matrixWorld)
const pad:Record<Region,number>={body:4,head:11,trunk:18,hand:1.65,arm:7,leg:11,foot:4.7}

export class Stage {
  camera=new OrthographicCamera(-1,1,1,-1,0.1,1600)
  scene=new Scene()
  renderer?:WebGLRenderer
  ctx:CanvasRenderingContext2D
  model=new Human()
  visible:Joint[]=[]
  region:Region='body'
  side:Side='both'
  focus='肩部'
  focusSide:Side='both'
  yaw=0
  pitch=0
  zoom=1
  width=1
  height=1
  overlay=false
  skeletonOnly=false
  center=new Vector3()
  span=200
  orientation=new Quaternion()
  thumbnail=false
  constructor(public canvas:HTMLCanvasElement,public overlayCanvas:HTMLCanvasElement) {
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:false})
    if(gl){
      this.renderer=new WebGLRenderer({canvas,context:gl,antialias:true,alpha:true})
      dress(this.model)
      this.scene.add(this.model.root)
      this.scene.add(new HemisphereLight(0xfff8f4,0xe5dbff,1.72))
      for(const [x,y,z,intensity] of [[-5,9,8,2.05],[3,3,-5,1.5],[4,0,5,0.53]]){
        const light=new DirectionalLight(0xfff9f6,intensity)
        light.position.set(x,y,z)
        this.scene.add(light)
      }
    }
    this.ctx=overlayCanvas.getContext('2d')!
    this.select('body','both')
  }
  select(region:Region,side:Side) {
    this.region=region
    this.side=side
    const h=this.model
    this.visible=h.local(region,side)
    const shown=new Set(this.visible)
    for(const j of h.joints) j.skin.visible=shown.has(j)
    this.orientation.identity()
    // Follow the parent frame, keeping edits to the isolated part visible.
    const parent=this.visible[0].parent
    if(parent && (side!=='both'||region==='head'||region==='leg'||region==='arm'))
      parent.node.getWorldQuaternion(this.orientation)
    if(region==='hand') this.orientation.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI))
    this.home()
  }
  home() {
    this.yaw=({body:0,head:12,trunk:15,arm:22,leg:48,hand:0,foot:28})[this.region]
    this.pitch=this.region==='foot'?49:this.region==='hand'||this.region==='body'?0:3
    this.zoom=1
    this.fit()
  }
  resize(w:number,h:number,ratio=Math.min(devicePixelRatio,2)) {
    this.width=Math.max(1,w)
    this.height=Math.max(1,h)
    this.renderer?.setPixelRatio(ratio)
    this.renderer?.setSize(this.width,this.height,false)
    this.overlayCanvas.width=Math.round(this.width*ratio)
    this.overlayCanvas.height=Math.round(this.height*ratio)
    this.ctx.setTransform(ratio,0,0,ratio,0,0)
    this.fit()
  }
  private rotation() {
    return this.orientation.clone().multiply(new Quaternion().setFromEuler(
      new Euler(-rad(this.pitch),rad(this.yaw),0,'YXZ')))
  }
  fit() {
    const q=this.rotation(), inv=q.clone().invert()
    const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate()
    for(const j of this.visible) {
      for(const p of [origin(j),end(j)]) {
        p.applyQuaternion(inv)
        lo.min(p); hi.max(p)
      }
    }
    const r=pad[this.region]
    const head=this.region==='head'
    if(head) {lo.y+=7;hi.y-=4}
    this.center.copy(lo).add(hi).multiplyScalar(0.5).applyQuaternion(q)
    const padding=this.thumbnail ? 0.97 : this.region==='trunk'?0.93:0.81
    this.span=Math.max(hi.y-lo.y+2*r,(hi.x-lo.x+2*r)*this.height/this.width)/padding
    this.updateCamera()
  }
  updateCamera() {
    const cam=this.camera, half=this.span/this.zoom/2
    cam.top=half; cam.bottom=-half
    cam.right=half*this.width/this.height; cam.left=-cam.right
    cam.quaternion.copy(this.rotation())
    cam.position.set(0,0,500).applyQuaternion(cam.quaternion).add(this.center)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  project(p:Vector3) {
    p.project(this.camera)
    return {x:(1+p.x)*this.width/2,y:(1-p.y)*this.height/2,z:p.z}
  }
  editable(j:Joint) {
    if(this.region==='body') return !/^[LR][ft][0-4]/.test(j.id) && j.id!=='jaw'
    return j.region===this.region
  }
  hit(p:XY) {
    let selected:Joint|undefined, distance=this.region==='body'?19:23
    for(const j of this.visible.filter(j=>this.editable(j))) {
      const a=this.project(end(j))
      const d=Math.hypot(p.x-a.x,p.y-a.y)
      if(d<distance) { selected=j; distance=d }
    }
    return selected
  }
  // Screen-space IK. Estimate each axis' projected tangent, then take a
  // damped step. Only ancestors in the active region participate.
  drag(tip:Joint, target:XY) {
    const chain:Joint[]=[]
    for(let j:Joint|undefined=tip;j&&this.visible.includes(j);j=j.parent) {
      if(j.region!==tip.region || (tip.region==='hand'&&j.group!==tip.group)
        || (tip.region==='foot'&&j.group!==tip.group)) break
      chain.push(j)
    }
    const h=this.model
    const update=(j:Joint)=>{
      h.apply(j)
      tip.node.updateWorldMatrix(true,false)
      return this.project(end(tip))
    }
    const error=(pt:XY)=>Math.hypot(target.x-pt.x,target.y-pt.y)
    for(let pass=0;pass<7;pass++){
      let changed=false
      for(const j of chain) for(const c of j.channels) {
        const current=this.project(end(tip)),old=h.pose[c.key]
        if(error(current)<0.75) {h.sync();return}
        const step=old+1<=c.max ? 1 : -1
        h.pose[c.key]=old+step
        const shifted=update(j)
        const dx=(shifted.x-current.x)/step,dy=(shifted.y-current.y)/step
        const delta=((target.x-current.x)*dx+(target.y-current.y)*dy)/(dx*dx+dy*dy+0.012)
        h.pose[c.key]=clamp(old+clamp(delta,-12,12),c.min,c.max)
        if(error(update(j))<error(current)-0.001) changed=true
        else {h.pose[c.key]=old;update(j)}
      }
      if(!changed) break
    }
    h.sync()
  }
  draw() {
    const {ctx,width:w,height:h}=this
    this.updateCamera()
    ctx.clearRect(0,0,w,h)
    const wire=this.skeletonOnly||!this.renderer
    if(!wire) this.renderer!.render(this.scene,this.camera)
    this.canvas.hidden=wire
    const bones=this.visible.map(j=>({j,a:this.project(origin(j)),b:this.project(end(j))})).sort((a,b)=>b.b.z-a.b.z)
    ctx.lineCap='round'
    for(const {j,a,b} of bones) {
      const focus=!this.thumbnail&&j.group===this.focus&&(this.focusSide==='both'||j.side==='both'||j.side===this.focusSide)
      if(!wire&&!this.overlay&&!focus) {
        if(this.region==='body'&&this.editable(j)&&j.id!=='neck') {
          ctx.beginPath()
          ctx.arc(b.x,b.y,2.7,0,2*Math.PI)
          ctx.fillStyle='#ffffffdb'
          ctx.fill()
          ctx.lineWidth=1
          ctx.strokeStyle='#7254d2a8'
          ctx.stroke()
        }
        continue
      }
      const detail=/^[LR][ft][0-4]/.test(j.id)&&this.region!=='hand'&&this.region!=='foot'
      if(detail&&!wire) continue
      const color=focus?'#714ae3':wire?'#7667ad':'#503b8aac'
      const r=detail?0.9:this.thumbnail?2.4:focus?5.2:3.4
      const parent=j.parent
      const connect=parent&&this.visible.includes(parent)&&end(parent).distanceTo(origin(j))>0.1
      ctx.beginPath()
      if(connect && (wire||this.overlay)) {
        const prev=this.project(end(parent!))
        ctx.moveTo(prev.x,prev.y)
        ctx.lineTo(a.x,a.y)
      }
      if(wire||this.overlay||j.region!=='head') {
        ctx.moveTo(a.x,a.y)
        ctx.lineTo(b.x,b.y)
      }
      ctx.strokeStyle=wire?'#bdb5eb':'#ffffffbf'
      ctx.lineWidth=detail?1:wire?Math.min(9,r*2):r+1.8
      ctx.stroke()
      ctx.strokeStyle=color
      ctx.lineWidth=detail?0.6:r*0.58
      ctx.stroke()
      if(this.editable(j)||wire) {
        ctx.beginPath();ctx.arc(b.x,b.y,r,0,Math.PI*2)
        ctx.fillStyle=focus?'#714ae3':'#fff';ctx.fill()
        ctx.lineWidth=focus?1.9:1.35
        ctx.strokeStyle=focus?'#fff':color;ctx.stroke()
      }
    }
  }
}
