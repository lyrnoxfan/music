// A tiny entry script in front of the static assets:
// - the home page is served directly instead of bouncing between "/" and "/index.html";
// - an unknown address gets a plain 404 page.
const NOT_FOUND = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面不存在 · 画一首歌</title><body style="font:16px/1.7 system-ui;margin:8vh auto;max-width:34em;padding:0 20px;color:#1f2a37"><h1>这个页面不存在。</h1><p><a href="/" style="color:#e4572e">回到画一首歌</a></p></body></html>';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/index.html') {
      url.pathname = '/index.html';
      request = new Request(url, request);
    }
    const missing = () => new Response(NOT_FOUND, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    try { const response = await env.ASSETS.fetch(request); return response.status === 404 ? missing() : response; }
    catch (error) { return missing(); }
  },
};
