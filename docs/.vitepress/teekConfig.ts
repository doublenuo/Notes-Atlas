import { defineTeekConfig } from "vitepress-theme-teek/config";
import { version } from "vitepress-theme-teek/es/version";
import { categoryIcon, tagIcon, topArticleIcon, rocketIcon } from "vitepress-theme-teek/icons";
import { loadEnv } from "vite";

// VitePress does not reliably populate process.env from .env before evaluating
// this imported theme config, so load the local env file explicitly.
const localEnv = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");
import { fileURLToPath } from "node:url";
import { imageUrl } from "./plugins/imageSource.js";
import { collectSecretDocs } from "./plugins/secretDocs.js";
import { BANNER_IMAGE_URL, BASE, IS_PAGES, IS_PREVIEW } from "./site";

/** 私密文档（frontmatter secret: true）：不进归档/标签/最近更新/目录页 */
const SECRET_DOCS = collectSecretDocs(fileURLToPath(new URL("..", import.meta.url)));

const formatNumericTitle = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (/^\d{8}$/.test(text)) {
    return text.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
  }
  return text;
};

/** 目录页条目（catalogueItemResolved 的入参/返回值结构） */
interface CatalogueItem {
  title: string;
  url?: string;
  children?: CatalogueItem[];
}

/**
 * 朋友圈碎片所在目录（02.moments 下除 index 外的文件）的条目 URL 前缀。
 * 这些碎片由 MomentsTimeline.vue 构建时聚合，不生成独立页面，
 * 不能作为 /essays 目录页的条目出现（点进去是 404）。
 * 与 config.ts 的 srcExclude、permalinks.ts 的 collectPages 三处口径一致。
 */
const MOMENT_FRAGMENT_URL_PREFIX = "/04.随笔/02.moments/";

/**
 * 目录页条目修正，作用于全站所有 catalogue 页，每一层目录都会调用（需幂等）：
 *  1. 剥掉结尾的 /index（.html）：vitepress-plugin-catalogue 生成条目 URL 时只去
 *     .md 后缀，而本站 index 页经 rewrites 落成 <url>/index.md，实际 URL 是 /xxx，
 *     不修正会产出 /xxx/index 死链（如 /moments/index、/essays/index）。
 *  2. 剔除朋友圈碎片条目。
 *  3. 碎片剔除后若某分组空了（如没有朋友圈入口时的内层目录），整组移除。
 */
const pruneCatalogue = (items: CatalogueItem[]): CatalogueItem[] => {
  const result: CatalogueItem[] = [];
  for (const item of items) {
    if (item.children) {
      const children = pruneCatalogue(item.children);
      if (!children.length) continue;
      result.push({ ...item, children });
      continue;
    }
    if (item.url?.startsWith(MOMENT_FRAGMENT_URL_PREFIX)) continue;
    result.push({ ...item, url: item.url?.replace(/\/index(\.html)?$/, "") });
  }
  return result;
};

