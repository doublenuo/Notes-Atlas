<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { withBase } from "vitepress";
import { usePosts } from "vitepress-theme-teek";
import { toList } from "../../plugins/knowledgeCardsCore.js";
import { desktopRelPath } from "../desktop/paths";
import { useAuth } from "../auth/useAuth";

/**
 * 桌面终端（内置命令系统，不是假的文本框）：
 *  - 虚拟文件系统由站点内容实时生成：/home/weno/articles（文章）、cards（知识卡片）、
 *    pages（静态页）、secret（私密文档说明）、/etc、/proc
 *  - cat 读文章（懒加载 markdown 原文）、ls/tree/find/grep 浏览文章目录、open 打开桌面应用或文章页面
 *  - help 查看全部命令；支持 Tab 补全、上下键历史、Ctrl+L 清屏、Ctrl+C 取消
 */

interface DirEntry {
  kind: "dir";
  name: string;
  path: string;
  children: Entry[];
}
interface FileEntry {
  kind: "file";
  name: string;
  path: string;
  title?: string;
  url?: string;
  date?: string;
  load?: () => Promise<string>;
}
type Entry = DirEntry | FileEntry;

interface OutLine {
  text: string;
  kind?: "cmd" | "err" | "ok" | "dim" | "dir" | "file" | "head" | "link";
}

interface CommandContext {
  cwd: string;
  print: (text: string, kind?: OutLine["kind"]) => void;
  clear: () => void;
  setCwd: (path: string) => void;
  exit: () => void;
}

interface CommandDef {
  name: string;
  usage: string;
  desc: string;
  group: "文件" | "应用" | "系统" | "桌面";
  run: (args: string[], ctx: CommandContext) => Promise<void> | void;
}

const props = defineProps<{
  windowId?: string;
  listWindows?: () => { id: string; title: string; minimized: boolean }[];
  /** 文件管理器「在终端中打开」传进来的目录（Linux 绝对路径） */
  cwd?: string;
}>();

const emit = defineEmits<{
  (e: "open-app", id: string): void;
  (e: "close-window", id: string): void;
  (e: "cycle-wallpaper"): void;
  (e: "title", title: string): void;
}>();

const HOME = "/home/weno";
const HOSTNAME = "notes-atlas";
const SECTION_MAP: Record<string, string> = {
  "01.组会材料": "组会材料",
  "02.学习笔记": "学习笔记",
  "03.工具与资源": "工具与资源",
  "04.随笔": "随笔",
  "05.项目实践": "项目实践",
};
/** 可以 open 的应用（id → 名称），与桌面 Dock / 应用概览一致 */
const APP_ALIAS: Record<string, string> = {
  articles: "文章清单",
  cards: "知识卡片",
  secret: "私密文档",
  write: "写文章",
  profile: "个人中心",
  moments: "朋友圈",
  projects: "项目实践",
  reading: "读书笔记",
  review: "年终总结",
  guestbook: "留言板",
  contact: "友链",
  about: "关于本站",
  author: "关于作者",
  donate: "欢迎打赏",
  privacy: "隐私政策",
  disclaimer: "免责声明",
  home: "欢迎",
  settings: "设置",
  files: "文件",
  terminal: "终端",
};

/* ---------- 虚拟文件系统 ---------- */
const rawModules = import.meta.glob("/**/*.md", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

const posts = usePosts();
const { user } = useAuth();

const dir = (name: string, parent: string, children: Entry[] = []): DirEntry => ({
  kind: "dir",
  name,
  path: parent === "/" ? `/${name}` : `${parent}/${name}`,
  children,
});
const file = (name: string, parent: string, extra: Omit<FileEntry, "kind" | "name" | "path"> = {}): FileEntry => ({
  kind: "file",
  name,
  path: parent === "/" ? `/${name}` : `${parent}/${name}`,
  ...extra,
});
const textFile = (name: string, parent: string, content: string): FileEntry =>
  file(name, parent, { load: async () => content, date: "2026-12-19" });

/** docs/ 下的全部 md（排除站点内部目录），用来挂 ~/docs 这棵真实目录树 */
const DOCS_KEYS = Object.keys(
  import.meta.glob(["/**/*.md", "!/.vitepress/**", "!/public/**", "!/superpowers/**", "!/404.private/**"]),
);

interface PostRecord {
  title?: string;
  url?: string;
  date?: string;
  relativePath?: string;
  frontmatter?: { categories?: string[] | string };
}

/**
 * 把 docs/ 的真实目录结构挂到 ~/docs（与「文件」管理器完全同源）：
 * 文件名保留磁盘名（01.组会材料/01.组会内容/20251020.md），cat 读原文，open 打开页面。
 */
function buildDocsTree(docs: DirEntry, list: PostRecord[]): void {
  const byRel = new Map<string, PostRecord>();
  for (const post of list) byRel.set(desktopRelPath(post.relativePath), post);
  for (const key of DOCS_KEYS) {
    const rel = key.replace(/^\/+/, "");
    const segments = rel.split("/");
    const name = segments.pop() ?? rel;
    let node = docs;
    for (const segment of segments) {
      let next = node.children.find(
        (child): child is DirEntry => child.kind === "dir" && child.name === segment,
      );
      if (!next) {
        next = dir(segment, node.path);
        node.children.push(next);
      }
      node = next;
    }
    const post = byRel.get(rel);
    node.children.push(
      file(name, node.path, {
        title: post?.title ?? name.replace(/\.md$/i, ""),
        url: post?.url,
        date: String(post?.date ?? "").slice(0, 10),
        load: rawModules[`/${rel}`],
      }),
    );
  }
  const sortDeep = (node: DirEntry): void => {
    node.children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name, "zh", { numeric: true });
    });
    for (const child of node.children) if (child.kind === "dir") sortDeep(child);
  };
  sortDeep(docs);
}

