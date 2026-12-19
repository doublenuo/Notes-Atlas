import { defineConfig } from 'vitepress'
import { withPwa } from '@vite-pwa/vitepress'

import { teekConfig } from './teekConfig'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { collectPages, buildRewrites, buildSidebar } from './permalinks'
import { obsidianEmbed } from './plugins/obsidianEmbed.js'
import { collectSecretDocs } from './plugins/secretDocs.js'
import { math } from './plugins/math.js'
import { katexGuard } from './plugins/mathGuard.js'
import { imageSizePlugin } from './plugins/imageSize'
import { footnotes } from './plugins/footnotes.js'
import { siteDataOptimize } from './plugins/siteDataOptimize'
import { docAnalysisEmbed } from './plugins/docAnalysisEmbed'
import { seo, buildHead } from './plugins/seo'
import { rss } from './plugins/rss'
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, BASE, IS_PAGES, IS_PREVIEW } from './site'
import { zhihuIcon, cnbIcon, emailIcon } from './socialIcons'
import { pagefindPlugin } from 'vitepress-plugin-pagefind'

const DOCS_ROOT = fileURLToPath(new URL('..', import.meta.url))

// 有 permalink 的用它；没有的用文档标题派生 slug。详见 ./permalinks.ts
const PAGES = collectPages(DOCS_ROOT)

// 私密文档（frontmatter `secret: true`）：不生成公开页面，只能经 /api/secret 用密码查看
const SECRET_DOCS = collectSecretDocs(DOCS_ROOT)

