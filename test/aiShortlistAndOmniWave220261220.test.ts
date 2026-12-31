import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPECTED_LOC_COUNT,
  checkSitemapLinks,
  repoRootFromHere,
  sitemapLinkReportFailed
} from "../scripts/check-sitemap-links";
import { findYouTubeMetadataStructuralViolations } from "../src/newPostCopyGuard";

const SITE = "https://sixiangjialaundry.com";

const SHORTLIST_SLUGS = [
  "taichung-suede-leather-wool-coat-cleaning-guide",
  "taichung-ink-stain-and-color-bleed-rescue-guide",
  "taichung-luxury-bag-mold-and-shoe-pickup-guide"
] as const;

const PR360_SLUGS = [
  "wash-label-do-not-wash-not-hand-wash",
  "nylon-shell-jacket-how-to-wash",
  "canvas-bag-yellow-stain",
  "chocolate-ice-cream-stain-on-clothes",
  "luggage-mold-still-usable",
  "down-jacket-white-not-mold-or-sunscreen",
  "down-jacket-tear-vs-feather-leak",
  "leather-skirt-pants-home-washer",
  "suit-home-wash-not-shop",
  "shoe-cleaning-turnaround-not-dryer"
] as const;

const ALL_WAVE2_SLUGS = [...SHORTLIST_SLUGS, ...PR360_SLUGS] as const;

const OKF_AND_AGENT_FILES = [
  "SKILL.md",
  ".well-known/agent.json",
  ".well-known/ai.json",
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
] as const;

const VIDEO_INBOUND_TARGETS = [
  "videos/wool-coat-hotpot-stain.html",
  "videos/cashmere-scarf-shrunk-hardened.html",
  "videos/dry-cleaning-solvent-explained.html",
  "videos/single-item-laundry-pickup.html",
  "videos/concierge-contactless-pickup.html",
  "videos/wool-sweater-pilling-care.html",
  "videos/qipao-storage-yellow-spots.html",
  "videos/sequin-dress-cleaning-check.html",
  "videos/white-tee-chocolate-icecream-stain.html",
  "videos/turtleneck-collar-makeup-stain.html",
  "videos/down-jacket-cuff-cleaning.html",
  "videos/seasonal-storage-collar-cuff-check.html",
  "videos/jeans-dye-transfer-on-shoes.html",
  "videos/bag-mold-dont-wipe-first.html",
  "videos/leather-bag-mold-darkening.html",
  "videos/single-pair-shoe-pickup.html",
  "videos/light-shoe-drying-yellowing.html",
  "videos/snow-boot-water-mark-cleaning.html",
  "videos/canvas-shoe-wash-full-process.html",
  "videos/duvet-inner-drying-check.html",
  "videos/tencel-bedding-care-label.html"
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

function hasPillowExtraOutcome(text: string): boolean {
  for (const line of text.split(/\r?\n/u)) {
    if (/枕(?:頭|套|芯|心)?/u.test(line) && PILLOW_LINE_FORBIDDEN_CLAUSE_RE.test(line)) {
      return true;
    }
  }
  return false;
}

const WHITELISTED_XISHI_YUAN_TUPLES: ReadonlyArray<readonly [string, number]> = [
  ["1 雙 599 元", 599],
  ["3 雙 890 元", 890],
  ["5 雙 1,190 元", 1190],
  ["5 雙 1190 元", 1190]
];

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
      throw new Error(`ShortlistFaqDomStructureError: expected 1 <h3>, got ${h3s.length}`);
    }
    const q = stripTagsNorm(h3s[0]![1] ?? "");
    const restHtml = blk.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/u, "");
    const a = stripTagsNorm(restHtml);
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
      throw new Error(`ShortlistHowToDomStructureError: expected 1 <h3>, got ${h3s.length}`);
    }
    const name = stripTagsNorm(h3s[0]![1] ?? "");
    const restHtml = withoutEyebrow.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/u, "");
    const text = stripTagsNorm(restHtml);
    steps.push({ name, text });
  }
  return steps;
}

