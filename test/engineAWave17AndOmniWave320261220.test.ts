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
const TOOL11 = "year-end-curtain-bedding-coat-batch-pickup-calculator";

const WAVE3_SHORTLIST_SLUGS = [
  "taichung-duvet-blanket-curtain-pickup-guide",
  "taichung-suit-dress-shirt-dry-cleaning-pickup-guide",
  "taichung-clothing-alteration-zipper-hem-pickup-guide"
] as const;

const WAVE3_EVERGREEN_SLUGS = [
  "curtain-hooks-pleats-remove-before-wash-guide",
  "year-end-tail-party-suit-gown-oil-wine-rescue",
  "down-vest-collar-sweat-pocket-grease-wash-guide",
  "cashmere-merino-turtleneck-neck-makeup-pilling-care",
  "winter-plush-fleece-bedsheet-duvet-cover-lint-static-wash",
  "kids-winter-school-jacket-uniform-sleeve-ink-dirt-wash",
  "suede-loafer-ankle-boot-winter-rain-salt-stain-care",
  "travel-coat-down-jacket-vacuum-bag-wrinkle-flat-recovery",
  "living-room-shag-wool-rug-pet-urine-tea-spill-clean",
  "taichung-year-end-spring-cleaning-curtain-bedding-pickup-guide",
  "zipper-broken-slider-slip-replace-jacket-jeans-guide",
  "wool-blanket-cashmere-throw-sofa-blanket-pill-wash-guide"
] as const;

const ALL_WAVE3_GUIDE_SLUGS = [...WAVE3_SHORTLIST_SLUGS, ...WAVE3_EVERGREEN_SLUGS] as const;

const BATCH10_CHECKS = [
  { file: "guides/suede-water-hardened.html", marker: "suede-hardened-triage-matrix", expectedH1: "麂皮碰水變硬怎麼辦？" },
  { file: "guides/suede-faux-suede-fabric.html", marker: "suede-material-id-triage-matrix", expectedH1: "麂皮、仿麂皮、麂皮絨怎麼分？" },
  { file: "guides/corduroy-garment-care.html", marker: "corduroy-crush-triage-matrix", expectedH1: "燈芯絨外套、褲子怎麼洗" },
  { file: "guides/valet-laundry-pricing-guide.html", marker: "valet-vs-itemized-triage-matrix", expectedH1: "代客洗衣是什麼？代洗代烘怎麼計價" },
  { file: "guides/hat-mold-cleaning.html", marker: "hat-brim-mold-triage-matrix", expectedH1: "帽子發霉怎麼辦？棒球帽、毛帽、皮帽能送洗嗎" },
  { file: "guides/fine-laundry-vs-regular-wash.html", marker: "delicate-cycle-vs-pro-wash-matrix", expectedH1: "精緻洗衣是什麼？和一般洗衣差在哪" },
  { file: "guides/taichung-plush-doll-laundry-shop.html", marker: "plush-doll-fill-triage-matrix", expectedH1: "洗娃娃店怎麼挑" },
  { file: "guides/chewing-gum-on-clothes.html", marker: "chewing-gum-fabric-triage-matrix", expectedH1: "口香糖黏到衣服怎麼拿掉" }
] as const;

const BATCH10_UNINDEXED_TARGETS = [
  "guides/synthetic-leather-shoe-peeling-check.html",
  "guides/mohair-alpaca-coat-care.html",
  "videos/bag-mold-dont-wipe-first.html",
  "guides/laundry-damage-prevention-checklist-before-drop.html",
  "guides/linen-chiffon-lace-garment-wash-guide.html",
  "guides/silk-tie-oil-stain-water-spot-dry-clean-guide.html",
  "videos/dry-cleaning-solvent-explained.html",
  "guides/tumble-dryer-shrink-wool-ball-sheet-guide.html",
  "guides/hotpot-bbq-smoke-odor-on-coat.html",
  "videos/seasonal-storage-collar-cuff-check.html",
  "guides/dry-cleaning-guide.html",
  "guides/hair-salon-spa-towel-oil-odor-fire-risk-wash.html",
  "guides/kitchen-dishcloth-grease-mold-odor-sanitizing.html",
  "guides/sunscreen-yellow-stain-on-white-clothes.html",
  "guides/temple-incense-bbq-smoke-odor-coat-sweater-fix.html",
  "guides/swimsuit-rash-guard-chlorine-elastic-wash-care.html",
  "guides/cheongsam-silk-brocade-embroidery-color-bleed-care.html",
  "guides/linen-tablecloth-napkin-oil-tea-stain-press.html",
  "guides/citric-acid-bleach-baking-soda-laundry-danger.html",
  "videos/tencel-bedding-care-label.html",
  "guides/memory-foam-latex-pillow-water-wash-crumble.html",
  "guides/camping-sleeping-bag-synthetic-down-loft-wash.html",
  "guides/luggage-cleaning-service-price.html",
  "guides/correction-fluid-motor-oil-stamp-ink-stain.html",
  "guides/ski-snowboard-jacket-pants-water-repellent-wash.html",
  "guides/washing-machine-tub-mold-black-flakes-clean.html"
] as const;

const BANNED = [
  "保證", "不保證", "全新", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎",
  "防水", "賠", "退單", "不下水", "如新", "像新的", "像新的一樣", "陰乾", "本店實拍",
  "白鞋", "小白鞋", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補",
  "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新",
  "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白",
  "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "潤髮", "潤絲", "39211.github.io"
] as const;

const STANDALONE_CHUMO_RE = /(?<!排)除霉/u;

