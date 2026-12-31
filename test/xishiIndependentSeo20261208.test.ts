import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed } from "../scripts/check-sitemap-links";
import { generatePublicSite } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");

function readRel(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function extractJsonLdGraph(html: string): Array<Record<string, unknown>> {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u);
  if (!match?.[1]) throw new Error("Missing JSON-LD script block");
  const parsed = JSON.parse(match[1]) as { "@graph"?: Array<Record<string, unknown>> };
  return parsed["@graph"] ?? [];
}

describe("2026-12-08 洗事上門獨立部門 SEO / AEO / GEO 與品牌分線驗證", () => {
  it("洗事上門 landing page 品牌完全獨立：有 @873axiro、無 @454foyks 與 04-2452-7411、無禁詞", () => {
    const html = readRel("seo-overrides/xishi/index.html");
    expect(html).toContain('rel="canonical" href="https://sixiangjialaundry.com/xishi/"');
    expect(html).toContain("@873axiro");
    expect(html).not.toContain("@454foyks");
    expect(html).not.toContain("04-2452-7411");
    expect(html).not.toContain("0968327653");

    for (const area of ["台北市", "新北市", "桃園市", "新竹市", "新竹縣"]) {
      expect(html, area).toContain(area);
    }
    for (const price of ["599", "890", "1,190"]) {
      expect(html, price).toContain(price);
    }

    const forbidden = [
      "保證",
      "變全新",
      "恢復原色",
      "除臭",
      "殺菌",
      "滅菌",
      "除蟎",
      "防水",
      "賠",
      "退單",
      "不下水",
      "如新",
      "陰乾",
      "除霉",
      "上色覆蓋",
      "只補",
      "白鞋",
      "小白鞋"
    ];
    for (const word of forbidden) {
      expect(html, `banned word: ${word}`).not.toContain(word);
    }
  });

  it("JSON-LD @graph 包含 Service、WebPage(SpeakableSpecification)、FAQPage 與 BreadcrumbList", () => {
    const html = readRel("seo-overrides/xishi/index.html");
    const graph = extractJsonLdGraph(html);
    const byType = new Map(graph.map((node) => [String(node["@type"] ?? ""), node]));

    const service = byType.get("Service");
    expect(service).toBeDefined();
    expect(JSON.stringify(service)).toContain("@873axiro");
    expect(JSON.stringify(service)).toContain("599");
    expect(JSON.stringify(service)).toContain("890");
    expect(JSON.stringify(service)).toContain("1190");

    const webpage = byType.get("WebPage");
    expect(webpage).toBeDefined();
    expect(webpage?.author).toBeDefined();
    expect(webpage?.publisher).toBeDefined();
    expect((webpage?.speakable as Record<string, unknown> | undefined)?.["@type"]).toBe("SpeakableSpecification");

    const faq = byType.get("FAQPage");
    expect(faq).toBeDefined();
    expect(Array.isArray(faq?.mainEntity)).toBe(true);
    expect((faq?.mainEntity as unknown[]).length).toBe(8);

    expect(byType.has("BreadcrumbList")).toBe(true);
  });

  it("隔離根目錄建置產物、sitemap 與 AI 探索檔皆收錄洗事上門且保持一致性", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-seo-build-"));
    mkdirSync(join(tempRoot, "data"), { recursive: true });
    writeFileSync(join(tempRoot, "data", "business-profile.json"), readRel("data/business-profile.json"), "utf8");
    const tempOverrides = join(tempRoot, "seo-overrides");
    await symlink(join(ROOT, "seo-overrides"), tempOverrides, "junction");
    onTestFinished(async () => {
      await unlink(tempOverrides).catch(() => undefined);
      rmSync(tempRoot, { recursive: true, force: true });
    });

    await generatePublicSite({
      root: tempRoot,
      baseUrl: "https://sixiangjialaundry.com",
      now: "2026-12-08T04:00:00.000Z"
    });

    expect(existsSync(join(tempRoot, "docs/xishi/index.html"))).toBe(true);
    expect(existsSync(join(tempRoot, "docs/assets/xishi/welcome-guide.jpg"))).toBe(true);
    expect(existsSync(join(tempRoot, "docs/assets/xishi/xishi-logo.png"))).toBe(true);
    expect(existsSync(join(tempRoot, "docs/assets/xishi/xishi-logo.webp"))).toBe(true);

    const report = checkSitemapLinks();
    expect(EXPECTED_LOC_COUNT).toBe(1046);
    expect(report.locCount).toBe(1046);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const generatedSitemap = readFileSync(join(tempRoot, "docs/sitemap.xml"), "utf8");
    expect(generatedSitemap).toContain("<loc>https://sixiangjialaundry.com/xishi/</loc>");
    expect(generatedSitemap).not.toContain("<loc>https://sixiangjialaundry.com/xishi/index.html</loc>");

    const llms = readRel("seo-overrides/llms.txt");
    expect(llms).toBe(readRel("seo-overrides/.well-known/llms.txt"));
    expect(llms).toContain("https://sixiangjialaundry.com/xishi/");
    expect(llms).toContain("@873axiro");
    expect(llms).toContain("@xishi_shangmen");

    for (const rel of ["seo-overrides/index.html", "seo-overrides/hubs/shoe-care.html", "seo-overrides/services/shoe-bag-care.html"]) {
      expect(readRel(rel), rel).toContain("https://sixiangjialaundry.com/xishi/");
    }

    const indexHtml = readRel("seo-overrides/xishi/index.html");
    expect(indexHtml).toContain("https://www.instagram.com/xishi_shangmen/");
    expect(indexHtml).toContain("https://www.threads.com/@xishi_shangmen");

    const clusterSlugs = [
      "taipei-new-taipei-shoe-pickup.html",
      "taoyuan-shoe-pickup.html",
      "hsinchu-zhubei-concierge-shoe-pickup.html",
      "inspection-quote-and-free-box-guide.html"
    ];
    for (const slug of clusterSlugs) {
      expect(existsSync(join(tempRoot, "docs/xishi", slug)), slug).toBe(true);
      expect(generatedSitemap).toContain(`<loc>https://sixiangjialaundry.com/xishi/${slug}</loc>`);
      const cHtml = readRel(`seo-overrides/xishi/${slug}`);
      expect(cHtml, slug).toContain("@873axiro");
      expect(cHtml, slug).not.toContain("@454foyks");
      expect(cHtml, slug).not.toContain("04-2452-7411");
      expect(cHtml, slug).not.toContain("只補");
      const cg = extractJsonLdGraph(cHtml).map((node) => String(node["@type"] ?? ""));
      expect(cg).toContain("Service");
      expect(cg).toContain("WebPage");
      expect(cg).toContain("HowTo");
      expect(cg).toContain("FAQPage");
      expect(cg).toContain("BreadcrumbList");
    }
  }, 60_000);
});
