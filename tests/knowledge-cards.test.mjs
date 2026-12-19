import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectPages } from "../docs/.vitepress/permalinks.ts";
import {
  CARDS_DIR,
  UNCATEGORIZED_TITLE,
  assembleKnowledgeCards,
  buildCard,
  buildKnowledgeCards,
  cardFromPageData,
  extractSummary,
  formatQid,
  isCardFile,
  parseFreq,
  parseFrontmatter,
  parseLevel,
  slugify,
  toList,
} from "../docs/.vitepress/plugins/knowledgeCardsCore.js";

const docsCards = () => {
  const dir = join(DOCS, CARDS_DIR);
  const sources = {};
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    sources[`/${CARDS_DIR}/${name}`] = readFileSync(join(dir, name), "utf8");
  }
  return sources;
};

/** 造一张卡片（写进 assembleKnowledgeCards 的最小输入） */
const card = (name, frontmatter) =>
  buildCard(`${CARDS_DIR}/${name}.md`, `---\n${frontmatter}\n---\n\n正文`);

test("parseFrontmatter：标量 / 行内列表 / 块列表 / 无 frontmatter", () => {
  const block = parseFrontmatter(`---
title: "费曼技巧"
tags:
  - 学习方法
  - 思维模型
summary: 摘要
---

正文`);
  assert.equal(block.data.title, "费曼技巧");
  assert.deepEqual(block.data.tags, ["学习方法", "思维模型"]);
  assert.equal(block.body.trim(), "正文");

  const inline = parseFrontmatter(`---
tags: [a, b]
---
正文`);
  assert.deepEqual(inline.data.tags, ["a", "b"]);

  const none = parseFrontmatter("# 只有正文");
  assert.deepEqual(none.data, {});
  assert.equal(none.body, "# 只有正文");
});

test("buildCard：type 决定是不是卡片，标题/摘要/标签都能回退", () => {
  const bare = buildCard(`${CARDS_DIR}/示例.md`, "# 过拟合\n\n模型把噪声也学成了规律。\n");
  assert.equal(bare.title, "过拟合", "无 frontmatter 时用 H1 作标题");
  assert.equal(bare.summary, "模型把噪声也学成了规律。");
  assert.deepEqual(bare.tags, []);
  assert.equal(bare.isCard, false, "没写 type: card 不算卡片");
  assert.equal(bare.url, `cards/${slugify("过拟合")}`);

  const full = buildCard(
    `${CARDS_DIR}/费曼技巧.md`,
    `---
title: 费曼技巧
type: card
categories:
  - 学习方法
  - 思维模型
tags: [学习方法, 思维模型]
summary: 讲给外行听
date: 2026-12-17 15:32:05
---

正文`,
  );
  assert.equal(full.title, "费曼技巧");
  assert.equal(full.isCard, true);
  assert.deepEqual(full.categories, ["学习方法", "思维模型"]);
  assert.deepEqual(full.tags, ["学习方法", "思维模型"]);
  assert.equal(full.summary, "讲给外行听");
  assert.equal(full.date, "2026-12-17 15:32:05");

  const noTitle = buildCard(`${CARDS_DIR}/my-card.md`, "只有正文");
  assert.equal(noTitle.title, "my-card", "标题回退文件名");
  assert.equal(noTitle.summary, "只有正文", "摘要回退正文");

  const explicit = buildCard(
    `${CARDS_DIR}/费曼技巧.md`,
    "---\npermalink: /cards/feynman\n---\n正文",
  );
  assert.equal(explicit.url, "cards/feynman");
});

test("buildCard：categories 支持单值 / 单数 category，kind 与题号", () => {
  const single = card("单值", "title: 甲\ntype: card\ncategories: 强化学习基础");
  assert.deepEqual(single.categories, ["强化学习基础"]);

  const legacy = card("单数", "title: 乙\ntype: card\ncategory: 机器人学基础");
  assert.deepEqual(legacy.categories, ["机器人学基础"], "兼容单数 category 写法");

  const code = card(
    "手撕",
    "title: 手写 Softmax\ntype: card\nkind: code\nlevel: l2\nfreq: 18\nqid: Q43",
  );
  assert.equal(code.kind, "code");
  assert.equal(code.level, "L2", "小写 l2 归一成 L2");
  assert.equal(code.freqLabel, "🔥×18");
  assert.equal(code.qidNumber, 43);

  const plain = card("普通", "title: PPO\ntype: card");
  assert.equal(plain.kind, "qa");
  assert.equal(plain.level, "");
  assert.equal(plain.freqLabel, "");
  assert.equal(plain.qidNumber, null);

  assert.equal(parseLevel("3"), "L3");
  assert.equal(parseLevel("L9"), "");
  assert.deepEqual(parseFreq("🔥×12"), { count: 12, label: "🔥×12" });
  assert.deepEqual(parseFreq("高频"), { count: 0, label: "高频" });
  assert.equal(formatQid(7), "Q07");
});

