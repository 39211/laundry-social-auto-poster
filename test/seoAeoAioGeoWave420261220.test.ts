import { existsSync, readFileSync, statSync } from "node:fs";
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
const TOOL12 = "taichung-laundry-shoe-bag-bedding-price-estimator";
const PDF_HANDBOOK_REL = "guides/taichung-laundry-fabric-care-and-pricing-handbook-2026.pdf";
const PDF_HANDBOOK_URL = `${SITE}/${PDF_HANDBOOK_REL}`;

const WAVE4_SHORTLIST_SLUGS = [
  "taichung-curtain-carpet-rug-cleaning-pickup-guide",
  "taichung-down-jacket-goretex-winter-coat-pickup-guide",
  "taichung-baby-stroller-car-seat-plush-doll-cleaning-guide",
  "taichung-commercial-clinic-salon-bnb-laundry-pickup-guide"
] as const;

const WAVE4_GEO_AND_LOCAL_SLUGS = [
  "dajia-waipu-daan-coastal-laundry-pickup-guide",
  "dongshi-shigang-xinshe-heping-mountain-laundry-pickup-guide",
  "west-district-qinmei-gongyi-shoe-coat-concierge-pickup-guide",
  "xitun-qiqi-municipal-suit-gown-luxury-bag-concierge-pickup",
  "fleece-raschel-blanket-tumble-dry-machine-wash-guide",
  "wool-duvet-tumble-dry-sun-airing-shrink-risk-guide",
  "leather-jacket-mold-cleaning-price-and-taichung-pickup",
  "everyday-laundry-vs-dry-clean-what-to-send-price-guide",
  "cork-footbed-sandal-suede-clog-rain-mold-care-guide",
  "baby-car-seat-cover-stroller-canopy-vomit-milk-wash-guide",
  "plush-jumbo-doll-claw-machine-pillow-cotton-clump-wash"
] as const;

const ALL_WAVE4_GUIDE_SLUGS = [...WAVE4_SHORTLIST_SLUGS, ...WAVE4_GEO_AND_LOCAL_SLUGS] as const;

const BATCH11_CHECKS = [
  { file: "guides/cloth-shoe-washing-guide.html", marker: "cloth-shoe-canvas-triage-matrix" },
  { file: "guides/wool-duvet-accidentally-washed.html", marker: "wool-duvet-wet-rescue-triage-matrix" },
  { file: "guides/trench-coat-tumble-dry-limit.html", marker: "trench-coat-buckle-dry-triage-matrix" },
  { file: "guides/what-is-wool-felting.html", marker: "wool-felting-vs-cotton-shrink-matrix" },
  { file: "guides/genuine-leather-bag-wash-limit.html", marker: "genuine-leather-bag-care-matrix" },
  { file: "guides/leather-jacket-wash-or-not.html", marker: "leather-vs-pu-jacket-triage-matrix" },
  { file: "guides/pants-tumble-dry-shrink.html", marker: "pants-shrink-fabric-triage-matrix" },
  { file: "guides/wool-cotton-quilt-washing.html", marker: "wool-cotton-blend-quilt-triage-matrix" }
] as const;

const BATCH11_INLINK_TARGETS = [
  "guides/canvas-espadrilles-jute-rope-sole-water-swell-clean.html",
  "guides/chelsea-boots-elastic-gore-side-panel-loose-clean.html",
  "guides/snow-boot-mold-cleaning.html",
  "guides/duvet-insert-name-separate-from-cover.html",
  "guides/electric-heated-blanket-controller-detach-wash.html",
  "guides/mattress-topper-futon-sweat-stain-spot-clean.html",
  "guides/coat-fade-shoulder-sun-vs-dye-transfer.html",
  "guides/iron-temperature-by-care-label-dots.html",
  "guides/ironing-turnaround-two-days.html",
  "guides/cashmere-pilling-is-not-felting.html",
  "guides/cashmere-merino-turtleneck-neck-makeup-pilling-care.html",
  "guides/faux-fur-hood-trim-matted-clump-fluff-fix.html",
  "guides/canvas-bag-mold-cleaning.html",
  "guides/clear-pvc-tpu-stadium-jelly-bag-yellow-fog-sticky-clean.html",
  "guides/camera-bag-padded-divider-diaper-backpack-milk-spill-clean.html",
  "guides/leather-gloves-winter-rain-stiff-mold-care-guide.html",
  "guides/leather-skirt-pants-home-washer.html",
  "guides/boot-coating-peel.html",
  "guides/cycling-bib-shorts-chamois-pad-jersey-sweat-wash.html",
  "guides/kendo-judo-martial-arts-gi-indigo-dye-sweat-wash.html",
  "guides/uniform-cleaning-price.html",
  "guides/bamboo-summer-sleeping-mat-rattan-mat-mold-wipe-care.html",
  "guides/front-load-rubber-gasket-mold-odor-wipe-guide.html",
  "guides/uniform-mold-cleaning.html"
] as const;

const BANNED = [
  "保證", "不保證", "全新", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎",
  "防水", "賠", "退單", "不下水", "如新", "像新的", "像新的一樣", "陰乾", "本店實拍",
  "白鞋", "小白鞋", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補",
  "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新",
  "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白",
  "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "潤髮", "潤絲", "39211.github.io", "符合CNS", "符合 CNS"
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

const PHOTO_ONLY_QUOTE_RE =
  /看過實品或[^。；！？\r\n]*照片[^。；！？\r\n]*報價|傳送[^。；！？\r\n]*照片完成報價|(?:拍|照片|傳照)[^。；！？\r\n]*(?:測試色牢度|確認費用|確認好參考報價|確認參考價|核對參考價|告知預估費用|評估可淡化程度與參考價)/u;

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
      throw new Error(`Wave4FaqDomError: expected 1 <h3>, got ${h3s.length}`);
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
      throw new Error(`Wave4HowToDomError: expected 1 <h3>, got ${h3s.length}`);
    }
    const name = stripTagsNorm(h3s[0]![1] ?? "");
    const text = stripTagsNorm(withoutEyebrow.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/u, ""));
    steps.push({ name, text });
  }
  return steps;
}

