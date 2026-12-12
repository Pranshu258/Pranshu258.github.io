import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

const ORT_ASSET_PATTERN = /^ort-wasm-simd-threaded(?:\.(?:asyncify|jsep|jspi))?\.(?:mjs|wasm)$/;

// Keep the ONNX Runtime JavaScript and WASM binaries on the same package version.
// Stale files copied into public/ can load with newer bundled JavaScript and
// cause opaque "no available backend" initialization failures.
function ortWasmPlugin() {
  const ORT_DIST = path.resolve('node_modules/onnxruntime-web/dist');
  const getRuntimeAssets = () =>
    fs.readdirSync(ORT_DIST).filter(filename => ORT_ASSET_PATTERN.test(filename));

  const copyRuntimeAssets = outDir => {
    const assets = getRuntimeAssets();
    if (assets.length === 0) {
      throw new Error('onnxruntime-web runtime assets were not found in node_modules');
    }

    for (const filename of assets) {
      fs.copyFileSync(
        path.join(ORT_DIST, filename),
        path.join(outDir, filename)
      );
    }
  };

  return {
    name: 'ort-wasm',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const filename = decodeURIComponent((req.url || '').split('?')[0].slice(1));
        if (ORT_ASSET_PATTERN.test(filename)) {
          const filePath = path.join(ORT_DIST, filename);
          if (fs.existsSync(filePath)) {
            res.setHeader(
              'Content-Type',
              filename.endsWith('.mjs') ? 'application/javascript' : 'application/wasm'
            );
            res.setHeader('Cache-Control', 'public, max-age=3600');
            fs.createReadStream(filePath).pipe(res);
            return;
          }
        }
        next();
      });
    },
    writeBundle(options) {
      const outDir = options.dir || 'build';
      copyRuntimeAssets(outDir);
    },
  };
}

export default defineConfig({
  plugins: [
    react({
      include: ['**/*.jsx', '**/*.js', '**/*.tsx', '**/*.ts']
    }),
    ortWasmPlugin(),
  ],
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  build: {
    outDir: 'build',
    emptyOutDir: true
  }
});