const slugOf = (url?: string, rel?: string): string => {
  const base = (url || rel || "file").split("/").filter(Boolean).pop() || "file";
  return `${base.replace(/[:#?\s]+/g, "-").replace(/\.html$/i, "")}.md`;
};

function uniqueName(used: Set<string>, name: string): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dot = name.lastIndexOf(".");
  const stem = dot === -1 ? name : name.slice(0, dot);
  const ext = dot === -1 ? "" : name.slice(dot);
  let index = 2;
  while (used.has(`${stem}-${index}${ext}`)) index += 1;
  const next = `${stem}-${index}${ext}`;
  used.add(next);
  return next;
}

const EXCLUDED_PREFIXES = ["@pages/", "06.知识卡片/", "superpowers/", "404.private/", "public/", ".vitepress/"];
const isArticlePost = (post: { relativePath?: string }): boolean => {
  const rel = desktopRelPath(post.relativePath);
  if (!rel || rel === "index.md" || rel === "home.md" || rel.endsWith("README.md")) return false;
  return !EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix));
};

const vfs = computed<DirEntry>(() => {
  const root = dir("", "/", []);
  root.name = "/";
  root.path = "/";

  const home = dir("home", "/");
  const weno = dir("weno", "/home");
  const articles = dir("articles", HOME);
  const cards = dir("cards", HOME);
  const pages = dir("pages", HOME);
  const secret = dir("secret", HOME);
  const docs = dir("docs", HOME);
  home.children.push(weno);
  weno.children.push(docs, articles, cards, pages, secret);
  root.children.push(home);

  const list = (posts.value?.sortPostsByDate ?? []) as PostRecord[];

  // ~/docs：真实 docs/ 目录树（与文件管理器一致）
  buildDocsTree(docs, list);

  // 文章目录：按磁盘顶层分区归组，文件名用 URL slug（便于 cat）
  const sectionDirs = new Map<string, DirEntry>();
  const sectionUsed = new Map<string, Set<string>>();
  for (const post of list.filter(isArticlePost)) {
    const rel = desktopRelPath(post.relativePath);
    const top = rel.split("/")[0] ?? "";
    const section = SECTION_MAP[top] ?? "其他";
    let target = sectionDirs.get(section);
    if (!target) {
      target = dir(section, articles.path);
      sectionDirs.set(section, target);
      sectionUsed.set(section, new Set());
      articles.children.push(target);
    }
    const loader = rawModules[`/${rel}`];
    if (!loader) continue;
    const name = uniqueName(sectionUsed.get(section)!, slugOf(post.url, rel));
    target.children.push(
      file(name, target.path, {
        title: post.title ?? name,
        url: post.url,
        date: String(post.date ?? "").slice(0, 10),
        load: loader,
      }),
    );
  }

  // 知识卡片：按 categories 分组
  const cardDirs = new Map<string, DirEntry>();
  const cardUsed = new Map<string, Set<string>>();
  for (const post of list) {
    const rel = desktopRelPath(post.relativePath);
    if (!rel.startsWith("06.知识卡片/") || rel.endsWith("README.md")) continue;
    const loader = rawModules[`/${rel}`];
    if (!loader) continue;
    const categories = toList(post.frontmatter?.categories);
    const category = categories[0] ?? "未分类";
    let target = cardDirs.get(category);
    if (!target) {
      target = dir(category, cards.path);
      cardDirs.set(category, target);
      cardUsed.set(category, new Set());
      cards.children.push(target);
    }
    const name = uniqueName(cardUsed.get(category)!, slugOf(post.url, rel));
    target.children.push(
      file(name, target.path, {
        title: post.title ?? name,
        url: post.url,
        date: String(post.date ?? "").slice(0, 10),
        load: loader,
      }),
    );
  }

  // 静态页（@pages 下的 md）
  for (const [name, label] of [
    ["about", "关于本站"],
    ["author", "关于作者"],
    ["privacy", "隐私政策"],
    ["disclaimer", "免责声明"],
    ["donate", "欢迎打赏"],
  ] as const) {
    const loader = rawModules[`/@pages/${name}.md`];
    if (loader) pages.children.push(file(`${name}.md`, pages.path, { title: label, load: loader }));
  }

  // 私密文档：只放说明（文件名不列出来，避免泄露）
  secret.children.push(
    textFile(
      "README",
      secret.path,
      "私密文档受密码保护，不会出现在这里。\n请打开桌面上的「私密文档」应用（或访问 /secret）解锁后阅读。",
    ),
  );

  // /etc 与 /proc
  const etc = dir("etc", "/");
  etc.children.push(
    textFile(
      "os-release",
      etc.path,
      `NAME="Weno's OS"
VERSION="24.04 LTS (Notes Atlas)"
ID=wenoos
ID_LIKE=ubuntu debian
PRETTY_NAME="Weno's OS 24.04 LTS"
HOME_URL="https://blogs.lovetulin.cn"`,
    ),
    textFile("hostname", etc.path, HOSTNAME),
    textFile(
      "motd",
      etc.path,
      "欢迎使用 Weno's OS 终端 —— 输入 help 查看命令，ls 浏览文章目录，cat 阅读文章。",
    ),
  );
  const proc = dir("proc", "/");
  proc.children.push(
    file("windows", proc.path, {
      title: "当前打开的窗口（动态）",
      load: async () => {
        const wins = props.listWindows?.() ?? [];
        if (!wins.length) return "没有打开的窗口。";
        return ["ID         STATE      TITLE", ...wins.map((w, i) => `${(i + 1).toString().padEnd(10)} ${(w.minimized ? "minimized" : "running").padEnd(10)} ${w.id}  ${w.title}`)].join("\n");
      },
    }),
  );
  root.children.push(etc, proc);

  return root;
});

