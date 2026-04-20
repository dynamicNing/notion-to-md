/**
 * notion-to-md
 * 导出 Notion Workspace 所有页面为 Markdown 文件
 * 
 * 环境变量:
 *   NOTION_API_KEY      - Notion Internal Integration Token (secret_xxx)
 *   NOTION_DATABASE_ID  - 可选：指定数据库 ID，只导出一个库；不填则导出所有可访问页面
 *   OUTPUT_DIR          - 输出目录，默认 ./output
 *   EXPORT_LIMIT        - 可选：限制导出数量（如 2），不填则全量导出
 *   SKIP_EXPORTED       - 可选：是否跳过已导出页面（默认 true）
 * 
 * 使用:
 *   npm run dev
 */

import { Client } from "@notionhq/client";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

dotenv.config();

// ==================== 配置 ====================
const NOTION_API_KEY = process.env.NOTION_API_KEY;
const NOTION_DATABASE_ID = process.env.NOTION_DATABASE_ID;
const OUTPUT_DIR = process.env.OUTPUT_DIR || "./output";
const EXPORT_LIMIT = process.env.EXPORT_LIMIT ? Number(process.env.EXPORT_LIMIT) : undefined;
const SKIP_EXPORTED = parseBooleanEnv(process.env.SKIP_EXPORTED, true);
const EXPORTED_STATE_FILENAME = ".exported-pages.json";

// ==================== 速率限制处理 ====================
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 5, baseDelay = 1000): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (err: any) {
      if (err.code === 'rate_limited' || err.status === 429) {
        const waitTime = baseDelay * Math.pow(2, i);
        console.warn(`  ⏳ Rate limited, waiting ${waitTime}ms... (retry ${i + 1}/${maxRetries})`);
        await delay(waitTime);
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Max retries exceeded`);
}

// ==================== 初始化 ====================
if (!NOTION_API_KEY) {
  console.error("❌ 缺少 NOTION_API_KEY，请设置环境变量");
  process.exit(1);
}

if (EXPORT_LIMIT !== undefined && (!Number.isInteger(EXPORT_LIMIT) || EXPORT_LIMIT <= 0)) {
  console.error("❌ EXPORT_LIMIT 必须是大于 0 的整数");
  process.exit(1);
}

const notion = new Client({ auth: NOTION_API_KEY });

// ==================== Markdown 转换 ====================
function blocksToMarkdown(blocks: any[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    const result = blockToMarkdown(block);
    if (result) lines.push(result);
  }

  return lines.join("\n");
}

function blockToMarkdown(block: any): string {
  const type = block.type;
  const content = block[type];

  switch (type) {
    case "paragraph":
      return richTextToMarkdown(content?.rich_text || []) + "\n";

    case "heading_1":
      return `## ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "heading_2":
      return `### ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "heading_3":
      return `#### ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "bulleted_list_item":
      return `- ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "numbered_list_item":
      return `1. ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "to_do":
      const checked = content?.checked ? "[x]" : "[ ]";
      return `- ${checked} ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "toggle":
      return `<details>\n<summary>${richTextToMarkdown(content?.rich_text || [])}</summary>\n\n</details>\n`;

    case "quote":
      return `> ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "callout":
      const emoji = content?.icon?.emoji || "💡";
      return `> **${emoji}** ${richTextToMarkdown(content?.rich_text || [])}\n`;

    case "code":
      const lang = content?.language || "text";
      const code = plainText(content?.rich_text || []);
      return `\`\`\`${lang}\n${code}\n\`\`\`\n`;

    case "image": {
      const url = content?.type === "external" ? content?.external?.url : content?.file?.url;
      const caption = plainText(content?.caption || []);
      return caption ? `![${caption}](${url})\n` : `![](${url})\n`;
    }

    case "video": {
      const url = content?.type === "external" ? content?.external?.url : content?.file?.url;
      return `[Video](${url})\n`;
    }

    case "divider":
      return `---\n`;

    case "table":
      return ""; // 表格单独处理

    case "table_row":
      return ""; // 由父级 table 处理

    case "child_page":
      return `**子页面:** ${content?.title || "Untitled"}\n`;

    case "embed":
      return `[Link](${content?.url})\n`;

    case "bookmark":
      return `[${content?.url}](${content?.url})\n`;

    case "link_to_page":
      return `[链接到页面](https://notion.so/${content?.page_id?.replace(/-/g, "")})\n`;

    case "column_list":
    case "column":
      return ""; // 多列布局

    default:
      if (block.has_children) return "";
      return "";
  }
}

function richTextToMarkdown(richTexts: any[]): string {
  if (!richTexts || richTexts.length === 0) return "";
  return richTexts.map(rt => {
    let text = rt.plain_text || "";
    const annotations = rt.annotations || {};

    if (annotations.bold) text = `**${text}**`;
    if (annotations.italic) text = `*${text}*`;
    if (annotations.strikethrough) text = `~~${text}~~`;
    if (annotations.underline) text = `<u>${text}</u>`;
    if (annotations.code) text = `\`${text}\``;

    // 链接
    if (rt.href) {
      text = `[${text}](${rt.href})`;
    }

    return text;
  }).join("");
}

