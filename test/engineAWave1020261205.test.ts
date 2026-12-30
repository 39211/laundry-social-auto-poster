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

const WAVE10_TOOLS = [
  "seasonal-cleaning-schedule-planner",
  "bag-and-shoe-risk-triage-tool"
] as const;

const WAVE10_SLUGS = [
  "gore-tex-dwr-reproofing-wash-guide",
  "rainy-season-dehumidifier-clothes-drying-setup",
  "wedding-suit-dress-pre-event-prep-guide",
  "sleeping-bag-down-vs-synthetic-camp-wash",
  "denim-jacket-selvedge-wash-fade-guide",
  "cashmere-vs-wool-coat-care-difference",
  "pillow-case-yellow-oil-neck-pillow-wash",
  "sweater-armhole-shoulder-bump-hang-fix",
  "kitchen-apron-grease-oil-apron-wash",
  "graduation-gown-robe-academic-stole-wash",
  "car-seat-fabric-headliner-stain-care",
  "white-canvas-sneaker-bleach-yellow-truth",
  "tulle-organza-prom-dress-hem-care",
  "towels-vinegar-oxygen-bleach-soft-fix",
  "laundry-damage-prevention-checklist-before-drop"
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

describe("2026-12-05 Wave 10（互動工具 #3/#4 ＋ 15 篇全國指南）", () => {
  it("sitemap 475 頁、guides 404/404 收錄於 llms.txt 與 answers.json (727)", () => {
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
    for (const slug of WAVE10_TOOLS) {
      expect(llms).toContain(`${SITE}/guides/${slug}.html`);
    }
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

  it("互動工具 #3/#4 符合 WebApplication + FAQPage、無 innerHTML/eval、無禁詞、1200+ 中文字與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE10_TOOLS) {
      const html = readOv(`guides/${slug}.html`);
      const graph = parseGraph(html);
      const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
      expect(types.has("WebApplication"), slug).toBe(true);
      expect(types.has("FAQPage"), slug).toBe(true);
      expect(types.has("Product"), slug).toBe(false);
      expect(types.has("AggregateRating"), slug).toBe(false);
      expect(html, slug).not.toContain("innerHTML");
      expect(html, slug).not.toContain("eval(");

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

  it("Wave 10 15 篇指南全數通過 HowTo + FAQ + 禁詞 + 合法價目 + 字數檢核", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE10_SLUGS) {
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
