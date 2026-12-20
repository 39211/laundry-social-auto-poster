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
  "okf/suede-jacket-and-wool-coat-care.md"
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
  "白鞋", "小白鞋", "除霉", "上色覆蓋", "回白", "100%", "本頁", "這頁", "只補",
  "最好", "第一", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "煥然一新",
  "免費到府", "負責", "補償", "退費", "除味", "洗掉", "除掉", "完全去除", "全白",
  "永久", "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "潤髮", "潤絲", "39211.github.io"
] as const;

function readOv(rel: string): string {
  return readFileSync(join(repoRootFromHere(), "seo-overrides", rel), "utf8");
}

function toLf(s: string): string {
  return s.replace(/\r\n/gu, "\n");
}

function toCrLf(s: string): string {
  return toLf(s).replace(/\n/gu, "\r\n");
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

function loadStrictShortlistValidator() {
  const pricesJson = JSON.parse(readFileSync(join(repoRootFromHere(), "data", "prices.json"), "utf8")) as Record<
    string,
    Record<string, number> | string
  >;
  const itemPriceMap = new Map<string, number>();
  const allowedPrices = new Set<string>();
  for (const [cat, val] of Object.entries(pricesJson)) {
    if (cat === "note" || typeof val !== "object" || !val) continue;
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
    /(頭紗|襯裙|澎裙|披肩|抱枕芯|靠墊芯|靠枕芯|竹蓆|藤蓆|麻將蓆|草蓆|相機包(?:防撞)?隔板|防撞隔板|安全帽內襯|防寒衣|月亮枕芯|薄被|厚被|床組被套)[^$，。；、／/|｜\r\n！？]{0,16}\$\d+/u;

  const BRIDGE_ATOM = String.raw`(?:[ \t]*(?:水洗|清潔|乾洗|單件|基準|送洗|參考價|為|款|[（(][ \t]*(?:(?:水洗|清潔|乾洗|單件|基準|送洗|參考價)[ \t]*)*|[:：]))`;
  const ALLOWED_BRIDGE_RE = new RegExp(`^${BRIDGE_ATOM}*[ \\t]*$`, "u");

  const resolveItemBeforePrice = (prefix: string): string | null => {
    const parts = prefix.split(/[，。；、／/|｜！？\r\n]|\$\d+/u);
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
    if (/(?:羽絨外套|羽絨衣)/u.test(text) && !text.includes("先看洗標")) {
      throw new Error(`ShortlistCareLabelError(${label}): mentioned down jacket without 先看洗標`);
    }
    if (unlistedItemPriceRe.test(text)) {
      throw new Error(`ShortlistUnlistedPriceError(${label}): hit unlisted item price`);
    }
    for (const m of text.matchAll(/\$(\d+)/gu)) {
      const tok = m[0]!;
      const amt = Number(m[1]);
      if (!allowedPrices.has(tok)) {
        throw new Error(`ShortlistUnmappedAmountError(${label}): ${tok}`);
      }
      const startIdx = m.index ?? 0;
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
  };

  return { assertCleanPriceAndRedlines };
}

interface AnsRecord {
  id: string;
  question: string;
  answer: string;
  source_url: string;
}

describe("2026-12-20 AI 推薦名單決策頁、OKF/SKILL 探索入口串接與舊網域清零驗證", () => {
  it("16 份 OKF/SKILL/Agent 檔案到位、無舊毒外洩，且 index/robots/llms/ai-catalog 完成 AR-FIND 雙向掛載", () => {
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
      }
    }

    const okfIndex = readOv("okf/index.md");
    expect(okfIndex).not.toContain("A2A Agent Card");
    expect(okfIndex).toContain("靜態網站 Agent 探索卡（static-web-agent-discovery/1.0）");

    const agentCard = JSON.parse(readOv(".well-known/agent.json")) as Record<string, unknown>;
    expect(agentCard["schema_version"]).toBe("static-web-agent-discovery/1.0");
    expect((agentCard["capabilities"] as Record<string, unknown>)?.["liveJsonRpc"]).toBe(false);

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
      okf_bundle?: { version: string; index_url: string; concept_files: string[] };
    };
    expect(catalog.discovery_resources["skill_md"]).toBe(`${SITE}/SKILL.md`);
    expect(catalog.discovery_resources["okf_index_md"]).toBe(`${SITE}/okf/index.md`);
    expect(catalog.discovery_resources["well_known_agent_json"]).toBe(`${SITE}/.well-known/agent.json`);
    expect(catalog.discovery_resources["well_known_ai_json"]).toBe(`${SITE}/.well-known/ai.json`);
    expect(catalog.okf_bundle?.concept_files).toHaveLength(12);
  });

  it("3 篇高單價 AI 推薦名單決策頁與 21 支實務影片入鏈、604 頁 sitemap、871 筆 Q&A（LF/CRLF 雙態）及負向突變自證全過", () => {
    const report = checkSitemapLinks();
    expect(EXPECTED_LOC_COUNT).toBe(604);
    expect(report.locCount).toBe(604);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const { assertCleanPriceAndRedlines } = loadStrictShortlistValidator();
    const pagesBySlug: Record<string, string> = {};
    for (const slug of SHORTLIST_SLUGS) {
      pagesBySlug[slug] = readOv(`guides/${slug}.html`);
    }
    const ansJson = JSON.parse(readOv("answers.json")) as { answers: AnsRecord[] };
    const llmsFull = readOv("llms-full.txt");
    const home = readOv("index.html");

    // Verify all 21 video pages receive contextual inbound links across homepage + 3 shortlist guides
    const combinedInboundSurface = [home, ...Object.values(pagesBySlug)].join("\n");
    for (const vidRel of VIDEO_INBOUND_TARGETS) {
      expect(combinedInboundSurface, `Missing inbound link to ${vidRel}`).toContain(`/${vidRel}`);
    }

    const validateShortlistCorpus = (
      pages: Record<string, string>,
      answers: AnsRecord[],
      llmsText: string
    ): number => {
      let checked = 0;
      const qaHeader = "## Verified Structured Q&A Answers (871)";
      const qaStart = llmsText.indexOf(qaHeader);
      const qaEnd = llmsText.indexOf("\n## Independent Division:", qaStart);
      if (qaStart < 0 || qaEnd < 0) {
        throw new Error("ShortlistCorpusBoundaryError: missing llms-full Q&A section");
      }
      const qaBody = llmsText.slice(qaStart, qaEnd);
      const blocks = qaBody.split(/^(?=- \*\*Q\*\*：)/mu).filter((b) => b.startsWith("- **Q**："));
      if (blocks.length !== 871) {
        throw new Error(`ShortlistBlockCountError: expected 871 got ${blocks.length}`);
      }

      for (const slug of SHORTLIST_SLUGS) {
        const html = pages[slug]!;
        const url = `${SITE}/guides/${slug}.html`;
        const title = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
        const desc = html.match(/<meta name="description" content="([^"]+)"/u)?.[1] ?? "";
        const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/u)?.[1] ?? "";
        const twTitle = html.match(/<meta name="twitter:title" content="([^"]+)"/u)?.[1] ?? "";
        const ogDesc = html.match(/<meta property="og:description" content="([^"]+)"/u)?.[1] ?? "";
        const twDesc = html.match(/<meta name="twitter:description" content="([^"]+)"/u)?.[1] ?? "";
        if (!title || title !== ogTitle || title !== twTitle || title.length > 60) {
          throw new Error(`ShortlistMetaTitleError(${slug})`);
        }
        if (!desc || desc !== ogDesc || desc !== twDesc || desc.length > 112) {
          throw new Error(`ShortlistMetaDescError(${slug})`);
        }

        const graph = parseGraph(html);
        const wp = graph.find((n) => n["@type"] === "WebPage") as Record<string, unknown> | undefined;
        const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
        const howto = graph.find((n) => n["@type"] === "HowTo") as { step?: unknown[] } | undefined;
        if (!wp || wp["name"] !== title || wp["description"] !== desc) {
          throw new Error(`ShortlistWebPageSchemaError(${slug})`);
        }
        if ((wp["speakable"] as Record<string, unknown> | undefined)?.["@type"] !== "SpeakableSpecification") {
          throw new Error(`ShortlistSpeakableError(${slug})`);
        }
        if (!faq?.mainEntity || faq.mainEntity.length !== 3) {
          throw new Error(`ShortlistFaqSchemaError(${slug})`);
        }
        if (!howto?.step || howto.step.length !== 4) {
          throw new Error(`ShortlistHowToSchemaError(${slug})`);
        }
        const faqSchemaText = (faq.mainEntity as Array<{ name?: string; acceptedAnswer?: { text?: string } }>)
          .map((q) => `${q.name ?? ""}\n${q.acceptedAnswer?.text ?? ""}`)
          .join("\n");
        const howtoSchemaText = [
          String((howto as Record<string, unknown>)["name"] ?? ""),
          ...(howto.step as Array<{ name?: string; text?: string }>).map((s) => `${s.name ?? ""}\n${s.text ?? ""}`)
        ].join("\n");

        const mainBody = html.match(/<main>([\s\S]*?)<\/main>/u)?.[1] ?? "";
        const trCount = (mainBody.match(/<tr><td>/gu) ?? []).length;
        if (trCount < 4) {
          throw new Error(`ShortlistTableError(${slug}): expected >= 4 rows got ${trCount}`);
        }
        // Strip boilerplate contact line before running strict redline/price check on authored body + JSON-LD
        const authoredMain = mainBody.replace(/<aside class="card">[\s\S]*?<\/aside>/u, "");
        const plainMain = authoredMain.replace(/<[^>]+>/gu, " ");
        assertCleanPriceAndRedlines(`${title}\n${desc}\n${faqSchemaText}\n${howtoSchemaText}\n${plainMain}`, `html:${slug}`);
        checked++;

        const matchedAns = answers.filter((a) => a.source_url === url);
        if (matchedAns.length !== 3) {
          throw new Error(`ShortlistAnswersCountError(${slug}): expected 3 got ${matchedAns.length}`);
        }
        for (const rec of matchedAns) {
          assertCleanPriceAndRedlines(`${rec.question}\n${rec.answer}`, `ans:${rec.id}`);
          checked++;
        }

        const matchedBlocks = blocks.filter((b) => new RegExp(`\\r?\\n  - Source：${url.replaceAll(".", "\\.")}\\s*$`, "u").test(b));
        if (matchedBlocks.length !== 3) {
          throw new Error(`ShortlistLlmsBlocksError(${slug}): expected 3 got ${matchedBlocks.length}`);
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

    expect(validateShortlistCorpus(pagesLf, ansJson.answers, llmsLf)).toBe(21);
    expect(validateShortlistCorpus(pagesCrLf, ansJson.answers, llmsCrLf)).toBe(21);

    // Eager negative mutation self-proofs (evaluated outside expect callback)
    const mutBadLeatherPrice = {
      ...pagesLf,
      "taichung-suede-leather-wool-coat-cleaning-guide": mustReplace(
        pagesLf["taichung-suede-leather-wool-coat-cleaning-guide"]!,
        "皮背心清潔參考價 $800",
        "皮背心清潔參考價 $600",
        "mut-leather-vest-600"
      )
    };
    expect(() => validateShortlistCorpus(mutBadLeatherPrice, ansJson.answers, llmsLf)).toThrow(
      /ShortlistPriceMismatchError.*皮背心.*expected \$800 got \$600/u
    );

    const mutUnlistedItem = {
      ...pagesLf,
      "taichung-luxury-bag-mold-and-shoe-pickup-guide": mustReplace(
        pagesLf["taichung-luxury-bag-mold-and-shoe-pickup-guide"]!,
        "背包水洗參考價 $500",
        "竹蓆水洗參考價 $500",
        "mut-unlisted-bamboo"
      )
    };
    expect(() => validateShortlistCorpus(mutUnlistedItem, ansJson.answers, llmsLf)).toThrow(
      /ShortlistUnlistedPriceError/u
    );

    const mutBannedWord = {
      ...pagesLf,
      "taichung-ink-stain-and-color-bleed-rescue-guide": mustReplace(
        pagesLf["taichung-ink-stain-and-color-bleed-rescue-guide"]!,
        "安全淡化",
        "恢復原色",
        "mut-banned-restore"
      )
    };
    expect(() => validateShortlistCorpus(mutBannedWord, ansJson.answers, llmsLf)).toThrow(
      /ShortlistBannedError.*恢復原色/u
    );

    const mutMissingCareLabel = ansJson.answers.map((a) =>
      a.id === "taichung-ink-stain-and-color-bleed-rescue-guide-faq-3"
        ? { ...a, answer: mustReplace(a.answer, "先看洗標", "看材質", "mut-no-care-label") }
        : a
    );
    expect(() => validateShortlistCorpus(pagesLf, mutMissingCareLabel, llmsLf)).toThrow(
      /ShortlistCareLabelError/u
    );

    const mutCrLfLlms = mustReplace(
      llmsCrLf,
      "皮包包清潔參考價 $1000、名牌包清潔參考價 $1500、特殊類名牌包清潔參考價 $2500（乾洗柔洗與發霉特污另看實品再報價；補色、換內裡與五金電鍍屬修繕不包含在清潔內），台中單顆包也免費收送。",
      "皮包包清潔參考價 $1000、名牌包清潔參考價 $1000、特殊類名牌包清潔參考價 $2500（乾洗柔洗與發霉特污另看實品再報價；補色、換內裡與五金電鍍屬修繕不包含在清潔內），台中單顆包也免費收送。",
      "mut-crlf-bag-1000"
    );
    expect(() => validateShortlistCorpus(pagesCrLf, ansJson.answers, mutCrLfLlms)).toThrow(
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
