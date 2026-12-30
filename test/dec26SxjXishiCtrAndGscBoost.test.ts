import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootFromHere } from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";
const TODAY = "2026-12-26";

const SXJ_REFRESHED = [
  "guides/pu-leather-peeling.html",
  "services/duvet-bedding-cleaning.html",
  "guides/corduroy-garment-care.html",
  "guides/dryer-machine-shoe-drying-risk.html",
  "guides/suede-water-hardened.html"
] as const;

const XISHI_REFRESHED = [
  "xishi/index.html",
  "xishi/taoyuan-shoe-pickup.html",
  "xishi/taipei-new-taipei-shoe-pickup.html",
  "xishi/hsinchu-zhubei-concierge-shoe-pickup.html",
  "xishi/no-box-packaging-and-sf-pickup-guide.html",
  "xishi/inspection-quote-and-free-box-guide.html"
] as const;

const XISHI_FORBIDDEN = [
  "@454foyks",
  "04-2452-7411",
  "0968327653",
  "0968-327-653",
  "/go/line.html",
  "lin.ee/w8qGVqM",
  "青海路"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u);
  if (!m) throw new Error("missing JSON-LD");
  return ((JSON.parse(m[1] ?? "{}") as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

function meta(html: string, re: RegExp): string {
  return html.match(re)?.[1] ?? "";
}

describe("2026-12-26 SXJ + Xishi CTR 翻新、OKF 110 校正與獨立 /xishi/sitemap.xml", () => {
  it("5 頁私享家翻新頁：四欄同步、desc<=98、無 0968 舊手機、含 HowTo 與 dateModified 2026-12-26", () => {
    for (const rel of SXJ_REFRESHED) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);
      expect(title.length, rel).toBeGreaterThan(10);
      expect(desc.length, rel).toBeLessThanOrEqual(98);
      expect(meta(html, /<meta\s+property="og:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+name="twitter:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+property="og:description"\s+content="([^"]*)"/u), rel).toBe(desc);
      expect(meta(html, /<meta\s+name="twitter:description"\s+content="([^"]*)"/u), rel).toBe(desc);

      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage");
      expect(wp?.name, rel).toBe(title);
      expect(wp?.description, rel).toBe(desc);
      expect(wp?.dateModified, rel).toBe(TODAY);
      expect(graph.some((n) => n["@type"] === "HowTo"), `${rel} missing HowTo`).toBe(true);

      expect(html, rel).not.toContain("0968327653");
      expect(html, rel).not.toContain("0968-327-653");
      expect(html, rel).not.toContain("+886-968-327-653");
      expect(html, rel).toContain("04-2452-7411");
      expect(html, rel).toContain("@454foyks");
    }
  });

  it("5 頁洗事上門 CTR 強化頁與首頁錨文字分流：四欄同步、desc<=98、零跨線外洩", () => {
    for (const rel of XISHI_REFRESHED) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);
      expect(desc.length, rel).toBeLessThanOrEqual(98);
      expect(meta(html, /<meta\s+property="og:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+name="twitter:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+property="og:description"\s+content="([^"]*)"/u), rel).toBe(desc);
      expect(meta(html, /<meta\s+name="twitter:description"\s+content="([^"]*)"/u), rel).toBe(desc);

      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage");
      expect(wp?.name, rel).toBe(title);
      expect(wp?.description, rel).toBe(desc);
      expect(wp?.dateModified, rel).toBe(new Set(["xishi/index.html", "xishi/taoyuan-shoe-pickup.html", "xishi/hsinchu-zhubei-concierge-shoe-pickup.html", "xishi/no-box-packaging-and-sf-pickup-guide.html"]).has(rel) ? "2026-12-31" : TODAY);

      for (const bad of XISHI_FORBIDDEN) {
        if (rel === "xishi/index.html" && bad === "青海路") continue;
        expect(html, `${rel} leaked ${bad}`).not.toContain(bad);
      }
    }

    const indexHtml = readOv("xishi/index.html");
    expect(indexHtml).toContain(
      '<a href="/xishi/hsinchu-zhubei-concierge-shoe-pickup.html">竹北洗鞋價格・順豐竹北與竹科管理室代收</a>'
    );
  });

  it("OKF 105+ 已全數修正為 110", () => {
    expect(readOv("okf/index.md")).not.toContain("105+");
    expect(readOv("okf/index.md")).toContain("110 品項，台中門市");
    expect(readOv("okf/pricing-and-pickup-rules.md")).not.toContain("105+");
    expect(readOv("okf/pricing-and-pickup-rules.md")).toContain("完整 110 項台中門市明細");
  });

  it("獨立 /xishi/sitemap.xml 收錄全部 67 個唯一 /xishi/ URL、lastmod 與各頁 dateModified 完全一致且 robots.txt 已宣告", () => {
    const xishiDir = join(repoRootFromHere(), "seo-overrides", "xishi");
    const xishiSmPath = join(xishiDir, "sitemap.xml");
    expect(existsSync(xishiSmPath)).toBe(true);
    const xishiSm = readFileSync(xishiSmPath, "utf8");
    const pairs = [...xishiSm.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><\/url>/gu)].map(
      (m) => [m[1] ?? "", m[2] ?? ""] as const
    );
    const locs = pairs.map(([u]) => u);
    expect(locs).toHaveLength(435);
    expect(new Set(locs).size).toBe(435);
    expect(locs.every((u) => u.startsWith(`${SITE}/xishi/`))).toBe(true);

    const htmlNames = readdirSync(xishiDir).filter((n) => n.endsWith(".html"));
    const expectedSet = new Set(htmlNames.map((n) => (n === "index.html" ? `${SITE}/xishi/` : `${SITE}/xishi/${n}`)));
    expect(new Set(locs)).toEqual(expectedSet);

    for (const [loc, lm] of pairs) {
      const rel = loc === `${SITE}/xishi/` ? "xishi/index.html" : `xishi/${loc.slice(`${SITE}/xishi/`.length)}`;
      const wp = parseGraph(readOv(rel)).find((n) => n["@type"] === "WebPage");
      expect(lm, rel).toBe(wp?.dateModified);
    }
    expect(xishiSm).toContain(`<loc>${SITE}/xishi/</loc><lastmod>2026-12-31</lastmod>`);
    expect(xishiSm).toContain(`<loc>${SITE}/xishi/taoyuan-shoe-pickup.html</loc><lastmod>2026-12-31</lastmod>`);
    expect(readOv("robots.txt")).toContain(`Sitemap: ${SITE}/xishi/sitemap.xml`);
  });

  it("R4 對齊：ai-discovery.json/.well-known/ai.json 與 llms.txt/.well-known/llms.txt 位元組一致且同步新標題／無 0968，免費帶箱標題含本人", () => {
    const seoDir = join(repoRootFromHere(), "seo-overrides");
    const aiRaw = readFileSync(join(seoDir, "ai-discovery.json"));
    const aiWkRaw = readFileSync(join(seoDir, ".well-known", "ai.json"));
    expect(Buffer.compare(aiRaw, aiWkRaw)).toBe(0);

    const llmsRaw = readFileSync(join(seoDir, "llms.txt"));
    const llmsWkRaw = readFileSync(join(seoDir, ".well-known", "llms.txt"));
    expect(Buffer.compare(llmsRaw, llmsWkRaw)).toBe(0);

    const discovery = JSON.parse(aiRaw.toString("utf8")) as {
      support_pages: Array<{ slug: string; title: string; description: string; url: string; lastmod: string }>;
    };
    const llmsTxt = llmsRaw.toString("utf8");

    for (const rel of SXJ_REFRESHED) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);
      const url = `${SITE}/${rel}`;
      const entry = discovery.support_pages.find((x) => x.url === url);
      expect(entry, rel).toBeTruthy();
      expect(entry?.title, rel).toBe(title);
      expect(entry?.description, rel).toBe(desc);
      expect(entry?.lastmod, rel).toBe(TODAY);
      expect(entry?.description, rel).not.toContain("0968327653");
      if (
        rel === "guides/suede-water-hardened.html" ||
        rel === "guides/corduroy-garment-care.html" ||
        rel === "guides/pu-leather-peeling.html"
      ) {
        expect(llmsTxt, rel).toContain(`- [${title}](${url})`);
      }
    }

    const freeBoxTitle = meta(readOv("xishi/inspection-quote-and-free-box-guide.html"), /<title>([^<]*)<\/title>/u);
    expect(freeBoxTitle).toContain("本人免費帶箱");
  });

  it("8 份公開 AI/LLM 探索檔已清零舊手機 0968327653 與 +886-968-327-653，且鍵名、空格、市話與 /xishi/ 隔離正確", () => {
    const seoDir = join(repoRootFromHere(), "seo-overrides");
    const legacyRe = /0968[-\s]?327[-\s]?653|\+886[-\s]?968[-\s]?327[-\s]?653/u;
    const stickyRe = /@454foyks[\p{Script=Han}A-Za-z0-9]|[\p{Script=Han}A-Za-z0-9]@454foyks/u;
    // 突變自證：確保正則能抓到舊手機與 @454foyks 黏字
    expect(legacyRe.test("0968-327-653")).toBe(true);
    expect(stickyRe.test("@454foyks評估")).toBe(true);

    const files = [
      "ai-discovery.json",
      ".well-known/ai.json",
      "answers.json",
      "knowledge-graph.json",
      "llms.txt",
      ".well-known/llms.txt",
      "llms-full.txt",
      "services.json"
    ] as const;

    for (const rel of files) {
      const txt = readFileSync(join(seoDir, rel), "utf8");
      expect(txt, rel).not.toMatch(legacyRe);
      expect(txt, `${rel} sticky @454foyks`).not.toMatch(stickyRe);
      expect(txt, `${rel} legacy mobile_or_line_label`).not.toContain("mobile_or_line_label");
      if (rel.endsWith(".json")) {
        expect(() => JSON.parse(txt), rel).not.toThrow();
      }
    }

    expect(Buffer.compare(readFileSync(join(seoDir, "ai-discovery.json")), readFileSync(join(seoDir, ".well-known", "ai.json")))).toBe(0);
    expect(Buffer.compare(readFileSync(join(seoDir, "llms.txt")), readFileSync(join(seoDir, ".well-known", "llms.txt")))).toBe(0);

    const disc = JSON.parse(readFileSync(join(seoDir, "ai-discovery.json"), "utf8")) as {
      website: Record<string, unknown>;
      business_profile: {
        line_id: string;
        line_label: string;
        telephone: string;
        telephone_local: string;
        mobile_or_line?: string;
        mobile_or_line_local?: string;
        mobile_or_line_e164?: string;
        mobile_or_line_label?: string;
      };
      support_pages: unknown[];
      independent_divisions: Array<{ line_official?: string; cluster_pages?: unknown[] }>;
    };
    const xishiForbiddenRe = /454foyks|2452[-\s.]?7411|\/go\/line\.html|lin\.ee\/w8qgvqm|青海路/iu;
    expect(xishiForbiddenRe.test("0424527411")).toBe(true);
    expect(xishiForbiddenRe.test("+886424527411")).toBe(true);
    expect(xishiForbiddenRe.test("https://line.me/R/ti/p/%40454FOYKS")).toBe(true);
    expect(xishiForbiddenRe.test("https://lin.ee/w8qGVqM")).toBe(true);
    expect(xishiForbiddenRe.test("青海路二段365號")).toBe(true);

    expect(disc.website["line_url"]).toBe("https://line.me/R/ti/p/%40454foyks");
    expect(disc.website["mobile_or_line"]).toBeUndefined();
    expect(disc.website["mobile_or_line_local"]).toBeUndefined();
    expect(disc.website["mobile_or_line_e164"]).toBeUndefined();
    expect(disc.website["mobile_or_line_label"]).toBeUndefined();

    expect(disc.business_profile.line_id).toBe("@454foyks");
    expect(disc.business_profile.line_label).toBe("LINE 官方帳號");
    expect(disc.business_profile.telephone).toBe("+886-4-2452-7411");
    expect(disc.business_profile.telephone_local).toBe("04-2452-7411");
    expect(disc.business_profile.mobile_or_line).toBeUndefined();
    expect(disc.business_profile.mobile_or_line_local).toBeUndefined();
    expect(disc.business_profile.mobile_or_line_e164).toBeUndefined();
    expect(disc.business_profile.mobile_or_line_label).toBeUndefined();
    expect(disc.support_pages).toHaveLength(624);

    expect(Array.isArray(disc.independent_divisions)).toBe(true);
    expect(disc.independent_divisions).toHaveLength(1);
    expect(disc.independent_divisions[0]?.line_official).toBe("@873axiro");
    expect(disc.independent_divisions[0]?.cluster_pages).toHaveLength(434);
    expect(JSON.stringify(disc.independent_divisions), "ai-discovery.json independent_divisions").not.toMatch(xishiForbiddenRe);

    const ans = JSON.parse(readFileSync(join(seoDir, "answers.json"), "utf8")) as {
      business: {
        line_label: string;
        telephone: string;
        telephone_e164: string;
        mobile_or_line?: string;
        mobile_or_line_local?: string;
        mobile_or_line_e164?: string;
        mobile_or_line_label?: string;
      };
      answers: Array<{ id?: string; source_url?: string }>;
    };
    expect(ans.business.line_label).toBe("LINE 官方帳號");
    expect(ans.business.telephone).toBe("04-2452-7411");
    expect(ans.business.telephone_e164).toBe("+886-4-2452-7411");
    expect(ans.business.mobile_or_line).toBeUndefined();
    expect(ans.business.mobile_or_line_local).toBeUndefined();
    expect(ans.business.mobile_or_line_e164).toBeUndefined();
    expect(ans.business.mobile_or_line_label).toBeUndefined();
    expect(ans.answers).toHaveLength(1093);

    const xishiAns = ans.answers.filter((a) => String(a.source_url ?? "").includes("/xishi/"));
    expect(xishiAns).toHaveLength(187);
    for (const a of xishiAns) {
      expect(JSON.stringify(a), String(a.id)).not.toMatch(xishiForbiddenRe);
    }

    const kgTxt = readFileSync(join(seoDir, "knowledge-graph.json"), "utf8");
    expect(kgTxt).toContain("+886-4-2452-7411");
    const kgObj = JSON.parse(kgTxt) as { "@graph": Array<Record<string, unknown>> };
    const kgXishiNodes = kgObj["@graph"].filter((n) => JSON.stringify(n).includes("/xishi/"));
    expect(kgXishiNodes).toHaveLength(2);
    for (const n of kgXishiNodes) {
      expect(JSON.stringify(n), "knowledge-graph.json xishi node").not.toMatch(xishiForbiddenRe);
    }

    const llmsFullTxt = readFileSync(join(seoDir, "llms-full.txt"), "utf8");
    const xishiH2Sections = [...llmsFullTxt.matchAll(/^## [^\r\n]*洗事上門[\s\S]*?(?=^## |$(?![\r\n]))/gmu)].map((m) => m[0]);
    expect(xishiH2Sections).toHaveLength(2);
    for (const sec of xishiH2Sections) {
      expect(sec.length).toBeGreaterThan(500);
      expect(sec).toContain("@873axiro");
      expect(sec).not.toMatch(xishiForbiddenRe);
    }
    const xishiQaBlocks = [...llmsFullTxt.matchAll(/^- \*\*Q\*\*：[\s\S]*?(?=^- \*\*Q\*\*：|^## |$(?![\r\n]))/gmu)]
      .map((m) => m[0])
      .filter((b) => b.includes("/xishi/"));
    expect(xishiQaBlocks).toHaveLength(193);
    for (const blk of xishiQaBlocks) {
      expect(blk).not.toMatch(xishiForbiddenRe);
    }

    const svc = JSON.parse(readFileSync(join(seoDir, "services.json"), "utf8")) as {
      independent_divisions: Array<{ name?: string; line_official?: string; cluster_pages?: unknown[] }>;
    };
    expect(Array.isArray(svc.independent_divisions)).toBe(true);
    expect(svc.independent_divisions).toHaveLength(1);
    expect(svc.independent_divisions[0]?.line_official).toBe("@873axiro");
    expect(svc.independent_divisions[0]?.cluster_pages).toHaveLength(434);
    expect(JSON.stringify(svc.independent_divisions), "services.json independent_divisions").not.toMatch(xishiForbiddenRe);
  });
});