test("assembleKnowledgeCards：只收 type: card，按 categories 分组、未分类排最后", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("甲", "title: 甲\ntype: card\ncategories:\n  - 强化学习\ndate: 2026-12-02"),
      card("乙", "title: 乙\ntype: card\ncategories:\n  - 机器人学\ndate: 2026-12-03"),
      card("丙", "title: 丙\ntype: card"),
      card("非卡片", "title: 只是普通文章"),
    ],
  });

  assert.equal(data.total, 3, "没写 type: card 的文件不进卡片墙");
  assert.deepEqual(
    data.groups.map((group) => group.title),
    ["机器人学", "强化学习", UNCATEGORIZED_TITLE],
  );
  assert.deepEqual(
    data.groups[2].cards.map((c) => c.title),
    ["丙"],
    "没写 categories 的落在未分类",
  );
});

test("assembleKnowledgeCards：分组按中文拼音排序（机器人学 < 强化学习）", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("乙", "title: 乙\ntype: card\ncategories: 强化学习"),
      card("甲", "title: 甲\ntype: card\ncategories: 机器人学"),
    ],
  });
  assert.deepEqual(
    data.groups.map((g) => g.title),
    ["机器人学", "强化学习"],
  );
});

test("assembleKnowledgeCards：组内按 date 倒序，无 date 排最后", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("旧", "title: 旧\ntype: card\ncategories: 一组\ndate: 2026-11-01"),
      card("新", "title: 新\ntype: card\ncategories: 一组\ndate: 2026-12-10"),
      card("无日期", "title: 无日期\ntype: card\ncategories: 一组"),
    ],
  });
  assert.deepEqual(
    data.groups[0].cards.map((c) => c.title),
    ["新", "旧", "无日期"],
  );
});

test("assembleKnowledgeCards：题号按分组与组内顺序连续分配，显式 qid 优先不撞号", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("甲", "title: 甲\ntype: card\ncategories: A组\ndate: 2026-12-05\nqid: 3"),
      card("乙", "title: 乙\ntype: card\ncategories: A组\ndate: 2026-12-04"),
      card("丙", "title: 丙\ntype: card\ncategories: B组"),
    ],
  });

  assert.deepEqual(
    data.groups[0].cards.map((c) => [c.title, c.qid, c.anchor]),
    [
      ["甲", "Q03", "q03"],
      ["乙", "Q01", "q01"],
    ],
    "显式 qid:3 先占 Q03，自动编号从最小空号开始",
  );
  assert.deepEqual(
    data.groups[1].cards.map((c) => [c.title, c.qid]),
    [["丙", "Q02"]],
    "题号跨分组连续并跳过已占用",
  );
  assert.equal(data.cardByRel[`${CARDS_DIR}/甲.md`].qid, "Q03", "独立页导航也能拿到题号");
});

test("assembleKnowledgeCards：多分类卡片共用题号、锚点不重复；kind=code 计数", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("甲", "title: 甲\ntype: card\ncategories:\n  - A组\n  - B组"),
      card("乙", "title: 乙\ntype: card\ncategories: B组\nkind: code"),
    ],
  });

  assert.deepEqual(
    data.groups[0].cards.map((c) => [c.title, c.qid, c.anchor]),
    [["甲", "Q01", "q01"]],
  );
  assert.deepEqual(
    data.groups[1].cards.map((c) => [c.title, c.qid, c.anchor]),
    [
      ["甲", "Q01", "q01-2"],
      ["乙", "Q02", "q02"],
    ],
    "多分类卡片共用题号，但锚点唯一",
  );
  assert.equal(data.total, 2, "同一张卡片只算一道题");
  assert.deepEqual(data.groupTitlesByRel[`${CARDS_DIR}/甲.md`], ["A组", "B组"]);
  assert.equal(data.codeCount, 1);
});

test("assembleKnowledgeCards：secret 卡片不显示在卡片墙", () => {
  const data = assembleKnowledgeCards({
    cards: [
      card("公开", "title: 公开\ntype: card\ncategories: A组"),
      card("私密", "title: 私密\ntype: card\ncategories: A组\nsecret: true"),
    ],
  });
  assert.equal(data.total, 1);
  assert.deepEqual(
    data.groups.map((g) => g.cards.map((c) => c.title)),
    [["公开"]],
  );
});

