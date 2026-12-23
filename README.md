# BoneKit

一个用 TypeScript 编写的二维骨骼控制库。用同一套 API 驱动手指、腿部和机械臂。核心只处理坐标与角度，运行时零依赖，可以独立于浏览器和渲染器使用。

## 试一下

需要 Node.js 22.12+ 和 npm。推荐使用 Node.js 24。

```sh
git clone https://github.com/xhzren/BoneKit.git
cd BoneKit
npm ci
npm test
npm run dev
```

打开开发服务器的 `/demo/` 页面，拖动食指指尖，再切换腿部和机械臂试试。拖动圆点会联动上游关节，滑块只改变当前骨骼的局部角度。灰色骨骼角度固定。姿势快照仅在当前页面有效，长期保存请导出 JSON。

`npm run build` 生成 ESM 模块和类型声明到 `dist/`，同时构建独立的 `preview/BoneKit.html`。可把 HTML 复制到手机，用浏览器离线打开。页面内嵌全部示例数据和资源。

## 在另一个项目调用

在本仓库运行 `npm run build` 和 `npm pack`，在调用方项目运行 `npm install /path/to/xhzren-bonekit-0.1.0.tgz`。当前版本未发布至 npm。以下示例可在 Node.js 中保存为 `example.mjs` 运行。

```js
import { Skeleton } from '@xhzren/bonekit'
import hand from '@xhzren/bonekit/rigs/hand.json' with { type: 'json' }

const rig = new Skeleton(hand)
rig.rotate('index_1', 15)
rig.savePose('start')
const result = rig.moveTo('index_tip', [145, 100], {
  stopAt: 'index_1', iterations: 80, tolerance: 0.5
})
console.log(result, rig.bone('index_tip').end)
const saved = JSON.stringify(rig.exportPose())
rig.restorePose('start')
rig.importPose(JSON.parse(saved))
```

在浏览器里也可用 `new Skeleton().load(await response.json())` 载入已获取的配置。引擎不发网络请求。

## 自定义骨骼

```json
{
  "id": "linkage-v1",
  "origin": [0, 0],
  "bones": [
    {"id":"base", "length":100, "angle":0, "min":-90, "max":90},
    {"id":"tip", "parent":"base", "length":60, "angle":30, "min":0, "max":140}
  ]
}
```

- 每根骨骼有唯一 ID 和大于零的长度。只允许一个根节点，父子顺序任意。加载时检查重复 ID、缺失的父节点、环、非法数值和关节范围。
- 原点默认为 `[0, 0]`，子骨骼起点连接父骨骼末端。长度、目标位置和误差使用相同单位。示例页面中 X 向右，Y 向下，0° 指向右侧，正角度顺时针。
- `angle` 相对于父骨骼，默认 0°。局部角度默认范围为 −180° 到 180°。设为 `min = max = angle` 可固定该角度。
- 姿势只保存模型 ID 和各骨骼局部角度。改变骨长或拓扑时应更新模型 ID，避免复用不兼容的快照。

| 方法 | 作用 |
| --- | --- |
| `load(rig)` | 替换骨骼并清空内存快照，配置错误时保留原状态 |
| `ids` / `bone(id)` | 获取骨骼列表或单根骨骼的状态副本，包含 start、end、angle、world |
| `rotate(id, delta)` / `setAngle(id, angle)` | 增量旋转或设置局部角度，自动限位并更新下游坐标 |
| `moveTo(id, [x, y], options)` | 用 CCD 迭代求解末端位置。stopAt 指定参与求解的最上游关节，包含该关节 |
| `savePose(name)` / `restorePose(name)` | 按名称存取内存快照 |
| `exportPose()` / `importPose(pose)` | 导出或完整校验后应用姿势。非法姿势不会部分生效 |
| `reset()` | 恢复配置中的初始角度，保留已存快照 |

## 能力边界与测试

`moveTo` 默认最多迭代 40 次，容差 0.1。返回 `{ reached, error, iterations }`。CCD 是近似算法，受限位、初始姿势和迭代次数影响。未达到容差时保留搜索到的最小误差姿势，调用方应检查 `reached`。多个末端共享上游骨骼时，调整一个末端可能移动另一个。

本版仅支持二维树形骨架和单目标 IK。手部、腿部示例为平面运动示意，不模拟真实人体解剖。尚未包含三维旋转、网格蒙皮、碰撞或动作重定向。

`npm test` 检查核心与演示的 TypeScript 类型、构建产物，并运行 Node 测试。用例包括直链回折、单向关节、角度边界、不可达目标、三种模型的骨长保持和姿势往返。
