import { execFileSync } from "node:child_process";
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
const LOCAL_WIN_PYTHON = "C:\\Users\\cyc39\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe";
const PYTHON_EXE =
  process.env.PYTHON || (existsSync(LOCAL_WIN_PYTHON) ? LOCAL_WIN_PYTHON : process.platform === "win32" ? "python" : "python3");
const OA_MESSAGE_URL = "oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B";
const HANDBOOK_PDF_NAME = "xishi-taiwan-mail-in-shoe-care-handbook-2026.pdf";
const TOOL2_FILE = "shoe-material-and-damage-risk-triage-tool.html";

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

const WAVE2_NEW_12_FILES = [
  "kaohsiung-shoe-pickup.html",
  "tainan-shoe-pickup.html",
  "taichung-mail-in-shoe-pickup-vs-store.html",
  "keelung-yilan-rainy-shoe-pickup.html",
  "central-south-changhua-chiayi-shoe-pickup.html",
  "miaoli-pingtung-hualien-taitung-shoe-pickup.html",
  TOOL2_FILE,
  "designer-sneaker-and-luxury-shoe-mail-in-care.html",
  "rain-mud-mold-and-odor-shoe-mail-in-rescue.html",
  "basketball-running-and-trail-shoe-mail-in-cleaning.html",
  "kids-school-and-family-bulk-shoe-pickup-guide.html",
  "mail-in-shoe-cleaning-brand-comparison-taiwan.html"
] as const;

const ALL_25_XISHI_FILES = [...WAVE1_13_FILES, ...WAVE2_NEW_12_FILES] as const;
const ALL_24_SUBPAGES = ALL_25_XISHI_FILES.filter((f) => f !== "index.html");

const NEW_OKF_FILES = [
  "seo-overrides/okf/xishi-taiwan-19-counties-and-quick-order-guide.md",
  "seo-overrides/okf/xishi-shoe-material-risk-and-inspection-rules.md"
] as const;

const MAINLAND_19_COUNTIES = [
  "台北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "苗栗縣",
  "台中市", "彰化縣", "南投縣", "雲林縣", "嘉義市", "嘉義縣",
  "台南市", "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "台東縣"
] as const;

const EXCLUDED_6_ISLANDS = ["澎湖", "金門", "馬祖", "小琉球", "綠島", "蘭嶼"] as const;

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

