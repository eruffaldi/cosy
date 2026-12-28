/** Impacchetta in un solo HTML: codice in Base64 dentro un contenitore non eseguibile (SR-001). */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

async function bundle(): Promise<string> {
  const r = await build({ entryPoints: ['src/index.ts'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, logLevel: 'error' });
  const code = Buffer.from(r.outputFiles[0]!.contents).toString('base64');
  return readFileSync('src/index.html', 'utf8').replace('<!--PAYLOAD-->', () => `<script id="app-payload" type="text/plain">${code}</script>`);
}
if (process.argv.includes('--serve')) {
  createServer((_, res) => void bundle().then((h) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(h); }, (e) => { res.statusCode = 500; res.end(String(e)); })).listen(3000, () => console.log('http://localhost:3000'));
} else {
  mkdirSync('dist', { recursive: true });
  const html = await bundle(); writeFileSync('dist/controtempo.html', html);
  console.log(`dist/controtempo.html ${(html.length / 1024).toFixed(1)} kB`);
}
