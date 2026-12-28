import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPECTED_LOC_COUNT, checkSitemapLinks, repoRootFromHere, sitemapLinkReportFailed } from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";

const A_PAGES = [
  {
    rel: "guides/washer-capacity-and-laundry-price-calculator.html",
    title: "17公斤洗衣機可以洗多少衣服？公斤數不是件數，棉被另看厚度｜私享家洗衣店"
  },
  {
    rel: "guides/permanent-marker-crayon-on-clothes.html",
    title: "蠟筆、奇異筆畫到衣服怎麼洗？先分水性、油性、蠟筆，不要烘｜私享家洗衣店"
  },
  {
    rel: "guides/plush-doll-washing-machine-risk.html",
    title: "絨毛娃娃可以用洗衣機洗嗎？不要高速脫水，先看洗標與填充｜私享家洗衣店"
  },
  {
    rel: "guides/shoe-spin-dry-risk.html",
    title: "鞋子可以丟洗衣機脫水嗎？不要高速脫水，容易開膠變形｜私享家洗衣店"
  },
  {
    rel: "guides/leather-jacket-wash-or-not.html",
    title: "皮外套怎麼洗？先看洗標，真皮不要丟家用洗衣機｜私享家洗衣店"
  },
  {
    rel: "guides/ironing-pressing-price.html",
    title: "洗衣店燙衣服價格怎麼算？只燙和洗加燙分開，整燙約 2 天｜私享家洗衣店"
  },
  {
    rel: "guides/duvet-mold-can-it-be-used.html",
    title: "棉被發霉還能用嗎？先看霉斑在被套還是被胎，只能淡化｜私享家洗衣店"
  },
  {
    rel: "guides/suede-jacket-water-wash-or-dry-clean.html",
    title: "麂皮外套可以洗嗎？先看洗標，真皮麂皮與仿麂皮的水洗還是要乾洗｜私享家洗衣店"
  }
] as const;

const B_PAGES = [
  "services/shoe-bag-care.html",
  "guides/bedding-duvet-cleaning.html",
  "guides/clothing-alteration-price.html",
  "services/luxury-bag-cleaning.html",
  "services/taichung-laundry-price-list.html",
  "guides/jacket-cleaning-price.html",
  "guides/care-symbol-tumble-dry.html",
  "guides/taichung-clothing-alteration-pickup.html"
] as const;

const C_PAGES = [
  "guides/temple-incense-bbq-smoke-odor-coat-sweater-fix.html",
  "guides/merino-wool-base-layer-hiking-shirt-wash.html",
  "guides/winter-scarf-fringe-tangle-wool-acrylic-wash.html",
  "guides/linen-tablecloth-napkin-oil-tea-stain-press.html",
  "guides/cashmere-wool-scarf-wash-shrink-guide.html",
  "guides/kitchen-dishcloth-grease-mold-odor-sanitizing.html",
  "guides/silk-tie-oil-stain-water-spot-dry-clean-guide.html",
  "guides/swimsuit-rash-guard-chlorine-elastic-wash-care.html",
  "guides/cigarette-smoke-mothball-odor-clothes-guide.html",
  "guides/zipper-broken-slider-slip-replace-jacket-jeans-guide.html",
  "guides/kids-winter-school-jacket-uniform-sleeve-ink-dirt-wash.html",
  "guides/candle-wax-drip-turmeric-curry-matcha-stain-clothes-clean.html",
  "guides/slime-play-doh-clay-stuck-on-kids-clothes-carpet-clean.html",
  "guides/bridal-veil-petticoat-satin-wedding-bolero-care.html",
  "guides/cycling-bib-shorts-chamois-pad-jersey-sweat-wash.html",
  "guides/windbreaker-rain-jacket-seam-tape-peeling-wash.html",
  "guides/viscose-rayon-shirt-dress-shrink-wrinkle-wash.html",
  "guides/down-jacket-collar-sunscreen-foundation-stain.html",
  "guides/sports-jersey-heat-transfer-number-peeling-wash.html",
  "guides/jeans-dye-transfer-on-shoes-and-bags.html",
  "guides/linen-chiffon-lace-garment-wash-guide.html",
  "guides/pet-hair-on-clothes-washing-machine-guide.html",
  "guides/correction-fluid-motor-oil-stamp-ink-stain.html",
  "guides/tumble-dryer-shrink-wool-ball-sheet-guide.html",
  "guides/ski-snowboard-jacket-pants-water-repellent-wash.html",
  "guides/hotpot-bbq-smoke-odor-on-coat.html",
  "guides/sunscreen-yellow-stain-on-white-clothes.html",
  "guides/citric-acid-bleach-baking-soda-laundry-danger.html",
  "guides/coffee-milk-vomit-baby-clothes-stain.html",
  "guides/polyester-fleece-static-cling-softener-risk.html",
  "guides/white-canvas-shoes-yellowing-tissue-hack.html",
  "guides/luggage-cleaning-service-price.html",
  "xishi/central-south-changhua-chiayi-shoe-pickup.html",
  "xishi/taichung-mail-in-shoe-pickup-vs-store.html"
] as const;