test("cardFromPageData：与 buildCard 同字段（站点从 pageData 构造的元数据不分叉）", () => {
  const raw = `---
title: 手写 Softmax
type: card
kind: code
categories: 手撕代码
level: L1
freq: 12
tags: [手撕代码]
permalink: /cards/handwrite-softmax
date: 2026-12-17 15:32:05
---

# 手写 Softmax

正文`;
  const fromRaw = buildCard(`${CARDS_DIR}/手写Softmax.md`, raw);
  const fromPageData = cardFromPageData(`${CARDS_DIR}/手写Softmax.md`, {
    title: "手写 Softmax",
    relativePath: "cards/handwrite-softmax.md",
    frontmatter: parseFrontmatter(raw).data,
  });

  for (const key of [
    "relPath",
    "title",
    "url",
    "tags",
    "level",
    "freq",
    "freqLabel",
    "kind",
    "isCard",
    "categories",
    "date",
    "qidNumber",
  ]) {
    assert.deepEqual(fromPageData[key], fromRaw[key], `字段 ${key} 应与 buildCard 一致`);
  }
});

test("extractSummary：剥掉 markdown 语法并截断", () => {
  const summary = extractSummary(
    "```js\nconst a = 1\n```\n\n# 标题\n\n**加粗** 文字与 [链接](https://x.com)，还有 [[卡片|别名]]。",
    40,
  );
  assert.ok(!summary.includes("const a"), "代码块不进摘要");
  assert.ok(!summary.includes("标题"), "标题不进摘要");
  assert.ok(summary.includes("加粗 文字与 链接"), summary);
  assert.ok(summary.includes("别名"), "wikilink 用别名显示");
  assert.ok(extractSummary("很长".repeat(100), 10).endsWith("…"));
});

test("buildKnowledgeCards：从原文仓库直接组装（README 不算卡片）", () => {
  const data = buildKnowledgeCards({
    [`/${CARDS_DIR}/甲.md`]: "---\ntitle: 甲\ntype: card\ncategories: 一组\n---\n正文",
    [`/${CARDS_DIR}/乙.md`]: "---\ntitle: 乙\ntype: card\n---\n正文",
    [`/${CARDS_DIR}/README.md`]: "# 说明文档",
    [`/${CARDS_DIR}/普通.md`]: "---\ntitle: 普通\n---\n正文",
  });

  assert.equal(data.total, 2, "README 与未标 type: card 的都不算卡片");
  assert.deepEqual(
    data.groups.map((g) => g.title),
    ["一组", UNCATEGORIZED_TITLE],
  );
  assert.equal(isCardFile(`${CARDS_DIR}/甲.md`), true);
  assert.equal(isCardFile(`${CARDS_DIR}/README.md`), false);
  assert.equal(isCardFile("02.学习笔记/某篇.md"), false);
  assert.deepEqual(toList("a, b"), ["a", "b"]);
});

test("真实仓库：示例卡片都是 type: card 且有 categories，URL 与 collectPages 一致", () => {
  const sources = docsCards();
  const cards = Object.entries(sources)
    .filter(([key]) => isCardFile(key))
    .map(([key, raw]) => buildCard(key, raw));
  assert.ok(cards.length >= 3, "docs/06.知识卡片 下应有示例卡片");
  for (const item of cards) {
    assert.equal(item.isCard, true, `${item.relPath} 应写 type: card`);
    assert.ok(item.categories.length > 0, `${item.relPath} 应写 categories`);
  }

  const urlByRel = new Map(collectPages(DOCS).map((page) => [page.rel, page.url]));
  for (const item of cards) {
    assert.equal(
      item.url,
      urlByRel.get(item.relPath),
      `卡片 ${item.relPath} 的 URL 派生结果应与 collectPages 一致`,
    );
  }

  const data = buildKnowledgeCards(sources);
  assert.equal(data.total, cards.length);
});

test("真实仓库：知识地图已移除，卡片墙全部由 frontmatter 驱动", () => {
  assert.equal(existsSync(join(DOCS, CARDS_DIR, "知识地图.md")), false, "不再需要知识地图");
  const rels = collectPages(DOCS).map((page) => page.rel);
  assert.ok(!rels.includes(`${CARDS_DIR}/README.md`), "README 不应进页面清单");
  assert.ok(!rels.includes(`${CARDS_DIR}/知识地图.md`));
  assert.ok(rels.some((rel) => isCardFile(rel)), "卡片自身要生成页面");

  const cards = readdirSync(join(DOCS, CARDS_DIR)).filter(
    (name) => name.endsWith(".md") && name !== "README.md",
  );
  for (const name of cards) {
    const raw = readFileSync(join(DOCS, CARDS_DIR, name), "utf8");
    assert.match(raw, /^type:\s*card\s*$/m, `${name} 应写 type: card`);
  }
});
