// Builds the timeline frame. Run `npm run build` before `forge deploy`
// whenever something in static/timeline/src changes.
import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

const from = 'static/timeline/src';
const to = 'static/timeline/build';

await mkdir(to, { recursive: true });
await build({ entryPoints: [`${from}/main.js`], bundle: true, minify: true, format: 'iife', target: 'es2022', outfile: `${to}/main.js`, define: { 'process.env.NODE_ENV': '"production"' } });
await Promise.all(['index.html', 'main.css'].map((file) => copyFile(`${from}/${file}`, `${to}/${file}`)));
console.log(`Built ${to}`);