/* ---------- 路径工具 ---------- */
function normalizePath(base: string, input: string): string {
  let target = input.trim();
  if (!target || target === "~") target = HOME;
  else if (target.startsWith("~/")) target = HOME + target.slice(1);
  const parts = (target.startsWith("/") ? target : `${base}/${target}`).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      out.pop();
      continue;
    }
    out.push(part);
  }
  return `/${out.join("/")}`;
}

function lookup(path: string): Entry | null {
  if (path === "/") return vfs.value;
  let node: Entry = vfs.value;
  for (const part of path.split("/").filter(Boolean)) {
    if (node.kind !== "dir") return null;
    const next = node.children.find((child) => child.name === part);
    if (!next) return null;
    node = next;
  }
  return node;
}

const cwd = ref(HOME);
const displayCwd = computed(() =>
  cwd.value === HOME ? "~" : cwd.value.startsWith(`${HOME}/`) ? `~${cwd.value.slice(HOME.length)}` : cwd.value,
);

/** 文件管理器「在终端中打开」：切到传进来的目录（像用户自己敲了一次 cd） */
function applyCwd(next?: string): void {
  if (!next) return;
  const target = normalizePath(cwd.value, next);
  const entry = lookup(target);
  if (!entry || entry.kind !== "dir" || target === cwd.value) return;
  cwd.value = target;
  push(`${userLabel.value}@${HOSTNAME}:${displayCwd.value}$ cd ${next.replace(HOME, "~")}`, "cmd");
  emit("title", `${userLabel.value}@${HOSTNAME}: ${displayCwd.value}`);
  scrollToBottom();
}

watch(() => props.cwd, applyCwd);

/* ---------- 终端状态 ---------- */
const lines = ref<OutLine[]>([]);
const input = ref("");
const cmdHistory = ref<string[]>([]);
const histIndex = ref(-1);
const inputEl = ref<HTMLInputElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const startedAt = Date.now();

const userLabel = computed(() => user.value?.nick || "weno");

function push(text: string, kind: OutLine["kind"] = "plain" as OutLine["kind"]): void {
  for (const part of String(text).split("\n")) {
    lines.value.push({ text: part === "" ? " " : part, kind });
  }
}

