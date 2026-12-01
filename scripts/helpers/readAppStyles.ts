import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/** 按入口中的导入顺序读取应用样式，供样式契约测试使用。 */
export function readAppStyles(file = resolve('src/index.css')): string {
  const css = readFileSync(file, 'utf8')
  return css.replace(
    /@import\s+['"](\.\.?\/[^'"]+)['"];\s*/g,
    (_, relativePath: string) => readAppStyles(resolve(dirname(file), relativePath)),
  )
}

/**
 * 读取应用实际会加载的全部样式：首屏静态链 + `App.tsx` 里随屏懒加载的 CSS。
 *
 * 阅读器与播放器样式改成动态导入后不再出现在 `index.css` 的静态链上，
 * 只用 `readAppStyles()` 会读到不完整的样式集合，导致契约断言误报。
 */
export function readAllAppStyles(appFile = resolve('src/App.tsx')): string {
  const appSource = readFileSync(appFile, 'utf8')
  const lazyCss = [...appSource.matchAll(/import\(\s*['"](\.{1,2}\/styles\/[^'"]+\.css)['"]\s*\)/g)]
    .map((match) => resolve(dirname(appFile), match[1]))
  return [readAppStyles(), ...lazyCss.map((file) => readAppStyles(file))].join('\n')
}
