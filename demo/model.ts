import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import { Human, sides, type XYZ } from './rig.js'

const skin=0xffd1b7, blush=0xf4ad98, hair=0x302641, suit=0x7956df, trim=0xbfaaff, dark=0x40365f
const sphere=new SphereGeometry(1,22,16)
const paints=new Map<number,MeshStandardMaterial>()
function material(color:number) {
  if (!paints.has(color)) paints.set(color,new MeshStandardMaterial({color,roughness:0.72}))
  return paints.get(color)!
}
function oval(group:Group,color:number,at:XYZ,radii:XYZ,tilt=0) {
  const m=new Mesh(sphere,material(color))
  m.position.set(...at)
  m.scale.set(...radii)
  m.rotation.z=tilt
  group.add(m)
  return m
}

// Cross-sections along Y (or Z for the foot). Each ring is
// [height, half width, half depth, front offset, lateral offset].
type Ring=[number,number,number,number?,number?]
function shape(g:Group,color:number,rings:Ring[],foot=false) {
  const pos:number[]=[], indices:number[]=[]
  const slices=28
  const rows = [rings[0],...rings,rings[rings.length-1]]
  rows.forEach(([y,rx,rz,z=0,x=0],i)=>{
    for(let k=0;k<slices;k++){
      const a=k*Math.PI*2/slices
      const edge = i===0 || i===rows.length-1 ? 0 : 1
      const u=x+Math.cos(a)*rx*edge,v=z+Math.sin(a)*rz*edge
      if (foot) pos.push(u,v,y)
      else pos.push(u,y,v)
      if(i){
        const b=i*slices+k, c=i*slices+(k+1)%slices
        indices.push(b-slices,b,c,c,c-slices,b-slices)
      }
    }
  })
  // All profiles are ordered from lower to higher axis values.
  const geom=new BufferGeometry()
  geom.setAttribute('position',new Float32BufferAttribute(pos,3))
  geom.setIndex(foot ? indices.reverse() : indices)
  geom.computeVertexNormals()
  g.add(new Mesh(geom,material(color)))
}