function loadWave4Validator() {
  const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
    string,
    Record<string, number> | string
  >;
  const effectivePriceMap = new Map<string, number>();
  const allowedAmounts = new Set<number>();
  for (const [cat, val] of Object.entries(pricesJson)) {
    if (cat === "note" || typeof val !== "object" || !val) continue;
    for (const [k, p] of Object.entries(val)) {
      effectivePriceMap.set(k, p);
      allowedAmounts.add(p);
    }
  }
  effectivePriceMap.set("書包", effectivePriceMap.get("背包") ?? 500);
  effectivePriceMap.set("皮包", effectivePriceMap.get("皮包包") ?? 1000);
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

  const assertClean = (text: string, label: string, options?: { allowRawSubtotal?: boolean }): void => {
    for (const bad of BANNED) {
      if (text.includes(bad)) throw new Error(`Wave4BannedError(${label}): hit '${bad}'`);
    }
    if (STANDALONE_CHUMO_RE.test(text)) {
      throw new Error(`Wave4BannedError(${label}): hit standalone '除霉'`);
    }
    for (const line of text.split(/\r?\n/u)) {
      if (/枕(?:頭|套|芯|心)?/u.test(line) && PILLOW_LINE_FORBIDDEN_CLAUSE_RE.test(line)) {
        throw new Error(`Wave4PillowError(${label}): pillow outcome exceeded 淡化`);
      }
    }
    if (/(?:羽絨外套|羽絨衣)/u.test(text) && !text.includes("先看洗標")) {
      throw new Error(`Wave4CareLabelError(${label}): mentioned down jacket without 先看洗標`);
    }
    if (PHOTO_ONLY_QUOTE_RE.test(text)) {
      throw new Error(`Wave4PhotoQuoteError(${label}): photo cannot substitute physical inspection quote`);
    }
    const unlistedHit = text.match(unlistedItemPriceRe);
    if (unlistedHit) {
      throw new Error(`Wave4UnlistedPriceError(${label}): '${unlistedHit[0]}'`);
    }
    if (!options?.allowRawSubtotal) {
      for (const m of text.matchAll(/(?:NT)?\$\s*(\d[\d,]*)/gu)) {
        const amt = Number(m[1]!.replaceAll(",", ""));
        const startIdx = m.index ?? 0;
        if (!allowedAmounts.has(amt)) throw new Error(`Wave4UnmappedAmountError(${label}): $${amt}`);
        const itm = resolveItemBeforePrice(text.slice(Math.max(0, startIdx - 52), startIdx));
        if (!itm) throw new Error(`Wave4UnboundPriceError(${label}): $${amt}`);
        const exp = effectivePriceMap.get(itm);
        if (exp !== amt) throw new Error(`Wave4PriceMismatchError(${label}): '${itm}' expected $${exp} got $${amt}`);
      }
    }
  };

  return { assertClean };
}

