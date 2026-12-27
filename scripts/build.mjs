import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync as mkdir,
  readdirSync,
  copyFileSync,
  existsSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const pdf = dirname(require.resolve('pdfjs-dist/package.json'));
const files = {};
const types = {
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  txt: 'text/plain',
  svg: 'image/svg+xml',
};
for (const f of readdirSync('web')) {
  const ext = f.split('.').pop();
  if (types[ext]) files['/' + f] = [types[ext] + '; charset=utf-8', read('web/' + f, 'utf8')];
}
for (const base of ['pdf.min.mjs', 'pdf.worker.min.mjs'])
  files['/' + base] = [types.mjs, read(join(pdf, 'build', base), 'utf8')];
files['/pdf-license.txt'] = ['text/plain', read(join(pdf, 'LICENSE'), 'utf8')];
// Inline our dependency-free shared search rules into a single Worker ES module.
const rules = read('web/engine.js', 'utf8').replace(/^export /gm, '');
const template = read('worker/index.js', 'utf8').replace(
  /import\s*\{([^}]+)\}\s*from '\.\.\/web\/engine\.js';/,
  (_, names) => 'const {' + names + '}=(()=>{' + rules + ';return {' + names + '}})();',
);
mkdir('dist/server', { recursive: true });
mkdir('dist/.openai', { recursive: true });
write(
  'dist/server/index.js',
  template.replace('/* STATIC_ASSETS */ {}', () => JSON.stringify(files)),
);
if (existsSync('.openai/hosting.json'))
  copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json');
else write('dist/.openai/hosting.json', '{}');
console.log('Built ' + Object.keys(files).length + ' assets.');
