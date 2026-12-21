import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { verifyPublicData } from './scripts/verify-public-data.ts'

export default defineConfig({
  plugins: [vue(), {
    name: 'protect-private-game-files',
    configResolved(config) {
      if (config.publicDir) verifyPublicData(config.publicDir)
    }
  }, {
    name: 'emit-asset-manifest',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter(fileName => /\.(?:js|css)$/.test(fileName))
        .sort()
      const build = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 16)
      const htmlAsset = bundle['index.html']
      if (!htmlAsset || htmlAsset.type !== 'asset') {
        throw new Error('Could not find index.html asset to tag with app-shell-build')
      }
      const html = typeof htmlAsset.source === 'string'
        ? htmlAsset.source
        : Buffer.from(htmlAsset.source).toString('utf8')
      if (!/<\/head>/i.test(html)) {
        throw new Error('Could not find </head> in index.html to inject app-shell-build')
      }
      htmlAsset.source = html.replace(/<\/head>/i, `  <meta name="app-shell-build" content="${build}">\n  </head>`)
      this.emitFile({
        type: 'asset',
        fileName: 'asset-manifest.json',
        source: `${JSON.stringify({ build, assets }, null, 2)}\n`,
      })
    }
  }],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.spec.ts', 'tests/integration/**/*.spec.ts']
  }
})
