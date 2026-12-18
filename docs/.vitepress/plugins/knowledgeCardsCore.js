/**
 * 知识卡片 / 面试题卡片核心逻辑：纯函数，不依赖任何 node 内置模块。
 *
 * 站点侧（docs/.vitepress/theme/composables/useKnowledgeCards.ts）在构建/渲染时读：
 *   卡片 pageData → cardFromPageData()，知识地图原文 → assembleKnowledgeCards()
 * tests/ 直接喂字符串测试（buildCard / buildKnowledgeCards）。
 * 与 obsidianEmbed.js 的定位一致：站点与测试共用的单一事实来源。
 *
 * 目录约定（详见 docs/06.知识卡片/README.md）：
 *   docs/06.知识卡片/知识地图.md   组织文件：`## 分组` + `[[卡片]]` 条目，决定分组、顺序与题号
 *   docs/06.知识卡片/<卡片>.md     卡片本体：一题一个 md，frontmatter 全部可选
 *   docs/06.知识卡片/README.md     说明文档，不参与卡片墙
 *
 * URL 口径与 permalinks.ts 一致：frontmatter.permalink 优先，否则 `cards/<标题 slug>`
 * （permalinks.ts 的 SECTION_PREFIX 把 06.知识卡片 映射到 cards）。
 */

export const CARDS_DIR = "06.知识卡片";
export const CARDS_INDEX_FILE = "知识地图.md";
export const CARDS_README_FILE = "README.md";
/** 索引里写在任何分组标题之前的条目归到这一组 */
export const UNGROUPED_TITLE = "未分组";
/** 存在、但没写进知识地图的卡片归到这一组（保证卡片不会从墙上消失） */
export const UNFILED_TITLE = "未归档";
const RESERVED_FILES = new Set([CARDS_INDEX_FILE, CARDS_README_FILE]);

/** 站点内相对路径的归一化：去前导斜杠、统一分隔符（glob 键形如 `/06.知识卡片/a.md`） */
export function normalizeRel(key) {
  return String(key ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/{2,}/g, "/");
}

/** 是否是需要进卡片墙的卡片文件（排除知识地图与说明文档） */
export function isCardFile(relPath) {
  const rel = normalizeRel(relPath);
  if (!rel.startsWith(`${CARDS_DIR}/`)) return false;
  if (!rel.toLowerCase().endsWith(".md")) return false;
  return !RESERVED_FILES.has(rel.split("/").pop() ?? "");
}

/** 是否是知识地图组织文件 */
export function isIndexFile(relPath) {
  return normalizeRel(relPath) === `${CARDS_DIR}/${CARDS_INDEX_FILE}`;
}

/**
 * frontmatter 子集解析：只覆盖卡片/索引真正用到的形态 ——
 * 标量（可带引号）、行内列表 `tags: [a, b]`、块列表（`key:` 换行 `- 项`）。
 * 不支持嵌套、锚点、多行文本；卡片元数据用不到这些。
 * 畸形或缺失 frontmatter 时按"没有 frontmatter"处理，绝不抛错（渲染不能因此白屏）。
 */
export function parseFrontmatter(raw) {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n");
  const match = text.match(/^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!match) return { data: {}, body: text };

  const data = {};
  let listKey = null;
  for (const line of match[1].split("\n")) {
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey && Array.isArray(data[listKey])) {
      data[listKey].push(parseScalar(item[1]));
      continue;
    }
    const entry = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!entry) {
      listKey = null;
      continue;
    }
    const [, key, rawValue] = entry;
    const value = rawValue.trim();
    if (value === "") {
      // `key:` 后换行接块列表
      data[key] = [];
      listKey = key;
    } else if (value.startsWith("[") && value.endsWith("]")) {
      data[key] = value
        .slice(1, -1)
        .split(",")
        .map(parseScalar)
        .filter(Boolean);
      listKey = null;
    } else {
      data[key] = parseScalar(value);
      listKey = null;
    }
  }
  return { data, body: text.slice(match[0].length) };
}

function parseScalar(value) {
  const trimmed = String(value ?? "").trim();
  const quoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length > 1) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length > 1);
  return quoted ? trimmed.slice(1, -1).trim() : trimmed;
}

