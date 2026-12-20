# 一曲

一个只做纯音乐的网页：选心情、选节奏，点一下「生成并播放」。页面顶部另有「自己作曲 · 实验」：每件乐器一条音高曲线，共 27 种可选，可无限添加并重复添加同一件乐器，点「随机画线」可一键重画所有线。乐器选择是页面内嵌的面板。

旋律以六首完整手写作品的四小节乐句为基础。每首新歌选择主题、调性、配器和六段结构（陈述、回答、再现、过门、高潮、尾声），不会随机打散旋律音。伴奏只使用当前和弦的和弦音，尾声回到主音。音色来自 FluidR3_GM 与回声工坊合成器，均为 MIT 许可。

## 本地开发

```bash
python3 -m http.server 8000
# http://localhost:8000
npm install
npm test
```

## 部署

```bash
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npm run deploy
```

静态文件部署到 Cloudflare Workers Assets，自定义域名为 music.lyrnox.com。页面不依赖账号、后端接口、外部字体或音频服务。

- `blocks/themes.js`：完整乐句与和弦。
- `blocks/composer.js`：主题选择、调性、配器、段落结构。
- `blocks/player.js`：Web Audio 播放、暂停、进度、WAV 混音。
- `blocks/app.js`：页面交互。
- `deploy/`：Cloudflare 部署配置与入口脚本。
