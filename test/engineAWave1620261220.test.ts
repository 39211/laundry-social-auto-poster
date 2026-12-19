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
const TOOL10 = "color-bleed-dye-transfer-rescue-triage-tool";

const WAVE16_SLUGS = [
  "tweed-boucle-chanel-style-jacket-snag-dry-clean",
  "windbreaker-rain-jacket-seam-tape-peeling-wash",
  "cycling-bib-shorts-chamois-pad-jersey-sweat-wash",
  "ski-gloves-snow-pants-gaiter-waterproof-lining-wash",
  "bridal-veil-petticoat-satin-wedding-bolero-care",
  "canvas-espadrilles-jute-rope-sole-water-swell-clean",
  "driving-moccasins-pebble-sole-boat-shoes-clean",
  "suede-clogs-backless-mules-footbed-sweat-clean",
  "quilted-puffer-nylon-bag-pillow-tote-flat-clump-clean",
  "clear-pvc-tpu-stadium-jelly-bag-yellow-fog-sticky-clean",
  "camera-bag-padded-divider-diaper-backpack-milk-spill-clean",
  "bamboo-summer-sleeping-mat-rattan-mat-mold-wipe-care",
  "throw-pillow-sofa-cushion-tassel-embroidery-insert-wash",
  "slime-play-doh-clay-stuck-on-kids-clothes-carpet-clean",
  "candle-wax-drip-turmeric-curry-matcha-stain-clothes-clean"
] as const;

const BATCH9_UNINDEXED_TARGETS = [
  "guides/white-canvas-shoes-yellowing-tissue-hack.html",
  "guides/white-canvas-sneaker-bleach-yellow-truth.html",
  "guides/cigarette-smoke-mothball-odor-clothes-guide.html",
  "videos/wool-coat-hotpot-stain.html",
  "guides/weighted-blanket-glass-beads-washer-limit.html",
  "guides/washing-machine-tub-mold-black-flakes-clean.html",
  "guides/pet-hair-on-clothes-washing-machine-guide.html",
  "videos/single-item-laundry-pickup.html",
  "videos/light-shoe-drying-yellowing.html",
  "videos/canvas-shoe-wash-full-process.html",
  "videos/single-pair-shoe-pickup.html",
  "guides/ballpoint-pen-ink-on-clothes.html",
  "videos/concierge-contactless-pickup.html",
  "guides/taichung-plush-doll-cleaning-comparison.html",
  "guides/thermal-underwear-heattech-pilling-elastic-wash.html",
  "videos/cashmere-scarf-shrunk-hardened.html",
  "guides/winter-scarf-fringe-tangle-wool-acrylic-wash.html",
  "guides/merino-wool-base-layer-hiking-shirt-wash.html"
] as const;

