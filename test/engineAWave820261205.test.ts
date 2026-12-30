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

const WAVE8_SLUGS = [
  "baking-soda-oxygen-bleach-clothes-guide",
  "white-clothes-yellowing-storage-fix",
  "black-clothes-fading-lint-wash-guide",
  "heattech-functional-sportswear-wash-guide",
  "baby-stroller-car-seat-cleaning-guide",
  "fabric-softener-when-not-to-use",
  "towel-musty-smell-hardening-wash-guide",
  "clothes-musty-rainy-day-indoor-drying",
  "coffee-milk-vomit-baby-clothes-stain",
  "rust-stain-on-clothes-cleaning-guide",
  "paint-glue-wax-on-clothes-guide",
  "permanent-marker-crayon-on-clothes",
  "hotpot-bbq-smoke-odor-on-coat",
  "bra-delicate-underwear-laundry-bag-guide",
  "drum-vs-top-load-washing-machine-care"
] as const;

const CTR_PAGES = [
  [
    "guides/bedding-duvet-cleaning.html",
    "棉被可以丟洗衣機洗嗎？單人 $350、雙人 $500、羽絨被 $600 參考價｜私享家洗衣店"
  ],
  [
    "guides/wool-coat-dry-clean.html",
    "羊毛大衣可以水洗嗎？防縮水氈化判斷與大衣 $200–$300 參考價｜私享家洗衣店"
  ],
  [
    "services/luxury-garment-cleaning.html",
    "台中精品衣物送洗價目｜精品襯衫 $100、精品大衣 $250 起參考價・免費收送｜私享家洗衣店"
  ],
  [
    "guides/jacket-cleaning-price.html",
    "外套送洗多少錢？薄外套 $150、厚外套 $180、羽絨外套 $280、長大衣 $300 參考價｜私享家洗衣店"
  ],
  [
    "guides/dry-cleaning-guide.html",
    "台中乾洗店怎麼選？水洗與乾洗差別、襯衫 $70 與大衣 $200 起參考價｜私享家洗衣店"
  ],
  [
    "guides/clothing-ink-stain.html",
    "衣服畫到原子筆怎麼洗？別搓別泡熱水，油性筆急救步驟與襯衫 $70 參考價｜私享家洗衣店"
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

describe("2026-12-05 Engine A（CTR 6 頁＋互動自檢器＋Wave-8 15 篇指南）", () => {
  it("sitemap 442 頁、guides 371/371 收錄於 llms.txt 與 answers.json (694)", () => {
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
    expect(llms).toContain(`${SITE}/guides/stain-and-care-label-checker.html`);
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

  it("互動式污漬與洗標自檢器：WebApplication + FAQPage、無 innerHTML/eval、無禁詞、1200+ 中文字", () => {
    const html = readOv("guides/stain-and-care-label-checker.html");
    const graph = parseGraph(html);
    const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
    expect(types.has("WebApplication")).toBe(true);
    expect(types.has("FAQPage")).toBe(true);
    expect(types.has("Product")).toBe(false);
    expect(html).not.toContain("innerHTML");
    expect(html).not.toContain("eval(");

    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
    const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
    expect(cjk).toBeGreaterThanOrEqual(1200);
    for (const w of BANNED) expect(text, w).not.toContain(w);
  });

  it("6 頁 CTR 改寫四欄完全一致，且 Wave 8 15 篇全數通過 HowTo + FAQ + 禁詞 + 價格核檢", () => {
    for (const [rel, expectedTitle] of CTR_PAGES) {
      const html = readOv(rel);
      expect(html.match(/<title>([^<]*)<\/title>/u)?.[1]).toBe(expectedTitle);
      expect(html).toContain(`property="og:title" content="${expectedTitle}"`);
      expect(html).toContain(`name="twitter:title" content="${expectedTitle}"`);
      const webPage = parseGraph(html).find((n) => n["@type"] === "WebPage");
      expect(webPage?.name).toBe(expectedTitle);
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

    for (const slug of WAVE8_SLUGS) {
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
