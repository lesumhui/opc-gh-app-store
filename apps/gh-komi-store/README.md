# Komi Store · GitHub Releases 应用商店（外部应用）

- **应用 id**：`gh-komi-store`
- **适配器**：`external-app`（外部桌面 GUI 应用 → 只做内部「下载 / 启动」条目，不自动转换）
- **分类**：工具
- **上游**：[komi-store/komi-store](https://github.com/komi-store/komi-store)（原名 GitHub Store；Apache-2.0，★ 2.8 万+）
- **主页**：https://www.komistore.app
- **版本**：v1.9.4（2026-10-24 发布）

## 它是什么

Komi Store 是一个免费开源的跨平台（Android / Windows / macOS / Linux）应用商店客户端，用 Kotlin Multiplatform + Compose Multiplatform 编写：浏览、发现、一键安装并自动更新 GitHub、Codeberg、Forgejo / Gitea 等 forge 上发布的成品软件（Release 里的 exe / msi / dmg / AppImage / deb / apk 等），带下载镜像、合集、多语言。

## 为什么是 external-app

按 ghstore 规范：**桌面 GUI 软件不做自动转换**。Komi Store 是独立桌面/移动应用，不是可打包进 Studio / DSH 的 JS/TS 库或技能，因此只登记为内部「外部应用」下载/启动条目：

- 不打 tgz、不做静态体检 scan / 冒烟 smoke、不做 Ed25519 签名、没有 `qa.json`、`index.json` 里没有 `versionInfo` / `versions`；
- `tools` 固定为空数组，不注册网页路由；
- 在 Studio「GitHub 应用」中心里以「外部应用」标识出现：可登记、查看平台下载列表、打开下载页/主页、移除登记；删除只移除登记，不删除任何已下载文件。

## 下载地址（v1.9.4，来源 GitHub Releases）

| 平台 | 文件 | 大小 | 链接 |
|---|---|---|---|
| Windows | `Komi-Store-1.9.4.exe` | 196,463,616 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4.exe |
| Windows | `Komi-Store-1.9.4.msi` | 195,867,024 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4.msi |
| Windows（便携） | `Komi-Store-1.9.4-windows-portable.zip` | 195,780,071 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4-windows-portable.zip |
| macOS Intel | `Komi-Store-1.9.4-x64.dmg` | 210,382,846 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4-x64.dmg |
| macOS Apple Silicon | `Komi-Store-1.9.4-arm64.dmg` | 208,668,959 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4-arm64.dmg |
| Linux | `Komi-Store-x86_64.AppImage` | 192,317,944 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-x86_64.AppImage |
| Linux（Debian/Ubuntu） | `komi-store_1.9.4-1.9.4_amd64.deb` | 174,122,550 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/komi-store_1.9.4-1.9.4_amd64.deb |
| Android | `Komi-Store-1.9.4.apk` | 44,754,752 B | https://github.com/komi-store/komi-store/releases/download/v1.9.4/Komi-Store-1.9.4.apk |

最新版本查询：`https://api.github.com/repos/komi-store/komi-store/releases/latest`。

## 与我们的差异（一句话）

Komi Store 是「装别人的成品软件」的独立应用商店客户端；ghstore 是「把别人的开源库改造成 Studio / DSH 里可用的插件并运营分发」的转换与分发体系。这里把 Komi Store 自身登记成 `external-app` 外部应用条目，方便团队一键找到并下载它。

## 许可证

上游：Apache-2.0（Komi Store Foundation / Kurikomi Labs）。本条目只包含元数据，不包含任何上游二进制。
