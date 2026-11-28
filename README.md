<div align="center">

# 回声工坊 · music

**把一段音乐变成你的 —— 单文件、离线、零依赖的网页音乐工坊**

[![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![NumPy](https://img.shields.io/badge/NumPy-2.4.2-013243?logo=numpy&logoColor=white)](https://numpy.org/)
[![Web Audio](https://img.shields.io/badge/Web%20Audio-API-ff6f00)](https://developer.mozilla.org/docs/Web/API/Web_Audio_API)
[![Single File](https://img.shields.io/badge/single--file-offline-2ea44f)](#)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/tests.yml)
[![License](https://img.shields.io/badge/license-MIT%20(Echo)-green)](#-许可--致谢)

在线体验：<https://music.lyrnox.com>

</div>

## 简介

回声工坊是一个用 Python 生成、最终交付为**单个自包含 HTML 文件**的网页音乐创作应用。先听六首原创的八小节小曲，再在八轨节奏格里删音、改音，或直接在琴键上即兴演奏。所有音色都由生成器在本地合成后 base64 内嵌进 HTML，作品不加载图片、外部字体、音频服务或任何网络资源，下载后双击即可打开。除主线作品外，本仓库还包含生成式单文件图鉴「万象折页」，以及用于分片流式托管超大 HTML 的 Cloudflare Worker。

## ✨ 功能特性

- **六首原创小曲**：每首都以不同的速度、调性、织体和留白写成，不是同一段旋律换名。
- **九种原创合成音色**：毡音钢琴、木片琴、玻璃钟、拨弦、圆低音、风琴六种乐音，外加底鼓、沙鼓、细镲三种鼓组。
- **八轨节奏格编辑**：删音、改音、逐格增减；支持力度、静音、轨道音量、速度与循环。
- **逐小节聆听**：可按小节试听，随时暂停 / 停止。
- **键盘与触屏演奏**：用电脑键盘或手机触屏直接弹奏。
- **工程操作**：撤销 / 恢复、清空当前小节、保存到本机、工程导入 / 导出。
- **导出 WAV**：一键导出 44.1kHz 立体声 WAV。
- **真·单文件离线**：样本内嵌、零外部请求；即使浏览器不支持 Web Audio，仍可查看与编辑乐谱、保存工程（只是不发声）。
- **稳健播放策略**：由明确的点击 / 触键启动声音；页面进入后台即停止；主音量留有裕量并经压缩器限制峰值。
- **可校验的构建**：每个样本按音高、音色、力度、声道独立合成，构建器校验样本互不重复，避免靠附加静音或复制内容虚增体积。

### 两档采样版本

| 版本 | 文件大小 | 样本数 | 采样率 | 音域 | 力度层 |
|---|---|---:|---|---|---:|
| `echo-sketch`（推荐手机先试） | 约 26.1 MiB | 219 | 24 kHz 单声道 | C2–B4 | 1 |
| `echo-studio`（更完整） | 约 277.1 MiB | 582 | 48 kHz 立体声 | C2–B5 | 2 |

两版都无需安装、可直接打开。较小的采样库首次解析更快，建议从 `echo-sketch` 开始。

## 🧱 技术栈 / 架构

- **生成期**：Python 3 + NumPy 2.4.2，纯代码合成 PCM（非录音）；逐音高 / 音色 / 力度 / 声道合成后以 base64 WAV 内嵌进单个 HTML。构建同时产出 `.manifest.json`，记录配置、样本数、原始 WAV 字节数与各样本 SHA-256。
- **运行期**：原生 HTML / CSS / JavaScript + Web Audio API，无框架、无网络请求。
- **测试与验收**：`unittest` 单元测试 + `verify_echo.py` 独立解码校验每个内嵌样本；Playwright 驱动 Chromium / Firefox 做桌面与移动视口的真实发声与导出测试，CI 中以 PulseAudio 空输出端提供真实 Web Audio 时钟。
- **持续集成**：GitHub Actions（见 `.github/workflows/tests.yml`）。
- **超大 HTML 托管**：Cloudflare Worker + Wrangler，按分片流式下发并尊重下游背压。

## 🧩 仓库中的其他作品

- **万象折页 · The Folded Atlas**（`gen/atlas.py`）：生成式单文件 HTML 图鉴，用确定性种子创作 8 种地貌、最多百万级的虚构岛屿档案与十二个月模拟气候；Canvas 程序化地形图、分页索引、按编号跳转与本地收藏，全程零外部请求、离线可用。
- **超大 HTML 构建**（`gen/build.py`）：将 GeoNames（CC BY 4.0）等真实数据集构建为分片 HTML（数据集需自备于 `data/`，不入库），再由 `worker/` 中的 Worker 流式托管。

## 🚀 快速开始 / 构建

生成需要 **Python 3** 与 **NumPy 2.4.2**（仅生成阶段需要，产物 HTML 无任何运行时依赖）。

```bash
python -m pip install numpy==2.4.2

# 生成两档作品
python gen/echo.py --out artifacts/echo-sketch.html --low 36 --high 71 --layers 1 --rate 24000 --mono
python gen/echo.py --out artifacts/echo-studio.html --low 36 --high 83 --layers 2 --rate 48000

# 独立校验每个内嵌 WAV 样本
python tests/verify_echo.py artifacts/echo-sketch.html
python tests/verify_echo.py artifacts/echo-studio.html

# 单元测试
python -m unittest discover -s tests -v
```

生成完成后，用现代浏览器直接打开 `artifacts/` 下的 HTML 即可，无需服务器。`artifacts/` 不入库，CI 会上传可下载的产物与证据。

可选的浏览器验收（需安装 Playwright 与浏览器；无声 Linux 服务器还需 PulseAudio 音频输出端）：

```bash
ECHO_HTML=artifacts/echo-sketch.html .venv/bin/python tests/browser_echo.py
ECHO_HTML=artifacts/echo-studio.html .venv/bin/python tests/browser_echo.py
.venv/bin/python tests/recovery_echo.py
```

> 实测说明：上述数据来自 Linux 上断网、以本地 `file://` 打开的 Chromium / Firefox（360px 移动视口带 CPU 节流、1440px 桌面）测试，**并非真机实测**。未在 Android / iOS、Safari 或旧 WebView 上验收，不能据桌面浏览器推断这些环境一定可用；277.1 MiB 版在受测移动视口中可用，但解析耗时与内存占用明显更高。

## 📂 目录结构

```
music/
├── gen/                 # 生成器与模板：echo.py / echo.html、atlas.py / atlas.html、build.py、ECHO-LICENSE.txt
├── tests/               # 单元测试、样本校验、Playwright 浏览器与规模测试
├── worker/              # Cloudflare Worker + Wrangler：分片流式托管超大 HTML
├── docs/                # 实测数据（如 expedition-measurement.json）
├── .github/workflows/   # CI（tests.yml）
├── README.md
└── .gitignore
```

## 📄 许可 / 致谢

- 回声工坊的六首示例乐曲、矢量插图与音色合成均为本项目原创，未从录音或第三方数据集复制内容。
- 代码与随构建输出的原创样本，按 [`gen/ECHO-LICENSE.txt`](gen/ECHO-LICENSE.txt) 中的 **MIT** 条款提供；该许可仅覆盖 `gen/echo.py`、`gen/echo.html`、`tests/*echo*.py`，以及由 `gen/echo.py` 生成的 HTML 中的原创界面、乐谱、矢量插画与合成样本，不改变仓库既有的其他文件或其它版本中的第三方素材的原有许可。
- `gen/build.py` 使用的 GeoNames 数据集遵循 Creative Commons Attribution 4.0（CC BY 4.0）许可，数据未随仓库分发。
