import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootFromHere } from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";
const TODAY = "2027-01-01";
const GENERATED_AT = "2027-01-01T01:30:00+08:00";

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
const BROKEN_CONTACT_RE = /LINE\s+@454foyks\s*或\s+傳|・LINE\s*<\/address>/u;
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

function collectAllNodes(value: unknown, out: Array<Record<string, unknown>>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectAllNodes(item, out);
    return;
  }
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    out.push(rec);
    for (const child of Object.values(rec)) {
      if (child && typeof child === "object") collectAllNodes(child, out);
    }
  }
}

function parseAllJsonLdNodes(html: string): Array<Record<string, unknown>> {
  const scriptRe = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\s*>/giu;
  const ldTypeRe = /\btype\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?:\s|$))/iu;
  const nodes: Array<Record<string, unknown>> = [];
  for (const m of html.matchAll(scriptRe)) {
    if (!ldTypeRe.test(m[1] ?? "")) continue;
    const parsed: unknown = JSON.parse(m[2] ?? "{}");
    collectAllNodes(parsed, nodes);
  }
  return nodes;
}

describe("2027-01-01 私享家 Top 6 低 CTR 翻新、0968 舊手機清除與 AI 探索檔同步", () => {
  it("突變自證：正規表示式與巢狀 JSON-LD 掃描可攔截舊手機、殘句與巢狀禁用型別", () => {
    expect(LEGACY_PHONE_RE.test("0968327653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("0968-327-653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("+886-968-327-653")).toBe(true);
    expect(LEGACY_PHONE_RE.test("04-2452-7411")).toBe(false);
    expect(STICKY_LINE_RE.test("@454foyks評估")).toBe(true);
    expect(STICKY_LINE_RE.test("LINE @454foyks 預約")).toBe(false);
    expect(BROKEN_CONTACT_RE.test("LINE @454foyks 或  傳地址")).toBe(true);
    expect(BROKEN_CONTACT_RE.test("04-2452-7411・LINE </address>")).toBe(true);
    expect(BROKEN_CONTACT_RE.test("04-2452-7411・LINE @454foyks</address>")).toBe(false);

    const nestedSample =
      '<script type="application/ld+json">{"@graph":[{"@type":"WebPage","mainEntity":{"@type":"AggregateRating"}}]}</script>' +
      '<script id="second" type="application/ld+json">{"@type":"Review"}</script>';
    const nestedTypes = new Set(parseAllJsonLdNodes(nestedSample).map((n) => String(n["@type"] ?? "")));
    expect(nestedTypes.has("AggregateRating")).toBe(true);
    expect(nestedTypes.has("Review")).toBe(true);
  });

  it("6 頁翻新頁：四欄完全同步、title<=38、desc 80..98、有效 HowTo 步驟與 FAQPage、零 0968、無殘句、零禁詞", () => {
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

      const allNodes = parseAllJsonLdNodes(html);
      expect(allNodes.length, `${rel} missing JSON-LD`).toBeGreaterThan(0);
      const wp = allNodes.find((n) => n["@type"] === "WebPage");
      expect(wp?.name, rel).toBe(title);
      expect(wp?.description, rel).toBe(desc);
      expect(wp?.dateModified, rel).toBe(TODAY);

      const types = new Set(allNodes.map((n) => String(n["@type"] ?? "")));
      expect(types.has("HowTo"), `${rel} missing HowTo`).toBe(true);
      expect(types.has("FAQPage"), `${rel} missing FAQPage`).toBe(true);
      expect(types.has("Review"), `${rel} unexpected Review`).toBe(false);
      expect(types.has("AggregateRating"), `${rel} unexpected AggregateRating`).toBe(false);
      expect(types.has("Product"), `${rel} unexpected Product`).toBe(false);

      const howto = allNodes.find((n) => n["@type"] === "HowTo");
      const steps = Array.isArray(howto?.step) ? (howto.step as Array<Record<string, unknown>>) : [];
      expect(steps.length, `${rel} HowTo steps`).toBeGreaterThanOrEqual(3);
      for (const st of steps) {
        expect(st["@type"], `${rel} HowToStep type`).toBe("HowToStep");
        expect(String(st.name ?? "").trim().length, `${rel} step name`).toBeGreaterThanOrEqual(5);
        expect(String(st.text ?? "").trim().length, `${rel} step text`).toBeGreaterThanOrEqual(10);
      }

      expect(LEGACY_PHONE_RE.test(html), `${rel} leaked legacy phone`).toBe(false);
      expect(BROKEN_CONTACT_RE.test(html), `${rel} broken contact sentence`).toBe(false);
      expect(html, rel).toContain("04-2452-7411");
      expect(html, rel).toContain("@454foyks");
      expect(html, rel).not.toContain("39211.github.io");
      expect(html, rel).not.toContain("4m-rA6hxf6");

      const metaAndHowTo = `${title}\n${desc}\n${JSON.stringify(howto ?? {})}`;
      for (const word of META_BANNED) {
        expect(metaAndHowTo, `${rel} banned word ${word}`).not.toContain(word);
      }
      expect(STICKY_LINE_RE.test(`${title}\n${desc}`), `${rel} sticky @454foyks in meta`).toBe(false);
    }
  });

  it("ai-discovery.json/.well-known/ai.json、llms.txt/.well-known/llms.txt、answers.json、guides-feed.xml 與 sitemap.xml 全面同步", () => {
    const seoDir = join(repoRootFromHere(), "seo-overrides");
    const aiRaw = readFileSync(join(seoDir, "ai-discovery.json"));
    const aiWkRaw = readFileSync(join(seoDir, ".well-known", "ai.json"));
    expect(Buffer.compare(aiRaw, aiWkRaw)).toBe(0);

    const llmsRaw = readFileSync(join(seoDir, "llms.txt"));
    const llmsWkRaw = readFileSync(join(seoDir, ".well-known", "llms.txt"));
    expect(Buffer.compare(llmsRaw, llmsWkRaw)).toBe(0);
    const llmsTxt = llmsRaw.toString("utf8");

    const discovery = JSON.parse(aiRaw.toString("utf8")) as {
      generated_at: string;
      service_pages: Array<{ url: string; title: string; description: string; lastmod?: string }>;
      support_pages: Array<{ url: string; title: string; description: string; lastmod?: string }>;
    };
    const allDiscoveryPages = [...(discovery.service_pages ?? []), ...(discovery.support_pages ?? [])];
    const sitemap = readOv("sitemap.xml");
    const feed = readOv("guides-feed.xml");
    const answersRaw = readOv("answers.json");
    const answers = JSON.parse(answersRaw) as { generated_at: string; answers: unknown[] };

    expect(discovery.generated_at).toBe(GENERATED_AT);
    expect(answers.generated_at).toBe(GENERATED_AT);
    expect(LEGACY_PHONE_RE.test(answersRaw)).toBe(false);
    expect(LEGACY_PHONE_RE.test(aiRaw.toString("utf8"))).toBe(false);
    expect(LEGACY_PHONE_RE.test(llmsTxt)).toBe(false);
    expect(LEGACY_PHONE_RE.test(feed)).toBe(false);
    expect(feed).toContain("<updated>2027-01-01T00:00:00+08:00</updated>");

    for (const rel of REFRESHED_SIX) {
      const html = readOv(rel);
      const title = meta(html, /<title>([^<]*)<\/title>/u);
      const desc = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/u);
      const url = `${SITE}/${rel}`;

      expect(sitemap, rel).toContain(`<loc>${url}</loc><lastmod>${TODAY}</lastmod>`);
      expect(llmsTxt, `llms missing ${url}`).toContain(url);
      if (rel === "services/shoe-bag-care.html" || rel === "guides/ironing-pressing-price.html") {
        expect(llmsTxt, `llms title mismatch ${rel}`).toContain(`[${title}](${url})`);
      }

      const entry = allDiscoveryPages.find((p) => p.url === url);
      expect(entry, `ai-discovery missing ${url}`).toBeTruthy();
      expect(entry?.title, rel).toBe(title);
      expect(entry?.description, rel).toBe(desc);
      if (rel.startsWith("guides/")) {
        expect(entry?.lastmod, rel).toBe(TODAY);
        expect(feed, `guides-feed missing ${url}`).toContain(`<id>${url}</id>`);
        expect(feed, `guides-feed title mismatch ${rel}`).toContain(`<title>${title}</title>`);
      }
    }
  });
});
