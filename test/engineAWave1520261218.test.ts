import { existsSync, readFileSync } from "node:fs";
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
const TOOL9 = "shoe-bag-garment-bedding-mold-salvage-triage-tool";

const WAVE15_SLUGS = [
  "viscose-rayon-shirt-dress-shrink-wrinkle-wash",
  "modal-cupro-lining-water-spot-care-guide",
  "acetate-satin-skirt-dress-alcohol-acetone-risk",
  "ramie-linen-summer-jacket-stiff-crease-wash",
  "tuxedo-satin-lapel-cummerbund-press-dry-clean",
  "hanfu-kimono-yukata-embroidery-color-bleed-wash",
  "medical-scrubs-lab-coat-ink-blood-wash-guide",
  "sports-jersey-heat-transfer-number-peeling-wash",
  "neoprene-wetsuit-diving-rashguard-salt-sand-care",
  "nylon-foldable-tote-bag-corner-bubbling-leather-flap-care",
  "chelsea-boots-elastic-gore-side-panel-loose-clean",
  "leather-loafers-mary-jane-heel-slip-pad-sticky-clean",
  "nursing-pillow-pregnancy-body-pillow-inner-core-wash",
  "baby-sleep-sack-gauze-swaddle-zipper-milk-stain-wash",
  "tree-sap-pine-resin-pollen-stain-on-clothes-clean"
] as const;

