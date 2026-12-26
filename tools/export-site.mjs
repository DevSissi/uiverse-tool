import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../docs/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const read = path => readFileSync(new URL(path, source), 'utf8');

// 运行 node tools/export-site.mjs，将 Pages 首页和本地资源打包成可单独打开的 HTML。
const scripts = [];
const page = read('index.html')
  .replaceAll(/\.\/assets\/[\w-]+\.svg/g, path =>
    'data:image/svg+xml;base64,' + Buffer.from(read(path)).toString('base64'))
  .replace(/<link rel="stylesheet" href="(.+?)">/g, (_, path) =>
    '<style>\n' + read(path) + '</style>')
  .replace(/  <script src="(.+?)" defer><\/script>\r?\n/g, (_, path) => {
    scripts.push(read(path));
    return '';
  })
  // 内联脚本不支持 defer，按原顺序放到文档末尾。
  .replace('</body>', () => scripts.map(js => '<script>\n' + js + '</script>\n').join('') + '</body>');

mkdirSync(output, { recursive: true });
writeFileSync(new URL('uivs-preview.html', output), page);