export const teekConfig = defineTeekConfig({
  teekTheme: true,
  teekHome: true,
  vpHome: true,
  loading: "拼命加载中...",
  anchorScroll: true,
  sidebarTrigger: true,
  pageStyle: "default",
  themeSize: "default",
  homeCardListPosition: "right",
  homeCardSort: ["topArticle", "category", "tag", "friendLink", "docAnalysis"],
  viewTransition: {
    enabled: true,
    mode: "out-in",
    duration: 400,
    easing: "ease-in-out",
  },
  themeEnhance: {
    enabled: true,
    position: "top",
    layoutSwitch: {
      defaultMode: "bothWidthAdjustable",
      defaultDocMaxWidth: 88,
      defaultPageMaxWidth: 94,
    },
    themeColor: {
      // 默认主题色：扩展主题色板的第一个「紫罗兰」（#7166f0）
      defaultColorName: "violet",
      defaultSpread: false,
      disabledInMobile: false,
      // 完全自定义，不使用主题内置色板：隐藏 VitePress 主题 / ElementPlus 主题两组，
      // 只显示下方的内置主题色板与扩展主题色板
      // 注意：1.5.6 该开关语义为 true=不使用内置色板（与 1.6.2 相反）
      customize: true,
      append: [
        {
          // value 沿用主题内置标识，选中后仍由主题 CSS 变量取色；此处 color 仅用于色块预览
          label: "内置主题色板",
          tip: "内置主题色板",
          options: [
            { label: "VP 预设", value: "vp-default", color: "#3451b2" },
            { label: "VP 绿", value: "vp-green", color: "#18794e" },
            { label: "VP 黄", value: "vp-yellow", color: "#915930" },
            { label: "VP 红", value: "vp-red", color: "#b8272c" },
            { label: "EP 蓝", value: "ep-blue", color: "#409eff" },
            { label: "EP 绿", value: "ep-green", color: "#67c23a" },
            { label: "EP 黄", value: "ep-yellow", color: "#e6a23c" },
            { label: "EP 红", value: "ep-red", color: "#f56c6c" },
          ],
        },
        {
          // 前 24 个与 vitepress-theme-teek 官网保持一致
          label: "扩展主题色板",
          tip: "扩展主题色板",
          options: [
            { label: "紫罗兰", value: "violet", color: "#7166f0" },
            { label: "珊瑚粉", value: "coral-pink", color: "#ff6b6b" },
            { label: "天蓝", value: "sky-blue", color: "#00bbf9" },
            { label: "蓝绿", value: "blue-green", color: "#00f5d4" },
            { label: "粉红", value: "pink", color: "#f15bb5" },
            { label: "黄绿", value: "yellow-green", color: "#8ac926" },
            { label: "橙红", value: "orange-red", color: "#ff9e6b" },
            { label: "石板灰", value: "slate-gray", color: "#708090" },
            { label: "深海蓝", value: "ocean-blue", color: "#0077be" },
            { label: "科技蓝", value: "tech-blue", color: "#0056b3" },
            { label: "靛青色", value: "indigo", color: "#4b0082" },
            { label: "炭灰色", value: "charcoal", color: "#36454f" },
            { label: "薄荷绿", value: "mint", color: "#3eb489" },
            { label: "松石绿", value: "turquoise", color: "#40e0d0" },
            { label: "橄榄绿", value: "olive-green", color: "#808000" },
            { label: "柠檬黄", value: "lemon", color: "#ffd700" },
            { label: "薰衣草", value: "lavender", color: "#967bb6" },
            { label: "玫瑰金", value: "rose-gold", color: "#b76e79" },
            { label: "豆沙红", value: "bean-paste-red", color: "#d27d7d" },
            { label: "雾霾蓝", value: "haze-blue", color: "#6699cc" },
            { label: "霓虹紫", value: "neon-purple", color: "#bc13fe" },
            { label: "极光绿", value: "aurora-green", color: "#00ff9d" },
            { label: "日落橙", value: "sunset-orange", color: "#ff7f50" },
            { label: "琥珀色", value: "amber", color: "#ffbf00" },
            // 以下为本站补充
            { label: "克莱因蓝", value: "klein-blue", color: "#3b5bdb" },
            { label: "天青蓝", value: "azure", color: "#0ea5e9" },
            { label: "冰川蓝", value: "glacier", color: "#7dd3fc" },
            { label: "孔雀蓝", value: "peacock", color: "#0891b2" },
            { label: "湖蓝", value: "lagoon", color: "#22d3ee" },
            { label: "葡萄紫", value: "grape", color: "#7c3aed" },
            { label: "丁香紫", value: "lilac", color: "#c4b5fd" },
            { label: "祖母绿", value: "emerald", color: "#10b981" },
            { label: "苔原绿", value: "moss", color: "#4d7c0f" },
            { label: "青柠绿", value: "lime", color: "#84cc16" },
            { label: "朱红", value: "vermilion", color: "#dc2626" },
            { label: "玫红", value: "rose", color: "#e11d48" },
            { label: "活力橙", value: "orange", color: "#f97316" },
            { label: "樱花粉", value: "sakura", color: "#f472b6" },
            { label: "藕荷粉", value: "dusty-rose", color: "#c08497" },
            { label: "深夜黑", value: "night", color: "#0f172a" },
            { label: "暖棕", value: "coffee", color: "#78350f" },
            { label: "黛蓝", value: "dark-navy", color: "#2c3e50" },
            { label: "胭脂", value: "rouge", color: "#a4243b" },
            { label: "蜜桃", value: "peach", color: "#ffb4a2" },
            { label: "缥碧", value: "pale-jade", color: "#8fd3b6" },
          ],
        },
      ],
    },
    spotlight: {
      disabled: false,
      defaultStyle: "aside",
      defaultValue: true,
    },
  },
  comment: IS_PAGES
    ? {
        provider: "giscus",
        options: {
          repo: process.env.VITE_GISCUS_REPO ?? localEnv.VITE_GISCUS_REPO ?? "",
          repoId: process.env.VITE_GISCUS_REPO_ID ?? localEnv.VITE_GISCUS_REPO_ID ?? "",
          category: process.env.VITE_GISCUS_CATEGORY ?? localEnv.VITE_GISCUS_CATEGORY ?? "",
          categoryId:
            process.env.VITE_GISCUS_CATEGORY_ID ?? localEnv.VITE_GISCUS_CATEGORY_ID ?? "",
          mapping: "pathname",
          strict: "0",
          reactionsEnabled: "1",
          emitMetadata: "0",
          inputPosition: "top",
          lang: "zh-CN",
          loading: "lazy",
        },
      }
    : {
        provider: "twikoo",
        options: {
          // 同源网关：Cookie 随请求自动发送，未登录/未验证邮箱的提交由网关拒绝。
          // Twikoo 客户端只接受绝对 URL，开发环境用 Vite proxy 指向本地网关。
          envId:
            process.env.VITE_TWIKOO_ENV_ID ??
            process.env.TWIKOO_ENV_ID ??
            localEnv.VITE_TWIKOO_ENV_ID ??
            localEnv.TWIKOO_ENV_ID ??
            (process.env.NODE_ENV === "development"
              ? "http://localhost:5173/twikoo-api"
              : "https://blogs.lovetulin.cn/twikoo-api"),
          // 前端版本必须与云函数保持一致；all.min 包含 CloudBase SDK。
          version: "2.0.17",
          jsLink: "https://cdn.jsdelivr.net/npm/twikoo@{version}/dist/twikoo.all.min.js",
          lang: "zh-CN",
          // 第一道客户端门禁：未登录时抛出可读错误并唤起登录弹窗；
          // 网关仍会以会话身份覆盖 nick/mail，前端的值不可信。
          onSubmit: async (twikooData: { nick?: string; mail?: string }) => {
            const user = (globalThis as { __WENO_AUTH_USER__?: { nick?: string; email?: string } })
              .__WENO_AUTH_USER__;
            if (!user) {
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("weno:auth-required"));
              }
              throw new Error("请先登录后评论");
            }
            twikooData.nick = user.nick;
            twikooData.mail = user.email;
          },
          katex: {
            // 正文的 KaTeX 样式已由 theme/index.ts 全局引入（katex.min.css），
            // 评论区只需 katex.min.js / auto-render 提供 window.katex 与 renderMathInElement。
            // 这里用空 data URI 阻止组件再注入一份 CDN CSS：旧版 0.12 的 CSS 会覆盖正文
            // 0.16 的字体度量，让文章里的公式在评论挂载后发生重排。
            cssLink: "data:text/css,",
            coreJsLink: "https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/katex.min.js",
            coreJsIntegrity: "sha384-CwjPRVHTvLiMBFjEoij+QZViMV5rhTOIp7CJzl24JEqpRDA1sJFHVXXLURktbYYp",
            renderJsLink: "https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/contrib/auto-render.min.js",
            renderJsIntegrity: "sha384-bjyGPfbij8/NDKJhSGZNP/khQVgtHUE5exjm4Ydllo42FwIgYsdLO2lXGmRBf5Mz",
          },
        },
      },
  // appreciation: {
  //   position: "doc-after-popper",
  //   options: {
  //     icon: "weChatPay",
  //     title: "打赏支持",
  //     content: `<img src='/teek-logo-large.png'>`,
  //   },
  // },
  // 风险链接提示：点击站外链接先弹提示页，确认后再跳转。
  // 对应页面 docs/@pages/riskLinkPage.md（permalink /risk-link）。
  riskLink: {
    enabled: true,
    // 白名单：命中的链接直接跳转，不做提示。
    // 判定是 href 前缀匹配（支持正则），站内邮箱、GitHub 这类高频可信来源放行。
    whitelist: [
      "mailto:",
      "https://github.com/doublenuo",
      "https://github.com/",
      "https://cnb.cool/",
      "https://gitlab.com/",
      "https://gitee.com/",
      "https://codeberg.org/",
      "https://vitepress.dev/",
      "https://vuejs.org/",
      "https://developer.mozilla.org/",
      "https://docs.python.org/",
      "https://pytorch.org/",
      "https://pytorch.org/docs/",
      "https://huggingface.co/",
      "https://docs.ros.org/",
      "https://mujoco.org/",
      "https://isaac-sim.github.io/",
      "https://nvidia-isaac-ros.github.io/",
      "https://arxiv.org/",
      "https://paperswithcode.com/",
      "https://openreview.net/",
      "https://proceedings.neurips.cc/",
      "https://ieeexplore.ieee.org/",
      "https://dl.acm.org/",
      "https://www.sciencedirect.com/",
      "https://link.springer.com/",
      "https://github.com/InternRobotics/",
      "https://stackoverflow.com/",
      "https://stackoverflow.com/questions/",
      "https://www.zhihu.com/",
      "https://juejin.cn/",
      "https://dev.to/",
      "https://www.npmjs.com/",
      "https://pypi.org/",
      "https://hub.docker.com/",
      "https://docs.docker.com/",
      "https://vercel.com/",
      "https://www.netlify.com/"
    ],    
  },
  author: {
    name: "doublenuo",
    link: "https://github.com/doublenuo",
  },
  banner: {
    enabled: true,
    name: "Hi, I'm weno 👋",
    bgStyle: "fullImg",
    imgSrc: [imageUrl(BANNER_IMAGE_URL)],
    imgWaves: true,
    mask: true,
    maskBg: "rgba(15, 23, 42, 0.55)",
    textColor: "#f8fafc",
    titleFontSize: "3.4rem",
    descFontSize: "1.1rem",
    descStyle: "types",
    description: [
      "写下来，是为了更好地理解",
      "构建自己的知识索引，而不是依赖记忆",
      "长期主义者",
    ],
    typesInTime: 100,
    typesOutTime: 50,
    typesNextTime: 1200,
    // 首页横幅功能特性：三个内容分区的快捷入口（参考 jokerbai.com 的布局）
    features: [
      {
        title: "文档",
        details: "学习笔记与工具资源的系统性沉淀",
        link: "/study",
      },
      {
        title: "随笔",
        details: "记录日常与思考",
        link: "/essays",
      },
      {
        title: "项目实践",
        details: "实验项目与踩坑日志，把想法变成现实",
        link: "/projects",
      },
    ],
  },
  wallpaper: {
    enabled: true,
    hideBanner: false,
    hideMask: false,
  },
  blogger: {
    name: "Weno's Blog",
    slogan: "斜杠青年 / 长期主义者 / 内向生长",
    avatar: "/logo.png",
    status: {
      icon: "😪",
      size: 24,
      title: "困",
    },
    shape: "circle-rotate",
    circleSize: 96,
    circleBgImg: imageUrl("https://static.lovetulin.cn/images/2026/11/09/20261029123308963-1793977870-xt1Y-1794221372-b9qo.webp"),
    circleBgMask: true,
    color: "#ffffff",
  },
  topArticle: {
    enabled: true,
    title: topArticleIcon + "精选文章",
    emptyLabel: "暂无精选文章",
    limit: 5,
    autoPage: false,
    pageSpeed: 4000,
    dateFormat: "yyyy-MM-dd hh:mm:ss",
  },
  category: {
    enabled: true,
    path: "/categories",
    pageTitle: categoryIcon + "全部分类",
    homeTitle: categoryIcon + "文章分类",
    moreLabel: "更多 ...",
    emptyLabel: "暂无分类",
    limit: 8,
    autoPage: false,
    pageSpeed: 4000,
  },
  tagColor: [
    { border: "#bfdbfe", bg: "#eff6ff", text: "#2563eb" },
    { border: "#e9d5ff", bg: "#faf5ff", text: "#9333ea" },
    { border: "#fbcfe8", bg: "#fdf2f8", text: "#db2777" },
    { border: "#a7f3d0", bg: "#ecfdf5", text: "#059669" },
    { border: "#fde68a", bg: "#fffbeb", text: "#d97706" },
    { border: "#a5f3fc", bg: "#ecfeff", text: "#0891b2" },
    { border: "#c7d2fe", bg: "#eef2ff", text: "#4f46e5" },
  ],
  tag: {
    enabled: true,
    path: "/tags",
    pageTitle: tagIcon + "全部标签",
    homeTitle: tagIcon + "常用标签",
    moreLabel: "更多 ...",
    emptyLabel: "暂无标签",
    limit: 24,
  },
  friendLink: {
    enabled: true,
    emptyLabel: "暂无友情链接",
    limit: 5,
    autoScroll: false,
    scrollSpeed: 2500,
    autoPage: false,
    pageSpeed: 4000,
  },
  post: {
    postStyle: "list",
    excerptPosition: "top",
    showMore: true,
    moreLabel: "阅读全文 >",
    emptyLabel: "暂无文章",
    coverImgMode: "full",
    showCapture: true,
    splitSeparator: true,
    transition: true,
    transitionName: "tk-slide-fade",
    listStyleTitleTagPosition: "right",
    cardStyleTitleTagPosition: "left",
    defaultCoverImg: [],
  },
  page: {
    pageSize: 12,
    pagerCount: 6,
    layout: "prev, pager, next, jumper, ->, total",
    size: "default",
    background: false,
    hideOnSinglePage: false,
  },
  docAnalysis: {
    enabled: true,
    createTime: "2025-10-20",
    wordCount: true,
    readingTime: true,
    statistics: {
      // 默认的 busuanzi 端点（busuanzi.ibruce.info）已失效（502/404），改用主题内置的 vercount
      provider: "vercount",
      // 预览站不写入生产浏览量统计
      siteView: !IS_PREVIEW,
      pageView: !IS_PREVIEW,
      // vercount 脚本加载失败时 useUvPv 会 reject 且不重置 isGet，开启重试避免整页浏览量永久失效
      tryRequest: true,
      tryCount: 5,
      tryIterationTime: 2000,
      permalink: true,
    },
  },
  social: [
    {
      icon: "mdi:github",
      name: "GitHub",
      link: "https://github.com/doublenuo/Notes-Atlas",
    },
    {
      icon: "simple-icons:zhihu",
      name: "知乎",
      link: "https://www.zhihu.com/people/pai-da-xiao-xing-xing-7",
    },
    {
      icon: "tdesign:logo-cnb",
      name: "CNB.cool",
      link: "https://cnb.cool/u/cnb.bEVjkzoyQGA",
    },
    {
      icon: "mdi:email",
      name: "邮箱",
      link: "mailto:zwn200401@gmail.com",
    },
  ],
  footerGroup: [
    {
      title: "站点信息",
      links: [
        { name: "关于本站", link: "/about" },
        { name: "隐私政策", link: "/privacy" },
        { name: "免责声明", link: "/disclaimer" },
        { name: "关于作者", link: "/author" },
      ],
    },
    {
      title: "内容",
      links: [
        { name: "组会材料", link: "/materials" },
        { name: "学习笔记", link: "/study" },
        { name: "工具与资源", link: "/tools" },
        { name: "项目实践", link: "/projects" },
      ],
    },
    {
      title: "导航",
      links: [
        { name: "标签页", link: "/tags" },
        { name: "文章清单", link: "/articles" },
        { name: "归档资源", link: "/archives" },
        { name: "文章分类", link: "/categories" },
      ],
    },
    {
      title: "联系",
      links: [
        { name: "GitHub", link: "https://github.com/doublenuo" },
        { name: "知乎", link: "https://www.zhihu.com/people/pai-da-xiao-xing-xing-7" },
        { name: "CNB.cool", link: "https://cnb.cool/u/cnb.bEVjkzoyQGA" },
        { name: "邮箱", link: "mailto:zwn200401@gmail.com" },
      ],
    },
    {
      title: "互动与订阅",
      links: [
        { name: "RSS订阅", link: "/feed.xml" },
        { name: "留言板", link: "/guestbook" },
        { name: "友链", link: "/contact" },
        { name: "欢迎打赏", link: "/donate" },
      ],
    },
  ],
  footerInfo: {
    topMessage: [
      `
      <span style="display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;">
        <img src="https://static.lovetulin.cn/images/2026/11/09/animals-1793980739-D9DE-1794221372-PSfg.webp" alt="animals" loading="lazy" decoding="async" style="display:block;width:750px;max-width:100%;height:auto;border-radius:14px;margin:0 auto;" />
        <span style="display:flex;align-items:center;justify-content:center;flex-wrap:nowrap;gap:8px;max-width:100%;overflow-x:auto;white-space:nowrap;">
          <a href="https://vitepress.dev/" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="Framework VitePress" src="${BASE}badges/framework-vitepress.svg" width="149" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://www.aliyun.com/" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="Hosting Aliyun" src="${BASE}badges/hosting-aliyun.svg" width="111" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://edgeone.ai/" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="CDN Tencent EdgeOne" src="${BASE}badges/cdn-edgeone.svg" width="142" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://caddyserver.com/" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="Proxy Caddy" src="${BASE}badges/proxy-caddy.svg" width="103" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://twikoo.js.org/" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="Comments Twikoo" src="${BASE}badges/comments-twikoo.svg" width="135" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="CC BY-NC-SA 4.0" src="${BASE}badges/license-cc-by-nc-sa.svg" width="158" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
          <a href="https://github.com/Kele-Bingtang/vitepress-theme-teek" target="_blank" rel="noopener" style="display:inline-block;line-height:0;flex:0 0 auto;"><img alt="Built with Teek" src="${BASE}badges/built-with-teek.svg" width="117" height="20" style="height:20px;border-radius:4px;display:block;" loading="lazy" decoding="async" /></a>
        </span>
      </span>
      `,
    ],
    theme: {
      show: true,
      name: `Theme By Teek@${version}`,
      link: "https://github.com/Kele-Bingtang/vitepress-theme-teek"
    },
    copyright: {
      show: true,
      createYear: 2025,
      suffix: "Weno's Blog",
    },
    icpRecord: {
      name: "赣ICP备2026011923号",
      link: "http://beian.miit.gov.cn/",
    },
    customHtml: `<a href="https://vitepress.dev/" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:5px;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" style="vertical-align:-0.15em;" aria-hidden="true"><path d="M17.029.001a2 2 0 0 0-.187.018L4.085 1.833A1.86 1.86 0 0 0 2.518 3.94l2.56 18.457a1.846 1.846 0 0 0 2.08 1.586l12.757-1.816a1.86 1.86 0 0 0 1.567-2.106l-2.56-18.455A1.85 1.85 0 0 0 17.029 0m.127.932a.926.926 0 0 1 .853.8l2.56 18.458a.93.93 0 0 1-.782 1.053L7.03 23.058a.92.92 0 0 1-1.04-.793L3.43 3.81a.93.93 0 0 1 .783-1.053L16.97.941a1 1 0 0 1 .186-.008m-3.644 5.354L9.967 7.521a.136.136 0 0 0-.09.141l.318 3.87c.008.09.1.149.184.116l.982-.378a.136.136 0 0 1 .184.136l-.09 1.54c-.006.103.1.176.193.132l.6-.281c.093-.044.198.03.192.135l-.147 2.418c-.01.15.195.203.258.066l.04-.092L14.716 8.9c.035-.107-.066-.21-.172-.173l-1.018.351c-.095.033-.191-.049-.177-.15l.343-2.49a.137.137 0 0 0-.142-.157c-.016 0-.042.009-.037.006zm2.822.799a.3.3 0 0 0-.08.014L14 7.85l-.076.56l.455-.156a.636.636 0 0 1 .81.803l-2.13 6.449l-.053.117a.64.64 0 0 1-.738.352a.64.64 0 0 1-.473-.657l.11-1.808a.638.638 0 0 1-.948-.594l.057-.976l-.454.175a.64.64 0 0 1-.863-.543L9.453 8.6l-3.062-.123c-.23-.01-.364.255-.223.44l6.29 8.23a.27.27 0 0 0 .468-.069l3.668-9.619a.275.275 0 0 0-.26-.373"/></svg>Powered by VitePress</a>`,
  },
  // 长代码折叠（teek CodeBlockToggle 内置功能）：超过 collapseHeight 的代码块
  // 默认折叠（overlay 模式下保留 overlayHeight 可见 + 渐变遮罩 + 展开箭头），
  // 短代码块不受影响。折叠在客户端按 offsetHeight 判定，SSG 首屏不受影响。
  codeBlock: {
    copiedDone: (TkMessage) => TkMessage.success("复制成功！"),
    collapseHeight: 300,
    overlay: true,
    overlayHeight: 300,
  },
  articleAnalyze: {
    showIcon: true,
    dateFormat: "yyyy-MM-dd hh:mm:ss",
    dateUTC: true,
    showInfo: true,
    showAuthor: true,
    showCreateDate: true,
    showUpdateDate: false,
    showCategory: true,
    showTag: false,
  },
  articleShare: {
    enabled: true,
    text: "分享此页面",
    copiedText: "链接已复制",
    query: false,
    hash: false,
  },
  articleUpdate: {
    enabled: true,
    limit: 3,
  },
  breadcrumb: {
    enabled: true,
    showCurrentName: false,
    separator: "/",
    homeLabel: "首页",
  },
  vitePlugins: {
    autoFrontmatter: true,
    autoFrontmatterOption: {
      categories: true,
      coverImg: false,
      permalink: true,
      // 朋友圈碎片是元数据自洽的时间线条目，不要被自动补 title（文件名）/permalink 等
      // 字段；否则每张卡片会顶着文件名当标题。
      // 知识卡片的知识地图与 README 是纯数据/说明文件（不生成页面），同样不补 frontmatter
      globOptions: {
        ignore: [
          "**/02.moments/**",
          "**/06.知识卡片/知识地图.md",
          "**/06.知识卡片/README.md",
        ],
      },
      transform(frontmatter) {
        if (frontmatter.title !== undefined) {
          return {
            title: formatNumericTitle(frontmatter.title),
          };
        }
      },
    },
    fileContentLoaderIgnore: [
      "**/index.md",
      "**/sidebar.md",
      "**/navbar.md",
      "**/01.组会材料/组会pptx/**",
      // 与 config.ts 的 srcExclude 配套：FileContentLoader 是独立 glob 扫描、不认 srcExclude，
      // 不加此条则 superpowers 页仍进归档/最近更新清单，而页面已不生成 → 死链
      "**/01.组会材料/03.pdfs/**",
      "**/superpowers/**",
      // 朋友圈碎片只在 /moments 时间线里聚合展示，不进文章清单/归档/分类标签
      // （02.moments/ 是纯数据目录，页面本体在 @pages/momentsPage.md）
      "**/02.moments/**",
      // 知识卡片的知识地图与 README 只是数据/说明文件，不生成页面；
      // 与 config.ts 的 srcExclude、permalinks.ts 的 collectPages 三处口径一致
      "**/06.知识卡片/知识地图.md",
      "**/06.知识卡片/README.md",
      // 私密文档（secret: true）不生成页面、不进归档/标签/最近更新/目录页；
      // 与 config.ts 的 srcExclude、permalinks.ts 的 collectPages 三处口径一致
      ...SECRET_DOCS.map((rel) => `**/${rel}`)
    ],
    // 目录页条目修正：剥 /index 死链后缀 + 剔除朋友圈碎片，见 pruneCatalogue 注释
    catalogueOption: {
      catalogueItemResolved: pruneCatalogue,
    },
    // teek 的 sidebar 插件（vitepress-plugin-sidebar-resolve）按**磁盘目录名**生成
    // sidebar 键。config.ts 已改用 VitePress 原生 rewrites 把页面 URL 换成 permalink，
    // 两者对不上会让全站侧边栏变空白，故关掉，改由 config.ts 的 buildSidebar 生成。
    sidebar: false,
    sidebarOption: {
      initItems: false,
      // 注意：插件按「目录/文件原始名」精确匹配（或正则），不是路径，
      // 所以要写磁盘上的真实目录名（含序号前缀）
      ignoreList: ["03.pdfs", "04. 组会pptx"],
    },
    // 同理：Proxy 模式的 permalink 插件会在客户端把 /materials/meet/20260929 改写回磁盘源路径，
    // 而 rewrites 产出的 HTML 只存在于 permalink 路径，会造成 404，故一并关掉。
    permalink: false,
  },
  // 预览站关闭 Umami，避免测试流量污染生产统计
  siteAnalytics: IS_PREVIEW ? [] : [
    {
      provider: "umami",
      options: {
        id: "0406218e-b83d-4b3c-ad2f-2253eecaeb03",
        src: "https://stats.lovetulin.cn/script.js",
      }
    }
  ]
});