function plainText(richTexts: any[]): string {
  if (!richTexts || richTexts.length === 0) return "";
  return richTexts.map(rt => rt.plain_text || "").join("");
}

function parseBooleanEnv(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "n", "off"].includes(normalized)) return false;
  console.error(`❌ SKIP_EXPORTED 值无效: ${value}，请使用 true/false`);
  process.exit(1);
}

function loadExportedPageIds(stateFilePath: string): Set<string> {
  if (!fs.existsSync(stateFilePath)) {
    return new Set<string>();
  }

  try {
    const raw = fs.readFileSync(stateFilePath, "utf-8");
    const data = JSON.parse(raw) as { exportedPageIds?: string[] };
    const ids = Array.isArray(data.exportedPageIds) ? data.exportedPageIds : [];
    return new Set(ids);
  } catch (err) {
    console.warn(`⚠️ 读取导出记录失败，已忽略: ${(err as Error).message}`);
    return new Set<string>();
  }
}

function saveExportedPageIds(stateFilePath: string, exportedPageIds: Set<string>): void {
  const payload = {
    updatedAt: new Date().toISOString(),
    exportedPageIds: Array.from(exportedPageIds),
  };
  fs.writeFileSync(stateFilePath, JSON.stringify(payload, null, 2), "utf-8");
}

// ==================== 递归获取 Block Children ====================
async function getBlockChildren(blockId: string): Promise<any[]> {
  const children: any[] = [];
  let cursor: string | undefined;

  do {
    const response = await withRetry(() =>
      notion.blocks.children.list({
        block_id: blockId,
        start_cursor: cursor,
        page_size: 100,
      })
    );

    for (const block of response.results) {
      const b = block as any;
      if (b.has_children) {
        b._children = await getBlockChildren(b.id);
      }
      children.push(b);
    }

    cursor = response.next_cursor || undefined;
    // 避免触发速率限制
    if (cursor) await delay(350);
  } while (cursor);

  return children;
}

// ==================== 处理 Table Block ====================
async function tableToMarkdown(block: any): Promise<string> {
  const rows = block.table_row?.rows || [];
  if (rows.length === 0) return "";

  const colCount = block.table?.columns || rows[0]?.cells?.length || 0;
  const header = rows[0];
  const lines: string[] = [];

  // 表头
  if (header?.cells) {
    const headerCells = header.cells.map((cell: any[]) => richTextToMarkdown(cell)).join(" | ");
    lines.push(`| ${headerCells} |`);
    lines.push(`|${Array(colCount).fill("---").join("|")}|`);
  }

  // 数据行
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row?.cells) {
      const rowCells = row.cells.map((cell: any[]) => richTextToMarkdown(cell)).join(" | ");
      lines.push(`| ${rowCells} |`);
    }
  }

  return lines.join("\n") + "\n";
}

// ==================== 获取页面元信息 ====================
async function getPageMeta(pageId: string): Promise<{ title: string; created: string; lastEdited: string }> {
  try {
    const page = await withRetry(() => notion.pages.retrieve({ page_id: pageId })) as any;
    const title = extractTitle(page);
    return {
      title: title || "Untitled",
      created: page.created_time,
      lastEdited: page.last_edited_time,
    };
  } catch {
    return { title: "Untitled", created: "", lastEdited: "" };
  }
}

function extractTitle(page: any): string {
  // 优先从 properties 找标题类型字段
  const props = page.properties || {};
  for (const key of Object.keys(props)) {
    const prop = props[key];
    if (prop.type === "title" && prop.title?.length > 0) {
      return prop.title.map((t: any) => t.plain_text).join("");
    }
  }
  return "";
}

// ==================== 导出单个页面 ====================
async function exportPage(pageId: string, outputPath: string): Promise<boolean> {
  try {
    const meta = await getPageMeta(pageId);
    console.log(`  📄 导出: ${meta.title}`);

    // 获取所有 blocks
    const blocks = await getBlockChildren(pageId);

    // 组装 markdown
    const lines: string[] = [];
    lines.push(`---\ntitle: "${meta.title}"\ncreated: ${meta.created}\nupdated: ${meta.lastEdited}\nnotion_id: ${pageId}\n---\n`);
    lines.push(`# ${meta.title}\n`);

    for (const block of blocks) {
      if (block.type === "table") {
        const tableMd = await tableToMarkdown(block);
        if (tableMd) lines.push(tableMd);
      } else if (block.type === "column_list") {
        // 多列：递归处理每个 column
        const columns = blocks.filter(b => b.type === "column");
        for (const col of columns) {
          lines.push(`<div style="display: flex; gap: 20px;">\n`);
          if (col._children) {
            for (const child of col._children) {
              const childMd = blockToMarkdown(child);
              if (childMd) lines.push(childMd);
            }
          }
          lines.push(`</div>\n`);
        }
      } else {
        const md = blockToMarkdown(block);
        if (md) {
          lines.push(md);
          // 处理子 blocks
          if (block._children) {
            for (const child of block._children) {
              const childMd = blockToMarkdown(child);
              if (childMd) lines.push(childMd);
            }
          }
        }
      }
    }

    const markdown = lines.join("");
    fs.writeFileSync(outputPath, markdown, "utf-8");
    return true;
  } catch (err) {
    console.error(`  ❌ 失败: ${(err as Error).message}`);
    return false;
  }
}

