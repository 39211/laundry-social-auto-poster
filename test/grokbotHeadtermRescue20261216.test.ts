import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITEWIDE_BANNED_MARKERS, repoRootFromHere } from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";

const MODIFIED_HTML_FILES = [
  "index.html",
  "services/shoe-bag-care.html",
  "services/taichung-xitun-laundry.html",
  "services/luxury-bag-cleaning.html",
  "services/suit-dry-cleaning.html",
  "services/wool-coat-cleaning.html",
  "services/duvet-bedding-cleaning.html",
  "services/taichung-citywide-laundry-pickup.html",
  "services/down-jacket-cleaning.html",
  "hubs/local-pickup.html",
  "guides/taichung-shoe-cleaning-how-to-choose.html",
  "guides/taichung-laundry-service-search.html",
  "guides/taichung-bag-cleaning-how-to-choose.html",
  "guides/dry-cleaning-guide.html",
  "guides/taichung-luxury-clothes-dry-cleaning.html",
  "guides/what-is-dry-cleaning-and-price.html",
  "guides/wool-duvet-washing.html",
  "guides/wool-duvet-dry-cleaning-price.html",
  "guides/taichung-clothes-laundry-pickup-guide.html",
  "guides/suede-jacket-cleaning.html",
  "guides/suede-jacket-water-wash-or-dry-clean.html",
  "guides/suede-jacket-cleaning-price.html",
  "guides/clothing-alteration-with-laundry.html",
  "guides/taichung-clothing-alteration-pickup.html",
  "guides/birkenstock-care.html",
  "guides/suede-shoe-cleaning.html",
  "guides/white-clothes-dyed-by-dark-laundry.html",
  "guides/blanket-cleaning-price.html"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function collectJsonLdNodes(value: unknown, out: Array<Record<string, unknown>>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdNodes(item, out);
    return;
  }
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    out.push(rec);
    if (Array.isArray(rec["@graph"])) {
      collectJsonLdNodes(rec["@graph"], out);
    }
  }
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const scriptRe = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\s*>/giu;
  const ldTypeRe = /\btype\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?:\s|$))/iu;
  const nodes: Array<Record<string, unknown>> = [];
  for (const m of html.matchAll(scriptRe)) {
    if (!ldTypeRe.test(m[1] ?? "")) continue;
    const parsed: unknown = JSON.parse(m[2] ?? "{}");
    collectJsonLdNodes(parsed, nodes);
  }
  return nodes;
}

