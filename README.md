<p align="center">
  <img src="assets/icon.png" width="112" alt="湖工商Hub Open 图标">
</p>

<h1 align="center">湖工商Hub Open (HUTBHub-Open)</h1>

<p align="center">
  面向湖南工商大学学生的纯净开源校园课表、效率工具与内置原生 AI 对话客户端（Expo / React Native + Jetpack Compose + Android 原生 AGSL 液态玻璃引擎）。纯本地存储、无广告、无内购、不含任何第三方商业平台私有协议或逆向脚本。
</p>

<p align="center">
  <a href="#-下载与安装"><img src="https://img.shields.io/badge/Version-v1.2.0-1E6BFF" alt="Version v1.2.0"></a>
  <a href="#-下载与安装"><img src="https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white" alt="Android 8.0+"></a>
  <a href="#-开发与构建"><img src="https://img.shields.io/badge/Expo-SDK%2056-000020?logo=expo&logoColor=white" alt="Expo SDK 56"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPLv3"></a>
</p>

> **非学校官方应用**：本项目为学生个人学习交流的纯净开源项目，衍生自 [JUWPHub](https://github.com/Inonvation/JUWPHub)（GPL-3.0）并内置集成了开源 AI 客户端 [Agora](https://github.com/newo-ether/Agora)（GPL-3.0），与湖南工商大学及任何第三方商业平台均无官方隶属、授权或合作关系。
>
> **🤖 构建说明**：本项目由 **Gemini Neon + Gemini Carbon + DeepSeek V4.1** 联合构建完成，作者仅负责 Prompt 优化等职责。

## ✨ 核心特性

- **内置原生多模型 AI 对话（HUTB AI）** — 底部导航栏与侧边栏一键直达内置的原生 Jetpack Compose AI 对话模块（基于开源项目 [newo-ether/Agora](https://github.com/newo-ether/Agora) GPL-3.0，自带多服务商 BYOK 配置、深度思考、Markdown/LaTeX 数学公式渲染、树状分支对话、联网搜索、本地记忆与首次引导发条机器人交互动效，顶栏支持一键返回主应用）
- **独立「设置」中心 + 三套界面风格 + 四模式主题配色** — 侧边栏独立「设置」页集中收纳全部偏好；支持「原版简约」「液态玻璃（仿 iOS 26 光学凸透镜折射与水滴滑块）」「轻盈灵动（斯涅尔光学折射与清爽分组卡片）」；主题配色支持 **8 套精选色盘 / 24h 自动轮换 / HSL & HEX 自定义取色 / 免权限跟随桌面壁纸（Material You / WallpaperColors）动态取色**，并支持全局玻璃通透度与磨砂度实时调节
- **450ms 极速双向圆形明暗切换 & 100% 原生 120fps 立体弹簧课程详情弹层** — 明暗切换支持 120fps 太阳↔新月同频形变与比例羽化光圈；课表点按直接调起纯原生 Android `CourseDetailOverlay`（欠阻尼物理弹簧绽放 + 3D 柔光阴影与课程色淡晕 + 错峰微视差 + 跟手微缩下滑关闭与全面屏侧滑返回拦截）
- **莫兰迪周课表、按周自定义配色与可撤销调课/停课** — 16 色经典 + 8 色柔彩莫兰迪课块与自定义 HEX/HSL 调色器（支持单周覆盖或全部周次应用，重导教务自动保留自定义配色与自定义课）；支持直达选周、跨周「回到今天」、长按/「管理」编辑调课与停课（全链路二次确认 + 随时一键撤销），按学期持久化导入状态
- **单手交互打磨、校园搜索与「课间邮局」彩蛋** — 今日课程整行可点、实时上课/下课倒计时与进度条；校园生活页支持本地快速搜索；再次点按当前底栏 Tab 回到顶部；全面适配系统「减弱动态效果」；长按或连续三次点按首页徽章可拆开「课间邮局」校园来信明信片（带随时间走动钟楼表盘、落印邮戳与可点按折返纸船）
- **南北校区 12 节官方作息表与动态滚动校历** — 内置南/北校区 × 夏季（5 月 1 日起）/ 冬季（10 月 1 日起）作息表并自动随日期切换，支持自定义节次与多学年滚动校历
- **纯本地 WebView 教务课表导入（带实时进度弹窗）** — 内置浏览器由用户本人手工登录学校官网，自动弹出 120fps 实时进度条弹窗（可随时折叠查看网页），仅在本地解析当前页面 DOM 写入 SQLite（不上传任何凭证或个人数据）
- **桌面动态课表小组件** — 自适应深浅色桌面小组件（2×2 / 4×2 / 4×4），按课程结束节点自动移除已上完课程，无课时显示友好提示
- **取快递快捷跳转与纯本地短信取件码** — 仅通过系统 URL Scheme / Intent 拉起已安装的官方 App（支持自定义与固定到桌面、菜鸟多单号粘贴清洗跳转），并提供纯离线本机短信取件码提取（仅在用户主动授权扫描时本地解析、过滤验证码、零网络请求）
- **纯本地百宝箱** — 原生 Android 渲染引擎，支持旋转平铺文字水印与多图等宽竖拼长图，免上传直接保存相册或分享

## 📥 下载与安装

- **国内高速下载源（蒲公英）**：[https://www.pgyer.com/hugongshanghubopen](https://www.pgyer.com/hugongshanghubopen)
- **GitHub Releases**：在本仓库的 [Releases](https://github.com/yangtze17/HUTBHub-Open/releases) 中下载独立安装包（`HUTBHub-Open-v1.2.0-arm64.apk`，Android 8.0 及以上可用，独立包名 `com.meoo.hutbhub.open`）。
- 或按下方说明自行编译。

## 🔒 数据、隐私与合规说明

- **100% 纯本地存储**：所有课表、考试安排、作息设置、AI 会话记录与 API Key、图片处理缓存与本地短信取件码均仅存放在当前设备本地，不向任何开发者自建服务器上传数据。
- **零商业私有接口**：本开源仓库严格不包含任何第三方水控、洗衣或电商平台的私有协议、签名密钥、风控脚本或闭源资源。
- **首次启动声明**：首次打开应用会展示完整免责声明，需阅读同意后进入主界面。

## 🛠 开发与构建

环境要求：Node.js 22+、pnpm、JDK 17、Android SDK 36、NDK 27。

```bash
pnpm install                                    # 安装依赖
pnpm test                                       # 运行全部离线单元测试、合规扫描与 TypeScript 校验
pnpm exec expo prebuild --platform android      # 生成原生 android/ 工程（自动接入 native-android/ 与 agora-embedded/）
cd android && ./gradlew :app:assembleRelease    # 编译 Release APK
```

### 适配其他高校

如需面向其他强智教务高校做定制，重点修改 [src/config/school.ts](src/config/school.ts)（学校名称、域名、校区作息表、校历锚点与公开链接）与 [src/config/jw.ts](src/config/jw.ts)（教务 DOM 提取规则）即可。

## 🙏 参考与致谢

- **[Inonvation/JUWPHub](https://github.com/Inonvation/JUWPHub)**（GPL-3.0）— 整体校园 Hub 架构理念、强智教务课表 DOM 提取口径、课表调课/撤销交互、桌面小组件与百宝箱设计参考
- **[newo-ether/Agora](https://github.com/newo-ether/Agora)**（GPL-3.0）— 内置原生 Jetpack Compose 多模型 AI 对话引擎与本地知识/公式渲染核心源码来源
- **[TelegramMessenger/Telegram-Android](https://github.com/TelegramMessenger/Telegram-Android)** — 感谢其开源代码为本项目的丝滑极速响应、120fps 原生弹层动效、双向圆形明暗主题切换与轻盈灵动 UI 视觉提供了重要参考
- **[Glasmio](https://github.com/M4rc0sx/Glasmio)** & **[Kyant0/backdrop](https://github.com/Kyant0/backdrop)** — Android 实时液态玻璃光学折射与纯净 Bento 画布视觉灵感参考
- **腾讯 WorkBuddy** — 感谢提供的免费积分支持
- **阿里云** — 感谢提供的免费额度支持
- **Google** — 感谢提供的模型与开发工具支持

## 📄 License

本项目基于 **[GPL-3.0](LICENSE)** 协议开源发布。你可以自由学习、修改和分发；分发修改版或衍生作品时请同样遵循 GPL-3.0 协议并保留原始版权与致谢声明。
