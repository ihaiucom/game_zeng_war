import fs from 'node:fs'
import { build } from 'esbuild'
await build({
  entryPoints: ['web/app.jsx'],
  bundle: true,
  minify: true,
  outfile: 'dist/app.js',
  external: ['/landscape'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
})
fs.copyFileSync('web/index.html', 'dist/index.html')
// mdx-m3-viewer 5.12 uploads BC5 as LUMINANCE_ALPHA. Its stock shader
// reads .xy (both red). Read the second component from alpha instead.
const viewer = fs
  .readFileSync('node_modules/mdx-m3-viewer/dist/umd/viewer.min.js', 'utf8')
  .replace('texture2D(u_normalsMap, v_uv).xy', 'texture2D(u_normalsMap, v_uv).ra')
  .replace('sqrt(1.0 - dot(xy, xy))', 'sqrt(max(0.0,1.0 - dot(xy, xy)))')
  .replace('lambertFactor * aoFactor + 0.1', '(0.36 + 0.78 * lambertFactor) * (0.45 + 0.55 * aoFactor)')
fs.writeFileSync('dist/viewer.js', viewer)
