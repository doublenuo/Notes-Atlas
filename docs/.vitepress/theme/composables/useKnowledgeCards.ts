import { computed } from "vue";
import type { Component } from "vue";
import {
  assembleKnowledgeCards,
  cardFromPageData,
  normalizeRel,
} from "../../plugins/knowledgeCardsCore.js";

type CardPageData = {
  title?: string;
  relativePath?: string;
  frontmatter?: Record<string, unknown>;
};

type CardModule = {
  default?: Component;
  __pageData?: CardPageData;
};

type AssembledCards = ReturnType<typeof assembleKnowledgeCards>;

/**
 * 知识卡片数据源。
 *
 * 卡片 md 按 VitePress 页面模块引入（`import.meta.glob` 不带 query）：VitePress 已经把
 * 它们编译成带渲染函数的组件，卡片墙展开答案时直接渲染该组件 —— 公式、代码高亮、
 * wikilink、图片尺寸等全部走站点真实渲染管线，组件里不再实现第二套 markdown 渲染。
 *
 * 卡片识别 / 分组 / 排序全部来自 frontmatter（`type: card`、`categories`、`date`），
 * 不再需要索引文件；README 是说明文档，被 config.ts 的 srcExclude 排除，glob 用负向模式跳过它
 * （否则 Vite 不知道如何处理原始 md）。
 */
const cardModules = import.meta.glob(
  ["/06.知识卡片/**/*.md", "!/06.知识卡片/README.md"],
  { eager: true },
) as Record<string, CardModule>;

type KnowledgeCardsData = Omit<AssembledCards, "groups"> & {
  /** 分组条目额外挂上渲染组件（卡片墙展开答案时直接渲染） */
  groups: Array<
    Omit<AssembledCards["groups"][number], "cards"> & {
      cards: Array<AssembledCards["groups"][number]["cards"][number] & { component?: Component }>;
    }
  >;
  components: Record<string, Component | undefined>;
};

let cached: KnowledgeCardsData | null = null;

const load = (): KnowledgeCardsData => {
  if (cached) return cached;

  const cards = [];
  const components: Record<string, Component | undefined> = {};
  for (const [key, mod] of Object.entries(cardModules)) {
    const card = cardFromPageData(key, mod.__pageData ?? {});
    cards.push(card);
    components[card.relPath] = mod.default;
  }

  const assembled = assembleKnowledgeCards({ cards });

  cached = {
    ...assembled,
    // 卡片墙展开答案时直接 <component :is="card.component" />，这里把组件挂到条目上
    groups: assembled.groups.map((group) => ({
      ...group,
      cards: group.cards.map((card) => ({ ...card, component: components[card.relPath] })),
    })),
    components,
  };
  return cached;
};

export function useKnowledgeCards() {
  const data = computed(load);

  return {
    data,
    /** 按 categories 分好的分组（分组名排序，「未分类」在最后） */
    groups: computed(() => data.value.groups),
    /** 当前页面是不是一张卡片（不是则返回 null）；传 page.filePath（源文件路径） */
    findCard: (relativePath: string) =>
      data.value.cardByRel[normalizeRel(relativePath)] ?? null,
    /** 这张卡片出现在哪些分组（即它的 categories，多个） */
    groupsOf: (relativePath: string) =>
      data.value.groupTitlesByRel[normalizeRel(relativePath)] ?? [],
  };
}
