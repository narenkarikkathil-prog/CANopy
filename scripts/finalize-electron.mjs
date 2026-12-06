import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join(process.cwd(), 'dist-electron');

writeFileSync(join(outDir, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2));

for (const base of ['main', 'preload']) {
  const jsPath = join(outDir, `${base}.js`);
  const cjsPath = join(outDir, `${base}.cjs`);
  if (existsSync(jsPath)) {
    renameSync(jsPath, cjsPath);
  }
}