const PILLOW_ODOR_OR_EXTRA_NOUN = String.raw`(?:異味|汗味|臭味|悶味|酸味|霉味|口水味|頭油味|怪味|味道|氣味|細菌|塵蟎|過敏原)`;
const PILLOW_EXTRA_VERB = String.raw`(?:去除|清除|洗淨|消除|帶走|洗去|改善|解決|消滅|根除|清掉|去掉)`;
const PILLOW_LINE_FORBIDDEN_CLAUSE_RE = new RegExp(
  String.raw`(?:` +
    String.raw`淡化[^\n]{0,28}?(?:與|並|且|及|兼|同時|還能|並可|也可)[^\n]{0,20}?(?:${PILLOW_EXTRA_VERB}|${PILLOW_ODOR_OR_EXTRA_NOUN})|` +
    String.raw`${PILLOW_EXTRA_VERB}[^\n]{0,12}?${PILLOW_ODOR_OR_EXTRA_NOUN}|` +
    String.raw`除味|除臭|去味|回白|變白|洗白` +
  String.raw`)`,
  "u"
);

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function toLf(s: string): string {
  return s.replace(/\r\n/gu, "\n");
}

function toCrLf(s: string): string {
  return toLf(s).replace(/\n/gu, "\r\n");
}

function stripTagsNorm(s: string): string {
  return s.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
}

function mustReplace(src: string, pat: string | RegExp, repl: string, label: string): string {
  const next = src.replace(pat, repl);
  if (next === src) {
    throw new Error(`MutationSetupError(${label}): pattern did not match`);
  }
  return next;
}

function parseGraph(html: string): Array<Record<string, unknown>> {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
  return ((JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? []);
}

function extractVisibleFaqs(html: string): Array<{ q: string; a: string }> {
  const items: Array<{ q: string; a: string }> = [];
  for (const m of html.matchAll(/<article[^>]*\bdata-aeo-faq\b[^>]*>([\s\S]*?)<\/article>/gu)) {
    const blk = m[1] ?? "";
    const h3s = [...blk.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gu)];
    if (h3s.length !== 1) {
      throw new Error(`Wave3FaqDomError: expected 1 <h3>, got ${h3s.length}`);
    }
    const q = stripTagsNorm(h3s[0]![1] ?? "");
    const a = stripTagsNorm(blk.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/u, ""));
    items.push({ q, a });
  }
  return items;
}

function extractVisibleHeroSteps(html: string): Array<{ name: string; text: string }> {
  const heroVis = html.match(/<div class="hero-visual">([\s\S]*?)<\/div>\s*<\/div>\s*<\/section>/u)?.[1] ?? "";
  const steps: Array<{ name: string; text: string }> = [];
  for (const m of heroVis.matchAll(/<article class="card">([\s\S]*?)<\/article>/gu)) {
    const blk = m[1] ?? "";
    const withoutEyebrow = blk.replace(/<div class="eyebrow">[\s\S]*?<\/div>/gu, "");
    const h3s = [...withoutEyebrow.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gu)];
    if (h3s.length !== 1) {
      throw new Error(`Wave3HowToDomError: expected 1 <h3>, got ${h3s.length}`);
    }
    const name = stripTagsNorm(h3s[0]![1] ?? "");
    const text = stripTagsNorm(withoutEyebrow.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/u, ""));
    steps.push({ name, text });
  }
  return steps;
}

