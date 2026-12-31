import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  EXPECTED_LOC_COUNT,
  checkSitemapLinks,
  repoRootFromHere,
  sitemapLinkReportFailed
} from "../scripts/check-sitemap-links";

const SITE = "https://sixiangjialaundry.com";
const TOOL8 = "stain-emergency-first-aid-and-do-not-do-triage-tool";

const WAVE14_SLUGS = [
  "front-load-rubber-gasket-mold-odor-wipe-guide",
  "period-blood-stain-sheets-underwear-cold-wash",
  "black-jeans-dark-clothes-fading-inside-out-wash",
  "electric-heated-blanket-controller-detach-wash",
  "uncoated-canvas-eco-tote-bag-shrink-wrinkle-care",
  "leather-gloves-winter-rain-stiff-mold-care-guide",
  "ski-snowboard-jacket-pants-water-repellent-wash",
  "car-seat-cushion-headrest-cover-sweat-oil-clean",
  "baby-carrier-hip-seat-drool-pad-buckle-wash",
  "office-mesh-chair-fabric-cushion-dust-sweat-clean",
  "mosquito-net-bed-canopy-dust-snag-gentle-wash",
  "graduation-gown-academic-hood-wrinkle-press-care",
  "cheongsam-silk-brocade-embroidery-color-bleed-care",
  "camping-sleeping-bag-synthetic-down-loft-wash",
  "kendo-judo-martial-arts-gi-indigo-dye-sweat-wash"
] as const;

