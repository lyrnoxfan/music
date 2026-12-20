// Publish the site to Cloudflare as static assets of the worker that owns its domain.
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist', 'site');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'blocks'), { recursive: true }); fs.mkdirSync(path.join(out, 'samples'), { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(out, 'index.html'));
for (const f of fs.readdirSync(path.join(root, 'blocks'))) fs.copyFileSync(path.join(root, 'blocks', f), path.join(out, 'blocks', f));
for (const f of fs.readdirSync(path.join(root, 'samples'))) if (f.endsWith('.wav') || f === 'manifest.js') fs.copyFileSync(path.join(root, 'samples', f), path.join(out, 'samples', f));
const count = fs.readdirSync(path.join(out, 'samples')).length, size = fs.readdirSync(out, { recursive: true }).reduce((n, f) => { try { return n + fs.statSync(path.join(out, f)).size; } catch { return n; } }, 0);
console.log(`站点已整理：${count} 个采样文件，共 ${(size / 1048576).toFixed(1)} MiB -> dist/site`);
if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) { console.error('缺少 CLOUDFLARE_API_TOKEN 或 CLOUDFLARE_ACCOUNT_ID，未部署。'); process.exit(1); }
execFileSync(process.execPath, [path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'deploy'], { cwd: path.join(root, 'deploy'), stdio: 'inherit' });
