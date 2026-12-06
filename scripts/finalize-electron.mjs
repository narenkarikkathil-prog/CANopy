import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join(process.cwd(), 'dist-electron');

writeFileSync(join(outDir, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2));

for (const rel of [join('main', 'index'), join('preload', 'index')]) {
  const jsPath = join(outDir, `${rel}.js`);
  const cjsPath = join(outDir, `${rel}.cjs`);
  if (existsSync(jsPath)) {
    renameSync(jsPath, cjsPath);
  }
}