function scrollToBottom(): void {
  void nextTick(() => {
    const el = bodyEl.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

const ctx: CommandContext = {
  get cwd() {
    return cwd.value;
  },
  print: (text, kind) => push(text, kind),
  clear: () => {
    lines.value = [];
  },
  setCwd: (path) => {
    cwd.value = path;
    emit("title", `weno@${HOSTNAME}: ${displayCwd.value}`);
  },
  exit: () => emit("close-window", props.windowId ?? "terminal"),
};

/* ---------- 命令实现 ---------- */
async function readLines(entry: FileEntry, max = 400): Promise<string[]> {
  if (!entry.load) return ["（这个文件没有内容）"];
  const raw = await entry.load();
  const all = raw.replace(/\r\n?/g, "\n").split("\n");
  if (all.length > max) return [...all.slice(0, max), `（已截断，共 ${all.length} 行）`];
  return all;
}

function listTargetArg(args: string[]): { flags: Set<string>; target: string } {
  const flags = new Set<string>();
  let target = "";
  for (const arg of args) {
    if (arg.startsWith("-") && arg.length > 1) flags.add(arg.replace(/^-/, ""));
    else if (!target) target = arg;
  }
  return { flags, target: target || "." };
}

function entrySize(entry: Entry): string {
  if (entry.kind === "dir") return "4096";
  return "4096";
}

const COMMANDS: CommandDef[] = [
  {
    name: "help",
    usage: "help [命令]",
    desc: "列出所有可用命令（或查看某个命令的用法）",
    group: "系统",
    run(args, ctx) {
      if (args[0]) {
        const def = COMMANDS.find((c) => c.name === args[0]);
        if (!def) return ctx.print(`help: 没有 ${args[0]} 这个命令`, "err");
        ctx.print(`用法：${def.usage}`, "head");
        return ctx.print(def.desc, "dim");
      }
      ctx.print("Weno's OS 终端 —— 可用命令：", "head");
      for (const group of ["文件", "应用", "系统", "桌面"] as const) {
        ctx.print("", "plain");
        ctx.print(`【${group}】`, "dim");
        for (const def of COMMANDS.filter((c) => c.group === group)) {
          ctx.print(`  ${def.name.padEnd(10)} ${def.desc}`, "plain");
        }
      }
      ctx.print("", "plain");
      ctx.print("提示：Tab 补全命令/文件名，↑↓ 历史命令，Ctrl+L 清屏", "dim");
    },
  },
  {
    name: "clear",
    usage: "clear",
    desc: "清空屏幕（等同于 Ctrl+L）",
    group: "系统",
    run(_args, ctx) {
      ctx.clear();
    },
  },
  {
    name: "pwd",
    usage: "pwd",
    desc: "显示当前目录",
    group: "文件",
    run(_args, ctx) {
      ctx.print(ctx.cwd);
    },
  },
  {
    name: "ls",
    usage: "ls [-l] [-a] [路径]",
    desc: "列出目录内容（-l 长格式，-a 显示隐藏项）",
    group: "文件",
    run: (args, ctx) => lsCommand(args, ctx, false),
  },
  {
    name: "ll",
    usage: "ll [路径]",
    desc: "长格式列出目录内容（等价于 ls -l）",
    group: "文件",
    run: (args, ctx) => lsCommand(["-l", ...args], ctx, true),
  },
  {
    name: "cd",
    usage: "cd [路径]",
    desc: "切换目录（cd 回到 ~，cd .. 回上级）",
    group: "文件",
    run(args, ctx) {
      const target = normalizePath(ctx.cwd, args[0] ?? "~");
      const entry = lookup(target);
      if (!entry) return ctx.print(`cd: ${args[0] ?? target}: No such file or directory`, "err");
      if (entry.kind !== "dir") return ctx.print(`cd: ${args[0] ?? target}: Not a directory`, "err");
      ctx.setCwd(target);
    },
  },
  {
    name: "cat",
    usage: "cat <文件>",
    desc: "输出文件内容（读取文章 / 卡片 / 页面的 markdown 原文）",
    group: "文件",
    async run(args, ctx) {
      if (!args[0]) return ctx.print("用法：cat <文件>（先用 ls 看看有哪些文件）", "dim");
      const target = normalizePath(ctx.cwd, args[0]);
      const entry = lookup(target);
      if (!entry) return ctx.print(`cat: ${args[0]}: No such file or directory`, "err");
      if (entry.kind === "dir") return ctx.print(`cat: ${args[0]}: Is a directory`, "err");
      if (entry.title) ctx.print(`# ${entry.title}`, "head");
      const content = await readLines(entry);
      for (const line of content) ctx.print(line);
    },
  },
  {
    name: "head",
    usage: "head [-n 行数] <文件>",
    desc: "查看文件开头几行（默认 10 行）",
    group: "文件",
    async run(args, ctx) {
      let count = 10;
      const rest: string[] = [];
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === "-n" && args[i + 1]) {
          count = Number(args[i + 1]) || 10;
          i += 1;
        } else rest.push(args[i]!);
      }
      await sliceCommand(rest, ctx, count, "head");
    },
  },
  {
    name: "tail",
    usage: "tail [-n 行数] <文件>",
    desc: "查看文件末尾几行（默认 10 行）",
    group: "文件",
    async run(args, ctx) {
      let count = 10;
      const rest: string[] = [];
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === "-n" && args[i + 1]) {
          count = Number(args[i + 1]) || 10;
          i += 1;
        } else rest.push(args[i]!);
      }
      await sliceCommand(rest, ctx, count, "tail");
    },
  },
  {
    name: "wc",
    usage: "wc <文件>",
    desc: "统计文件的行数 / 词数 / 字符数",
    group: "文件",
    async run(args, ctx) {
      if (!args[0]) return ctx.print("用法：wc <文件>", "dim");
      const target = normalizePath(ctx.cwd, args[0]);
      const entry = lookup(target);
      if (!entry) return ctx.print(`wc: ${args[0]}: No such file or directory`, "err");
      if (entry.kind === "dir") return ctx.print(`wc: ${args[0]}: Is a directory`, "err");
      const raw = (await entry.load?.()) ?? "";
      const rows = raw.split("\n").length;
      const words = (raw.match(/\S+/g) ?? []).length;
      ctx.print(`${rows} 行 ${words} 词 ${raw.length} 字符  ${args[0]}`, "ok");
    },
  },
  {
    name: "tree",
    usage: "tree [路径]",
    desc: "以树形展示目录结构（最多 3 层）",
    group: "文件",
    run(args, ctx) {
      const target = normalizePath(ctx.cwd, args[0] ?? ".");
      const root = lookup(target);
      if (!root) return ctx.print(`tree: ${args[0] ?? "."}: No such file or directory`, "err");
      if (root.kind === "file") return ctx.print(root.path, "file");
      ctx.print(target, "dir");
      const walk = (node: DirEntry, prefix: string, depth: number): void => {
        if (depth > 3) return;
        const children = [...node.children].sort((a, b) => a.name.localeCompare(b.name));
        children.forEach((child, index) => {
          const last = index === children.length - 1;
          const branch = last ? "└── " : "├── ";
          ctx.print(`${prefix}${branch}${child.name}${child.kind === "dir" ? "/" : ""}`, child.kind === "dir" ? "dir" : "file");
          if (child.kind === "dir") walk(child, `${prefix}${last ? "    " : "│   "}`, depth + 1);
        });
      };
      walk(root, "", 1);
    },
  },
  {
    name: "find",
    usage: "find [关键词]",
    desc: "在当前目录下按文件名查找（不填则列出全部）",
    group: "文件",
    run(args, ctx) {
      const keyword = (args[0] ?? "").toLowerCase();
      const start = lookup(ctx.cwd);
      if (!start || start.kind !== "dir") return;
      const hits: string[] = [];
      const walk = (node: DirEntry): void => {
        for (const child of node.children) {
          if (child.kind === "dir") walk(child);
          const path = child.path.replace(HOME, "~");
          if (!keyword || child.name.toLowerCase().includes(keyword) || path.toLowerCase().includes(keyword)) hits.push(path);
        }
      };
      walk(start);
      if (!hits.length) return ctx.print(`find: 没有匹配「${keyword}」的文件`, "dim");
      for (const hit of hits) ctx.print(hit, "file");
      ctx.print(`共 ${hits.length} 个匹配`, "dim");
    },
  },
  {
    name: "grep",
    usage: "grep [-i] <关键词> [路径]",
    desc: "在文章里搜索关键词（默认搜索当前目录）",
    group: "文件",
    async run(args, ctx) {
      const flags = args.filter((a) => a.startsWith("-"));
      const rest = args.filter((a) => !a.startsWith("-"));
      const keyword = rest[0];
      if (!keyword) return ctx.print("用法：grep [-i] <关键词> [路径]", "dim");
      const ignoreCase = flags.includes("i");
      const base = normalizePath(ctx.cwd, rest[1] ?? ".");
      const start = lookup(base);
      if (!start) return ctx.print(`grep: ${rest[1] ?? "."}: No such file or directory`, "err");
      const files: FileEntry[] = [];
      const walk = (node: Entry): void => {
        if (node.kind === "file") files.push(node);
        else node.children.forEach(walk);
      };
      walk(start);
      const needle = ignoreCase ? keyword.toLowerCase() : keyword;
      let matches = 0;
      for (const entry of files.slice(0, 300)) {
        let raw = "";
        try {
          raw = (await entry.load?.()) ?? "";
        } catch {
          continue;
        }
        const rows = raw.split("\n");
        for (let i = 0; i < rows.length && matches < 200; i += 1) {
          const row = rows[i]!;
          const hay = ignoreCase ? row.toLowerCase() : row;
          if (!hay.includes(needle)) continue;
          matches += 1;
          ctx.print(`${entry.path.replace(HOME, "~")}:${i + 1}: ${row.trim().slice(0, 160)}`, "plain");
        }
      }
      ctx.print(matches ? `共 ${matches} 处匹配` : `grep: 没有找到「${keyword}」`, matches ? "dim" : "err");
    },
  },
  {
    name: "open",
    usage: "open <应用|文件>",
    desc: "打开桌面应用（如 cards / secret）或在新标签打开文章页面",
    group: "应用",
    async run(args, ctx) {
      if (!args[0]) {
        return ctx.print(`用法：open <应用|文件>（可打开：${Object.keys(APP_ALIAS).join(", ")}）`, "dim");
      }
      const key = args[0];
      // 先按应用处理
      const appId = APP_ALIAS[key] ? key : Object.entries(APP_ALIAS).find(([, name]) => name === key)?.[0];
      if (appId) {
        emit("open-app", appId);
        return ctx.print(`正在打开应用：${APP_ALIAS[appId]}`, "ok");
      }
      // 再按文件处理：用浏览器新标签打开该文章页面
      const target = normalizePath(ctx.cwd, key);
      const entry = lookup(target);
      if (!entry) return ctx.print(`open: ${key}: 既不是应用也不是文件`, "err");
      if (entry.kind === "dir") return ctx.print(`open: ${key}: 是一个目录，用 ls 浏览或用 open <应用>`, "err");
      if (entry.url) {
        window.open(withBase(`/${entry.url}`), "_blank", "noopener");
        return ctx.print(`已在浏览器新标签打开：/${entry.url}`, "ok");
      }
      ctx.print(`open: ${key}: 该文件没有对应页面，试试 cat ${key}`, "err");
    },
  },
  {
    name: "apps",
    usage: "apps",
    desc: "列出可以 open 的桌面应用",
    group: "应用",
    run(_args, ctx) {
      ctx.print("可打开的应用（open <id>）", "head");
      for (const [id, name] of Object.entries(APP_ALIAS)) {
        ctx.print(`  ${id.padEnd(12)} ${name}`, "plain");
      }
    },
  },
  {
    name: "ps",
    usage: "ps",
    desc: "查看当前打开的桌面窗口",
    group: "桌面",
    run(_args, ctx) {
      const wins = props.listWindows?.() ?? [];
      if (!wins.length) return ctx.print("没有打开的窗口", "dim");
      ctx.print("  PID  ID           STATE      TITLE", "head");
      wins.forEach((win, index) => {
        ctx.print(
          `  ${String(index + 1).padEnd(4)} ${win.id.padEnd(12)} ${(win.minimized ? "minimized" : "running").padEnd(10)} ${win.title}`,
          "plain",
        );
      });
    },
  },
  {
    name: "kill",
    usage: "kill <窗口 id>",
    desc: "关闭桌面上打开的窗口（id 见 ps）",
    group: "桌面",
    run(args, ctx) {
      if (!args[0]) return ctx.print("用法：kill <窗口 id>（用 ps 查看）", "dim");
      const wins = props.listWindows?.() ?? [];
      const target = wins.find((w, i) => w.id === args[0] || String(i + 1) === args[0]);
      if (!target) return ctx.print(`kill: (${args[0]}) - 没有这个窗口`, "err");
      emit("close-window", target.id);
      ctx.print(`已关闭窗口：${target.id}`, "ok");
    },
  },
  {
    name: "wallpaper",
    usage: "wallpaper",
    desc: "切换桌面壁纸",
    group: "桌面",
    run(_args, ctx) {
      emit("cycle-wallpaper");
      ctx.print("壁纸已切换", "ok");
    },
  },
  {
    name: "exit",
    usage: "exit",
    desc: "关闭终端窗口",
    group: "桌面",
    run(_args, ctx) {
      ctx.print("logout", "dim");
      ctx.exit();
    },
  },
  {
    name: "echo",
    usage: "echo <文字>",
    desc: "输出文字（支持 $USER / $HOME / $PWD）",
    group: "系统",
    run(args, ctx) {
      const text = args
        .join(" ")
        .replace(/\$USER/g, userLabel.value)
        .replace(/\$HOME/g, HOME)
        .replace(/\$PWD/g, ctx.cwd);
      ctx.print(text);
    },
  },
  {
    name: "date",
    usage: "date",
    desc: "显示当前日期与时间",
    group: "系统",
    run(_args, ctx) {
      ctx.print(
        new Intl.DateTimeFormat("zh-CN", {
          dateStyle: "full",
          timeStyle: "medium",
        }).format(new Date()),
      );
    },
  },
  {
    name: "whoami",
    usage: "whoami",
    desc: "显示当前用户",
    group: "系统",
    run(_args, ctx) {
      ctx.print(userLabel.value);
    },
  },
  {
    name: "hostname",
    usage: "hostname",
    desc: "显示主机名",
    group: "系统",
    run(_args, ctx) {
      ctx.print(HOSTNAME);
    },
  },
  {
    name: "uname",
    usage: "uname [-a]",
    desc: "显示系统信息",
    group: "系统",
    run(args, ctx) {
      ctx.print(args.includes("-a") ? `Linux ${HOSTNAME} 6.8.0-os #1 SMP x86_64 GNU/Linux` : "Linux");
    },
  },
  {
    name: "uptime",
    usage: "uptime",
    desc: "显示本次会话已运行多久",
    group: "系统",
    run(_args, ctx) {
      const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
      ctx.print(` ${new Date().toTimeString().slice(0, 8)} up ${minutes} min,  1 user,  load average: 0.01, 0.02, 0.00`);
    },
  },
  {
    name: "history",
    usage: "history",
    desc: "显示输入过的命令",
    group: "系统",
    run(_args, ctx) {
      if (!cmdHistory.value.length) return ctx.print("还没有历史命令", "dim");
      cmdHistory.value.forEach((cmd, index) => ctx.print(`  ${String(index + 1).padStart(3)}  ${cmd}`, "plain"));
    },
  },
  {
    name: "neofetch",
    usage: "neofetch",
    desc: "以 ASCII 造型展示这台「系统」的配置",
    group: "系统",
    run(_args, ctx) {
      const logo = [
        "           .-/+oossssoo+/-.               ",
        "       `:+ssssssssssssssssss+:`           ",
        "     -+ssssssssssssssssssyyssss+-         ",
        "   .ossssssssssssssssssdMMMNysssso.       ",
        "  /ssssssssssshdmmNNmmyNMMMMhssssss/      ",
        " +ssssssssshmydMMMMMMMNddddyssssssss+     ",
        "/sssssssshNMMMyhhyyyyhmNMMMNhssssssss/    ",
        ".ssssssssdMMMNhsssssssssshNMMMdssssssss.  ",
        "+sssshhhyNMMNyssssssssssssyNMMMysssssss+  ",
        "ossyNMMMNyMMhsssssssssssssshmmmhssssssso  ",
        "+sssshhhyNMMNyssssssssssssyNMMMysssssss+  ",
        ".ssssssssdMMMNhsssssssssshNMMMdssssssss.  ",
        "/sssssssshNMMMyhhyyyyhdNMMMNhssssssss/    ",
        " +sssssssssdmydMMMMMMMMddddyssssssss+     ",
        "  /ssssssssssshdmNNNNmyNMMMMhssssss/      ",
        "   .ossssssssssssssssssdMMMNysssso.       ",
        "     -+ssssssssssssssssssyyssss+-         ",
        "       `:+ssssssssssssssssss+:`           ",
        "           .-/+oossssoo+/-.               ",
      ];
      const articles = (posts.value?.sortPostsByDate ?? []).filter(isArticlePost).length;
      const info = [
        `${userLabel.value}@${HOSTNAME}`,
        "-----------------",
        "OS: Weno's OS 24.04 LTS x86_64",
        `Host: Notes-Atlas (${articles} 篇文章)`,
        "Kernel: VitePress 1.6 + Teek",
        "Uptime: 本次会话",
        "Shell: os-term",
        "Resolution: 响应式视口",
        "DE: GNOME (Web 仿制)",
        "WM: DesktopOS",
        "Theme: Adwaita (light)",
        "Icons: Yaru-like (inline SVG)",
        "Terminal: os-term",
        "CPU: 浏览器主线程",
        "Memory: 知识卡片 + 私密文档 + 文章索引",
      ];
      const rows = Math.max(logo.length, info.length);
      for (let i = 0; i < rows; i += 1) {
        ctx.print(`${(logo[i] ?? " ".repeat(43)).padEnd(43)}  ${info[i] ?? ""}`, "plain");
      }
    },
  },
  {
    name: "man",
    usage: "man <命令>",
    desc: "查看某个命令的用法说明",
    group: "系统",
    run(args, ctx) {
      if (!args[0]) return ctx.print("你想看哪个命令的手册？用法：man <命令>", "dim");
      const def = COMMANDS.find((c) => c.name === args[0]);
      if (!def) return ctx.print(`man: 没有 ${args[0]} 的手册页`, "err");
      ctx.print(`${def.name.toUpperCase()}(1)               用户命令`, "head");
      ctx.print("", "plain");
      ctx.print("名称", "ok");
      ctx.print(`    ${def.name} - ${def.desc}`, "plain");
      ctx.print("", "plain");
      ctx.print("用法", "ok");
      ctx.print(`    ${def.usage}`, "plain");
    },
  },
  {
    name: "which",
    usage: "which <命令>",
    desc: "查看命令的路径",
    group: "系统",
    run(args, ctx) {
      const name = args[0];
      if (!name) return ctx.print("用法：which <命令>", "dim");
      if (COMMANDS.some((c) => c.name === name)) ctx.print(`/usr/bin/${name}`, "ok");
      else ctx.print(`which: no ${name} in (/usr/local/bin:/usr/bin:/bin)`, "err");
    },
  },
  {
    name: "sudo",
    usage: "sudo <命令>",
    desc: "以管理员身份执行（这台终端里并没有这个权限）",
    group: "系统",
    run(_args, ctx) {
      ctx.print(
        `${userLabel.value} is not in the sudoers file.  This incident will be reported.`,
        "err",
      );
    },
  },
  {
    name: "rm",
    usage: "rm <文件>",
    desc: "删除文件（文章目录是只读的，不会被删掉）",
    group: "文件",
    run(args, ctx) {
      if (!args[0]) return ctx.print("rm: 缺少操作数", "err");
      const target = normalizePath(ctx.cwd, args.filter((a) => !a.startsWith("-"))[0] ?? "");
      const entry = lookup(target);
      if (!entry) return ctx.print(`rm: cannot remove '${args[0]}': No such file or directory`, "err");
      ctx.print(`rm: cannot remove '${args[0]}': Read-only file system`, "err");
    },
  },
  {
    name: "mkdir",
    usage: "mkdir <目录>",
    desc: "新建目录（只读文件系统，不会真的创建）",
    group: "文件",
    run(args, ctx) {
      if (!args[0]) return ctx.print("mkdir: 缺少操作数", "err");
      ctx.print(`mkdir: cannot create directory '${args[0]}': Read-only file system`, "err");
    },
  },
];