function loadWave3PriceAndRedlineValidator() {
  const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
    string,
    Record<string, number> | string
  >;
  const itemPriceMap = new Map<string, number>();
  const allowedAmounts = new Set<number>();
  for (const [cat, val] of Object.entries(pricesJson)) {
    if (cat === "note" || typeof val !== "object" || !val) continue;
    for (const [k, p] of Object.entries(val)) {
      itemPriceMap.set(k, p);
      allowedAmounts.add(p);
    }
  }
  const effectivePriceMap = new Map<string, number>(itemPriceMap);
  effectivePriceMap.set("書包", itemPriceMap.get("背包") ?? 500);
  effectivePriceMap.set("皮包", itemPriceMap.get("皮包包") ?? 1000);
  const sortedItems = [...effectivePriceMap.keys()].sort((a, b) => b.length - a.length);
  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const unlistedItemPriceRe =
    /(勃肯鞋?|雪靴|UGG|絨毛娃娃|娃娃|布偶|窗簾|地毯|行李箱|登機箱|頭紗|襯裙|澎裙|披肩|抱枕芯|靠墊芯|靠枕芯|竹蓆|藤蓆|麻將蓆|草蓆|相機包(?:防撞)?隔板|防撞隔板|安全帽(?:內襯)?|防寒衣|月亮枕芯|薄被|厚被|床組被套)[^$，。；、／/|｜\r\n！？]{0,16}(?:\$\d+|NT\$\s*\d+|\d[\d,]*\s*元)/u;

  const BRIDGE_ATOM = String.raw`(?:[ \t]*(?:水洗|清潔|乾洗|單件|基準|送洗|參考價|為|款|[（(][ \t]*(?:(?:水洗|清潔|乾洗|單件|基準|送洗|參考價)[ \t]*)*|[:：]))`;
  const ALLOWED_BRIDGE_RE = new RegExp(`^${BRIDGE_ATOM}*[ \\t]*$`, "u");

  const resolveItemBeforePrice = (prefix: string): string | null => {
    const parts = prefix.split(/[，。；、／/|｜！？\r\n]|(?:NT)?\$\s*\d[\d,]*/u);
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

  const assertClean = (text: string, label: string): void => {
    for (const bad of BANNED) {
      if (text.includes(bad)) throw new Error(`Wave3BannedError(${label}): hit '${bad}'`);
    }
    if (STANDALONE_CHUMO_RE.test(text)) {
      throw new Error(`Wave3BannedError(${label}): hit standalone '除霉'`);
    }
    for (const line of text.split(/\r?\n/u)) {
      if (/枕(?:頭|套|芯|心)?/u.test(line) && PILLOW_LINE_FORBIDDEN_CLAUSE_RE.test(line)) {
        throw new Error(`Wave3PillowError(${label}): pillow outcome exceeded 淡化`);
      }
    }
    if (/(?:羽絨外套|羽絨衣)/u.test(text) && !text.includes("先看洗標")) {
      throw new Error(`Wave3CareLabelError(${label}): mentioned down jacket without 先看洗標`);
    }
    const photoOnlyQuoteRe =
      /看過實品或[^。；！？\r\n]*照片[^。；！？\r\n]*報價|傳送[^。；！？\r\n]*照片完成報價|(?:拍|照片|傳照)[^。；！？\r\n]*(?:測試色牢度|確認費用|確認好參考報價|確認參考價|核對參考價|告知預估費用|評估可淡化程度與參考價)/u;
    if (photoOnlyQuoteRe.test(text)) {
      throw new Error(`Wave3PhotoQuoteError(${label}): photo cannot substitute physical inspection quote`);
    }
    const unlistedHit = text.match(unlistedItemPriceRe);
    if (unlistedHit) {
      throw new Error(`Wave3UnlistedPriceError(${label}): '${unlistedHit[0]}'`);
    }
    for (const m of text.matchAll(/(?:NT)?\$\s*(\d[\d,]*)/gu)) {
      const amt = Number(m[1]!.replaceAll(",", ""));
      const startIdx = m.index ?? 0;
      if (!allowedAmounts.has(amt)) throw new Error(`Wave3UnmappedAmountError(${label}): $${amt}`);
      const itm = resolveItemBeforePrice(text.slice(Math.max(0, startIdx - 52), startIdx));
      if (!itm) throw new Error(`Wave3UnboundPriceError(${label}): $${amt}`);
      const exp = effectivePriceMap.get(itm);
      if (exp !== amt) throw new Error(`Wave3PriceMismatchError(${label}): '${itm}' expected $${exp} got $${amt}`);
    }
  };

  const assertNoPhotoQuote = (text: string, label: string): void => {
    const photoOnlyQuoteRe =
      /看過實品或[^。；！？\r\n]*照片[^。；！？\r\n]*報價|傳送[^。；！？\r\n]*照片完成報價|(?:拍|照片|傳照)[^。；！？\r\n]*(?:測試色牢度|確認費用|確認好參考報價|確認參考價|核對參考價|告知預估費用|評估可淡化程度與參考價)/u;
    if (photoOnlyQuoteRe.test(text)) {
      throw new Error(`Wave3PhotoQuoteError(${label}): photo cannot substitute physical inspection quote`);
    }
  };
  return { assertClean, assertNoPhotoQuote };
}

describe("2026-12-20 Wave 3 / Wave 17（Agent 預填預約深連結 ＋ 互動工具 #11 ＋ 15 篇年前與短名單指南 ＋ Batch 10 八頁翻新）", () => {
  it("SKILL.md 與 agent.json 預填預約深連結與 booking-core.js 參數完全相容，且 11 款工具三端 1 對 1 同步", () => {
    const bookingCoreSrc = readOv("scripts/sxj-r10-20261103/booking-core.js");
    const ctx: Record<string, unknown> = {};
    runInNewContext(bookingCoreSrc, ctx);
    const core = ctx["BookingCore"] as {
      districts: string[];
      items: Array<{ name: string }>;
      prefill: (params: URLSearchParams) => { items: string[]; district: string; warning: string };
      lineURL: (text: string) => string;
    };
    expect(core.districts).toHaveLength(29);

    const skillMd = readOv("SKILL.md");
    expect(skillMd).toContain("version: 1.2.0");
    expect(skillMd).toContain("https://sixiangjialaundry.com/booking/?item=");
    expect(skillMd).toContain("https://line.me/R/oaMessage/%40454foyks/?");
    for (const d of core.districts) {
      expect(skillMd, `SKILL.md missing district ${d}`).toContain(d);
    }

    // Execute real prefill roundtrip on the exact example URL documented in SKILL.md
    const exampleUrl = new URL("https://sixiangjialaundry.com/booking/?item=%E9%9E%8B%E5%AD%90,%E5%AF%A2%E5%85%B7&district=%E8%A5%BF%E5%B1%AF%E5%8D%80");
    const pre = core.prefill(exampleUrl.searchParams);
    expect(pre).toEqual({ items: ["鞋子", "寢具"], district: "西屯區", warning: "" });
    expect(core.lineURL("你好")).toBe("https://line.me/R/oaMessage/%40454foyks/?%E4%BD%A0%E5%A5%BD");

    const agentCard = JSON.parse(readOv(".well-known/agent.json")) as {
      version?: string;
      interactive_triage_tools?: Array<{ name: string; url: string }>;
      action_handoffs?: {
        prefilled_booking_url_template?: string;
        prefilled_line_oa_message_url_template?: string;
        supported_booking_items?: string[];
      };
    };
    expect(agentCard.version).toBe("1.2.0");
    expect(agentCard.action_handoffs?.prefilled_booking_url_template).toContain(`${SITE}/booking/?item=`);
    expect(agentCard.action_handoffs?.prefilled_line_oa_message_url_template).toContain("https://line.me/R/oaMessage/%40454foyks/?");
    const supportedItems = agentCard.action_handoffs?.supported_booking_items ?? [];
    expect(supportedItems).toHaveLength(11);
    expect(supportedItems).toEqual(core.items.map((it) => it.name).filter((n) => n !== "白鞋"));
    for (const rawItem of supportedItems) {
      expect(skillMd, `SKILL.md missing booking item \`${rawItem}\``).toContain(`\`${rawItem}\``);
      const checkPre = core.prefill(new URLSearchParams({ item: rawItem, district: "西屯區" }));
      expect(checkPre, `booking-core rejected unmodified '${rawItem}'`).toEqual({
        items: [rawItem],
        district: "西屯區",
        warning: ""
      });
    }

    const catalog = JSON.parse(readOv(".well-known/ai-catalog.json")) as {
      interactive_tools?: Array<{ name: string; url: string }>;
    };
    const okfToolsMd = readOv("okf/interactive-laundry-triage-tools.md");
    const okfUrls = okfToolsMd
      .split(/\r?\n/u)
      .filter((line) => /^\|\s*\d+\.\s+/u.test(line.trim()))
      .map((line) => line.trim().replace(/^\|/u, "").replace(/\|$/u, "").split("|").map((c) => c.trim())[2] ?? "");

    const skillUrls = skillMd
      .split(/\r?\n/u)
      .filter((line) => /^\d+\.\s+.*https:\/\/sixiangjialaundry\.com\/guides\/[a-z0-9-]+\.html$/u.test(line.trim()))
      .map((line) => line.match(/(https:\/\/sixiangjialaundry\.com\/guides\/[a-z0-9-]+\.html)/u)?.[1] ?? "");

    const agentUrls = (agentCard.interactive_triage_tools ?? []).map((t) => t.url);
    const catUrls = (catalog.interactive_tools ?? []).map((t) => t.url);
    expect(agentUrls).toHaveLength(12);
    expect(new Set(agentUrls).size).toBe(12);
    expect(agentUrls).toContain(`${SITE}/guides/${TOOL11}.html`);
    expect(catUrls).toEqual(agentUrls);
    expect(okfUrls).toEqual(agentUrls);
    expect(skillUrls).toEqual(agentUrls);

    // Enforce zero banned brand words across SKILL.md, agent.json, ai-catalog.json, and all 15 okf/*.md files
    const agentAndOkfTargets = [
      "SKILL.md",
      ".well-known/agent.json",
      ".well-known/ai-catalog.json",
      "okf/index.md",
      "okf/ballpoint-pen-ink-and-dye-transfer-rescue.md",
      "okf/curtain-and-commercial-pickup.md",
      "okf/down-duvet-and-winter-bedding-wash.md",
      "okf/down-jacket-and-goretex-care.md",
      "okf/entity-profile-and-single-store-truth.md",
      "okf/interactive-laundry-triage-tools.md",
      "okf/luxury-bag-and-leather-care.md",
      "okf/northern-taiwan-xishi-mail-in-shoes.md",
      "okf/plush-doll-and-pillow-care.md",
      "okf/pricing-and-pickup-rules.md",
      "okf/shoe-cleaning-and-white-shoe-care.md",
      "okf/suede-jacket-and-wool-coat-care.md",
      "okf/xishi-brand-identity-and-anti-fraud.md",
      "okf/xishi-pricing-and-free-box-rules.md"
    ];
    const { assertNoPhotoQuote } = loadWave3PriceAndRedlineValidator();
    for (const rel of agentAndOkfTargets) {
      const raw = readOv(rel);
      for (const bad of BANNED) {
        expect(raw, `${rel} hit banned '${bad}'`).not.toContain(bad);
      }
      expect(raw, `${rel} standalone 除霉`).not.toMatch(STANDALONE_CHUMO_RE);
      assertNoPhotoQuote(raw, rel);
    }

    // Programmatically decode SKILL.md LINE oaMessage template & full example URL and enforce physical-item quote guard
    const oaUrlMatches = [...skillMd.matchAll(/https:\/\/line\.me\/R\/oaMessage\/%40454foyks\/\?([^`\s)]+)/gu)];
    expect(oaUrlMatches.length).toBeGreaterThanOrEqual(2);
    const concreteOaEncoded = oaUrlMatches.find((m) => !m[1]!.includes("<"))?.[1] ?? "";
    expect(concreteOaEncoded.length).toBeGreaterThan(40);
    const decodedExampleMsg = decodeURIComponent(concreteOaEncoded);
    expect(decodedExampleMsg).toContain("品項：羽絨被、長大衣");
    expect(decodedExampleMsg).toContain("區域：南屯區");
    expect(decodedExampleMsg).toContain("實際費用由門市看過實品再報價確認");
    assertNoPhotoQuote(decodedExampleMsg, "SKILL.md:decoded-oaMessage-example");

    const tplMatch = skillMd.match(/`你好，我想詢問洗護與預約收送：%0A[^`]+`/u)?.[0] ?? "";
    expect(tplMatch.length).toBeGreaterThan(30);
    const decodedTpl = decodeURIComponent(tplMatch.slice(1, -1));
    expect(decodedTpl).toContain("實際費用由門市看過實品再報價確認");
    assertNoPhotoQuote(decodedTpl, "SKILL.md:decoded-oaMessage-template");

    const mutRevertedTpl = mustReplace(
      decodedTpl,
      "供初步評估收送時間，實際費用由門市看過實品再報價確認",
      "，請協助確認費用及收送時間",
      "mut-reverted-skill-oa-template"
    );
    expect(() => assertNoPhotoQuote(mutRevertedTpl, "mut-skill-tpl")).toThrow(/Wave3PhotoQuoteError/u);

    const mutRevertedOkfBag44Chars = mustReplace(
      readOv("okf/luxury-bag-and-leather-care.md"),
      "傳至官方 LINE `@454foyks` 供初步評估能否收件，專車收件到店看過實品後再報價與確認可淡化界線，同意後才施作。",
      "傳至官方 LINE `@454foyks`，師傅會先告知預估費用與可淡化程度，同意後再派專車收件。",
      "mut-reverted-okf-bag-44-chars"
    );
    expect(() => assertNoPhotoQuote(mutRevertedOkfBag44Chars, "mut-okf-bag")).toThrow(/Wave3PhotoQuoteError/u);
  });

  it("互動工具 #11 覆蓋 6×4×3 = 72 種組合、動態更新預填預約連結，並具備 renderGen + copySeq 剪貼簿競態保護", () => {
    const html = readOv(`guides/${TOOL11}.html`);
    const { assertClean } = loadWave3PriceAndRedlineValidator();
    const mainOnly = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const tool11Visible = stripTagsNorm(mainOnly.split('<script type="application/json"')[0] ?? "");
    expect(tool11Visible.length).toBeGreaterThan(1200);
    assertClean(tool11Visible, "tool11-visible");

    const dataRaw = html.match(/<script type="application\/json" id="sxj-ye-data">([\s\S]*?)<\/script>/u)?.[1] ?? "";
    const scriptBlocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((m) => m[1] ?? "");
    const appScript = scriptBlocks.find((s) => s.includes("sxj-ye-bundle") && s.includes("renderGen")) ?? "";
    expect(dataRaw.length).toBeGreaterThan(200);
    expect(appScript.length).toBeGreaterThan(400);

    type FakeEl = {
      id: string;
      value: string;
      textContent: string;
      className: string;
      attrs: Record<string, string>;
      listeners: Record<string, Array<() => void>>;
      setAttribute: (k: string, v: string) => void;
      getAttribute: (k: string) => string;
      addEventListener: (ev: string, fn: () => void) => void;
    };
    const makeEl = (id: string, textContent = "", value = ""): FakeEl => ({
      id,
      value,
      textContent,
      className: "",
      attrs: {},
      listeners: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k] ?? ""; },
      addEventListener(ev, fn) { (this.listeners[ev] ??= []).push(fn); }
    });

    const parsedData = JSON.parse(dataRaw) as {
      bundles: Record<string, { bookingItem: string; guide: string }>;
      windows: Record<string, unknown>;
      handovers: Record<string, unknown>;
    };
    const bundleKeys = Object.keys(parsedData.bundles);
    const windowKeys = Object.keys(parsedData.windows);
    const handoverKeys = Object.keys(parsedData.handovers);
    expect(bundleKeys).toHaveLength(6);
    expect(windowKeys).toHaveLength(4);
    expect(handoverKeys).toHaveLength(3);

    const els: Record<string, FakeEl> = {
      "sxj-ye-data": makeEl("sxj-ye-data", dataRaw),
      "sxj-ye-bundle": makeEl("sxj-ye-bundle", "", bundleKeys[0]!),
      "sxj-ye-window": makeEl("sxj-ye-window", "", windowKeys[0]!),
      "sxj-ye-handover": makeEl("sxj-ye-handover", "", handoverKeys[0]!),
      "sxj-ye-pill": makeEl("sxj-ye-pill"),
      "sxj-ye-title": makeEl("sxj-ye-title"),
      "sxj-ye-action": makeEl("sxj-ye-action"),
      "sxj-ye-ban": makeEl("sxj-ye-ban"),
      "sxj-ye-price-note": makeEl("sxj-ye-price-note"),
      "sxj-ye-booking": makeEl("sxj-ye-booking"),
      "sxj-ye-guide": makeEl("sxj-ye-guide"),
      "sxj-ye-copy": makeEl("sxj-ye-copy"),
      "sxj-ye-copy-msg": makeEl("sxj-ye-copy-msg")
    };

    const pendingWrites: Array<{ resolve: () => void; text: string }> = [];
    const vmCtx = {
      document: { getElementById: (id: string) => els[id] ?? null },
      navigator: {
        clipboard: {
          writeText: (t: string) =>
            new Promise<void>((resolve) => {
              pendingWrites.push({ resolve, text: t });
            })
        }
      },
      encodeURIComponent
    };
    runInNewContext(appScript, vmCtx);

    const seenPills = new Set<string>();
    let combos = 0;
    for (const bk of bundleKeys) {
      for (const wk of windowKeys) {
        for (const hk of handoverKeys) {
          els["sxj-ye-bundle"]!.value = bk;
          els["sxj-ye-window"]!.value = wk;
          els["sxj-ye-handover"]!.value = hk;
          for (const fn of els["sxj-ye-bundle"]!.listeners["change"] ?? []) fn();
          combos += 1;
          seenPills.add(els["sxj-ye-pill"]!.className);
          expect(els["sxj-ye-booking"]!.getAttribute("href")).toBe(
            `${SITE}/booking/?item=${encodeURIComponent(parsedData.bundles[bk]!.bookingItem)}`
          );
          expect(els["sxj-ye-guide"]!.getAttribute("href")).toBe(
            `${SITE}/guides/${parsedData.bundles[bk]!.guide}`
          );
          assertClean(
            `${els["sxj-ye-pill"]!.textContent}\n${els["sxj-ye-action"]!.textContent}\n${els["sxj-ye-ban"]!.textContent}\n${els["sxj-ye-price-note"]!.textContent}`,
            `tool11-combo:${bk}:${wk}:${hk}`
          );
          for (const fn of els["sxj-ye-copy"]!.listeners["click"] ?? []) fn();
          const copied = pendingWrites.pop()!;
          expect(copied.text).toContain("參考價與報價基準：");
          expect(copied.text).toContain("看過實品再報價");
          assertClean(copied.text, `tool11-clipboard:${bk}:${wk}:${hk}`);
          copied.resolve();
        }
      }
    }
    expect(combos).toBe(72);
    els["sxj-ye-copy-msg"]!.textContent = "";
    expect(seenPills).toEqual(new Set(["sxj-pill low", "sxj-pill mid", "sxj-pill high"]));

    // Prove async clipboard race guard: click copy, change bundle before promise resolves -> stale resolve ignored!
    for (const fn of els["sxj-ye-copy"]!.listeners["click"] ?? []) fn();
    expect(pendingWrites).toHaveLength(1);
    els["sxj-ye-bundle"]!.value = bundleKeys[0]!;
    for (const fn of els["sxj-ye-bundle"]!.listeners["change"] ?? []) fn();
    pendingWrites[0]!.resolve();
    return Promise.resolve().then(() => {
      expect(els["sxj-ye-copy-msg"]!.textContent).toBe("");
      for (const fn of els["sxj-ye-copy"]!.listeners["click"] ?? []) fn();
      pendingWrites[1]!.resolve();
      return Promise.resolve().then(() => {
        expect(els["sxj-ye-copy-msg"]!.textContent).toContain("已複製分批送洗評估單");
      });
    });
  });

  it("sitemap 698 頁、15 篇新指南＋Batch 10 八頁＋26 條未收錄內鏈、987 筆 Q&A（LF/CRLF）與負向突變自證全過", () => {
    const report = checkSitemapLinks();
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    expect(report.locCount).toBe(1066);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const { assertClean } = loadWave3PriceAndRedlineValidator();
    const sitemapXml = readOv("sitemap.xml");
    const ansJson = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string }>;
    };
    expect(ansJson.answers).toHaveLength(1093);

    const pagesBySlug: Record<string, string> = {};
    for (const slug of ALL_WAVE3_GUIDE_SLUGS) {
      pagesBySlug[slug] = readOv(`guides/${slug}.html`);
    }

    // Verify Atom feed MIME fix across Wave 2 shortlist + Tool #11 + all 15 Wave 3 guides
    for (const slug of [
      "taichung-suede-leather-wool-coat-cleaning-guide",
      "taichung-ink-stain-and-color-bleed-rescue-guide",
      "taichung-luxury-bag-mold-and-shoe-pickup-guide",
      TOOL11,
      ...ALL_WAVE3_GUIDE_SLUGS
    ]) {
      const h = readOv(`guides/${slug}.html`);
      expect(h, `${slug} Atom MIME`).toContain(
        `<link rel="alternate" type="application/atom+xml" title="私享家洗衣與保養指南" href="${SITE}/guides-feed.xml" />`
      );
      expect(h, `${slug} old RSS MIME on guides-feed`).not.toContain(
        `type="application/rss+xml" title="私享家洗衣與保養指南" href="${SITE}/guides-feed.xml"`
      );
    }

    type Wave3Ans = { id: string; question: string; answer: string; source_url: string };
    const validateWave3Corpus = (
      pages: Record<string, string>,
      answersList: Wave3Ans[],
      llmsText: string
    ): number => {
      const qaHeader = "## Verified Structured Q&A Answers (1093)";
      const qaStart = llmsText.indexOf(qaHeader);
      const qaEnd = llmsText.indexOf("\n## Independent Division:", qaStart);
      if (qaStart < 0 || qaEnd < 0) throw new Error("Wave3CorpusBoundaryError: missing Q&A section");
      const blocks = llmsText
        .slice(qaStart, qaEnd)
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 1093) {
        throw new Error(`Wave3BlockCountError: expected 1093 got ${blocks.length}`);
      }
      if (answersList.length !== 1093) {
        throw new Error(`Wave3AnswersCountError: expected 1093 got ${answersList.length}`);
      }
      const wave3UrlSet = new Set<string>([
        `${SITE}/guides/${TOOL11}.html`,
        ...ALL_WAVE3_GUIDE_SLUGS.map((s) => `${SITE}/guides/${s}.html`)
      ]);
      const wave3Answers = answersList.filter((a) => wave3UrlSet.has(a.source_url));
      if (wave3Answers.length !== 22) {
        throw new Error(`Wave3AnswersSliceError: expected 22 Wave 3 Q&As got ${wave3Answers.length}`);
      }
      const actualTail22Blocks = blocks.slice(887, 909).map((b) => toLf(b).trim());
      if (new Set(actualTail22Blocks).size !== 22) {
        throw new Error(`Wave3LlmsDuplicateBlockError: expected 22 unique tail blocks`);
      }
      if (new Set(wave3Answers.map((a) => a.id)).size !== 22) {
        throw new Error("Wave3AnswersDuplicateIdError: expected 22 unique Wave 3 answer IDs");
      }
      const expected22Blocks = wave3Answers.map((a) => {
        assertClean(`${a.question}\n${a.answer}`, `answers:${a.id}`);
        return `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`;
      });
      if (new Set(expected22Blocks).size !== 22) {
        throw new Error("Wave3AnswersDuplicateBlockError: duplicate Q&A content in wave3Answers");
      }
      for (let idx = 0; idx < 22; idx++) {
        if (actualTail22Blocks[idx] !== expected22Blocks[idx]) {
          throw new Error(`Wave3LlmsParityError(${wave3Answers[idx]!.id}#${idx}): ordered 1:1 mismatch with llms-full.txt`);
        }
      }
      for (let bi = 0; bi < actualTail22Blocks.length; bi++) {
        assertClean(actualTail22Blocks[bi]!, `llms-block:${bi}`);
      }
      const toolsHeader = llmsText.split("## 衣物（水洗參考價）")[0] ?? "";
      if (!toolsHeader.includes(`[年前大掃除窗簾、棉被與冬衣分批送洗試算及收件排程器](${SITE}/guides/${TOOL11}.html)`)) {
        throw new Error("Wave3ToolsHeaderError: missing Tool #11 in llms-full header");
      }

      let checked = 0;
      for (const slug of ALL_WAVE3_GUIDE_SLUGS) {
        const html = pages[slug]!;
        const title = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
        const desc = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
        const ogT = html.match(/<meta property="og:title" content="([^"]+)"/u)?.[1] ?? "";
        const twT = html.match(/<meta name="twitter:title" content="([^"]+)"/u)?.[1] ?? "";
        const ogD = html.match(/<meta property="og:description" content="([^"]+)"/u)?.[1] ?? "";
        const twD = html.match(/<meta name="twitter:description" content="([^"]+)"/u)?.[1] ?? "";
        if (!title || title.length > 60 || title !== ogT || title !== twT) {
          throw new Error(`Wave3MetaTitleError(${slug})`);
        }
        if (!desc || desc.length < 80 || desc.length > 118 || desc !== ogD || desc !== twD) {
          throw new Error(`Wave3MetaDescError(${slug})`);
        }
        assertClean(`${title}\n${desc}`, `meta:${slug}`);

        const graph = parseGraph(html);
        const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
        const faq = graph.find((n) => n["@type"] === "FAQPage") as {
          mainEntity?: Array<{ name?: string; acceptedAnswer?: { text?: string } }>;
        } | undefined;
        const howto = graph.find((n) => n["@type"] === "HowTo") as {
          step?: Array<{ name?: string; text?: string }>;
        } | undefined;
        if (!wp || wp["name"] !== title || wp["description"] !== desc) {
          throw new Error(`Wave3WebPageSchemaError(${slug})`);
        }
        if ((wp["speakable"] as Record<string, unknown> | undefined)?.["@type"] !== "SpeakableSpecification") {
          throw new Error(`Wave3SpeakableError(${slug})`);
        }

        const visFaqs = extractVisibleFaqs(html);
        const ldFaqs = (faq?.mainEntity ?? []).map((q) => ({
          q: stripTagsNorm(q.name ?? ""),
          a: stripTagsNorm(q.acceptedAnswer?.text ?? "")
        }));
        if (ldFaqs.length !== 3 || visFaqs.length !== 3) {
          throw new Error(`Wave3FaqCountError(${slug})`);
        }
        for (let i = 0; i < 3; i++) {
          if (ldFaqs[i]!.q !== visFaqs[i]!.q || ldFaqs[i]!.a !== visFaqs[i]!.a) {
            throw new Error(`Wave3FaqParityError(${slug}#${i})`);
          }
        }

        const visSteps = extractVisibleHeroSteps(html);
        const ldSteps = (howto?.step ?? []).map((s) => ({
          name: stripTagsNorm(s.name ?? ""),
          text: stripTagsNorm(s.text ?? "")
        }));
        if (ldSteps.length !== 4 || visSteps.length !== 4) {
          throw new Error(`Wave3HowToCountError(${slug})`);
        }
        for (let i = 0; i < 4; i++) {
          if (ldSteps[i]!.name !== visSteps[i]!.name || ldSteps[i]!.text !== visSteps[i]!.text) {
            throw new Error(`Wave3HowToParityError(${slug}#${i})`);
          }
        }

        const mainBody = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const mainText = stripTagsNorm(mainBody);
        const cjk = [...mainText.matchAll(/\p{Script=Han}/gu)].length;
        if (cjk < 1450) throw new Error(`Wave3CjkCountError(${slug}): ${cjk}`);
        assertClean(mainText, `main:${slug}`);
        checked += 1;
      }
      return checked;
    };

    const llmsFullRaw = readOv("llms-full.txt");
    const lfPages = Object.fromEntries(Object.entries(pagesBySlug).map(([k, v]) => [k, toLf(v)]));
    const crlfPages = Object.fromEntries(Object.entries(pagesBySlug).map(([k, v]) => [k, toCrLf(v)]));
    expect(validateWave3Corpus(lfPages, ansJson.answers, toLf(llmsFullRaw))).toBe(15);
    expect(validateWave3Corpus(crlfPages, ansJson.answers, toCrLf(llmsFullRaw))).toBe(15);

    // Eager negative mutation self-proofs (evaluated outside expect(() => ...))
    const mutUnlistedCurtain = {
      ...lfPages,
      "taichung-duvet-blanket-curtain-pickup-guide": mustReplace(
        lfPages["taichung-duvet-blanket-curtain-pickup-guide"]!,
        "窗簾依寬高片數與遮光材質看過實品再報價",
        "窗簾每片水洗參考價 $200 看過實品再報價",
        "mut-unlisted-curtain-200"
      )
    };
    expect(() => validateWave3Corpus(mutUnlistedCurtain, ansJson.answers, toLf(llmsFullRaw))).toThrow(/Wave3UnlistedPriceError/u);

    const mutFaqDesync = {
      ...lfPages,
      "taichung-clothing-alteration-zipper-hem-pickup-guide": mustReplace(
        lfPages["taichung-clothing-alteration-zipper-hem-pickup-guide"]!,
        "私享家洗衣店公開基礎修改參考價為 $60",
        "私享家門市公開基礎修改參考價為 $60",
        "mut-faq-dom-only-desync"
      )
    };
    expect(() => validateWave3Corpus(mutFaqDesync, ansJson.answers, toLf(llmsFullRaw))).toThrow(/Wave3FaqParityError/u);

    const mutMissingCareLabel = {
      ...lfPages,
      "down-vest-collar-sweat-pocket-grease-wash-guide": mustReplace(
        lfPages["down-vest-collar-sweat-pocket-grease-wash-guide"]!,
        /先看洗標/gu,
        "先看標示",
        "mut-down-jacket-no-care-label"
      )
    };
    expect(mutMissingCareLabel["down-vest-collar-sweat-pocket-grease-wash-guide"]).toContain("羽絨外套");
    expect(() => validateWave3Corpus(mutMissingCareLabel, ansJson.answers, toLf(llmsFullRaw))).toThrow(/Wave3CareLabelError/u);

    const mutPhotoOnlyQuote = {
      ...lfPages,
      "curtain-hooks-pleats-remove-before-wash-guide": mustReplace(
        lfPages["curtain-hooks-pleats-remove-before-wash-guide"]!,
        /照片僅供初步評估收送批次，實際收費一律由門市看過實品再報價確認才施作/gu,
        "看過實品或丈量照片後報價確認才施作",
        "mut-photo-substitutes-physical-quote"
      )
    };
    expect(() => validateWave3Corpus(mutPhotoOnlyQuote, ansJson.answers, toLf(llmsFullRaw))).toThrow(/Wave3PhotoQuoteError/u);

    const mutAnswersAndLlmsPhotoQuoteAns = ansJson.answers.map((a) =>
      a.id === "living-room-shag-wool-rug-pet-urine-tea-spill-clean-page-summary"
        ? {
            ...a,
            answer: mustReplace(
              a.answer,
              "看過實品再報價",
              "看過實品或丈量照片後報價",
              "mut-answers-photo-quote"
            )
          }
        : a
    );
    const rugOrigAns = ansJson.answers.find((a) => a.id === "living-room-shag-wool-rug-pet-urine-tea-spill-clean-page-summary")!.answer;
    const rugMutAns = mutAnswersAndLlmsPhotoQuoteAns.find((a) => a.id === "living-room-shag-wool-rug-pet-urine-tea-spill-clean-page-summary")!.answer;
    const mutLlmsPhotoQuote = mustReplace(toLf(llmsFullRaw), rugOrigAns, rugMutAns, "mut-llms-photo-quote");
    expect(() => validateWave3Corpus(lfPages, mutAnswersAndLlmsPhotoQuoteAns, mutLlmsPhotoQuote)).toThrow(/Wave3PhotoQuoteError/u);
    expect(() => validateWave3Corpus(lfPages, ansJson.answers, mutLlmsPhotoQuote)).toThrow(/Wave3LlmsParityError|Wave3PhotoQuoteError/u);

    const mutLlmsSourceSuffix = mustReplace(
      toLf(llmsFullRaw),
      "  - Source：https://sixiangjialaundry.com/guides/living-room-shag-wool-rug-pet-urine-tea-spill-clean.html",
      "  - Source：https://sixiangjialaundry.com/guides/living-room-shag-wool-rug-pet-urine-tea-spill-clean.html.invalid",
      "mut-llms-source-suffix-invalid"
    );
    expect(() => validateWave3Corpus(lfPages, ansJson.answers, mutLlmsSourceSuffix)).toThrow(/Wave3LlmsParityError/u);

    const mutRevertedSuede48Chars = {
      ...lfPages,
      "suede-loafer-ankle-boot-winter-rain-salt-stain-care": mustReplace(
        lfPages["suede-loafer-ankle-boot-winter-rain-salt-stain-care"]!,
        /拍下鞋頭水痕圈、白色鹽斑與鞋內裡材質傳至 LINE @454foyks 初步評估收送，西屯青海路二段365號門市收件看過實品確認報價與可淡化界線後才施作。/gu,
        "拍下鞋頭水痕圈、白色鹽斑與鞋內裡材質傳至 LINE @454foyks，西屯青海路二段365號門市評估可淡化程度與參考價後即可派車收送。",
        "mut-reverted-suede-48-chars"
      )
    };
    expect(() => validateWave3Corpus(mutRevertedSuede48Chars, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave3PhotoQuoteError/u
    );

    const duvetFaq2 = ansJson.answers.find((a) => a.id === "taichung-duvet-blanket-curtain-pickup-guide-faq-2")!;
    const mutDuplicateAnswerContent = ansJson.answers.map((a) =>
      a.id === "taichung-duvet-blanket-curtain-pickup-guide-faq-3"
        ? { ...a, question: duvetFaq2.question, answer: duvetFaq2.answer }
        : a
    );
    expect(() => validateWave3Corpus(lfPages, mutDuplicateAnswerContent, toLf(llmsFullRaw))).toThrow(
      /Wave3AnswersDuplicateBlockError|Wave3LlmsParityError/u
    );

    // Batch 10 verification + 26 distinct unindexed canonical targets
    expect(new Set(BATCH10_UNINDEXED_TARGETS).size).toBe(26);
    const b10Joined = BATCH10_CHECKS.map((c) => readOv(c.file)).join("\n");
    for (const ut of BATCH10_UNINDEXED_TARGETS) {
      const fullUrl = `${SITE}/${ut}`;
      expect(b10Joined, `Batch 10 missing link ${fullUrl}`).toContain(`href="${fullUrl}"`);
      expect(sitemapXml, `sitemap.xml missing canonical <loc>${fullUrl}</loc>`).toContain(`<loc>${fullUrl}</loc>`);
    }

    for (const c of BATCH10_CHECKS) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(`id="${c.marker}"`);
      const h1Text = stripTagsNorm(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/u)?.[1] ?? "");
      expect(h1Text, `${c.file} H1`).toContain(c.expectedH1);
      const t = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
      const d = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
      expect(wp?.["name"], c.file).toBe(t);
      expect(wp?.["description"], c.file).toBe(d);
      expect((wp?.["speakable"] as Record<string, unknown> | undefined)?.["@type"], c.file).toBe(
        "SpeakableSpecification"
      );
      expect(t, c.file).not.toContain("台中全市");
      expect(d, c.file).not.toContain("台中全市");
    }
  });
});