const BANNED = ["保證", "不保證", "全新", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎", "防水", "賠", "退單", "不下水", "如新", "像新的", "像新的一樣", "陰乾", "本店實拍", "白鞋", "小白鞋", "除霉", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補", "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新", "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白", "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa"] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
  return ((JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

describe("2026-12-15 Wave 14（互動工具 #8 ＋ 15 篇全國常青指南 ＋ Batch 7 八頁翻新）", () => {
  it("sitemap 560 頁、guides 484/484 收錄於 llms.txt、llms-full.txt 與 answers.json (820)", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(1046);
    expect(EXPECTED_LOC_COUNT).toBe(1046);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const sitemap = readOv("sitemap.xml");
    const guideLocs = [...sitemap.matchAll(/<loc>(https:\/\/sixiangjialaundry\.com\/guides\/[^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(guideLocs.length).toBe(570);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain(`${SITE}/guides/${TOOL8}.html`);
    for (const url of guideLocs) {
      expect(llms, url).toContain(url);
    }

    const ans = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ source_url: string }>;
    };
    expect(ans.answers).toHaveLength(1083);
    const ansUrls = new Set(ans.answers.map((a) => a.source_url));
    for (const url of guideLocs) {
      expect(ansUrls.has(url), `answers.json missing ${url}`).toBe(true);
    }

    const llmsFull = readOv("llms-full.txt");
    expect(llmsFull).toContain("Total indexed sitemap URLs: 1046 | Total answers: 1083");
    expect(llmsFull).toContain("### Section: guides (570)");
    expect(llmsFull).toContain("## Verified Structured Q&A Answers (1083)");
    expect(llmsFull).toContain(`${SITE}/guides/${TOOL8}.html`);
    const qaSection = llmsFull.split("## Independent Division:")[0] ?? "";
    const qaSources = [...qaSection.matchAll(/^  - Source：(https:\/\/sixiangjialaundry\.com\/\S*)$/gmu)].map((m) => m[1] ?? "");
    expect(qaSources.length).toBe(1083);
    const qaSourceSet = new Set(qaSources);
    for (const url of guideLocs) {
      expect(llmsFull, `llms-full dir missing ${url}`).toContain(`- ${url}`);
      expect(qaSourceSet.has(url), `llms-full Q&A missing ${url}`).toBe(true);
    }
  });

  it("互動工具 #8 符合 WebApplication + FAQPage + SpeakableSpecification、無 innerHTML/eval、無禁詞、1350+ CJK 與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const html = readOv(`guides/${TOOL8}.html`);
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
    expect(text).not.toContain("**");
    for (const bad of BANNED) expect(text, `${TOOL8}:${bad}`).not.toContain(bad);
    for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${TOOL8}:${price}`).toBe(true);
    if (text.includes("羽絨外套")) expect(text).toContain("先看洗標");

    const dataRaw = html.match(/<script type="application\/json" id="sxj-st-data">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
    const toolData = JSON.parse(dataRaw) as {
      stains: Record<string, { label: string; coldOnly: boolean; keepDry: boolean; action: string; ban: string; guide: string; guideLabel: string }>;
      fabrics: Record<string, { label: string; safeHome: boolean; note: string }>;
      times: Record<string, { label: string; level: string; warn: string }>;
    };
    const allStrings: string[] = [];
    for (const grp of [toolData.stains, toolData.fabrics, toolData.times]) {
      for (const rec of Object.values(grp)) {
        for (const v of Object.values(rec)) if (typeof v === "string") allStrings.push(v);
      }
    }
    const joinedData = allStrings.join("\n");
    for (const bad of BANNED) expect(joinedData, `tool8_data:${bad}`).not.toContain(bad);
    for (const price of joinedData.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `tool8_data:${price}`).toBe(true);

    // M1-R2: Execute actual inline JS in node:vm across all 7 x 6 x 3 = 126 combinations + negative mutations
    const inlineScript = main.match(/id="sxj-st-data"[\s\S]*?<script>\s*(\(function\s*\(\)\s*\{[\s\S]*?\}\)\(\);)\s*<\/script>/u)?.[1] ?? "";
    expect(inlineScript.length).toBeGreaterThan(500);

    const verifyAll126Combos = (scriptCode: string): number => {
      type MockEl = {
        value: string;
        textContent: string;
        className: string;
        attrs: Record<string, string>;
        listeners: Record<string, () => void>;
        setAttribute: (k: string, v: string) => void;
        addEventListener: (ev: string, fn: () => void) => void;
      };
      const makeEl = (initial = ""): MockEl => {
        const el: MockEl = {
          value: initial,
          textContent: initial,
          className: "",
          attrs: {},
          listeners: {},
          setAttribute: (k, v) => { el.attrs[k] = v; },
          addEventListener: (ev, fn) => { el.listeners[ev] = fn; },
        };
        return el;
      };
      const stTypeEl = makeEl("blood");
      const stFabricEl = makeEl("cotton");
      const stTimeEl = makeEl("fresh");
      const stPillEl = makeEl("判讀準備中");
      const stActEl = makeEl();
      const els: Record<string, MockEl> = {
        "sxj-st-data": makeEl(dataRaw),
        "sxj-st-type": stTypeEl,
        "sxj-st-fabric": stFabricEl,
        "sxj-st-time": stTimeEl,
        "sxj-st-pill": stPillEl,
        "sxj-st-title": makeEl(),
        "sxj-st-action": stActEl,
        "sxj-st-ban": makeEl(),
        "sxj-st-fabric-note": makeEl(),
        "sxj-st-guide": makeEl(),
        "sxj-st-copy": makeEl(),
        "sxj-st-copy-msg": makeEl(),
      };
      const mockDoc = { getElementById: (id: string) => els[id] ?? null };
      runInNewContext(scriptCode, { document: mockDoc, navigator: {} });

      const onChange = stTypeEl.listeners["change"];
      if (typeof onChange !== "function") throw new Error("render change listener not registered");

      let comboCount = 0;
      for (const [sKey, st] of Object.entries(toolData.stains)) {
        for (const [fKey, fb] of Object.entries(toolData.fabrics)) {
          for (const [tKey] of Object.entries(toolData.times)) {
            comboCount++;
            stTypeEl.value = sKey;
            stFabricEl.value = fKey;
            stTimeEl.value = tKey;
            onChange();

            const pillText = stPillEl.textContent;
            const actText = stActEl.textContent;
            const ctx = `${sKey}/${fKey}/${tKey}`;
            if (!pillText || pillText === "判讀準備中" || !actText) {
              throw new Error(`Empty/stale DOM output for ${ctx}`);
            }
            const mustKeepDry = !fb.safeHome || tKey === "heatset" || st.keepDry;
            if (mustKeepDry) {
              if (!pillText.includes("保持乾燥") || !actText.includes("保持乾燥")) {
                throw new Error(`Missing 保持乾燥 parity for ${ctx}: pill=${pillText} act=${actText}`);
              }
              if (/(點沖壓吸|冷清水浸潤|溫和預浸|活氧精算浸泡|輕按稀釋|冷水低泡中性洗劑預浸)/u.test(pillText + actText)) {
                throw new Error(`Contradictory wet rinse/soak action alongside keep-dry for ${ctx}: ${pillText} | ${actText}`);
              }
            } else {
              if (pillText.includes("保持乾燥") || actText.includes("保持乾燥")) {
                throw new Error(`Unexpected 保持乾燥 on washable combo ${ctx}: ${pillText} | ${actText}`);
              }
              if (st.coldOnly) {
                if (!pillText.includes("25℃ 以下") || !actText.includes("25℃ 以下")) {
                  throw new Error(`Missing 25℃ 以下 cold-only parity for ${ctx}: pill=${pillText} act=${actText}`);
                }
                if (/微溫|(?:適量|可用|標準|改用)溫水|溫水(?:預浸|浸泡|活氧)/u.test(pillText + actText)) {
                  throw new Error(`Contradictory warm water guidance for coldOnly combo ${ctx}: ${pillText} | ${actText}`);
                }
              }
            }
          }
        }
      }
      return comboCount;
    };

    expect(verifyAll126Combos(inlineScript)).toBe(126);
    expect(() => verifyAll126Combos(inlineScript.replace("僅限 25℃ 以下冷清水浸潤軟化", "微溫水預浸"))).toThrow();
    expect(() => verifyAll126Combos("/* render removed */")).toThrow();
  });

  it("15 篇 Wave 14 指南全具 HowTo + FAQPage + Speakable、無禁詞、1350+ CJK 與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE14_SLUGS) {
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
      expect(text, slug).not.toContain("**");
      for (const bad of BANNED) expect(text, `${slug}:${bad}`).not.toContain(bad);
      for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${slug}:${price}`).toBe(true);
      if (text.includes("羽絨外套")) expect(text, slug).toContain("先看洗標");
      expect(text, slug).not.toMatch(/東海[^。；，]{0,12}(門市|店面)(?!，|。|；)/);
    }
  });

  it("Batch 7 八頁翻新後 4 欄 meta 一致且長度精準、FAQ 升至 5 題、且 11 支未索引影片全數獲內鏈", () => {
    const batch7Checks: Array<{ file: string; marker: string; faqCount: number }> = [
      { file: "guides/suede-jacket-water-wash-or-dry-clean.html", marker: "suede-real-vs-faux-water-test-matrix", faqCount: 5 },
      { file: "guides/bag-peeling-vs-clean-limit.html", marker: "hydrolysis-peel-vs-leather-scuff-triage-matrix", faqCount: 5 },
      { file: "guides/plush-doll-washing-machine-risk.html", marker: "plush-machine-spin-tear-and-stuffing-clump-matrix", faqCount: 5 },
      { file: "guides/nubuck-vs-suede-shoe-care-guide.html", marker: "nubuck-grain-vs-suede-nap-cleaning-matrix", faqCount: 5 },
      { file: "guides/fengyuan-donghai-laundry-and-shoe-pickup.html", marker: "fengyuan-donghai-pickup-booking-and-price-matrix", faqCount: 5 },
      { file: "guides/mesh-and-knit-sneaker-cleaning-price.html", marker: "knit-upper-snag-and-yellow-wicking-matrix", faqCount: 5 },
      { file: "guides/down-duvet-machine-wash-and-price.html", marker: "down-duvet-washer-kg-and-taiwan-humidity-matrix", faqCount: 5 },
      { file: "guides/ballpoint-pen-ink-on-clothes.html", marker: "pen-ink-type-oil-gel-water-emergency-matrix", faqCount: 5 }
    ];
    for (const c of batch7Checks) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(c.marker);
      const pageTitle = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
      const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/u)?.[1] ?? "";
      const twTitle = html.match(/<meta\s+name="twitter:title"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(pageTitle.length, c.file).toBeGreaterThanOrEqual(20);
      expect(ogTitle, c.file).toBe(pageTitle);
      expect(twTitle, c.file).toBe(pageTitle);
      const metaDesc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      const ogDesc = html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/u)?.[1] ?? "";
      const twDesc = html.match(/<meta\s+name="twitter:description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(metaDesc.length, c.file).toBeGreaterThanOrEqual(80);
      expect(metaDesc.length, c.file).toBeLessThanOrEqual(112);
      expect(ogDesc, c.file).toBe(metaDesc);
      expect(twDesc, c.file).toBe(metaDesc);
      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage") as { name?: string; description?: string } | undefined;
      expect(wp?.name, c.file).toBe(pageTitle);
      expect(wp?.description, c.file).toBe(metaDesc);
      const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
      expect(faq?.mainEntity?.length, c.file).toBe(c.faqCount);
      for (const bad of BANNED) expect(pageTitle + "\n" + metaDesc, `${c.file} meta:${bad}`).not.toContain(bad);
    }

    const unindexedVideos = [
      "videos/light-shoe-drying-yellowing.html",
      "videos/wool-coat-hotpot-stain.html",
      "videos/single-pair-shoe-pickup.html",
      "videos/concierge-contactless-pickup.html",
      "videos/single-item-laundry-pickup.html",
      "videos/canvas-shoe-wash-full-process.html",
      "videos/bag-mold-dont-wipe-first.html",
      "videos/tencel-bedding-care-label.html",
      "videos/seasonal-storage-collar-cuff-check.html",
      "videos/dry-cleaning-solvent-explained.html",
      "videos/cashmere-scarf-shrunk-hardened.html"
    ];
    const batch7HtmlJoined = batch7Checks.map((c) => readOv(c.file)).join("\n");
    for (const v of unindexedVideos) {
      expect(batch7HtmlJoined, v).toContain(`<a href="${SITE}/${v}">`);
    }
  });
});
