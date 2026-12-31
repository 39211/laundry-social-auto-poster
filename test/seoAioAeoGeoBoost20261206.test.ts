import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSitemapLinks, repoRootFromHere } from "../scripts/check-sitemap-links";

const ROOT = repoRootFromHere();
const SEO = join(ROOT, "seo-overrides");
const TOOLS = [
  "stain-and-care-label-checker.html",
  "washer-capacity-and-laundry-price-calculator.html",
  "seasonal-cleaning-schedule-planner.html",
  "bag-and-shoe-risk-triage-tool.html",
  "care-label-symbol-and-urgent-wash-decoder.html",
  "dehumidifier-indoor-drying-time-calculator.html",
  "laundry-detergent-dosage-and-stain-soak-calculator.html",
  "stain-emergency-first-aid-and-do-not-do-triage-tool.html",
  "shoe-bag-garment-bedding-mold-salvage-triage-tool.html",
  "color-bleed-dye-transfer-rescue-triage-tool.html"
];
const FORBIDDEN_LEAK = "4m-rA6hxf6";
const O04_FROZEN = new Set([
  "sticky-bag-lining.html",
  "suede-bag-care.html",
  "washing-machine-shoe-risk.html",
  "lambskin-bag-care.html",
  "leather-belt-care.html",
  "shoe-drying-heat-risk.html"
]);

function readSeo(rel: string): string {
  return readFileSync(join(SEO, rel), "utf8");
}

function jsonLdGraphs(html: string): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gu)) {
    const parsed = JSON.parse(match[1] ?? "{}") as Record<string, unknown> | Array<Record<string, unknown>>;
    if (Array.isArray(parsed)) {
      nodes.push(...parsed);
    } else if (Array.isArray(parsed["@graph"])) {
      nodes.push(...(parsed["@graph"] as Array<Record<string, unknown>>));
    } else {
      nodes.push(parsed);
    }
  }
  return nodes;
}

describe("2026-12-06 SEO/AIO/AEO/GEO 全站強化驗證", () => {
  it("AI 發現檔、pricing.md 與 ai-catalog.json 全數到位且無個人 LINE／除霉外洩", () => {
    const required = [
      "pricing.md",
      "llms-full.txt",
      "llms-lite.txt",
      ".well-known/ai-catalog.json",
      "services.json",
      "geo-targets.json",
      "knowledge-graph.json",
      "robots.txt",
      "llms.txt",
      ".well-known/llms.txt",
      "ai-discovery.json"
    ];
    for (const rel of required) {
      const full = join(SEO, rel);
      expect(existsSync(full), rel).toBe(true);
      const txt = readFileSync(full, "utf8");
      expect(txt, rel).not.toContain(FORBIDDEN_LEAK);
      expect(txt, rel).not.toContain("除霉");
    }

    const pricing = readSeo("pricing.md");
    const priceListHtml = readSeo("services/taichung-laundry-price-list.html");
    const rows = [...pricing.matchAll(/^\|\s*([^|]+?)\s*\|\s*\$(\d+)\s*\|/gmu)].map((m) => [m[1]!.trim(), m[2]!.trim()] as const);
    expect(rows.length).toBeGreaterThanOrEqual(105);
    for (const [name, price] of rows) {
      expect(priceListHtml, `${name}:$${price}`).toContain(name);
      expect(priceListHtml, `${name}:$${price}`).toContain(price);
    }
    for (const anchor of ["| 高爾夫球鞋 | $400 |", "| 涼鞋 | $200 |", "| 一般運動鞋 | $250 |", "| 羽絨被 | $600 |", "| 羊毛被 | $800 |", "| 名牌包 | $1500 |"]) {
      expect(pricing, anchor).toContain(anchor);
    }

    const llmsFull = readSeo("llms-full.txt");
    for (const tool of TOOLS) {
      expect(llmsFull, tool).toContain(tool);
    }
    expect(llmsFull).toContain("gore-tex-dwr-reproofing-wash-guide.html");
    expect(readSeo("llms.txt")).toBe(readSeo(".well-known/llms.txt"));
  });

  it("515 篇指南皆具 FAQPage 或可見 data-aeo-faq，且非凍結頁 WebPage 皆含 author、publisher 與 SpeakableSpecification", () => {
    const report = checkSitemapLinks(ROOT);
    expect(report.locCount).toBe(1046);
    expect(report.missing).toEqual([]);
    expect(report.duplicateLocs).toEqual([]);

    const guidesDir = join(SEO, "guides");
    const guideFiles = readdirSync(guidesDir).filter((f) => f.endsWith(".html"));
    expect(guideFiles.length).toBe(571);
    let faqSchemaCount = 0;
    for (const gf of guideFiles) {
      const html = readFileSync(join(guidesDir, gf), "utf8");
      const nodes = jsonLdGraphs(html);
      const hasFaqSchema = nodes.some((n) => n["@type"] === "FAQPage");
      if (hasFaqSchema) faqSchemaCount++;
      expect(hasFaqSchema || html.includes("data-aeo-faq"), gf).toBe(true);
    }
    expect(faqSchemaCount).toBeGreaterThanOrEqual(459);

    const sitemap = readSeo("sitemap.xml");
    const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/gu)].map((m) => m[1] ?? "");
    for (const loc of locs) {
      const pathname = new URL(loc).pathname;
      const rel = pathname === "/" ? "index.html" : pathname.endsWith("/") ? `${pathname.slice(1)}index.html` : pathname.slice(1);
      if (rel.startsWith("guides/") && O04_FROZEN.has(rel.slice("guides/".length))) continue;
      const html = readSeo(rel);
      const nodes = jsonLdGraphs(html);
      const webPages = nodes.filter((n) => n["@type"] === "WebPage");
      for (const wp of webPages) {
        expect(wp["author"], rel).toBeTruthy();
        expect(wp["publisher"], rel).toBeTruthy();
        expect((wp["speakable"] as Record<string, unknown> | undefined)?.["@type"], rel).toBe("SpeakableSpecification");
      }
    }
  }, 30_000);

  it("首頁連結 4 個互動工具、影片庫、棉被頁與 AI 發現端點，且 21 支影片頁皆 >= 1050 CJK", () => {
    const home = readSeo("index.html");
    for (const needle of [
      "/llms.txt",
      "/llms-full.txt",
      "/pricing.md",
      "/.well-known/ai-catalog.json",
      "/videos/",
      "/services/duvet-bedding-cleaning.html",
      ...TOOLS.map((t) => `/guides/${t}`)
    ]) {
      expect(home, needle).toContain(needle);
    }

    const vdir = join(SEO, "videos");
    const vfiles = readdirSync(vdir).filter((f) => f.endsWith(".html") && f !== "index.html");
    expect(vfiles.length).toBe(21);
    for (const vf of vfiles) {
      const html = readFileSync(join(vdir, vf), "utf8");
      const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/iu)?.[1] ?? html;
      const plain = main.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/giu, " ");
      const cjkCount = (plain.match(/[\u4e00-\u9fff]/gu) ?? []).length;
      expect(cjkCount, vf).toBeGreaterThanOrEqual(1050);
    }
  });
});