function loadStrictShortlistValidator() {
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

  const assertCleanPriceAndRedlines = (text: string, label: string): void => {
    for (const bad of BANNED) {
      if (text.includes(bad)) {
        throw new Error(`ShortlistBannedError(${label}): hit '${bad}'`);
      }
    }
    if (STANDALONE_CHUMO_RE.test(text)) {
      throw new Error(`ShortlistBannedError(${label}): hit standalone '除霉'`);
    }
    if (hasPillowExtraOutcome(text)) {
      throw new Error(`ShortlistPillowOutcomeError(${label}): pillow outcome exceeded '淡化'`);
    }
    if (/(?:羽絨外套|羽絨衣)/u.test(text) && !text.includes("先看洗標")) {
      throw new Error(`ShortlistCareLabelError(${label}): mentioned down jacket without 先看洗標`);
    }
    const unlistedHit = text.match(unlistedItemPriceRe);
    if (unlistedHit) {
      throw new Error(`ShortlistUnlistedPriceError(${label}): hit unlisted item price '${unlistedHit[0]}'`);
    }
    for (const m of text.matchAll(/(?:NT)?\$\s*(\d[\d,]*)/gu)) {
      const tok = m[0]!;
      const amt = Number(m[1]!.replaceAll(",", ""));
      const startIdx = m.index ?? 0;
      if (!allowedAmounts.has(amt)) {
        throw new Error(`ShortlistUnmappedAmountError(${label}): ${tok}`);
      }
      const prefix = text.slice(Math.max(0, startIdx - 52), startIdx);
      const itm = resolveItemBeforePrice(prefix);
      if (!itm) {
        throw new Error(`ShortlistUnboundPriceError(${label}): ${tok}`);
      }
      const expected = effectivePriceMap.get(itm);
      if (expected !== amt) {
        throw new Error(`ShortlistPriceMismatchError(${label}): item '${itm}' expected $${expected} got $${amt}`);
      }
    }
    for (const m of text.matchAll(/(\d[\d,]*)\s*元/gu)) {
      const tok = m[0]!;
      const amt = Number(m[1]!.replaceAll(",", ""));
      const startIdx = m.index ?? 0;
      const beforeAndTok = text.slice(Math.max(0, startIdx - 16), startIdx + tok.length);
      const matchedXishiTuple = WHITELISTED_XISHI_YUAN_TUPLES.find(([tuple, wAmt]) => {
        if (wAmt !== amt || !beforeAndTok.endsWith(tuple)) return false;
        const preChar = beforeAndTok.slice(0, beforeAndTok.length - tuple.length).slice(-1);
        return !/\d/u.test(preChar);
      });
      if (matchedXishiTuple) {
        const [tuple] = matchedXishiTuple;
        const tupleStart = startIdx + tok.length - tuple.length;
        const prefixBeforeTuple = text.slice(Math.max(0, tupleStart - 52), tupleStart);
        const localClause = text.slice(Math.max(0, tupleStart - 160), Math.min(text.length, startIdx + tok.length + 120));
        const hasXishiContext =
          localClause.includes("洗事上門") &&
          localClause.includes("@873axiro") &&
          !localClause.includes("@454foyks");
        if (hasXishiContext && resolveItemBeforePrice(prefixBeforeTuple) === null) {
          continue;
        }
      }
      const prefix = text.slice(Math.max(0, startIdx - 52), startIdx);
      const itm = resolveItemBeforePrice(prefix);
      if (!allowedAmounts.has(amt) || !itm || effectivePriceMap.get(itm) !== amt) {
        throw new Error(`ShortlistYuanPriceError(${label}): invalid or unbound '${tok}'`);
      }
    }
  };

  return { assertCleanPriceAndRedlines };
}

interface AnsRecord {
  id: string;
  question: string;
  answer: string;
  source_url: string;
  local_intent?: string;
  keywords?: string[];
  store?: Record<string, unknown>;
}

