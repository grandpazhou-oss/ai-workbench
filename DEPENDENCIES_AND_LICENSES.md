# 依赖与许可证

v1.3.1 可靠性修复未引入运行时或测试新依赖。续接使用原生 IndexedDB / localStorage；业务 Excel 仍用既有内联实现。构建使用 Node.js，实测 v24.22.1；Chrome 157.0.8103.51 来自本机。

v1.3.0 延用 v1.2.0 的锁定版本。分析中心使用浏览器原生 API。新增分析导航图标由本轮内联绘制，独立于原 IconMCP 图标。

| 组件 | 版本 | 许可证 | 用途 |
|---|---|---|---|
| FullCalendar Standard | 7.1.4 | MIT | 月、按天的周与离线日历组件 |
| @fullcalendar/core | 7.1.4 | MIT | 上游发行包依赖的许可证参考 |
| @full-ui/headless-calendar | 7.1.4 | MIT | 上游发行包依赖的许可证参考 |
| preact | 10.29.8 | MIT | 上游发行包依赖的许可证参考 |
| temporal-polyfill | 1.0.7 | MIT | 上游发行包依赖的许可证参考 |
| temporal-spec | 1.0.1 | Apache-2.0 | 上游发行包依赖的许可证参考 |
| temporal-utils | 1.0.4 | MIT | 上游发行包依赖的许可证参考 |
| Playwright | 1.62.1 | Apache-2.0 | 仅测试 |

FullCalendar主发行包来自已固定SHA-512的npm归档。构建校验所有已选JS、CSS、中文资源及许可证的SHA-256，将组件和版权文字内联。完整清单及许可证原文在vendor/fullcalendar-7.1.4。未逐一从上游压缩代码中独立识别嵌入的传递依赖小版本，表中传递版本对应发行包依赖声明及随附核对文本。

使用现有内联IconMCP图标，来源沿用v1.1.1交付的SVG记录，完整授权条款尚未核验。应用自身沿用原有xlsx读写实现。测试依赖由tests/package-lock.json锁定，Chrome由本机提供。

[FullCalendar Standard 许可](https://fullcalendar.io/license)