describe("2026-12-16 Grok Bot headterm rescue", () => {
  it("JSON-LD 掃描涵蓋獨立頂層物件、帶屬性與含 '>' 屬性值之標籤與 @graph", () => {
    const sample =
      '<script type="application/ld+json">{"@graph":[{"@type":"WebPage"}]}</script>' +
      '<script id="review" type="application/ld+json">{"@context":"https://schema.org","@type":"Review"}</script>' +
      '<script data-note="A > B" type="application/ld+json">{"@type":"Review"}</script >' +
      '<script type=\'application/ld+json\' data-x="1">{"@type":"AggregateRating"}</script>';
    const allNodes = parseGraph(sample);
    const dumped = JSON.stringify(allNodes);
    expect(dumped).toMatch(/"Review"/);
    expect(dumped).toMatch(/"AggregateRating"/);
    expect(allNodes.filter((n) => n["@type"] === "Review")).toHaveLength(2);
  });

  it("所有修改頁面具備 dateModified 2026-12-16、有效 JSON-LD、無 Review/AggregateRating、無禁詞與無舊網域外洩", () => {
    for (const rel of MODIFIED_HTML_FILES) {
      const html = readOv(rel);
      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage");
      const expectedDate =
        rel === "services/shoe-bag-care.html"
          ? "2027-01-01"
          : rel === "services/duvet-bedding-cleaning.html"
            ? "2026-12-26"
            : "2026-12-16";
      expect(wp?.dateModified, rel).toBe(expectedDate);
      const jsonText = JSON.stringify(graph);
      expect(jsonText, rel).not.toMatch(/"(?:Review|AggregateRating|Product)"/);
      expect(html, rel).not.toContain("39211.github.io");
      expect(html, rel).not.toContain("4m-rA6hxf6");
      for (const word of SITEWIDE_BANNED_MARKERS) {
        expect(html, `${rel} ${word}`).not.toContain(word);
      }
    }
  });

  it("四大頭詞與四大掉出詞核心著陸頁具備實體門市信號、參考價與互鏈", () => {
    const shoeChoose = readOv("guides/taichung-shoe-cleaning-how-to-choose.html");
    expect(shoeChoose).toContain('id="shoe-shop-comparison"');
    expect(shoeChoose).toContain("青海路二段365號");

    const laundrySearch = readOv("guides/taichung-laundry-service-search.html");
    expect(laundrySearch).toContain('id="taichung-laundry-hub-nav"');
    expect(laundrySearch).toContain(`${SITE}/services/luxury-bag-cleaning.html`);

    const bagService = readOv("services/luxury-bag-cleaning.html");
    expect(bagService).toContain('id="taichung-bag-price-table"');
    expect(bagService).toContain("背包 $500");
    expect(bagService).toContain("名牌包 $1500");
    expect(bagService).toContain(`${SITE}/guides/taichung-bag-cleaning-how-to-choose.html`);

    const woolCoat = readOv("services/wool-coat-cleaning.html");
    const bannerIdx = woolCoat.indexOf('id="wool-duvet-disambiguation"');
    const heroIdx = woolCoat.indexOf('class="section page-hero"');
    expect(bannerIdx).toBeGreaterThan(-1);
    expect(heroIdx).toBeGreaterThan(bannerIdx);
    expect(woolCoat).toContain(`${SITE}/guides/wool-duvet-washing.html`);
    expect(woolCoat).toContain(`${SITE}/guides/wool-duvet-dry-cleaning-price.html`);
    expect(woolCoat).toContain(`${SITE}/services/duvet-bedding-cleaning.html`);
  });

  it("1% CTR 麂皮頁改寫四欄一致、無同詞互吃，羽絨外套服務頁含先看洗標與分開報價", () => {
    const suede = readOv("guides/suede-jacket-cleaning.html");
    const suedeTitle = suede.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
    const suedeDesc = suede.match(/<meta name="description" content="([^"]*)"/u)?.[1] ?? "";
    const suedeWp = parseGraph(suede).find((n) => n["@type"] === "WebPage");
    expect(suedeTitle).toBe("麂皮外套怎麼洗才不變硬？先看真皮或仿麂皮＋絨面清潔 3 原則｜私享家洗衣店");
    expect(suedeWp?.name).toBe(suedeTitle);
    expect(suedeWp?.description).toBe(suedeDesc);
    expect(suede).toContain(`${SITE}/guides/suede-jacket-water-wash-or-dry-clean.html`);
    expect(suede).toContain(`${SITE}/guides/suede-jacket-cleaning-price.html`);

    const suedeWater = readOv("guides/suede-jacket-water-wash-or-dry-clean.html");
    const waterTitle = suedeWater.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
    expect(waterTitle).not.toBe(suedeTitle);
    expect(waterTitle).toContain("水洗還是要乾洗");

    const down = readOv("services/down-jacket-cleaning.html");
    const downAnswer = [...down.matchAll(/<div class="answer-box">([\s\S]*?)<\/div>/gu)].map((m) => m[1] ?? "").join("\n");
    expect(downAnswer).toContain("先看洗標");
    expect(downAnswer).toContain("$280");
    expect(downAnswer).toContain("乾洗另計");
    expect(downAnswer).toContain("看過實品再報價");
  });

  it("高點擊來源頁已建立連往頭詞與搶救頁之上下文內鏈，且 llms.txt 與 answers.json 同步", () => {
    const alteration = readOv("guides/clothing-alteration-with-laundry.html");
    expect(alteration).toContain(`${SITE}/guides/dry-cleaning-guide.html`);
    expect(alteration).toContain(`${SITE}/services/shoe-bag-care.html`);
    expect(alteration).toContain(`${SITE}/services/luxury-bag-cleaning.html`);

    const alterationPickup = readOv("guides/taichung-clothing-alteration-pickup.html");
    expect(alterationPickup).toContain(`${SITE}/guides/taichung-laundry-service-search.html`);
    expect(alterationPickup).toContain(`${SITE}/guides/taichung-clothes-laundry-pickup-guide.html`);

    const birken = readOv("guides/birkenstock-care.html");
    expect(birken).toContain(`${SITE}/guides/taichung-shoe-cleaning-how-to-choose.html`);
    expect(birken).toContain(`${SITE}/services/luxury-bag-cleaning.html`);

    const suedeShoe = readOv("guides/suede-shoe-cleaning.html");
    expect(suedeShoe).toContain(`${SITE}/services/luxury-bag-cleaning.html`);
    expect(suedeShoe).toContain(`${SITE}/hubs/local-pickup.html`);

    const dyeTransfer = readOv("guides/white-clothes-dyed-by-dark-laundry.html");
    expect(dyeTransfer).toContain(`${SITE}/guides/dry-cleaning-guide.html`);
    expect(dyeTransfer).toContain(`${SITE}/services/suit-dry-cleaning.html`);

    const blanket = readOv("guides/blanket-cleaning-price.html");
    expect(blanket).toContain(`${SITE}/guides/wool-duvet-washing.html`);
    expect(blanket).toContain(`${SITE}/guides/wool-duvet-dry-cleaning-price.html`);
    expect(blanket).toContain(`${SITE}/services/duvet-bedding-cleaning.html`);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain("麂皮外套怎麼洗才不變硬？");
    expect(llms).toContain("台中洗包推薦｜精品包與一般包送洗");

    const answers = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string }>;
    };
    // 804 baseline + 16 guides ported from Draft PRs #357 & #358 = 820
    expect(answers.answers).toHaveLength(1093);
    const bagSummary = answers.answers.find((a) => a.id === "luxury-bag-cleaning-page-summary");
    expect(bagSummary?.answer).toContain("名牌包 $1500 起");
  });
});
