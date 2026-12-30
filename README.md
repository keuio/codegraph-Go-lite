# codegraph-Go-lite

[CodeGraph](https://github.com/colbymchenry/codegraph) 的精简专用 fork：**只索引 Go + JavaScript/JSX**，删掉用不到的语言、原生内核和外围功能，保留 CLI 查询命令与 MCP server。

- 上游：`colbymchenry/codegraph`（MIT License，原始版权声明见 [LICENSE](LICENSE)）
- 本仓库与上游**不再同步**；`--version` 的 `1.6.7` 是上游 package.json 的版本号，不代表代码状态。
- 在 `main + PR #3828 + #3842 文案` 基础上裁剪：`EXTRACTION_VERSION=31`。

## 和上游的区别

| 项目 | 上游 | 本 fork |
|---|---|---|
| 索引语言 | 29 种 | 仅 `.go` / `.js` / `.mjs` / `.cjs` / `.xsjs` / `.xsjslib` / `.jsx` |
| wasm 语法文件 | 29 个 / 65.9MB | 2 个 / 0.6MB（JSX 复用 javascript 语法对象） |
| 原生 Rust 内核 | 有 | 调用路径已移除（`lib/kernel` 不打包） |
| installer / ui-server / upgrade / telemetry | 有 | 全部删除（无遥测上报、无更新检查） |
| CLI 子命令 | 26 个 | `index` `sync` `status` `query` `explore` `node` `files` `callers` `callees` `impact` `version` + MCP `serve --mcp` |
| 构建产物 | 含 `.d.ts` / `.map` | 只输出 `.js` + `schema.sql` + 2 个 wasm |
| 已安装体积 | ~349MB | ~110MB（含 89.6MB 捆绑 `node.exe`） |

已修复/保留的上游补丁：

- **PR #3828**：一行多名的 `const`/`var` 全部建节点；包级常量/变量被当值使用时连 `references` 边。
- **#3842 文案**：`explore` 的 "Not in the index" 不再声称文件里没有，改为说明索引只覆盖声明。

`init` 命令已移除：对未初始化目录执行 `codegraph index <path>` 会自动创建 `.codegraph/` 并初始化后重建索引。

## 构建

```bash
npx tsc
mkdir -p dist/db dist/extraction/wasm
cp src/db/schema.sql dist/db/
cp src/extraction/wasm/*.wasm dist/extraction/wasm/
```

产物 `dist/` 放到已安装 `@colbymchenry/codegraph-win32-x64/lib/dist` 即可运行（保留上游捆绑的 `node.exe` 与 `lib/node_modules`，删掉 `lib/kernel`、`lib/node_modules/tree-sitter-wasms` 等无用文件）。

## License

MIT — 见 [LICENSE](LICENSE)。原始版权归 Colby Mchenry 及上游贡献者所有。