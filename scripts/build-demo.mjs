// Inline all resources for file:// use and offline mobile demos.
import { build } from 'vite'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

const [{ output }] = await build({
  configFile: false,
  build: {
    write: false, target: 'es2022',
    lib: { entry: 'demo/main.ts', formats: ['iife'], name: 'BoneKitDemo' }
  }
})
const code = output.find(item => item.type === 'chunk').code
const css = await readFile('demo/style.css', 'utf8')
const page = (await readFile('demo/index.html', 'utf8'))
  .replace('<link rel="stylesheet" href="./style.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="./main.ts"></script>', () => '<script>' + code + '</script>')
await mkdir('preview', {recursive: true})
await writeFile('preview/BoneKit.html', page)
