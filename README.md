# notion-to-md

导出 Notion Workspace 所有页面为 Markdown 文件。

## 功能

- 🔍 搜索工作区所有可访问页面
- 📄 将每个页面转为 Markdown（含 front-matter 元信息）
- 📁 支持指定数据库导出
- 🛡️ 失败重试，详细的日志输出

## 支持的 Block 类型

paragraph, heading_1/2/3, bulleted_list_item, numbered_list_item, to_do, toggle, quote, callout, code, image, video, divider, table, embed, bookmark, link_to_page 等

## 使用方法

### 1. 创建 Notion Integration

- 打开 https://www.notion.so/my-integrations
- 点击 **New integration** → 取名 → 选择 Workspace
- 复制 **Internal Integration Token**

### 2. 授权 Integration 访问页面

- 打开目标页面或数据库
- 右上角 **Share** → 搜索并添加你的 integration

### 3. 配置并运行

```bash
# 安装依赖
npm install

# 复制并编辑配置文件
cp .env.example .env
# 然后在 .env 填入 NOTION_API_KEY，并先设置 EXPORT_LIMIT=2

# 第一步：先验证流程（只导出 2 个 md）
npm run dev

# 第二步：确认没问题后全量导出（导出到 ./output）
# 将 .env 中 EXPORT_LIMIT 注释掉或删除后再执行
npm run dev

# 或指定数据库和输出目录
NOTION_DATABASE_ID=xxx OUTPUT_DIR=./my-notes npm run dev

# 如需强制重导（不跳过历史已导出页面）
SKIP_EXPORTED=false npm run dev
```

## 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| NOTION_API_KEY | ✅ | Notion Internal Integration Token |
| NOTION_DATABASE_ID | ❌ | 指定数据库 ID，不填则导出所有页面 |
| OUTPUT_DIR | ❌ | 输出目录，默认 ./output |
| EXPORT_LIMIT | ❌ | 限制本次导出数量（如 `2`），不填则全量导出 |
| SKIP_EXPORTED | ❌ | 是否跳过已导出页面，默认 `true` |

## 防重复导出

- 程序会在输出目录下创建 `.exported-pages.json`，记录已成功导出的 `notion_id`。
- 当 `SKIP_EXPORTED=true`（默认）时，历史已导出的页面会自动跳过，避免重复处理。
- 当 `SKIP_EXPORTED=false` 时，会忽略记录并重新导出。

## 输出格式

每个页面导出为一个 .md 文件，包含 front-matter：

```yaml
---
title: "页面标题"
created: 2026-04-20T10:00:00.000Z
updated: 2026-04-20T12:00:00.000Z
notion_id: xxx
---

# 页面标题

正文内容...
```
