export type Point = readonly [number, number]
export interface Bone {
  id: string
  parent?: string
  length: number
  angle?: number
  min?: number
  max?: number
}
export interface Rig { id: string; origin?: Point; bones: readonly Bone[] }
export interface Pose { rig: string; angles: Record<string, number> }
export interface IKOptions { iterations?: number; tolerance?: number; stopAt?: string }
export interface IKResult { reached: boolean; error: number; iterations: number }
type Joint = Required<Omit<Bone, 'parent'>> & {
  parent?: string
  rest: number
  world: number
  start: Point
  end: Point
}

const rad = Math.PI / 180
const clamp = (joint: Joint, value: number) => Math.min(joint.max, Math.max(joint.min, value))
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function point(p: Point): Point {
  check(Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]), 'Invalid point')
  return [p[0], p[1]]
}

// Topological ordering makes FK independent of the JSON array order.
function parse(rig: Rig) {
  check(typeof rig?.id === 'string' && rig.id.trim() && Array.isArray(rig.bones) && rig.bones.length, 'Invalid rig')
  const origin = point(rig.origin === undefined ? [0, 0] : rig.origin)
  const all = new Map<string, Joint>()
  const children = new Map<string | undefined, Joint[]>()
  for (const bone of rig.bones) {
    const { id, parent, length, angle = 0, min = -180, max = 180 } = bone
    check(typeof id === 'string' && id.trim() && !all.has(id), 'Duplicate or invalid bone id')
    check(Number.isFinite(length) && length > 0, 'Invalid length: ' + id)
    check([angle, min, max].every(Number.isFinite) && min <= angle && angle <= max, 'Invalid angle or limits: ' + id)
    const node = { id, parent, length, angle, min, max, rest: angle, world: 0, start: origin, end: origin }
    all.set(id, node)
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(node)
  }
  const queue = children.get(undefined) ?? []
  check(queue.length === 1, 'Expected one root')
  const ordered = new Map<string, Joint>()
  for (const node of queue) {
    ordered.set(node.id, node)
    for (const child of children.get(node.id) ?? []) queue.push(child)
  }
  check(ordered.size === all.size, 'Missing parent or cycle')
  return { id: rig.id, origin, nodes: ordered }
}

export class Skeleton {
  #rig = { id: '', origin: [0, 0] as Point, nodes: new Map<string, Joint>() }
  #poses = new Map<string, Pose>()

  constructor(rig?: Rig) {
    if (rig) this.load(rig)
  }

  /** Decode JSON before calling load. No network or renderer is required. */
  load(rig: Rig) {
    this.#rig = parse(rig)
    this.#poses.clear()
    this.#fk()
    return this
  }

  #get(id: string) {
    const node = this.#rig.nodes.get(id)
    check(node, 'Unknown bone: ' + id)
    return node
  }

  #fk() {
    const { nodes, origin } = this.#rig
    for (const j of nodes.values()) {
      const parent = j.parent === undefined ? undefined : nodes.get(j.parent)
      j.start = parent?.end ?? origin
      j.world = (parent?.world ?? 0) + j.angle
      const a = j.world * rad
      j.end = [j.start[0] + Math.cos(a) * j.length, j.start[1] + Math.sin(a) * j.length]
    }
  }

  get id() { return this.#rig.id }
  get ids() { return Array.from(this.#rig.nodes.keys()) }
  bone(id: string) {
    const j = this.#get(id)
    return { ...j, start: point(j.start), end: point(j.end) }
  }

  /** Relative rotation in degrees. Returns the applied local angle. */
  rotate(id: string, delta: number) {
    return this.setAngle(id, this.#get(id).angle + delta)
  }

  setAngle(id: string, angle: number) {
    check(Number.isFinite(angle), 'Invalid angle')
    const j = this.#get(id)
    j.angle = clamp(j, angle)
    this.#fk()
    return j.angle
  }

  reset() {
    for (const j of this.#rig.nodes.values()) j.angle = j.rest
    this.#fk()
  }

  exportPose(): Pose {
    check(this.id, 'Load a rig first')
    return { rig: this.id, angles: Object.fromEntries(this.ids.map(id => [id, this.#get(id).angle])) }
  }

  importPose(pose: Pose) {
    const ids = this.ids
    check(this.id && pose?.rig === this.id && pose.angles && Object.keys(pose.angles).length === ids.length, 'Incompatible pose')
    // Validate the entire pose before changing a single joint.
    const angles = ids.map(id => {
      const value = pose.angles[id]
      check(Object.hasOwn(pose.angles, id) && Number.isFinite(value) && value === clamp(this.#get(id), value), 'Invalid pose: ' + id)
      return value
    })
    ids.forEach((id, i) => { this.#get(id).angle = angles[i] })
    this.#fk()
  }

  savePose(name: string) { this.#poses.set(name, this.exportPose()) }
  restorePose(name: string) {
    const pose = this.#poses.get(name)
    check(pose, 'Unknown pose: ' + name)
    this.importPose(pose)
  }

  /** Constrained cyclic coordinate descent. stopAt is inclusive. */
  moveTo(id: string, target: Point, options: IKOptions = {}): IKResult {
    const tip = this.#get(id)
    const [x, y] = point(target)
    const { iterations = 40, tolerance = 0.1, stopAt } = options
    check(Number.isInteger(iterations) && iterations > 0 && iterations <= 1000, 'Invalid iterations')
    check(Number.isFinite(tolerance) && tolerance >= 0, 'Invalid tolerance')
    const chain: Joint[] = []
    for (let j = tip; ; j = this.#get(j.parent)) {
      chain.push(j)
      if (j.id === stopAt || !j.parent) break
    }
    check(stopAt === undefined || chain.at(-1)?.id === stopAt, 'stopAt must be an ancestor')
    const distance = () => Math.hypot(x - tip.end[0], y - tip.end[1])
    let error = distance()
    let used = 0
    let best = chain.map(j => j.angle)
    // A straight chain can stall when the target lies on its own axis.
    // Try both directions because a hinge may only bend one way.
    let retries = 0
    while (used < iterations && error > tolerance) {
      used++
      const before = distance()
      for (const j of chain) {
        if (j.min === j.max) continue
        const [px, py] = j.start
        const ax = tip.end[0] - px, ay = tip.end[1] - py
        const bx = x - px, by = y - py
        if ((ax === 0 && ay === 0) || (bx === 0 && by === 0)) continue
        const delta = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / rad
        const next = j.angle + delta
        const wrapped = next + (delta > 0 ? -360 : 360)
        // Compare both sides of the angular seam, even if both hit limits.
        const direct = clamp(j, next)
        const alternate = clamp(j, wrapped)
        j.angle = Math.abs(wrapped - alternate) < Math.abs(next - direct) ? alternate : direct
        this.#fk()
      }
      const now = distance()
      if (now < error) {
        error = now
        best = chain.map(j => j.angle)
      }
      if (Math.abs(before - now) < 1e-10) {
        if (retries === 2 || error <= tolerance) break
        chain.forEach((j, i) => { j.angle = best[i] })
        // Perturb a proximal joint so that the next distal step cannot undo it.
        const bend = chain.findLast(j => j.min < j.max)
        if (!bend) break
        const offset = retries++ === 0 ? 8 : -8
        bend.angle = clamp(bend, bend.angle + offset)
        this.#fk()
      }
    }
    chain.forEach((j, i) => { j.angle = best[i] })
    this.#fk()
    return { reached: error <= tolerance, error, iterations: used }
  }
}
