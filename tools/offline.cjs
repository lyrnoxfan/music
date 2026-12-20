// Single-file edition: every script, style and sample inside one HTML document.
//     node tools/offline.cjs dist/echo-blocks.html
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f));
const out = process.argv[2];
if (!out) { console.error('用法：node tools/offline.cjs 输出.html'); process.exit(1); }
const manifest = JSON.parse(read('samples/manifest.json'));
const bank = manifest.files.map(f => `<script type="application/octet-stream" id="s-${f.id}">${read('samples/' + f.id + '.wav').toString('base64')}</script>\n`).join('');
let html = read('index.html').toString();
html = html.replace('<link rel="stylesheet" href="./blocks/style.css">', () => '<style>' + read('blocks/style.css') + '</style>');
html = html.replace(/<script src="\.\/(blocks\/[\w-]+\.js)"><\/script>/g, (_, f) => '<script>' + read(f) + '</script>');
if (!html.includes('<!--SAMPLE_BANK-->')) throw Error('index.html 缺少采样占位');
html = html.replace('<!--SAMPLE_BANK-->', () => bank + '\n<!-- Sample recipes: Echo Workshop, MIT License, see samples/LICENSE-ECHO.txt -->\n');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${out}: ${(Buffer.byteLength(html) / 1048576).toFixed(1)} MiB，${manifest.files.length} 个采样`);
