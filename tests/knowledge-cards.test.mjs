import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectPages } from "../docs/.vitepress/permalinks.ts";
import {
  CARDS_DIR,
  CARDS_INDEX_FILE,
  UNFILED_TITLE,
  assembleKnowledgeCards,
  buildCard,
  buildKnowledgeCards,
  cardFromPageData,
  extractSummary,
  formatQid,
  isCardFile,
  isIndexFile,
  parseCardIndex,
  parseFreq,
  parseFrontmatter,
  parseLevel,
  resolveCardTarget,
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

test("parseCardIndex：标题分组 + [[卡片]] 顺序 + 备注 + 分组说明", () => {
  const { groups } = parseCardIndex(`# 知识地图

## 学习方法

把知识真正装进脑子。

- [[费曼技巧]] 讲给外行听
- [[刻意练习]]

## 机器学习

- [[过拟合|别学太满]] 训练集完美不是真学会
`);

  assert.deepEqual(
    groups.map((g) => g.title),
    ["学习方法", "机器学习"],
    "# 知识地图 没有条目，不应留下空分组",
  );
  assert.equal(groups[0].desc, "把知识真正装进脑子。");
  assert.deepEqual(
    groups[0].items.map((i) => i.target),
    ["费曼技巧", "刻意练习"],
  );
  assert.equal(groups[0].items[0].note, "讲给外行听");
  assert.equal(groups[0].items[1].note, "");
  assert.equal(groups[1].items[0].alias, "别学太满");
  assert.equal(groups[1].items[0].note, "训练集完美不是真学会");
});

test("parseCardIndex：一行多个引用、无标题前缀条目、围栏代码、#小节", () => {
  const { groups } = parseCardIndex(`- [[甲]]、[[乙]]

## 模型

\`\`\`md
- [[这段示例不该被解析]]
\`\`\`

- [[库/PPO#策略更新]] 路径目标

写卡片用 \`[[卡片名]]\` 这种写法
`);

  assert.equal(groups[0].title, "", "第一条引用前没有标题时归入未分组");
  assert.deepEqual(
    groups[0].items.map((i) => i.target),
    ["甲", "乙"],
  );
  assert.deepEqual(
    groups[1].items.map((i) => i.target),
    ["库/PPO"],
    "围栏代码里的 [[...]] 不解析，#小节 只取目标段",
  );
  assert.equal(groups[1].items.length, 1, "行内代码里的 [[卡片名]] 只是写法示例，不算引用");
});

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

test("buildCard：frontmatter 全部可省略，标题/摘要/标签都有回退", () => {
  const bare = buildCard("06.知识卡片/过拟合.md", "# 过拟合\n\n模型把噪声也学成了规律。\n");
  assert.equal(bare.title, "过拟合", "无 frontmatter 时用 H1 作标题");
  assert.equal(bare.summary, "模型把噪声也学成了规律。");
  assert.deepEqual(bare.tags, []);
  assert.equal(bare.url, `cards/${slugify("过拟合")}`);

  const full = buildCard(
    "06.知识卡片/费曼技巧.md",
    `---
title: 费曼技巧
tags: [学习方法, 思维模型]
summary: 讲给外行听
---

正文`,
  );
  assert.equal(full.title, "费曼技巧");
  assert.deepEqual(full.tags, ["学习方法", "思维模型"]);
  assert.equal(full.summary, "讲给外行听");

  const noTitle = buildCard("06.知识卡片/my-card.md", "只有正文");
  assert.equal(noTitle.title, "my-card", "标题回退文件名");
  assert.equal(noTitle.summary, "只有正文", "摘要回退正文");

  const explicit = buildCard(
    "06.知识卡片/费曼技巧.md",
    "---\npermalink: /cards/feynman\n---\n正文",
  );
  assert.equal(explicit.url, "cards/feynman");
});

test("buildCard：面试题元数据 level / freq / qid / type", () => {
  const card = buildCard(
    "06.知识卡片/手写Softmax.md",
    `---
title: 手写 Softmax
level: l2
freq: 18
qid: Q43
type: code
---

正文`,
  );
  assert.equal(card.level, "L2", "小写 l2 归一成 L2");
  assert.equal(card.freq, 18);
  assert.equal(card.freqLabel, "🔥×18");
  assert.equal(card.qidNumber, 43);
  assert.equal(card.kind, "code");

  const plain = buildCard("06.知识卡片/PPO.md", "---\ntitle: PPO\n---\n正文");
  assert.equal(plain.level, "", "没写难度就不显示");
  assert.equal(plain.freqLabel, "");
  assert.equal(plain.qidNumber, null, "没写 qid 交给自动编号");
  assert.equal(plain.kind, "qa");

  assert.equal(parseLevel("3"), "L3");
  assert.equal(parseLevel("L9"), "");
  assert.deepEqual(parseFreq("🔥×12"), { count: 12, label: "🔥×12" });
  assert.deepEqual(parseFreq("高频"), { count: 0, label: "高频" });
  assert.equal(formatQid(7), "Q07");
});

test("assembleKnowledgeCards：题号按顺序全局连续，显式 qid 优先且不撞号", () => {
  const cards = [
    buildCard("06.知识卡片/甲.md", "---\ntitle: 甲\nqid: 3\n---\n正文"),
    buildCard("06.知识卡片/乙.md", "---\ntitle: 乙\n---\n正文"),
    buildCard("06.知识卡片/丙.md", "---\ntitle: 丙\n---\n正文"),
  ];
  const data = assembleKnowledgeCards({
    cards,
    indexRaw: `## 卷一\n\n- [[甲]]\n- [[乙]]\n\n## 卷二\n\n- [[丙]]\n`,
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
    "题号跨分组连续，自动编号跳过已占用",
  );
  assert.equal(data.cardByRel["06.知识卡片/甲.md"].qid, "Q03", "独立页导航也能拿到题号");
});

test("assembleKnowledgeCards：同一道题出现在两卷，题号共用、锚点不重复", () => {
  const cards = [
    buildCard("06.知识卡片/甲.md", "---\ntitle: 甲\n---\n正文"),
    buildCard("06.知识卡片/乙.md", "---\ntitle: 乙\n---\n正文"),
  ];
  const data = assembleKnowledgeCards({
    cards,
    indexRaw: `## 卷一\n\n- [[甲]]\n\n## 卷二\n\n- [[甲]] 再看一次\n- [[乙]]\n`,
  });

  assert.deepEqual(
    data.groups[0].cards.map((c) => c.qid),
    ["Q01"],
  );
  assert.deepEqual(
    data.groups[1].cards.map((c) => [c.title, c.qid, c.anchor]),
    [
      ["甲", "Q01", "q01-2"],
      ["乙", "Q02", "q02"],
    ],
    "重复出现的卡片共用题号，但锚点要唯一",
  );
  assert.equal(data.total, 2, "同一张卡片只算一道题");
  assert.deepEqual(data.groupTitlesByRel["06.知识卡片/甲.md"], ["卷一", "卷二"]);
});

test("assembleKnowledgeCards：type=code 计入手撕代码统计", () => {
  const data = assembleKnowledgeCards({
    cards: [
      buildCard("06.知识卡片/甲.md", "---\ntitle: 甲\n---\n正文"),
      buildCard("06.知识卡片/乙.md", "---\ntitle: 乙\ntype: code\n---\n正文"),
    ],
    indexRaw: "## 卷一\n\n- [[甲]]\n- [[乙]]\n",
  });
  assert.equal(data.codeCount, 1);
  assert.equal(data.groups[0].cards[1].kind, "code");
});

test("cardFromPageData：与 buildCard 同字段（站点从 pageData 构造的元数据不分叉）", () => {
  const raw = `---
title: 手写 Softmax
level: L1
freq: 12
type: code
tags: [手撕代码]
permalink: /cards/handwrite-softmax
---

# 手写 Softmax

正文`;
  const fromRaw = buildCard("06.知识卡片/手写Softmax.md", raw);
  const fromPageData = cardFromPageData("06.知识卡片/手写Softmax.md", {
    title: "手写 Softmax",
    relativePath: "cards/handwrite-softmax.md",
    frontmatter: parseFrontmatter(raw).data,
  });

  for (const key of ["relPath", "title", "url", "tags", "level", "freq", "freqLabel", "qidNumber", "kind"]) {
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

test("buildKnowledgeCards：分组顺序、未归档、未找到引用", () => {
  const data = buildKnowledgeCards({
    [`/${CARDS_DIR}/${CARDS_INDEX_FILE}`]: `## 一组\n\n- [[甲]] 备注\n- [[不存在]]\n`,
    [`/${CARDS_DIR}/甲.md`]: "---\ntitle: 甲\ntags: [x]\n---\n甲的正文",
    [`/${CARDS_DIR}/乙.md`]: "---\ntitle: 乙\n---\n乙的正文",
    [`/${CARDS_DIR}/README.md`]: "说明文档，不应成为卡片",
  });

  assert.equal(data.total, 2, "README 与知识地图都不是卡片");
  assert.deepEqual(
    data.groups.map((g) => g.title),
    ["一组", UNFILED_TITLE],
  );
  assert.deepEqual(
    data.groups[0].cards.map((c) => c.title),
    ["甲"],
  );
  assert.equal(data.groups[0].cards[0].note, "备注");
  assert.deepEqual(
    data.groups[0].missing.map((m) => m.target),
    ["不存在"],
  );
  assert.deepEqual(
    data.groups[1].cards.map((c) => c.title),
    ["乙"],
    "没写进知识地图的卡片落到未归档",
  );
  assert.deepEqual(data.groupTitlesByRel[`${CARDS_DIR}/甲.md`], ["一组"]);
  assert.deepEqual(data.tags, ["x"]);
});

test("buildKnowledgeCards：没有知识地图时所有卡片落到未归档", () => {
  const data = buildKnowledgeCards({
    [`/${CARDS_DIR}/乙.md`]: "---\ntitle: 乙\n---\n正文",
    [`/${CARDS_DIR}/甲.md`]: "---\ntitle: 甲\n---\n正文",
  });

  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].title, UNFILED_TITLE);
  assert.deepEqual(
    data.groups[0].cards.map((c) => c.title),
    ["甲", "乙"],
    "未归档按标题排序",
  );
});

test("resolveCardTarget：文件名 / title / 路径 / 未命中", () => {  const cards = [
    buildCard("06.知识卡片/PPO.md", "---\ntitle: 近端策略优化\n---\n正文"),
  ];
  assert.equal(resolveCardTarget("PPO", cards)?.title, "近端策略优化");
  assert.equal(resolveCardTarget("PPO.md", cards)?.title, "近端策略优化");
  assert.equal(resolveCardTarget("近端策略优化", cards)?.title, "近端策略优化");
  assert.equal(resolveCardTarget("06.知识卡片/PPO", cards)?.title, "近端策略优化");
  assert.equal(resolveCardTarget("不存在", cards), null);
});

test("isCardFile / isIndexFile / toList", () => {
  assert.ok(isCardFile("06.知识卡片/费曼技巧.md"));
  assert.ok(!isCardFile("06.知识卡片/README.md"));
  assert.ok(!isCardFile("06.知识卡片/知识地图.md"));
  assert.ok(!isCardFile("02.学习笔记/000.强化学习基础.md"));
  assert.ok(isIndexFile("/06.知识卡片/知识地图.md"));
  assert.deepEqual(toList("a, b"), ["a", "b"]);
  assert.deepEqual(toList(["a", " "]), ["a"]);
});

test("真实仓库：卡片 URL 与 permalinks.collectPages 保持一致", () => {
  const sources = docsCards();
  const { cards } = buildKnowledgeCards(sources);
  assert.ok(cards.length >= 2, "docs/06.知识卡片 下应有示例卡片");

  const urlByRel = new Map(collectPages(DOCS).map((p) => [p.rel, p.url]));
  for (const card of cards) {
    assert.equal(
      card.url,
      urlByRel.get(card.relPath),
      `卡片 ${card.relPath} 的 URL 派生结果应与 collectPages 一致`,
    );
  }
});

test("真实仓库：知识地图与 README 不生成页面，且示例地图没有断引用", () => {
  const rels = collectPages(DOCS).map((p) => p.rel);
  assert.ok(!rels.includes(`${CARDS_DIR}/${CARDS_INDEX_FILE}`), "知识地图不应进页面清单");
  assert.ok(!rels.includes(`${CARDS_DIR}/README.md`), "README 不应进页面清单");
  assert.ok(rels.some((rel) => isCardFile(rel)), "卡片自身要生成页面");

  const data = buildKnowledgeCards(docsCards());
  for (const group of data.groups) {
    assert.deepEqual(group.missing, [], `分组「${group.title}」里有未命中的卡片引用`);
  }
  assert.ok(
    !data.groups.some((g) => g.title === UNFILED_TITLE),
    "仓库里的示例卡片都写进了知识地图",
  );
});