// withPwa 返回 Promise<UserConfigExport>；VitePress 在 resolveConfigExtends 里会 await 配置导出。
// 它会链式包装 transformHead / buildEnd（不会覆盖 SEO head 与 katexGuard），
// 并把 vite-plugin-pwa 加进 vite.plugins —— 所以这里不要再手动加 VitePWA()。
export default withPwa(defineConfig({
  extends: teekConfig,
  lang: 'zh-CN',
  base: BASE,
  title: SITE_NAME,
  titleTemplate: `:title | ${SITE_NAME}`,
  description: SITE_DESCRIPTION,
  head: [
    // config.head 不会被 VitePress 自动加 base（site.ts 的 BASE 注释），必须显式拼接。
    // favicon 用 ico(16/32/48) + png 双声明：个别浏览器对 PNG-in-ICO 支持不佳时自动改用 PNG；
    // 均替代原 100KB 的 1080px JPEG；touch icon / logo 见 public/
    ['link', { rel: 'icon', type: 'image/x-icon', sizes: '32x32', href: `${BASE}favicon.ico` }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: `${BASE}favicon-32.png` }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: `${BASE}apple-touch-icon.png` }],
    ['meta', { name: 'viewport', content: 'width=device-width, initial-scale=1.0' }],
    // 主站/预览站评论需要登录：在首屏 CSS 解析前标记 pending，避免 Twikoo 异步挂载时
    // 匿名用户短暂看到可提交表单（initAuth 完成后会移除）。Pages 镜像用 giscus，不需要。
    ...(IS_PAGES ? [] : [[
      'script',
      {},
      'document.documentElement.classList.add("auth-pending")',
    ]] as any),
    // Web 桌面（/）用窗口 iframe 加载站内页面：同源 iframe 里首屏就给 <html> 加 os-embed，
    // 让 styles/os-embed.scss 直接隐藏站点导航/侧栏（不等客户端水合，避免闪一下外壳）
    [
      'script',
      {},
      'try{if(window.self!==window.top)document.documentElement.classList.add("os-embed")}catch(e){document.documentElement.classList.add("os-embed")}',
    ],
    // PWA 安装后浏览器 UI 的主色；manifest 由 withPwa 自动生成并注入 <link rel="manifest">，
    // theme-color 只在启用 pwaAssets 时才自动注入，这里显式声明。
    ['meta', { name: 'theme-color', content: '#ffffff' }],
    // 预连接外部资源，减少 DNS/TLS 握手延迟。
    // 只保留真正会请求的域：站点图片/头像在 static.lovetulin.cn，
    // 评论在 comments.lovetulin.cn；统计域只在正式构建里预连接（见下方条件）。
    // 旧的 googletagmanager / google-analytics 预连接已无对应脚本，移除可省 2 次握手。
    ['link', { rel: 'preconnect', href: 'https://static.lovetulin.cn' }],
    ['link', { rel: 'preconnect', href: 'https://comments.lovetulin.cn' }],
    ['link', { rel: 'preconnect', href: 'https://cdn.jsdelivr.net', crossorigin: 'anonymous' }],
    // 首页 Banner 背景图（LCP）的 preload 只对首页生效，放在 seo.ts 的 buildHead 里按页面注入，
    // 避免文章页也白下载 260KB 图片。
    // 正文公式由构建期 KaTeX 直接输出 HTML/MathML，不需要客户端 JS；
    // 评论区的 KaTeX JS 由 Teek 的 CommentTwikoo 组件在评论区挂载时按需注入
    // （见 teekConfig.comment.options.katex）。这里不要再全局声明 KaTeX 资源，
    // 否则每个页面（包括没有公式和评论的首页/列表页）都会多加载一份。
    // 预览站不加载 Umami 会话录制（siteAnalytics 也已在 teekConfig 中关闭）
    ...(IS_PREVIEW ? [] : [
      ['link', { rel: 'preconnect', href: 'https://stats.lovetulin.cn' }],
      ['script', { defer: '', src: 'https://stats.lovetulin.cn/recorder.js', 'data-website-id': '0406218e-b83d-4b3c-ad2f-2253eecaeb03' }],
    ] as any),
    // 内联 @page 规则：直接写入 HTML <head>，避免外部 CSS 打包顺序导致 Chrome headless 忽略
    ['style', { type: 'text/css' }, '@page { size: A4; margin: 15mm; }'],
  ],
  // canonical / og / twitter / description。buildHead 复用 permalinks 的 URL 体系，
  // 保证 permalink 页的 og:url 与实际地址一致（plugins 里的 transformHead 不会被 VitePress 调用）
  transformHead: ({ pageData }) => buildHead(pageData, SITE_URL, DOCS_ROOT),
  // 预览站：所有页面注入「预览版」角标，方便和正式站区分；正文仍可正常点击/阅读
  transformHtml(html) {
    if (!IS_PREVIEW) return html
    const badge = `<a class="na-preview-badge" data-pagefind-ignore href="${SITE_URL}/" target="_blank" rel="noopener" aria-label="这是预览版本，点击返回正式站">预览版 · 非正式发布</a><style>.na-preview-badge{position:fixed;left:16px;bottom:16px;z-index:2147483647;display:inline-flex;align-items:center;padding:6px 10px;border-radius:999px;background:#f59e0b;color:#111827;font:600 12px/1.4 var(--vp-font-family-base,system-ui,sans-serif);text-decoration:none;box-shadow:0 4px 16px rgba(0,0,0,.18);opacity:.92}.na-preview-badge:hover{opacity:1}@media print{.na-preview-badge{display:none}}</style>`
    return html.replace('</body>', `${badge}</body>`)
  },
  // 页面全部写完后检查 KaTeX 是否产出错误块（插件本身不会中断构建，见 plugins/mathGuard.js）
  buildEnd: katexGuard(),
  cleanUrls: true,
  rewrites: buildRewrites(PAGES),
  // 朋友圈碎片只作为时间线条目被 MomentsTimeline.vue 聚合（?raw 读取），不生成独立页面；
  // 朋友圈页面本体在 @pages/momentsPage.md，02.moments/ 是纯数据目录。
  // 知识卡片目录的 README 是说明文档，不生成独立页面。
  // 与 permalinks.ts 的 collectPages、teekConfig.ts 的 fileContentLoaderIgnore 三处口径一致
  srcExclude: [
    "superpowers/**",
    "04.随笔/02.moments/**",
    "06.知识卡片/README.md",
    // 私密文档（secret: true）：不生成 HTML，不进搜索/sitemap/RSS；
    // 与 permalinks.collectPages、teekConfig.fileContentLoaderIgnore 三处口径一致
    ...SECRET_DOCS,
  ],
  // PWA：可安装 + 离线 + 新版本提示刷新。见 @vite-pwa/vitepress 的 withPwa 包装。
  // 关键约束：dist 有 359 个 HTML 共 43MB，不能全量预缓存；且 VitePress 的 HTML
  // 是在 Vite closeBundle 之后才写出，withPwa 通过 VitePress buildEnd 生成 SW 才看得到完整 dist。
  pwa: {
    // 三种部署目标：生产 /、预览 /preview/、GitHub Pages /Notes-Atlas/，都由 BASE 派生。
    base: BASE,
    scope: BASE,
    // 默认 outDir 是相对仓库根的 .vitepress/dist（错误路径），必须显式指到 docs/.vitepress/dist。
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    registerType: 'prompt',
    // VitePress 是 SSG，注册脚本必须由主题里动态 import('virtual:pwa-register') 完成，
    // 不能用插件往 HTML 注入（transformIndexHtml 对 VitePress 不生效）。
    injectRegister: null,
    // 图标已由下面的 globPatterns 预缓存，避免插件再把 manifest icons
    // 追加进 additionalManifestEntries 造成重复条目。
    includeManifestIcons: false,
    strategies: 'generateSW',
    // dev server 有 HMR 内存泄漏 OOM 历史，PWA 只在构建时启用。
    devOptions: { enabled: false },
    manifest: {
      id: BASE,
      name: SITE_NAME,
      short_name: 'Weno',
      description: SITE_DESCRIPTION,
      lang: 'zh-CN',
      start_url: BASE,
      scope: BASE,
      display: 'standalone',
      theme_color: '#ffffff',
      background_color: '#ffffff',
      // 相对路径：相对 manifest 所在目录解析，天然适配所有 base。
      icons: [
        { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'pwa-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      // vite-plugin-pwa 默认 navigateFallback: 'index.html' 是 SPA 行为，会让 359 页 MPA
      // 的每一次导航都被导到首页，必须禁用；页面改由下面的 NetworkFirst 规则按需缓存。
      navigateFallback: null,
      // 只预缓存「应用外壳」：入口 JS、主 CSS、字体、图标、离线页，约 2~3MB。
      // 刻意不预缓存 359 个页面各自的 assets/*.md.*.js（700+ 个 / 14MB）、
      // 43MB 页面 HTML、2.2MB 全站 metadata chunk、以及 mermaid/echarts 等按需 chunk，
      // 这些改由下面的 CacheFirst 运行时规则在浏览到时才缓存（按需缓存）。
      // 预缓存里的 assets/app*.js、assets/css/style-*.css 带内容哈希，hash 变化会让
      // sw.js 内容变化 → 浏览器检测到新版本 → 触发 ReloadPrompt 的更新提示。
      // 纯 markdown 改动不改 SW（此时在线用户本就由 NetworkFirst 直接拿到新内容）。
      // 注意：index.html / vp-icons.css 是 VitePress 在 Vite closeBundle 之后才写出的，
      // 放进 glob 会在插件的第一次（closeBundle）生成时报「glob 不匹配」警告；
      // 它们改由运行时规则按需缓存。manifest.webmanifest 由插件自动加入预缓存，
      // 显式写出来会重复。真正需要预缓存的只有离线页（precacheFallback 依赖它）。
      globPatterns: [
        'offline.html',
        'assets/app*.js',
        'assets/css/*.css',
        'assets/woff2/*',
        '*.{ico,png,svg}',
      ],
      cleanupOutdatedCaches: true,
      // urlPattern 函数会被 toString() 写进 sw.js，函数体必须自包含，不能闭包引用外部变量。
      runtimeCaching: [
        {
          urlPattern: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
          handler: 'NetworkFirst',
          options: {
            cacheName: 'pages',
            networkTimeoutSeconds: 3,
            expiration: { maxEntries: 100, maxAgeSeconds: 604800 },
            cacheableResponse: { statuses: [200] },
            // 离线且该页未缓存时回退到独立离线页，而不是浏览器报错页。
            precacheFallback: { fallbackURL: 'offline.html' },
          },
        },
        {
          // 未预缓存的站内静态资源（各页面 JS chunk、mermaid/echarts 懒加载 chunk、
          // 根目录 vp-icons.css 等）：首次在线访问时缓存，之后离线可读。
          // 用 request.destination 而非 URL 正则，才能覆盖不在 /assets/ 下的样式。
          urlPattern: ({ request, sameOrigin }) => sameOrigin && (
            request.destination === 'script'
            || request.destination === 'style'
            || request.destination === 'font'
          ),
          handler: 'CacheFirst',
          options: {
            cacheName: 'assets',
            expiration: { maxEntries: 500, maxAgeSeconds: 2592000, purgeOnQuotaError: true },
            cacheableResponse: { statuses: [200] },
          },
        },
        {
          // 站内本地图片（docs/public/2026/** 等）同样按需缓存，保证离线读已访问页时
          // 图片不破图；单独一个缓存并限量，避免和上面的脚本 LRU 互相挤掉。
          urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'image',
          handler: 'CacheFirst',
          options: {
            cacheName: 'images',
            expiration: { maxEntries: 150, maxAgeSeconds: 2592000, purgeOnQuotaError: true },
            cacheableResponse: { statuses: [200] },
          },
        },
        {
          // 评论（comments.lovetulin.cn）与统计（stats.lovetulin.cn）刻意不列入，
          // 动态内容不缓存；未匹配任何规则的请求默认直连网络。
          urlPattern: ({ url }) => url.origin === 'https://static.lovetulin.cn'
            || url.origin === 'https://cdn.jsdelivr.net',
          handler: 'CacheFirst',
          options: {
            cacheName: 'cdn',
            expiration: { maxEntries: 120, maxAgeSeconds: 2592000, purgeOnQuotaError: true },
            cacheableResponse: { statuses: [0, 200] },
          },
        },
      ],
    },
  },
  // 打包构建优化
  vite: {
    define: {
    },
    // 文档分析(字数/阅读时长)按嵌入展开后重算,覆盖 doc-analysis 的原始源码口径
    plugins: [
      docAnalysisEmbed(),
      siteDataOptimize(),
      pagefindPlugin({
        btnPlaceholder: '搜索',
        placeholder: '搜索文档',
        emptyText: '没有找到相关结果',
        loadingText: '搜索中…',
        heading: '共 {{searchResult}} 条结果',
        forceLanguage: 'zh-cn',
      }),
      seo({ siteUrl: SITE_URL }),
      rss({ siteUrl: SITE_URL }),
    ],
    build: {
      target: 'es2020',                    // 现代浏览器目标，减小 polyfill 体积
      cssMinify: 'esbuild',                // 使用 esbuild 压缩 CSS（比 lightningcss 稳定）
      minify: 'esbuild',                   // 使用 esbuild 压缩 JS
      rollupOptions: {
        output: {
          // 手动代码分割：将重依赖拆分为独立 chunk，按需加载
          manualChunks(id: string) {
            if (id.includes('node_modules/echarts')) return 'echarts'
            if (id.includes('node_modules/monaco')) return 'monaco'
            // 评论系统由 Teek 内置的 Twikoo 适配器按需加载，不需要单独拆分评论依赖。
          },
          // 资源文件命名
          chunkFileNames: 'assets/js/[name]-[hash].js',
          assetFileNames: 'assets/[ext]/[name]-[hash].[ext]',
        },
      },
      // 内联小资源，减少 HTTP 请求
      assetsInlineLimit: 4096,             // 4KB 以下资源内联为 base64
      chunkSizeWarningLimit: 3000,         // mermaid 等大依赖已手动分割/按需加载
    },
    // 开发服务器优化
    server: {
      // 本地联调 auth-gateway：同源请求转发到 127.0.0.1:8787，Cookie/Origin 行为与生产一致。
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8787',
          changeOrigin: false,
        },
        '/twikoo-api': {
          target: 'http://127.0.0.1:8787',
          changeOrigin: false,
        },
      },
      warmup: {
        clientFiles: ['./**/*.md'],
      },
    },
    // CSS 处理
    css: {
      devSourcemap: false,
    },
  },
  themeConfig: {
    logo: '/logo.png',
    // teek 的 sidebar 插件按磁盘目录名生成键，开启 rewrites 后页面 URL 已是 permalink，
    // 两者对不上会让全站侧边栏变空白。故在 teekConfig 里关掉它，改用这里按 permalink 生成的。
    sidebar: buildSidebar(PAGES),
    editLink: {
      pattern: 'https://github.com/doublenuo/Notes-Atlas/edit/main/docs/:path',
      text: '在 GitHub 上编辑此页面'
    },
    outline: [2, 4],
    lastUpdated: {
      text: '最后更新于',
      formatOptions: {
        dateStyle: 'long',
        timeStyle: 'medium'
      }
    },
    docFooter: {
      prev: '上一页',
      next: '下一页'
    },
    nav: [
      { text: '🏠 首页', link: '/' },
      {
        text: '📚 文档', items: [
          { text: '👥 组会材料', link: '/materials' },
          { text: '📝 学习笔记', link: '/study' },
          { text: '🛠️ 工具与资源', link: '/tools' }
        ]
      },
      { text: '🚀 项目实践', link: '/projects' },
      { text: '🗂️ 知识卡片', link: '/cards' },
      {
        text: '✒️ 随笔',
        items: [
          { text: '💭 朋友圈', link: '/moments' },
          { text: '📖 读书笔记', link: '/reading-notes' },
          { text: '🗓️ 年终总结', link: '/year-review' },
        ]
      },
      {
        text: 'ℹ️ 站点信息', items: [
          { text: '🏛️ 关于本站', link: '/about' },
          { text: '👤 关于作者', link: '/author' },
          { text: '🔒 隐私政策', link: '/privacy' },
          { text: '⚠️ 免责声明', link: '/disclaimer' },
        ]
      },
      {
        text: '🔗 互动与订阅', items: [
          { text: '📡 RSS订阅', link: '/feed.xml' },
          { text: '💬 留言板', link: '/guestbook' },
          { text: '🤝 友链', link: '/contact' },
          { text: '☕ 欢迎打赏', link: '/donate' },
        ]
      },
      {
        text: '⚡ 快速访问', items: [
          { text: "📋 文章清单", link: "/articles" },
          { text: "🗂️ 归档资源", link: "/archives" },
          { text: "🗃️ 文章分类", link: "/categories" },
          { text: "🏷️ 标签云", link: "/tags" }
        ]
      }
    ],

    // 导航栏社交图标：GitHub 用 VitePress 内置 mask 图标，其余为内联 SVG
    // （数据见 socialIcons.ts，由 scripts/gen-social-icons.mjs 生成）
    socialLinks: [
      { icon: 'github', link: 'https://github.com/doublenuo/Notes-Atlas' },
      { icon: { svg: zhihuIcon }, link: 'https://www.zhihu.com/people/pai-da-xiao-xing-xing-7', ariaLabel: '知乎' },
      { icon: { svg: cnbIcon }, link: 'https://cnb.cool/u/cnb.bEVjkzoyQGA', ariaLabel: 'CNB.cool' },
      { icon: { svg: emailIcon }, link: 'mailto:zwn200401@gmail.com', ariaLabel: '邮箱' },
    ],
  },
  markdown: {
    // 全站约 300 张图片，开启原生懒加载（img loading="lazy"），避免首屏拉取全部图片
    image: { lazyLoading: true },
    config(md) {
      // 数学公式：KaTeX（构建期输出 HTML/MathML），见 ./plugins/math.js
      // 不能再开 VitePress 的 math: true —— 那会同时挂上 MathJax 并重复渲染。
      math(md)

      // Obsidian 式 ! [[]] 嵌入与 [[]] 站内链接
      // 规格：docs/superpowers/specs/2026-09-23-obsidian-embed-design.md
      obsidianEmbed(md, DOCS_ROOT)

      // 本地图片注入 width/height（构建期解析文件头），消除 CLS
      imageSizePlugin(md, join(DOCS_ROOT, 'public'))

      // 脚注：[^1] 引用 + 文末定义，生成脚注区并注入「参考资料」二级标题
      md.use(footnotes)

      // 只输出占位组件，mermaid 本体由 Mermaid.vue 在挂载时动态加载。
      // 不要改回 withMermaid：它会在 app 入口全局注册组件并静态引入 mermaid，
      // 导致每个页面都预加载约 2.8MB 的 mermaid chunk。
      const fence = md.renderer.rules.fence
      md.renderer.rules.fence = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        const info = token.info.trim()
        if (info === 'mermaid' || info === 'mmd') {
          return `<ClientOnly><Mermaid id="mermaid-${idx}" class="mermaid" graph="${encodeURIComponent(token.content)}" /></ClientOnly>`
        }
        return fence(tokens, idx, options, env, self)
      }
    },
  },
}))
