import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const srcDir = join(process.cwd(), 'src', 'web');
const outDir = join(process.cwd(), 'dist', 'public');

await mkdir(outDir, { recursive: true });

for (const file of ['index.html', 'styles.css', 'favicon.svg']) {
  await copyFile(join(srcDir, file), join(outDir, file));
}

console.log('copied static web assets to dist/public');