function lsCommand(args: string[], ctx: CommandContext, forceLong: boolean): void {
  const { flags, target } = listTargetArg(args);
  const long = forceLong || flags.has("l");
  const path = normalizePath(ctx.cwd, target);
  const entry = lookup(path);
  if (!entry) return ctx.print(`ls: cannot access '${target}': No such file or directory`, "err");
  if (entry.kind === "file") {
    ctx.print(entry.name, "file");
    return;
  }
  const children = [...entry.children].sort((a, b) => a.name.localeCompare(b.name));
  if (!children.length) return;
  if (long) {
    ctx.print(`总计 ${children.length}`, "dim");
    for (const child of children) {
      const perm = child.kind === "dir" ? "drwxr-xr-x" : "-rw-r--r--";
      const dateText = child.kind === "file" && child.date ? child.date : "2026-12-19";
      const size = String(entrySize(child)).padStart(5);
      ctx.print(`${perm} 2 weno weno ${size} ${dateText} ${child.name}${child.kind === "dir" ? "/" : ""}`, child.kind === "dir" ? "dir" : "file");
    }
    return;
  }
  // 短格式：每个条目一行，目录蓝色、文件白色（颜色靠 kind 控制）
  for (const child of children) {
    ctx.print(`${child.name}${child.kind === "dir" ? "/" : ""}`, child.kind === "dir" ? "dir" : "file");
  }
}

