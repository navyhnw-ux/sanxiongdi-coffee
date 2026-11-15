# 自托管字体（OFL）

本目录字体均以 **SIL Open Font License (OFL)** 授权，允许本地自托管。
构建与运行 **不依赖** Google Fonts CDN，便于国内访问。

| 字体 | 用途 | 来源 | 许可文件 |
|------|------|------|----------|
| Urbanist | 页面大标题（细字重） | [fontsource/urbanist](https://www.npmjs.com/package/@fontsource/urbanist) | `urbanist/OFL.txt` |
| IBM Plex Sans | 正文 / 标题 / 数字（latin） | [fontsource/ibm-plex-sans](https://www.npmjs.com/package/@fontsource/ibm-plex-sans) | `ibm-plex-sans/OFL.txt` |
| IBM Plex Mono | 等宽编号、关键数字 | [fontsource/ibm-plex-mono](https://www.npmjs.com/package/@fontsource/ibm-plex-mono) | `ibm-plex-mono/OFL.txt` |

中文回退：系统字体栈 `PingFang SC` / `Microsoft YaHei` / `Noto Sans SC`（本机已装时），不单独打包 CJK 字库以控制体积。
