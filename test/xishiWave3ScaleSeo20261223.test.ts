import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed } from "../scripts/check-sitemap-links";
import { generatePublicSite, XISHI_LLMS_JSONL_RECORDS } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = "https://sixiangjialaundry.com";
const OA_MESSAGE_URL = "oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B";
const HANDBOOK_PDF_NAME = "xishi-taiwan-mail-in-shoe-care-handbook-2026.pdf";
const SHARED_CSS_REL = "seo-overrides/assets/xishi/xishi-page.css";
const TOOL3_FILE = "shoe-pickup-date-and-turnaround-planner.html";
const TOOL4_FILE = "sneaker-brand-material-cleaning-finder.html";

const WAVE1_13_FILES = [
  "index.html",
  "taipei-new-taipei-shoe-pickup.html",
  "taoyuan-shoe-pickup.html",
  "hsinchu-zhubei-concierge-shoe-pickup.html",
  "inspection-quote-and-free-box-guide.html",
  "shoe-pickup-price-and-package-calculator.html",
  "courier-shoe-cleaning-vs-local-shop.html",
  "suede-mesh-leather-sneaker-mail-in-care.html",
  "no-box-packaging-and-sf-pickup-guide.html",
  "shoe-yellowing-and-sole-oxidation-limit.html",
  "elder-and-busy-family-shoe-pickup.html",
  "other-pairs-quote-and-return-protection.html",
  "service-area-and-island-policy.html"
] as const;

const WAVE2_12_FILES = [
  "kaohsiung-shoe-pickup.html",
  "tainan-shoe-pickup.html",
  "taichung-mail-in-shoe-pickup-vs-store.html",
  "keelung-yilan-rainy-shoe-pickup.html",
  "central-south-changhua-chiayi-shoe-pickup.html",
  "miaoli-pingtung-hualien-taitung-shoe-pickup.html",
  "shoe-material-and-damage-risk-triage-tool.html",
  "designer-sneaker-and-luxury-shoe-mail-in-care.html",
  "rain-mud-mold-and-odor-shoe-mail-in-rescue.html",
  "basketball-running-and-trail-shoe-mail-in-cleaning.html",
  "kids-school-and-family-bulk-shoe-pickup-guide.html",
  "mail-in-shoe-cleaning-brand-comparison-taiwan.html"
] as const;

const WAVE3_NEW_42_FILES = [
  "adidas-samba-gazelle-spezial-suede-mail-in-care.html",
  "adidas-stan-smith-superstar-ultraboost-mail-in-care.html",
  "asics-kayano-gel-nyc-retro-runner-mail-in-care.html",
  "birkenstock-cork-suede-sandal-mail-in-care.html",
  "coffee-tea-oil-hotpot-stain-on-sneakers-mail-in.html",
  "college-dorm-renter-3-pair-shoe-pickup-guide.html",
  "converse-1970s-canvas-foxing-mail-in-care.html",
  "corporate-team-club-bulk-6-to-20-pairs-shoe-pickup.html",
  "dr-martens-leather-boot-mail-in-care.html",
  "grass-mud-red-clay-asphalt-stain-shoe-mail-in.html",
  "gym-badminton-tennis-indoor-court-shoe-mail-in.html",
  "hoka-clifton-bondi-thick-sole-mail-in-care.html",
  "hsinchu-city-east-north-zhudong-shoe-pickup.html",
  "hsinchu-zhubei-hsr-science-park-shoe-pickup.html",
  "jeans-indigo-dye-transfer-on-suede-sneakers-mail-in.html",
  "kaohsiung-fengshan-sanmin-lingya-qianzhen-shoe-pickup.html",
  "kaohsiung-zuoying-gushan-museum-shoe-pickup.html",
  "marathon-camping-outdoor-batch-shoe-pickup.html",
  "midsole-hydrolysis-and-aged-glue-self-check-guide.html",
  "new-balance-2002r-990-suede-mesh-mail-in-care.html",
  "new-balance-530-327-knit-mesh-mail-in-care.html",
  "new-taipei-banqiao-zhonghe-yonghe-shoe-pickup.html",
  "new-taipei-linkou-tamsui-xizhi-sanxia-shoe-pickup.html",
  "new-taipei-xindian-xinzhuang-sanchong-luzhou-shoe-pickup.html",
  "nike-air-force-1-dunk-leather-mail-in-care.html",
  "nike-air-max-vomero-jordan-mail-in-care.html",
  "on-cloud-running-shoe-mail-in-care.html",
  "salomon-xt6-gore-tex-trail-shoe-mail-in-care.html",
  TOOL3_FILE,
  TOOL4_FILE,
  "tainan-east-anping-yongkang-shoe-pickup.html",
  "tainan-stsp-shanhua-xinshi-shoe-pickup.html",
  "taipei-neihu-nangang-tech-park-shoe-pickup.html",
  "taipei-xinyi-daan-shoe-pickup.html",
  "taipei-zhongshan-songshan-shilin-tianmu-shoe-pickup.html",
  "taoyuan-district-bade-guishan-pingzhen-shoe-pickup.html",
  "taoyuan-zhongli-qingpu-hsr-shoe-pickup.html",
  "timberland-yellow-boot-nubuck-mail-in-care.html",
  "ugg-sheepskin-snow-boot-mail-in-care.html",
  "vans-old-skool-suede-canvas-mail-in-care.html",
  "vintage-secondhand-sneaker-first-clean-mail-in.html",
  "wedding-interview-dress-shoes-loafers-mail-in.html"
] as const;

const ALL_67_XISHI_FILES = [...WAVE1_13_FILES, ...WAVE2_12_FILES, ...WAVE3_NEW_42_FILES] as const;

const NEW_OKF_FILES = [
  "seo-overrides/okf/xishi-sneaker-brands-and-stain-care-index.md",
  "seo-overrides/okf/xishi-taiwan-districts-pickup-directory.md"
] as const;

const MAINLAND_19_COUNTIES = [
  "台北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "苗栗縣",
  "台中市", "彰化縣", "南投縣", "雲林縣", "嘉義市", "嘉義縣",
  "台南市", "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "台東縣"
] as const;

const EXCLUDED_6_ISLAND_CODES = [
  "澎湖縣", "金門縣", "連江縣", "屏東縣琉球鄉", "台東縣綠島鄉", "台東縣蘭嶼鄉"
] as const;

const EXPECTED_16_MODEL_KEYS = [
  "nb-2002r-990",
  "nb-530-327",
  "adidas-samba-gazelle",
  "adidas-stan-ultraboost",
  "nike-af1-dunk",
  "nike-airmax-vomero-jordan",
  "salomon-xt6",
  "hoka-clifton-bondi",
  "on-cloud",
  "asics-kayano-gel-nyc",
  "converse-1970s",
  "vans-old-skool",
  "timberland-yellow-boot",
  "dr-martens",
  "ugg-snow-boot",
  "birkenstock"
] as const;

const BANNED_48 = [
  "保證", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎", "防水", "賠",
  "退單", "不下水", "如新", "陰乾", "除霉", "上色覆蓋", "只補", "白鞋", "小白鞋",
  "不保證", "全新", "回白", "全白", "像新的", "像新的一樣", "煥然一新", "100%",
  "第一", "最好", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "洗掉",
  "除掉", "完全去除", "除味", "退費", "補償", "負責", "永久", "免費到府",
  "本頁", "這頁", "本店實拍", "潤髮", "潤絲"
] as const;

const WAVE4_EXTENDED_BANNED = [
  "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "39211.github.io", "符合CNS", "符合 CNS"
] as const;

const ALL_BANNED = [...BANNED_48, ...WAVE4_EXTENDED_BANNED] as const;

const ISOLATION_TOKENS = [
  "@454foyks", "04-2452-7411", "0968327653", "0968-327-653", "/go/line.html", "lin.ee/w8qGVqM"
] as const;

