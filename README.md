# Pitchroom 音准练习室

一个纯前端的信号与系统课程项目。听示范、跟唱或自由开麦，实时查看音高曲线、时域波形和幅度谱。麦克风音频只在浏览器内处理。[在线练习](https://pitchroom-abc.pages.dev)

| 曲目 | 练习内容 |
| --- | --- |
| 小星星 | 六句中文童谣，旋律图每两句自动翻页，保留整段的全局时间。 |
| 月亮代表我的心 | 主歌首句的教学片段，移至 C 大调，保留低音属音的弱起与附点节奏。词为孙仪，曲为翁清溪（汤尼）。 |

两首示范都先播放两声提示，再由同一音频时钟调度首音和后续乐句。《月亮代表我的心》的“你”在下一强拍前半拍进入，开头音程和时值依据[教材谱例，第 31 页](https://oss0-cdn.changxianggu.com/book/chapter/5_9787111577706.pdf)校对。

两首练习的标准和低八度示范均为采样钢琴。Alexander Holm 的 Salamander Grand Piano 单音采样由浏览器按谱移调、调整起音和释音。[采样来源](https://github.com/Tonejs/audio/tree/master/salamander) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

[听歌模式](https://pitchroom-abc.pages.dev/#listen) 收录吴青峰《水仙花之死》和苏打绿《无与伦比的美丽》。两首均为获准公开播放的完整录音，从用户提供的 FLAC 编码为 256 kbps 立体声 MP3。可暂停、拖动比较不同段落，无需麦克风。

## 本地预览

在仓库根目录运行 `python -m http.server 8000 --directory public`，用浏览器打开 `http://localhost:8000`。点“开始跟唱”并允许麦克风访问。可以在练习前切换到低八度。

## 信号处理

- Web Audio API 读取音频帧，计算时域周期性和频谱。
- 点阵音柱按梅尔刻度分组，覆盖约 0–16 kHz。每列显示频带内最强频点的幅度，顶部亮点显示近期峰值。听歌时从正在播放的同一个媒体源分出左右声道，分别计算 FFT，在线性功率域取平均后转换为分贝。时域波形显示左右声道的混合信号。
- 通过 YIN 差函数估计基频，再利用谐波附近的谱峰细化频率估计。
- 以 `1200 × log2(实测频率 / 目标频率)` 计算音分偏差。±25 音分以内显示“音准合适”。
- 观察台分析实际示范音频或麦克风信号。波形显示分析窗末端最多 24 ms，频谱显示 0–3 kHz，标线是实测基频及其整数倍的位置。可切换 2048、4096、8192 点 FFT，比较频点间隔和窗长。冻结操作保留图像和读数，跟唱继续运行。

## Cloudflare Pages

生产分支为 `main`，静态文件全部在 `public/`。此站使用直接部署。从仓库根目录运行 `npx wrangler pages deploy public --project-name pitchroom-abc --branch main`。
