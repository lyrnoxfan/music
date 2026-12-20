# 一曲 · 此刻的纯音乐

**music.lyrnox.com** — 一个只做纯音乐的网页，所有声音在浏览器里实时合成，不上传、不登录、没有广告。

![听一首](docs/screenshot-demo.png)

![自己作曲](docs/screenshot-compose.png)

## 两种玩法

### 听一首

选一个**心情**（晴日、雨后、星夜、浮光、慢板）和**节奏**（轻柔、摇摆、跃动），点「生成并播放」。

每首曲子由六段**完整手写的四小节乐句**组成：陈述、回答、再现、过门、高潮、尾声；
随机只决定主题、调性、配器与结构，不会把旋律打散重拼。伴奏音全部取自当前和弦，
尾声落回主音。可以暂停、拖进度、下载 WAV，或把这首曲子的曲谱（主题和配器）存为 JSON。

### 自己作曲

每件乐器一条独立的音高曲线：上下拖动改音高，拖到最底部是留白。
- 采样库里的 81 种乐器全部可选（旋律 31 · 和声 25 · 低音 9 · 打击 16），点乐器名在页面内的面板里更换。
- 乐器可以无限添加、也可以重复添加同一件；重复时卡片上会标「第 N 件」。
- 「随机画线」一次重画所有线，也可以点卡片上的 🎲 只重画一条。
- 音高吸附在五声音阶上，怎么画都合得来。**没有小节、没有格子**：一条平滑的线循环播放，拖「长度」滑杆可自由设置（4–1024 格）；拖得快时中间不会漏格。
- 「同音重弹」开关：关（默认）时相邻同音合成一个长音；开时每格都重新发音。
- 有「重置」回到初始两件乐器；刷新会留在「自己作曲」这一页。

## 开发

```bash
python3 -m http.server 8000      # 本地预览 http://localhost:8000
npm install                      # 测试与部署工具
npm test                         # 16 项单元 / 流程测试
npm run build:samples            # 重新生成采样库（需要 numpy）
npm run deploy                   # 部署到 Cloudflare Workers（需 CLOUDFLARE_API_TOKEN、CLOUDFLARE_ACCOUNT_ID）
```

### 项目结构

```
index.html            页面（与 meta / favicon）
blocks/themes.js       六首手写的四小节乐句与和弦（源自回声工坊）
blocks/composer.js     主题 / 调性 / 配器 / 六段结构
blocks/player.js       采样加载、Web Audio 播放、进度、WAV 混音
blocks/lab.js          自己作曲：音阶、随机线、乐器表、合奏调度
blocks/lab-ui.js       自己作曲界面：曲线画布、乐器面板
blocks/app.js          听一首界面
blocks/style.css       样式（浅色纸感主题）
samples/               316 个采样（FluidR3_GM 与回声工坊合成器）与 manifest.js
tools/                 采样生成、部署脚本
deploy/                Cloudflare Worker（静态资源 + 入口脚本，404 页）
tests/                 composer / interface / lab 测试
```

## 许可与致谢

- 代码与页面以 MIT 许可提供，见 `LICENSE`。
- 音色采样：FluidR3_GM（Frank Wen，MIT 许可，见 `samples/LICENSE-FluidR3.txt`）
  与回声工坊合成器（MIT 许可，见 `samples/LICENSE-ECHO.txt`）。