const BANNED = ["保證", "不保證", "全新", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎", "防水", "賠", "退單", "不下水", "如新", "像新的", "像新的一樣", "陰乾", "本店實拍", "白鞋", "小白鞋", "除霉", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補", "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新", "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白", "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa", "潤髮乳", "護髮乳", "潤絲精", "潤髮", "潤絲"] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
  return ((JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

describe("2026-12-18 Wave 15（互動工具 #9 ＋ 15 篇全國常青指南 ＋ Batch 8 八頁翻新）", () => {
  it("sitemap 560 頁、guides 484/484 收錄於 llms.txt、llms-full.txt 與 answers.json (820)", () => {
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
    expect(llms).toContain(`${SITE}/guides/${TOOL9}.html`);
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

    const llmsFull = readOv("llms-full.txt");
    expect(llmsFull).toContain("Total indexed sitemap URLs: 1066 | Total answers: 1093");
    expect(llmsFull).toContain("### Section: guides (560)");
    expect(llmsFull).toContain("## Verified Structured Q&A Answers (1093)");
    expect(llmsFull).toContain(`${SITE}/guides/${TOOL9}.html`);
    const qaSection = llmsFull.split("## Independent Division:")[0] ?? "";
    const qaSources = [...qaSection.matchAll(/^  - Source：(https:\/\/sixiangjialaundry\.com\/\S*)$/gmu)].map((m) => m[1] ?? "");
    expect(qaSources.length).toBe(1093);
    const qaSourceSet = new Set(qaSources);
    for (const url of guideLocs) {
      expect(llmsFull, `llms-full dir missing ${url}`).toContain(`- ${url}`);
      expect(qaSourceSet.has(url), `llms-full Q&A missing ${url}`).toBe(true);
    }
  });

  it("互動工具 #9 通過 node:vm 72 組合實機邏輯、三個下拉監聽器個別驗證與 4 分支負向突變測試", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    const html = readOv(`guides/${TOOL9}.html`);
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
    for (const bad of BANNED) expect(text, `${TOOL9}:${bad}`).not.toContain(bad);
    for (const price of text.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `${TOOL9}:${price}`).toBe(true);
    if (text.includes("羽絨外套")) expect(text).toContain("先看洗標");

    const dataRaw = html.match(/<script type="application\/json" id="sxj-md-data">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
    const toolData = JSON.parse(dataRaw) as {
      items: Record<string, { label: string; washableAtHome: boolean; dryWarning: string; ban: string; priceNote: string; guide: string; guideLabel: string }>;
      stages: Record<string, { label: string }>;
      priors: Record<string, { label: string; warn: string }>;
    };
    const allStrings: string[] = [];
    for (const grp of [toolData.items, toolData.stages, toolData.priors]) {
      for (const rec of Object.values(grp)) {
        for (const v of Object.values(rec)) if (typeof v === "string") allStrings.push(v);
      }
    }
    const joinedData = allStrings.join("\n");
    for (const bad of BANNED) expect(joinedData, `tool9_data:${bad}`).not.toContain(bad);
    for (const price of joinedData.match(/\$\d+/gu) ?? []) expect(allowedPrices.has(price), `tool9_data:${price}`).toBe(true);

    const inlineScript = main.match(/id="sxj-md-data"[\s\S]*?<script>\s*(\(function\s*\(\)\s*\{[\s\S]*?\}\)\(\);)\s*<\/script>/u)?.[1] ?? "";
    expect(inlineScript.length).toBeGreaterThan(500);

    const verifyAll72Combos = (scriptCode: string): number => {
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
      const itemEl = makeEl("leather_coat");
      const stageEl = makeEl("white_dust");
      const priorEl = makeEl("untouched");
      const pillEl = makeEl("判讀準備中");
      const actEl = makeEl();
      const els: Record<string, MockEl> = {
        "sxj-md-data": makeEl(dataRaw),
        "sxj-md-item": itemEl,
        "sxj-md-stage": stageEl,
        "sxj-md-prior": priorEl,
        "sxj-md-pill": pillEl,
        "sxj-md-title": makeEl(),
        "sxj-md-action": actEl,
        "sxj-md-ban": makeEl(),
        "sxj-md-price-note": makeEl(),
        "sxj-md-guide": makeEl(),
        "sxj-md-copy": makeEl(),
        "sxj-md-copy-msg": makeEl(),
      };
      const mockDoc = { getElementById: (id: string) => els[id] ?? null };
      let lastCopied = "";
      const mockNav = {
        clipboard: {
          writeText: (txt: string) => {
            lastCopied = txt;
            return Promise.resolve();
          }
        }
      };
      runInNewContext(scriptCode, { document: mockDoc, navigator: mockNav });

      // Verify ALL 3 select controls and copy button individually registered listeners and re-render cleanly (N1/B4)
      const changeItem = itemEl.listeners["change"];
      const changeStage = stageEl.listeners["change"];
      const changePrior = priorEl.listeners["change"];
      const copyClick = els["sxj-md-copy"]?.listeners["click"];
      if (
        typeof changeItem !== "function" ||
        typeof changeStage !== "function" ||
        typeof changePrior !== "function" ||
        typeof copyClick !== "function"
      ) {
        throw new Error("All 3 select change listeners and copy click listener must be registered");
      }
      itemEl.value = "cotton_shirt";
      stageEl.value = "white_dust";
      priorEl.value = "untouched";
      changeItem();
      if (!pillEl.textContent.includes("獨立溫和洗滌")) throw new Error("item change listener failed to re-render");
      stageEl.value = "deep_black";
      changeStage();
      if (!pillEl.textContent.includes("僅能評估淡化")) throw new Error("stage change listener failed to re-render");
      priorEl.value = "wiped_wet";
      changePrior();
      if (!pillEl.textContent.includes("保持乾燥送檢")) throw new Error("prior change listener failed to re-render");

      let comboCount = 0;
      for (const [iKey, itm] of Object.entries(toolData.items)) {
        for (const sKey of Object.keys(toolData.stages)) {
          for (const pKey of Object.keys(toolData.priors)) {
            comboCount++;
            itemEl.value = iKey;
            stageEl.value = sKey;
            priorEl.value = pKey;
            changeItem();

            lastCopied = "";
            copyClick();
            const ctx = `${iKey}/${sKey}/${pKey}`;
            const pillText = pillEl.textContent;
            const actText = actEl.textContent;
            if (!pillText || pillText === "判讀準備中" || !actText) {
              throw new Error(`Empty/stale DOM output for ${ctx}`);
            }
            const expectedCopied = [
              "【私享家發霉急救與送檢評估單】",
              `物件：${itm.label}`,
              `階段：${toolData.stages[sKey]!.label}`,
              `先前處置：${toolData.priors[pKey]!.label}`,
              `判定：${pillText}`,
              "準備拍近照與洗標傳 LINE @454foyks 核對報價"
            ].join("\n");
            if (lastCopied !== expectedCopied) {
              throw new Error(`Exact clipboard summary mismatch for ${ctx}`);
            }
            const judgmentLines = lastCopied.split("\n").filter((l) => l.startsWith("判定："));
            if (judgmentLines.length !== 1 || judgmentLines[0] !== `判定：${pillText}`) {
              throw new Error(`Clipboard judgment line uniqueness mismatch for ${ctx}`);
            }

            const BRANCH_SPECS = [
              {
                pill: "塗層水解停損｜保持乾燥勿刷洗：清洗補不回已掉皮膜",
                actPrefix: "塗層水解停損提醒：",
                markerRe: /塗層水解停損|塗層水解停損提醒|保持乾燥勿刷洗|清洗補不回已掉皮膜|聚氨酯人造膜已潮濕水解老化|勿投入滾筒攪洗以免整片掀落/u
              },
              {
                pill: "禁止濕擦與酒精｜保持乾燥送檢（勿自行下水預洗）",
                actPrefix: "保持乾燥送檢紅線：",
                markerRe: /禁止濕擦與酒精|保持乾燥送檢|勿自行下水預洗|改置室內除濕通風處散濕/u
              },
              {
                pill: "深層霉根色素警示｜僅能評估淡化（禁強氯猛刷）",
                actPrefix: "深層霉根淡化界線：",
                markerRe: /深層霉根色素警示|深層霉根淡化界線|僅能評估淡化|禁強氯猛刷|先於室外戴口罩輕刷浮粉|若貼身件大面積發黑則建議評估汰換/u
              },
              {
                pill: "可室外乾刷浮粉後獨立溫和洗滌（禁室內抖散）",
                actPrefix: "即時居家處置手順：",
                markerRe: /可室外乾刷浮粉|即時居家處置手順|獨立溫和洗滌|獨立低泡溫和洗滌|禁室內抖散|以乾燥軟毛刷輕刷走表面浮粉/u
              }
            ] as const;

            const branchIdx =
              sKey === "peeling"
                ? 0
                : !itm.washableAtHome || pKey !== "untouched"
                  ? 1
                  : sKey === "deep_black"
                    ? 2
                    : 3;
            const activeSpec = BRANCH_SPECS[branchIdx]!;
            if (pillText !== activeSpec.pill || !actText.startsWith(activeSpec.actPrefix)) {
              throw new Error(`Branch ${branchIdx + 1} label/action mismatch for ${ctx}`);
            }
            const combined = `${pillText}\n${actText}\n${lastCopied}`;
            for (let otherIdx = 0; otherIdx < BRANCH_SPECS.length; otherIdx++) {
              if (otherIdx === branchIdx) continue;
              if (BRANCH_SPECS[otherIdx]!.markerRe.test(combined)) {
                throw new Error(`Branch ${branchIdx + 1} leaked Branch ${otherIdx + 1} marker for ${ctx}`);
              }
            }
          }
        }
      }
      return comboCount;
    };

    expect(verifyAll72Combos(inlineScript)).toBe(72);
    // Negative mutations across all 4 branches + clipboard output (N2/B4)
    expect(() => verifyAll72Combos(inlineScript.replace("塗層水解停損｜保持乾燥勿刷洗：清洗補不回已掉皮膜", "獨立溫和洗滌"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("禁止濕擦與酒精｜保持乾燥送檢（勿自行下水預洗）", "獨立低泡溫和洗滌"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("深層霉根色素警示｜僅能評估淡化（禁強氯猛刷）", "禁止濕擦與酒精｜保持乾燥"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("可室外乾刷浮粉後獨立溫和洗滌（禁室內抖散）", "塗層水解停損"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("塗層水解停損提醒：", "塗層水解停損提醒：保持乾燥送檢 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("塗層水解停損提醒：", "塗層水解停損提醒：禁室內抖散 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("塗層水解停損提醒：", "塗層水解停損提醒：先於室外戴口罩輕刷浮粉 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("即時居家處置手順：", "即時居家處置手順：保持乾燥送檢 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("深層霉根淡化界線：", "深層霉根淡化界線：獨立溫和洗滌 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('"判定：" + pillMsg', '"判定：獨立溫和洗滌"'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('"準備拍近照與洗標傳 LINE @454foyks 核對報價"', '"準備拍近照與洗標傳 LINE @454foyks 核對報價",\n              "判定：錯誤"'))).toThrow();
    expect(() => verifyAll72Combos("/* render removed */")).toThrow();
  });

  it("15 篇 Wave 15 指南全具 HowTo + FAQPage + Speakable、無禁詞（含潤髮乳）、1350+ CJK 與合法價目", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const p of Object.values(val)) allowedPrices.add(`$${p}`);
    }

    for (const slug of WAVE15_SLUGS) {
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
      if (slug.includes("pillow")) expect(text, slug).not.toContain("全白");
      expect(text, slug).not.toMatch(/東海[^。；，]{0,12}(門市|店面)(?!，|。|；)/);
    }
  });

  it("Batch 8 八頁翻新後 4 欄 meta 一致且長度精準、FAQ 正確升至 5 或 6 題、全頁零禁詞／合法價目且 24 頁站內連結全存在", () => {
    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const itemPriceMap = new Map<string, number>();
    const allowedPrices = new Set<string>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object") continue;
      for (const [k, p] of Object.entries(val)) {
        itemPriceMap.set(k, p);
        allowedPrices.add(`$${p}`);
      }
    }
    const sortedItems = [...itemPriceMap.keys()].sort((a, b) => b.length - a.length);
    const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pairRe = new RegExp(
      `(${sortedItems.map(escRe).join("|")})(?![\\u4e00-\\u9fff])(?:[^$，。；、／/|｜\\n（(:：]{0,12}|\\s*[（(]\\s*(?:水洗|清潔|乾洗)?(?:參考價)?\\s*)\\$(\\d+)`,
      "gu"
    );
    const bogusPriceRe = /(薄被|厚被|床組被套)\s*(?:參考價|水洗參考價|清潔參考價)?\s*\$\d+/u;

    const assertTextCleanAndMapped = (text: string, label: string) => {
      for (const bad of BANNED) {
        if (text.includes(bad)) throw new Error(`${label} hit BANNED '${bad}'`);
      }
      if (bogusPriceRe.test(text)) {
        throw new Error(`${label} hit unmapped bogus item price`);
      }
      for (const m of text.matchAll(/\$\d+/gu)) {
        if (!allowedPrices.has(m[0])) throw new Error(`${label} unmapped price ${m[0]}`);
      }
      for (const m of text.matchAll(pairRe)) {
        const itm = m[1]!;
        const price = Number(m[2]);
        const bridge = m[0].slice(itm.length, m[0].lastIndexOf("$"));
        if (sortedItems.some((other) => other !== itm && bridge.includes(other))) continue;
        const expected = itemPriceMap.get(itm);
        if (expected !== undefined && expected !== price) {
          throw new Error(`${label} item price mismatch: '${m[0]}' expected $${expected} got $${price}`);
        }
      }
    };

    const batch8Checks: Array<{ file: string; marker: string; faqCount: number }> = [
      { file: "guides/hair-dye-on-clothes.html", marker: "hair-dye-fiber-triage-matrix", faqCount: 6 },
      { file: "guides/leather-jacket-peel-vs-crack.html", marker: "peel-vs-crack-inspection-matrix", faqCount: 6 },
      { file: "guides/no-wash-no-dryclean-label.html", marker: "double-cross-care-label-matrix", faqCount: 6 },
      { file: "guides/leather-jacket-wash-or-not.html", marker: "leather-jacket-clean-timing-matrix", faqCount: 6 },
      { file: "guides/wool-duvet-sun-drying.html", marker: "wool-duvet-drying-humidity-matrix", faqCount: 5 },
      { file: "guides/leather-jacket-routine-care.html", marker: "leather-seasonal-storage-matrix", faqCount: 6 },
      { file: "guides/backpack-cleaning-price.html", marker: "backpack-price-and-photo-matrix", faqCount: 5 },
      { file: "guides/duvet-mold-can-it-be-used.html", marker: "duvet-mold-salvage-limit-matrix", faqCount: 5 }
    ];
    for (const c of batch8Checks) {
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
    }

    const touchedRels = [
      `guides/${TOOL9}.html`,
      ...WAVE15_SLUGS.map((s) => `guides/${s}.html`),
      ...batch8Checks.map((c) => c.file)
    ];
    type AnsRecord = { id: string; source_url: string; question: string; answer: string };
    const ansJson = JSON.parse(readOv("answers.json")) as { answers: AnsRecord[] };
    const llmsFull = readOv("llms-full.txt");
    const pagesByRel: Record<string, string> = Object.fromEntries(touchedRels.map((r) => [r, readOv(r)]));

    const validateTouchedCorpus = (
      pages: Record<string, string>,
      answersList: AnsRecord[],
      llmsFullText: string
    ): number => {
      let totalQaChecked = 0;
      for (const rel of touchedRels) {
        const html = pages[rel] ?? "";
        if (!html) throw new Error(`Missing page HTML: ${rel}`);
        const pageTitle = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
        const metaDesc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
        const graph = parseGraph(html);
        const nonBizJson = JSON.stringify(graph.filter((n) => n["@type"] !== "DryCleaningOrLaundry" && n["@type"] !== "WebSite"));
        const mainHtml = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const mainNoScripts = mainHtml.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ");
        const cellSepText = mainNoScripts
          .replace(/<\/?(?:td|th|tr|p|li|h[1-6]|div|section|article|caption|aside)[^>]*>/gu, " | ")
          .replace(/<[^>]+>/gu, "");
        const extraData = html.match(/id="sxj-md-data">([\s\S]*?)<\/script>/u)?.[1] ?? "";
        assertTextCleanAndMapped([pageTitle, metaDesc, nonBizJson, cellSepText, extraData].join("\n"), rel);
      }

      for (const rel of touchedRels) {
        const pageUrl = `${SITE}/${rel}`;
        const expectedCount = rel === "guides/duvet-mold-can-it-be-used.html" ? 2 : 1;
        const matched = answersList.filter((a) => a.source_url === pageUrl);
        if (matched.length !== expectedCount) {
          throw new Error(`answers.json count mismatch for ${rel}: expected ${expectedCount} got ${matched.length}`);
        }
        for (const rec of matched) {
          assertTextCleanAndMapped(`${rec.question}\n${rec.answer}`, `answers.json:${rec.id}`);
          totalQaChecked++;
        }
      }

      const qaSectionStart = llmsFullText.indexOf("## Verified Structured Q&A Answers (1093)");
      const qaSectionEnd = llmsFullText.indexOf("\n## Independent Division:", qaSectionStart);
      if (qaSectionStart === -1 || qaSectionEnd === -1) throw new Error("Missing llms-full.txt Q&A boundaries");
      const qaBody = llmsFullText.slice(qaSectionStart, qaSectionEnd);
      const blocks = qaBody
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 1093) throw new Error(`llms-full.txt Q&A block count expected 1093 got ${blocks.length}`);

      const blocksBySource = new Map<string, string[]>();
      for (const blk of blocks) {
        const sm = blk.match(/\n  - Source：(https:\/\/sixiangjialaundry\.com\/\S*)\s*$/u);
        if (!sm) throw new Error(`Malformed Q&A block in llms-full.txt: ${blk.slice(0, 80)}`);
        const src = sm[1]!;
        const arr = blocksBySource.get(src) ?? [];
        arr.push(blk);
        blocksBySource.set(src, arr);
      }

      for (const rel of touchedRels) {
        const pageUrl = `${SITE}/${rel}`;
        const expectedCount = rel === "guides/duvet-mold-can-it-be-used.html" ? 2 : 1;
        const matchedBlocks = blocksBySource.get(pageUrl) ?? [];
        if (matchedBlocks.length !== expectedCount) {
          throw new Error(`llms-full.txt Q&A count mismatch for ${rel}: expected ${expectedCount} got ${matchedBlocks.length}`);
        }
        for (let idx = 0; idx < matchedBlocks.length; idx++) {
          assertTextCleanAndMapped(matchedBlocks[idx]!, `llms-full:${rel}#${idx}`);
          totalQaChecked++;
        }
      }
      return totalQaChecked;
    };

    expect(validateTouchedCorpus(pagesByRel, ansJson.answers, llmsFull)).toBe(50);

    // 5 Corpus Negative Mutations (verifying 2nd Q&A entry, item-price pairs, and multi-line llms-full detection)
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers.map((a) => (a.id === "aeo-geo-duvet-mold-usable" ? { ...a, answer: `${a.answer} 永久` } : a)),
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/duvet-mold-can-it-be-used.html": (pagesByRel["guides/duvet-mold-can-it-be-used.html"] ?? "").replace("涼被 $180", "涼被 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/duvet-mold-can-it-be-used.html": (pagesByRel["guides/duvet-mold-can-it-be-used.html"] ?? "").replace(
            "羊毛被（水洗參考價 $800）",
            "羊毛被（水洗參考價 $180）"
          )
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/duvet-mold-can-it-be-used.html": (pagesByRel["guides/duvet-mold-can-it-be-used.html"] ?? "").replace(
            "涼被 $180",
            "涼被（水洗參考價 $600）"
          )
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          [`guides/${TOOL9}.html`]: (pagesByRel[`guides/${TOOL9}.html`] ?? "").replace("麂皮鞋 $400", "麂皮鞋（$600 參考價）")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers.map((a) => (a.id === "aeo-geo-duvet-mold-usable" ? { ...a, answer: a.answer.replace("床單被套薄 $150", "床組被套 $200") } : a)),
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers,
        llmsFull.replace(
          "  - Source：https://sixiangjialaundry.com/guides/duvet-mold-can-it-be-used.html",
          "  補充：永久有效\n  - Source：https://sixiangjialaundry.com/guides/duvet-mold-can-it-be-used.html"
        )
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers.filter((a) => a.id !== "aeo-geo-duvet-mold-usable"),
        llmsFull
      )
    ).toThrow();

    const unindexedTargets = [
      "guides/school-uniform-white-shirt-collar-ring-wash.html",
      "guides/citric-acid-bleach-baking-soda-laundry-danger.html",
      "guides/laundry-damage-prevention-checklist-before-drop.html",
      "guides/linen-chiffon-lace-garment-wash-guide.html",
      "guides/cheongsam-silk-brocade-embroidery-color-bleed-care.html",
      "guides/hotpot-bbq-smoke-odor-on-coat.html",
      "guides/temple-incense-bbq-smoke-odor-coat-sweater-fix.html",
      "guides/weighted-blanket-glass-beads-washer-limit.html",
      "guides/cashmere-coat-rain-water-spot-brush-steaming.html",
      "guides/luggage-cleaning-service-price.html",
      "guides/memory-foam-latex-pillow-water-wash-crumble.html",
      "guides/camping-sleeping-bag-synthetic-down-loft-wash.html",
      "videos/leather-bag-mold-darkening.html",
      "videos/duvet-inner-drying-check.html",
      "videos/seasonal-storage-collar-cuff-check.html",
      "videos/bag-mold-dont-wipe-first.html"
    ];
    const batch8HtmlJoined = batch8Checks.map((c) => readOv(c.file)).join("\n");
    for (const u of unindexedTargets) {
      expect(batch8HtmlJoined, u).toContain(`<a href="${SITE}/${u}">`);
    }

    const all24Files = [
      `guides/${TOOL9}.html`,
      ...WAVE15_SLUGS.map((s) => `guides/${s}.html`),
      ...batch8Checks.map((c) => c.file)
    ];
    for (const rel of all24Files) {
      const html = readOv(rel);
      for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gu)) {
        const href = m[1] ?? "";
        if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("#")) continue;
        if (href.startsWith("http") && !href.startsWith(SITE)) continue;
        let p = href.replace(SITE, "").split("#", 1)[0]?.split("?", 1)[0] ?? "";
        if (p === "/posts/" || p === "/feed.json" || p === "/search-visibility.json") continue;
        if (p.endsWith("/")) p += "index.html";
        else if (p === "") p = "/index.html";
        expect(existsSync(join(repoRootFromHere(), "seo-overrides", p.replace(/^\/+/, ""))), `${rel} -> ${href}`).toBe(true);
      }
    }
  });
});