function readRel(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function readBuf(rel: string): Buffer {
  return readFileSync(join(ROOT, rel));
}

function toLf(text: string): string {
  return text.replace(/\r\n/gu, "\n");
}

const TAG_ATTRS_RE_SRC = `(?:[^>"']|"[^"]*"|'[^']*')*`;

function stripStyle(html: string): string {
  return html.replace(new RegExp(`<style\\b${TAG_ATTRS_RE_SRC}>[\\s\\S]*?<\\/style>`, "giu"), "");
}

function stripStyleAndScript(html: string): string {
  return stripStyle(html).replace(new RegExp(`<script\\b${TAG_ATTRS_RE_SRC}>[\\s\\S]*?<\\/script>`, "giu"), "");
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&nbsp;/gu, " ")
    .replace(/&#(\d+);/gu, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/gu, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

function normalizeInlineText(fragment: string): string {
  return decodeHtmlEntities(fragment.replace(/<[^>]+>/gu, "")).replace(/\s+/gu, " ").trim();
}

function extractJsonLdGraph(html: string): Array<Record<string, unknown>> {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u);
  if (!match?.[1]) throw new Error("Missing application/ld+json block");
  const parsed = JSON.parse(match[1]) as { "@graph"?: Array<Record<string, unknown>> };
  if (!Array.isArray(parsed["@graph"])) throw new Error("Missing JSON-LD @graph");
  return parsed["@graph"];
}

const INDEPENDENT_TOOL4_MODEL_MAP: Record<string, { risk: "ok" | "warn"; slug: string }> = {
  "nb-2002r-990": { risk: "warn", slug: "/xishi/new-balance-2002r-990-suede-mesh-mail-in-care.html" },
  "nb-530-327": { risk: "ok", slug: "/xishi/new-balance-530-327-knit-mesh-mail-in-care.html" },
  "adidas-samba-gazelle": { risk: "warn", slug: "/xishi/adidas-samba-gazelle-spezial-suede-mail-in-care.html" },
  "adidas-stan-ultraboost": { risk: "ok", slug: "/xishi/adidas-stan-smith-superstar-ultraboost-mail-in-care.html" },
  "nike-af1-dunk": { risk: "ok", slug: "/xishi/nike-air-force-1-dunk-leather-mail-in-care.html" },
  "nike-airmax-vomero-jordan": { risk: "warn", slug: "/xishi/nike-air-max-vomero-jordan-mail-in-care.html" },
  "salomon-xt6": { risk: "warn", slug: "/xishi/salomon-xt6-gore-tex-trail-shoe-mail-in-care.html" },
  "hoka-clifton-bondi": { risk: "ok", slug: "/xishi/hoka-clifton-bondi-thick-sole-mail-in-care.html" },
  "on-cloud": { risk: "ok", slug: "/xishi/on-cloud-running-shoe-mail-in-care.html" },
  "asics-kayano-gel-nyc": { risk: "ok", slug: "/xishi/asics-kayano-gel-nyc-retro-runner-mail-in-care.html" },
  "converse-1970s": { risk: "ok", slug: "/xishi/converse-1970s-canvas-foxing-mail-in-care.html" },
  "vans-old-skool": { risk: "warn", slug: "/xishi/vans-old-skool-suede-canvas-mail-in-care.html" },
  "timberland-yellow-boot": { risk: "warn", slug: "/xishi/timberland-yellow-boot-nubuck-mail-in-care.html" },
  "dr-martens": { risk: "ok", slug: "/xishi/dr-martens-leather-boot-mail-in-care.html" },
  "ugg-snow-boot": { risk: "warn", slug: "/xishi/ugg-sheepskin-snow-boot-mail-in-care.html" },
  "birkenstock": { risk: "warn", slug: "/xishi/birkenstock-cork-suede-sandal-mail-in-care.html" }
};

function decodePercentSafe(input: string): string {
  let out = input;
  for (let i = 0; i < 3; i++) {
    try {
      const next = out.replace(/(?:%[0-9a-fA-F]{2})+/gu, (seg) => {
        try {
          return decodeURIComponent(seg);
        } catch {
          return seg;
        }
      });
      if (next === out) break;
      out = next;
    } catch {
      break;
    }
  }
  return out;
}

function parseStartTagAttributes(tag: string): Map<string, string | true> {
  const attrs = new Map<string, string | true>();
  const start = tag.replace(/^<\s*[a-zA-Z0-9:-]+/u, "").replace(/\/?\s*>$/u, "");
  let i = 0;
  while (i < start.length) {
    while (i < start.length && /\s/u.test(start[i]!)) i++;
    if (i >= start.length) break;
    const nameStart = i;
    while (i < start.length && !/[\s=/>]/u.test(start[i]!)) i++;
    const name = start.slice(nameStart, i).toLowerCase();
    if (!name) {
      i++;
      continue;
    }
    while (i < start.length && /\s/u.test(start[i]!)) i++;
    if (start[i] !== "=") {
      attrs.set(name, true);
      continue;
    }
    i++;
    while (i < start.length && /\s/u.test(start[i]!)) i++;
    if (i >= start.length) {
      attrs.set(name, "");
      break;
    }
    const q = start[i];
    if (q === '"' || q === "'") {
      i++;
      const valStart = i;
      while (i < start.length && start[i] !== q) i++;
      attrs.set(name, decodeHtmlEntities(start.slice(valStart, i)));
      if (i < start.length) i++;
    } else {
      const valStart = i;
      while (i < start.length && !/[\s>]/u.test(start[i]!)) i++;
      attrs.set(name, decodeHtmlEntities(start.slice(valStart, i)));
    }
  }
  return attrs;
}

function assertFailClosedControl(tag: string, label: string): string[] {
  const errors: string[] = [];
  if (!tag) return [`${label}: element tag missing`];
  const attrs = parseStartTagAttributes(tag);
  if (!attrs.has("disabled")) errors.push(`${label}: missing native disabled attribute`);
  if (attrs.get("aria-disabled") !== "true") errors.push(`${label}: missing aria-disabled="true"`);
  return errors;
}

function findAffirmativeOfficialAuthClaims(text: string, label: string): string[] {
  const errors: string[] = [];
  const plain = stripStyleAndScript(text).replace(/<[^>]+>/gu, " ");
  const re = /(?:官方|原廠|品牌)(?:維修)?授權/gu;
  const directNegationRe =
    /(?:並非|不是|不具備|不具|未獲|沒有|並無|絕無|亦無|非經|(?<!毫)無(?!比|法|疑|奈|數|限|論|端|妨|須)|非(?!常|凡|但|議|難|法|洲))\s*(?:[A-Za-z0-9.&\s-]+(?:（[^）]{1,12}）|\([^)]{1,12}\))?(?:\s*或\s*(?:[A-Za-z0-9.&\s-]+)?)?)?(?:任何(?:鞋類)?品牌|品牌|原廠|官方)?\s*$/u;
  for (const m of plain.matchAll(re)) {
    const idx = m.index ?? 0;
    const beforeAll = plain.slice(Math.max(0, idx - 30), idx);
    const clauseBefore = beforeAll.split(/[。；！？，、\n]/u).at(-1) ?? beforeAll;
    const afterAll = plain.slice(idx + m[0].length, idx + m[0].length + 20);
    const isNegated = directNegationRe.test(clauseBefore);
    const isQuestion = /嗎\s*[？?]/u.test(afterAll) && /是/u.test(clauseBefore);
    if (!isNegated && !isQuestion) {
      errors.push(`${label}: affirmative official auth claim "${clauseBefore}${m[0]}"`);
    }
  }
  return errors;
}

const EXPECTED_PAIR_PRICES: Record<string, string> = { "1": "599", "3": "890", "5": "1190" };

function checkP16PricePairs(text: string, label: string, requireAllThree = false): string[] {
  const errors: string[] = [];
  const found = new Set<string>();
  for (const m of text.matchAll(/([135])\s*雙\s*NT\$\s*([0-9,]+)/gu)) {
    const idx = m.index ?? 0;
    const prefix = text.slice(Math.max(0, idx - 16), idx);
    const isMergedQtyPrefix =
      /(?:^|[^\d$])[13]\s*[、，／/]\s*$/u.test(prefix) && !/NT\$\s*[0-9,]+\s*[、，／/]\s*$/u.test(prefix);
    if (isMergedQtyPrefix) continue;
    const pairs = m[1]!;
    const rawNum = m[2]!.replace(/,/gu, "");
    const expected = EXPECTED_PAIR_PRICES[pairs];
    if (expected && rawNum !== expected) {
      errors.push(`${label}: wrong P16.1 price pair "${m[0]}" (expected NT$${expected})`);
    } else if (expected && rawNum === expected) {
      found.add(pairs);
    }
  }
  if (requireAllThree) {
    for (const p of ["1", "3", "5"]) {
      if (!found.has(p)) errors.push(`${label}: missing required P16.1 price pair for ${p} 雙`);
    }
  }
  return errors;
}

function checkNoBareTwdMoney(text: string, label: string): string[] {
  const errors: string[] = [];
  const re = /(?<!NT\$)(?<!\d)(?:599|890|1190|1,190|238|297)(?!\d)|\d+元/gu;
  for (const m of text.matchAll(re)) {
    errors.push(`${label}: missing NT$ currency prefix in "${m[0]}"`);
  }
  return errors;
}

function isXishiAnswerEntry(a: { division?: string; id?: string; source_url?: string }): boolean {
  return (
    a.division === "xishi" ||
    String(a.id ?? "").startsWith("xishi") ||
    String(a.source_url ?? "").includes("/xishi/")
  );
}

function getEnclosingSentence(text: string, startIdx: number, endIdx: number): string {
  let s = startIdx;
  while (s > 0 && !/[。；！？?!\n]/u.test(text[s - 1]!)) s--;
  let e = endIdx;
  while (e < text.length && !/[。；！？?!\n]/u.test(text[e]!)) e++;
  return text.slice(s, e);
}

function extractXishiGuardText(html: string): string {
  const parts: string[] = [];
  const metaRe = new RegExp(`<meta\\b${TAG_ATTRS_RE_SRC}>`, "giu");
  for (const m of html.matchAll(metaRe)) {
    const attrs = parseStartTagAttributes(m[0]);
    const key = String(attrs.get("name") ?? attrs.get("property") ?? "").toLowerCase();
    const content = attrs.get("content");
    if (typeof content === "string" && (key === "description" || key.startsWith("og:") || key.startsWith("twitter:"))) {
      parts.push(content);
    }
  }
  const scriptRe = new RegExp(`<script\\b(${TAG_ATTRS_RE_SRC})>([\\s\\S]*?)<\\/script>`, "giu");
  for (const m of html.matchAll(scriptRe)) {
    const attrs = parseStartTagAttributes(`<script ${m[1] ?? ""}>`);
    const typeVal = attrs.get("type");
    if (typeof typeVal === "string" && typeVal.trim().toLowerCase() === "application/ld+json" && m[2]) {
      parts.push(m[2]);
    }
  }
  const anyTagRe = new RegExp(`<\\/?[a-zA-Z0-9:-]+${TAG_ATTRS_RE_SRC}>`, "gu");
  const visible = decodeHtmlEntities(stripStyleAndScript(html).replace(anyTagRe, " "));
  parts.push(visible);
  return parts.join("\n");
}

function findXishiSundayWithoutHoliday(text: string, label: string): string[] {
  const errors: string[] = [];
  for (const rawSentence of text.split(/[。；！？?!\n]+/u)) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    for (const m of sentence.matchAll(/週日.{0,4}順延(?:至)?週一|順延(?:至)?週一/gu)) {
      const hasBoth = sentence.includes("公休") && /(?:下一個開放|順延至下一個)/u.test(sentence);
      if (!hasBoth) {
        errors.push(`${label}: sunday shift missing same-sentence holiday+next-open wording: "${sentence.replace(/\s+/gu, " ")}"`);
      }
      break;
    }
  }
  return errors;
}

function find1600AfterWithoutInclusive(text: string, label: string): string[] {
  const errors: string[] = [];
  for (const m of text.matchAll(/16:00\s*後/gu)) {
    const idx = m.index ?? 0;
    const immediateAfter = text.slice(idx + m[0].length, idx + m[0].length + 12);
    if (!/^\s*[（(]含整點[)）]/u.test(immediateAfter)) {
      const sentence = getEnclosingSentence(text, idx, idx + m[0].length);
      errors.push(`${label}: "16:00 後" missing (含整點) immediately after match: "${sentence.replace(/\s+/gu, " ").trim()}"`);
    }
  }
  return errors;
}