// ==================== 搜索所有可访问的页面 ====================
async function searchAllPages(): Promise<{ id: string; title: string }[]> {
  const pages: { id: string; title: string }[] = [];
  let cursor: string | undefined;

  console.log("🔍 搜索 Notion 工作区页面...");

  do {
    const response = await withRetry(() =>
      notion.search({
        filter: { property: "object", value: "page" },
        sort: { direction: "descending", timestamp: "last_edited_time" },
        page_size: 100,
        start_cursor: cursor,
      })
    );

    for (const page of response.results) {
      const p = page as any;
      const title = extractTitle(p) || "Untitled";
      pages.push({ id: p.id, title });
    }

    cursor = response.next_cursor || undefined;
    if (cursor) await delay(350);
  } while (cursor);

  return pages;
}

// ==================== 搜索数据库中的页面 ====================
async function queryDatabase(databaseId: string): Promise<{ id: string; title: string }[]> {
  const pages: { id: string; title: string }[] = [];
  let cursor: string | undefined;

  console.log(`🔍 搜索数据库 ${databaseId} ...`);

  do {
    const response = await withRetry(() =>
      notion.databases.query({
        database_id: databaseId,
        page_size: 100,
        start_cursor: cursor,
      })
    );

    for (const page of response.results) {
      const p = page as any;
      const title = extractTitle(p) || "Untitled";
      pages.push({ id: p.id, title });
    }

    cursor = response.next_cursor || undefined;
    if (cursor) await delay(350);
  } while (cursor);

  return pages;
}

// ==================== 清理文件名 ====================
function sanitizeFilename(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 100);
}

// ==================== 主流程 ====================
async function main() {
  console.log("\n========================================");
  console.log("  📦 Notion → Markdown 导出工具");
  console.log("========================================\n");

  // 创建输出目录
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  const stateFilePath = path.join(OUTPUT_DIR, EXPORTED_STATE_FILENAME);
  const exportedPageIds = loadExportedPageIds(stateFilePath);
  console.log(`🗂️ 导出记录文件: ${path.resolve(stateFilePath)}`);
  console.log(`🔁 重复处理策略: ${SKIP_EXPORTED ? "跳过已导出页面" : "强制重新导出"}`);

  // 获取所有页面
  let pages: { id: string; title: string }[];
  if (NOTION_DATABASE_ID) {
    pages = await queryDatabase(NOTION_DATABASE_ID);
  } else {
    pages = await searchAllPages();
  }

  const totalPages = pages.length;
  if (SKIP_EXPORTED) {
    pages = pages.filter(page => !exportedPageIds.has(page.id));
  }
  const pagesAfterSkip = pages.length;
  if (EXPORT_LIMIT !== undefined) {
    pages = pages.slice(0, EXPORT_LIMIT);
    console.log(`\n🧪 限量导出模式: EXPORT_LIMIT=${EXPORT_LIMIT}，将导出 ${pages.length}/${pagesAfterSkip} 个待处理页面`);
  } else {
    console.log("\n🚀 全量导出模式");
  }

  console.log(`\n📊 共找到 ${totalPages} 个页面，待处理 ${pagesAfterSkip} 个，开始导出...\n`);

  // 导出每个页面
  let success = 0;
  let failed = 0;
  let skipped = totalPages - pagesAfterSkip;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const filename = sanitizeFilename(page.title) + ".md";
    const outputPath = path.join(OUTPUT_DIR, filename);
    const ok = await exportPage(page.id, outputPath);
    if (ok) {
      success++;
      exportedPageIds.add(page.id);
    } else {
      failed++;
    }
    // 每页间隔 350ms，避免触发速率限制
    if (i < pages.length - 1) await delay(350);
  }

  // 落盘已成功导出的页面记录
  saveExportedPageIds(stateFilePath, exportedPageIds);

  // 完成
  console.log("\n========================================");
  console.log(`  ✅ 完成! 成功: ${success}  失败: ${failed}  跳过: ${skipped}`);
  console.log(`  📁 输出目录: ${path.resolve(OUTPUT_DIR)}`);
  console.log(`  🗂️ 导出记录: ${path.resolve(stateFilePath)}`);
  console.log("========================================\n");

  if (failed > 0) {
    console.log("💡 失败原因可能是:");
    console.log("   1. 页面未共享给 Integration");
    console.log("   2. 页面包含不支持的 block 类型");
    console.log("   3. Notion API 速率限制\n");
  }
}

main().catch(console.error);