const BANNED = [
  "保證", "不保證", "全新", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎",
  "防水", "賠", "退單", "不下水", "如新", "像新的", "像新的一樣", "陰乾", "本店實拍",
  "白鞋", "小白鞋", "除霉", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補",
  "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新",
  "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白",
  "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "潤髮", "潤絲"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
  return ((JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

function loadPriceValidator() {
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
  const effectivePriceMap = new Map<string, number>(itemPriceMap);
  effectivePriceMap.set("書包", itemPriceMap.get("背包") ?? 500);
  effectivePriceMap.set("皮包", itemPriceMap.get("皮包包") ?? 1000);
  const sortedItems = [...effectivePriceMap.keys()].sort((a, b) => b.length - a.length);
  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const unlistedItemPriceRe =
    /(頭紗|襯裙|澎裙|披肩|抱枕芯|靠墊芯|靠枕芯|竹蓆|藤蓆|麻將蓆|草蓆|相機包(?:防撞)?隔板|防撞隔板|安全帽內襯|防寒衣|月亮枕芯|薄被|厚被|床組被套)[^$，。；、／/|｜\n！？]{0,16}\$\d+/u;

  // R2-B01: Only strictly whitelisted price-modifier words/parentheses may appear between item key and $amount.
  // Commas, clause separators, arbitrary parenthetical notes, or other item nouns are strictly rejected.
  const BRIDGE_ATOM = String.raw`(?:\s*(?:水洗|清潔|乾洗|單件|基準|送洗|參考價|為|款|[（(]\s*(?:(?:水洗|清潔|乾洗|單件|基準|送洗|參考價)\s*)*|[:：]))`;
  const ALLOWED_BRIDGE_RE = new RegExp(`^${BRIDGE_ATOM}*\\s*$`, "u");

  const sharedPrefixRules: Array<[RegExp, string]> = [
    [new RegExp(`棉被單人\\s*\\$\\d+\\s*[、／/，]\\s*雙人${BRIDGE_ATOM}*\\s*$`, "u"), "棉被雙人"],
    [new RegExp(`毛毯單人\\s*\\$\\d+\\s*[、／/，]\\s*雙人${BRIDGE_ATOM}*\\s*$`, "u"), "毛毯雙人"],
    [new RegExp(`床單被套薄\\s*\\$\\d+\\s*[、／/，]\\s*厚${BRIDGE_ATOM}*\\s*$`, "u"), "床單被套厚"]
  ];

  const resolveItemBeforePrice = (prefix: string): string | null => {
    for (const [rx, canonicalKey] of sharedPrefixRules) {
      if (rx.test(prefix)) return canonicalKey;
    }
    const parts = prefix.split(/[，。；、／/|｜！？\n]|\$\d+/u);
    const tail = (parts[parts.length - 1] ?? "").slice(-32);
    let bestItem: string | null = null;
    let bestEnd = -1;
    let bestLen = -1;
    for (const itm of sortedItems) {
      const re = new RegExp(escRe(itm), "gu");
      for (const m of tail.matchAll(re)) {
        const endPos = (m.index ?? 0) + itm.length;
        const after = tail.slice(endPos);
        if (ALLOWED_BRIDGE_RE.test(after)) {
          if (endPos > bestEnd || (endPos === bestEnd && itm.length > bestLen)) {
            bestEnd = endPos;
            bestLen = itm.length;
            bestItem = itm;
          }
        }
      }
    }
    return bestItem;
  };

  const assertTextCleanAndMapped = (text: string, label: string) => {
    for (const bad of BANNED) {
      if (text.includes(bad)) throw new Error(`${label} hit BANNED '${bad}'`);
    }
    if (unlistedItemPriceRe.test(text)) {
      throw new Error(`${label} hit unlisted/bogus item price`);
    }
    for (const m of text.matchAll(/\$(\d+)/gu)) {
      const tok = m[0]!;
      const amt = Number(m[1]);
      if (!allowedPrices.has(tok)) throw new Error(`${label} unmapped price ${tok}`);
      const startIdx = m.index ?? 0;
      const prefix = text.slice(Math.max(0, startIdx - 52), startIdx);
      const itm = resolveItemBeforePrice(prefix);
      if (!itm) {
        const ctx = text.slice(Math.max(0, startIdx - 25), Math.min(text.length, startIdx + tok.length + 10));
        throw new Error(`${label} price ${tok} not bound to any canonical prices.json item near '${ctx}'`);
      }
      const expected = effectivePriceMap.get(itm);
      if (expected !== amt) {
        const ctx = text.slice(Math.max(0, startIdx - 25), Math.min(text.length, startIdx + tok.length + 10));
        throw new Error(`${label} item '${itm}' price mismatch near '${ctx}': expected $${expected} got $${amt}`);
      }
    }
  };

  return { allowedPrices, itemPriceMap, assertTextCleanAndMapped };
}

describe("2026-12-20 Wave 16（互動工具 #10 ＋ 15 篇全國常青指南 ＋ Batch 9 八頁翻新）", () => {
  it("sitemap 591 頁、guides 515/515 收錄於 llms.txt、llms-full.txt（含互動工具清單）與 answers.json (852)", () => {
    const report = checkSitemapLinks();
    expect(report.locCount).toBe(591);
    expect(EXPECTED_LOC_COUNT).toBe(591);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const sitemap = readOv("sitemap.xml");
    const guideLocs = [...sitemap.matchAll(/<loc>(https:\/\/sixiangjialaundry\.com\/guides\/[^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(guideLocs.length).toBe(515);

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain(`${SITE}/guides/${TOOL10}.html`);
    for (const url of guideLocs) {
      expect(llms, url).toContain(url);
    }

    const ans = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ source_url: string }>;
    };
    expect(ans.answers).toHaveLength(852);
    const ansUrls = new Set(ans.answers.map((a) => a.source_url));
    for (const url of guideLocs) {
      expect(ansUrls.has(url), `answers.json missing ${url}`).toBe(true);
    }

    const llmsFull = readOv("llms-full.txt");
    expect(llmsFull).toContain("Total indexed sitemap URLs: 591 | Total answers: 852");
    expect(llmsFull).toContain("### Section: guides (515)");
    expect(llmsFull).toContain("## Verified Structured Q&A Answers (852)");
    const toolsHeaderBlock = llmsFull.split("## 衣物（水洗參考價）")[0] ?? "";
    expect(toolsHeaderBlock).toContain(
      `[衣物混洗染色與互染急救及送洗評估器](${SITE}/guides/${TOOL10}.html)`
    );
    const qaSection = llmsFull.split("## Independent Division:")[0] ?? "";
    const qaSources = [...qaSection.matchAll(/^  - Source：(https:\/\/sixiangjialaundry\.com\/\S*)$/gmu)].map((m) => m[1] ?? "");
    expect(qaSources.length).toBe(852);
    const qaSourceSet = new Set(qaSources);
    for (const url of guideLocs) {
      expect(llmsFull, `llms-full dir missing ${url}`).toContain(`- ${url}`);
      expect(qaSourceSet.has(url), `llms-full Q&A missing ${url}`).toBe(true);
    }

    const hubsJoined = [
      "hubs/shoe-care.html",
      "hubs/bag-care.html",
      "hubs/luxury-garment-care.html",
      "hubs/bedding-textile-care.html",
      "hubs/commercial-laundry.html"
    ]
      .map((h) => readOv(h))
      .join("\n");
    for (const slug of [TOOL10, ...WAVE16_SLUGS]) {
      expect(hubsJoined, `hub missing ${slug}`).toContain(`${SITE}/guides/${slug}.html`);
    }
  });

  it("互動工具 #10 通過 node:vm 72 組合五分支互斥、乾濕分流、非同步剪貼簿競態保護與 30 刀負向突變測試", () => {
    const { assertTextCleanAndMapped } = loadPriceValidator();

    const html = readOv(`guides/${TOOL10}.html`);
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
    expect(html).not.toContain("outerHTML");
    expect(html).not.toContain("eval(");

    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const text = main.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]+>/gu, " ");
    const cjk = text.match(/[\u4e00-\u9fff]/gu)?.length ?? 0;
    expect(cjk).toBeGreaterThanOrEqual(1400);
    expect(text).not.toContain("**");
    assertTextCleanAndMapped(text, TOOL10);
    if (text.includes("羽絨外套")) expect(text).toContain("先看洗標");

    const dataRaw = html.match(/<script type="application\/json" id="sxj-cb-data">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
    type ToolDataShape = {
      items: Record<
        string,
        {
          label: string;
          washableColdAtHome: boolean;
          materialNote: string;
          materialNoteDry?: string;
          ban: string;
          priceNote: string;
          guide: string;
          guideLabel: string;
        }
      >;
      states: Record<string, { label: string }>;
      priors: Record<
        string,
        { label: string; warnWashable: string; warnWashableDry?: string; warnKeepDry: string }
      >;
    };
    const baseToolData = JSON.parse(dataRaw) as ToolDataShape;
    const allStrings: string[] = [];
    for (const grp of [baseToolData.items, baseToolData.states, baseToolData.priors]) {
      for (const rec of Object.values(grp)) {
        for (const v of Object.values(rec)) if (typeof v === "string") allStrings.push(v);
      }
    }
    assertTextCleanAndMapped(allStrings.join("\n"), "tool10_data");

    const inlineScript = main.match(/id="sxj-cb-data"[\s\S]*?<script>\s*(\(function\s*\(\)\s*\{[\s\S]*?\}\)\(\);)\s*<\/script>/u)?.[1] ?? "";
    expect(inlineScript.length).toBeGreaterThan(500);

    const verifyAll72Combos = (scriptCode: string, customDataRaw = dataRaw): number => {
      const toolData = JSON.parse(customDataRaw) as ToolDataShape;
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
          addEventListener: (ev, fn) => { el.listeners[ev] = fn; }
        };
        return el;
      };
      const itemEl = makeEl("cotton_white_light");
      const stateEl = makeEl("wet_just_out");
      const priorEl = makeEl("untouched");
      const pillEl = makeEl("判讀準備中");
      const titleEl = makeEl();
      const actEl = makeEl();
      const banEl = makeEl();
      const priceEl = makeEl();
      const guideEl = makeEl();
      const copyBtnEl = makeEl();
      const copyMsgEl = makeEl();
      const els: Record<string, MockEl> = {
        "sxj-cb-data": makeEl(customDataRaw),
        "sxj-cb-item": itemEl,
        "sxj-cb-state": stateEl,
        "sxj-cb-prior": priorEl,
        "sxj-cb-pill": pillEl,
        "sxj-cb-title": titleEl,
        "sxj-cb-action": actEl,
        "sxj-cb-ban": banEl,
        "sxj-cb-price-note": priceEl,
        "sxj-cb-guide": guideEl,
        "sxj-cb-copy": copyBtnEl,
        "sxj-cb-copy-msg": copyMsgEl
      };
      const mockDoc = { getElementById: (id: string) => els[id] ?? null };
      let lastCopied = "";
      let clipboardMode: "ok" | "reject" | "deferred" = "ok";
      type DeferredReq = { txt: string; resolve: () => void; reject: () => void };
      const deferredQueue: DeferredReq[] = [];
      const mockNav: { clipboard?: { writeText?: (txt: string) => Promise<void> } } = {
        clipboard: {
          writeText: (txt: string) => {
            if (clipboardMode === "deferred") {
              let onOkRef: (() => void) | undefined;
              let onErrRef: (() => void) | undefined;
              deferredQueue.push({
                txt,
                resolve: () => {
                  lastCopied = txt;
                  if (onOkRef) onOkRef();
                },
                reject: () => {
                  if (onErrRef) onErrRef();
                }
              });
              return {
                then: (onOk?: () => void, onErr?: () => void) => {
                  onOkRef = onOk;
                  onErrRef = onErr;
                  return Promise.resolve();
                }
              } as unknown as Promise<void>;
            }
            if (clipboardMode === "reject") {
              return {
                then: (_onOk?: () => void, onErr?: () => void) => {
                  if (onErr) onErr();
                  return Promise.resolve();
                }
              } as unknown as Promise<void>;
            }
            lastCopied = txt;
            return {
              then: (onOk?: () => void) => {
                if (onOk) onOk();
                return Promise.resolve();
              }
            } as unknown as Promise<void>;
          }
        }
      };
      runInNewContext(scriptCode, { document: mockDoc, navigator: mockNav });

      const BRANCH_SPECS = [
        {
          pill: "高熱定色停損｜熱烘熨燙已鎖死色素：僅能評估局部淡化",
          actPrefix: "高熱定色停損提醒：",
          requiredBody: ["外來游離染料已與纖維微孔熱固結合", "勿再反覆拿高濃度漂劑強咬"],
          markerRe: /高熱定色停損|高熱定色停損提醒|熱烘熨燙已鎖死色素|僅能評估局部淡化|外來游離染料已與纖維微孔熱固結合|勿再反覆拿高濃度漂劑強咬以免布料破洞脆化/u
        },
        {
          pill: "禁止漂白與熱泡｜立即停手送檢（防撞色二次暈染與傷皮）",
          actPrefix: "立即停手送檢紅線：",
          requiredBody: ["拍染色位置與洗標傳 LINE @454foyks 核對"],
          markerRe: /禁止漂白與熱泡|立即停手送檢|防撞色二次暈染與傷皮|單獨裝入透氣袋送檢|瀝除多餘水分後單獨裝入乾淨袋儘快送檢|請保持避光乾爽現狀單獨裝入乾淨袋送檢/u
        },
        {
          pill: "重度吃色淡化警示｜勿自行下重藥：深層色印僅能評估淡化",
          actPrefix: "重度吃色淡化界線：",
          requiredBody: ["大面積深藍暗紅吃色或放置多日後色素已深入紗芯", "切勿進烘衣機"],
          markerRe: /重度吃色淡化警示|重度吃色淡化界線|勿自行下重藥|深層色印僅能評估淡化|大面積深藍暗紅吃色或放置多日後色素已深入紗芯|居家強泡常導致底色斑駁不均/u
        },
        {
          pill: "乾態淺層移染評估｜已晾乾勿熱泡：避免二次定色建議送檢",
          actPrefix: "乾態淺層移染評估手順：",
          requiredBody: ["自然晾乾後游離色素已隨水分收乾附著於紗線表層", "維持乾態避光"],
          markerRe: /乾態淺層移染評估|乾態淺層移染評估手順|已晾乾勿熱泡|避免二次定色建議送檢|自然晾乾後游離色素已隨水分收乾附著於紗線表層/u
        },
        {
          pill: "趁濕純冷水獨立重洗｜嚴禁烘乾與日曬（未退清前勿受熱）",
          actPrefix: "趁濕冷水急救手順：",
          requiredBody: ["先將染色的淺色純棉件與深色吐色源徹底分開", "以 30℃ 以下純冷水搭配標準量中性洗劑單獨重新漂洗"],
          markerRe: /趁濕純冷水獨立重洗|趁濕冷水急救手順|嚴禁烘乾與日曬|未退清前勿受熱|先將染色的淺色純棉件與深色吐色源徹底分開|以 30℃ 以下純冷水搭配標準量中性洗劑單獨重新漂洗/u
        }
      ] as const;

      const assertCopyMsgClean = (msg: string, label: string) => {
        assertTextCleanAndMapped(msg, label);
        for (let bIdx = 0; bIdx < BRANCH_SPECS.length; bIdx++) {
          if (BRANCH_SPECS[bIdx]!.markerRe.test(msg)) {
            throw new Error(`${label} leaked Branch ${bIdx + 1} marker in copyMsg`);
          }
        }
      };

      const changeItem = itemEl.listeners["change"];
      const changeState = stateEl.listeners["change"];
      const changePrior = priorEl.listeners["change"];
      const copyClick = copyBtnEl.listeners["click"];
      if (
        typeof changeItem !== "function" ||
        typeof changeState !== "function" ||
        typeof changePrior !== "function" ||
        typeof copyClick !== "function"
      ) {
        throw new Error("All 3 select change listeners and copy click listener must be registered");
      }

      const readTxt = (el: MockEl): string => el.textContent;
      itemEl.value = "cotton_white_light";
      stateEl.value = "wet_just_out";
      priorEl.value = "untouched";
      changeItem();
      if (!readTxt(pillEl).includes("趁濕純冷水獨立重洗")) throw new Error("item change listener failed to re-render");
      copyClick();
      if (!readTxt(copyMsgEl).includes("已複製")) throw new Error("copy success message not set");
      assertCopyMsgClean(readTxt(copyMsgEl), "copyMsg:ok");

      stateEl.value = "air_dried_once";
      changeState();
      if (readTxt(copyMsgEl) !== "") throw new Error("stale copyMsg was not cleared on state change");
      if (!readTxt(pillEl).includes("乾態淺層移染評估")) throw new Error("state change listener failed on air_dried_once");

      stateEl.value = "deep_dark_patch";
      changeState();
      if (!readTxt(pillEl).includes("重度吃色淡化警示")) throw new Error("state change listener failed on deep_dark_patch");

      priorEl.value = "chlorine_or_vinegar";
      changePrior();
      if (!readTxt(pillEl).includes("立即停手送檢")) throw new Error("prior change listener failed to re-render");

      // R2-B02: Validate rejection and missing-clipboard messages against banned words, prices, and branch markers
      copyClick();
      if (!readTxt(copyMsgEl).includes("已複製")) throw new Error("pre-reject copy did not succeed");
      clipboardMode = "reject";
      copyClick();
      if (!readTxt(copyMsgEl) || readTxt(copyMsgEl).includes("已複製")) {
        throw new Error("clipboard rejection kept stale 已複製 or empty status");
      }
      assertCopyMsgClean(readTxt(copyMsgEl), "copyMsg:reject");

      const savedClipboard = mockNav.clipboard;
      delete mockNav.clipboard;
      copyClick();
      if (!readTxt(copyMsgEl) || readTxt(copyMsgEl).includes("已複製")) {
        throw new Error("missing navigator.clipboard kept stale 已複製 or empty status");
      }
      assertCopyMsgClean(readTxt(copyMsgEl), "copyMsg:missing");
      mockNav.clipboard = savedClipboard;

      // R2-B04: Async delayed & interleaved Promise completion tests
      clipboardMode = "deferred";
      deferredQueue.length = 0;
      itemEl.value = "cotton_white_light";
      stateEl.value = "wet_just_out";
      priorEl.value = "untouched";
      changeItem();
      const qLen = (): number => deferredQueue.length;
      copyClick(); // req #1 pending
      if (qLen() !== 1) throw new Error("deferred copy #1 not queued");
      stateEl.value = "air_dried_once";
      changeState(); // user switches state before req #1 finishes
      if (readTxt(copyMsgEl) !== "") throw new Error("copyMsg should be empty after state switch");
      deferredQueue[0]!.resolve(); // stale req #1 completes late
      if (readTxt(copyMsgEl) !== "") {
        throw new Error("R2-B04 race: stale Promise resolution overwrote copyMsg after dropdown change");
      }
      // Interleaved two clicks in same render generation: req #2 fails AFTER req #3 already succeeded
      copyClick(); // req #2 pending
      copyClick(); // req #3 pending
      if (qLen() !== 3) throw new Error("interleaved deferred copies not queued");
      deferredQueue[2]!.resolve(); // newer req #3 succeeds first
      if (!readTxt(copyMsgEl).includes("已複製")) throw new Error("latest copy #3 did not set 已複製");
      deferredQueue[1]!.reject(); // older req #2 rejects late
      if (!readTxt(copyMsgEl).includes("已複製")) {
        throw new Error("R2-B04 race: older superseded Promise rejection overwrote newer copyMsg");
      }
      // Also verify older superseded Promise resolution does not overwrite newer rejection
      copyClick(); // req #4 pending
      copyClick(); // req #5 pending
      if (qLen() !== 5) throw new Error("interleaved deferred copies #4/#5 not queued");
      deferredQueue[4]!.reject(); // newer req #5 fails first
      if (readTxt(copyMsgEl).includes("已複製") || !readTxt(copyMsgEl)) {
        throw new Error("latest copy #5 rejection did not set fallback status");
      }
      deferredQueue[3]!.resolve(); // older req #4 resolves late
      if (readTxt(copyMsgEl).includes("已複製")) {
        throw new Error("R2-B04 race: older superseded Promise resolution overwrote newer rejection status");
      }
      clipboardMode = "ok";

      let comboCount = 0;
      for (const [iKey, itm] of Object.entries(toolData.items)) {
        for (const sKey of Object.keys(toolData.states)) {
          for (const pKey of Object.keys(toolData.priors)) {
            comboCount++;
            itemEl.value = iKey;
            stateEl.value = sKey;
            priorEl.value = pKey;
            changeItem();

            if (copyMsgEl.textContent !== "") {
              throw new Error(`copyMsg not cleared on render for ${iKey}/${sKey}/${pKey}`);
            }
            lastCopied = "";
            copyClick();
            const ctx = `${iKey}/${sKey}/${pKey}`;
            const pillText = pillEl.textContent;
            const titleText = titleEl.textContent;
            const actText = actEl.textContent;
            const banText = banEl.textContent;
            const priceText = priceEl.textContent;
            const guideText = guideEl.textContent;
            const guideHref = guideEl.attrs["href"] ?? "";
            const copyStatusText = copyMsgEl.textContent;
            if (
              !pillText ||
              pillText === "判讀準備中" ||
              !actText ||
              !titleText ||
              !banText ||
              !priceText ||
              !guideText ||
              !guideHref ||
              !copyStatusText.includes("已複製")
            ) {
              throw new Error(`Empty/stale DOM output for ${ctx}`);
            }
            const expectedCopied = [
              "【私享家混洗染色急救與送檢評估單】",
              `物件：${itm.label}`,
              `乾濕狀態：${toolData.states[sKey]!.label}`,
              `先前處置：${toolData.priors[pKey]!.label}`,
              `判定：${pillText}`,
              "準備拍染色部位與洗標傳 LINE @454foyks 核對報價"
            ].join("\n");
            if (lastCopied !== expectedCopied) {
              throw new Error(`Exact clipboard summary mismatch for ${ctx}`);
            }
            const judgmentLines = lastCopied.split("\n").filter((l) => l.startsWith("判定："));
            if (judgmentLines.length !== 1 || judgmentLines[0] !== `判定：${pillText}`) {
              throw new Error(`Clipboard judgment line uniqueness mismatch for ${ctx}`);
            }

            const branchIdx =
              sKey === "heat_dried_ironed"
                ? 0
                : !itm.washableColdAtHome || pKey !== "untouched"
                  ? 1
                  : sKey === "deep_dark_patch"
                    ? 2
                    : sKey === "air_dried_once"
                      ? 3
                      : 4;
            const activeSpec = BRANCH_SPECS[branchIdx]!;
            if (pillText !== activeSpec.pill || !actText.startsWith(activeSpec.actPrefix)) {
              throw new Error(`Branch ${branchIdx + 1} label/action mismatch for ${ctx}`);
            }
            const actBody = actText.slice(activeSpec.actPrefix.length).trim();
            if (actBody.length < 35) {
              throw new Error(`Branch ${branchIdx + 1} action body truncated for ${ctx}`);
            }
            for (const reqPhrase of activeSpec.requiredBody) {
              if (!actBody.includes(reqPhrase)) {
                throw new Error(`Branch ${branchIdx + 1} missing required operational phrase '${reqPhrase}' for ${ctx}`);
              }
            }

            // R2-B03: Verify exact pWarn, matNote, and transportTip presence inside Branch 1 & Branch 2
            const priorObj = toolData.priors[pKey]!;
            const isWet = sKey === "wet_just_out";
            const expectedPWarn = !itm.washableColdAtHome
              ? priorObj.warnKeepDry
              : isWet
                ? priorObj.warnWashable
                : (priorObj.warnWashableDry ?? priorObj.warnWashable);
            const expectedMatNote = !isWet && itm.materialNoteDry ? itm.materialNoteDry : itm.materialNote;
            const expectedTransport = !itm.washableColdAtHome
              ? "請置於陰涼通風處保持原狀勿再沾水，單獨裝入透氣袋送檢，並拍染色位置與洗標傳 LINE @454foyks 核對。"
              : isWet
                ? "瀝除多餘水分後單獨裝入乾淨袋儘快送檢，拍染色位置與洗標傳 LINE @454foyks 核對。"
                : "請保持避光乾爽現狀單獨裝入乾淨袋送檢，拍染色位置與洗標傳 LINE @454foyks 核對。";
            if (branchIdx === 0 && !actBody.includes(expectedPWarn)) {
              throw new Error(`Branch 1 missing expected pWarn for ${ctx}`);
            }
            if (branchIdx === 1) {
              if (!actBody.includes(expectedPWarn)) throw new Error(`Branch 2 missing pWarn for ${ctx}`);
              if (!actBody.includes(expectedMatNote)) throw new Error(`Branch 2 missing materialNote for ${ctx}`);
              if (!actBody.includes(expectedTransport)) throw new Error(`Branch 2 missing transportTip for ${ctx}`);
            }

            // R2-B02 & B04: Validate ALL dynamic DOM outputs (including copyStatusText) against banned words, prices, and cross-branch markers
            const allDynamicText = [pillText, titleText, actText, banText, priceText, guideText, copyStatusText, lastCopied].join("\n");
            assertTextCleanAndMapped(allDynamicText, `vm:${ctx}`);

            for (let otherIdx = 0; otherIdx < BRANCH_SPECS.length; otherIdx++) {
              if (otherIdx === branchIdx) continue;
              if (BRANCH_SPECS[otherIdx]!.markerRe.test(allDynamicText)) {
                throw new Error(`Branch ${branchIdx + 1} leaked Branch ${otherIdx + 1} marker for ${ctx}`);
              }
            }

            // B01: Non-washable items must NEVER receive water-rinsing instructions, and NO combo may both command water rinsing and forbid water contact
            const directiveSurface = `${pillText}\n${actText}\n${lastCopied}`;
            const hasRinseDirective = /冷水沖淨|冷水沖淡|大量冷水沖|大量流動冷水|趁濕純冷水|單獨重新漂洗|趁濕儘快送檢/u.test(directiveSurface);
            const hasNoWaterDirective = /勿再沾水|勿自行下水/u.test(directiveSurface);
            if (!itm.washableColdAtHome && hasRinseDirective) {
              throw new Error(`Non-washable item ${iKey} received water-rinse instruction for ${ctx}`);
            }
            if (hasRinseDirective && hasNoWaterDirective) {
              throw new Error(`Contradictory rinse + no-water instructions for ${ctx}`);
            }

            // B02 & R2-N01: Dry states (air_dried_once, deep_dark_patch, heat_dried_ironed) must NEVER emit wet-only instructions
            if (!isWet && /趁濕|未乾透前|濕潤未乾|瀝除多餘水分|大量流動冷水/u.test(directiveSurface)) {
              throw new Error(`Dry/heat state ${sKey} leaked wet-only wording for ${ctx}`);
            }
          }
        }
      }
      return comboCount;
    };

    expect(verifyAll72Combos(inlineScript)).toBe(72);

    // 30 Negative mutations covering all 5 branches, B01/B02/B04/N03, R2-B02/R2-B03/R2-B04/R2-N01, DOM fields, and clipboard integrity
    expect(() => verifyAll72Combos(inlineScript.replace("高熱定色停損｜熱烘熨燙已鎖死色素：僅能評估局部淡化", "趁濕純冷水獨立重洗"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("禁止漂白與熱泡｜立即停手送檢（防撞色二次暈染與傷皮）", "趁濕純冷水獨立重洗"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("重度吃色淡化警示｜勿自行下重藥：深層色印僅能評估淡化", "禁止漂白與熱泡｜立即停手送檢"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("乾態淺層移染評估｜已晾乾勿熱泡：避免二次定色建議送檢", "趁濕純冷水獨立重洗｜嚴禁烘乾與日曬（未退清前勿受熱）"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("趁濕純冷水獨立重洗｜嚴禁烘乾與日曬（未退清前勿受熱）", "高熱定色停損"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("高熱定色停損提醒：", "高熱定色停損提醒：立即停手送檢 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("高熱定色停損提醒：", "高熱定色停損提醒：勿自行下重藥 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("高熱定色停損提醒：", "高熱定色停損提醒：已晾乾勿熱泡 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("高熱定色停損提醒：", "高熱定色停損提醒：以 30℃ 以下純冷水搭配標準量中性洗劑單獨重新漂洗 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("立即停手送檢紅線：", "立即停手送檢紅線：熱烘熨燙已鎖死色素 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("重度吃色淡化界線：", "重度吃色淡化界線：趁濕純冷水獨立重洗 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("乾態淺層移染評估手順：", "乾態淺層移染評估手順：趁未乾透前 "))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("趁濕冷水急救手順：", "趁濕冷水急救手順：立即停手送檢 "))).toThrow();
    // B04-1..4
    expect(() => verifyAll72Combos(inlineScript.replace("if (actEl) actEl.textContent = actMsg;", 'if (actEl) actEl.textContent = actMsg.split("：")[0] + "：";'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('"絕對禁止動作：" + item.ban', '"趁濕純冷水獨立重洗 絕對禁止動作：" + item.ban'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('"門市公開價目與收送備註："', '"免費到府 門市公開價目與收送備註："'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript, dataRaw.replace("襯衫 $70", "襯衫 $80"))).toThrow();
    // B01
    expect(() => verifyAll72Combos(inlineScript, dataRaw.replace("真皮鞋包與撞色乾洗件切勿再沖水稀釋", "請立刻以大量流動冷水沖淡殘液，真皮鞋包切勿再沖水"))).toThrow();
    // R2-B02 (3 copyMsg mutations)
    expect(() => verifyAll72Combos(inlineScript.replace("已複製染色急救評估單", "已複製高熱定色停損染色急救評估單"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("自動複製失敗，請手動選取上方判讀結果傳送。", "自動複製失敗免費到府，請手動選取上方判讀結果傳送。"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("此環境不支援自動複製，請手動選取上方判讀結果傳送。", "此環境不支援背包 $600，請手動選取上方判讀結果傳送。"))).toThrow();
    // R2-B03 (2 Branch 2 body omissions)
    expect(() => verifyAll72Combos(inlineScript.replace('actMsg = "立即停手送檢紅線：" + pWarn + " " + matNote + " " + transportTip;', 'actMsg = "立即停手送檢紅線：" + matNote + " 拍染色位置與洗標傳 LINE @454foyks 核對。";'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace("請置於陰涼通風處保持原狀勿再沾水，單獨裝入透氣袋送檢，並", ""))).toThrow();
    // R2-B04 (2 async race guard omissions across both onOk and onErr)
    expect(() => verifyAll72Combos(inlineScript.replaceAll("expectedGen !== renderGen", "false"))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replaceAll("reqId !== copySeq", "false"))).toThrow();
    // R2-N01 (dry state leaking wet wording)
    expect(() => verifyAll72Combos(inlineScript.replace("(!isWet && item.materialNoteDry) ? item.materialNoteDry : item.materialNote", "item.materialNote"))).toThrow();
    // N03-1 & N03-2
    expect(() => verifyAll72Combos(inlineScript.replace('if (copyMsg) copyMsg.textContent = "";', ""))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('if (copyMsg) copyMsg.textContent = "自動複製失敗，請手動選取上方判讀結果傳送。";', ""))).toThrow();
    // Clipboard judgment integrity
    expect(() => verifyAll72Combos(inlineScript.replace('"判定：" + pillMsg', '"判定：趁濕純冷水獨立重洗"'))).toThrow();
    expect(() => verifyAll72Combos(inlineScript.replace('"準備拍染色部位與洗標傳 LINE @454foyks 核對報價"', '"準備拍染色部位與洗標傳 LINE @454foyks 核對報價",\n              "判定：錯誤"'))).toThrow();
  });

  it("15 篇 Wave 16 指南全具 HowTo + FAQPage + Speakable、meta 80–112 字含報價條件、無禁詞、1400+ CJK 與嚴格品項價目綁定", () => {
    const { assertTextCleanAndMapped } = loadPriceValidator();

    for (const slug of WAVE16_SLUGS) {
      const html = readOv(`guides/${slug}.html`);
      const metaDesc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(metaDesc.length, `${slug} desc len`).toBeGreaterThanOrEqual(80);
      expect(metaDesc.length, `${slug} desc len`).toBeLessThanOrEqual(112);
      expect(/看過?實品再報價/u.test(metaDesc), `${slug} desc quote condition`).toBe(true);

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
      expect(cjk, slug).toBeGreaterThanOrEqual(1400);
      expect(text, slug).not.toContain("**");
      assertTextCleanAndMapped(text, slug);
      if (text.includes("羽絨外套")) expect(text, slug).toContain("先看洗標");
      if (slug.includes("pillow")) expect(text, slug).not.toContain("全白");
      expect(text, slug).not.toMatch(/東海[^。；，]{0,12}(門市|店面)(?!，|。|；)/u);
    }
  });

  it("Batch 9 八頁翻新保留 H1、內嵌 18 個獨立 canonical sitemap 目標、24 頁 4 欄社群 meta 全面保護並通過 25 刀語料突變", () => {
    const { assertTextCleanAndMapped } = loadPriceValidator();

    const batch9Checks: Array<{ file: string; marker: string; faqCount: number; expectedH1Substring: string }> = [
      { file: "guides/school-backpack-washing-machine-risk.html", marker: "school-backpack-structure-triage-matrix", faqCount: 5, expectedH1Substring: "書包可以丟洗衣機嗎" },
      { file: "guides/leather-jacket-alcohol-wipe-risk.html", marker: "leather-alcohol-damage-triage-matrix", faqCount: 6, expectedH1Substring: "皮衣" },
      { file: "guides/duvet-washing-machine-vs-laundry-shop.html", marker: "duvet-washer-capacity-triage-matrix", faqCount: 6, expectedH1Substring: "棉被" },
      { file: "guides/mattress-protector-machine-wash-and-dry.html", marker: "mattress-protector-membrane-matrix", faqCount: 5, expectedH1Substring: "保潔墊" },
      { file: "guides/jeans-dye-transfer-on-shoes-and-bags.html", marker: "denim-crocking-material-triage-matrix", faqCount: 6, expectedH1Substring: "牛仔褲" },
      { file: "guides/bag-mold-cleaning-cost-and-limit.html", marker: "bag-mold-tier-pricing-matrix", faqCount: 6, expectedH1Substring: "皮包 $1000" },
      { file: "guides/claw-machine-keychain-plush-cleaning.html", marker: "keychain-plush-hardware-glue-matrix", faqCount: 5, expectedH1Substring: "吊飾" },
      { file: "guides/wool-blanket-water-wash-vs-dry-clean.html", marker: "wool-vs-fleece-blanket-wash-matrix", faqCount: 5, expectedH1Substring: "羊毛毯" }
    ];

    // R2-N03: Verify all 18 unindexed targets are distinct, present in Batch 9 HTML, AND present as canonical <loc> in sitemap.xml
    expect(new Set(BATCH9_UNINDEXED_TARGETS).size).toBe(18);
    const sitemapXml = readOv("sitemap.xml");
    const b9Joined = batch9Checks.map((c) => readOv(c.file)).join("\n");
    for (const ut of BATCH9_UNINDEXED_TARGETS) {
      const fullUrl = `${SITE}/${ut}`;
      expect(b9Joined, `Batch 9 missing link ${fullUrl}`).toContain(`href="${fullUrl}"`);
      expect(sitemapXml, `sitemap.xml missing canonical <loc>${fullUrl}</loc>`).toContain(`<loc>${fullUrl}</loc>`);
    }

    for (const c of batch9Checks) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(c.marker);
      const h1Text = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/u)?.[1]?.replace(/<[^>]+>/gu, "").trim() ?? "";
      expect(h1Text, `${c.file} H1`).toContain(c.expectedH1Substring);
      const graph = parseGraph(html);
      const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
      expect(faq?.mainEntity?.length, c.file).toBe(c.faqCount);
      const visibleFaqs = [...html.matchAll(/<article\b[^>]*\bdata-aeo-faq\b[^>]*>/gu)].length;
      expect(visibleFaqs, c.file).toBe(c.faqCount);
    }

    const touchedRels = [
      `guides/${TOOL10}.html`,
      ...WAVE16_SLUGS.map((s) => `guides/${s}.html`),
      ...batch9Checks.map((c) => c.file)
    ];
    type AnsRecord = { id: string; source_url: string; question: string; answer: string };
    const ansJson = JSON.parse(readOv("answers.json")) as { answers: AnsRecord[] };
    const llmsFull = readOv("llms-full.txt");
    const pagesByRel: Record<string, string> = Object.fromEntries(touchedRels.map((r) => [r, readOv(r)]));

    const expectedQaCounts = new Map<string, number>();
    for (const rel of touchedRels) {
      const pageUrl = `${SITE}/${rel}`;
      const cnt = ansJson.answers.filter((a) => a.source_url === pageUrl).length;
      expect(cnt, `baseline Q&A count for ${rel}`).toBeGreaterThanOrEqual(1);
      expectedQaCounts.set(rel, cnt);
    }

    const validateTouchedCorpus = (
      pages: Record<string, string>,
      answersList: AnsRecord[],
      llmsFullText: string
    ): number => {
      const toolsSection = llmsFullText.split("## 衣物（水洗參考價）")[0] ?? "";
      if (!toolsSection.includes(`[衣物混洗染色與互染急救及送洗評估器](${SITE}/guides/${TOOL10}.html)`)) {
        throw new Error("llms-full.txt missing Tool #10 in interactive tools list");
      }

      let totalQaChecked = 0;
      for (const rel of touchedRels) {
        const html = pages[rel] ?? "";
        if (!html) throw new Error(`Missing page HTML: ${rel}`);
        // R2-N02: Enforce 4-way title/social sync & 4-way description/social sync + banned-word/price validation across ALL 24 pages
        const pageTitle = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
        const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/u)?.[1] ?? "";
        const twTitle = html.match(/<meta\s+name="twitter:title"\s+content="([^"]*)"/u)?.[1] ?? "";
        const metaDesc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
        const ogDesc = html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/u)?.[1] ?? "";
        const twDesc = html.match(/<meta\s+name="twitter:description"\s+content="([^"]*)"/u)?.[1] ?? "";
        const graph = parseGraph(html);
        const wp = graph.find((n) => n["@type"] === "WebPage") as { name?: string; description?: string } | undefined;

        if (!pageTitle || pageTitle.length < 20 || ogTitle !== pageTitle || twTitle !== pageTitle || wp?.name !== pageTitle) {
          throw new Error(`4-way title sync broken in ${rel}`);
        }
        if (
          metaDesc.length < 80 ||
          metaDesc.length > 112 ||
          !/看過?實品再報價/u.test(metaDesc) ||
          ogDesc !== metaDesc ||
          twDesc !== metaDesc ||
          wp?.description !== metaDesc
        ) {
          throw new Error(`4-way meta description sync/length/quote rule broken in ${rel}`);
        }

        const nonBizJson = JSON.stringify(graph.filter((n) => n["@type"] !== "DryCleaningOrLaundry" && n["@type"] !== "WebSite"));
        const mainHtml = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const mainNoScripts = mainHtml.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gu, " ");
        const cellSepText = mainNoScripts
          .replace(/<\/?(?:td|th|tr|p|li|h[1-6]|div|section|article|caption|aside)[^>]*>/gu, " | ")
          .replace(/<[^>]+>/gu, "");
        const extraData = html.match(/id="sxj-cb-data">([\s\S]*?)<\/script>/u)?.[1] ?? "";
        assertTextCleanAndMapped(
          [pageTitle, ogTitle, twTitle, metaDesc, ogDesc, twDesc, nonBizJson, cellSepText, extraData].join("\n"),
          rel
        );
      }

      for (const rel of touchedRels) {
        const pageUrl = `${SITE}/${rel}`;
        const expCnt = expectedQaCounts.get(rel) ?? 1;
        const matched = answersList.filter((a) => a.source_url === pageUrl);
        if (matched.length !== expCnt) {
          throw new Error(`answers.json count mismatch for ${rel}: expected ${expCnt} got ${matched.length}`);
        }
        for (const rec of matched) {
          assertTextCleanAndMapped(`${rec.question}\n${rec.answer}`, `answers.json:${rec.id}`);
          totalQaChecked++;
        }
      }

      const qaSectionStart = llmsFullText.indexOf("## Verified Structured Q&A Answers (852)");
      const qaSectionEnd = llmsFullText.indexOf("\n## Independent Division:", qaSectionStart);
      if (qaSectionStart === -1 || qaSectionEnd === -1) throw new Error("Missing llms-full.txt Q&A boundaries");
      const qaBody = llmsFullText.slice(qaSectionStart, qaSectionEnd);
      const blocks = qaBody
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 852) throw new Error(`llms-full.txt Q&A block count expected 852 got ${blocks.length}`);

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
        const expCnt = expectedQaCounts.get(rel) ?? 1;
        const matchedBlocks = blocksBySource.get(pageUrl) ?? [];
        if (matchedBlocks.length !== expCnt) {
          throw new Error(`llms-full.txt Q&A count mismatch for ${rel}: expected ${expCnt} got ${matchedBlocks.length}`);
        }
        for (let idx = 0; idx < matchedBlocks.length; idx++) {
          assertTextCleanAndMapped(matchedBlocks[idx]!, `llms-full:${rel}#${idx}`);
          totalQaChecked++;
        }
      }
      return totalQaChecked;
    };

    expect(validateTouchedCorpus(pagesByRel, ansJson.answers, llmsFull)).toBe(48);

    const mutateAns = (id: string, fn: (a: AnsRecord) => AnsRecord) =>
      ansJson.answers.map((a) => (a.id === id ? fn(a) : a));
    const toolAnsId = `${TOOL10}-page-summary`;
    const toolRel = `guides/${TOOL10}.html`;
    const toolHtml = pagesByRel[toolRel] ?? "";

    // 25 Corpus, Social Meta & Strict Price Binding Negative Mutations (covering B03, R2-B01, R2-N02, N01)
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        mutateAns("school-backpack-washing-machine-risk-page-summary", (a) => ({ ...a, answer: `${a.answer} 永久` })),
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/bag-mold-cleaning-cost-and-limit.html": (pagesByRel["guides/bag-mold-cleaning-cost-and-limit.html"] ?? "").replace("背包 $500", "背包 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/bag-mold-cleaning-cost-and-limit.html": (pagesByRel["guides/bag-mold-cleaning-cost-and-limit.html"] ?? "").replace("皮包 $1000", "皮包 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/wool-blanket-water-wash-vs-dry-clean.html": (pagesByRel["guides/wool-blanket-water-wash-vs-dry-clean.html"] ?? "").replace("毛毯單人 $200", "毛毯單人 $400")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/school-backpack-washing-machine-risk.html": (pagesByRel["guides/school-backpack-washing-machine-risk.html"] ?? "").replace("背包參考價 $500", "背包參考價 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/windbreaker-rain-jacket-seam-tape-peeling-wash.html": (pagesByRel["guides/windbreaker-rain-jacket-seam-tape-peeling-wash.html"] ?? "").replace("G-T兩件式外套水洗參考價 $450", "G-T兩件式外套水洗參考價 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        {
          ...pagesByRel,
          "guides/duvet-washing-machine-vs-laundry-shop.html": (pagesByRel["guides/duvet-washing-machine-vs-laundry-shop.html"] ?? "").replace("棉被單人 $350、雙人 $500", "棉被單人 $350、雙人 $600")
        },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    // B03 + R2-B01 exact adversarial cases
    for (const fakeSnippet of [
      "頭紗 $500",
      "抱枕芯 $600",
      "竹蓆 $200",
      "相機包隔板 $500",
      "背包（單件清潔參考價 $600）",
      "太空衣 $500",
      "背包，太空衣 $500",
      "背包（暫停收件），太空衣 $500",
      "棉被單人 $350、雙人羽絨被 $500",
      "薄被 $250"
    ]) {
      expect(() =>
        validateTouchedCorpus(
          pagesByRel,
          mutateAns(toolAnsId, (a) => ({ ...a, answer: `${a.answer} ${fakeSnippet}` })),
          llmsFull
        )
      ).toThrow();
    }
    // R2-N02: Inject banned word / desync into og:title, og:description, twitter:title, twitter:description on Tool #10
    expect(() =>
      validateTouchedCorpus(
        { ...pagesByRel, [toolRel]: toolHtml.replace('property="og:title" content="', 'property="og:title" content="免費到府 ') },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        { ...pagesByRel, [toolRel]: toolHtml.replace('property="og:description" content="', 'property="og:description" content="免費到府 ') },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        { ...pagesByRel, [toolRel]: toolHtml.replace('name="twitter:title" content="', 'name="twitter:title" content="免費到府 ') },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        { ...pagesByRel, [toolRel]: toolHtml.replace('name="twitter:description" content="', 'name="twitter:description" content="免費到府 ') },
        ansJson.answers,
        llmsFull
      )
    ).toThrow();
    // Multi-line llms-full banned word injection & count checks & N01
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers,
        llmsFull.replace(
          `  - Source：${SITE}/guides/${TOOL10}.html`,
          `  補充：永久有效\n  - Source：${SITE}/guides/${TOOL10}.html`
        )
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers.filter((a) => a.id !== toolAnsId),
        llmsFull
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers,
        llmsFull.replace(`  - Source：${SITE}/guides/${TOOL10}.html`, `  - Source：${SITE}/guides/tweed-boucle-chanel-style-jacket-snag-dry-clean.html`)
      )
    ).toThrow();
    expect(() =>
      validateTouchedCorpus(
        pagesByRel,
        ansJson.answers,
        llmsFull.replace(`  - [衣物混洗染色與互染急救及送洗評估器](${SITE}/guides/${TOOL10}.html)\n`, "")
      )
    ).toThrow();
  });
});