async function sliceCommand(args: string[], ctx: CommandContext, count: number, mode: "head" | "tail"): Promise<void> {
  if (!args[0]) return ctx.print(`用法：${mode} [-n 行数] <文件>`, "dim");
  const target = normalizePath(ctx.cwd, args[0]);
  const entry = lookup(target);
  if (!entry) return ctx.print(`${mode}: ${args[0]}: No such file or directory`, "err");
  if (entry.kind === "dir") return ctx.print(`${mode}: ${args[0]}: Is a directory`, "err");
  const raw = (await entry.load?.()) ?? "";
  const rows = raw.split("\n");
  const slice = mode === "head" ? rows.slice(0, count) : rows.slice(-count);
  for (const row of slice) ctx.print(row);
}

/* ---------- 执行与交互 ---------- */
async function exec(raw: string): Promise<void> {
  const line = raw.trim();
  push(`weno@${HOSTNAME}:${displayCwd.value}$ ${line}`, "cmd");
  if (!line) return;
  cmdHistory.value.push(line);
  histIndex.value = -1;
  const [name, ...args] = line.split(/\s+/);
  const def = COMMANDS.find((c) => c.name === name);
  if (!def) {
    push(`${name}: command not found（输入 help 查看可用命令）`, "err");
    scrollToBottom();
    return;
  }
  try {
    await def.run(args, ctx);
  } catch (error) {
    push(`${name}: ${error instanceof Error ? error.message : String(error)}`, "err");
  }
  scrollToBottom();
}