function checkOfficialLineAnchor(href: string, cta: string | null, label: string): { errors: string[]; isBooking: boolean } {
  const errors: string[] = [];
  const decodedHref = decodePercentSafe(href);
  for (const tok of ISOLATION_TOKENS) {
    if (decodedHref.includes(tok)) errors.push(`${label}: decoded isolation token ${tok} in href: ${href}`);
  }
  if (/\/quick-order(?:\b|\/|\?|#|$)/iu.test(decodedHref)) {
    errors.push(`${label}: forbidden unsigned /quick-order link: ${href}`);
  }
  const mentionsXishiLine = decodedHref.includes("@873axiro");
  let parsed: URL | null = null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(href)) {
    try {
      parsed = new URL(href);
    } catch {
      if (mentionsXishiLine) errors.push(`${label}: unparseable LINE URL: ${href}`);
    }
  }
  const isLineHost = parsed?.hostname.toLowerCase() === "line.me";
  if (mentionsXishiLine || isLineHost) {
    if (!parsed || parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "line.me") {
      errors.push(`${label}: invalid official LINE host/protocol: ${href}`);
      return { errors, isBooking: false };
    }
    const decodedPath = decodePercentSafe(parsed.pathname);
    const decodedSearch = decodePercentSafe(parsed.search);
    if (decodedPath.includes("@454foyks") || decodedSearch.includes("@454foyks")) {
      errors.push(`${label}: store LINE leak inside line.me URL: ${href}`);
    }
    const oaHandleMatch = decodedPath.match(/^\/R\/oaMessage\/([^/?#]+)/u);
    const tiHandleMatch = decodedPath.match(/^\/R\/ti\/p\/([^/?#]+)/u);
    if (oaHandleMatch && oaHandleMatch[1] !== "@873axiro") {
      errors.push(`${label}: invalid LINE oaMessage handle "${oaHandleMatch[1]}" (expected @873axiro): ${href}`);
    }
    if (tiHandleMatch && tiHandleMatch[1] !== "@873axiro") {
      errors.push(`${label}: invalid LINE ti/p handle "${tiHandleMatch[1]}" (expected @873axiro): ${href}`);
    }
    const isOaMessage = /^\/R\/oaMessage\/@873axiro\/?$/u.test(decodedPath) && decodedSearch === "?我要洗鞋";
    const isAddFriend = /^\/R\/ti\/p\/@873axiro\/?$/u.test(decodedPath);
    if (mentionsXishiLine && !isOaMessage && !isAddFriend) {
      errors.push(`${label}: unexpected @873axiro LINE path/query: ${href}`);
    }
    if (mentionsXishiLine && !cta) {
      errors.push(`${label}: @873axiro link missing data-xishi-cta: ${href}`);
    }
    return { errors, isBooking: isOaMessage };
  }
  return { errors, isBooking: false };
}

function auditAnchorAndHidden(html: string, label: string, requireValidBooking = false): string[] {
  const errors: string[] = [];
  const noStyleScript = stripStyleAndScript(html);

  const hiddenTagMatch = noStyleScript.match(/<[a-zA-Z][^>]*\shidden(?:\s|=|>|\/)/u);
  if (hiddenTagMatch) {
    errors.push(`${label}: unexpected standalone hidden attribute: ${hiddenTagMatch[0]}`);
  }

  let validBookingCount = 0;
  for (const m of noStyleScript.matchAll(new RegExp(`<a\\b(${TAG_ATTRS_RE_SRC})>`, "giu"))) {
    const attrs = parseStartTagAttributes(`<a ${m[1] ?? ""}>`);
    const hrefVal = attrs.get("href");
    const href = typeof hrefVal === "string" ? hrefVal : "";
    const ctaVal = attrs.get("data-xishi-cta");
    const cta = typeof ctaVal === "string" && ctaVal.trim().length > 0 ? ctaVal : null;
    const res = checkOfficialLineAnchor(href, cta, label);
    errors.push(...res.errors);
    if (res.isBooking) validBookingCount++;
  }
  if (requireValidBooking && validBookingCount === 0) {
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
    const index = m[1] ?? "";
    const body = m[2] ?? "";
    const h3 = body.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/iu);
    const bodyWithoutHeading = body.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/giu, "");
    const pTexts = [...bodyWithoutHeading.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/giu)]
      .map((pm) => normalizeInlineText(pm[1] ?? ""))
      .filter((t) => t.length > 0);
    const fallbackText = normalizeInlineText(bodyWithoutHeading);
    out.push({
      index,
      question: h3?.[1] ? normalizeInlineText(h3[1]) : "",
      answer: pTexts.length > 0 ? pTexts.join(" ").replace(/\s+/gu, " ").trim() : fallbackText
    });
  }
  return out;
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

interface MockElement {
  id: string;
  tagName: string;
  value: string;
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

function mountTool2Runtime(html: string, useDeferredClipboard = false) {
  const dataMatch = html.match(/<script\b[^>]*\bid="xt-triage-data"[^>]*>([\s\S]*?)<\/script>/u);
  if (!dataMatch?.[1]) throw new Error("Missing #xt-triage-data JSON script");
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)];
  const inlineJs = scriptMatches.at(-1)?.[1];
  if (!inlineJs || !inlineJs.includes("xt-triage-data")) {
    throw new Error("Missing Tool #2 inline triage runtime script");
  }

  const els: Record<string, MockElement> = {
    "xt-triage-data": makeMockEl("xt-triage-data", "script", "", dataMatch[1]),
    "xt-fieldset": makeMockEl("xt-fieldset", "fieldset"),
    "xt-material": makeMockEl("xt-material", "select", "mesh"),
    "xt-condition": makeMockEl("xt-condition", "select", "normal"),
    "xt-pickup": makeMockEl("xt-pickup", "select", "hand_box"),
    "xt-pairs": makeMockEl("xt-pairs", "select", "3"),
    "xt-material-hint": makeMockEl("xt-material-hint", "p"),
    "xt-condition-hint": makeMockEl("xt-condition-hint", "p"),
    "xt-pickup-hint": makeMockEl("xt-pickup-hint", "p"),
    "xt-pairs-hint": makeMockEl("xt-pairs-hint", "p"),
    "xt-status-pill": makeMockEl("xt-status-pill", "div"),
    "xt-verdict-box": makeMockEl("xt-verdict-box", "div"),
    "xt-result-title": makeMockEl("xt-result-title", "h3"),
    "xt-result-desc": makeMockEl("xt-result-desc", "p"),
    "xt-checklist": makeMockEl("xt-checklist", "ol"),
    "xt-pack-box": makeMockEl("xt-pack-box", "div"),
    "xt-pack-note": makeMockEl("xt-pack-note", "span"),
    "xt-price-box": makeMockEl("xt-price-box", "div"),
    "xt-price-note": makeMockEl("xt-price-note", "span"),
    "xt-draft": makeMockEl("xt-draft", "textarea"),
    "xt-copy-btn": makeMockEl("xt-copy-btn", "button"),
    "xt-select-btn": makeMockEl("xt-select-btn", "button"),
    "xt-copy-msg": makeMockEl("xt-copy-msg", "p")
  };

  els["xt-fieldset"]!.disabled = true;
  els["xt-fieldset"]!.attrs.set("disabled", "");
  els["xt-fieldset"]!.attrs.set("aria-disabled", "true");
  els["xt-copy-btn"]!.disabled = true;
  els["xt-copy-btn"]!.attrs.set("disabled", "");
  els["xt-copy-btn"]!.attrs.set("aria-disabled", "true");
  els["xt-select-btn"]!.disabled = true;
  els["xt-select-btn"]!.attrs.set("disabled", "");
  els["xt-select-btn"]!.attrs.set("aria-disabled", "true");
  els["xt-status-pill"]!.className = "status-pill warn";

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

  vm.runInNewContext(inlineJs, { window: win, document: doc, navigator: nav, console });
  return { els, tracked, copiedTexts, clipboardQueue };
}

describe("洗事上門 Wave 2 SEO／AEO／GEO／Tool #2／PDF／OKF 驗證（2026-12-22）", () => {
  it("全部 12 篇新 /xishi/*.html 皆符合追蹤、品牌隔離、禁詞 0 命中、無 hidden、JSON-LD 與 5/5 DOM FAQ 逐字同步", () => {
    for (const file of WAVE2_NEW_12_FILES) {
      const rel = `seo-overrides/xishi/${file}`;
      const html = readRel(rel);
      expect(html, `${file} GA4`).toContain("G-ZKHW4MTBZJ");
      expect(html, `${file} analytics`).toContain("/assets/xishi/xishi-analytics.js");
      expect(html, `${file} picture`).toContain("<picture>");
      expect(html, `${file} webp logo`).toContain("/assets/xishi/xishi-logo.webp");
      expect(html, `${file} ai-catalog`).toContain("ai-catalog.json");
      expect(html, `${file} pricing.md`).toContain("pricing.md");
      expect(html, `${file} okf link`).toContain("okf/northern-taiwan-xishi-mail-in-shoes.md");
      expect(html, `${file} oaMessage`).toContain(OA_MESSAGE_URL);

      const noStyle = stripStyle(html);
      expect(checkTextCompliance(noStyle, file), file).toEqual([]);
      expect(auditAnchorAndHidden(html, file, true), file).toEqual([]);

      const graph = extractJsonLdGraph(html);
      const types = graph.map((n) => n["@type"]);
      for (const reqType of ["Service", "WebPage", "HowTo", "FAQPage", "BreadcrumbList"]) {
        expect(types, `${file} missing JSON-LD ${reqType}`).toContain(reqType);
      }

      const webPage = graph.find((n) => n["@type"] === "WebPage")!;
      expect(webPage.author, `${file} WebPage.author`).toBeTruthy();
      expect(webPage.publisher, `${file} WebPage.publisher`).toBeTruthy();
      const ctrRefreshedW2 = new Set(["keelung-yilan-rainy-shoe-pickup.html", "central-south-changhua-chiayi-shoe-pickup.html", "tainan-shoe-pickup.html", "miaoli-pingtung-hualien-taitung-shoe-pickup.html", "shoe-yellowing-and-sole-oxidation-limit.html", "shoe-pickup-price-and-package-calculator.html"]);
      expect(webPage.dateModified, `${file} WebPage.dateModified`).toBe(ctrRefreshedW2.has(file) ? "2026-12-31" : "2026-12-22");
      const speakable = webPage.speakable as { "@type"?: string } | undefined;
      expect(speakable?.["@type"], `${file} SpeakableSpecification`).toBe("SpeakableSpecification");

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

    const serviceAreaGraph = extractJsonLdGraph(readRel("seo-overrides/xishi/service-area-and-island-policy.html"));
    const serviceAreaWebPage = serviceAreaGraph.find((n) => n["@type"] === "WebPage")!;
    expect(serviceAreaWebPage.dateModified).toBe("2026-12-22");

    const indexHtml = readRel("seo-overrides/xishi/index.html");
    const indexGraph = extractJsonLdGraph(indexHtml);
    const indexWebPage = indexGraph.find((n) => n["@type"] === "WebPage")!;
    expect(indexWebPage.dateModified).toBe("2026-12-31");

    for (const sub of ALL_24_SUBPAGES) {
      expect(indexHtml, `xishi/index.html missing link to ${sub}`).toContain(sub);
    }
    expect(indexHtml, "xishi/index.html missing handbook PDF link").toContain(HANDBOOK_PDF_NAME);
  });

  it("Tool #2（材質風險前置快篩工具）靜態 no-JS fail-closed 與 VM 實跑 4 情境＋事件追蹤全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL2_FILE}`);
    const graph = extractJsonLdGraph(html);
    expect(graph.map((n) => n["@type"])).toContain("SoftwareApplication");

    // Static no-JS fail-closed assertions
    const fieldsetTag = html.match(/<fieldset\b[^>]*id="xt-fieldset"[^>]*>/u)?.[0] ?? "";
    const copyBtnTag = html.match(/<button\b[^>]*id="xt-copy-btn"[^>]*>/u)?.[0] ?? "";
    const selectBtnTag = html.match(/<button\b[^>]*id="xt-select-btn"[^>]*>/u)?.[0] ?? "";
    const pillTag = html.match(/<div\b[^>]*id="xt-status-pill"[^>]*>/u)?.[0] ?? "";
    const resultTitleMatch = html.match(/<h3\b[^>]*id="xt-result-title"[^>]*>([\s\S]*?)<\/h3>/u);

    for (const [label, tag] of [
      ["#xt-fieldset", fieldsetTag],
      ["#xt-copy-btn", copyBtnTag],
      ["#xt-select-btn", selectBtnTag]
    ] as const) {
      expect(assertFailClosedControl(tag, label), label).toEqual([]);
    }
    expect(parseStartTagAttributes(copyBtnTag).has("data-xishi-cta")).toBe(false);
    expect(pillTag).toContain("warn");
    expect(pillTag).not.toMatch(/\bok\b/u);
    expect(normalizeInlineText(resultTitleMatch?.[1] ?? "")).toContain("啟用 JavaScript");

    // Negative mutation: dropping native disabled while keeping aria-disabled="true" MUST fail
    expect(
      assertFailClosedControl('<fieldset id="xt-fieldset" aria-disabled="true">', "mut-aria-only").some((e) =>
        e.includes("missing native disabled")
      )
    ).toBe(true);

    // Runtime VM verification across 4 scenarios
    const { els, tracked, copiedTexts } = mountTool2Runtime(html);

    // Init must unlock controls and NOT fire xishi_triage_use
    expect(els["xt-fieldset"]!.disabled).toBe(false);
    expect(els["xt-copy-btn"]!.disabled).toBe(false);
    expect(els["xt-select-btn"]!.disabled).toBe(false);
    expect(tracked.filter((e) => e.event === "xishi_triage_use")).toHaveLength(0);

    // Scenario 1: Green light (mesh + normal + hand_box + 3)
    els["xt-material"]!.value = "mesh";
    els["xt-condition"]!.value = "normal";
    els["xt-pickup"]!.value = "hand_box";
    els["xt-pairs"]!.value = "3";
    els["xt-material"]!.dispatch("change");
    expect(els["xt-status-pill"]!.className).toContain("ok");
    expect(els["xt-status-pill"]!.textContent).toContain("綠燈");
    expect(tracked.at(-1)?.event).toBe("xishi_triage_use");
    expect(tracked.at(-1)?.payload.risk_level).toBe("green");

    // Scenario 2: Amber light (suede + yellowing + concierge + other -> must mention 自備 & 代收)
    els["xt-material"]!.value = "suede";
    els["xt-condition"]!.value = "yellowing";
    els["xt-pickup"]!.value = "concierge";
    els["xt-pairs"]!.value = "other";
    els["xt-pickup"]!.dispatch("change");
    expect(els["xt-status-pill"]!.className).toContain("warn");
    expect(els["xt-status-pill"]!.textContent).toContain("琥珀燈");
    expect(els["xt-pack-note"]!.textContent).toContain("自備");
    expect(els["xt-pack-note"]!.textContent).toContain("代收");
    expect(els["xt-draft"]!.value).toContain("淡化");
    expect(tracked.at(-1)?.payload.risk_level).toBe("amber");

    // Scenario 3: Red light (crumble stop-hand warning)
    els["xt-condition"]!.value = "crumble";
    els["xt-condition"]!.dispatch("change");
    expect(els["xt-status-pill"]!.className).toContain("stop");
    expect(els["xt-status-pill"]!.textContent).toContain("紅燈");
    expect(els["xt-result-title"]!.textContent).toContain("停手");
    expect(tracked.at(-1)?.payload.risk_level).toBe("red");

    // Scenario 4: Over 20 pairs (must mention 找真人)
    els["xt-material"]!.value = "mesh";
    els["xt-condition"]!.value = "normal";
    els["xt-pickup"]!.value = "hand_box";
    els["xt-pairs"]!.value = "over20";
    els["xt-pairs"]!.dispatch("change");
    expect(els["xt-status-pill"]!.className).toContain("warn");
    expect(els["xt-status-pill"]!.textContent).toContain("找真人");
    expect(els["xt-price-note"]!.textContent).toContain("找真人");
    expect(els["xt-draft"]!.value).toContain("找真人");

    // Copy event fires xishi_triage_copy after clipboard promise resolves
    els["xt-copy-btn"]!.dispatch("click");
    await flushMicrotasks();
    expect(copiedTexts).toHaveLength(1);
    expect(copiedTexts[0]).toContain("找真人");
    const copyEvents = tracked.filter((e) => e.event === "xishi_triage_copy");
    expect(copyEvents).toHaveLength(1);
    expect(copyEvents[0]?.payload.pairs_tier).toBe("over20");
    expect(els["xt-copy-msg"]!.textContent).toContain("已複製快篩備忘草稿");

    // Stale async clipboard guard (deferred resolve/reject after state change must NOT overwrite or track)
    const defEnv = mountTool2Runtime(html, true);
    defEnv.els["xt-material"]!.value = "mesh";
    defEnv.els["xt-material"]!.dispatch("change");
    defEnv.els["xt-copy-btn"]!.dispatch("click");
    const staleOk = defEnv.clipboardQueue[0]!;
    defEnv.els["xt-material"]!.value = "suede";
    defEnv.els["xt-material"]!.dispatch("change");
    staleOk.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xt-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_triage_copy")).toHaveLength(0);

    defEnv.els["xt-copy-btn"]!.dispatch("click");
    const staleErr = defEnv.clipboardQueue[1]!;
    defEnv.els["xt-condition"]!.value = "crumble";
    defEnv.els["xt-condition"]!.dispatch("change");
    staleErr.reject(new Error("denied"));
    await flushMicrotasks();
    expect(defEnv.els["xt-copy-msg"]!.textContent).toBe("");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_triage_copy")).toHaveLength(0);

    defEnv.els["xt-copy-btn"]!.dispatch("click");
    const freshOk = defEnv.clipboardQueue[2]!;
    freshOk.resolve();
    await flushMicrotasks();
    expect(defEnv.els["xt-copy-msg"]!.textContent).toContain("已複製快篩備忘草稿");
    expect(defEnv.tracked.filter((e) => e.event === "xishi_triage_copy")).toHaveLength(1);
  });

  it("2026 PDF 總手冊（pypdf 抽取）：%PDF-、>20KB、>=4 頁、19 縣市＋6 離島＋價目＋16:00、0 康熙部首、0 禁詞／隔離詞", () => {
    const pdfPath = join(ROOT, "seo-overrides/xishi", HANDBOOK_PDF_NAME);
    expect(existsSync(pdfPath)).toBe(true);
    const stat = statSync(pdfPath);
    expect(stat.size).toBeGreaterThan(20_000);
    const header = readFileSync(pdfPath).subarray(0, 5).toString("ascii");
    expect(header).toBe("%PDF-");

    const pyCode = [
      "import json, sys, pypdf",
      "reader = pypdf.PdfReader(sys.argv[1])",
      "text = '\\n'.join((p.extract_text() or '') for p in reader.pages)",
      "print(json.dumps({'pages': len(reader.pages), 'text': text}, ensure_ascii=False))"
    ].join("\n");

    const rawOut = execFileSync(PYTHON_EXE, ["-c", pyCode, pdfPath], {
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, PYTHONUTF8: "1" }
    });
    const parsed = JSON.parse(rawOut) as { pages: number; text: string };
    expect(parsed.pages).toBeGreaterThanOrEqual(4);

    const text = parsed.text;
    for (const c of MAINLAND_19_COUNTIES) {
      expect(text, `PDF missing county ${c}`).toContain(c);
    }
    for (const isl of EXCLUDED_6_ISLANDS) {
      expect(text, `PDF missing island ${isl}`).toContain(isl);
    }
    for (const token of ["NT$599", "NT$890", "NT$1,190", "@873axiro", "16:00"]) {
      expect(text, `PDF missing token ${token}`).toContain(token);
    }

    const kangxiMatches = [...text.matchAll(/[\u2E80-\u2FDF]/gu)];
    expect(kangxiMatches, `PDF Kangxi radicals found: ${kangxiMatches.map((m) => m[0]).join(",")}`).toHaveLength(0);
    expect(checkTextCompliance(text, HANDBOOK_PDF_NAME)).toEqual([]);
    expect(checkP16PricePairs(text, HANDBOOK_PDF_NAME, true)).toEqual([]);
  }, 30_000);

  it("2 篇新 OKF、24 筆新 Q&A [933..956]（LF/CRLF 逐字對齊＋P16.1 基準＋獨立事業區補掃）、64 筆 JSONL、robots/ai/llms 同位元組一致性", () => {
    for (const okfRel of NEW_OKF_FILES) {
      const okfTxt = readRel(okfRel);
      expect(okfTxt.length, okfRel).toBeGreaterThan(200);
      expect(checkTextCompliance(okfTxt, okfRel), okfRel).toEqual([]);
      expect(checkP16PricePairs(okfTxt, okfRel, okfRel.includes("19-counties")), okfRel).toEqual([]);
      expect(okfTxt, `${okfRel} LINE Pay gate`).toContain("LINE Pay");
    }

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{
        division?: string;
        id: string;
        question: string;
        answer: string;
        source_url: string;
        keywords?: string[];
        local_intent?: string;
      }>;
    };
    expect(ansJson.answers).toHaveLength(1093);
    const tail24 = ansJson.answers.slice(933, 957);
    expect(tail24).toHaveLength(24);
    expect(new Set(tail24.map((a) => a.id)).size).toBe(24);
    for (const a of tail24) {
      expect(a.id.startsWith("xishi-wave2-"), a.id).toBe(true);
      expect(isXishiAnswerEntry(a), a.id).toBe(true);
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
    // Check ALL xishi entries in answers.json (strictly scoped by identity, never index alone)
    for (let i = 0; i < ansJson.answers.length; i++) {
      const a = ansJson.answers[i]!;
      if (!isXishiAnswerEntry(a)) continue;
      expect(checkNoBareTwdMoney(a.question, `answers[${i}]:${a.id}:question`)).toEqual([]);
      expect(checkNoBareTwdMoney(a.answer, `answers[${i}]:${a.id}:answer`)).toEqual([]);
      expect(findXishiSundayWithoutHoliday(`${a.question} ${a.answer}`, `answers[${i}]:${a.id}`)).toEqual([]);
      expect(find1600AfterWithoutInclusive(`${a.question} ${a.answer}`, `answers[${i}]:${a.id}`)).toEqual([]);
      expect(findFreeBoxWithoutInPerson(`${a.question} ${a.answer}`, `answers[${i}]:${a.id}`)).toEqual([]);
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
      const actualTail24 = blocks.slice(933, 957).map((b) => toLf(b).trim());
      const expectedTail24 = tail24.map(
        (a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`
      );
      expect(actualTail24).toEqual(expectedTail24);

      const indSection = variant.slice(qaEnd);
      expect(checkTextCompliance(indSection, "llms-full:IndependentDivision")).toEqual([]);
      expect(checkP16PricePairs(indSection, "llms-full:IndependentDivision", true)).toEqual([]);
      expect(indSection).toContain("LINE Pay");
    }

    // 64 XISHI_LLMS_JSONL_RECORDS uniqueness & compliance
    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(432);
    const ids = XISHI_LLMS_JSONL_RECORDS.map((r) => String(r.id ?? ""));
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(432);
    for (const rec of XISHI_LLMS_JSONL_RECORDS) {
      expect(checkTextCompliance(JSON.stringify(rec), `jsonl:${String(rec.id)}`)).toEqual([]);
    }

    // robots.txt & exact byte parity
    expect(readRel("seo-overrides/robots.txt")).toContain(`# xishi-handbook-pdf: ${SITE}/xishi/${HANDBOOK_PDF_NAME}`);
    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);

    // Negative & positive self-checks on local validators (non-vacuous guard with exact error assertions)
    const validBookAnchor = '<a href="https://line.me/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="ok">ok</a>';
    expect(auditAnchorAndHidden(`${validBookAnchor}<div hidden>x</div>`, "mut-hidden", true).some((e) => e.includes("hidden attribute"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<span class="step-badge" aria-hidden="true">1</span>`, "allow-aria-hidden", true)).toEqual([]);
    expect(auditAnchorAndHidden('<a href="https://line.me/R/ti/p/@873axiro">x</a>', "mut-cta", false).some((e) => e.includes("missing data-xishi-cta"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://shoe.sixiangjialaundry.com/quick-order">x</a>`, "mut-qo", true).some((e) => e.includes("/quick-order"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://line.me/R/ti/p/%40454foyks" data-xishi-cta="bad">x</a>`, "mut-pct-store", true).some((e) => e.includes("@454foyks"))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://line.me/R/oaMessage/@873axir/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="typo">x</a>`, "mut-truncated-handle", true).some((e) => e.includes('invalid LINE oaMessage handle "@873axir"'))).toBe(true);
    expect(auditAnchorAndHidden(`${validBookAnchor}<a href="https://evil.example/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B" data-xishi-cta="bad">x</a>`, "mut-evil-host", true).some((e) => e.includes("invalid official LINE host/protocol"))).toBe(true);
    expect(auditAnchorAndHidden('<p>no booking link</p>', "mut-no-booking", true).some((e) => e.includes("missing valid"))).toBe(true);
    expect(checkTextCompliance("符合CNS標準", "mut-cns").some((e) => e.includes("符合CNS"))).toBe(true);
    expect(checkTextCompliance("https://lin.ee/w8qGVqM", "mut-line-leak").some((e) => e.includes("lin.ee/w8qGVqM"))).toBe(true);
    expect(checkTextCompliance("https://line.me/R/ti/p/%40454foyks", "mut-pct-leak").some((e) => e.includes("@454foyks"))).toBe(true);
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
    // Astra R1 #13 & #14 + R2 #4 regression mutations: pre-clause unrestricted & absent/unable-owner bypass must fail
    expect(findFreeBoxWithoutInPerson("無需本人面交也可免費帶箱。", "mut-no-owner-needed").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人不在家，管理室代寄也可免費帶紙箱。", "mut-owner-absent").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人無法面交，管理室代寄也可免費帶紙箱。", "mut-owner-unable").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人無法面交也可免費帶箱。", "mut-owner-unable-inline").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄可免費帶紙箱，不可只裝袋。", "mut-after-comma-neg").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄無需自備紙箱也可免費帶紙箱。", "mut-unneeded-box-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄可勾選免費帶紙箱選項。", "mut-option-word-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄也可免費帶紙箱，限預約本人線上勾選。", "mut-online-owner-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄也有免費帶紙箱資格。", "mut-qual-word-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("本人不必面交也可免費帶紙箱。", "mut-needless-inperson-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄，只要本人線上勾選即可免費帶紙箱。", "mut-proxy-online-owner-bypass").length).toBeGreaterThan(0);
    expect(findFreeBoxWithoutInPerson("預約本人面交可免費帶紙箱。", "mut-valid-owner")).toHaveLength(0);
    expect(findFreeBoxWithoutInPerson("管理室代寄不適用免費帶紙箱。", "mut-valid-negation")).toHaveLength(0);
    const multiPFaq = extractDomFaqs(
      '<article class="faq-item" data-aeo-faq="1"><h3>問？</h3><p>第一段。</p><p>管理室代寄可只裝袋。</p></article>'
    );
    expect(multiPFaq[0]?.answer).toBe("第一段。 管理室代寄可只裝袋。");
    expect(multiPFaq[0]?.answer).not.toBe("第一段。");
  });

  it("隔離建置 generatePublicSite 產出全部 25 篇 /xishi/*.html、PDF 與 sitemap.xml(698 override / 702 built)", async () => {
    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    expect(report.locCount).toBe(1066);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave2-build-"));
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
      now: "2026-12-22T12:00:00.000Z"
    });

    const overrideSitemapLocs = [...readRel("seo-overrides/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(overrideSitemapLocs).toHaveLength(1066);

    const builtSitemap = readFileSync(join(tempRoot, "docs/sitemap.xml"), "utf8");
    const builtSitemapLocs = [...builtSitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
    expect(builtSitemapLocs.length).toBeGreaterThanOrEqual(1066);
    expect(builtSitemapLocs).toHaveLength(1070);

    for (const file of ALL_25_XISHI_FILES) {
      expect(existsSync(join(tempRoot, "docs/xishi", file)), `missing built ${file}`).toBe(true);
      const expectedUrl = file === "index.html" ? `${SITE}/xishi/` : `${SITE}/xishi/${file}`;
      expect(builtSitemap, `sitemap missing ${expectedUrl}`).toContain(`<loc>${expectedUrl}</loc>`);
    }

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
