# AI 推进工作台 v1.3.1

离线单文件工作台，包含项目与需求台账、推进日历、Excel 导入及写回、完整 JSON 备份和本机续接。通用入口从空白数据启动，内置示例仅供演练。

- [通用 HTML](AI推进管理工作台_v1.3.1_20261113.html)
- [正式空白 Excel 模板](AI推进工作台_正式空白模板_v1.2.0_20261112.xlsx)
- [变更记录](CHANGELOG.md)
- [依赖与许可证](DEPENDENCIES_AND_LICENSES.md)

## 构建与验收

使用 Node.js 在仓库目录运行 `node source/build.mjs`，生成同名通用 HTML。构建使用已纳入仓库的依赖，无需联网。可选的 `source/build-personal.mjs` 接受本机完整备份路径；生成的个人入口内嵌数据，应留在本地。

`tests/v131-calendar.cjs` 使用 Playwright 和合成数据验证日历部门归属。安装 `tests/package-lock.json` 锁定的依赖后，指定 `CHROME_PATH` 或 `AIWB_BROWSER_CHANNEL=chrome` 并运行 `node tests/v131-calendar.cjs`。测试产物默认写入本地 `evidence/`。

本快照对应 v1.3.1 修复候选版。此前日常 Chrome 已验证实际 Excel 写回及两种取消。外部修改冲突提示在日常配置仍待核实，完整 JSON 恢复和退出整个 Chrome 后的续接已在隔离配置验证，日常配置仍待验收。