function submit(): void {
  void exec(input.value);
  input.value = "";
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    submit();
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    if (!cmdHistory.value.length) return;
    histIndex.value = histIndex.value === -1 ? cmdHistory.value.length - 1 : Math.max(0, histIndex.value - 1);
    input.value = cmdHistory.value[histIndex.value] ?? "";
    return;
  }
  if (event.key === "ArrowDown") {
    event.preventDefault();
    if (histIndex.value === -1) return;
    histIndex.value += 1;
    if (histIndex.value >= cmdHistory.value.length) {
      histIndex.value = -1;
      input.value = "";
    } else input.value = cmdHistory.value[histIndex.value] ?? "";
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    complete();
    return;
  }
  if (event.ctrlKey && (event.key === "l" || event.key === "L")) {
    event.preventDefault();
    lines.value = [];
    return;
  }
  if (event.ctrlKey && (event.key === "c" || event.key === "C")) {
    event.preventDefault();
    push(`weno@${HOSTNAME}:${displayCwd.value}$ ${input.value}^C`, "cmd");
    input.value = "";
    scrollToBottom();
  }
}

function complete(): void {
  const value = input.value;
  const parts = value.split(/\s+/);
  const last = parts[parts.length - 1] ?? "";
  const baseDir = lookup(cwd.value);
  let candidates: string[] = [];
  if (parts.length <= 1) {
    candidates = COMMANDS.map((c) => c.name).filter((n) => n.startsWith(last));
  } else if (baseDir?.kind === "dir") {
    candidates = baseDir.children
      .map((child) => `${child.name}${child.kind === "dir" ? "/" : ""}`)
      .filter((n) => n.startsWith(last));
  }
  if (!candidates.length) return;
  // 公共前缀
  let prefix = candidates[0]!;
  for (const item of candidates) {
    while (!item.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  if (candidates.length === 1) {
    parts[parts.length - 1] = candidates[0]!;
    input.value = parts.join(" ");
  } else if (prefix.length > last.length) {
    parts[parts.length - 1] = prefix;
    input.value = parts.join(" ");
  }
}

function focusInput(): void {
  inputEl.value?.focus();
}

onMounted(() => {
  push(`Welcome to Ubuntu 24.04 LTS (Weno's OS · GNU/Linux 6.8.0-os x86_64)`, "ok");
  push("", "plain");
  push(" * 文档：https://blogs.lovetulin.cn/about", "dim");
  push(" * 输入 help 查看全部命令，ls 浏览文章目录，cat 阅读文章", "dim");
  push("", "plain");
  applyCwd(props.cwd);
  emit("title", `weno@${HOSTNAME}: ${displayCwd.value}`);
  focusInput();
  scrollToBottom();
});

watch(lines, scrollToBottom, { deep: true });
</script>

<template>
  <div class="term" @click="focusInput">
    <div class="term__bar">
      <span class="term__tab">
        <span class="term__tab-dot" aria-hidden="true"></span>
        weno@{{ HOSTNAME }}: {{ displayCwd }}
      </span>
      <span class="term__new" aria-hidden="true">＋</span>
    </div>

    <div ref="bodyEl" class="term__body">
      <div v-for="(line, index) in lines" :key="index" class="term__line" :class="`is-${line.kind ?? 'plain'}`">
        {{ line.text }}
      </div>

      <form class="term__input-row" @submit.prevent="submit">
        <span class="term__prompt">
          <span class="term__user">{{ userLabel }}@{{ HOSTNAME }}</span><span class="term__colon">:</span
          ><span class="term__path">{{ displayCwd }}</span><span class="term__dollar">$</span>
        </span>
        <input
          ref="inputEl"
          v-model="input"
          class="term__input"
          type="text"
          name="os-terminal-input"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          aria-label="终端命令输入"
          @keydown="onKeydown"
        />
      </form>
    </div>
  </div>
</template>

<style scoped>
.term {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #300a24; /* Ubuntu 终端紫 */
  color: #eeeeec;
  font-family: "Ubuntu Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13.5px;
  line-height: 1.55;
  cursor: text;
  user-select: text;
}

.term__bar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  padding: 0 8px;
  background: #2c001e;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-family: var(--vp-font-family-base, system-ui, sans-serif);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
}

.term__tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 100%;
  padding: 0 12px;
  background: #300a24;
  border-bottom: 2px solid #e95420; /* Ubuntu 橙 */
  color: #fff;
}

