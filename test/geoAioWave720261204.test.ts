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

const WAVE7_SLUGS = [
  "curry-oil-hotpot-stain-clothes",
  "red-wine-soy-sauce-stain-clothes",
  "makeup-foundation-lipstick-on-collar",
  "sweat-yellow-underarm-shirt-fix",
  "bleach-orange-stain-clothes-fix",
  "white-canvas-shoes-yellowing-tissue-hack",
  "washing-machine-lint-tissue-on-dark-clothes",
  "jeans-first-wash-salt-vinegar-myth",
  "hoodie-fleece-lining-shedding-wash",
  "pillow-yellow-sweat-wash-or-replace",
  "tencel-bedding-washing-pilling-guide",
  "down-jacket-oil-stain-spot-clean",
  "cashmere-wool-scarf-wash-shrink-guide",
  "cat-dog-urine-on-duvet-mattress-pad",
  "taichung-plush-doll-cleaning-comparison"
] as const;

const BANNED = [
  "保證",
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

describe("2026-12-04 Wave-7 GEO / AIO 強化與 15 篇高流量指南", () => {
  it("sitemap 為 426 頁且無 /posts/，guides 100% 收錄於 llms.txt（防幻覺消歧）與 answers.json", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(426);
    expect(EXPECTED_LOC_COUNT).toBe(426);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const sitemap = readOv("sitemap.xml");
    const guideLocs = [...sitemap.matchAll(/<loc>(https:\/\/sixiangjialaundry\.com\/guides\/[^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(guideLocs.length).toBe(355);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain("私享家洗衣店不是 24 小時自助洗衣連鎖，台中僅西屯區青海路二段365號一間實體門市");
    expect(llms).not.toMatch(/本頁|這頁/u);
    for (const url of guideLocs) {
      expect(llms, url).toContain(url);
    }

    const ans = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ source_url: string }>;
    };
    expect(ans.answers).toHaveLength(678);
    const ansUrls = new Set(ans.answers.map((a) => a.source_url));
    for (const url of guideLocs) {
      expect(ansUrls.has(url), `answers.json missing ${url}`).toBe(true);
    }
  });

  it("15 篇新頁含 HowTo + FAQPage JSON-LD、通過禁詞／規則 5／價格與無影片檢核", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object" || !val) continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const knowledge = readOv("knowledge/index.html");
    const discovery = JSON.parse(readOv("ai-discovery.json")) as {
      generated_at: string;
      support_pages: Array<{ url: string }>;
    };
    expect(discovery.generated_at.startsWith("2026-12-04")).toBe(true);
    const discUrls = new Set(discovery.support_pages.map((p) => p.url));

    for (const slug of WAVE7_SLUGS) {
      const url = `${SITE}/guides/${slug}.html`;
      expect(knowledge, slug).toContain(url);
      expect(discUrls.has(url), slug).toBe(true);

      const html = readOv(`guides/${slug}.html`);
      const main = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
      expect(main.length, slug).toBeGreaterThan(0);
      expect(main, slug).not.toContain("<video");
      expect(main, slug).not.toContain("<iframe");
      expect(main, slug).toContain("青海路二段365號");
      expect(main, slug).toContain("東海只有收送");
      for (const w of BANNED) expect(main, `${slug} ${w}`).not.toContain(w);

      for (const m of main.matchAll(/\$\d+/gu)) {
        expect(allowedPrices.has(m[0]), `${slug} price ${m[0]}`).toBe(true);
        expect(main, slug).toContain("參考價");
        expect(main, slug).toContain("看過實品再報價");
      }

      const graph = parseGraph(html);
      const types = new Set(graph.map((n) => String(n["@type"])));
      expect(types.has("HowTo"), `${slug} HowTo`).toBe(true);
      expect(types.has("FAQPage"), `${slug} FAQPage`).toBe(true);
      expect(types.has("DryCleaningOrLaundry"), `${slug} business`).toBe(true);
    }

    const pillow = readOv("guides/pillow-yellow-sweat-wash-or-replace.html");
    expect(pillow).toContain("淡化");
    expect(pillow).not.toContain("全白");

    for (const slug of ["down-jacket-oil-stain-spot-clean", "makeup-foundation-lipstick-on-collar"]) {
      expect(readOv(`guides/${slug}.html`), slug).toContain("先看洗標");
    }
  });
});
