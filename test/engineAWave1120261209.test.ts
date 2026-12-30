import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPECTED_LOC_COUNT,
  checkSitemapLinks,
  repoRootFromHere,
  sitemapLinkReportFailed
} from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";

const TOOL5 = "care-label-symbol-and-urgent-wash-decoder";

const WAVE11_SLUGS = [
  "year-end-spring-cleaning-laundry-batch-guide",
  "curtain-sheer-blackout-shrink-hook-wash-guide",
  "removable-fabric-sofa-slipcover-shrink-wash",
  "year-end-banquet-red-wine-hotpot-stain-rescue",
  "down-jacket-collar-sunscreen-foundation-stain",
  "wool-coat-closet-moth-hole-prevention-storage",
  "faux-fur-hood-trim-matted-clump-fluff-fix",
  "electric-usb-heated-vest-jacket-wire-wash-guide",
  "velvet-corduroy-crush-pile-flatten-wash-care",
  "bedsheet-duvet-cover-wash-temperature-guide",
  "flannel-fleece-pajamas-pilling-static-wash",
  "canvas-tote-bag-print-bleed-shrink-wash-guide",
  "white-socks-gray-sole-hardening-soak-wash-fix",
  "pleated-skirt-trousers-crease-flatten-wash-care",
  "temple-incense-bbq-smoke-odor-coat-sweater-fix"
] as const;

const BANNED = [
  "保證",
  "不保證",
  "全新",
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
  "像新的",
  "像新的一樣",
  "陰乾",
  "本店實拍",
  "白鞋",
  "小白鞋",
  "除霉",
  "上色覆蓋",
  "回白",
  "100%",
  "本頁",
  "這頁",
  "只補",
  "最好",
  "第一",
  "唯一",
  "最大",
  "最小",
  "最新",
  "最終",
  "洗乾淨",
  "煥然一新",
  "免費到府",
  "負責",
  "補償",
  "退費",
  "除味",
  "洗掉",
  "除掉",
  "完全去除",
  "全白",
  "台中全市"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
  return ((JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

describe("2026-12-09 Wave 11（互動工具 #5 ＋ 15 篇全國指南 ＋ Batch 4 五頁翻新）", () => {
  it("sitemap 508 頁、guides 436/436 收錄於 llms.txt 與 answers.json (764)", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(1066);
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const sitemap = readOv("sitemap.xml");
    const guideLocs = [...sitemap.matchAll(/<loc>(https:\/\/sixiangjialaundry\.com\/guides\/[^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(guideLocs.length).toBe(560);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain(`${SITE}/guides/${TOOL5}.html`);
    for (const url of guideLocs) {
      expect(llms, url).toContain(url);
    }

    const ans = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ source_url: string }>;
    };
    expect(ans.answers).toHaveLength(1093);
    const ansUrls = new Set(ans.answers.map((a) => a.source_url));
    for (const url of guideLocs) {
      expect(ansUrls.has(url), `answers.json missing ${url}`).toBe(true);
    }
  });

  it("互動工具 #5 符合 WebApplication + FAQPage + SpeakableSpecification、無 innerHTML/eval、無禁詞、1350+ 中文字與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const html = readOv(`guides/${TOOL5}.html`);
    const graph = parseGraph(html);
    const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
    expect(types.has("WebApplication")).toBe(true);
    expect(types.has("FAQPage")).toBe(true);
    expect(types.has("Product")).toBe(false);
    expect(types.has("AggregateRating")).toBe(false);
    const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
    expect(wp?.["author"]).toBeTruthy();
    expect(wp?.["publisher"]).toBeTruthy();
    expect((wp?.["speakable"] as Record<string, unknown> | undefined)?.["@type"]).toBe("SpeakableSpecification");

    expect(html).not.toContain("innerHTML");
    expect(html).not.toContain("eval(");

    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
    const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
    expect(cjk).toBeGreaterThanOrEqual(1350);
    for (const bad of BANNED) expect(text, `${TOOL5}:${bad}`).not.toContain(bad);
    for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${TOOL5}:${price}`).toBe(true);
    if (text.includes("羽絨外套")) expect(text).toContain("先看洗標");
  });

  it("15 篇 Wave 11 指南全部具 HowTo + FAQPage + Speakable、無禁詞、1350+ CJK 與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE11_SLUGS) {
      const html = readOv(`guides/${slug}.html`);
      const graph = parseGraph(html);
      const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
      expect(types.has("HowTo"), slug).toBe(true);
      expect(types.has("FAQPage"), slug).toBe(true);
      expect(types.has("Product"), slug).toBe(false);
      expect(types.has("AggregateRating"), slug).toBe(false);
      const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
      expect(wp?.["author"], slug).toBeTruthy();
      expect(wp?.["publisher"], slug).toBeTruthy();
      expect((wp?.["speakable"] as Record<string, unknown> | undefined)?.["@type"], slug).toBe("SpeakableSpecification");

      const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
      const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
      const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
      expect(cjk, slug).toBeGreaterThanOrEqual(1350);
      for (const bad of BANNED) expect(text, `${slug}:${bad}`).not.toContain(bad);
      for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${slug}:${price}`).toBe(true);
      if (text.includes("羽絨外套")) expect(text, slug).toContain("先看洗標");
      expect(text, slug).not.toMatch(/東海[^。；，]{0,12}(門市|店面)(?!，|。|；)/);
    }
  });

  it("Batch 4 五頁雙引擎單頁翻新內容區段與 FAQ 數量皆已正確落地", () => {
    const batchChecks: Array<{ file: string; marker: string; faqCount: number | null }> = [
      { file: "guides/plush-doll-cleaning.html", marker: "plush-doll-filling-and-battery-triage", faqCount: 10 },
      { file: "guides/taichung-clothes-laundry-pickup-guide.html", marker: "pickup-bagging-and-turnaround-prep", faqCount: 5 },
      { file: "guides/jacket-cleaning-price.html", marker: "jacket-material-lining-price-factors", faqCount: null },
      { file: "guides/down-duvet-washing.html", marker: "down-duvet-clump-odor-drying-check", faqCount: null },
      { file: "guides/down-jacket-cleaning.html", marker: "down-jacket-cuff-collar-oil-and-baffle-recovery", faqCount: 11 }
    ];
    for (const c of batchChecks) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(c.marker);
      const graph = parseGraph(html);
      const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
      if (c.faqCount === null) {
        expect(faq, c.file).toBeUndefined();
      } else {
        expect(faq?.mainEntity?.length, c.file).toBe(c.faqCount);
      }
    }
  });
});