.term__tab-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #e95420;
}

.term__new {
  padding: 0 6px;
  font-size: 14px;
  opacity: 0.6;
}

.term__body {
  flex: 1;
  min-height: 0;
  padding: 10px 12px 16px;
  overflow-y: auto;
  scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
}

.term__line {
  white-space: pre-wrap;
  word-break: break-word;
}

.term__line.is-cmd {
  color: #ffffff;
  font-weight: 600;
}

.term__line.is-err {
  color: #ff7b72;
}

.term__line.is-ok {
  color: #8ae234;
}

.term__line.is-dim {
  color: #9a8aa8;
}

.term__line.is-head {
  color: #729fcf;
  font-weight: 700;
}

.term__line.is-dir {
  color: #729fcf;
  font-weight: 600;
}

.term__line.is-file {
  color: #eeeeec;
}

.term__line.is-link {
  color: #f9a825;
}

.term__input-row {
  display: flex;
  align-items: baseline;
  gap: 0;
  margin: 0;
}

.term__prompt {
  flex: none;
  white-space: pre;
}

.term__user {
  color: #8ae234;
  font-weight: 700;
}

.term__colon,
.term__dollar {
  color: #eeeeec;
}

.term__path {
  color: #729fcf;
  font-weight: 700;
}

.term__input {
  flex: 1;
  min-width: 0;
  height: 1.55em;
  padding: 0 0 0 6px;
  border: 0;
  background: transparent;
  color: #fff;
  font: inherit;
  outline: none;
  caret-color: #fff;
}
</style>
