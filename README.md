# 字母歌音准练习室

一个纯前端的信号与系统课程项目。听字母歌 A–G、H–P 两句的旋律示范，然后跟唱，实时查看自己的音高曲线和偏差。麦克风音频只在浏览器内处理。

## 本地预览

在仓库根目录运行 `python -m http.server 8000 --directory public`，用浏览器打开 `http://localhost:8000`。点“开始跟唱”并允许麦克风访问。可以在练习前切换到低八度。

## 信号处理

- Web Audio API 读取音频帧，计算时域周期性和频谱。
- 通过 YIN 差函数估计基频，再利用谐波附近的谱峰细化频率估计。
- 以 `1200 × log2(实测频率 / 目标频率)` 计算音分偏差。±25 音分以内显示“音准合适”。

## Cloudflare Pages

生产分支为 `main`，静态文件全部在 `public/`。使用 Git 集成时选择本仓库，框架选 None，构建命令留空，构建输出目录填 `public`。使用 Wrangler 直接发布时，从仓库根目录运行 `npx wrangler pages deploy public --project-name <Pages项目名> --branch main`。