function hasValidSelfOwnerQualifier(before: string, after: string): boolean {
  if (/(?:不限|無須|無需|不用|免|非|不是|並非)(?:預約)?本人/u.test(before)) return false;
  if (/(?:不限|無須|無需|不用|免)(?:預約)?本人/u.test(after)) return false;
  if (/(?:非|不是|並非)(?:預約)?本人/u.test(after)) return false;
  const beforeClause = before.split(/[，、；：]/u).at(-1) ?? before;
  if (/(?:管理室|警衛|收發室|代寄|代交)[^。；！？\n]{0,8}(?:也可|亦可|皆可|均可|可|能)/u.test(beforeClause)) return false;
  const hasProxyContext = /(?:管理室|警衛|收發室|代寄|代交)/u.test(before);
  for (const bm of before.matchAll(/本人/gu)) {
    const idx = bm.index ?? 0;
    const pre = before.slice(Math.max(0, idx - 4), idx);
    const post = before.slice(idx + 2);
    if (/(?:非|不是|並非|非預約|不限|無須|無需|不用|免)$/u.test(pre)) continue;
    if (/^(?:不|非|無|未|沒|免|勿|別)/u.test(post)) continue;
    if (/(?:管理室|警衛|代交|代寄|代收)/u.test(post) && !/(?:不適用|不可|不提供|才|僅限|限預約本人)/u.test(post)) continue;
    if (hasProxyContext && !/(?:面交|當面|親交|親自|現場|交件)/u.test(post)) continue;
    return true;
  }
  return /(?:^|[^非不])限(?:預約)?本人(?:當面|面交|親交|現場|交件)/u.test(after);
}

function findFreeBoxWithoutInPerson(text: string, label: string): string[] {
  const errors: string[] = [];
  for (const m of text.matchAll(/免費帶(?:紙)?箱/gu)) {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 25), idx).split(/[。；！？?!\n]/u).at(-1) ?? "";
    const afterFull = text.slice(idx + m[0].length, idx + m[0].length + 40);
    const afterSentence = afterFull.split(/[。；！？?!\n]/u)[0] ?? "";
    const after = afterSentence.slice(0, 18);
    const afterClause = afterFull.match(/^[^。；！!\n]*[？?]/u);
    const fullSentence = before + m[0] + afterSentence;
    const isUnrestricted = /(?:不限|無須|無需|不用|免)(?:預約)?本人|非本人(?:面交)?也(?:可|能)/u.test(fullSentence);
    const beforeLocal = (before.split(/[，、；：]/u).at(-1) ?? before).slice(-12);
    const afterLocal = (after.split(/[，、；：]/u)[0] ?? "").slice(0, 8);
    const isNegated =
      !isUnrestricted &&
      (/(?:不適用|不可|不提供|無需|無須|無法)(?:使用|申請|勾選|請順豐|由順豐|提供|司機|現場|免費)*$/u.test(beforeLocal) ||
        /(?:無|沒有)(?:司機)?(?:現場)?$/u.test(beforeLocal) ||
        /^(?:[）)】]?\s*)?(?:不適用|不可|不提供)/u.test(afterLocal));
    const isQuestion = !isUnrestricted && Boolean(afterClause);
    const isTableHeader =
      (/\|\s*(?:司機)?$/u.test(before) && /^(?:規定|選項)?\s*\|/u.test(afterSentence)) ||
      (/^\s*(?:司機)?$/u.test(before) && /^(?:規定|選項)(?:（[^）\n]+）)?\s*$/u.test(afterSentence));
    const isGuideRef =
      !/(?:管理室|警衛|收發室|代寄|代交|也有|享有|具備|可勾選|可免費)/u.test(beforeLocal) &&
      (/(?:沒紙箱[・]?|價目與|打包與順豐|同意報價與|確認)$/u.test(before) ||
        /^(?:規則|與管理室|流程|與雨天|與防潮|與封箱|・雨天|資格(?:說明|檢核|確認))/u.test(after));
    const hasInPersonOwner = hasValidSelfOwnerQualifier(before, after);
    if (isUnrestricted || (!isNegated && !isQuestion && !isTableHeader && !isGuideRef && !hasInPersonOwner)) {
      errors.push(`${label}: 免費帶箱 missing 本人 qualifier in preceding 25 chars: "${before}${m[0]}"`);
    }
  }
  return errors;
}

function checkTextCompliance(text: string, label: string): string[] {
  const errors: string[] = [];
  const decoded = decodePercentSafe(text);
  const candidates = decoded === text ? [text] : [text, decoded];
  for (const candidate of candidates) {
    for (const tok of ISOLATION_TOKENS) {
      if (candidate.includes(tok)) {
        const msg = `${label}: isolation token ${tok}`;
        if (!errors.includes(msg)) errors.push(msg);
      }
    }
    if (candidate.includes("青海路")) {
      const msg = `${label}: isolation token 青海路`;
      if (!errors.includes(msg)) errors.push(msg);
    }
  }
  for (const w of ALL_BANNED) {
    if (text.includes(w)) errors.push(`${label}: banned word ${w}`);
  }
  return errors;
}

function extractAnchors(html: string): Array<{ href: string; cta: string | null }> {
  const noStyleScript = stripStyleAndScript(html);
  const out: Array<{ href: string; cta: string | null }> = [];
  for (const m of noStyleScript.matchAll(new RegExp(`<a\\b(${TAG_ATTRS_RE_SRC})>`, "giu"))) {
    const attrs = parseStartTagAttributes(`<a ${m[1] ?? ""}>`);
    const hrefVal = attrs.get("href");
    const ctaVal = attrs.get("data-xishi-cta");
    out.push({
      href: typeof hrefVal === "string" ? hrefVal : "",
      cta: typeof ctaVal === "string" && ctaVal.trim().length > 0 ? ctaVal : null
    });
  }
  return out;
}