const BANNED = [
  "恢復原色",
  "變全新",
  "如新",
  "像新的一樣",
  "除臭",
  "殺菌",
  "滅菌",
  "除霉",
  "保證",
  "100%",
  "最好",
  "第一",
  "唯一",
  "洗乾淨",
  "煥然一新",
  "不下水",
  "陰乾",
  "台中全市",
  "本頁",
  "這頁",
  "只補"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function walkHtml(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walkHtml(full, acc);
    else if (name.endsWith(".html")) acc.push(full);
  }
  return acc;
}

describe("2026-12-28 週一維護", () => {
  it("sitemap 仍為 698，未把 posts／assets／md／json 誤放進來", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(698);
    expect(EXPECTED_LOC_COUNT).toBe(698);
    expect(sitemapLinkReportFailed(report)).toBe(false);
    const sitemap = readOv("sitemap.xml");
    expect(sitemap).not.toMatch(/\/posts\//);
    expect(sitemap).not.toMatch(/\/assets\//);
    expect(sitemap).not.toMatch(/\.md</);
    expect(sitemap).not.toMatch(/\.json</);
  });

  it("A 頁 title／description 四欄一致，description 前 60 字有答案", () => {
    for (const page of A_PAGES) {
      const html = readOv(page.rel);
      const title = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
      const desc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(title, page.rel).toBe(page.title);
      expect(html, page.rel).toContain(`property="og:title" content="${page.title}"`);
      expect(html, page.rel).toContain(`name="twitter:title" content="${page.title}"`);
      expect(html, page.rel).toContain(`property="og:description" content="${desc}"`);
      expect(html, page.rel).toContain(`name="twitter:description" content="${desc}"`);
      expect(desc.slice(0, 60).length, page.rel).toBeGreaterThan(20);
      for (const word of BANNED) {
        expect(title, `${page.rel} title ${word}`).not.toContain(word);
        expect(desc, `${page.rel} desc ${word}`).not.toContain(word);
      }
    }
  });

  it("B／C 頁有 2026-12-28 段首答案，未收錄頁至少 2 條非 hub／knowledge 入鏈", () => {
    for (const rel of [...B_PAGES, ...C_PAGES]) {
      const html = readOv(rel);
      expect(html, rel).toContain('data-monday-20261228="1"');
    }
    const files = walkHtml(join(repoRootFromHere(), "seo-overrides"));
    const texts = files.map((file) => [file, readFileSync(file, "utf8")] as const);
    for (const rel of C_PAGES) {
      const needle = `${SITE}/${rel}`;
      const inbound = texts.filter(([file, html]) => {
        if (file.endsWith(rel)) return false;
        if (file.includes("/knowledge/") || file.includes("/hubs/")) return false;
        return html.includes(needle) || html.includes(`/${rel}`);
      });
      expect(inbound.length, rel).toBeGreaterThanOrEqual(2);
    }
  }, 20000);

  it("改衣兩頁主問句已區隔，且互連", () => {
    const pickup = readOv("guides/taichung-clothing-alteration-pickup.html");
    const price = readOv("guides/clothing-alteration-price.html");
    expect(pickup).toContain("修改衣服價目表怎麼看");
    expect(price).toContain("修改衣服多少錢");
    expect(pickup).toContain(`${SITE}/guides/clothing-alteration-price.html`);
    expect(price).toContain(`${SITE}/guides/taichung-clothing-alteration-pickup.html`);
    expect(pickup).toContain("60 元起，實際價格現場由師傅報價");
    expect(price).toContain("60 元起，實際價格現場由師傅報價");
  });

  it("本次新增段落禁詞為 0", () => {
    const files = walkHtml(join(repoRootFromHere(), "seo-overrides"));
    for (const file of files) {
      const html = readFileSync(file, "utf8");
      for (const match of html.matchAll(/data-monday-20261228="1">([\s\S]*?)<\/p>/gu)) {
        const block = match[1] ?? "";
        for (const word of BANNED) {
          expect(block, `${file} ${word}`).not.toContain(word);
        }
      }
    }
  });
});