export function dress(h:Human) {
  const part=(id:string)=>h.key(id).skin
  const hip=part('hips'), waist=part('lumbar'), chest=part('chest')
  shape(hip,dark,[[-8,9,6,-1],[-5,15,9,-1],[0,17.1,11,-1],[5,16.6,10],[10,14,9],[12,12,7]])
  shape(waist,suit,[[-1,14.5,9],[2,14.2,9],[6,13,8.7],[10,13.4,9],[17,15.2,10]])
  shape(waist,trim,[[0,14.65,9.4],[1.9,14.45,9.3],[2.3,14.2,9.25]])
  shape(chest,suit,[[-3,13.9,9.5],[1,15.2,10],[8,16.7,10.6,0.4],[14,18,11.8,0.7],[18,18,10.6],[22,15.5,8.3],[25,6.4,6]])
  shape(chest,trim,[[23.9,10,7],[25.1,6.5,6.2],[25.7,6.1,5.9]])
  oval(chest,0xf4f1ff,[0,16,12],[1.5,1.5,0.27])
  oval(chest,suit,[0,16,12.25],[0.72,0.72,0.1])
  oval(part('neck'),skin,[0,5,0],[5.1,9,5.1])
  const head=part('head')
  shape(head,skin,[[-4.6,3.4,4.1,3.21],[-2.8,5.6,6.4,1.87],[-1,6.7,7.57,1.4],[3,8.1,9.1,0.4],[8,8.9,9.6],[13,8.2,8.8],[17,5,6],[18,2,2]])
  oval(head,hair,[0,10,-2.7],[9.8,10.3,9.9])
  oval(head,hair,[-3.1,14,5],[7.6,3.98,5.4],0.34)
  oval(head,hair,[5.7,13.8,4],[4.5,3.3,4.9],-0.65)
  oval(head,skin,[0,3.5,9.2],[1.15,1.6,1.2])
  const jaw=part('jaw')
  oval(jaw,skin,[0,-4.7,2.42],[4.5,3.1,3.25])
  oval(jaw,0xb5696a,[0,-3.3,6.43],[1.7,0.23,0.26])
  for(const s of sides){
    const d=s==='L'?1:-1
    oval(head,skin,[d*8.35,4.1,-0.4],[1.65,2.8,1.45])
    oval(head,blush,[d*8.99,4.1,0.5],[0.65,1.65,0.56])
    oval(head,hair,[d*3.54,5.3,8.72],[0.71,1.17,0.51])
    oval(head,0xffffff,[d*3.53-0.15,5.7,9.18],[0.19,0.19,0.08])
    oval(head,hair,[d*3.72,7.75,8.74],[1.88,0.36,0.48],-d*0.11)
    oval(head,hair,[d*8.25,9,1.6],[1.22,4.4,3.8],-d*0.06)
    const p=(id:string)=>part(s+id)
    oval(p('clavicle'),suit,[d*9,-1,0],[10.4,5.2,6])
    const upper=p('upper'), lower=p('lower')
    oval(upper,suit,[0,-1,0],[6.38,6.2,6.4])
    shape(upper,suit,[[-10,5.7,5.85],[-5,6.25,6.4],[0,6.3,6.4],[3,4.6,4.6]])
    shape(upper,trim,[[-10.4,5.74,5.86],[-9.2,5.9,6.03]])
    shape(upper,skin,[[-29,3.84,4],[-24,4.26,4.35],[-17,5,5.35],[-11,5.36,5.5],[-6,5.52,5.6]])
    oval(lower,skin,[0,0,0],[3.96,4.17,4.04])
    shape(lower,skin,[[-25,2.91,2.27],[-20,3.24,2.94],[-12,4.01,4.25],[-6,4.55,4.72],[0,3.91,4.1]])
    const palm=p('palm')
    oval(palm,skin,[0,-0.3,0],[2.92,2.35,2.27])
    shape(palm,skin,[[-9.65,2.44,0.9,0,0.58*d],[-8.6,3.85,1.27,0,0.24*d],[-7.35,4.04,1.48],[-4,3.91,1.63],[-1,3.16,2.15],[0.5,2.86,2.24],[2.6,2.63,2.02],[3.1,2.48,1.9]])
    oval(palm,skin,[d*2.27,-3.86,0.92],[1.96,3.37,1.16],d*0.25)
    for(const b of h.joints.filter(j=>j.side===s&&j.region==='hand'&&j.group!=='手腕')){
      const i=Number(b.id[2]), k=Number(b.id[3]), r=[1.27,0.99,1.02,0.97,0.83][i]*(1-k*0.065)
      const len=-b.tip.y
      oval(b.skin,skin,[0,0,0],[r,r,r])
      shape(b.skin,skin,[[-len,r*0.88,r*0.88],[-len*0.56,r*0.96,r*0.96],[0,r,r]])
      if(k===2){
        oval(b.skin,skin,[0,-len,0],[r*0.89,r*0.91,r*0.92])
        oval(b.skin,0xf2c7b8,[0,-len*0.82,-0.88*r],[r*0.64,r*0.91,0.09])
      }
    }
    const thigh=p('thigh'), shin=p('shin')
    oval(thigh,dark,[0,-1,0],[8.52,9.1,9.95])
    shape(thigh,dark,[[-16,8.42,9.29,0.65],[-9,8.86,10.23],[-3,8.93,10.45],[0,8.5,9.72]])
    shape(thigh,trim,[[-16.65,8.38,9.23,0.68],[-15.5,8.53,9.45,0.62]])
    shape(thigh,skin,[[-44,5.6,5.64],[-38,5.85,6.28],[-26,7.24,8.01,0.5],[-14,8.32,9.2,0.8],[-8,8.3,9.5]])
    oval(shin,skin,[0,0,0],[5.65,5.79,5.83])
    shape(shin,skin,[[-43,3.47,3.94],[-38,3.35,4,-0.27],[-28,4.4,5.28,-0.8],[-16,6.1,7.05,-1.48],[-10,6.15,6.9,-1.34],[-5,5.81,5.83,-0.5],[0,5.5,5.6]])
    const ankle=p('ankle')
    oval(ankle,skin,[0,-0.47,0],[3.69,3.57,4.05])
    shape(ankle,skin,[[-5,2.1,2.11,-4],[-3,3.58,3.39,-3.64],[1,3.96,4.05,-3.12],[5,4.11,3.58,-3.39],[9,4.55,2.77,-4.2],[13.85,5.27,2.4,-4.83]],true)
    const ball=p('ball')
    oval(ball,skin,[0,-0.89,0.7],[5.27,2.43,3.72])
    for(const b of h.joints.filter(j=>j.side===s&&j.region==='foot'&&j.id[1]==='t')){
      const i=Number(b.id[2]),k=Number(b.id[3])
      const r=[1.38,0.99,0.89,0.79,0.73][i]*(1-k*0.032)
      const len=b.tip.z
      oval(b.skin,skin,[0,0,len*0.44],[r,r,len*0.53+r*0.62])
      if(k===(i===0?1:2)) oval(b.skin,0xf4cabb,[0,r*0.92,len*0.67],[r*0.62,0.11,r*0.7])
    }
  }
}
