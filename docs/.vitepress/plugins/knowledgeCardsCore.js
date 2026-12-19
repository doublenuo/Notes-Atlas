/**
 * 知识卡片（面试题卡片）核心逻辑：纯函数，不依赖任何 node 内置模块。
 *
 * 约定（详见 docs/06.知识卡片/README.md）：
 *   docs/06.知识卡片/ 下的 md，frontmatter 写 `type: card` 就是一张知识卡片，
 *   `categories` 决定它出现在 /cards 的哪个分组（可多个；不写归「未分类」）；
 *   `kind: code` 标记手撕代码题，`level` / `freq` / `qid` / `date` 都是可选元数据。
 *   不再需要「知识地图」之类的索引文件 —— 分组与题号全部由 frontmatter 推导：
 *     分组按分组名排序（「未分类」排最后），组内按 date 倒序（无 date 排后面），
 *     题号 Q01… 按这个顺序全局连续分配，显式 `qid` 优先占号。
 *
 * 站点侧（docs/.vitepress/theme/composables/useKnowledgeCards.ts）在渲染时读：
 *   卡片 pageData → cardFromPageData()，再交给 assembleKnowledgeCards()；
 * tests/ 直接喂字符串测试（buildCard / buildKnowledgeCards）。
 *
 * URL 口径与 permalinks.ts 一致：frontmatter.permalink 优先，否则 `cards/<标题 slug>`
 * （permalinks.ts 的 SECTION_PREFIX 把 06.知识卡片 映射到 cards）。
 */

export const CARDS_DIR = "06.知识卡片";
export const CARDS_README_FILE = "README.md";
/** 没写 categories 的卡片归到这一组 */
export const UNCATEGORIZED_TITLE = "未分类";
const RESERVED_FILES = new Set([CARDS_README_FILE]);

/** 站点内相对路径的归一化：去前导斜杠、统一分隔符（glob 键形如 `/06.知识卡片/a.md`） */
export function normalizeRel(key) {
  return String(key ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/{2,}/g, "/");
}

/** 路径上是否可能是卡片文件（目录内、.md、非 README）；是否真的是卡片还要看 frontmatter.type === 'card' */
export function isCardFile(relPath) {
  const rel = normalizeRel(relPath);
  if (!rel.startsWith(`${CARDS_DIR}/`)) return false;
  if (!rel.toLowerCase().endsWith(".md")) return false;
  return !RESERVED_FILES.has(rel.split("/").pop() ?? "");
}

/**
 * frontmatter 子集解析：只覆盖卡片真正用到的形态 ——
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
  // categories 为主；兼容单数 category 写法
  const categories = toList(data.categories);
  if (!categories.length) categories.push(...toList(data.category));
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
    /** 手撕代码题：frontmatter `kind: code` */
    kind: str(data.kind).toLowerCase() === "code" ? "code" : "qa",
    /** frontmatter `type: card` 才是知识卡片（目录里的其他 md 不自动上墙） */
    isCard: str(data.type).toLowerCase() === "card",
    /** 所属分组：frontmatter categories（可多个；空数组在组装时归「未分类」） */
    categories,
    /** 排序用日期（frontmatter date）；没有就排在同组最后 */
    date: str(data.date),
    /** 显式题号（frontmatter.qid），null 表示交给按顺序的自动编号 */
    qidNumber: parseQid(data.qid),
    /** 私密卡片（frontmatter secret: true）：不显示在卡片墙 */
    secret: data.secret === true || data.secret === "true",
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

/** 组内排序：date 倒序（新的在前，无 date 排后面），再按标题 */
function byDateThenTitle(a, b) {
  const byDate = (b.date || "").localeCompare(a.date || "");
  return byDate !== 0 ? byDate : a.title.localeCompare(b.title, "zh");
}

/** 分组排序：名字按中文比较，「未分类」永远排最后 */
function byGroupTitle(a, b) {
  if (a === UNCATEGORIZED_TITLE) return 1;
  if (b === UNCATEGORIZED_TITLE) return -1;
  return a.localeCompare(b, "zh");
}

/**
 * 分配题号：显式 frontmatter.qid 先占号，其余按分组顺序（组内日期序）依次取最小空号。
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
 * 组装卡片墙数据：只收 frontmatter `type: card` 的卡片（私密卡片隐藏），
 * 按 categories 分组 → 组内按 date 倒序 → 题号全局连续编号。
 */
export function assembleKnowledgeCards({ cards }) {
  const all = Array.isArray(cards) ? cards : [];
  const list = all.filter((card) => card.isCard && !card.secret);

  const groupMap = new Map();
  const groupTitlesByRel = {};
  for (const card of list) {
    const categories = card.categories.length ? card.categories : [UNCATEGORIZED_TITLE];
    for (const title of categories) {
      const bucket = groupMap.get(title);
      if (bucket) {
        if (!bucket.includes(card)) bucket.push(card);
      } else {
        groupMap.set(title, [card]);
      }
      const titles = (groupTitlesByRel[card.relPath] ??= []);
      if (!titles.includes(title)) titles.push(title);
    }
  }

  const titles = [...groupMap.keys()].sort(byGroupTitle);
  const groups = titles.map((title, index) => ({
    id: `kc-group-${index + 1}`,
    title,
    desc: "",
    cards: [...(groupMap.get(title) ?? [])].sort(byDateThenTitle),
  }));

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
  for (const [key, raw] of Object.entries(sources ?? {})) {
    const rel = normalizeRel(key);
    if (!isCardFile(rel)) continue;
    cards.push(buildCard(rel, raw));
  }
  return assembleKnowledgeCards({ cards });
}
