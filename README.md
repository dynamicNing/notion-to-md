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

# 设置环境变量
export NOTION_API_KEY=secret_xxx

# 运行（导出到 ./output）
npm run dev

# 或指定数据库和输出目录
NOTION_DATABASE_ID=xxx OUTPUT_DIR=./my-notes npm run dev
```

## 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| NOTION_API_KEY | ✅ | Notion Internal Integration Token |
| NOTION_DATABASE_ID | ❌ | 指定数据库 ID，不填则导出所有页面 |
| OUTPUT_DIR | ❌ | 输出目录，默认 ./output |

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
