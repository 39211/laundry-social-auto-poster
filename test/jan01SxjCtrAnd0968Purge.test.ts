import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootFromHere } from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";
const TODAY = "2027-01-01";

const REFRESHED_SIX = [
  "guides/permanent-marker-crayon-on-clothes.html",
  "services/shoe-bag-care.html",
  "guides/ironing-pressing-price.html",
  "guides/rust-stain-on-clothes-cleaning-guide.html",
  "guides/cat-dog-urine-on-duvet-mattress-pad.html",
  "guides/paint-glue-wax-on-clothes-guide.html"
] as const;

const LEGACY_PHONE_RE = /0968[-\s]?327[-\s]?653|\+886[-\s]?968[-\s]?327[-\s]?653/u;
const STICKY_LINE_RE = /@454foyks[\p{Script=Han}A-Za-z0-9]|[\p{Script=Han}A-Za-z0-9]@454foyks/u;
const META_BANNED = [
  "保證",
  "全新",
  "恢復原色",
  "除臭",
  "殺菌",
  "滅菌",
  "除蟎",
  "如新",
  "陰乾",
  "除霉",
  "100%",
  "最好",
  "第一",
  "唯一",
  "洗乾淨",
  "全白"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function meta(html: string, re: RegExp): string {
  return html.match(re)?.[1] ?? "";
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const m = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/u);
  if (!m) throw new Error("missing JSON-LD");
  return ((JSON.parse(m[1] ?? "{}") as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

describe("2027-01-01 私享家 Top 6 低 CTR 翻新、0968 舊手機清除與 AI 探索檔同步", () => {
  it("突變自證：正規表示式可準確攔截舊手機與 @454foyks 黏字", () => {
    expect(LEGACY_PHONE_RE.test("0968327653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("0968-327-653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("+886-968-327-653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("04-2452-7411")).toBe(false);
    expect(STICKY_LINE_RE.test("@454foyks評估")).toBe(true);
    expect(STICKY_LINE_RE.test("LINE @454foyks 預約")).toBe(false);
  });

  it("6 頁翻新頁：四欄完全同步、title<=38、desc 80..98、含 HowTo 與 FAQPage、零 0968、零禁詞", () => {
    for (const rel of REFRESHED_SIX) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);

      expect(title.length, `${rel} title=${title}`).toBeGreaterThanOrEqual(18);
      expect(title.length, `${rel} title=${title}`).toBeLessThanOrEqual(38);
      expect(desc.length, `${rel} desc=${desc}`).toBeGreaterThanOrEqual(80);
      expect(desc.length, `${rel} desc=${desc}`).toBeLessThanOrEqual(98);

      expect(meta(html, /<meta\s+property="og:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+name="twitter:title"\s+content="([^"]*)"/u), rel).toBe(title);
      expect(meta(html, /<meta\s+property="og:description"\s+content="([^"]*)"/u), rel).toBe(desc);
      expect(meta(html, /<meta\s+name="twitter:description"\s+content="([^"]*)"/u), rel).toBe(desc);

      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage");
      expect(wp?.name, rel).toBe(title);
      expect(wp?.description, rel).toBe(desc);
      expect(wp?.dateModified, rel).toBe(TODAY);

      const types = new Set(graph.map((n) => String(n["@type"] ?? "")));
      expect(types.has("HowTo"), `${rel} missing HowTo`).toBe(true);
      expect(types.has("FAQPage"), `${rel} missing FAQPage`).toBe(true);
      expect(types.has("Review"), `${rel} unexpected Review`).toBe(false);
      expect(types.has("AggregateRating"), `${rel} unexpected AggregateRating`).toBe(false);
      expect(types.has("Product"), `${rel} unexpected Product`).toBe(false);

      expect(LEGACY_PHONE_RE.test(html), `${rel} leaked legacy phone`).toBe(false);
      expect(html, rel).toContain("04-2452-7411");
      expect(html, rel).toContain("@454foyks");
      expect(html, rel).not.toContain("39211.github.io");
      expect(html, rel).not.toContain("4m-rA6hxf6");

      const howto = graph.find((n) => n["@type"] === "HowTo");
      const metaAndHowTo = `${title}\n${desc}\n${JSON.stringify(howto ?? {})}`;
      for (const word of META_BANNED) {
        expect(metaAndHowTo, `${rel} banned word ${word}`).not.toContain(word);
      }
      expect(STICKY_LINE_RE.test(`${title}\n${desc}`), `${rel} sticky @454foyks in meta`).toBe(false);
    }
  });

  it("ai-discovery.json/.well-known/ai.json、llms.txt/.well-known/llms.txt、answers.json 與 sitemap.xml 全面同步", () => {
    const seoDir = join(repoRootFromHere(), "seo-overrides");
    const aiRaw = readFileSync(join(seoDir, "ai-discovery.json"));
    const aiWkRaw = readFileSync(join(seoDir, ".well-known", "ai.json"));
    expect(Buffer.compare(aiRaw, aiWkRaw)).toBe(0);

    const llmsRaw = readFileSync(join(seoDir, "llms.txt"));
    const llmsWkRaw = readFileSync(join(seoDir, ".well-known", "llms.txt"));
    expect(Buffer.compare(llmsRaw, llmsWkRaw)).toBe(0);

    const discovery = JSON.parse(aiRaw.toString("utf8")) as {
      service_pages: Array<{ url: string; title: string; description: string; lastmod?: string }>;
      support_pages: Array<{ url: string; title: string; description: string; lastmod?: string }>;
    };
    const allDiscoveryPages = [...(discovery.service_pages ?? []), ...(discovery.support_pages ?? [])];
    const sitemap = readOv("sitemap.xml");
    const answersRaw = readOv("answers.json");
    const answers = JSON.parse(answersRaw) as { generated_at: string; answers: unknown[] };

    expect(answers.generated_at).toBe("2027-01-01T01:30:00+08:00");
    expect(LEGACY_PHONE_RE.test(answersRaw)).toBe(false);
    expect(LEGACY_PHONE_RE.test(aiRaw.toString("utf8"))).toBe(false);
    expect(LEGACY_PHONE_RE.test(llmsRaw.toString("utf8"))).toBe(false);

    for (const rel of REFRESHED_SIX) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);
      const url = `${SITE}/${rel}`;

      expect(sitemap, rel).toContain(`<loc>${url}</loc><lastmod>${TODAY}</lastmod>`);
      const entry = allDiscoveryPages.find((p) => p.url === url);
      expect(entry, `ai-discovery missing ${url}`).toBeTruthy();
      expect(entry?.title, rel).toBe(title);
      expect(entry?.description, rel).toBe(desc);
      if (rel.startsWith("guides/")) {
        expect(entry?.lastmod, rel).toBe(TODAY);
      }
    }
  });
});