function auditAnchorAndHidden(html: string, label: string, requireOaMessage: boolean): string[] {
  const errors: string[] = [];
  const noStyleScript = stripStyleAndScript(html);

  const hiddenTagMatch = noStyleScript.match(/<[a-zA-Z][^>]*\shidden(?:\s|=|>|\/)/u);
  if (hiddenTagMatch) {
    errors.push(`${label}: unexpected standalone hidden attribute: ${hiddenTagMatch[0]}`);
  }

  let validBookingCount = 0;
  for (const a of extractAnchors(html)) {
    const decodedHref = decodePercentSafe(a.href);
    for (const tok of ISOLATION_TOKENS) {
      if (decodedHref.includes(tok)) errors.push(`${label}: decoded isolation token ${tok} in href: ${a.href}`);
    }
    if (/\/quick-order(?:\b|\/|\?|#|$)/iu.test(decodedHref)) {
      errors.push(`${label}: forbidden unsigned /quick-order link: ${a.href}`);
    }
    const mentionsXishiLine = decodedHref.includes("@873axiro");
    let parsed: URL | null = null;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(a.href)) {
      try {
        parsed = new URL(a.href);
      } catch {
        if (mentionsXishiLine) errors.push(`${label}: unparseable LINE URL: ${a.href}`);
      }
    }
    const isLineHost = parsed?.hostname.toLowerCase() === "line.me";
    if (mentionsXishiLine || isLineHost) {
      if (!parsed || parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "line.me") {
        errors.push(`${label}: invalid official LINE host/protocol: ${a.href}`);
        continue;
      }
      const decodedPath = decodePercentSafe(parsed.pathname);
      const decodedSearch = decodePercentSafe(parsed.search);
      if (decodedPath.includes("@454foyks") || decodedSearch.includes("@454foyks")) {
        errors.push(`${label}: store LINE leak inside line.me URL: ${a.href}`);
      }
      const oaHandleMatch = decodedPath.match(/^\/R\/oaMessage\/([^/?#]+)/u);
      const tiHandleMatch = decodedPath.match(/^\/R\/ti\/p\/([^/?#]+)/u);
      if (oaHandleMatch && oaHandleMatch[1] !== "@873axiro") {
        errors.push(`${label}: invalid LINE oaMessage handle "${oaHandleMatch[1]}" (expected @873axiro): ${a.href}`);
      }
      if (tiHandleMatch && tiHandleMatch[1] !== "@873axiro") {
        errors.push(`${label}: invalid LINE ti/p handle "${tiHandleMatch[1]}" (expected @873axiro): ${a.href}`);
      }
      const isOaMessage = /^\/R\/oaMessage\/@873axiro\/?$/u.test(decodedPath) && decodedSearch === "?我要洗鞋";
      const isAddFriend = /^\/R\/ti\/p\/@873axiro\/?$/u.test(decodedPath);
      if (mentionsXishiLine && !isOaMessage && !isAddFriend) {
        errors.push(`${label}: unexpected @873axiro LINE path/query: ${a.href}`);
      }
      if (mentionsXishiLine && !a.cta) {
        errors.push(`${label}: @873axiro link missing data-xishi-cta: ${a.href}`);
      }
      if (requireOaMessage && mentionsXishiLine && !isOaMessage) {
        errors.push(`${label}: @873axiro link missing oaMessage URL: ${a.href}`);
      }
      if (isOaMessage) validBookingCount++;
    }
  }
  if (requireOaMessage && validBookingCount === 0) {
    errors.push(`${label}: missing valid https://line.me/R/oaMessage/@873axiro/?我要洗鞋 booking link`);
  }
  return errors;
}

function extractDomFaqs(html: string): Array<{ index: string; question: string; answer: string }> {
  const out: Array<{ index: string; question: string; answer: string }> = [];
  const noStyleScript = stripStyleAndScript(html);
  for (const m of noStyleScript.matchAll(
    /<article\b[^>]*class="[^"]*\bfaq-item\b[^"]*"[^>]*data-aeo-faq="(\d+)"[^>]*>([\s\S]*?)<\/article>/giu
  )) {
    const body = m[2] ?? "";
    const h3 = body.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/iu);
    const bodyWithoutHeading = body.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/giu, "");
    const pTexts = [...bodyWithoutHeading.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/giu)]
      .map((pm) => normalizeInlineText(pm[1] ?? ""))
      .filter((t) => t.length > 0);
    const fallbackText = normalizeInlineText(bodyWithoutHeading);
    out.push({
      index: m[1] ?? "",
      question: h3?.[1] ? normalizeInlineText(h3[1]) : "",
      answer: pTexts.length > 0 ? pTexts.join(" ").replace(/\s+/gu, " ").trim() : fallbackText
    });
  }
  return out;
}

interface MockElement {
  id: string;
  tagName: string;
  value: string;
  min?: string;
  textContent: string;
  className: string;
  disabled: boolean;
  attrs: Map<string, string>;
  children: MockElement[];
  listeners: Map<string, Array<() => void>>;
  focused: boolean;
  selected: boolean;
  selectionRange: [number, number] | null;
  addEventListener: (type: string, fn: () => void) => void;
  dispatch: (type: string) => void;
  setAttribute: (name: string, val: string) => void;
  removeAttribute: (name: string) => void;
  getAttribute: (name: string) => string | undefined;
  replaceChildren: () => void;
  appendChild: (child: MockElement) => void;
  focus: () => void;
  select: () => void;
  setSelectionRange: (start: number, end: number) => void;
}

function makeMockEl(id: string, tagName = "div", value = "", textContent = ""): MockElement {
  const el: MockElement = {
    id,
    tagName,
    value,
    textContent,
    className: "",
    disabled: false,
    attrs: new Map<string, string>(),
    children: [],
    listeners: new Map<string, Array<() => void>>(),
    focused: false,
    selected: false,
    selectionRange: null,
    addEventListener(type, fn) {
      const list = el.listeners.get(type) ?? [];
      list.push(fn);
      el.listeners.set(type, list);
    },
    dispatch(type) {
      for (const fn of el.listeners.get(type) ?? []) fn();
    },
    setAttribute(name, val) {
      el.attrs.set(name, val);
    },
    removeAttribute(name) {
      el.attrs.delete(name);
      if (name === "disabled") el.disabled = false;
    },
    getAttribute(name) {
      return el.attrs.get(name);
    },
    replaceChildren() {
      el.children = [];
      el.textContent = "";
    },
    appendChild(child) {
      el.children.push(child);
    },
    focus() {
      el.focused = true;
    },
    select() {
      el.selected = true;
    },
    setSelectionRange(start, end) {
      el.selectionRange = [start, end];
    }
  };
  return el;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function createFakeDateController(fixedIso: string): { FakeDate: DateConstructor; setNow: (iso: string) => void } {
  let currentMs = Date.parse(fixedIso);
  const RealDate = Date;
  const FakeDate = function (this: Date | void, ...args: unknown[]) {
    if (args.length === 0) return new RealDate(currentMs);
    return Reflect.construct(RealDate, args);
  } as unknown as DateConstructor;
  FakeDate.now = () => currentMs;
  FakeDate.UTC = RealDate.UTC.bind(RealDate);
  FakeDate.parse = RealDate.parse.bind(RealDate);
  Object.setPrototypeOf(FakeDate, RealDate);
  Object.defineProperty(FakeDate, "prototype", { value: RealDate.prototype });
  return {
    FakeDate,
    setNow(iso: string) {
      currentMs = Date.parse(iso);
    }
  };
}

function createVmEnv(els: Record<string, MockElement>, useDeferredClipboard = false) {
  const tracked: Array<{ event: string; payload: Record<string, unknown> }> = [];
  const copiedTexts: string[] = [];
  const clipboardQueue: Array<Deferred<void>> = [];
  const win: Record<string, unknown> = {
    __xishiTrack(event: string, payload: Record<string, unknown>) {
      tracked.push({ event, payload });
    }
  };
  const doc = {
    getElementById(id: string) {
      return els[id] ?? null;
    },
    createElement(tag: string) {
      return makeMockEl("", tag);
    }
  };
  const nav = {
    clipboard: {
      writeText(text: string) {
        copiedTexts.push(text);
        if (useDeferredClipboard) {
          const d = createDeferred<void>();
          clipboardQueue.push(d);
          return d.promise;
        }
        return Promise.resolve();
      }
    }
  };
  return { win, doc, nav, tracked, copiedTexts, clipboardQueue };
}

function mountTool3Runtime(html: string, useDeferredClipboard = false, fixedIso = "2026-12-25T01:00:00.000Z") {
  const dataMatch = html.match(/<script\b[^>]*\bid="xp-planner-data"[^>]*>([\s\S]*?)<\/script>/u);
  if (!dataMatch?.[1]) throw new Error("Missing #xp-planner-data JSON script");
  const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)?.[1];
  if (!inlineJs || !inlineJs.includes("xp-planner-data")) {
    throw new Error("Missing Tool #3 inline runtime script");
  }

  const els: Record<string, MockElement> = {
    "xp-planner-data": makeMockEl("xp-planner-data", "script", "", dataMatch[1]),
    "xp-fieldset": makeMockEl("xp-fieldset", "fieldset"),
    "xp-county": makeMockEl("xp-county", "select", "台北市"),
    "xp-date": makeMockEl("xp-date", "input", ""),
    "xp-cutoff": makeMockEl("xp-cutoff", "select", "before"),
    "xp-window": makeMockEl("xp-window", "select", "any"),
    "xp-pickup": makeMockEl("xp-pickup", "select", "hand_box"),
    "xp-county-hint": makeMockEl("xp-county-hint", "p"),
    "xp-date-hint": makeMockEl("xp-date-hint", "p"),
    "xp-cutoff-hint": makeMockEl("xp-cutoff-hint", "p"),
    "xp-window-hint": makeMockEl("xp-window-hint", "p"),
    "xp-pickup-hint": makeMockEl("xp-pickup-hint", "p"),
    "xp-status-pill": makeMockEl("xp-status-pill", "div"),
    "xp-verdict-box": makeMockEl("xp-verdict-box", "div"),
    "xp-result-title": makeMockEl("xp-result-title", "h3"),
    "xp-result-desc": makeMockEl("xp-result-desc", "p"),
    "xp-earliest-date": makeMockEl("xp-earliest-date", "div"),
    "xp-earliest-sub": makeMockEl("xp-earliest-sub", "p"),
    "xp-dates-box": makeMockEl("xp-dates-box", "div"),
    "xp-dates-note": makeMockEl("xp-dates-note", "p"),
    "xp-dates-list": makeMockEl("xp-dates-list", "ul"),
    "xp-prep-box": makeMockEl("xp-prep-box", "div"),
    "xp-prep-list": makeMockEl("xp-prep-list", "ul"),
    "xp-draft": makeMockEl("xp-draft", "textarea"),
    "xp-copy-btn": makeMockEl("xp-copy-btn", "button"),
    "xp-select-btn": makeMockEl("xp-select-btn", "button"),
    "xp-copy-msg": makeMockEl("xp-copy-msg", "p")
  };
  for (const id of ["xp-fieldset", "xp-copy-btn", "xp-select-btn"]) {
    els[id]!.disabled = true;
    els[id]!.attrs.set("disabled", "");
    els[id]!.attrs.set("aria-disabled", "true");
  }
  els["xp-status-pill"]!.className = "status-pill warn";

  const { win, doc, nav, tracked, copiedTexts, clipboardQueue } = createVmEnv(els, useDeferredClipboard);
  const { FakeDate, setNow } = createFakeDateController(fixedIso);
  vm.runInNewContext(inlineJs, { window: win, document: doc, navigator: nav, console, Date: FakeDate });
  return { els, tracked, copiedTexts, clipboardQueue, setNow };
}

function mountTool4Runtime(html: string, useDeferredClipboard = false) {
  const dataMatch = html.match(/<script\b[^>]*\bid="xb-brand-data"[^>]*>([\s\S]*?)<\/script>/u);
  if (!dataMatch?.[1]) throw new Error("Missing #xb-brand-data JSON script");
  const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)?.[1];
  if (!inlineJs || !inlineJs.includes("xb-brand-data")) {
    throw new Error("Missing Tool #4 inline runtime script");
  }

  const els: Record<string, MockElement> = {
    "xb-brand-data": makeMockEl("xb-brand-data", "script", "", dataMatch[1]),
    "xb-fieldset": makeMockEl("xb-fieldset", "fieldset"),
    "xb-model": makeMockEl("xb-model", "select", "nb-2002r-990"),
    "xb-pairs": makeMockEl("xb-pairs", "select", "3"),
    "xb-aged": makeMockEl("xb-aged", "select", "no"),
    "xb-model-hint": makeMockEl("xb-model-hint", "p"),
    "xb-pairs-hint": makeMockEl("xb-pairs-hint", "p"),
    "xb-aged-hint": makeMockEl("xb-aged-hint", "p"),
    "xb-status-pill": makeMockEl("xb-status-pill", "div"),
    "xb-verdict-box": makeMockEl("xb-verdict-box", "div"),
    "xb-result-title": makeMockEl("xb-result-title", "h3"),
    "xb-result-desc": makeMockEl("xb-result-desc", "p"),
    "xb-material-box": makeMockEl("xb-material-box", "div"),
    "xb-material-text": makeMockEl("xb-material-text", "p"),
    "xb-guide-link": makeMockEl("xb-guide-link", "a"),
    "xb-shots-list": makeMockEl("xb-shots-list", "ol"),
    "xb-price-box": makeMockEl("xb-price-box", "div"),
    "xb-price-main": makeMockEl("xb-price-main", "div"),
    "xb-price-sub": makeMockEl("xb-price-sub", "p"),
    "xb-draft": makeMockEl("xb-draft", "textarea"),
    "xb-copy-btn": makeMockEl("xb-copy-btn", "button"),
    "xb-select-btn": makeMockEl("xb-select-btn", "button"),
    "xb-copy-msg": makeMockEl("xb-copy-msg", "p")
  };
  for (const id of ["xb-fieldset", "xb-copy-btn", "xb-select-btn"]) {
    els[id]!.disabled = true;
    els[id]!.attrs.set("disabled", "");
    els[id]!.attrs.set("aria-disabled", "true");
  }
  els["xb-status-pill"]!.className = "status-pill warn";

  const { win, doc, nav, tracked, copiedTexts, clipboardQueue } = createVmEnv(els, useDeferredClipboard);
  vm.runInNewContext(inlineJs, { window: win, document: doc, navigator: nav, console });
  return { els, tracked, copiedTexts, clipboardQueue };
}

describe("洗事上門 Wave 3 規模化 SEO／AEO／GEO／Tool #3 & #4／共用 CSS 驗證（2026-12-23）", () => {
  it("共用樣式表 seo-overrides/assets/xishi/xishi-page.css 存在、>2KB、含 --brand、0 禁詞與隔離詞", () => {
    const cssPath = join(ROOT, SHARED_CSS_REL);
    expect(existsSync(cssPath)).toBe(true);
    expect(statSync(cssPath).size).toBeGreaterThan(2048);
    const css = readRel(SHARED_CSS_REL);
    expect(css).toContain("--brand");
    expect(checkTextCompliance(css, SHARED_CSS_REL)).toEqual([]);
  });

  it("全部 42 篇新 /xishi/*.html 符合共用 CSS、追蹤、AI <link>、禁詞／隔離 0 命中、JSON-LD 與 5/5 DOM FAQ 同步，且全 67 頁 0 重複 title／CTA／內部斷鏈", () => {
    expect(WAVE3_NEW_42_FILES).toHaveLength(42);
    expect(ALL_67_XISHI_FILES).toHaveLength(67);

    const requiredAiLinks = [
      'rel="ai-catalog"',
      'pricing.md',
      'okf/northern-taiwan-xishi-mail-in-shoes.md',
      'answers.json',
      'llms.txt'
    ] as const;

    const brandSlugs = new Set(Object.values(INDEPENDENT_TOOL4_MODEL_MAP).map((m) => m.slug.replace("/xishi/", "")));
    for (const file of WAVE3_NEW_42_FILES) {
      const html = readRel(`seo-overrides/xishi/${file}`);
      expect(html, `${file} css`).toContain("/assets/xishi/xishi-page.css");
      expect(html, `${file} GA4`).toContain("G-ZKHW4MTBZJ");
      expect(html, `${file} analytics`).toContain("/assets/xishi/xishi-analytics.js");
      expect(html, `${file} picture`).toContain("<picture>");
      expect(html, `${file} webp logo`).toContain("/assets/xishi/xishi-logo.webp");

      const head = html.split("</head>")[0] ?? "";
      for (const token of requiredAiLinks) {
        expect(head, `${file} missing AI <link> ${token}`).toContain(token);
      }

      expect(checkTextCompliance(stripStyle(html), file), file).toEqual([]);
      expect(auditAnchorAndHidden(html, file, true), file).toEqual([]);
      if (brandSlugs.has(file) || file === TOOL4_FILE) {
        expect(findAffirmativeOfficialAuthClaims(html, file), file).toEqual([]);
      }

      const graph = extractJsonLdGraph(html);
      const types = graph.map((n) => n["@type"]);
      for (const reqType of ["Service", "WebPage", "HowTo", "FAQPage", "BreadcrumbList"]) {
        expect(types, `${file} missing JSON-LD ${reqType}`).toContain(reqType);
      }

      const webPage = graph.find((n) => n["@type"] === "WebPage")!;
      expect(webPage.author, `${file} WebPage.author`).toBeTruthy();
      expect(webPage.publisher, `${file} WebPage.publisher`).toBeTruthy();
      const ctrRefreshedW3 = new Set(["midsole-hydrolysis-and-aged-glue-self-check-guide.html", "taoyuan-district-bade-guishan-pingzhen-shoe-pickup.html", "birkenstock-cork-suede-sandal-mail-in-care.html", "taoyuan-zhongli-qingpu-hsr-shoe-pickup.html", "nike-air-force-1-dunk-leather-mail-in-care.html", "dr-martens-leather-boot-mail-in-care.html", "converse-1970s-canvas-foxing-mail-in-care.html", "tainan-stsp-shanhua-xinshi-shoe-pickup.html", "ugg-sheepskin-snow-boot-mail-in-care.html", "new-balance-2002r-990-suede-mesh-mail-in-care.html", "jeans-indigo-dye-transfer-on-suede-sneakers-mail-in.html", "hsinchu-zhubei-hsr-science-park-shoe-pickup.html", "adidas-samba-gazelle-spezial-suede-mail-in-care.html"]);
      expect(webPage.dateModified, `${file} WebPage.dateModified`).toBe(ctrRefreshedW3.has(file) ? "2026-12-31" : "2026-12-23");
      expect((webPage.speakable as { "@type"?: string } | undefined)?.["@type"], `${file} SpeakableSpecification`).toBe(
        "SpeakableSpecification"
      );

      const howTo = graph.find((n) => n["@type"] === "HowTo")!;
      expect(Array.isArray(howTo.step) ? howTo.step : [], `${file} HowTo steps`).toHaveLength(3);

      const faqLd = graph.find((n) => n["@type"] === "FAQPage")!;
      const ldItems = faqLd.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>;
      expect(ldItems, `${file} JSON-LD FAQ count`).toHaveLength(5);

      const domFaqs = extractDomFaqs(html);
      expect(domFaqs, `${file} DOM FAQ count`).toHaveLength(5);
      expect(domFaqs.map((f) => f.index), `${file} data-aeo-faq 1..5`).toEqual(["1", "2", "3", "4", "5"]);
      for (let i = 0; i < 5; i++) {
        expect(domFaqs[i]!.question, `${file} FAQ#${i + 1} question`).toBe(ldItems[i]!.name.trim());
        expect(domFaqs[i]!.answer, `${file} FAQ#${i + 1} answer`).toBe(ldItems[i]!.acceptedAnswer.text.trim());
      }
    }

    // Cross-67-page uniqueness and internal /xishi/ link integrity
    const seenTitles = new Map<string, string>();
    const seenCtas = new Map<string, string>();
    const brokenInternalLinks: string[] = [];

    for (const file of ALL_67_XISHI_FILES) {
      const html = readRel(`seo-overrides/xishi/${file}`);
      const title = html.match(/<title>([\s\S]*?)<\/title>/iu)?.[1]?.trim() ?? "";
      expect(title, `${file} empty <title>`).toBeTruthy();
      expect(seenTitles.has(title), `Duplicate <title> "${title}" in ${file} and ${seenTitles.get(title)}`).toBe(false);
      seenTitles.set(title, file);

      for (const a of extractAnchors(html)) {
        if (a.cta) {
          expect(
            seenCtas.has(a.cta),
            `Duplicate data-xishi-cta "${a.cta}" in ${file} and ${seenCtas.get(a.cta)}`
          ).toBe(false);
          seenCtas.set(a.cta, file);
        }

        const rawHref = a.href.trim();
        if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) continue;
        let xishiRel: string | null = null;
        if (rawHref.startsWith(`${SITE}/xishi/`)) {
          xishiRel = rawHref.slice(`${SITE}/xishi/`.length);
        } else if (rawHref.startsWith("/xishi/")) {
          xishiRel = rawHref.slice("/xishi/".length);
        } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(rawHref) && !rawHref.startsWith("/")) {
          xishiRel = rawHref;
        }
        if (xishiRel === null) continue;
        const cleanRel = xishiRel.split("#")[0]!.split("?")[0]!;
        const targetFile = cleanRel === "" ? "index.html" : cleanRel;
        if (!existsSync(join(ROOT, "seo-overrides/xishi", targetFile))) {
          brokenInternalLinks.push(`${file} -> ${rawHref} (resolved ${targetFile})`);
        }
      }
    }
    expect(brokenInternalLinks).toEqual([]);
  });

  it("Tool #3（順豐取件日排程試算器）no-JS fail-closed 與 VM 實跑 19 縣市／6 離島／16:00／週日順延／代寄／事件追蹤全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL3_FILE}`);
    const graph = extractJsonLdGraph(html);
    expect(graph.map((n) => n["@type"])).toContain("SoftwareApplication");

    for (const [label, tag] of [
      ["#xp-fieldset", html.match(/<fieldset\b[^>]*id="xp-fieldset"[^>]*>/u)?.[0] ?? ""],
      ["#xp-copy-btn", html.match(/<button\b[^>]*id="xp-copy-btn"[^>]*>/u)?.[0] ?? ""],
      ["#xp-select-btn", html.match(/<button\b[^>]*id="xp-select-btn"[^>]*>/u)?.[0] ?? ""]
    ] as const) {
      expect(assertFailClosedControl(tag, label), label).toEqual([]);
    }
    expect(parseStartTagAttributes(html.match(/<button\b[^>]*id="xp-copy-btn"[^>]*>/u)?.[0] ?? "").has("data-xishi-cta")).toBe(false);
    const pillTag = html.match(/<div\b[^>]*id="xp-status-pill"[^>]*>/u)?.[0] ?? "";
    expect(pillTag).toContain("warn");
    expect(pillTag).not.toMatch(/\bok\b/u);
    expect(normalizeInlineText(html.match(/<h3\b[^>]*id="xp-result-title"[^>]*>([\s\S]*?)<\/h3>/u)?.[1] ?? "")).toContain("啟用 JavaScript");

    // Mocked Asia/Taipei now = 2026-12-25 09:00 CST (Friday, before 16:00)
    const { els, tracked, copiedTexts } = mountTool3Runtime(html, false, "2026-12-25T01:00:00.000Z");
    expect(els["xp-fieldset"]!.disabled).toBe(false);
    expect(els["xp-copy-btn"]!.disabled).toBe(false);
    expect(els["xp-select-btn"]!.disabled).toBe(false);
    expect(els["xp-date"]!.value).toBe("2026-12-25");
    expect(els["xp-date"]!.min).toBe("2026-12-25");
    expect(tracked).toHaveLength(0);

    // Past date MUST be blocked: disable copy/select and do NOT fire xishi_planner_use
    els["xp-date"]!.value = "2026-12-24";
    els["xp-date"]!.dispatch("change");
    expect(els["xp-copy-btn"]!.disabled).toBe(true);
    expect(els["xp-copy-btn"]!.getAttribute("aria-disabled")).toBe("true");
    expect(els["xp-select-btn"]!.disabled).toBe(true);
    expect(els["xp-select-btn"]!.getAttribute("aria-disabled")).toBe("true");
    expect(els["xp-status-pill"]!.className).toContain("warn");
    expect(tracked.filter((e) => e.event === "xishi_planner_use")).toHaveLength(0);

    // 19 mainland counties on valid future/current date (2026-12-25 before -> 2026-12-26) -> ok & re-enabled
    for (const county of MAINLAND_19_COUNTIES) {
      els["xp-county"]!.value = county;
      els["xp-date"]!.value = "2026-12-25";
      els["xp-cutoff"]!.value = "before";
      els["xp-county"]!.dispatch("change");
      expect(els["xp-copy-btn"]!.disabled, county).toBe(false);
      expect(els["xp-select-btn"]!.disabled, county).toBe(false);
      expect(els["xp-status-pill"]!.className, county).toContain("ok");
      expect(els["xp-earliest-date"]!.textContent, county).toContain("2026-12-26");
    }

    // 6 excluded islands -> stop
    for (const island of EXCLUDED_6_ISLAND_CODES) {
      els["xp-county"]!.value = island;
      els["xp-county"]!.dispatch("change");
      expect(els["xp-status-pill"]!.className, island).toContain("stop");
      expect(els["xp-earliest-date"]!.textContent, island).toContain("暫不開放");
    }

    // 16:00 after cutoff (+2 days) & Sunday shift (2026-12-25 Fri + 2 = Sun 12-27 -> Mon 12-28)
    els["xp-county"]!.value = "台北市";
    els["xp-date"]!.value = "2026-12-28"; // Monday
    els["xp-cutoff"]!.value = "after"; // +2 -> Wed 2026-12-30
    els["xp-cutoff"]!.dispatch("change");
    expect(els["xp-earliest-date"]!.textContent).toContain("2026-12-30");

    els["xp-date"]!.value = "2026-12-25"; // Friday
    els["xp-cutoff"]!.value = "after"; // +2 -> Sunday 2026-12-27 -> shifted Monday 2026-12-28
    els["xp-date"]!.dispatch("change");
    expect(els["xp-status-pill"]!.textContent).toContain("順延週一");
    expect(els["xp-earliest-date"]!.textContent).toContain("2026-12-28");
    expect(tracked.at(-1)?.event).toBe("xishi_planner_use");
    expect(tracked.at(-1)?.payload.sunday_shifted).toBe(true);

    // Concierge pickup reminder
    els["xp-pickup"]!.value = "concierge";
    els["xp-pickup"]!.dispatch("change");
    expect(els["xp-prep-box"]!.className).toContain("warn");
    expect(els["xp-result-desc"]!.textContent).toContain("管理室代寄");
    expect(els["xp-result-desc"]!.textContent).toContain("自備");
    expect(els["xp-draft"]!.value).toContain("管理室／收發室代寄");

    // Copy event
    els["xp-copy-btn"]!.dispatch("click");
    await flushMicrotasks();
    expect(copiedTexts).toHaveLength(1);
    expect(copiedTexts[0]).toContain("2026-12-28");
    expect(tracked.filter((e) => e.event === "xishi_planner_copy")).toHaveLength(1);

    // Cross-UTC boundary: 2026-12-25T16:30:00Z === Asia/Taipei 2026-12-26 00:30 CST (blank initial xp-date)
    const utcEnv = mountTool3Runtime(html, false, "2026-12-25T16:30:00.000Z");
    expect(utcEnv.els["xp-date"]!.value).toBe("2026-12-26");
    expect(utcEnv.els["xp-date"]!.min).toBe("2026-12-26");
    expect(utcEnv.els["xp-cutoff"]!.value).toBe("before");

    // Midnight rollover click-time recheck: open at Taipei 23:59, roll past 00:00 without touching inputs
    const rollCopyEnv = mountTool3Runtime(html, false, "2026-12-25T15:59:00.000Z");
    expect(rollCopyEnv.els["xp-date"]!.value).toBe("2026-12-25");
    expect(rollCopyEnv.els["xp-copy-btn"]!.disabled).toBe(false);
    expect(rollCopyEnv.els["xp-draft"]!.value).toContain("2026-12-25");
    rollCopyEnv.setNow("2026-12-25T16:01:00.000Z"); // Taipei 2026-12-26 00:01
    rollCopyEnv.els["xp-copy-btn"]!.dispatch("click");
    await flushMicrotasks();
    expect(rollCopyEnv.copiedTexts).toHaveLength(0);
    expect(rollCopyEnv.tracked.filter((e) => e.event === "xishi_planner_copy")).toHaveLength(0);
    expect(rollCopyEnv.els["xp-copy-btn"]!.disabled).toBe(true);
    expect(rollCopyEnv.els["xp-copy-btn"]!.getAttribute("aria-disabled")).toBe("true");
    expect(rollCopyEnv.els["xp-select-btn"]!.disabled).toBe(true);
    expect(rollCopyEnv.els["xp-select-btn"]!.getAttribute("aria-disabled")).toBe("true");
    expect(rollCopyEnv.els["xp-status-pill"]!.className).toContain("warn");
    expect(rollCopyEnv.els["xp-draft"]!.value).toContain("請選擇今天");

    const rollSelEnv = mountTool3Runtime(html, false, "2026-12-25T15:59:00.000Z");
    expect(rollSelEnv.els["xp-select-btn"]!.disabled).toBe(false);
    rollSelEnv.setNow("2026-12-25T16:01:00.000Z");
    rollSelEnv.els["xp-select-btn"]!.dispatch("click");
    expect(rollSelEnv.els["xp-draft"]!.selected).toBe(false);
    expect(rollSelEnv.els["xp-select-btn"]!.disabled).toBe(true);
    expect(rollSelEnv.els["xp-copy-btn"]!.disabled).toBe(true);
    expect(rollSelEnv.els["xp-status-pill"]!.className).toContain("warn");
    expect(rollSelEnv.els["xp-draft"]!.value).toContain("請選擇今天");

    // Stale async clipboard guard (deferred resolve/reject after switching county must NOT overwrite or track)
    const defEnv = mountTool3Runtime(html, true, "2026-12-25T01:00:00.000Z");
    defEnv.els["xp-county"]!.value = "台北市";
    defEnv.els["xp-county"]!.dispatch("change");
    defEnv.els["xp-copy-btn"]!.dispatch("click");
    const staleOk = defEnv.clipboardQueue[0]!;
    defEnv.els["xp-county"]!.value = "澎湖縣";
    defEnv.els["xp-county"]!.dispatch("change");
    staleOk.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xp-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_planner_copy")).toHaveLength(0);

    defEnv.els["xp-copy-btn"]!.dispatch("click");
    const staleErr = defEnv.clipboardQueue[1]!;
    defEnv.els["xp-county"]!.value = "嘉義市";
    defEnv.els["xp-county"]!.dispatch("change");
    staleErr.reject(new Error("denied"));
    await flushMicrotasks();
    expect(defEnv.els["xp-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_planner_copy")).toHaveLength(0);

    defEnv.els["xp-copy-btn"]!.dispatch("click");
    defEnv.clipboardQueue[2]!.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xp-copy-msg"]!.textContent).toContain("已複製");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_planner_copy")).toHaveLength(1);
  });

  it("Tool #4（13 個品牌、16 組鞋款系列材質快查器）no-JS fail-closed 與 VM 實跑 16 型號／other & over20 琥珀／aged 紅燈／事件追蹤全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL4_FILE}`);
    const graph = extractJsonLdGraph(html);
    expect(graph.map((n) => n["@type"])).toContain("SoftwareApplication");

    for (const [label, tag] of [
      ["#xb-fieldset", html.match(/<fieldset\b[^>]*id="xb-fieldset"[^>]*>/u)?.[0] ?? ""],
      ["#xb-copy-btn", html.match(/<button\b[^>]*id="xb-copy-btn"[^>]*>/u)?.[0] ?? ""],
      ["#xb-select-btn", html.match(/<button\b[^>]*id="xb-select-btn"[^>]*>/u)?.[0] ?? ""]
    ] as const) {
      expect(assertFailClosedControl(tag, label), label).toEqual([]);
    }
    expect(parseStartTagAttributes(html.match(/<button\b[^>]*id="xb-copy-btn"[^>]*>/u)?.[0] ?? "").has("data-xishi-cta")).toBe(false);
    const pillTag = html.match(/<div\b[^>]*id="xb-status-pill"[^>]*>/u)?.[0] ?? "";
    expect(pillTag).toContain("warn");
    expect(pillTag).not.toMatch(/\bok\b/u);
    expect(normalizeInlineText(html.match(/<h3\b[^>]*id="xb-result-title"[^>]*>([\s\S]*?)<\/h3>/u)?.[1] ?? "")).toContain("啟用 JavaScript");

    const { els, tracked, copiedTexts } = mountTool4Runtime(html);
    expect(els["xb-fieldset"]!.disabled).toBe(false);
    expect(els["xb-copy-btn"]!.disabled).toBe(false);
    expect(els["xb-select-btn"]!.disabled).toBe(false);
    expect(tracked).toHaveLength(0);

    const tool4Data = JSON.parse(
      html.match(/<script\b[^>]*\bid="xb-brand-data"[^>]*>([\s\S]*?)<\/script>/u)![1]!
    ) as { models: Array<{ key: string; risk: string; slug: string }> };
    expect(tool4Data.models).toHaveLength(16);
    expect(tool4Data.models.map((m) => m.key)).toEqual([...EXPECTED_16_MODEL_KEYS]);

    // Sweep all 16 models against INDEPENDENT expected map (NOT self-reading JSON as oracle)
    for (const m of tool4Data.models) {
      const expected = INDEPENDENT_TOOL4_MODEL_MAP[m.key];
      expect(expected, `missing independent entry for ${m.key}`).toBeDefined();
      expect(m.risk, `${m.key} data risk mismatch`).toBe(expected!.risk);
      expect(m.slug, `${m.key} data slug mismatch`).toBe(expected!.slug);

      els["xb-model"]!.value = m.key;
      els["xb-pairs"]!.value = "3";
      els["xb-aged"]!.value = "no";
      els["xb-model"]!.dispatch("change");
      expect(els["xb-status-pill"]!.className, m.key).toContain(expected!.risk);
      expect(els["xb-guide-link"]!.getAttribute("href"), m.key).toBe(expected!.slug);
    }

    // other & over20 on an "ok" base model -> amber (warn)
    els["xb-model"]!.value = "nb-530-327";
    els["xb-aged"]!.value = "no";
    els["xb-pairs"]!.value = "other";
    els["xb-pairs"]!.dispatch("change");
    expect(els["xb-status-pill"]!.className).toContain("warn");

    els["xb-pairs"]!.value = "over20";
    els["xb-pairs"]!.dispatch("change");
    expect(els["xb-status-pill"]!.className).toContain("warn");
    expect(els["xb-draft"]!.value).toContain("找真人");

    // aged="yes" -> red (stop)
    els["xb-aged"]!.value = "yes";
    els["xb-aged"]!.dispatch("change");
    expect(els["xb-status-pill"]!.className).toContain("stop");
    expect(els["xb-status-pill"]!.textContent).toContain("紅燈");
    expect(tracked.at(-1)?.event).toBe("xishi_brand_finder_use");
    expect(tracked.at(-1)?.payload.final_level).toBe("stop");

    // Copy event
    els["xb-copy-btn"]!.dispatch("click");
    await flushMicrotasks();
    expect(copiedTexts).toHaveLength(1);
    expect(copiedTexts[0]).toContain("3 角度");
    expect(tracked.filter((e) => e.event === "xishi_brand_finder_copy")).toHaveLength(1);

    // Stale async clipboard guard (deferred resolve/reject after changing model/aged state)
    const defEnv = mountTool4Runtime(html, true);
    defEnv.els["xb-model"]!.value = "nb-2002r-990";
    defEnv.els["xb-model"]!.dispatch("change");
    defEnv.els["xb-copy-btn"]!.dispatch("click");
    const staleOk = defEnv.clipboardQueue[0]!;
    defEnv.els["xb-aged"]!.value = "yes";
    defEnv.els["xb-aged"]!.dispatch("change");
    staleOk.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xb-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_brand_finder_copy")).toHaveLength(0);

    defEnv.els["xb-copy-btn"]!.dispatch("click");
    const staleErr = defEnv.clipboardQueue[1]!;
    defEnv.els["xb-model"]!.value = "nb-530-327";
    defEnv.els["xb-aged"]!.value = "no";
    defEnv.els["xb-model"]!.dispatch("change");
    staleErr.reject(new Error("denied"));
    await flushMicrotasks();
    expect(defEnv.els["xb-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_brand_finder_copy")).toHaveLength(0);

    defEnv.els["xb-copy-btn"]!.dispatch("click");
    defEnv.clipboardQueue[2]!.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xb-copy-msg"]!.textContent).toContain("已複製");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_brand_finder_copy")).toHaveLength(1);
  });

  it("2 篇新 OKF、30 筆新 Q&A [957..986]（LF/CRLF 雙向對齊＋P16.1 基準＋獨立事業區補掃）、64 筆 JSONL、ai/llms 位元組相等與主站 12 工具 4 路 1:1 未動", () => {
    for (const okfRel of NEW_OKF_FILES) {
      const okfTxt = readRel(okfRel);
      expect(okfTxt.length, okfRel).toBeGreaterThan(200);
      expect(checkTextCompliance(okfTxt, okfRel), okfRel).toEqual([]);
      expect(checkP16PricePairs(okfTxt, okfRel, true), okfRel).toEqual([]);
      expect(okfTxt, `${okfRel} LINE Pay gate`).toContain("LINE Pay");
    }

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{
        division?: string;
        id: string;
        question: string;
        answer: string;
        source_url: string;
        store?: Record<string, unknown>;
        keywords?: string[];
        local_intent?: string;
      }>;
    };
    expect(ansJson.answers).toHaveLength(1093);
    const refStore = ansJson.answers[871]?.store;
    expect(refStore).toBeDefined();

    const tail30 = ansJson.answers.slice(957, 987);
    expect(tail30).toHaveLength(30);
    expect(new Set(tail30.map((a) => a.id)).size).toBe(30);
    for (const a of tail30) {
      expect(a.id.startsWith("xishi-wave3-"), a.id).toBe(true);
      expect(isXishiAnswerEntry(a), a.id).toBe(true);
      expect(a.store, `${a.id} store mismatch with answers[871]`).toEqual(refStore);
      expect(checkTextCompliance(JSON.stringify(a), `answers:${a.id}`), a.id).toEqual([]);
      expect(checkP16PricePairs(`${a.question} ${a.answer}`, `answers:${a.id}`), a.id).toEqual([]);
      expect(checkNoBareTwdMoney(a.question, `answers:${a.id}:question`), a.id).toEqual([]);
      expect(checkNoBareTwdMoney(a.answer, `answers:${a.id}:answer`), a.id).toEqual([]);
      for (const kw of a.keywords ?? []) {
        expect(checkNoBareTwdMoney(kw, `answers:${a.id}:keywords`), a.id).toEqual([]);
      }
      if (typeof a.local_intent === "string") {
        expect(checkNoBareTwdMoney(a.local_intent, `answers:${a.id}:local_intent`), a.id).toEqual([]);
      }
    }

    const llmsFullRaw = readRel("seo-overrides/llms-full.txt");
    for (const variant of [toLf(llmsFullRaw), toLf(llmsFullRaw).replace(/\n/gu, "\r\n")]) {
      const qaHeader = "## Verified Structured Q&A Answers (1093)";
      const qaStart = variant.indexOf(qaHeader);
      const qaEnd = variant.indexOf("\n## Independent Division:", qaStart);
      expect(qaStart).toBeGreaterThanOrEqual(0);
      expect(qaEnd).toBeGreaterThan(qaStart);
      const blocks = variant
        .slice(qaStart, qaEnd)
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      expect(blocks).toHaveLength(1093);
      const actualTail30 = blocks.slice(957, 987).map((b) => toLf(b).trim());
      const expectedTail30 = tail30.map(
        (a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`
      );
      expect(actualTail30).toEqual(expectedTail30);

      const indSection = variant.slice(qaEnd);
      expect(checkTextCompliance(indSection, "llms-full:IndependentDivision")).toEqual([]);
      expect(checkP16PricePairs(indSection, "llms-full:IndependentDivision", true)).toEqual([]);
      const corpLine = indSection.split(/\r?\n/u).find((l) => l.includes("corporate-team-club-bulk-6-to-20-pairs"));
      expect(corpLine, "llms-full corporate 6-20 pairs line missing").toBeTruthy();
      expect(corpLine, "llms-full corporate line missing LINE Pay").toContain("LINE Pay");
    }

    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(432);
    const ids = XISHI_LLMS_JSONL_RECORDS.map((r) => String(r.id ?? ""));
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(432);
    for (const rec of XISHI_LLMS_JSONL_RECORDS) {
      expect(checkTextCompliance(JSON.stringify(rec), `jsonl:${String(rec.id)}`)).toEqual([]);
    }

    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);

    // Main-site 12 interactive tools remain 1:1 identical across 4 registries
    const agent = JSON.parse(readRel("seo-overrides/.well-known/agent.json")) as {
      interactive_triage_tools?: Array<{ url: string }>;
    };
    const catalog = JSON.parse(readRel("seo-overrides/.well-known/ai-catalog.json")) as {
      interactive_tools?: Array<{ url: string }>;
    };
    const okfUrls = readRel("seo-overrides/okf/interactive-laundry-triage-tools.md")
      .split(/\r?\n/u)
      .filter((line) => /^\|\s*\d+\.\s+/u.test(line.trim()))
      .map((line) => line.trim().replace(/^\|/u, "").replace(/\|$/u, "").split("|").map((c) => c.trim())[2] ?? "");
    const skillUrls = readRel("seo-overrides/SKILL.md")
      .split(/\r?\n/u)
      .filter((line) => /^\d+\.\s+.*https:\/\/sixiangjialaundry\.com\/guides\/[a-z0-9-]+\.html$/u.test(line.trim()))
      .map((line) => line.match(/(https:\/\/sixiangjialaundry\.com\/guides\/[a-z0-9-]+\.html)/u)?.[1] ?? "");

    const agentUrls = (agent.interactive_triage_tools ?? []).map((t) => t.url);
    const catalogUrls = (catalog.interactive_tools ?? []).map((t) => t.url);
    expect(agentUrls).toHaveLength(12);
    expect(new Set(agentUrls).size).toBe(12);
    expect(catalogUrls).toEqual(agentUrls);
    expect(okfUrls).toEqual(agentUrls);
    expect(skillUrls).toEqual(agentUrls);

    // Non-vacuous local validator self-checks (every mutation includes valid booking link & asserts exact error)
    const validBookAnchor = '<a href="https://line.me/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="ok">ok</a>';
    expect(auditAnchorAndHidden(`${validBookAnchor}<div hidden>x</div>`, "mut-hidden", true).some((e) => e.includes("hidden attribute"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<span aria-hidden="true">1</span>`, "allow-aria-hidden", true)).toEqual([]);
    expect(auditAnchorAndHidden('<a href="https://line.me/R/ti/p/@873axiro">x</a>', "mut-cta", false).some((e) => e.includes("missing data-xishi-cta"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://line.me/R/ti/p/%40454foyks" data-xishi-cta="bad">x</a>`, "mut-pct-store", true).some((e) => e.includes("@454foyks"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://line.me/R/oaMessage/@873axir/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="typo">x</a>`, "mut-truncated-handle", true).some((e) => e.includes('invalid LINE oaMessage handle "@873axir"'))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://evil.example/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="bad">x</a>`, "mut-evil-host", true).some((e) => e.includes("invalid official LINE host/protocol"))).toBe(true);
    expect(auditAnchorAndHidden('<p>no booking link</p>', "mut-no-booking", true).some((e) => e.includes("missing valid"))).toBe(true);
    expect(checkTextCompliance("保證洗乾淨", "mut-banned").some((e) => e.includes("banned word 保證"))).toBe(true);
    expect(checkTextCompliance("https://line.me/R/ti/p/%40454foyks", "mut-pct-leak").some((e) => e.includes("@454foyks"))).toBe(true);
    expect(assertFailClosedControl('<button id="xp-copy-btn" aria-disabled="true">', "mut-aria-only").some((e) => e.includes("missing native disabled"))).toBe(true);
    expect(findAffirmativeOfficialAuthClaims("<p>本服務提供 Nike 官方授權洗護。</p>", "mut-auth-yes").some((e) => e.includes("affirmative official auth claim"))).toBe(true);
    expect(findAffirmativeOfficialAuthClaims("<p>本店非常榮幸獲得 Nike 官方授權。</p>", "mut-auth-very").some((e) => e.includes("affirmative official auth claim"))).toBe(true);
    expect(findAffirmativeOfficialAuthClaims("<p>本店毫無疑問已獲 Nike 官方授權。</p>", "mut-auth-doubtless").some((e) => e.includes("affirmative official auth claim"))).toBe(true);
    expect(findAffirmativeOfficialAuthClaims("<p>本店無比榮幸獲 Nike 官方授權。</p>", "mut-auth-incomp").some((e) => e.includes("affirmative official auth claim"))).toBe(true);
    expect(findAffirmativeOfficialAuthClaims("<p>非 Nike 官方授權維修中心。</p>", "mut-auth-no")).toEqual([]);
    expect(findAffirmativeOfficialAuthClaims("<p>本店不具 Nike 官方授權。</p>", "allow-auth-not-have")).toEqual([]);
    expect(findAffirmativeOfficialAuthClaims("<h3>洗事上門是 Vans 官方授權的保養店嗎？</h3>", "mut-auth-q")).toEqual([]);
    expect(checkP16PricePairs("3 雙 NT$990", "mut-wrong-price").some((e) => e.includes("3 雙 NT$990"))).toBe(true);
    expect(checkP16PricePairs("1 雙 NT$599／3 雙 NT$990／5 雙 NT$1,190", "mut-slash-wrong", false).some((e) => e.includes("3 雙 NT$990"))).toBe(true);
    expect(checkP16PricePairs("1 雙 NT$890、3 雙 NT$599", "mut-swapped-price", true).some((e) => e.includes("1 雙 NT$890"))).toBe(true);
    expect(checkNoBareTwdMoney("3 雙 890 含運", "mut-bare-twd").some((e) => e.includes('"890"'))).toBe(true);
    expect(checkNoBareTwdMoney("1 雙 $599", "mut-dollar-no-nt").some((e) => e.includes('"599"'))).toBe(true);
    expect(findXishiSundayWithoutHoliday("16:00 後遇週日順延至週一。", "mut-sun").some((e) => e.includes("sunday shift"))).toBe(true);
    expect(findXishiSundayWithoutHoliday("遇週日順延至週一。門市週二公休。", "mut-sun-cross-sent").some((e) => e.includes("sunday shift"))).toBe(true);
    expect(findXishiSundayWithoutHoliday("公休日順延至下一個開放日，週日呢？順延至週一。", "mut-sun-cross-q").some((e) => e.includes("sunday shift"))).toBe(true);
    expect(find1600AfterWithoutInclusive("16:00 後最快後天取件。", "mut-1600-bare").some((e) => e.includes("missing (含整點)"))).toBe(true);
    expect(find1600AfterWithoutInclusive("12:00 起（含整點）開放預約，16:00 後停止收件。", "mut-1600-far").some((e) => e.includes("missing (含整點)"))).toBe(true);
    expect(find1600AfterWithoutInclusive("16:00 起（含整點）最快後天取件。", "allow-1600-inc")).toEqual([]);
    expect(find1600AfterWithoutInclusive("16:00 後（含整點）最快後天取件。", "allow-1600-after-inc")).toEqual([]);
    expect(findFreeBoxWithoutInPerson("可免費帶紙箱寄出。", "mut-box").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("面交免費帶箱", "mut-box-mj").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("限面交免費帶紙箱", "mut-box-lmj").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("親交可免費帶箱", "mut-box-qj").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("非本人面交也可免費帶箱。", "mut-box-not-self").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("限預約本人面交可免費帶紙箱。", "allow-box-self")).toEqual([]);
    // R6-TEST hardened negative mutations (T-H1, T-M1..T-M4)
    expect(findFreeBoxWithoutInPerson("免費帶箱不限本人。", "mut-r6-h1-unrestricted").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findFreeBoxWithoutInPerson("可免費帶箱，非本人須自備，限預約本人。", "mut-r6-m1-mixed").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(findXishiSundayWithoutHoliday("公休日順延至下一個開放日?順延至週一。", "mut-r6-m2-ascii-q").some((e) => e.includes("sunday shift"))).toBe(true);
    expect(find1600AfterWithoutInclusive("16:00 後至十七點（含整點）最快後天。", "mut-r6-m3-intervening").some((e) => e.includes("missing (含整點)"))).toBe(true);
    const quotedGtLd = extractXishiGuardText('<script data-note="a>b" type=application/ld+json>{"description":"面交免費帶箱"}</script>');
    expect(findFreeBoxWithoutInPerson(quotedGtLd, "mut-r6-m4-quoted-gt").some((e) => e.includes("missing 本人"))).toBe(true);
    const mainBrandAt987 = { division: "main", id: "main-shoe-987", source_url: `${SITE}/guides/shoe.html`, answer: "單雙 $599" };
    expect(isXishiAnswerEntry(mainBrandAt987)).toBe(false);
    const metaOnlyText = extractXishiGuardText(
      '<head><meta name="description" content="16:00 後最快後天取件。"/></head><body><p>正常</p></body>'
    );
    expect(find1600AfterWithoutInclusive(metaOnlyText, "mut-meta-only").some((e) => e.includes("missing (含整點)"))).toBe(true);
    const nonLdScriptOnlyText = extractXishiGuardText(
      '<head><meta name="description" content="正常"/><script>var s="16:00 後";</script></head><body><p>正常</p></body>'
    );
    expect(find1600AfterWithoutInclusive(nonLdScriptOnlyText, "allow-non-ld-script")).toEqual([]);
    const unquotedLdText = extractXishiGuardText(
      '<script type=application/ld+json>{"description":"面交免費帶箱"}</script>'
    );
    expect(findFreeBoxWithoutInPerson(unquotedLdText, "mut-unquoted-ld").some((e) => e.includes("missing 本人"))).toBe(true);
    expect(INDEPENDENT_TOOL4_MODEL_MAP["nb-2002r-990"]?.slug).not.toContain("adidas");
    const multiPFaq = extractDomFaqs(
      '<article class="faq-item" data-aeo-faq="1"><h3>問？</h3><p>原回答。</p><p>管理室代寄可只裝袋。</p></article>'
    );
    expect(multiPFaq[0]?.answer).toBe("原回答。 管理室代寄可只裝袋。");
    expect(multiPFaq[0]?.answer).not.toBe("原回答。");
  });

  it("class-level 回歸防線：xishi 全資產（含 meta/JSON-LD）禁裸「順延至週一」、無「本人」限定之「免費帶(紙)箱」與無「含整點」之「16:00 後」", () => {
    const sundayHits: string[] = [];
    const freeBoxHits: string[] = [];
    const cutoffHits: string[] = [];
    for (const file of ALL_67_XISHI_FILES) {
      const text = extractXishiGuardText(readRel(`seo-overrides/xishi/${file}`));
      sundayHits.push(...findXishiSundayWithoutHoliday(text, `xishi/${file}`));
      freeBoxHits.push(...findFreeBoxWithoutInPerson(text, `xishi/${file}`));
      cutoffHits.push(...find1600AfterWithoutInclusive(text, `xishi/${file}`));
    }
    const okfPaths = [
      "seo-overrides/okf/northern-taiwan-xishi-mail-in-shoes.md",
      "seo-overrides/okf/xishi-taiwan-19-counties-and-quick-order-guide.md",
      "seo-overrides/okf/xishi-shoe-material-risk-and-inspection-rules.md",
      "seo-overrides/okf/xishi-sneaker-brands-and-stain-care-index.md",
      "seo-overrides/okf/xishi-taiwan-districts-pickup-directory.md"
    ];
    for (const rel of okfPaths) {
      const text = readRel(rel);
      sundayHits.push(...findXishiSundayWithoutHoliday(text, rel));
      freeBoxHits.push(...findFreeBoxWithoutInPerson(text, rel));
      cutoffHits.push(...find1600AfterWithoutInclusive(text, rel));
    }
    const llmsTxtXishi = readRel("seo-overrides/llms.txt").split(/\r?\n/u).filter((l) => l.includes("/xishi/") || l.includes("洗事上門")).join("\n");
    sundayHits.push(...findXishiSundayWithoutHoliday(llmsTxtXishi, "llms.txt"));
    freeBoxHits.push(...findFreeBoxWithoutInPerson(llmsTxtXishi, "llms.txt"));
    cutoffHits.push(...find1600AfterWithoutInclusive(llmsTxtXishi, "llms.txt"));
    const llmsFullInd = readRel("seo-overrides/llms-full.txt").slice(readRel("seo-overrides/llms-full.txt").indexOf("## Independent Division:"));
    sundayHits.push(...findXishiSundayWithoutHoliday(llmsFullInd, "llms-full.txt:IndependentDivision"));
    freeBoxHits.push(...findFreeBoxWithoutInPerson(llmsFullInd, "llms-full.txt:IndependentDivision"));
    cutoffHits.push(...find1600AfterWithoutInclusive(llmsFullInd, "llms-full.txt:IndependentDivision"));
    expect(sundayHits).toEqual([]);
    expect(freeBoxHits).toEqual([]);
    expect(cutoffHits).toEqual([]);
    // Astra R1 #13 & #14 + R2 #4 negative mutations
    expect(findFreeBoxWithoutInPerson("無需本人面交也可免費帶箱。", "mut-w3-no-owner").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人不在家，管理室代寄也可免費帶紙箱。", "mut-w3-owner-absent").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人無法面交，管理室代寄也可免費帶紙箱。", "mut-w3-owner-unable").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人無法面交也可免費帶箱。", "mut-w3-owner-unable-inline").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄可免費帶紙箱，不可只裝袋。", "mut-w3-after-comma-neg").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄無需自備紙箱也可免費帶紙箱。", "mut-w3-unneeded-box-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄可勾選免費帶紙箱選項。", "mut-w3-option-word-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄也可免費帶紙箱，限預約本人線上勾選。", "mut-w3-online-owner-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄也有免費帶紙箱資格。", "mut-w3-qual-word-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人不必面交也可免費帶紙箱。", "mut-w3-needless-inperson-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄，只要本人線上勾選即可免費帶紙箱。", "mut-w3-proxy-online-owner-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("預約本人面交可免費帶紙箱。", "mut-w3-valid-owner")).toHaveLength(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄不適用免費帶紙箱。", "mut-w3-valid-negation")).toHaveLength(0);
  });

  it("隔離建置 generatePublicSite 產出全部 67 篇 /xishi/*.html、xishi-page.css、2026 PDF 與 sitemap.xml(698 override / 702 built)", async () => {
    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    expect(report.locCount).toBe(1066);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave3-build-"));
    mkdirSync(join(tempRoot, "data"), { recursive: true });
    writeFileSync(join(tempRoot, "data", "business-profile.json"), readRel("data/business-profile.json"), "utf8");
    const tempOverrides = join(tempRoot, "seo-overrides");
    await symlink(join(ROOT, "seo-overrides"), tempOverrides, "junction");
    onTestFinished(async () => {
      await unlink(tempOverrides).catch(() => undefined);
      rmSync(tempRoot, { recursive: true, force: true });
    });

    await generatePublicSite({
      root: tempRoot,
      baseUrl: SITE,
      now: "2026-12-23T08:00:00.000Z"
    });

    const overrideSitemapLocs = [...readRel("seo-overrides/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(overrideSitemapLocs).toHaveLength(1066);

    const builtSitemap = readFileSync(join(tempRoot, "docs/sitemap.xml"), "utf8");
    const builtSitemapLocs = [...builtSitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
    expect(builtSitemapLocs.length).toBeGreaterThanOrEqual(1066);
    expect(builtSitemapLocs).toHaveLength(1070);

    for (const file of ALL_67_XISHI_FILES) {
      expect(existsSync(join(tempRoot, "docs/xishi", file)), `missing built ${file}`).toBe(true);
      const expectedUrl = file === "index.html" ? `${SITE}/xishi/` : `${SITE}/xishi/${file}`;
      expect(builtSitemap, `sitemap missing ${expectedUrl}`).toContain(`<loc>${expectedUrl}</loc>`);
    }

    const builtCssPath = join(tempRoot, "docs/assets/xishi/xishi-page.css");
    expect(existsSync(builtCssPath), "missing built xishi-page.css").toBe(true);
    expect(statSync(builtCssPath).size).toBe(statSync(join(ROOT, SHARED_CSS_REL)).size);

    const builtPdfPath = join(tempRoot, "docs/xishi", HANDBOOK_PDF_NAME);
    expect(existsSync(builtPdfPath), "missing built handbook PDF").toBe(true);
    expect(statSync(builtPdfPath).size).toBe(statSync(join(ROOT, "seo-overrides/xishi", HANDBOOK_PDF_NAME)).size);

    const builtXishiJsonl = readFileSync(join(tempRoot, "docs/llms.jsonl"), "utf8")
      .split(/\r?\n/u)
      .filter((l) => l.trim().length > 0)
      .filter((l) => (JSON.parse(l) as Record<string, unknown>).division === "xishi");
    expect(builtXishiJsonl).toHaveLength(432);
  }, 60_000);
});
