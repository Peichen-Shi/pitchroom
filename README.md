# Pitchroom 音准练习室

一个纯前端的信号与系统课程项目。听示范、跟唱或自由开麦，实时查看音高曲线、时域波形和幅度谱。麦克风音频只在浏览器内处理。[在线练习](https://pitchroom-abc.pages.dev)

| 曲目 | 练习内容 |
| --- | --- |
| 字母歌 | 默认 A–G、H–N，各句最后一个字母占两拍。也可切换到 H–P 版，L、M、N、O 各占半拍。两个音区均有本地合成的英文字母示范。 |
| 小星星 | 六句中文童谣，旋律图每两句自动翻页，保留整段的全局时间。 |
| 月亮代表我的心 | 主歌首句的教学片段，移至 C 大调，保留低音属音的弱起与附点节奏，使用合成旋律示范。词为孙仪，曲为翁清溪（汤尼）。 |

字母歌的两个分句可分别参考[教材歌曲分句](https://yyld.51jiaoxi.com/sanshang/njylb_danyuan05.html)和[传统字母歌谱](https://commons.wikimedia.org/wiki/File:Alphabet_song.png)。《月亮代表我的心》开头音程和时值依据[教材谱例，第 31 页](https://oss0-cdn.changxianggu.com/book/chapter/5_9787111577706.pdf)校对。

## 本地预览

在仓库根目录运行 `python -m http.server 8000 --directory public`，用浏览器打开 `http://localhost:8000`。点“开始跟唱”并允许麦克风访问。可以在练习前切换到低八度。

## 信号处理

- Web Audio API 读取音频帧，计算时域周期性和频谱。
- 通过 YIN 差函数估计基频，再利用谐波附近的谱峰细化频率估计。
- 以 `1200 × log2(实测频率 / 目标频率)` 计算音分偏差。±25 音分以内显示“音准合适”。
- 观察台分析实际示范音频或麦克风信号。波形显示分析窗末端最多 24 ms，频谱显示 0–3 kHz，标线是实测基频及其整数倍的位置。可切换 2048、4096、8192 点 FFT，比较频点间隔和窗长。冻结操作保留图像和读数，跟唱继续运行。

## Cloudflare Pages

生产分支为 `main`，静态文件全部在 `public/`。此站使用直接部署。从仓库根目录运行 `npx wrangler pages deploy public --project-name pitchroom-abc --branch main`。
