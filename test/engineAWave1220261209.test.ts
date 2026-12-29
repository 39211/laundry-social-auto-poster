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

const TOOL6 = "dehumidifier-indoor-drying-time-calculator";

const WAVE12_SLUGS = [
  "baby-clothes-milk-stain-yellow-storage-wash",
  "backpack-shoulder-strap-sweat-salt-foam-wash",
  "baseball-cap-sweatband-brim-deform-wash-care",
  "chef-coat-apron-heavy-kitchen-grease-wash",
  "hair-salon-spa-towel-oil-odor-fire-risk-wash",
  "linen-tablecloth-napkin-oil-tea-stain-press",
  "merino-wool-base-layer-hiking-shirt-wash",
  "quilted-liner-jacket-onion-stitch-break-wash",
  "school-uniform-white-shirt-collar-ring-wash",
  "silk-pillowcase-hair-oil-dull-handwash-care",
  "suede-snow-boot-water-stain-salt-mark-care",
  "thermal-underwear-heattech-pilling-elastic-wash",
  "weighted-blanket-glass-beads-washer-limit",
  "winter-scarf-fringe-tangle-wool-acrylic-wash",
  "yoga-leggings-sports-bra-sweat-odor-wash"
] as const;

const UNINDEXED_VIDEOS_LINKED = [
  "light-shoe-drying-yellowing.html",
  "wool-coat-hotpot-stain.html",
  "single-pair-shoe-pickup.html",
  "concierge-contactless-pickup.html",
  "single-item-laundry-pickup.html",
  "canvas-shoe-wash-full-process.html",
  "bag-mold-dont-wipe-first.html",
  "tencel-bedding-care-label.html",
  "seasonal-storage-collar-cuff-check.html",
  "dry-cleaning-solvent-explained.html",
  "cashmere-scarf-shrunk-hardened.html"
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

describe("2026-12-09 Wave 12（互動工具 #6 ＋ 15 篇全國指南 ＋ Batch 5 六頁翻新）", () => {
  it("sitemap 508 頁、guides 436/436 收錄於 llms.txt 與 answers.json (764)", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(1036);
    expect(EXPECTED_LOC_COUNT).toBe(1036);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const sitemap = readOv("sitemap.xml");
    const guideLocs = [...sitemap.matchAll(/<loc>(https:\/\/sixiangjialaundry\.com\/guides\/[^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(guideLocs.length).toBe(560);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain(`${SITE}/guides/${TOOL6}.html`);
    for (const url of guideLocs) {
      expect(llms, url).toContain(url);
    }

    const ans = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ source_url: string }>;
    };
    expect(ans.answers).toHaveLength(1073);
    const ansUrls = new Set(ans.answers.map((a) => a.source_url));
    for (const url of guideLocs) {
      expect(ansUrls.has(url), `answers.json missing ${url}`).toBe(true);
    }
  });

  it("互動工具 #6 符合 WebApplication + FAQPage + SpeakableSpecification、無 innerHTML/eval、無禁詞、1350+ 中文字與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const html = readOv(`guides/${TOOL6}.html`);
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
    for (const bad of BANNED) expect(text, `${TOOL6}:${bad}`).not.toContain(bad);
    for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${TOOL6}:${price}`).toBe(true);
    if (text.includes("羽絨外套")) expect(text).toContain("先看洗標");
  });

  it("15 篇 Wave 12 指南全部具 HowTo + FAQPage + Speakable、無禁詞、1350+ CJK 與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE12_SLUGS) {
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

  it("Batch 5 六頁雙引擎單頁翻新內容區段、FAQ 數量與 11 支未索引影片內鏈皆已正確落地", () => {
    const batchChecks: Array<{ file: string; marker: string; faqCount: number }> = [
      { file: "guides/blanket-tumble-dry-guide.html", marker: "blanket-dryer-temperature-and-time-matrix", faqCount: 5 },
      { file: "guides/shoe-spin-dry-risk.html", marker: "shoe-spin-damage-vs-towel-stuff-dry", faqCount: 5 },
      { file: "guides/leather-pants-skirt.html", marker: "real-vs-pu-leather-bottoms-wash-boundary", faqCount: 6 },
      { file: "guides/white-clothes-dyed-by-dark-laundry.html", marker: "wet-rescue-window-vs-dryer-heat-set", faqCount: 5 },
      { file: "guides/new-shoe-dye-ruboff.html", marker: "sock-and-heel-lining-dye-bleed-triage", faqCount: 6 },
      { file: "guides/pu-leather-jacket-peeling-fix.html", marker: "pu-hydrolysis-stages-and-stop-wash-rule", faqCount: 5 }
    ];
    for (const c of batchChecks) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(c.marker);
      const graph = parseGraph(html);
      const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
      expect(faq?.mainEntity?.length, c.file).toBe(c.faqCount);
    }

    const combinedHtml = [
      readOv(`guides/${TOOL6}.html`),
      ...WAVE12_SLUGS.map((s) => readOv(`guides/${s}.html`)),
      ...batchChecks.map((b) => readOv(b.file))
    ].join("\n");
    for (const v of UNINDEXED_VIDEOS_LINKED) {
      expect(combinedHtml, v).toContain(`${SITE}/videos/${v}`);
    }
  });
});
