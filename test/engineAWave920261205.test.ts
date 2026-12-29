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

const WAVE9_SLUGS = [
  "washing-machine-tub-clean-black-flakes",
  "laundry-detergent-liquid-pod-powder-guide",
  "citric-acid-bleach-baking-soda-laundry-danger",
  "allergy-bedding-hot-water-wash-guide",
  "clothes-static-electricity-pilling-guide",
  "yoga-pants-swimwear-spandex-wash-guide",
  "sunscreen-yellow-stain-on-white-clothes",
  "correction-fluid-motor-oil-stamp-ink-stain",
  "closet-mold-humidity-seasonal-storage-guide",
  "tumble-dryer-shrink-wool-ball-sheet-guide",
  "pet-hair-on-clothes-washing-machine-guide",
  "cigarette-smoke-mothball-odor-clothes-guide",
  "newborn-baby-clothes-wash-guide",
  "sofa-cover-cushion-helmet-liner-wash",
  "linen-chiffon-lace-garment-wash-guide"
] as const;

const CTR_PAGES_BATCH2 = [
  [
    "guides/wool-duvet-washing.html",
    "羊毛被可以水洗、烘乾或曬太陽嗎？防縮絨變硬判斷與 $800 參考價｜私享家洗衣店"
  ],
  [
    "guides/clothing-dye-transfer.html",
    "衣服被染色怎麼辦？洗衣串色與掉色急救判斷，先別烘乾加熱｜私享家洗衣店"
  ],
  [
    "guides/down-clump-after-wash.html",
    "羽絨外套洗完結塊怎麼辦？先看洗標分潮濕硬塊與拍蓬補救步驟｜私享家洗衣店"
  ],
  [
    "guides/bag-color-transfer.html",
    "包包被衣服染色怎麼辦？牛仔褲色移與皮革掉色判斷、勿亂擦酒精｜私享家洗衣店"
  ],
  [
    "local/nantun-laundry-pickup.html",
    "台中南屯洗衣店到府收送｜衣服、洗鞋 $250、棉被 $350 起免費收送無低消｜私享家洗衣店"
  ],
  [
    "guides/dry-cleaning-explained.html",
    "乾洗是什麼？跟水洗差在哪？乾洗原理、適用布料與 $70–$300 參考價｜私享家洗衣店"
  ],
  [
    "guides/down-duvet-washing.html",
    "羽絨被可以水洗或丟洗衣機嗎？洗標、烘乾與 $600 送洗參考價｜私享家洗衣店"
  ]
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

describe("2026-12-05 Wave 9 Engine A+B（7 頁 CTR＋容量與價目試算器＋Wave-9 15 篇指南）", () => {
  it("sitemap 458 頁、guides 387/387 收錄於 llms.txt 與 answers.json (710)", () => {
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
    expect(llms).toContain(`${SITE}/guides/washer-capacity-and-laundry-price-calculator.html`);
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

  it("互動式容量與價目試算器：WebApplication + FAQPage、無 innerHTML/eval、無禁詞、1200+ 中文字與合法價目", () => {
    const html = readOv("guides/washer-capacity-and-laundry-price-calculator.html");
    const graph = parseGraph(html);
    const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
    expect(types.has("WebApplication")).toBe(true);
    expect(types.has("FAQPage")).toBe(true);
    expect(types.has("Product")).toBe(false);
    expect(types.has("AggregateRating")).toBe(false);
    expect(html).not.toContain("innerHTML");
    expect(html).not.toContain("eval(");

    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
    const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
    expect(cjk).toBeGreaterThanOrEqual(1200);
    for (const w of BANNED) expect(text, w).not.toContain(w);
    for (const m of text.match(/\$\d+/gu) ?? []) {
      expect(allowedPrices.has(m), `calculator unexpected price ${m}`).toBe(true);
    }
  });

  it("7 頁 CTR 改寫四欄完全一致，且 Wave 9 15 篇全數通過 HowTo + FAQ + 禁詞 + 價格核檢", () => {
    for (const [rel, expectedTitle] of CTR_PAGES_BATCH2) {
      const html = readOv(rel);
      expect(html.match(/<title>([^<]*)<\/title>/u)?.[1]).toBe(expectedTitle);
      expect(html).toContain(`property="og:title" content="${expectedTitle}"`);
      expect(html).toContain(`name="twitter:title" content="${expectedTitle}"`);
      const webPage = parseGraph(html).find((n) => n["@type"] === "WebPage");
      expect(webPage?.name).toBe(expectedTitle);
      // 2026-12-16 Grok Bot headterm rescue: wool-duvet-washing dateModified updated to 2026-12-16
      const expectedDate =
        rel === "guides/wool-duvet-washing.html"
          ? "2026-12-16"
          : rel === "guides/down-duvet-washing.html"
            ? "2026-11-02"
            : "2026-12-05";
      expect(webPage?.dateModified).toBe(expectedDate);
    }

    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE9_SLUGS) {
      const html = readOv(`guides/${slug}.html`);
      const graph = parseGraph(html);
      const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
      expect(types.has("HowTo"), slug).toBe(true);
      expect(types.has("FAQPage"), slug).toBe(true);
      expect(types.has("Product"), slug).toBe(false);
      expect(types.has("AggregateRating"), slug).toBe(false);

      const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
      const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
      const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
      expect(cjk, `${slug} CJK=${cjk}`).toBeGreaterThanOrEqual(1200);
      for (const w of BANNED) expect(text, `${slug} ${w}`).not.toContain(w);
      for (const m of text.match(/\$\d+/gu) ?? []) {
        expect(allowedPrices.has(m), `${slug} unexpected price ${m}`).toBe(true);
      }
    }
  });
});