describe("2026-12-20 Wave 4 / Wave 18（GEO PDF 技術白皮書 ＋ 互動工具 #12 多品項試算器 ＋ 15 篇短名單與全 29 區指南 ＋ Batch 11 八頁短標題翻新）", () => {
  it("GEO 機器可讀端點升至 v1.2.0、12 款工具四端同步、公開 PDF 白皮書實檔到位，且 Astra R5 兩項低風險跟進已修正", () => {
    const pdfFull = join(repoRootFromHere(), "seo-overrides", PDF_HANDBOOK_REL);
    expect(existsSync(pdfFull)).toBe(true);
    const pdfBuf = readFileSync(pdfFull);
    expect(pdfBuf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(statSync(pdfFull).size).toBeGreaterThan(100_000);

    // Astra R5 follow-up #1 & #2 verification
    expect(readOv("guides/year-end-curtain-bedding-coat-batch-pickup-calculator.html")).toContain(
      "距除夕或預計穿用日僅剩 5～9 天"
    );
    expect(readOv("hubs/shoe-care.html")).toContain("<h2>冬季麂皮鞋靴淋雨水痕與鹽斑洗護指南</h2>");
    expect(readOv("hubs/shoe-care.html")).not.toContain("<h2>錯峰送洗排程、正式服裝與修改拉鍊實務指南</h2>");

    const skillMd = readOv("SKILL.md");
    expect(skillMd).toContain("version: 1.2.0");
    expect(skillMd).toContain("1073+ 題真實洗護問答庫");
    expect(skillMd.split(PDF_HANDBOOK_URL).length - 1).toBe(1);
    expect(skillMd.split("care-label-text-cheatsheet.pdf").length - 1).toBe(1);
    expect(skillMd).toContain(`${SITE}/guides/${TOOL12}.html`);

    const agentCard = JSON.parse(readOv(".well-known/agent.json")) as {
      version?: string;
      defaultOutputModes?: string[];
      supportedInterfaces?: Array<{ protocol: string; url: string; contentType: string }>;
      knowledge_interfaces?: Record<string, string>;
      interactive_triage_tools?: Array<{ name: string; url: string }>;
      skills?: Array<{ id: string; description: string }>;
    };
    expect(agentCard.version).toBe("1.2.0");
    expect(agentCard.defaultOutputModes).toContain("application/pdf");
    expect(agentCard.knowledge_interfaces?.["fabric_care_and_pricing_handbook_pdf"]).toBe(PDF_HANDBOOK_URL);
    expect(agentCard.supportedInterfaces?.some((i) => i.url === PDF_HANDBOOK_URL && i.contentType === "application/pdf")).toBe(true);
    expect(agentCard.skills?.find((s) => s.id === "pricing-and-free-pickup-lookup")?.description).toContain("110 項官方水洗參考價");

    const catalog = JSON.parse(readOv(".well-known/ai-catalog.json")) as {
      discovery_resources: Record<string, string>;
      interactive_tools?: Array<{ name: string; url: string }>;
      buyer_shortlist_guides?: string[];
    };
    expect(catalog.discovery_resources["fabric_care_pricing_handbook_pdf"]).toBe(PDF_HANDBOOK_URL);
    expect(catalog.buyer_shortlist_guides).toHaveLength(10);
    expect(new Set(catalog.buyer_shortlist_guides).size).toBe(10);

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
    expect(agentUrls[11]).toBe(`${SITE}/guides/${TOOL12}.html`);
    expect(catUrls).toEqual(agentUrls);
    expect(okfUrls).toEqual(agentUrls);
    expect(skillUrls).toEqual(agentUrls);

    const llmsLite = readOv("llms-lite.txt");
    expect(llmsLite).toContain("Answers JSON (987+ Q&A)");
    expect(llmsLite).not.toContain("852 Q&A");
    expect(llmsLite).toContain(PDF_HANDBOOK_URL);
    for (const u of agentUrls) {
      expect(llmsLite, `llms-lite missing tool ${u}`).toContain(u);
    }
    for (const su of catalog.buyer_shortlist_guides ?? []) {
      expect(llmsLite, `llms-lite missing shortlist ${su}`).toContain(su);
    }

    const pricingMd = readOv("pricing.md");
    expect(pricingMd).toContain("更新日期：2026-12-20");
    expect(pricingMd).toContain(PDF_HANDBOOK_URL);
    expect(pricingMd).toContain(`${SITE}/guides/${TOOL12}.html`);
    expect(pricingMd).not.toContain("除霉");

    const robots = readOv("robots.txt");
    expect(robots).toContain(`# handbook-pdf: ${PDF_HANDBOOK_URL}`);
    expect(robots).toContain("User-agent: DuckAssistBot");
    expect(readOv("index.html")).toContain(`/guides/taichung-laundry-fabric-care-and-pricing-handbook-2026.pdf`);
    expect(readOv("knowledge/index.html")).toContain(PDF_HANDBOOK_URL);
  });

  it("互動工具 #12 覆蓋 12×7×29 = 2,436 種精確組合、獨立核對 data/prices.json 算術與全 29 行政區預填，且具備 renderGen + copySeq 競態保護", async () => {
    const bookingCoreSrc = readOv("scripts/sxj-r10-20261103/booking-core.js");
    const coreCtx: Record<string, unknown> = {};
    runInNewContext(bookingCoreSrc, coreCtx);
    const core = coreCtx["BookingCore"] as {
      districts: string[];
      items: Array<{ name: string }>;
      prefill: (params: URLSearchParams) => { items: string[]; district: string; warning: string };
    };

    const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
      string,
      Record<string, number> | string
    >;
    const flatPrices = new Map<string, number>();
    for (const [cat, val] of Object.entries(pricesJson)) {
      if (cat === "note" || typeof val !== "object" || !val) continue;
      for (const [k, p] of Object.entries(val)) flatPrices.set(k, p);
    }
    expect(flatPrices.size).toBe(110);

    const html = readOv(`guides/${TOOL12}.html`);
    const { assertClean } = loadWave4Validator();
    const mainOnly = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
    const visibleMain = stripTagsNorm(mainOnly.split('<script type="application/json"')[0] ?? "");
    expect(visibleMain.length).toBeGreaterThan(1300);
    assertClean(visibleMain, "tool12-visible");

    // 1-to-1 FAQPage JSON-LD <-> visible data-aeo-faq parity on Tool #12
    const t12Graph = parseGraph(html);
    const t12FaqNode = t12Graph.find((n) => n["@type"] === "FAQPage") as {
      mainEntity?: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    const t12VisFaqs = extractVisibleFaqs(html);
    expect(t12VisFaqs).toHaveLength(4);
    expect(
      (t12FaqNode.mainEntity ?? []).map((q) => ({ q: q.name, a: q.acceptedAnswer.text }))
    ).toEqual(t12VisFaqs);

    const dataRaw = html.match(/<script type="application\/json" id="sxj-pe-data">([\s\S]*?)<\/script>/u)?.[1] ?? "";
    const scriptBlocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((m) => m[1] ?? "");
    const appScript = scriptBlocks.find((s) => s.includes("sxj-pe-primary") && s.includes("renderGen")) ?? "";
    expect(dataRaw.length).toBeGreaterThan(800);
    expect(appScript.length).toBeGreaterThan(600);

    type LineItem = { key: string; qty: number };
    type Tool12Data = {
      primaries: Record<
        string,
        { label: string; bookingItem: string; lineItems: LineItem[]; refSum: number; hasUnlisted: boolean }
      >;
      addons: Record<
        string,
        { label: string; bookingItem: string; lineItems: LineItem[]; addSum: number; hasUnlisted: boolean }
      >;
      zones: Record<string, { label: string; district: string; handover: string; routeNote: string }>;
    };

    const EXPECTED_PRIMARY_BOOKING_ITEMS: Record<string, string[]> = {
      shoes_sneaker_suede: ["鞋子"],
      shoes_sneaker_casual: ["鞋子"],
      bedding_down_duvet_single: ["寢具"],
      bedding_duvet_and_fourpiece: ["寢具"],
      winter_down_wool_coat: ["羽絨外套", "衣物"],
      luxury_bag_single: ["包包", "精品・皮件"],
      leather_jacket_single: ["精品・皮件"],
      shirts_pants_basic_hem: ["衣物"],
      curtain_unlisted: ["窗簾"],
      carpet_unlisted: ["地毯"],
      stroller_unlisted: ["嬰兒推車"],
      carseat_baby_unlisted: ["嬰幼兒用品"]
    };
    const EXPECTED_ADDON_BOOKING_ITEMS: Record<string, string[]> = {
      none_single_batch: [],
      add_sneaker_pair: ["鞋子"],
      add_down_jacket: ["羽絨外套"],
      add_sneaker_and_down_jacket: ["鞋子", "羽絨外套"],
      add_double_blanket: ["寢具"],
      add_curtain_unlisted: ["窗簾"],
      add_carpet_unlisted: ["地毯"]
    };
    const REGULAR_14_DISTRICTS = new Set([
      "西屯區",
      "南屯區",
      "北屯區",
      "中區",
      "東區",
      "西區",
      "南區",
      "北區",
      "太平區",
      "大里區",
      "烏日區",
      "豐原區",
      "潭子區",
      "大雅區"
    ]);

    const verifyTool12SchemaAndPricing = (jsonText: string): Tool12Data => {
      const d = JSON.parse(jsonText) as Tool12Data;
      const supportedBookingItems = new Set(core.items.map((i) => i.name));
      for (const [pk, pv] of Object.entries(d.primaries)) {
        let calc = 0;
        for (const li of pv.lineItems) {
          const unit = flatPrices.get(li.key);
          if (unit === undefined || !Number.isInteger(li.qty) || li.qty < 1) {
            throw new Error(`Tool12InvalidLineItem(${pk}:${li.key})`);
          }
          calc += unit * li.qty;
        }
        if (calc !== pv.refSum) {
          throw new Error(`Tool12PrimarySumMismatch(${pk}): refSum=${pv.refSum} != prices.json=${calc}`);
        }
        if (pv.hasUnlisted ? pv.refSum !== 0 : pv.refSum <= 0) {
          throw new Error(`Tool12UnlistedFlagMismatch(${pk})`);
        }
        const bItems = pv.bookingItem.split(",").map((x) => x.trim()).filter(Boolean);
        if (bItems.length === 0 || bItems.some((x) => !supportedBookingItems.has(x))) {
          throw new Error(`Tool12PrimaryBookingItemError(${pk}): ${pv.bookingItem}`);
        }
        const expPin = EXPECTED_PRIMARY_BOOKING_ITEMS[pk];
        if (!expPin || JSON.stringify(bItems) !== JSON.stringify(expPin)) {
          throw new Error(`Tool12PrimaryBookingItemPinError(${pk}): expected ${JSON.stringify(expPin)} got ${JSON.stringify(bItems)}`);
        }
      }
      for (const [ak, av] of Object.entries(d.addons)) {
        let calc = 0;
        for (const li of av.lineItems) {
          const unit = flatPrices.get(li.key);
          if (unit === undefined || !Number.isInteger(li.qty) || li.qty < 1) {
            throw new Error(`Tool12InvalidAddonLineItem(${ak}:${li.key})`);
          }
          calc += unit * li.qty;
        }
        if (calc !== av.addSum) {
          throw new Error(`Tool12AddonSumMismatch(${ak}): addSum=${av.addSum} != prices.json=${calc}`);
        }
        const bItems = av.bookingItem.split(",").map((x) => x.trim()).filter(Boolean);
        if (ak !== "none_single_batch" && (bItems.length === 0 || bItems.some((x) => !supportedBookingItems.has(x)))) {
          throw new Error(`Tool12AddonBookingItemError(${ak}): ${av.bookingItem}`);
        }
        const expAddonPin = EXPECTED_ADDON_BOOKING_ITEMS[ak];
        if (!expAddonPin || JSON.stringify(bItems) !== JSON.stringify(expAddonPin)) {
          throw new Error(`Tool12AddonBookingItemPinError(${ak}): expected ${JSON.stringify(expAddonPin)} got ${JSON.stringify(bItems)}`);
        }
      }
      const zKeyList = Object.keys(d.zones);
      if (zKeyList.length !== 29 || new Set(zKeyList).size !== 29) {
        throw new Error(`Tool12DistrictCountError: got ${zKeyList.length}`);
      }
      for (const dist of core.districts) {
        const z = d.zones[dist];
        if (!z || z.district !== dist) {
          throw new Error(`Tool12DistrictIdentityError(${dist}): got ${z?.district}`);
        }
        const isRegular = REGULAR_14_DISTRICTS.has(dist);
        const hasRegular = z.routeNote.includes("常規");
        const hasScheduled = z.routeNote.includes("每週順趟");
        if (isRegular ? (!hasRegular || hasScheduled) : (!hasScheduled || hasRegular)) {
          throw new Error(`Tool12RouteTierParityError(${dist}): ${z.routeNote}`);
        }
      }
      return d;
    };

    const parsedData = verifyTool12SchemaAndPricing(dataRaw);
    // Negative mutations proving independent prices.json, district identity, bookingItem pin & route-tier checks fail closed
    expect(() =>
      verifyTool12SchemaAndPricing(mustReplace(dataRaw, '"refSum": 650', '"refSum": 600', "tool12-refsum-mut"))
    ).toThrow(/Tool12PrimarySumMismatch/u);
    expect(() =>
      verifyTool12SchemaAndPricing(mustReplace(dataRaw, '"district": "東勢區"', '"district": "沙鹿區"', "tool12-dist-mut"))
    ).toThrow(/Tool12DistrictIdentityError/u);
    expect(() =>
      verifyTool12SchemaAndPricing(mustReplace(dataRaw, '"bookingItem": "嬰兒推車"', '"bookingItem": "嬰幼兒用品"', "tool12-stroller-item-mut"))
    ).toThrow(/Tool12PrimaryBookingItemPinError/u);
    expect(() =>
      verifyTool12SchemaAndPricing(mustReplace(dataRaw, "霧峰區：屯南霧峰", "霧峰區：常規專車", "tool12-wufeng-tier-mut"))
    ).toThrow(/Tool12RouteTierParityError/u);

    const extractSelectValues = (selectId: string): string[] => {
      const selHtml = html.match(new RegExp(`<select id="${selectId}">([\\s\\S]*?)<\\/select>`, "u"))?.[1] ?? "";
      return [...selHtml.matchAll(/<option value="([^"]+)">/gu)].map((m) => m[1]!);
    };

    const pKeys = Object.keys(parsedData.primaries);
    const aKeys = Object.keys(parsedData.addons);
    const zKeys = Object.keys(parsedData.zones);
    expect(pKeys).toHaveLength(12);
    expect(aKeys).toHaveLength(7);
    expect(zKeys).toHaveLength(29);
    expect(extractSelectValues("sxj-pe-primary")).toEqual(pKeys);
    expect(extractSelectValues("sxj-pe-addon")).toEqual(aKeys);
    expect(extractSelectValues("sxj-pe-zone")).toEqual(zKeys);
    expect(new Set(zKeys)).toEqual(new Set(core.districts));

    type FakeEl = {
      id: string;
      value: string;
      className: string;
      textContent: string;
      attrs: Record<string, string>;
      listeners: Record<string, Array<() => void>>;
      addEventListener: (ev: string, fn: () => void) => void;
      setAttribute: (k: string, v: string) => void;
    };
    const makeEl = (id: string, value = "", textContent = ""): FakeEl => ({
      id,
      value,
      className: "",
      textContent,
      attrs: {},
      listeners: {},
      addEventListener(ev, fn) {
        (this.listeners[ev] ??= []).push(fn);
      },
      setAttribute(k, v) {
        this.attrs[k] = v;
      }
    });

    const els: Record<string, FakeEl> = {
      "sxj-pe-data": makeEl("sxj-pe-data", "", dataRaw),
      "sxj-pe-primary": makeEl("sxj-pe-primary", pKeys[0]!),
      "sxj-pe-addon": makeEl("sxj-pe-addon", aKeys[0]!),
      "sxj-pe-zone": makeEl("sxj-pe-zone", zKeys[0]!),
      "sxj-pe-pill": makeEl("sxj-pe-pill"),
      "sxj-pe-title": makeEl("sxj-pe-title"),
      "sxj-pe-breakdown": makeEl("sxj-pe-breakdown"),
      "sxj-pe-redline": makeEl("sxj-pe-redline"),
      "sxj-pe-route": makeEl("sxj-pe-route"),
      "sxj-pe-booking": makeEl("sxj-pe-booking"),
      "sxj-pe-line-oa": makeEl("sxj-pe-line-oa"),
      "sxj-pe-guide": makeEl("sxj-pe-guide"),
      "sxj-pe-copy": makeEl("sxj-pe-copy"),
      "sxj-pe-copy-msg": makeEl("sxj-pe-copy-msg")
    };

    const pendingWrites: Array<{ text: string; resolve: () => void; reject: () => void }> = [];
    runInNewContext(appScript, {
      document: { getElementById: (id: string) => els[id] ?? null },
      navigator: {
        clipboard: {
          writeText: (txt: string) =>
            new Promise<void>((resolve, reject) => {
              pendingWrites.push({ text: txt, resolve, reject });
            })
        }
      },
      encodeURIComponent
    });

    let combos = 0;
    for (const pk of pKeys) {
      const indepPrimarySum = parsedData.primaries[pk]!.lineItems.reduce(
        (acc, li) => acc + (flatPrices.get(li.key) ?? 0) * li.qty,
        0
      );
      for (const ak of aKeys) {
        const indepAddonSum = parsedData.addons[ak]!.lineItems.reduce(
          (acc, li) => acc + (flatPrices.get(li.key) ?? 0) * li.qty,
          0
        );
        for (const zk of zKeys) {
          els["sxj-pe-primary"]!.value = pk;
          els["sxj-pe-addon"]!.value = ak;
          els["sxj-pe-zone"]!.value = zk;
          for (const fn of els["sxj-pe-primary"]!.listeners["change"] ?? []) fn();
          combos += 1;

          const expectedSum = indepPrimarySum + indepAddonSum;
          if (expectedSum > 0) {
            expect(els["sxj-pe-pill"]!.textContent).toContain(`NT$${expectedSum}`);
          } else {
            expect(els["sxj-pe-pill"]!.textContent).toContain("未列固定單價");
          }

          if (zk === "西屯區") {
            assertClean(els["sxj-pe-breakdown"]!.textContent, `t12-brk:${pk}/${ak}`);
            assertClean(els["sxj-pe-redline"]!.textContent, `t12-red:${pk}/${ak}`);
          }
          if (pk === pKeys[0] && ak === aKeys[0]) {
            assertClean(els["sxj-pe-route"]!.textContent, `t12-route:${zk}`);
          }

          // Verify generated prefilled booking URL passes real BookingCore.prefill with zero warning, exact district & exact merged items
          const expectedMergedItems = [
            ...new Set([...EXPECTED_PRIMARY_BOOKING_ITEMS[pk]!, ...EXPECTED_ADDON_BOOKING_ITEMS[ak]!])
          ];
          const bHref = els["sxj-pe-booking"]!.attrs["href"] ?? "";
          const bUrl = new URL(bHref);
          const pre = core.prefill(bUrl.searchParams);
          expect(pre.warning, `prefill warning on ${bHref}`).toBe("");
          expect(pre.district).toBe(zk);
          expect(pre.items).toEqual(expectedMergedItems);

          // Verify generated LINE oaMessage URL decodes cleanly & preserves exact district + physical inspection quote rule
          const oaHref = els["sxj-pe-line-oa"]!.attrs["href"] ?? "";
          expect(oaHref.startsWith("https://line.me/R/oaMessage/%40454foyks/?")).toBe(true);
          const decodedOa = decodeURIComponent(oaHref.slice("https://line.me/R/oaMessage/%40454foyks/?".length));
          expect(decodedOa).toContain(`區域：${zk}`);
          expect(decodedOa).toContain("實際費用由門市看過實品再報價確認");
          if (zk === "西屯區" || zk === "東勢區") {
            assertClean(decodedOa, `t12-oa:${pk}/${ak}/${zk}`, { allowRawSubtotal: true });
          }
        }
      }
    }
    expect(combos).toBe(2436);

    // Explicit proof for Q&A #894 scenario (雙人羽絨被 + 一般運動鞋 + 羽絨外套先看洗標 in 東勢區 -> NT$1130) & unlisted 地毯 in 大甲區
    els["sxj-pe-primary"]!.value = "bedding_down_duvet_single";
    els["sxj-pe-addon"]!.value = "add_sneaker_and_down_jacket";
    els["sxj-pe-zone"]!.value = "東勢區";
    for (const fn of els["sxj-pe-primary"]!.listeners["change"] ?? []) fn();
    expect(els["sxj-pe-pill"]!.textContent).toContain("NT$1130");
    const qa894Pre = core.prefill(new URL(els["sxj-pe-booking"]!.attrs["href"]!).searchParams);
    expect(qa894Pre).toEqual({ items: ["寢具", "鞋子", "羽絨外套"], district: "東勢區", warning: "" });

    els["sxj-pe-primary"]!.value = "carpet_unlisted";
    els["sxj-pe-addon"]!.value = "none_single_batch";
    els["sxj-pe-zone"]!.value = "大甲區";
    for (const fn of els["sxj-pe-primary"]!.listeners["change"] ?? []) fn();
    const carpetPre = core.prefill(new URL(els["sxj-pe-booking"]!.attrs["href"]!).searchParams);
    expect(carpetPre).toEqual({ items: ["地毯"], district: "大甲區", warning: "" });

    // Verify renderGen + copySeq stale clipboard rejection
    for (const fn of els["sxj-pe-copy"]!.listeners["click"] ?? []) fn();
    expect(pendingWrites).toHaveLength(1);
    els["sxj-pe-primary"]!.value = pKeys[0]!;
    for (const fn of els["sxj-pe-primary"]!.listeners["change"] ?? []) fn();
    pendingWrites[0]!.resolve();
    await Promise.resolve();
    expect(els["sxj-pe-copy-msg"]!.textContent).toBe("");

    for (const fn of els["sxj-pe-copy"]!.listeners["click"] ?? []) fn();
    expect(pendingWrites).toHaveLength(2);
    pendingWrites[1]!.resolve();
    await Promise.resolve();
    expect(els["sxj-pe-copy-msg"]!.textContent).toContain("已複製試算明細與詢問草稿");
  });

  it("sitemap 698 頁、15 篇新指南＋Batch 11 八頁短標題翻新＋24 條低內鏈頁導流、987 筆 Q&A（LF/CRLF）與負向突變自證全過", () => {
    const report = checkSitemapLinks();
    expect(EXPECTED_LOC_COUNT).toBe(1046);
    expect(report.locCount).toBe(1046);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const { assertClean } = loadWave4Validator();
    const sitemapXml = readOv("sitemap.xml");
    const ansJson = JSON.parse(readOv("answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string }>;
    };
    expect(ansJson.answers).toHaveLength(1083);
    const llmsFullRaw = readOv("llms-full.txt");
    const llmsTxt = readOv("llms.txt");
    expect(llmsTxt).toBe(readOv(".well-known/llms.txt"));
    expect(readOv("ai-discovery.json")).toBe(readOv(".well-known/ai.json"));

    // Verify all 29 Taichung districts are covered across local/ + services/ + guides/
    const bookingCoreSrc = readOv("scripts/sxj-r10-20261103/booking-core.js");
    const coreCtx: Record<string, unknown> = {};
    runInNewContext(bookingCoreSrc, coreCtx);
    const districts = (coreCtx["BookingCore"] as { districts: string[] }).districts;
    const localHubAndWave4 = [
      readOv("hubs/local-pickup.html"),
      readOv("guides/dajia-waipu-daan-coastal-laundry-pickup-guide.html"),
      readOv("guides/dongshi-shigang-xinshe-heping-mountain-laundry-pickup-guide.html"),
      readOv("SKILL.md")
    ].join("\n");
    for (const d of districts) {
      expect(localHubAndWave4, `Missing Taichung district coverage for ${d}`).toContain(d);
    }

    type Wave4Ans = { id: string; question: string; answer: string; source_url: string };
    const validateWave4Corpus = (
      pages: Record<string, string>,
      answersList: Wave4Ans[],
      llmsText: string
    ): number => {
      const qaHeader = "## Verified Structured Q&A Answers (1083)";
      const qaStart = llmsText.indexOf(qaHeader);
      const qaEnd = llmsText.indexOf("\n## Independent Division:", qaStart);
      if (qaStart < 0 || qaEnd < 0) throw new Error("Wave4CorpusBoundaryError: missing Q&A section");
      const blocks = llmsText
        .slice(qaStart, qaEnd)
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 1083) {
        throw new Error(`Wave4BlockCountError: expected 1083 got ${blocks.length}`);
      }
      if (answersList.length !== 1083) {
        throw new Error(`Wave4AnswersCountError: expected 1083 got ${answersList.length}`);
      }

      const wave4UrlSet = new Set<string>([
        `${SITE}/guides/${TOOL12}.html`,
        ...ALL_WAVE4_GUIDE_SLUGS.map((s) => `${SITE}/guides/${s}.html`)
      ]);
      const wave4Answers = answersList.filter((a) => wave4UrlSet.has(a.source_url));
      if (wave4Answers.length !== 24) {
        throw new Error(`Wave4AnswersSliceError: expected 24 Wave 4 Q&As got ${wave4Answers.length}`);
      }
      const actualTail24Blocks = blocks.slice(909, 933).map((b) => toLf(b).trim());
      if (new Set(actualTail24Blocks).size !== 24) {
        throw new Error("Wave4LlmsDuplicateBlockError: expected 24 unique tail blocks");
      }
      if (new Set(wave4Answers.map((a) => a.id)).size !== 24) {
        throw new Error("Wave4AnswersDuplicateIdError: expected 24 unique Wave 4 answer IDs");
      }
      const expected24Blocks = wave4Answers.map((a) => {
        assertClean(`${a.question}\n${a.answer}`, `answers:${a.id}`);
        return `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`;
      });
      if (new Set(expected24Blocks).size !== 24) {
        throw new Error("Wave4AnswersDuplicateBlockError: duplicate Q&A content in wave4Answers");
      }
      for (let idx = 0; idx < 24; idx++) {
        if (actualTail24Blocks[idx] !== expected24Blocks[idx]) {
          throw new Error(`Wave4LlmsParityError(${wave4Answers[idx]!.id}#${idx}): ordered 1:1 mismatch with llms-full.txt`);
        }
      }
      for (let bi = 909; bi < 933; bi++) {
        assertClean(blocks[bi]!, `llms-block:${bi}`);
      }

      const toolsHeader = llmsText.split("## 衣物（水洗參考價）")[0] ?? "";
      if (!toolsHeader.includes(`(${SITE}/guides/${TOOL12}.html)`)) {
        throw new Error("Wave4ToolsHeaderError: missing Tool #12 in llms-full header");
      }

      let checked = 0;
      for (const slug of ALL_WAVE4_GUIDE_SLUGS) {
        const html = pages[slug]!;
        const url = `${SITE}/guides/${slug}.html`;
        const title = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
        const desc = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
        const ogT = html.match(/<meta property="og:title" content="([^"]+)"/u)?.[1] ?? "";
        const twT = html.match(/<meta name="twitter:title" content="([^"]+)"/u)?.[1] ?? "";
        const ogD = html.match(/<meta property="og:description" content="([^"]+)"/u)?.[1] ?? "";
        const twD = html.match(/<meta name="twitter:description" content="([^"]+)"/u)?.[1] ?? "";
        if (title !== ogT || title !== twT || title.length < 28) {
          throw new Error(`Wave4MetaTitleError(${slug})`);
        }
        if (desc !== ogD || desc !== twD || desc.length < 75) {
          throw new Error(`Wave4MetaDescError(${slug})`);
        }
        assertClean(title, `${slug}:title`);
        assertClean(desc, `${slug}:desc`);

        if (!html.includes(`<link rel="alternate" type="application/atom+xml" title="私享家洗衣與保養指南" href="${SITE}/guides-feed.xml" />`)) {
          throw new Error(`Wave4AtomLinkError(${slug})`);
        }

        const graph = parseGraph(html);
        const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
        if (!wp || wp["name"] !== title || wp["description"] !== desc) {
          throw new Error(`Wave4WebPageSchemaError(${slug})`);
        }
        if ((wp["speakable"] as Record<string, unknown> | undefined)?.["@type"] !== "SpeakableSpecification") {
          throw new Error(`Wave4SpeakableError(${slug})`);
        }

        const howTo = graph.find((n) => n["@type"] === "HowTo") as {
          step?: Array<{ name: string; text: string }>;
        } | undefined;
        const visSteps = extractVisibleHeroSteps(html);
        const ldSteps = (howTo?.step ?? []).map((s) => ({ name: s.name, text: s.text }));
        if (visSteps.length !== 4 || JSON.stringify(ldSteps) !== JSON.stringify(visSteps)) {
          throw new Error(`Wave4HowToParityError(${slug})`);
        }

        const faqPage = graph.find((n) => n["@type"] === "FAQPage") as {
          mainEntity?: Array<{ name: string; acceptedAnswer: { text: string } }>;
        } | undefined;
        const visFaqs = extractVisibleFaqs(html);
        const ldFaqs = (faqPage?.mainEntity ?? []).map((q) => ({ q: q.name, a: q.acceptedAnswer.text }));
        if (visFaqs.length !== 3 || JSON.stringify(ldFaqs) !== JSON.stringify(visFaqs)) {
          throw new Error(`Wave4FaqParityError(${slug})`);
        }

        const mainRaw = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const mainText = stripTagsNorm(mainRaw);
        const cjkLen = (mainText.match(/[\u4e00-\u9fff]/gu) ?? []).length;
        if (cjkLen < 1500) {
          throw new Error(`Wave4ThinContentError(${slug}): ${cjkLen}`);
        }
        assertClean(mainText, `${slug}:main`);

        // Verify every /booking/?... prefill link in the guide is valid, bidirectionally matches single-district anchors, and covers all 7 coastal/mountain per-district links
        const prefillFn = (coreCtx["BookingCore"] as {
          districts: string[];
          prefill: (p: URLSearchParams) => { items: string[]; district: string; warning: string };
        });
        const mentionsDistrict = (txt: string, d: string): boolean => {
          if (txt.includes(d)) return true;
          const stem = d.replace(/區$/u, "");
          // For 2-char district stems (e.g. 西屯, 大甲, 外埔, 東勢), stem match is unambiguous;
          // for 1-char directional districts (中區, 東區, 西區, 南區, 北區), require the explicit '區' suffix so words like '西裝' or '西屯區' never match '西區'!
          return stem.length >= 2 && txt.includes(stem);
        };
        const seenSingleDistrictPrefills = new Set<string>();
        for (const bm of mainRaw.matchAll(/<a\b[^>]*\bhref="(https:\/\/sixiangjialaundry\.com\/booking\/\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/gu)) {
          const rawHref = (bm[1] ?? "").replaceAll("&amp;", "&");
          const anchorText = stripTagsNorm(bm[2] ?? "");
          const parsedUrl = new URL(rawHref);
          const preRes = prefillFn.prefill(parsedUrl.searchParams);
          if (preRes.warning !== "" || preRes.items.length === 0) {
            throw new Error(`Wave4GuideBookingPrefillError(${slug}): ${rawHref} -> ${preRes.warning}`);
          }
          const namedDistricts = prefillFn.districts.filter((od) => mentionsDistrict(anchorText, od));
          if (preRes.district !== "") {
            if (namedDistricts.length !== 1 || namedDistricts[0] !== preRes.district) {
              throw new Error(`Wave4GuideMultiDistrictHardcodeError(${slug}): [${anchorText}] hardcoded district=${preRes.district}`);
            }
            seenSingleDistrictPrefills.add(preRes.district);
          } else if (namedDistricts.length === 1) {
            throw new Error(
              `Wave4GuideSingleDistrictMissingParamError(${slug}): [${anchorText}] named ${namedDistricts[0]} without district param`
            );
          }
        }
        if (slug === "dajia-waipu-daan-coastal-laundry-pickup-guide") {
          for (const reqDist of ["大甲區", "外埔區", "大安區"]) {
            if (!seenSingleDistrictPrefills.has(reqDist)) {
              throw new Error(`Wave4CoastalDistrictLinkMissingError: missing ${reqDist}`);
            }
          }
        }
        if (slug === "dongshi-shigang-xinshe-heping-mountain-laundry-pickup-guide") {
          for (const reqDist of ["東勢區", "石岡區", "新社區", "和平區"]) {
            if (!seenSingleDistrictPrefills.has(reqDist)) {
              throw new Error(`Wave4MountainDistrictLinkMissingError: missing ${reqDist}`);
            }
          }
        }

        expect(sitemapXml).toContain(`<loc>${url}</loc><lastmod>2026-12-20</lastmod>`);
        expect(llmsTxt).toContain(url);
        checked += 1;
      }
      return checked;
    };

    const lfPages: Record<string, string> = {};
    const crlfPages: Record<string, string> = {};
    for (const s of ALL_WAVE4_GUIDE_SLUGS) {
      const raw = readOv(`guides/${s}.html`);
      lfPages[s] = toLf(raw);
      crlfPages[s] = toCrLf(raw);
    }

    expect(validateWave4Corpus(lfPages, ansJson.answers, toLf(llmsFullRaw))).toBe(15);
    expect(validateWave4Corpus(crlfPages, ansJson.answers, toCrLf(llmsFullRaw))).toBe(15);

    // Eager negative mutations proving every guardrail throws deterministically
    const mutBanned = {
      ...lfPages,
      "taichung-curtain-carpet-rug-cleaning-pickup-guide": mustReplace(
        lfPages["taichung-curtain-carpet-rug-cleaning-pickup-guide"]!,
        "溫和柔洗",
        "保證全新溫和柔洗",
        "mut-wave4-banned"
      )
    };
    expect(() => validateWave4Corpus(mutBanned, ansJson.answers, toLf(llmsFullRaw))).toThrow(/Wave4BannedError/u);

    const mutMultiDistrictHardcode = {
      ...lfPages,
      "dajia-waipu-daan-coastal-laundry-pickup-guide": mustReplace(
        lfPages["dajia-waipu-daan-coastal-laundry-pickup-guide"]!,
        'href="https://sixiangjialaundry.com/booking/?item=%E5%AF%A2%E5%85%B7,%E9%9E%8B%E5%AD%90">預填大甲・外埔・大安順趟收送</a>',
        'href="https://sixiangjialaundry.com/booking/?item=%E5%AF%A2%E5%85%B7,%E9%9E%8B%E5%AD%90&district=%E5%A4%A7%E7%94%B2%E5%8D%80">預填大甲・外埔・大安順趟收送</a>',
        "mut-wave4-multidistrict-booking"
      )
    };
    expect(() => validateWave4Corpus(mutMultiDistrictHardcode, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4GuideMultiDistrictHardcodeError/u
    );

    const mutMissingSingleDistrictParam = {
      ...lfPages,
      "dajia-waipu-daan-coastal-laundry-pickup-guide": mustReplace(
        lfPages["dajia-waipu-daan-coastal-laundry-pickup-guide"]!,
        "&amp;district=%E5%A4%96%E5%9F%94%E5%8D%80",
        "",
        "mut-wave4-missing-waipu-district-param"
      )
    };
    expect(() => validateWave4Corpus(mutMissingSingleDistrictParam, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4GuideSingleDistrictMissingParamError/u
    );

    const mutXitunSuitDirectionalCollision = {
      ...lfPages,
      "xitun-qiqi-municipal-suit-gown-luxury-bag-concierge-pickup": mustReplace(
        lfPages["xitun-qiqi-municipal-suit-gown-luxury-bag-concierge-pickup"]!,
        'href="https://sixiangjialaundry.com/booking/?item=%E8%A5%BF%E8%A3%9D,%E7%B2%BE%E5%93%81%E3%83%BB%E7%9A%AE%E4%BB%B6&amp;district=%E8%A5%BF%E5%B1%AF%E5%8D%80">預填七期西屯商辦與物業收送</a>',
        'href="https://sixiangjialaundry.com/booking/?item=%E8%A5%BF%E8%A3%9D">預填西屯區西裝收送</a>',
        "mut-wave4-xitun-suit-directional-collision"
      )
    };
    expect(() => validateWave4Corpus(mutXitunSuitDirectionalCollision, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4GuideSingleDistrictMissingParamError/u
    );

    const mutUnlistedPrice = {
      ...lfPages,
      "taichung-curtain-carpet-rug-cleaning-pickup-guide": mustReplace(
        lfPages["taichung-curtain-carpet-rug-cleaning-pickup-guide"]!,
        "窗簾與地毯未列固定單價",
        "窗簾清洗 $600 起",
        "mut-wave4-unlisted-price"
      )
    };
    expect(() => validateWave4Corpus(mutUnlistedPrice, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4UnlistedPriceError/u
    );

    const mutWrongPrice = {
      ...lfPages,
      "fleece-raschel-blanket-tumble-dry-machine-wash-guide": lfPages[
        "fleece-raschel-blanket-tumble-dry-machine-wash-guide"
      ]!.replaceAll("毛毯雙人水洗參考價 $400", "毛毯雙人水洗參考價 $300")
    };
    expect(() => validateWave4Corpus(mutWrongPrice, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4PriceMismatchError/u
    );

    const mutCareLabel = {
      ...lfPages,
      "taichung-down-jacket-goretex-winter-coat-pickup-guide": lfPages[
        "taichung-down-jacket-goretex-winter-coat-pickup-guide"
      ]!.replaceAll("先看洗標", "先看尺寸")
    };
    expect(() => validateWave4Corpus(mutCareLabel, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4CareLabelError/u
    );

    const mutPhotoQuote = {
      ...lfPages,
      "taichung-curtain-carpet-rug-cleaning-pickup-guide": lfPages[
        "taichung-curtain-carpet-rug-cleaning-pickup-guide"
      ]!.replaceAll("看過實品丈量後再正式報價確認才施作", "看過實品或丈量照片後報價確認才施作")
    };
    expect(() => validateWave4Corpus(mutPhotoQuote, ansJson.answers, toLf(llmsFullRaw))).toThrow(
      /Wave4PhotoQuoteError/u
    );

    const mutLlmsSource = mustReplace(
      toLf(llmsFullRaw),
      `  - Source：${SITE}/guides/plush-jumbo-doll-claw-machine-pillow-cotton-clump-wash.html`,
      `  - Source：${SITE}/guides/plush-jumbo-doll-claw-machine-pillow-cotton-clump-wash.html.bad`,
      "mut-wave4-llms-source"
    );
    expect(() => validateWave4Corpus(lfPages, ansJson.answers, mutLlmsSource)).toThrow(/Wave4LlmsParityError/u);

    // Batch 11 8-page short-title refresh & 24 canonical low-inlink targets verification
    expect(new Set(BATCH11_INLINK_TARGETS).size).toBe(24);
    const b11Joined = BATCH11_CHECKS.map((c) => readOv(c.file)).join("\n");
    for (const targetRel of BATCH11_INLINK_TARGETS) {
      const fullUrl = `${SITE}/${targetRel}`;
      expect(b11Joined, `Batch 11 missing link ${fullUrl}`).toContain(`href="${fullUrl}"`);
      expect(sitemapXml, `sitemap.xml missing canonical <loc>${fullUrl}</loc>`).toContain(`<loc>${fullUrl}</loc>`);
    }

    for (const c of BATCH11_CHECKS) {
      const html = readOv(c.file);
      expect(html, c.file).toContain(`id="${c.marker}"`);
      const t = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
      const d = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
      expect(t.length, `${c.file} title len`).toBeGreaterThanOrEqual(28);
      expect(d.length, `${c.file} desc len`).toBeGreaterThanOrEqual(85);
      assertClean(t, `${c.file}:title`);
      assertClean(d, `${c.file}:desc`);
      const graph = parseGraph(html);
      const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
      expect(wp?.["name"], c.file).toBe(t);
      expect(wp?.["description"], c.file).toBe(d);
      expect((wp?.["speakable"] as Record<string, unknown> | undefined)?.["@type"], c.file).toBe(
        "SpeakableSpecification"
      );
    }
  });
});