/** 标量字段归一：非字符串（列表/空）一律视为未填写 */
function str(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** 列表字段归一：支持 `tags: [a, b]`、块列表、以及 `tags: a, b` 这种单行写法 */
export function toList(value) {
  if (Array.isArray(value)) return value.map((v) => str(v)).filter(Boolean);
  const text = str(value);
  return text
    .split(/[,，]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/** 难度：`L1` / `l1` / `1` → `L1`（只认 1-3）；没写或认不出返回空串（不显示标签） */
export function parseLevel(value) {
  const match = String(value ?? "")
    .trim()
    .match(/^l?\s*([1-3])$/i);
  return match ? `L${match[1]}` : "";
}

/** 出现频率：`18` / `'18'` / `🔥×18` → { count: 18, label: '🔥×18' }；非数字原样作标签 */
export function parseFreq(value) {
  const text = String(value ?? "").trim();
  if (!text) return { count: 0, label: "" };
  const match = text.match(/^(?:🔥\s*[×xX*]?\s*)?(\d+)$/);
  if (!match) return { count: 0, label: text };
  const count = Number(match[1]);
  return count > 0 ? { count, label: `🔥×${count}` } : { count: 0, label: "" };
}

/** 显式题号：`43` / `'43'` / `Q43` → 43；没写或认不出返回 null（交给自动编号） */
export function parseQid(value) {
  const match = String(value ?? "")
    .trim()
    .match(/^q?\s*(\d+)$/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? n : null;
}

/** 题号格式化：1 → Q01 */
export function formatQid(n) {
  return `Q${String(n).padStart(2, "0")}`;
}

/** 标题 → URL slug：与 permalinks.ts 的 slugify 逐字一致（两边必须同步） */
export function slugify(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s　]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
}

/** 正文 → 卡片摘要：剥掉代码块/标题/图片/链接语法后取前 max 个字 */
export function extractSummary(body, max = 96) {
  const text = String(body ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+.*$/gm, " ")
    .replace(/^\s{0,3}:::\s*.*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/!\[\[[^\]\n]*\]\]/g, " ")
    .replace(/\[\[([^\]\n]+)\]\]/g, (_, inner) => {
      const [target, alias] = String(inner).split("|");
      return (alias ?? target ?? "").replace(/^.*#/, "").trim();
    })
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`~>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

/** 两个入口（原文 / VitePress pageData）共用的卡片字段构造 */
function createCard(relPath, { title, url, data, body }) {
  const rel = normalizeRel(relPath);
  const file = rel.split("/").pop() ?? rel;
  const baseName = file.replace(/\.md$/i, "");
  const freq = parseFreq(data.freq);
  return {
    relPath: rel,
    file,
    baseName,
    title,
    url,
    tags: toList(data.tags),
    summary: str(data.summary) || str(data.desc) || str(data.description) || extractSummary(body),
    level: parseLevel(data.level),
    freq: freq.count,
    freqLabel: freq.label,
    /** 私密卡片（frontmatter secret: true）：不显示在卡片墙，也不能从知识地图里点到 */
    secret: data.secret === true || data.secret === "true",
    /** 显式题号（frontmatter.qid），null 表示交给按顺序的自动编号 */
    qidNumber: parseQid(data.qid),
    kind: str(data.type).toLowerCase() === "code" ? "code" : "qa",
  };
}

/**
 * 一张卡片 → 卡片墙要用的元数据（从 markdown 原文解析，测试用）。
 * 所有 frontmatter 字段都可省略：标题回退 H1 / 文件名，摘要回退正文首段，标签可空。
 */
export function buildCard(relPath, raw) {
  const rel = normalizeRel(relPath);
  const { data, body } = parseFrontmatter(raw);
  const baseName = (rel.split("/").pop() ?? rel).replace(/\.md$/i, "");
  const h1 = body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "";
  const title = str(data.title) || h1 || baseName;
  const permalink = str(data.permalink);
  // 与 permalinks.ts collectPages 同口径：显式 permalink 优先，否则 分区前缀 + 标题 slug
  const explicit = permalink.startsWith("/") && !permalink.startsWith("//");
  const url = explicit
    ? permalink.replace(/^\/+/, "").replace(/\/+$/, "")
    : `cards/${slugify(title) || slugify(baseName)}`;
  return createCard(rel, { title, url, data, body });
}

/**
 * 一张卡片 → 卡片墙要用的元数据（从 VitePress 的页面数据构造，站点用）。
 * pageData 是 VitePress 编译 md 时注入的 `__pageData`：
 * relativePath 已经是 rewrites 之后的真实 URL（cards/xxx.md），比再算一遍 slug 更准。
 */
export function cardFromPageData(relPath, pageData) {
  const rel = normalizeRel(relPath);
  const data = pageData?.frontmatter ?? {};
  const baseName = (rel.split("/").pop() ?? rel).replace(/\.md$/i, "");
  const title = str(data.title) || str(pageData?.title) || baseName;
  const relativePath = normalizeRel(pageData?.relativePath ?? "");
  const url = relativePath
    ? relativePath.replace(/\.md$/i, "")
    : `cards/${slugify(title) || slugify(baseName)}`;
  return createCard(rel, { title, url, data, body: "" });
}

/** 一行里的 `[[目标]]` / `[[目标|别名]]` 引用（`#小节` 只取目标段，别名优先显示） */
export function extractWikilinks(line) {
  const refs = [];
  // 行内代码（`...`）里的 [[...]] 只是写法示例，与 obsidianEmbed 的「反引号内不触发」一致
  const text = String(line ?? "").replace(/`[^`\n]*`/g, " ");
  for (const match of text.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const [rawTarget, ...aliasParts] = match[1].split("|");
    const target = rawTarget.split("#")[0].trim();
    if (!target) continue;
    refs.push({ target, alias: (aliasParts.join("|") ?? "").trim() });
  }
  return refs;
}

/** 去掉 wikilink/列表符后剩下的行内备注（`- [[PPO]] 近端策略优化` → `近端策略优化`） */
function cleanNote(line) {
  return String(line ?? "")
    .replace(/\[\[[^\]\n]+\]\]/g, " ")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s,，、;；:：\-—|/]+/, "")
    .replace(/[\s,，、;；:：\-—|/]+$/, "")
    .trim();
}

/**
 * 解析知识地图（组织文件）：
 *   `## 分组` 标题决定分组与顺序（任意级别的 ATX 标题都算分组标题）
 *   `[[卡片]]` 行决定该分组里的卡片与顺序
 *   分组标题下、第一条引用之前的普通文字作为该分组的说明
 *   `# 知识地图` 这类没有条目的标题会被自动丢弃，不留空分组
 * 返回 { groups: [{ title, level, desc, items: [{ target, alias, note }] }] }
 */
export function parseCardIndex(raw) {
  const { body } = parseFrontmatter(raw);
  const groups = [];
  let current = null;
  let fence = null;

  const openGroup = (title, level) => {
    current = { title, level, desc: "", items: [] };
    groups.push(current);
    return current;
  };

  for (const line of body.split("\n")) {
    // 围栏代码块里的内容一律忽略（避免示例代码里的 [[...]] 被当成卡片）
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const char = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!fence) {
        if (char === "~" || !fenceMatch[2].includes("`")) fence = { char, len };
        continue;
      }
      if (char === fence.char && len >= fence.len && fenceMatch[2].trim() === "") fence = null;
      continue;
    }
    if (fence) continue;

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      openGroup(heading[2].trim(), heading[1].length);
      continue;
    }

    const refs = extractWikilinks(line);
    if (refs.length) {
      if (!current) openGroup("", 0);
      const note = cleanNote(line);
      for (const ref of refs) current.items.push({ target: ref.target, alias: ref.alias, note });
      continue;
    }

    // 分组说明：只在还没出现条目时累积，否则视为无关正文忽略
    if (current && !current.items.length) {
      const text = line
        .replace(/^\s{0,3}>\s?/, "")
        .replace(/[*_`~]/g, "")
        .replace(/^\s*(?:[-*+]|\d+\.)\s+/, "")
        .trim();
      if (!text) continue;
      current.desc = current.desc ? `${current.desc} ${text}` : text;
    }
  }

  return { groups: groups.filter((group) => group.items.length > 0) };
}

/** `[[目标]]` → 卡片：`a/b` 按路径找，纯名字先按文件名、再按 frontmatter 标题找 */
export function resolveCardTarget(target, cards) {
  const key = String(target ?? "")
    .trim()
    .replace(/\.md$/i, "");
  if (!key) return null;
  if (key.includes("/")) {
    const rel = key.startsWith(`${CARDS_DIR}/`) ? key : `${CARDS_DIR}/${key}`;
    return cards.find((card) => card.relPath.replace(/\.md$/i, "") === rel) ?? null;
  }
  return (
    cards.find((card) => card.baseName === key) ??
    cards.find((card) => card.title === key) ??
    null
  );
}

const byTitle = (a, b) => a.title.localeCompare(b.title, "zh");

/**
 * 分配题号：显式 frontmatter.qid 先占号，其余按分组顺序（含未归档）依次取最小空号。
 * 同一张卡片在多个分组出现时共用同一个题号。返回 Map<relPath, number>。
 */
function assignQuestionNumbers(groups) {
  const taken = new Set();
  const byRel = new Map();

  for (const group of groups) {
    for (const card of group.cards) {
      if (!card.qidNumber || byRel.has(card.relPath) || taken.has(card.qidNumber)) continue;
      byRel.set(card.relPath, card.qidNumber);
      taken.add(card.qidNumber);
    }
  }

  let next = 1;
  for (const group of groups) {
    for (const card of group.cards) {
      if (byRel.has(card.relPath)) continue;
      while (taken.has(next)) next += 1;
      byRel.set(card.relPath, next);
      taken.add(next);
      next += 1;
    }
  }

  return byRel;
}

/**
 * 组装卡片墙数据（分组 + 题号 + 未归档 + 未找到引用）。
 * cards 为卡片数据数组（buildCard / cardFromPageData 的产物），indexRaw 为知识地图原文。
 */
export function assembleKnowledgeCards({ cards, indexRaw }) {
  const all = Array.isArray(cards) ? cards : [];
  // 私密卡片（secret: true）不进卡片墙，也不能从知识地图里点到：引用它们的行静默跳过
  const hidden = all.filter((card) => card.secret);
  const list = all.filter((card) => !card.secret);
  const used = new Set();
  const groupTitlesByRel = {};
  const groups = [];
  let seq = 0;

  const parsed = indexRaw ? parseCardIndex(indexRaw) : { groups: [] };
  for (const group of parsed.groups) {
    const title = group.title || UNGROUPED_TITLE;
    const items = [];
    const missing = [];
    for (const item of group.items) {
      const card = resolveCardTarget(item.target, list);
      if (!card) {
        // 引用了私密卡片：不显示为「未找到」，直接隐藏这一条
        if (resolveCardTarget(item.target, hidden)) continue;
        missing.push({ target: item.target, note: item.note });
        continue;
      }
      used.add(card.relPath);
      items.push({ ...card, note: item.note, alias: item.alias });
      const titles = (groupTitlesByRel[card.relPath] ??= []);
      if (!titles.includes(title)) titles.push(title);
    }
    groups.push({
      id: `kc-group-${++seq}`,
      title,
      level: group.level,
      desc: group.desc,
      cards: items,
      missing,
    });
  }

  const rest = list.filter((card) => !used.has(card.relPath)).sort(byTitle);
  if (rest.length) {
    groups.push({
      id: `kc-group-${++seq}`,
      title: UNFILED_TITLE,
      level: 2,
      desc: "这些卡片还没有写进「知识地图」。",
      cards: rest.map((card) => ({ ...card, note: "", alias: "" })),
      missing: [],
    });
    for (const card of rest) {
      const titles = (groupTitlesByRel[card.relPath] ??= []);
      if (!titles.includes(UNFILED_TITLE)) titles.push(UNFILED_TITLE);
    }
  }

  // 题号 + 锚点：同一张卡片多次出现共用题号，锚点只在首次出现时用 qNN（重复的加后缀）
  const numbers = assignQuestionNumbers(groups);
  const anchorSeen = new Map();
  const withIds = groups.map((group) => ({
    ...group,
    cards: group.cards.map((card) => {
      const n = numbers.get(card.relPath) ?? 0;
      const base = `q${String(n).padStart(2, "0")}`;
      const seen = anchorSeen.get(base) ?? 0;
      anchorSeen.set(base, seen + 1);
      return {
        ...card,
        qidNumber: n,
        qid: formatQid(n),
        anchor: seen === 0 ? base : `${base}-${seen + 1}`,
      };
    }),
  }));

  const cardByRel = {};
  for (const group of withIds) {
    for (const card of group.cards) {
      // 同一张卡片可能出现在多个分组里，取首次出现的那份（题号/锚点已补全）
      if (!cardByRel[card.relPath]) cardByRel[card.relPath] = card;
    }
  }
  for (const card of list) {
    if (!cardByRel[card.relPath]) cardByRel[card.relPath] = card;
  }

  return {
    cards: list,
    cardByRel,
    groups: withIds,
    groupTitlesByRel,
    total: list.length,
    groupCount: withIds.length,
    codeCount: list.filter((card) => card.kind === "code").length,
    tags: [...new Set(list.flatMap((card) => card.tags))],
  };
}

/**
 * 从 `{ '/06.知识卡片/PPO.md': '原文', ... }`（`import.meta.glob` 的 ?raw 产物）组装卡片墙数据。
 * 测试与「纯文本来源」场景用；站点侧走 cardFromPageData + assembleKnowledgeCards。
 */
export function buildKnowledgeCards(sources) {
  const cards = [];
  let indexRaw = "";

  for (const [key, raw] of Object.entries(sources ?? {})) {
    const rel = normalizeRel(key);
    if (isIndexFile(rel)) {
      indexRaw = String(raw ?? "");
      continue;
    }
    if (!isCardFile(rel)) continue;
    cards.push(buildCard(rel, raw));
  }

  return assembleKnowledgeCards({ cards, indexRaw });
}