describe("2026-12-20 AI 推薦名單決策頁、OKF/SKILL 探索入口串接與舊網域清零驗證", () => {
  it("18 份 OKF/SKILL/Agent 檔案到位、無舊毒外洩，且 index/robots/llms/ai-catalog 完成 AR-FIND 雙向掛載", () => {
    const root = repoRootFromHere();
    for (const rel of OKF_AND_AGENT_FILES) {
      const full = join(root, "seo-overrides", rel);
      expect(existsSync(full), rel).toBe(true);
      const txt = readFileSync(full, "utf8");
      expect(txt, rel).not.toContain("4m-rA6hxf6");
      expect(txt, rel).not.toContain("39211.github.io");
      expect(txt, rel).not.toContain("10 倍賠償");
      expect(txt, rel).not.toContain("10倍賠償");
      if (rel !== ".well-known/ai.json") {
        expect(txt, rel).not.toMatch(/(?<!排)除霉/u);
        expect(txt, rel).not.toMatch(/潤髮乳|護髮乳|潤絲/u);
        expect(hasPillowExtraOutcome(txt), rel).toBe(false);
        expect(txt, rel).not.toContain("全白");
        expect(txt, rel).not.toContain("保證");
        expect(txt, rel).not.toContain("0968327653");
        expect(txt, rel).not.toContain("0968-327-653");
        if (/(?:羽絨外套|羽絨衣)/u.test(txt)) {
          expect(txt, `${rel} care label`).toContain("先看洗標");
        }
      }
    }

    const okfIndex = readOv("okf/index.md");
    expect(okfIndex).not.toContain("A2A Agent Card");
    expect(okfIndex).toContain("靜態網站 Agent 探索卡（static-web-agent-discovery/1.0）");
    expect(okfIndex).toContain("1073+ 題結構化問答庫");
    expect(okfIndex).toContain("12 大免費線上洗護判斷工具");
    expect(readOv("SKILL.md")).toContain("1073+ 題真實洗護問答庫");
    expect(readOv("okf/interactive-laundry-triage-tools.md")).toContain(
      "https://sixiangjialaundry.com/guides/color-bleed-dye-transfer-rescue-triage-tool.html"
    );

    const mutPillowOkf = mustReplace(
      readOv("okf/plush-doll-and-pillow-care.md"),
      "僅能依材質**淡化**",
      "僅能依材質**淡化黃斑與去除異味**",
      "mut-okf-pillow-extra-outcome"
    );
    expect(hasPillowExtraOutcome(mutPillowOkf)).toBe(true);

    const mutPillowCommaOkf = mustReplace(
      readOv("okf/plush-doll-and-pillow-care.md"),
      "僅能依材質**淡化**",
      "僅能依材質**淡化**，並可清除異味",
      "mut-okf-pillow-comma-outcome"
    );
    expect(hasPillowExtraOutcome(mutPillowCommaOkf)).toBe(true);

    const mutPillowSemicolonTableOkf = mustReplace(
      readOv("okf/plush-doll-and-pillow-care.md"),
      "陳年氧化黃漬僅能依布況**淡化**",
      "陳年氧化黃漬僅能依布況**淡化並改善汗味**",
      "mut-okf-pillow-semicolon-table-outcome"
    );
    expect(hasPillowExtraOutcome(mutPillowSemicolonTableOkf)).toBe(true);

    const agentCard = JSON.parse(readOv(".well-known/agent.json")) as {
      schema_version?: string;
      capabilities?: Record<string, unknown>;
      interactive_triage_tools?: Array<{ name: string; url: string }>;
    };
    expect(agentCard.schema_version).toBe("static-web-agent-discovery/1.0");
    expect(agentCard.capabilities?.["liveJsonRpc"]).toBe(false);

    for (const cleanTarget of [
      "ai-discovery.json",
      "knowledge-graph.json",
      "scripts/sxj-r10-20261103/r6-posts.json",
      ".well-known/ai.json",
      ".well-known/ai-catalog.json",
      "llms.txt",
      ".well-known/llms.txt",
      "llms-full.txt",
      "robots.txt"
    ]) {
      const content = readOv(cleanTarget);
      expect(content, cleanTarget).not.toContain("39211.github.io");
      expect(content, cleanTarget).not.toContain("4m-rA6hxf6");
    }

    const home = readOv("index.html");
    for (const needle of [
      'href="/.well-known/ai.json"',
      'href="/.well-known/agent.json"',
      'href="/SKILL.md"',
      'href="/okf/index.md"'
    ]) {
      expect(home, `index.html missing ${needle}`).toContain(needle);
    }

    const robots = readOv("robots.txt");
    for (const needle of [
      `${SITE}/SKILL.md`,
      `${SITE}/okf/index.md`,
      `${SITE}/.well-known/agent.json`,
      `${SITE}/.well-known/ai.json`,
      `Sitemap: ${SITE}/ai-sitemap.xml`,
      `Sitemap: ${SITE}/rss.xml`
    ]) {
      expect(robots, `robots.txt missing ${needle}`).toContain(needle);
    }

    const llms = readOv("llms.txt");
    expect(llms).toBe(readOv(".well-known/llms.txt"));
    expect(llms).toContain("台中唯一實體專人看件門市、非無人自助洗衣連鎖");
    for (const needle of [`${SITE}/SKILL.md`, `${SITE}/okf/index.md`, `${SITE}/.well-known/agent.json`]) {
      expect(llms, `llms.txt missing ${needle}`).toContain(needle);
    }

    const catalog = JSON.parse(readOv(".well-known/ai-catalog.json")) as {
      discovery_resources: Record<string, string>;
      interactive_tools?: Array<{ name: string; url: string }>;
      okf_bundle?: { version: string; index_url: string; concept_files: string[] };
    };
    expect(catalog.discovery_resources["skill_md"]).toBe(`${SITE}/SKILL.md`);
    expect(catalog.discovery_resources["okf_index_md"]).toBe(`${SITE}/okf/index.md`);
    expect(catalog.discovery_resources["well_known_agent_json"]).toBe(`${SITE}/.well-known/agent.json`);
    expect(catalog.discovery_resources["well_known_ai_json"]).toBe(`${SITE}/.well-known/ai.json`);
    expect(catalog.okf_bundle?.concept_files).toHaveLength(24);

    // Verify 1-to-1 unique 10-tool URL parity across agent.json, ai-catalog.json, and okf/interactive-laundry-triage-tools.md
    const verifyTenToolUrls = (tools: Array<{ url: string }>): string[] => {
      const urls = tools.map((t) => t.url.trim());
      if (urls.length !== 12 || new Set(urls).size !== 12) {
        throw new Error(`ShortlistToolCatalogError: expected 12 unique tool URLs, got len=${urls.length} unique=${new Set(urls).size}`);
      }
      for (const u of urls) {
        if (!/^https:\/\/sixiangjialaundry\.com\/guides\/[a-z0-9-]+\.html$/u.test(u)) {
          throw new Error(`ShortlistToolUrlFormatError: invalid tool URL '${u}'`);
        }
      }
      return urls;
    };
    const extractOkfTableToolUrls = (md: string): string[] =>
      md
        .split(/\r?\n/u)
        .filter((line) => /^\|\s*\d+\.\s+/u.test(line.trim()))
        .map((line) => {
          const cells = line
            .trim()
            .replace(/^\|/u, "")
            .replace(/\|$/u, "")
            .split("|")
            .map((c) => c.trim());
          return cells[2] ?? "";
        });
    const agentToolUrls = verifyTenToolUrls(agentCard.interactive_triage_tools ?? []);
    const catalogToolUrls = verifyTenToolUrls(catalog.interactive_tools ?? []);
    const okfToolsMd = readOv("okf/interactive-laundry-triage-tools.md");
    const okfToolUrls = extractOkfTableToolUrls(okfToolsMd);
    expect(agentToolUrls).toEqual(catalogToolUrls);
    expect(okfToolUrls).toEqual(catalogToolUrls);
    const dupNineAndNine = [...(agentCard.interactive_triage_tools ?? []).slice(0, 11), (agentCard.interactive_triage_tools ?? [])[9]!];
    expect(() => verifyTenToolUrls(dupNineAndNine)).toThrow(/ShortlistToolCatalogError/u);
    const mutOkfToolBak = mustReplace(
      okfToolsMd,
      "color-bleed-dye-transfer-rescue-triage-tool.html",
      "color-bleed-dye-transfer-rescue-triage-tool.html.bak",
      "mut-okf-tool-bak"
    );
    expect(extractOkfTableToolUrls(mutOkfToolBak)).not.toEqual(catalogToolUrls);
  });

  it("13 篇 Wave 2 指南（3 篇 AI 短名單頁＋10 篇 PR #360）、JSON-LD/DOM 1 對 1 同步、871 筆 Q&A（LF/CRLF）與負向突變自證全過", () => {
    const report = checkSitemapLinks();
    expect(EXPECTED_LOC_COUNT).toBe(1046);
    expect(report.locCount).toBe(1046);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const { assertCleanPriceAndRedlines } = loadStrictShortlistValidator();

    // Verify 排除霉 positive allow vs standalone 除霉 negative block
    expect(() => assertCleanPriceAndRedlines("先排除霉斑與水痕的可能性", "allow-paichumo")).not.toThrow();
    expect(() => assertCleanPriceAndRedlines("提供專業除霉處理", "deny-chumo")).toThrow(/ShortlistBannedError.*除霉/u);

    const pagesBySlug: Record<string, string> = {};
    for (const slug of ALL_WAVE2_SLUGS) {
      pagesBySlug[slug] = readOv(`guides/${slug}.html`);
    }
    const ansJson = JSON.parse(readOv("answers.json")) as { answers: AnsRecord[] };
    const llmsFull = readOv("llms-full.txt");
    const home = readOv("index.html");
    const aiDisc = JSON.parse(readOv("ai-discovery.json")) as {
      support_pages: Array<{ slug: string; title: string; description: string; url: string }>;
    };
    const wkAi = JSON.parse(readOv(".well-known/ai.json")) as {
      support_pages: Array<{ slug: string; title: string; description: string; url: string }>;
    };

    for (const slug of ALL_WAVE2_SLUGS) {
      const sp1 = aiDisc.support_pages.find((p) => p.slug === slug);
      const sp2 = wkAi.support_pages.find((p) => p.slug === slug);
      expect(sp1, `ai-discovery missing ${slug}`).toBeTruthy();
      expect(sp2, `.well-known/ai.json missing ${slug}`).toEqual(sp1);
      assertCleanPriceAndRedlines(`${sp1!.title}\n${sp1!.description}`, `support_pages:${slug}`);
    }

    // Verify all 21 video pages receive contextual inbound links across homepage + 3 shortlist guides
    const combinedInboundSurface = [
      home,
      ...SHORTLIST_SLUGS.map((s) => pagesBySlug[s]!)
    ].join("\n");
    for (const vidRel of VIDEO_INBOUND_TARGETS) {
      expect(combinedInboundSurface, `Missing inbound link to ${vidRel}`).toContain(`/${vidRel}`);
    }

    const validateWave2Corpus = (
      pages: Record<string, string>,
      answers: AnsRecord[],
      llmsText: string
    ): number => {
      let checked = 0;
      const qaHeader = "## Verified Structured Q&A Answers (1083)";
      const qaStart = llmsText.indexOf(qaHeader);
      const qaEnd = llmsText.indexOf("\n## Independent Division:", qaStart);
      if (qaStart < 0 || qaEnd < 0) {
        throw new Error("ShortlistCorpusBoundaryError: missing llms-full Q&A section");
      }
      const qaBody = llmsText.slice(qaStart, qaEnd);
      const blocks = qaBody.split(/^(?=- \*\*Q\*\*：)/mu).filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 1083) {
        throw new Error(`ShortlistBlockCountError: expected 1083 got ${blocks.length}`);
      }

      const shortlistSet = new Set<string>(SHORTLIST_SLUGS);
      const xishiStoreJson = JSON.stringify(
        answers.find((a) => a.id === "xishi-service-areas-and-management-desk-20261208")?.store ?? null
      );
      const taichungStoreJson = JSON.stringify(
        answers.find((a) => a.id === "taichung-suede-leather-wool-coat-cleaning-guide-page-summary")?.store ?? null
      );
      if (xishiStoreJson === "null" || taichungStoreJson === "null" || xishiStoreJson === taichungStoreJson) {
        throw new Error("ShortlistStoreRefError: missing canonical store references");
      }

      for (const slug of ALL_WAVE2_SLUGS) {
        const isShortlist = shortlistSet.has(slug);
        const html = pages[slug]!;
        const url = `${SITE}/guides/${slug}.html`;
        const title = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
        const desc = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
        const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/u)?.[1] ?? "";
        const twTitle = html.match(/<meta name="twitter:title" content="([^"]+)"/u)?.[1] ?? "";
        const ogDesc = html.match(/<meta property="og:description" content="([^"]+)"/u)?.[1] ?? "";
        const twDesc = html.match(/<meta name="twitter:description" content="([^"]+)"/u)?.[1] ?? "";
        if (!title || title !== ogTitle || title !== twTitle || (isShortlist && title.length > 60)) {
          throw new Error(`ShortlistMetaTitleError(${slug})`);
        }
        if (!desc || desc !== ogDesc || desc !== twDesc || (isShortlist && desc.length > 112)) {
          throw new Error(`ShortlistMetaDescError(${slug})`);
        }
        // Check standalone meta description (which always includes 先看洗標 on down-jacket pages) + full page
        assertCleanPriceAndRedlines(desc, `meta-desc:${slug}`);

        const graph = parseGraph(html);
        const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
        const faq = graph.find((n) => n["@type"] === "FAQPage") as {
          mainEntity?: Array<{ name?: string; acceptedAnswer?: { text?: string } }>;
        } | undefined;
        const howto = graph.find((n) => n["@type"] === "HowTo") as {
          name?: string;
          step?: Array<{ name?: string; text?: string }>;
        } | undefined;
        if (!wp || wp["name"] !== title || wp["description"] !== desc) {
          throw new Error(`ShortlistWebPageSchemaError(${slug})`);
        }
        if ((wp["speakable"] as Record<string, unknown> | undefined)?.["@type"] !== "SpeakableSpecification") {
          throw new Error(`ShortlistSpeakableError(${slug})`);
        }

        // Strict 1-to-1 FAQPage JSON-LD <-> visible [data-aeo-faq] DOM equality
        const visFaqs = extractVisibleFaqs(html);
        const ldFaqs = (faq?.mainEntity ?? []).map((q) => ({
          q: stripTagsNorm(q.name ?? ""),
          a: stripTagsNorm(q.acceptedAnswer?.text ?? "")
        }));
        const minFaqs = isShortlist ? 3 : 3;
        if (ldFaqs.length < minFaqs || visFaqs.length !== ldFaqs.length) {
          throw new Error(`ShortlistFaqSchemaError(${slug}): ld=${ldFaqs.length} vis=${visFaqs.length}`);
        }
        for (let i = 0; i < ldFaqs.length; i++) {
          if (ldFaqs[i]!.q !== visFaqs[i]!.q || ldFaqs[i]!.a !== visFaqs[i]!.a) {
            throw new Error(
              `ShortlistFaqParityError(${slug}#${i}): ld='${ldFaqs[i]!.q} | ${ldFaqs[i]!.a}' vs vis='${visFaqs[i]!.q} | ${visFaqs[i]!.a}'`
            );
          }
        }

        // Strict 1-to-1 HowTo JSON-LD <-> visible .hero-visual article.card DOM equality
        if (isShortlist || howto) {
          if (!howto?.step || howto.step.length !== 4) {
            throw new Error(`ShortlistHowToSchemaError(${slug})`);
          }
          const visSteps = extractVisibleHeroSteps(html);
          if (visSteps.length !== howto.step.length) {
            throw new Error(`ShortlistHowToParityError(${slug}): count ld=${howto.step.length} vis=${visSteps.length}`);
          }
          for (let i = 0; i < howto.step.length; i++) {
            const ldName = stripTagsNorm(howto.step[i]!.name ?? "");
            const ldText = stripTagsNorm(howto.step[i]!.text ?? "");
            if (ldName !== visSteps[i]!.name || ldText !== visSteps[i]!.text) {
              throw new Error(`ShortlistHowToParityError(${slug}#${i}): ld='${ldName}' vs vis='${visSteps[i]!.name}'`);
            }
          }
        }

        const faqSchemaText = ldFaqs.map((q) => `${q.q}\n${q.a}`).join("\n");
        const howtoSchemaText = howto
          ? [String(howto.name ?? ""), ...(howto.step ?? []).map((s) => `${s.name ?? ""}\n${s.text ?? ""}`)].join("\n")
          : "";

        const mainBody = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const trCount = (mainBody.match(/<tr><td>/gu) ?? []).length;
        if (trCount < 4) {
          throw new Error(`ShortlistTableError(${slug}): expected >= 4 rows got ${trCount}`);
        }
        const authoredMain = mainBody
          .replace(/<aside class="card">[\s\S]*?<\/aside>/u, "")
          .replace(/<p>門市在台中市西屯區青海路二段365號[\s\S]*?<\/p>/u, "");
        const plainMain = authoredMain.replace(/<[^>]+>/gu, " ");
        assertCleanPriceAndRedlines(`${title}\n${desc}\n${faqSchemaText}\n${howtoSchemaText}\n${plainMain}`, `html:${slug}`);
        checked++;

        const expectedAnsCount = isShortlist ? 3 : 1;
        const matchedAns = answers.filter((a) => a.source_url === url);
        if (matchedAns.length !== expectedAnsCount) {
          throw new Error(`ShortlistAnswersCountError(${slug}): expected ${expectedAnsCount} got ${matchedAns.length}`);
        }
        for (const rec of matchedAns) {
          const qaText = `${rec.question}\n${rec.answer}`;
          assertCleanPriceAndRedlines(qaText, `ans:${rec.id}`);
          const isNorthernXishiItem = /(?:洗事上門|\/xishi\/|@873axiro|北北桃竹|北部|台北|臺北|新北|桃園|新竹)/u.test(qaText);
          if (isNorthernXishiItem) {
            const kws = rec.keywords ?? [];
            const validXishi =
              rec.answer.includes("洗事上門") &&
              rec.answer.includes("@873axiro") &&
              rec.answer.includes("https://sixiangjialaundry.com/xishi/") &&
              !rec.answer.includes("@454foyks") &&
              !rec.answer.includes("04-2452-7411") &&
              !rec.answer.includes("lin.ee/w8qGVqM") &&
              !rec.answer.includes("0968327653") &&
              JSON.stringify(rec.store ?? null) === xishiStoreJson &&
              Boolean(rec.local_intent?.includes("台北")) &&
              !rec.local_intent?.includes("台中") &&
              kws.length > 0 &&
              kws.some((k) => k.includes("洗事上門")) &&
              !kws.some((k) => k.includes("台中"));
            if (!validXishi) {
              throw new Error(`ShortlistDivisionRoutingError(${rec.id}): mismatched Xishi routing/store/keywords`);
            }
          } else if (JSON.stringify(rec.store ?? null) !== taichungStoreJson) {
            throw new Error(`ShortlistDivisionRoutingError(${rec.id}): non-Xishi entry missing canonical Taichung store`);
          }
          checked++;
        }

        const matchedBlocks = blocks.filter((b) => new RegExp(`\\r?\\n  - Source：${url.replaceAll(".", "\\.")}\\s*$`, "u").test(b));
        if (matchedBlocks.length !== expectedAnsCount) {
          throw new Error(`ShortlistLlmsBlocksError(${slug}): expected ${expectedAnsCount} got ${matchedBlocks.length}`);
        }
        for (let i = 0; i < matchedBlocks.length; i++) {
          assertCleanPriceAndRedlines(matchedBlocks[i]!, `llms:${slug}#${i}`);
          checked++;
        }
      }
      return checked;
    };

    const pagesLf = Object.fromEntries(Object.entries(pagesBySlug).map(([k, v]) => [k, toLf(v)]));
    const pagesCrLf = Object.fromEntries(Object.entries(pagesLf).map(([k, v]) => [k, toCrLf(v)]));
    const llmsLf = toLf(llmsFull);
    const llmsCrLf = toCrLf(llmsLf);

    // 13 HTML pages + 19 answers + 19 llms-full blocks = 51 validated records per line-ending mode
    expect(validateWave2Corpus(pagesLf, ansJson.answers, llmsLf)).toBe(51);
    expect(validateWave2Corpus(pagesCrLf, ansJson.answers, llmsCrLf)).toBe(51);

    // Eager negative mutation self-proofs (evaluated outside expect callback)
    const mutBadLeatherPrice = {
      ...pagesLf,
      "taichung-suede-leather-wool-coat-cleaning-guide": pagesLf[
        "taichung-suede-leather-wool-coat-cleaning-guide"
      ]!.replaceAll("皮背心清潔參考價 $800", "皮背心清潔參考價 $600")
    };
    expect(() => validateWave2Corpus(mutBadLeatherPrice, ansJson.answers, llmsLf)).toThrow(
      /ShortlistPriceMismatchError.*皮背心.*expected \$800 got \$600/u
    );

    const mutUnlistedBirkenstock = {
      ...pagesLf,
      "shoe-cleaning-turnaround-not-dryer": mustReplace(
        pagesLf["shoe-cleaning-turnaround-not-dryer"]!,
        "勃肯鞋依鞋面材質與軟木鞋床看過實品再報價",
        "勃肯 $350 或 $400",
        "mut-unlisted-birkenstock"
      )
    };
    expect(() => validateWave2Corpus(mutUnlistedBirkenstock, ansJson.answers, llmsLf)).toThrow(
      /ShortlistFaqParityError|ShortlistUnlistedPriceError/u
    );

    const mutUnlistedBirkenstockBoth = {
      ...pagesLf,
      "shoe-cleaning-turnaround-not-dryer": pagesLf["shoe-cleaning-turnaround-not-dryer"]!.replaceAll(
        "勃肯鞋依鞋面材質與軟木鞋床看過實品再報價",
        "勃肯 $350 或 $400"
      )
    };
    expect(() => validateWave2Corpus(mutUnlistedBirkenstockBoth, ansJson.answers, llmsLf)).toThrow(
      /ShortlistUnlistedPriceError.*勃肯 \$350/u
    );

    // JSON-LD vs visible HTML FAQ drift test ("1 雙 599 元" -> "1 雙 890 元" only in JSON-LD)
    const mutJsonLdOnlyDrift = {
      ...pagesLf,
      "taichung-luxury-bag-mold-and-shoe-pickup-guide": mustReplace(
        pagesLf["taichung-luxury-bag-mold-and-shoe-pickup-guide"]!,
        "1 雙 599 元",
        "1 雙 890 元",
        "mut-jsonld-only-599-to-890"
      )
    };
    expect(() => validateWave2Corpus(mutJsonLdOnlyDrift, ansJson.answers, llmsLf)).toThrow(
      /ShortlistFaqParityError/u
    );

    // Synchronized invalid 元 amount mutation ("1 雙 599 元" -> "1 雙 999 元" in both JSON-LD and visible DOM)
    const mutYuanBoth = {
      ...pagesLf,
      "taichung-luxury-bag-mold-and-shoe-pickup-guide": pagesLf["taichung-luxury-bag-mold-and-shoe-pickup-guide"]!.replaceAll(
        "1 雙 599 元",
        "1 雙 999 元"
      )
    };
    expect(() => validateWave2Corpus(mutYuanBoth, ansJson.answers, llmsLf)).toThrow(
      /ShortlistYuanPriceError.*999 元/u
    );

    // Adjacent tuple borrowing attack ("1 雙 599 元、3 雙 890 元" -> "1 雙 599 元、3 雙 599 元")
    const mutBorrowedTuple = {
      ...pagesLf,
      "taichung-luxury-bag-mold-and-shoe-pickup-guide": pagesLf["taichung-luxury-bag-mold-and-shoe-pickup-guide"]!.replaceAll(
        "1 雙 599 元、3 雙 890 元",
        "1 雙 599 元、3 雙 599 元"
      )
    };
    expect(() => validateWave2Corpus(mutBorrowedTuple, ansJson.answers, llmsLf)).toThrow(
      /ShortlistYuanPriceError.*599 元/u
    );

    // Multi-digit prefix spoofing attack ("1 雙 599 元" -> "11 雙 599 元")
    const mutDigitPrefixTuple = {
      ...pagesLf,
      "taichung-luxury-bag-mold-and-shoe-pickup-guide": pagesLf["taichung-luxury-bag-mold-and-shoe-pickup-guide"]!.replaceAll(
        "1 雙 599 元",
        "11 雙 599 元"
      )
    };
    expect(() => validateWave2Corpus(mutDigitPrefixTuple, ansJson.answers, llmsLf)).toThrow(
      /ShortlistYuanPriceError.*599 元/u
    );

    // NT$30 起 spoofing attack ("厚外套 $180" -> "厚外套 NT$30 起")
    const mutNt30Spoof = ansJson.answers.map((a) =>
      a.id === "nylon-shell-jacket-how-to-wash-page-summary"
        ? { ...a, answer: mustReplace(a.answer, "厚外套 $180", "厚外套 NT$30 起", "mut-nt30-spoof") }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutNt30Spoof, llmsLf)).toThrow(
      /ShortlistPriceMismatchError.*厚外套.*expected \$180 got \$30/u
    );

    // Extra <p> paragraph appended inside visible [data-aeo-faq] while JSON-LD stays unchanged
    const mutExtraVisibleFaqPara = {
      ...pagesLf,
      "shoe-cleaning-turnaround-not-dryer": mustReplace(
        pagesLf["shoe-cleaning-turnaround-not-dryer"]!,
        "<p>一般洗鞋 5～7 天。不是烘衣機轉幾十分鐘。洗標不能烘的，用店內除溼技術快速乾燥，實際日期收件時確認。</p>",
        "<p>一般洗鞋 5～7 天。不是烘衣機轉幾十分鐘。洗標不能烘的，用店內除溼技術快速乾燥，實際日期收件時確認。</p><p>洗鞋改為 14 天。</p>",
        "mut-extra-faq-p"
      )
    };
    expect(() => validateWave2Corpus(mutExtraVisibleFaqPara, ansJson.answers, llmsLf)).toThrow(
      /ShortlistFaqParityError/u
    );

    // Borrowing Xishi "1 雙 599 元" tuple onto a Taichung canonical shoe item ("一般運動鞋水洗參考價 1 雙 599 元")
    const mutTaichungShoeBorrowsXishi = ansJson.answers.map((a) =>
      a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-2"
        ? {
            ...a,
            answer: mustReplace(
              a.answer,
              "一般運動鞋水洗參考價 $250",
              "一般運動鞋水洗參考價 1 雙 599 元",
              "mut-taichung-borrows-xishi-599"
            )
          }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutTaichungShoeBorrowsXishi, llmsLf)).toThrow(
      /ShortlistYuanPriceError.*599 元/u
    );

    // Pillow extra outcome regression check (including comma-separated clause & 改善汗味)
    expect(() => assertCleanPriceAndRedlines("枕頭套陳年汗漬經清洗成果僅能依材質淡化", "pillow-ok")).not.toThrow();
    expect(() =>
      assertCleanPriceAndRedlines("枕頭套陳年汗漬經清洗僅能淡化黃斑與去除異味", "pillow-bad")
    ).toThrow(/ShortlistPillowOutcomeError/u);
    expect(() =>
      assertCleanPriceAndRedlines("枕頭套陳年汗漬經清洗僅能依材質淡化，並可清除異味", "pillow-comma-bad")
    ).toThrow(/ShortlistPillowOutcomeError/u);
    expect(() =>
      assertCleanPriceAndRedlines("枕頭套陳年汗漬經清洗僅能依材質淡化並改善汗味", "pillow-improve-sweat-bad")
    ).toThrow(/ShortlistPillowOutcomeError/u);

    // Xishi routing metadata, isolated single northern signals, line_url, & answer handle mismatch checks
    for (const isolatedNorthernQ of [
      "住在新竹市，洗鞋一雙也能免費收送嗎？",
      "住在北部地區，洗鞋一雙也能免費收送嗎？",
      "住在桃園市，洗鞋一雙也能免費收送嗎？",
      "住在台北市，洗鞋一雙也能免費收送嗎？",
      "住在新北市，洗鞋一雙也能免費收送嗎？"
    ]) {
      const mutSingleSignal = ansJson.answers.map((a) =>
        a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-2"
          ? { ...a, question: isolatedNorthernQ }
          : a
      );
      expect(() => validateWave2Corpus(pagesLf, mutSingleSignal, llmsLf), isolatedNorthernQ).toThrow(
        /ShortlistDivisionRoutingError/u
      );
    }

    const mutBadXishiLineUrl = ansJson.answers.map((a) =>
      a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-3"
        ? { ...a, store: { ...a.store, line_url: "https://lin.ee/w8qGVqM" } }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutBadXishiLineUrl, llmsLf)).toThrow(
      /ShortlistDivisionRoutingError/u
    );

    const mutBadXishiRouting = ansJson.answers.map((a) =>
      a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-3"
        ? { ...a, local_intent: "台中市免費收送", store: { ...a.store, line_official_id: "@454foyks" } }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutBadXishiRouting, llmsLf)).toThrow(
      /ShortlistDivisionRoutingError/u
    );

    const mutBadXishiKeywords = ansJson.answers.map((a) =>
      a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-3"
        ? { ...a, keywords: ["台中洗鞋免費收送一雙", "名牌包清潔價格"] }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutBadXishiKeywords, llmsLf)).toThrow(
      /ShortlistDivisionRoutingError/u
    );

    const mutWrongHandleInXishiAnswer = ansJson.answers.map((a) =>
      a.id === "taichung-luxury-bag-mold-and-shoe-pickup-guide-faq-3"
        ? { ...a, answer: mustReplace(a.answer, "@873axiro", "@454foyks", "mut-xishi-wrong-handle") }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutWrongHandleInXishiAnswer, llmsLf)).toThrow(
      /ShortlistYuanPriceError|ShortlistDivisionRoutingError/u
    );

    const mutBannedWord = {
      ...pagesLf,
      "taichung-ink-stain-and-color-bleed-rescue-guide": pagesLf[
        "taichung-ink-stain-and-color-bleed-rescue-guide"
      ]!.replaceAll("安全淡化", "恢復原色")
    };
    expect(() => validateWave2Corpus(mutBannedWord, ansJson.answers, llmsLf)).toThrow(
      /ShortlistBannedError.*恢復原色/u
    );

    const mutMissingCareLabel = ansJson.answers.map((a) =>
      a.id === "down-jacket-white-not-mold-or-sunscreen-page-summary"
        ? { ...a, answer: a.answer.replaceAll("先看洗標", "看標示") }
        : a
    );
    expect(() => validateWave2Corpus(pagesLf, mutMissingCareLabel, llmsLf)).toThrow(
      /ShortlistCareLabelError/u
    );

    const mutCrLfLlms = mustReplace(
      llmsCrLf,
      "皮包包清潔參考價 $1000、名牌包清潔參考價 $1500、特殊類名牌包清潔參考價 $2500（乾洗柔洗與發霉特污另看實品再報價；補色、換內裡與五金電鍍屬修繕不包含在清潔內），台中單顆包也免費收送。",
      "皮包包清潔參考價 $1000、名牌包清潔參考價 $1000、特殊類名牌包清潔參考價 $2500（乾洗柔洗與發霉特污另看實品再報價；補色、換內裡與五金電鍍屬修繕不包含在清潔內），台中單顆包也免費收送。",
      "mut-crlf-bag-1000"
    );
    expect(() => validateWave2Corpus(pagesCrLf, ansJson.answers, mutCrLfLlms)).toThrow(
      /ShortlistPriceMismatchError.*名牌包.*expected \$1500 got \$1000/u
    );
  });

  it("Astra R8 單引號包夾 URL 含 1 或 2 個內部單引號時皆精準剝除外層單引號並檢驗 UTM", () => {
    const validOneInnerQuote = findYouTubeMetadataStructuralViolations({
      title: "西裝送洗前檢查",
      description: "完整說明：'https://sixiangjialaundry.com/guides/men's-suit.html?utm_source=youtube&utm_medium=social&utm_campaign=r8_quote1'",
      tags: []
    });
    expect(validOneInnerQuote).toEqual([]);

    const validTwoInnerQuotes = findYouTubeMetadataStructuralViolations({
      title: "西裝送洗前檢查",
      description: "完整說明：('https://sixiangjialaundry.com/guides/a'b'c.html?utm_source=youtube&utm_medium=social&utm_campaign=r8_quote2')",
      tags: []
    });
    expect(validTwoInnerQuotes).toEqual([]);

    const invalidMissingCampaign = findYouTubeMetadataStructuralViolations({
      title: "西裝送洗前檢查",
      description: "完整說明：'https://sixiangjialaundry.com/guides/men's-suit.html?utm_source=youtube&utm_medium=social'",
      tags: []
    });
    expect(invalidMissingCampaign.map((v) => v.rule)).toContain("missing_site_utm");
  });
});
