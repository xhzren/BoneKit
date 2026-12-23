import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Skeleton } from '../dist/index.js'

const rig = id => JSON.parse(readFileSync(new URL('../rigs/' + id + '.json', import.meta.url)))
const two = { id: 'pair', bones: [{ id: 'b', parent: 'a', length: 10 }, { id: 'a', length: 10 }] }
const near = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) <= epsilon, a + ' != ' + b)

test('FK handles unordered data, parent rotation and local angles', () => {
  const s = new Skeleton(two)
  s.rotate('a', 90)
  s.rotate('b', -90)
  near(s.bone('b').end[0], 10)
  near(s.bone('b').end[1], 10)
  assert.equal(s.bone('b').world, 0)
  assert.equal(s.rotate('a', 180), 180)
  assert.equal(s.setAngle('b', -400), -180)
})

test('IK reaches a diagonal target and escapes an axial singularity', () => {
  for (const p of [[10, 10], [12, 0], [-12, 0], [0, 0]]) {
    const s = new Skeleton(two)
    const r = s.moveTo('b', p, { tolerance: 0.001, iterations: 100 })
    assert.ok(r.reached, JSON.stringify([p, r]))
    const [x, y] = s.bone('b').end
    near(r.error, Math.hypot(x - p[0], y - p[1]))
  }
})

test('IK reports unreachable targets and respects stopAt', () => {
  const s = new Skeleton(two)
  const r = s.moveTo('b', [80, 0])
  assert.equal(r.reached, false)
  near(r.error, 60)
  s.moveTo('b', [0, 15], { stopAt: 'b' })
  assert.equal(s.bone('a').angle, 0)
  assert.throws(() => s.moveTo('a', [1, 1], {stopAt:'b'}))
})

test('bad configurations are rejected without replacing a loaded rig', () => {
  const s = new Skeleton(two)
  const a = {id:'a',length:1}
  for (const bones of [[], [a,a], [a,{...a,id:'b'}], [{...a,length:-1}], [{...a,min:10}],
    [a,{...a,id:'b',parent:'c'}], [a,{...a,id:'b',parent:'c'},{...a,id:'c',parent:'b'}]]) {
    assert.throws(() => s.load({id:'invalid', bones}))
    assert.equal(s.id, 'pair')
  }
})

test('pose validation is atomic and snapshots cannot mutate the rig', () => {
  const s = new Skeleton(two)
  const initial = s.exportPose()
  s.bone('b').end[0] = 99
  assert.equal(s.bone('b').end[0], 20)
  for (const angles of [{a:3,b:181}, {a:15,b:NaN}, {a:1}, {a:1,c:2}]) {
    assert.throws(() => s.importPose({rig:'pair',angles}))
    assert.deepEqual(s.exportPose(), initial)
  }
  assert.throws(() => s.importPose({...initial,rig:'other'}))
  s.savePose('A')
  s.load(rig('leg'))
  assert.throws(() => s.restorePose('A'))
})

test('invalid inputs fail before changing any joint', () => {
  const s = new Skeleton(two)
  const original = s.exportPose()
  assert.throws(() => s.rotate('bad', 3))
  assert.throws(() => s.rotate('a', Infinity))
  assert.throws(() => s.moveTo('b', [1, NaN]))
  assert.throws(() => s.moveTo('b', [2, 3], {iterations: -1}))
  assert.deepEqual(s.exportPose(), original)
})

for (const [name, tip] of [['hand','index_tip'], ['leg','toes'], ['arm','tool']]) {
  test(name + ' uses the same FK, IK, limits and pose round trip', () => {
    const s = new Skeleton().load(rig(name))
    const rest = s.exportPose()
    const [x, y] = s.bone(tip).end
    const target = [x+9, y+20]
    const result = s.moveTo(tip, target, {iterations:200, tolerance:0.25})
    assert.ok(result.reached, JSON.stringify(result))
    if (name === 'hand') assert.equal(s.bone('middle_1').angle, rest.angles.middle_1)
    const saved = JSON.parse(JSON.stringify(s.exportPose()))
    s.savePose('one')
    for (const p of [[500, 800], [-100, 35], [0, 0], [250, -70]]) {
      s.moveTo(tip, p)
      for (const id of s.ids) {
        const j = s.bone(id)
        assert.ok(j.angle >= j.min && j.angle <= j.max)
        near(Math.hypot(j.end[0]-j.start[0],j.end[1]-j.start[1]), j.length)
        if (j.parent) assert.deepEqual(j.start, s.bone(j.parent).end)
      }
    }
    s.restorePose('one')
    assert.deepEqual(s.exportPose(), saved)
    s.reset()
    assert.deepEqual(s.exportPose(), rest)
    s.importPose(saved)
    assert.deepEqual(s.exportPose(), saved)
  })
}

test('straight one-way hinges can fold in either allowed direction', () => {
  for (const [min,max] of [[0,140],[-140,0]]) {
    const s = new Skeleton({id:'hinge',bones:[
      {id:'root', length:10}, {id:'tip',parent:'root',length:10,min,max}
    ]})
    assert.ok(s.moveTo('tip',[12,0]).reached)
    assert.ok(s.bone('tip').angle >= min && s.bone('tip').angle <= max)
  }
})

test('IK chooses the closer limit across the angular seam', () => {
  const s = new Skeleton({id:'limit',bones:[{id:'j',length:1,min:-150,max:10}]})
  s.moveTo('j',[-1,0])
  assert.equal(s.bone('j').angle,-150)
})
