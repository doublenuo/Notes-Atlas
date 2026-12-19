import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectSecretDocs, frontmatterBlock, isSecretMarkdown } from "../docs/.vitepress/plugins/secretDocs.js";
import { collectPages } from "../docs/.vitepress/permalinks.ts";

test("isSecretMarkdown：只认 frontmatter 里的 secret: true", () => {
  assert.equal(isSecretMarkdown("---\nsecret: true\n---\n正文"), true);
  assert.equal(isSecretMarkdown("---\nsecret: 'true'\ntitle: x\n---\n正文"), true);
  assert.equal(isSecretMarkdown("---\nsecret: false\n---\n正文"), false);
  assert.equal(isSecretMarkdown("# 标题\n\n正文里提到 secret: true"), false, "正文里的文字不算");
  assert.equal(frontmatterBlock("没有 frontmatter"), "");
});

test("collectSecretDocs：扫描 secret 文档并跳过排除目录", async () => {
  const root = await mkdtemp(join(tmpdir(), "na-secret-scan-"));
  try {
    await mkdir(join(root, "02.学习笔记"), { recursive: true });
    await mkdir(join(root, ".vitepress"), { recursive: true });
    await mkdir(join(root, "public"), { recursive: true });
    await writeFile(join(root, "02.学习笔记/私密.md"), "---\nsecret: true\n---\n内容", "utf8");
    await writeFile(join(root, "02.学习笔记/公开.md"), "---\ntitle: 公开\n---\n内容", "utf8");
    await writeFile(join(root, "根目录私密.md"), "---\ntitle: x\nsecret: true\n---\n内容", "utf8");
    await writeFile(join(root, ".vitepress/配置私密.md"), "---\nsecret: true\n---\n内容", "utf8");
    await writeFile(join(root, "public/资源私密.md"), "---\nsecret: true\n---\n内容", "utf8");

    assert.deepEqual(collectSecretDocs(root), ["02.学习笔记/私密.md", "根目录私密.md"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("真实仓库：README 等非页面文件不进页面清单，也不算私密文档", () => {
  const pages = collectPages(DOCS).map((page) => page.rel);
  assert.ok(!pages.includes("06.知识卡片/README.md"), "README 是说明文档，不生成页面");
  assert.ok(Array.isArray(collectSecretDocs(DOCS)));
  assert.ok(!collectSecretDocs(DOCS).includes("06.知识卡片/README.md"));
});

test("接线：构建期排除、/secret 页面、主题与导航都已挂好", async () => {
  const read = (rel) => readFile(join(DOCS, rel), "utf8");
  const config = await read(".vitepress/config.ts");
  assert.ok(config.includes("collectSecretDocs"), "config 应扫描私密文档");
  assert.ok(config.includes("...SECRET_DOCS"), "srcExclude 应包含私密文档");

  const permalinks = await read(".vitepress/permalinks.ts");
  assert.ok(permalinks.includes("data.secret === true"), "collectPages 应跳过私密文档");

  const teek = await read(".vitepress/teekConfig.ts");
  assert.ok(teek.includes("SECRET_DOCS.map"), "fileContentLoaderIgnore 应排除私密文档");

  const core = await read(".vitepress/plugins/knowledgeCardsCore.js");
  assert.ok(core.includes("card.secret"), "卡片墙应过滤私密卡片");

  const page = await read("@pages/secretPage.md");
  assert.match(page, /permalink: \/secret/);
  assert.match(page, /secretDocs: true/);

  const theme = await read(".vitepress/theme/index.ts");
  assert.ok(theme.includes("h(SecretDocsPage)"), "theme 应把 /secret 交给 SecretDocsPage");

  const nav = config;
  assert.ok(nav.includes('link: "/secret"'), "导航应提供私密文档入口");
});

test("端口约定：前端调用 /api/secret，gateway 提供对应路由", async () => {
  const client = await readFile(join(DOCS, ".vitepress/theme/secret/client.ts"), "utf8");
  assert.ok(client.includes('"/api/secret"'));
  for (const path of ["/session", "/unlock", "/lock", "/docs", "/doc?path="]) {
    assert.ok(client.includes(path), `前端应调用 ${path}`);
  }

  const gateway = await readFile(
    join(DOCS, "..", "server/auth-gateway/src/secret.ts"),
    "utf8",
  );
  for (const path of ["'/session'", "'/unlock'", "'/lock'", "'/docs'", "'/doc'"]) {
    assert.ok(gateway.includes(path), `gateway 应提供 ${path}`);
  }
  assert.ok(gateway.includes("SECRET_DOC_PASSWORD"), "gateway 应读取 .env 里的全局密码");
});
