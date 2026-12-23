import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Human, preset, presets, sides } from '../preview/test/demo/rig.js'
import { Stage } from '../preview/test/demo/stage.js'
import { Vector3 } from 'three'

test('one articulated tree includes all fingers, toes and both limbs',()=>{
  const h=new Human()
  assert.equal(h.joints.length,h.index.size)
  assert.equal(h.joints.filter(j=>!j.parent).length,1)
  for(const s of sides) {
    for(const region of ['arm','leg','hand','foot']) assert.ok(h.local(region,s).length)
    assert.equal(h.joints.filter(j=>j.id.startsWith(s+'f')).length,15)
    assert.equal(h.joints.filter(j=>j.id.startsWith(s+'t')&&j.id.length===4).length,14)
  }
  console.log(h.joints.length,'joint nodes,',h.channels.size,'channels')
})

test('every preset stays finite and leaves other regions and the opposite side intact',()=>{
  const h=new Human()
  for(const [region,names] of Object.entries(presets)) {
    const sideOptions=['body','head','trunk'].includes(region)?['both']:['L','R','both']
    for(const side of sideOptions) for(const n of names.keys()) {
      preset(h,'body','both',5)
      const before={...h.pose}
      const scope=new Set(h.local(region,side))
      preset(h,region,side,n)
      for(const j of h.joints) {
        assert.ok(j.node.matrixWorld.elements.every(Number.isFinite))
        for(const c of j.channels) {
          assert.ok(h.pose[c.key]>=c.min&&h.pose[c.key]<=c.max)
          if(!scope.has(j)) assert.equal(h.pose[c.key],before[c.key])
        }
      }
    }
  }
})

test('shoulder affects finger position, local reset does not change the shoulder',()=>{
  const h=new Human()
  const target=h.key('Lf12')
  const pos=()=>target.tip.clone().applyMatrix4(target.node.matrixWorld)
  const original=pos()
  preset(h,'arm','L',1)
  assert.ok(original.distanceTo(pos())>40)
  const raised=pos()
  preset(h,'hand','L',2)
  assert.ok(raised.distanceTo(pos())>3)
  h.reset(h.local('hand','L'))
  assert.ok(raised.distanceTo(pos())<1e-8)
})

test('pose validation rejects malformed files without partial changes',()=>{
  const h=new Human()
  const original={...h.pose}
  preset(h,'body','both',3)
  const before={...h.pose}
  for(const input of [null,[],{...original,'head.x':999},{...original,'jaw.y':NaN},{...original,extra:1}]) {
    assert.throws(()=>h.load(input))
    assert.deepEqual(h.pose,before)
  }
  h.load(JSON.parse(JSON.stringify(original)))
  assert.deepEqual(h.pose,original)
})

test('screen-space drag reduces target error without moving unrelated joints',()=>{
  const stage=new Stage({getContext:()=>null},{getContext:()=>({setTransform(){}})})
  stage.resize(360,360,1)
  for(const [region,id] of [['hand','Lf12'],['arm','Llower'],['leg','Lshin'],['foot','Lt01'],['head','head']]){
    const h=stage.model
    h.reset()
    stage.select(region,region==='head'?'both':'L')
    const j=h.key(id)
    const screen=()=>stage.project(new Vector3().copy(j.tip).applyMatrix4(j.node.matrixWorld))
    const before={...h.pose}, start=screen()
    const goal={x:start.x+14,y:start.y+9}
    const err=p=>Math.hypot(goal.x-p.x,goal.y-p.y)
    stage.drag(j,goal)
    assert.ok(err(screen())<err(start),region)
    for(const k in before) if(k.startsWith('R')) assert.equal(h.pose[k],before[k])
  }
})
