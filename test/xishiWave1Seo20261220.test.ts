import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed } from "../scripts/check-sitemap-links";
import { generatePublicSite, XISHI_LLMS_JSONL_RECORDS } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = "https://sixiangjialaundry.com";

const ALL_13_FILES = [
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

const PAGES_A = [
  "shoe-pickup-price-and-package-calculator.html",
  "courier-shoe-cleaning-vs-local-shop.html",
  "suede-mesh-leather-sneaker-mail-in-care.html",
  "no-box-packaging-and-sf-pickup-guide.html"
] as const;

const PAGES_B_OTHER_3 = [
  "shoe-yellowing-and-sole-oxidation-limit.html",
  "elder-and-busy-family-shoe-pickup.html",
  "other-pairs-quote-and-return-protection.html"
] as const;

// 18 core + 30 extended = 48 strict banned words
const BANNED_48 = [
  "保證", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎", "防水", "賠",
  "退單", "不下水", "如新", "陰乾", "除霉", "上色覆蓋", "只補", "白鞋", "小白鞋",
  "不保證", "全新", "回白", "全白", "像新的", "像新的一樣", "煥然一新", "100%",
  "第一", "最好", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "洗掉",
  "除掉", "完全去除", "除味", "退費", "補償", "負責", "永久", "免費到府",
  "本頁", "這頁", "本店實拍", "潤髮", "潤絲"
] as const;

function auditAnswerRecord(rec: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const s = JSON.stringify(rec);
  const id = String(rec.id ?? "unknown");
  for (const w of BANNED_48) {
    if (s.includes(w)) errors.push(`answers.json:${id}: banned word ${w}`);
  }
  for (const bad of [...ISOLATION_TOKENS, "青海路"]) {
    if (s.includes(bad)) errors.push(`answers.json:${id}: isolation leak ${bad}`);
  }
  return errors;
}

const ISOLATION_TOKENS = ["@454foyks", "04-2452-7411", "0968327653", "0968-327-653", "/go/line.html"] as const;

function readRel(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function readBuf(rel: string): Buffer {
  return readFileSync(join(ROOT, rel));
}

function extractJsonLdGraph(html: string): Array<Record<string, unknown>> {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u);
  if (!match?.[1]) throw new Error("Missing JSON-LD script block");
  const parsed = JSON.parse(match[1]) as { "@graph"?: Array<Record<string, unknown>> };
  if (!Array.isArray(parsed["@graph"])) throw new Error("Missing JSON-LD @graph array");
  return parsed["@graph"];
}

function stripStyleOnly(html: string): string {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "");
}

const HTML_ASCII_WS_CHAR_RE = /[ \t\n\f\r]/u;
const HTML_ASCII_WS_SPLIT_RE = /[ \t\n\f\r]+/u;

const HTML5_WIN1252_C1: Readonly<Record<number, number>> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178
};

function decodeHtmlEntities(raw: string): string {
  return raw.replace(
    /&#[xX]([0-9a-fA-F]+);?|&#(\d+);?|&(amp|lt|gt|quot|apos|nbsp|Tab|NewLine);/gu,
    (m, hex?: string, dec?: string, named?: string) => {
      if (hex !== undefined || dec !== undefined) {
        const cp = hex !== undefined ? Number.parseInt(hex, 16) : Number.parseInt(dec!, 10);
        if (!Number.isFinite(cp) || cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
          return "\uFFFD";
        }
        const mapped = HTML5_WIN1252_C1[cp];
        return String.fromCodePoint(mapped !== undefined ? mapped : cp);
      }
      switch (named) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        case "nbsp":
          return "\u00a0";
        case "Tab":
          return "\t";
        case "NewLine":
          return "\n";
        default:
          return m;
      }
    }
  );
}

function auditXishiHtml(file: string, html: string): string[] {
  const errors: string[] = [];
  if (!html.includes("G-ZKHW4MTBZJ")) errors.push(`${file}: missing GA4 G-ZKHW4MTBZJ`);
  if (!html.includes("/assets/xishi/xishi-analytics.js")) errors.push(`${file}: missing xishi-analytics.js`);
  if (!html.includes("ai-catalog.json")) errors.push(`${file}: missing ai-catalog.json link`);
  if (!html.includes("pricing.md")) errors.push(`${file}: missing pricing.md link`);
  if (!html.includes("okf/northern-taiwan-xishi-mail-in-shoes.md")) errors.push(`${file}: missing OKF link`);
  if (!html.includes("<picture>") || !html.includes("/assets/xishi/xishi-logo.webp")) {
    errors.push(`${file}: missing <picture> WebP logo`);
  }

  for (const tok of ISOLATION_TOKENS) {
    if (html.includes(tok)) errors.push(`${file}: isolation leak ${tok}`);
  }
  if (file !== "index.html" && html.includes("青海路")) {
    errors.push(`${file}: subpage isolation leak 青海路`);
  }

  // Scan prose + inline JSON (e.g., #xishi-calc-data) + inline scripts; strip <style> only so CSS 100% doesn't false-positive.
  const scanContent = stripStyleOnly(html);
  for (const w of BANNED_48) {
    if (scanContent.includes(w)) errors.push(`${file}: banned word in HTML/script/data: ${w}`);
  }

  // Scan real HTML start tags via tokenizer (skips script/style/comments, honors quoted attribute values)
  const tags = scanHtmlStartTags(html);

  // Every @873axiro anchor must have data-xishi-cta
  const lineAnchors = tags.filter((t) => {
    if (t.tagName !== "a") return false;
    const href = t.attrs.get("href") ?? "";
    return href.includes("@873axiro") || href.toLowerCase().includes("%40873axiro");
  });
  if (lineAnchors.length === 0) errors.push(`${file}: expected at least 1 @873axiro anchor`);
  for (const tag of lineAnchors) {
    if (!(tag.attrs.get("data-xishi-cta") ?? "").trim()) {
      errors.push(`${file}: @873axiro anchor missing data-xishi-cta: ${tag.raw}`);
    }
  }

  // Calculator copy button must NOT carry data-xishi-cta, and static no-JS HTML must fail closed (warn + native disabled + aria-disabled="true")
  if (file === "shoe-pickup-price-and-package-calculator.html") {
    const copyBtn = findStartTagById(tags, "button", "xc-copy-btn");
    const selectBtn = findStartTagById(tags, "button", "xc-select-btn");
    const fieldsetTag = findStartTagById(tags, "fieldset", "xc-fieldset");
    const statusPillTag = findStartTagById(tags, "div", "xc-status-pill");
    if (!copyBtn) errors.push(`${file}: missing #xc-copy-btn`);
    if (copyBtn?.attrs.has("data-xishi-cta")) errors.push(`${file}: #xc-copy-btn must not have data-xishi-cta`);
    const checkStaticDisabled = (label: string, tag: HtmlStartTag | null) => {
      if (!tag || !tag.attrs.has("disabled") || tag.attrs.get("aria-disabled") !== "true") {
        errors.push(`${file}: ${label} must be disabled and aria-disabled="true" in static no-JS HTML`);
      }
    };
    checkStaticDisabled("#xc-copy-btn", copyBtn);
    checkStaticDisabled("#xc-select-btn", selectBtn);
    checkStaticDisabled("#xc-fieldset", fieldsetTag);
    if (
      !statusPillTag ||
      !hasHtmlClass(statusPillTag, "status-pill") ||
      !hasHtmlClass(statusPillTag, "warn") ||
      hasHtmlClass(statusPillTag, "ok")
    ) {
      errors.push(`${file}: static #xc-status-pill must default to warn (not ok) without JS`);
    }
  }

  const graph = extractJsonLdGraph(html);
  const rawLd = JSON.stringify(graph);
  if (rawLd.includes("serviceSmsNumber")) errors.push(`${file}: JSON-LD still contains serviceSmsNumber`);
  for (const w of BANNED_48) {
    if (rawLd.includes(w)) errors.push(`${file}: banned word in JSON-LD: ${w}`);
  }

  const byType = new Map(graph.map((n) => [String(n["@type"] ?? ""), n]));
  if (!byType.has("Service")) errors.push(`${file}: missing Service node`);
  if (!byType.has("BreadcrumbList")) errors.push(`${file}: missing BreadcrumbList node`);

  const wp = byType.get("WebPage");
  if (!wp) {
    errors.push(`${file}: missing WebPage node`);
  } else {
    if (!wp.author) errors.push(`${file}: WebPage missing author`);
    if (!wp.publisher) errors.push(`${file}: WebPage missing publisher`);
    if ((wp.speakable as Record<string, unknown> | undefined)?.["@type"] !== "SpeakableSpecification") {
      errors.push(`${file}: WebPage missing SpeakableSpecification`);
    }
  }

  const faq = byType.get("FAQPage");
  if (!faq || !Array.isArray(faq.mainEntity)) {
    errors.push(`${file}: missing FAQPage`);
  } else {
    const expectedFaqCount = file === "index.html" ? 8 : 5;
    if (faq.mainEntity.length !== expectedFaqCount) {
      errors.push(`${file}: expected ${expectedFaqCount} FAQPage items, got ${faq.mainEntity.length}`);
    }
    // DOM FAQ <-> JSON-LD exact sync (legacy 2026-12-08 xishi/index.html has paraphrased/reordered DOM headings, verified count === 8 and flagged separately)
    const domQuestions = [...html.matchAll(/<article\b[^>]*class="faq-item"[^>]*>[\s\S]*?<h3>([\s\S]*?)<\/h3>/giu)].map(
      (m) => decodeHtmlEntities((m[1] ?? "").replace(/<[^>]+>/gu, "").trim())
    );
    if (file === "index.html") {
      if (domQuestions.length !== 8) {
        errors.push(`${file}: expected 8 DOM FAQ items, got ${domQuestions.length}`);
      }
    } else {
      for (const q of faq.mainEntity as Array<Record<string, unknown>>) {
        const name = String(q.name ?? "").trim();
        if (!domQuestions.includes(name)) {
          errors.push(`${file}: JSON-LD FAQ question missing from DOM: ${name}`);
        }
      }
    }
  }

  if (file === "shoe-pickup-price-and-package-calculator.html" && !byType.has("WebApplication")) {
    errors.push(`${file}: missing WebApplication node`);
  }
  if (file !== "index.html" && !byType.has("HowTo")) {
    errors.push(`${file}: missing HowTo node`);
  }
  return errors;
}

function makeAnalyticsHarness() {
  const events: Array<{ name: string; payload: Record<string, unknown> }> = [];
  const docListeners = new Map<string, Array<(e?: unknown) => void>>();
  const winListeners = new Map<string, Array<(e?: unknown) => void>>();

  const docEl = { scrollTop: 0, clientHeight: 800, scrollHeight: 4000 };
  const body = { dataset: { xishiPageId: "calc-test" }, scrollTop: 0, scrollHeight: 4000 };
  const windowObj: Record<string, unknown> = {
    location: { href: `${SITE}/xishi/test.html`, pathname: "/xishi/test.html" },
    pageYOffset: 0,
    innerHeight: 800,
    requestAnimationFrame: (cb: () => void) => cb(),
    setTimeout,
    gtag: (cmd: string, name: string, payload: Record<string, unknown>) => {
      if (cmd === "event") events.push({ name, payload });
    },
    addEventListener: (type: string, fn: (e?: unknown) => void) => {
      winListeners.set(type, [...(winListeners.get(type) ?? []), fn]);
    },
    removeEventListener: (type: string, fn: (e?: unknown) => void) => {
      winListeners.set(type, (winListeners.get(type) ?? []).filter((x) => x !== fn));
    }
  };
  const documentObj = {
    readyState: "complete",
    documentElement: docEl,
    body,
    addEventListener: (type: string, fn: (e?: unknown) => void) => {
      docListeners.set(type, [...(docListeners.get(type) ?? []), fn]);
    }
  };

  let nowMs = 10_000;
  const DateMock = { now: () => nowMs };
  const script = readRel("seo-overrides/assets/xishi/xishi-analytics.js");
  vm.runInNewContext(script, { window: windowObj, document: documentObj, URL, WeakMap, Date: DateMock });

  const makeEl = (attrs: Record<string, string>, text = "") => {
    const el: Record<string, unknown> = {
      nodeType: 1,
      id: attrs.id ?? "",
      textContent: text,
      hasAttribute: (k: string) => k in attrs,
      getAttribute: (k: string) => attrs[k] ?? "",
      closest: (sel: string) => {
        if (sel.includes("a[href]") && "href" in attrs) return el;
        if (sel.includes("[data-xishi-cta]") && "data-xishi-cta" in attrs) return el;
        return null;
      }
    };
    return el;
  };

  const click = (el: Record<string, unknown>) => {
    for (const fn of docListeners.get("click") ?? []) fn({ target: el });
  };
  const scrollTo = (y: number) => {
    windowObj.pageYOffset = y;
    docEl.scrollTop = y;
    for (const fn of winListeners.get("scroll") ?? []) fn();
  };

  return {
    windowObj,
    events,
    makeEl,
    click,
    scrollTo,
    advanceMs: (ms: number) => {
      nowMs += ms;
    }
  };
}

interface HtmlStartTag {
  kind: "start";
  tagName: string;
  attrs: Map<string, string>;
  raw: string;
  start: number;
  end: number;
  rawText?: string;
}

interface HtmlEndTag {
  kind: "end";
  tagName: string;
  attrs: Map<string, string>;
  raw: string;
  start: number;
  end: number;
}

type HtmlToken = HtmlStartTag | HtmlEndTag;

function asciiLower(s: string): string {
  let out = "";
  for (let idx = 0; idx < s.length; idx++) {
    const code = s.charCodeAt(idx);
    out += code >= 0x41 && code <= 0x5a ? String.fromCharCode(code + 32) : s[idx]!;
  }
  return out;
}

function asciiCaseInsensitivePattern(asciiWord: string): string {
  return [...asciiWord]
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 0x61 && code <= 0x7a) return `[${ch}${String.fromCharCode(code - 32)}]`;
      if (code >= 0x41 && code <= 0x5a) return `[${String.fromCharCode(code + 32)}${ch}]`;
      return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
}

const HTML_RAWTEXT_RCDATA_TAGS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "iframe",
  "noembed",
  "noframes",
  "xmp",
  "noscript"
]);

// WHATWG HTML5 tokenizer: ASCII whitespace only, short-circuit comments (<!-->, <!--->),
// RAWTEXT/RCDATA bodies (plus plaintext to EOF), inert nested <template> subtrees,
// unquoted attr values ending only on ASCII whitespace or '>', semicolon-optional numeric refs,
// and dropping unclosed EOF start tags or unclosed quoted attributes.
function scanHtmlTokens(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  const len = html.length;
  const isSpace = (ch: string) => HTML_ASCII_WS_CHAR_RE.test(ch);
  const isAsciiAlpha = (ch: string) => (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
  const isNameChar = (ch: string) => ch !== "" && !isSpace(ch) && ch !== "=" && ch !== "/" && ch !== ">";
  let templateDepth = 0;
  let i = 0;

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    if (html.startsWith("<!-->", lt)) {
      i = lt + 5;
      continue;
    }
    if (html.startsWith("<!--->", lt)) {
      i = lt + 6;
      continue;
    }
    if (html.startsWith("<!--", lt)) {
      const close = html.indexOf("-->", lt + 4);
      i = close < 0 ? len : close + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const close = html.indexOf(">", lt + 2);
      i = close < 0 ? len : close + 1;
      continue;
    }
    if (html[lt + 1] === "/") {
      let j = lt + 2;
      if (!isAsciiAlpha(html[j] ?? "")) {
        const close = html.indexOf(">", j);
        i = close < 0 ? len : close + 1;
        continue;
      }
      const nameStart = j;
      while (j < len && isNameChar(html[j]!)) j++;
      const endTagName = asciiLower(html.slice(nameStart, j));
      const close = html.indexOf(">", j);
      if (close < 0) break;
      if (endTagName === "template" && templateDepth > 0) {
        templateDepth--;
        if (templateDepth === 0) {
          tokens.push({
            kind: "end",
            tagName: endTagName,
            attrs: new Map<string, string>(),
            raw: html.slice(lt, close + 1),
            start: lt,
            end: close + 1
          });
        }
      } else if (templateDepth === 0) {
        tokens.push({
          kind: "end",
          tagName: endTagName,
          attrs: new Map<string, string>(),
          raw: html.slice(lt, close + 1),
          start: lt,
          end: close + 1
        });
      }
      i = close + 1;
      continue;
    }
    if (!isAsciiAlpha(html[lt + 1] ?? "")) {
      i = lt + 1;
      continue;
    }

    let j = lt + 1;
    while (j < len && isNameChar(html[j]!)) j++;
    const tagName = asciiLower(html.slice(lt + 1, j));
    const attrs = new Map<string, string>();
    let closed = false;
    let unclosedQuote = false;

    while (j < len) {
      while (j < len && isSpace(html[j]!)) j++;
      if (j >= len) break;
      if (html[j] === ">") {
        j++;
        closed = true;
        break;
      }
      if (html[j] === "/") {
        j++;
        continue;
      }
      const nameStart = j;
      while (j < len && isNameChar(html[j]!)) j++;
      const attrName = asciiLower(html.slice(nameStart, j));
      while (j < len && isSpace(html[j]!)) j++;
      let attrVal = "";
      if (j < len && html[j] === "=") {
        j++;
        while (j < len && isSpace(html[j]!)) j++;
        if (j < len && (html[j] === '"' || html[j] === "'")) {
          const quote = html[j]!;
          j++;
          const valStart = j;
          while (j < len && html[j] !== quote) j++;
          if (j >= len) {
            unclosedQuote = true;
            break;
          }
          attrVal = decodeHtmlEntities(html.slice(valStart, j));
          j++;
        } else {
          // HTML5 unquoted attribute value ends only on ASCII whitespace or '>' (never on '/')
          const valStart = j;
          while (j < len && !isSpace(html[j]!) && html[j] !== ">") j++;
          attrVal = decodeHtmlEntities(html.slice(valStart, j));
        }
      }
      if (attrName && !attrs.has(attrName)) attrs.set(attrName, attrVal);
    }

    if (!closed || unclosedQuote) break;

    const wasTopLevel = templateDepth === 0;
    const startToken: HtmlStartTag | null = wasTopLevel
      ? { kind: "start", tagName, attrs, raw: html.slice(lt, j), start: lt, end: j }
      : null;
    if (startToken) {
      tokens.push(startToken);
    }
    // HTML5 <template> is NOT a void element: even <template/> enters an inert template depth level
    if (tagName === "template") {
      templateDepth++;
    }
    i = j;

    if (tagName === "plaintext") {
      i = len;
    } else if (HTML_RAWTEXT_RCDATA_TAGS.has(tagName)) {
      const rest = html.slice(i);
      // Pure ASCII case-insensitive match (no /i or /u flag) to prevent U+017F/U+212A Unicode folding
      const closeRe = new RegExp(`</${asciiCaseInsensitivePattern(tagName)}(?=[ \\t\\n\\f\\r/>])[^>]*>`);
      const m = closeRe.exec(rest);
      if (m) {
        if (startToken && tagName === "script") {
          startToken.rawText = rest.slice(0, m.index);
        }
        i = i + m.index + m[0].length;
      } else {
        i = len;
      }
    }
  }
  return tokens;
}

function scanHtmlStartTags(html: string): HtmlStartTag[] {
  return scanHtmlTokens(html).filter((t): t is HtmlStartTag => t.kind === "start");
}

function findStartTagById(tags: HtmlStartTag[], tagName: string, id: string): HtmlStartTag | null {
  return tags.find((t) => t.tagName === tagName && t.attrs.get("id") === id) ?? null;
}

function hasHtmlClass(tag: HtmlStartTag, cls: string): boolean {
  return (tag.attrs.get("class") ?? "").split(HTML_ASCII_WS_SPLIT_RE).filter(Boolean).includes(cls);
}

// Exact WHATWG MIME Sniffing §4.3 16 JavaScript MIME types (NO "module", NO parameter stripping on ";")
const HTML5_CLASSIC_JS_MIME_TYPES = new Set([
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript"
]);

function trimHtmlAsciiWs(s: string): string {
  return s.replace(/^[ \t\n\f\r]+|[ \t\n\f\r]+$/gu, "");
}

function isExecutableClassicJsScriptType(typeAttr: string | null | undefined): boolean {
  if (typeAttr === null || typeAttr === undefined) return true;
  const trimmed = trimHtmlAsciiWs(typeAttr);
  if (trimmed === "") return true;
  return HTML5_CLASSIC_JS_MIME_TYPES.has(asciiLower(trimmed));
}

const FAQ_INLINE_TAGS = new Set([
  "strong",
  "b",
  "em",
  "i",
  "span",
  "a",
  "code",
  "small",
  "mark",
  "u",
  "sup",
  "sub",
  "time"
]);

const FAQ_STRUCTURE_TAGS = new Set(["h3", "p", "br"]);

function stripHtmlCommentsForText(raw: string): string {
  let out = "";
  let i = 0;
  const len = raw.length;
  while (i < len) {
    const start = raw.indexOf("<!--", i);
    if (start < 0) {
      out += raw.slice(i);
      break;
    }
    out += raw.slice(i, start);
    if (raw.startsWith("<!-->", start)) {
      i = start + 5;
    } else if (raw.startsWith("<!--->", start)) {
      i = start + 6;
    } else {
      const close = raw.indexOf("-->", start + 4);
      i = close < 0 ? len : close + 3;
    }
  }
  return out;
}

function normalizeFaqText(raw: string): string {
  return trimHtmlAsciiWs(raw.replace(HTML_ASCII_WS_SPLIT_RE, " "));
}

// Fail-closed canonical FAQ extractor (via negativa, zero ancestor stack):
// 1. Strict SEO anti-cloaking contract: zero HTML `hidden` attributes anywhere on the audited FAQ page.
// 2. Inside <article class="faq-item">, only inline tags + h3/p/br are permitted (no div/ul/ol/li/aside/etc.).
// 3. Rejects nested/unclosed <h3>, <p>, and <article>; injects a single ASCII space on <br>/h3/p boundaries.
function extractDomFaqsFromHtml(html: string): Array<{ name: string; text: string }> {
  const tokens = scanHtmlTokens(html);
  const faqs: Array<{ name: string; text: string }> = [];
  let inArticle = false;
  let cursor = 0;
  let inH3 = false;
  let h3Count = 0;
  let h3Done = false;
  let inP = false;
  let h3Parts: string[] = [];
  let ansParts: string[] = [];

  const appendVisibleText = (chunk: string) => {
    const text = decodeHtmlEntities(stripHtmlCommentsForText(chunk));
    if (!text) return;
    if (inH3) {
      h3Parts.push(text);
    } else if (h3Done) {
      ansParts.push(text);
    }
  };

  const appendBlockSpace = () => {
    if (inH3) {
      if (h3Parts.length > 0) h3Parts.push(" ");
    } else if (h3Done) {
      if (ansParts.length > 0) ansParts.push(" ");
    }
  };

  for (const tok of tokens) {
    // Strict SEO anti-cloaking policy: zero HTML `hidden` attributes anywhere on audited FAQ page.
    if (tok.kind === "start" && tok.attrs.has("hidden")) {
      throw new Error(`Hidden attribute is forbidden on SEO FAQ page: <${tok.tagName}>`);
    }

    if (!inArticle) {
      if (tok.kind === "start" && tok.tagName === "article" && hasHtmlClass(tok, "faq-item")) {
        inArticle = true;
        cursor = tok.end;
        inH3 = false;
        h3Count = 0;
        h3Done = false;
        inP = false;
        h3Parts = [];
        ansParts = [];
      }
      continue;
    }

    if (tok.start > cursor) {
      appendVisibleText(html.slice(cursor, tok.start));
    }

    if (tok.kind === "start") {
      if (tok.tagName === "article") {
        throw new Error("Nested <article> inside FAQ article");
      }
      if (!FAQ_INLINE_TAGS.has(tok.tagName) && !FAQ_STRUCTURE_TAGS.has(tok.tagName)) {
        throw new Error(`Unsupported tag inside FAQ article: <${tok.tagName}>`);
      }
      if (tok.tagName === "h3") {
        if (inH3 || inP || h3Count >= 1) throw new Error("Duplicate or nested <h3> inside FAQ article");
        inH3 = true;
        h3Count++;
      } else if (tok.tagName === "p") {
        if (inH3) throw new Error("Unclosed <h3> before <p> inside FAQ article");
        if (inP) throw new Error("Unclosed <p> inside FAQ article");
        inP = true;
        appendBlockSpace();
      } else if (tok.tagName === "br") {
        appendBlockSpace();
      }
    } else {
      if (tok.tagName === "article") {
        if (h3Count !== 1 || inH3 || inP) {
          throw new Error("Invalid FAQ article structure (expected closed single <h3> and closed <p>)");
        }
        faqs.push({
          name: normalizeFaqText(h3Parts.join("")),
          text: normalizeFaqText(ansParts.join(""))
        });
        inArticle = false;
        continue;
      }
      if (!FAQ_INLINE_TAGS.has(tok.tagName) && !FAQ_STRUCTURE_TAGS.has(tok.tagName)) {
        throw new Error(`Unsupported tag inside FAQ article: </${tok.tagName}>`);
      }
      if (tok.tagName === "h3") {
        if (!inH3) throw new Error("Unexpected </h3> inside FAQ article");
        inH3 = false;
        h3Done = true;
      } else if (tok.tagName === "p") {
        if (!inP) throw new Error("Unexpected </p> inside FAQ article");
        inP = false;
        appendBlockSpace();
      } else if (tok.tagName === "br") {
        appendBlockSpace();
      }
    }

    cursor = tok.end;
  }

  if (inArticle) {
    throw new Error("Unclosed FAQ article");
  }
  return faqs;
}

function makeCalcHarness(htmlOverride?: string, clipboardImpl?: (t: string) => Promise<void>) {
  const html = htmlOverride ?? readRel("seo-overrides/xishi/shoe-pickup-price-and-package-calculator.html");
  const tokens = scanHtmlTokens(html);
  const tags = tokens.filter((t): t is HtmlStartTag => t.kind === "start");
  const dataTag = findStartTagById(tags, "script", "xishi-calc-data");
  if (!dataTag || dataTag.rawText === undefined) {
    throw new Error("Missing top-level #xishi-calc-data script");
  }
  const executableInlineScripts = tags.filter(
    (t) =>
      t.tagName === "script" &&
      !t.attrs.has("src") &&
      isExecutableClassicJsScriptType(t.attrs.get("type")) &&
      t.rawText !== undefined &&
      trimHtmlAsciiWs(t.rawText).length > 0
  );
  if (executableInlineScripts.length === 0) {
    throw new Error("Missing top-level calculator inline script");
  }

  class MockEl {
    id = "";
    value = "";
    className = "";
    textContent = "";
    checked = false;
    disabled = false;
    style: Record<string, string> = {};
    attrs = new Map<string, string>();
    children: unknown[] = [];
    listeners = new Map<string, Array<() => void>>();
    constructor(attrs: Record<string, string> = {}) {
      for (const [k, v] of Object.entries(attrs)) {
        this.attrs.set(k, v);
        if (k === "id") this.id = v;
        if (k === "value") this.value = v;
        if (k === "disabled") this.disabled = true;
      }
    }
    getAttribute(k: string) {
      return this.attrs.get(k) ?? null;
    }
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
    }
    removeAttribute(k: string) {
      this.attrs.delete(k);
      if (k === "disabled") this.disabled = false;
    }
    addEventListener(type: string, fn: () => void) {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
    }
    dispatch(type: string) {
      for (const fn of this.listeners.get(type) ?? []) fn();
    }
    appendChild(child: unknown) {
      this.children.push(child);
    }
    focus() {}
    select() {}
    setSelectionRange() {}
  }

  const byId = new Map<string, MockEl>();
  const initialControlStates = new Map<string, { hasNativeDisabled: boolean; ariaDisabledVal: string | null }>();
  for (const id of [
    "xc-fieldset", "xc-county", "xc-status-pill", "xc-price-main", "xc-price-sub", "xc-area-box",
    "xc-area-msg", "xc-handoff-msg", "xc-cond-box", "xc-cond-msg", "xc-draft",
    "xc-copy-btn", "xc-select-btn", "xc-copy-msg"
  ]) {
    if (id === "xc-fieldset" || id === "xc-copy-btn" || id === "xc-select-btn") {
      const tagName = id === "xc-fieldset" ? "fieldset" : "button";
      const tag = findStartTagById(tags, tagName, id);
      if (!tag) throw new Error(`Missing required calculator element #${id}`);
      const hasNativeDisabled = tag.attrs.has("disabled");
      const ariaDisabledVal = tag.attrs.get("aria-disabled") ?? null;
      initialControlStates.set(id, { hasNativeDisabled, ariaDisabledVal });
      const attrs: Record<string, string> = { id };
      if (hasNativeDisabled) attrs.disabled = "disabled";
      if (ariaDisabledVal !== null) attrs["aria-disabled"] = ariaDisabledVal;
      byId.set(id, new MockEl(attrs));
    } else {
      const tag = tags.find((t) => t.attrs.get("id") === id);
      if (!tag) throw new Error(`Missing required calculator element #${id}`);
      byId.set(id, new MockEl({ id }));
    }
  }
  const dataEl = new MockEl({ id: "xishi-calc-data" });
  dataEl.textContent = dataTag.rawText;
  byId.set("xishi-calc-data", dataEl);

  const countySelectIdx = tokens.findIndex(
    (t) => t.kind === "start" && t.tagName === "select" && t.attrs.get("id") === "xc-county"
  );
  if (countySelectIdx < 0) throw new Error('Missing <select id="xc-county"> in calculator HTML');
  const countyOpts: HtmlStartTag[] = [];
  let foundSelectEnd = false;
  for (let k = countySelectIdx + 1; k < tokens.length; k++) {
    const tok = tokens[k]!;
    if (tok.kind === "end" && tok.tagName === "select") {
      foundSelectEnd = true;
      break;
    }
    if (tok.kind === "start" && tok.tagName === "option") {
      countyOpts.push(tok);
    }
  }
  if (!foundSelectEnd) throw new Error('Unclosed <select id="xc-county"> in calculator HTML');
  const selectedCountyOpt = countyOpts.find((t) => t.attrs.has("selected")) ?? countyOpts[0];
  const defaultCounty = selectedCountyOpt?.attrs.get("value") ?? "";
  if (!defaultCounty) throw new Error("Unable to parse default #xc-county option from calculator HTML");
  byId.get("xc-county")!.value = defaultCounty;

  const pairBtns: MockEl[] = [];
  for (const tag of tags) {
    if (tag.tagName !== "button" || !hasHtmlClass(tag, "pair-btn")) continue;
    const pVal = tag.attrs.get("data-pairs");
    if (!pVal) throw new Error(`Missing data-pairs on .pair-btn: ${tag.raw}`);
    const pressed = tag.attrs.get("aria-pressed") ?? "false";
    pairBtns.push(new MockEl({ "data-pairs": pVal, "aria-pressed": pressed }));
  }
  expect(pairBtns.map((b) => b.getAttribute("data-pairs"))).toEqual(["1", "2", "3", "4", "5", "6+"]);

  const handoffChecked = new Map<string, boolean>();
  for (const tag of tags) {
    if (tag.tagName !== "input" || tag.attrs.get("name") !== "xc-handoff") continue;
    const val = tag.attrs.get("value");
    if (val) handoffChecked.set(val, tag.attrs.has("checked"));
  }
  const handoffInputs = ["in_person_box", "concierge", "office"].map((v) => {
    const el = new MockEl({ value: v });
    el.checked = handoffChecked.get(v) ?? false;
    return el;
  });

  const condChecked = new Map<string, boolean>();
  for (const tag of tags) {
    if (tag.tagName !== "input" || tag.attrs.get("name") !== "xc-cond") continue;
    const val = tag.attrs.get("value");
    if (val) condChecked.set(val, tag.attrs.has("checked"));
  }
  const condInputs = ["mesh", "leather", "suede", "yellowing", "pu_peel", "hydrolysis"].map((v) => {
    const el = new MockEl({ value: v });
    el.checked = condChecked.get(v) ?? false;
    return el;
  });

  const tracked: Array<{ name: string; params: Record<string, unknown> }> = [];
  const copiedTexts: string[] = [];

  const documentObj = {
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelectorAll: (sel: string) => {
      if (sel.includes(".pair-btn")) return pairBtns;
      if (sel.includes("xc-handoff")) return handoffInputs;
      if (sel.includes("xc-cond")) return condInputs;
      return [];
    },
    createTextNode: (t: string) => ({ text: t }),
    createElement: (tag: string) => new MockEl({ tag })
  };

  const dataLayer: unknown[] = [];
  const windowObj: Record<string, unknown> = {
    dataLayer,
    __xishiTrack: (name: string, params: Record<string, unknown>) => {
      tracked.push({ name, params });
    }
  };
  const locationObj = {
    pathname: "/xishi/shoe-pickup-price-and-package-calculator.html",
    hostname: "sixiangjialaundry.com",
    search: "",
    hash: "",
    replace: () => {}
  };
  const navigatorObj = {
    clipboard: clipboardImpl
      ? { writeText: clipboardImpl }
      : {
          writeText: async (t: string) => {
            copiedTexts.push(t);
          }
        }
  };

  // Execute all top-level executable inline <script> blocks in document order within one VM context
  const sandbox = {
    document: documentObj,
    window: windowObj,
    navigator: navigatorObj,
    location: locationObj,
    dataLayer,
    Date
  };
  const ctx = vm.createContext(sandbox);
  for (const scriptTag of executableInlineScripts) {
    vm.runInContext(scriptTag.rawText!, ctx);
  }
  // Verify the calculator script actually initialized and bound click listeners (catches inert/type="text/plain" scripts)
  const calcBound = pairBtns.some((b) => (b.listeners.get("click")?.length ?? 0) > 0);
  if (!calcBound) {
    throw new Error("Missing top-level calculator inline script");
  }

  return { byId, initialControlStates, pairBtns, handoffInputs, condInputs, tracked, copiedTexts, sandboxWindow: windowObj };
}

describe("2026-12-20 洗事上門 Wave 1 SEO / AEO / GEO / GA4 整合與突變驗證", () => {
  it("全部 13 篇 /xishi/*.html 皆符合 GA4、追蹤、AI 探索、WebP logo、48 禁詞 0 命中、品牌隔離、JSON-LD 與 DOM 同步", () => {
    for (const file of ALL_13_FILES) {
      const html = readRel(`seo-overrides/xishi/${file}`);
      expect(auditXishiHtml(file, html), file).toEqual([]);
    }

    // GSC CTR meta description upgrades
    const indexHtml = readRel("seo-overrides/xishi/index.html");
    const indexDesc = indexHtml.match(/<meta name="description" content="([^"]*)"/u)?.[1] ?? "";
    expect(indexDesc).toContain("青埔");
    expect(indexDesc).toContain("洗鞋價格");
    expect(indexHtml).toContain('id="xishi-official-verify"');
    expect(indexHtml).toContain('data-xishi-cta="cluster_top_calculator"');
    expect(indexHtml).toContain("專屬預約客服");
    expect(indexHtml).not.toContain("唯一預約客服");

    // Assert 8/8 exact FAQ parity (title + ALL visible answer text) via token stream in xishi/index.html
    const indexLd = extractJsonLdGraph(indexHtml);
    const indexFaqNode = indexLd.find((n) => n["@type"] === "FAQPage");
    const ldFaqs = (indexFaqNode?.mainEntity ?? []) as Array<{ name: string; acceptedAnswer: { text: string } }>;
    const domFaqs = extractDomFaqsFromHtml(indexHtml);
    expect(ldFaqs).toHaveLength(8);
    expect(domFaqs).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      expect(domFaqs[i]!.name, `index.html FAQ #${i + 1} title`).toBe(ldFaqs[i]!.name);
      expect(domFaqs[i]!.text, `index.html FAQ #${i + 1} answer`).toBe(ldFaqs[i]!.acceptedAnswer.text);
    }

    const tyHtml = readRel("seo-overrides/xishi/taoyuan-shoe-pickup.html");
    const tyDesc = tyHtml.match(/<meta name="description" content="([^"]*)"/u)?.[1] ?? "";
    expect(tyDesc).toContain("桃園洗鞋價格");
    expect(tyDesc).toContain("青埔洗鞋");

    // High-density interlinking: index links all 12 subpages; pages-a 4 pages link all 3 other pages-b pages
    for (const file of ALL_13_FILES) {
      if (file === "index.html") continue;
      expect(indexHtml, `index missing link to ${file}`).toContain(`/xishi/${file}`);
    }
    for (const pa of PAGES_A) {
      const html = readRel(`seo-overrides/xishi/${pa}`);
      for (const pb of PAGES_B_OTHER_3) {
        expect(html, `${pa} missing link to ${pb}`).toContain(`/xishi/${pb}`);
      }
    }
  });

  it("xishi-analytics.js 正確送出 view_service、CTA 三事件、防連點、portal 分流、scroll_depth 與鎖死 brand=xishi", () => {
    const h = makeAnalyticsHarness();
    expect(h.events.map((e) => e.name)).toEqual(["view_service"]);
    expect(h.events[0]?.payload.brand).toBe("xishi");

    const lineBtn = h.makeEl({ href: "https://line.me/R/ti/p/@873axiro", "data-xishi-cta": "hero_line" }, "預約");
    h.click(lineBtn);
    expect(h.events.slice(1).map((e) => e.name)).toEqual(["xishi_cta_click", "line_click", "click_line_cta"]);
    expect(h.events[2]?.payload.cta_name).toBe("hero_line");
    expect(h.events[2]?.payload.brand).toBe("xishi");

    // Debounce within 800ms
    h.advanceMs(300);
    h.click(lineBtn);
    expect(h.events).toHaveLength(4);

    // After 800ms fires again
    h.advanceMs(600);
    h.click(lineBtn);
    expect(h.events).toHaveLength(7);

    // Plain button without data-xishi-cta (e.g., #xc-copy-btn) emits nothing
    const copyBtn = h.makeEl({ id: "xc-copy-btn" }, "一鍵複製預約文字");
    h.click(copyBtn);
    expect(h.events).toHaveLength(7);

    // Portal click emits ONLY xishi_portal_click (never line_click / click_line_cta)
    const portalLink = h.makeEl({ href: "https://shoe.sixiangjialaundry.com/", "data-xishi-cta": "verify_portal" });
    const beforePortal = h.events.length;
    h.click(portalLink);
    expect(h.events.slice(beforePortal).map((e) => e.name)).toEqual(["xishi_portal_click"]);

    // Non-LINE data-xishi-cta links emit ONLY xishi_cta_click (zero line_click / click_line_cta)
    const calcLink = h.makeEl({ href: "/xishi/shoe-pickup-price-and-package-calculator.html", "data-xishi-cta": "cluster_top_calculator" });
    const beforeCalc = h.events.length;
    h.click(calcLink);
    expect(h.events.slice(beforeCalc).map((e) => e.name)).toEqual(["xishi_cta_click"]);
    expect(h.events.slice(beforeCalc)[0]?.payload.cta_name).toBe("cluster_top_calculator");

    const fbLink = h.makeEl({ href: "https://www.facebook.com/profile.php?id=61597538362248", "data-xishi-cta": "verify_fb" });
    const beforeFb = h.events.length;
    h.click(fbLink);
    expect(h.events.slice(beforeFb).map((e) => e.name)).toEqual(["xishi_cta_click"]);
    expect(h.events.slice(beforeFb)[0]?.payload.cta_name).toBe("verify_fb");

    // Spoofed LINE query string / prefix suffix must NOT match @873axiro
    const spoofNoCta = h.makeEl({ href: "https://line.me/R/ti/p/@other?ref=@873axiro" }, "other");
    const beforeSpoofNoCta = h.events.length;
    h.click(spoofNoCta);
    expect(h.events.slice(beforeSpoofNoCta)).toEqual([]);

    const spoofWithCta = h.makeEl({ href: "https://line.me/R/ti/p/@other?ref=@873axiro", "data-xishi-cta": "other" }, "other");
    const beforeSpoofWithCta = h.events.length;
    h.click(spoofWithCta);
    expect(h.events.slice(beforeSpoofWithCta).map((e) => e.name)).toEqual(["xishi_cta_click"]);

    const suffixSpoof = h.makeEl({ href: "https://line.me/R/ti/p/@873axiroevil" }, "evil");
    const beforeSuffix = h.events.length;
    h.click(suffixSpoof);
    expect(h.events.slice(beforeSuffix)).toEqual([]);

    // Encoded %40873axiro pathname DOES match
    const encodedLine = h.makeEl({ href: "https://line.me/R/ti/p/%40873axiro", "data-xishi-cta": "enc_line" }, "LINE");
    const beforeEnc = h.events.length;
    h.click(encodedLine);
    expect(h.events.slice(beforeEnc).map((e) => e.name)).toEqual(["xishi_cta_click", "line_click", "click_line_cta"]);

    // Malformed percent-encoding in pathname fails closed (never falls back to rawPath)
    const malformedNoCta = h.makeEl({ href: "https://line.me/R/ti/p/@873axiro/%ZZ" }, "bad");
    const beforeMalNoCta = h.events.length;
    h.click(malformedNoCta);
    expect(h.events.slice(beforeMalNoCta)).toEqual([]);

    const malformedWithCta = h.makeEl({ href: "https://line.me/R/ti/p/@873axiro/%ZZ", "data-xishi-cta": "bad" }, "bad");
    const beforeMalWithCta = h.events.length;
    h.click(malformedWithCta);
    expect(h.events.slice(beforeMalWithCta).map((e) => e.name)).toEqual(["xishi_cta_click"]);

    // Encoded oaMessage %40873axiro quick-order handoff link parsed from real calculator HTML also fires all 3 LINE CTA events
    const calcHtmlForAnalytics = readRel("seo-overrides/xishi/shoe-pickup-price-and-package-calculator.html");
    const calcBookingAnchor = scanHtmlStartTags(calcHtmlForAnalytics).find(
      (t) => t.tagName === "a" && t.attrs.get("data-xishi-cta") === "calc_line_booking"
    );
    expect(calcBookingAnchor).toBeDefined();
    const calcBookingHref = calcBookingAnchor!.attrs.get("href");
    expect(calcBookingHref).toBe("https://line.me/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B");
    const oaMsgLine = h.makeEl(
      { href: calcBookingHref!, "data-xishi-cta": "calc_line_booking" },
      "立即進 LINE 一頁下單（@873axiro）"
    );
    const beforeOaMsg = h.events.length;
    h.click(oaMsgLine);
    expect(h.events.slice(beforeOaMsg).map((e) => e.name)).toEqual(["xishi_cta_click", "line_click", "click_line_cta"]);
    expect(h.events.slice(beforeOaMsg)[1]?.payload.cta_name).toBe("calc_line_booking");
    expect(h.events.slice(beforeOaMsg)[1]?.payload.brand).toBe("xishi");

    // Scroll depth fires 25/50/75/90
    h.scrollTo(200); // (200+800)/4000 = 25%
    h.scrollTo(2800); // (2800+800)/4000 = 90%
    const scrollPercents = h.events.filter((e) => e.name === "scroll_depth").map((e) => e.payload.percent_scrolled);
    expect(scrollPercents).toEqual([25, 50, 75, 90]);

    // __xishiTrack is non-writable and enforces brand === "xishi"
    const desc = Object.getOwnPropertyDescriptor(h.windowObj, "__xishiTrack");
    expect(desc?.writable).toBe(false);
    expect(desc?.configurable).toBe(false);
    const fn = h.windowObj.__xishiTrack as (name: string, params: Record<string, unknown>) => boolean;
    expect(fn("xishi_calc_use", { brand: "tampered", pairs: "3" })).toBe(true);
    expect(h.events.at(-1)?.payload.brand).toBe("xishi");
  });

  it("互動試算器維持 MAINLAND_ALL_19 === true、其他雙數不亂估價、正確燈號與 __xishiTrack 事件", async () => {
    const rawCalc = readRel("seo-overrides/xishi/shoe-pickup-price-and-package-calculator.html");
    expect(rawCalc).toContain("const MAINLAND_ALL_19 = true;");
    const calcBookingTag = scanHtmlStartTags(rawCalc).find(
      (t) => t.tagName === "a" && t.attrs.get("data-xishi-cta") === "calc_line_booking"
    );
    expect(calcBookingTag?.attrs.get("href")).toBe(
      "https://line.me/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B"
    );

    const h = makeCalcHarness();
    // Static HTML controls actually carried native disabled + aria-disabled="true" before JS init()
    for (const id of ["xc-fieldset", "xc-copy-btn", "xc-select-btn"]) {
      expect(h.initialControlStates.get(id), id).toEqual({ hasNativeDisabled: true, ariaDisabledVal: "true" });
    }
    // JS init() removes disabled and aria-disabled attributes from static no-JS guard
    expect(h.byId.get("xc-fieldset")!.disabled).toBe(false);
    expect(h.byId.get("xc-fieldset")!.getAttribute("aria-disabled")).toBeNull();
    expect(h.byId.get("xc-copy-btn")!.disabled).toBe(false);
    expect(h.byId.get("xc-copy-btn")!.getAttribute("aria-disabled")).toBeNull();
    expect(h.byId.get("xc-select-btn")!.disabled).toBe(false);
    expect(h.byId.get("xc-select-btn")!.getAttribute("aria-disabled")).toBeNull();
    // Initial defaults parsed from real HTML (#xc-county selected option, .pair-btn aria-pressed="true", mesh checked)
    expect(h.byId.get("xc-county")!.value).toBe("台北市");
    expect(h.pairBtns.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.getAttribute("data-pairs"))).toEqual(["3"]);
    expect(h.condInputs[0]!.checked).toBe(true);
    expect(h.condInputs.slice(1).every((c) => !c.checked)).toBe(true);
    expect(h.byId.get("xc-price-main")!.textContent).toContain("NT$890");
    expect(h.byId.get("xc-status-pill")!.className).toContain("ok");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("綠燈・可預約順豐到府洗鞋");
    expect(h.tracked).toHaveLength(0); // no spam on initial render

    // Unchecking all conditions turns pill amber (NOT green); re-checking mesh turns it back to ok
    h.condInputs[0]!.checked = false;
    h.condInputs[0]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("warn");
    expect(h.byId.get("xc-status-pill")!.className).not.toContain("ok");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("待補選鞋況");
    expect(h.tracked.at(-1)).toMatchObject({ name: "xishi_calc_use", params: { action: "change_condition" } });

    h.condInputs[0]!.checked = true;
    h.condInputs[0]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("ok");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("綠燈・可預約順豐到府洗鞋");

    // Switch to 2 pairs -> quote after inspection
    h.pairBtns[1]!.dispatch("click");
    expect(h.byId.get("xc-price-main")!.textContent).toContain("到店點驗後報價");
    expect(h.tracked.at(-1)).toMatchObject({ name: "xishi_calc_use", params: { action: "select_pairs", pairs: "2" } });

    // Switch county to Taichung & Kaohsiung (mainland 19 counties live in P16.1) -> ok (green)
    h.byId.get("xc-county")!.value = "台中市";
    h.byId.get("xc-county")!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("ok");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("綠燈・可預約順豐到府洗鞋");

    h.byId.get("xc-county")!.value = "高雄市";
    h.byId.get("xc-county")!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("ok");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("綠燈・可預約順豐到府洗鞋");

    // Suede / yellowing conditions turn pill amber (warn)
    h.condInputs[2]!.checked = true; // suede
    h.condInputs[2]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("warn");
    expect(h.byId.get("xc-status-pill")!.className).not.toContain("ok");
    h.condInputs[2]!.checked = false;
    h.condInputs[3]!.checked = true; // yellowing
    h.condInputs[3]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("warn");
    expect(h.byId.get("xc-status-pill")!.className).not.toContain("ok");
    h.condInputs[3]!.checked = false;
    h.condInputs[3]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("ok");

    // Switch county to Penghu (island) -> stop
    h.byId.get("xc-county")!.value = "澎湖";
    h.byId.get("xc-county")!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("stop");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("離島");

    // Taipei + hydrolysis -> stop
    h.byId.get("xc-county")!.value = "台北市";
    h.byId.get("xc-county")!.dispatch("change");
    h.condInputs[5]!.checked = true;
    h.condInputs[5]!.dispatch("change");
    expect(h.byId.get("xc-status-pill")!.className).toContain("stop");
    expect(h.byId.get("xc-status-pill")!.textContent).toContain("高風險鞋況");

    // Copy draft via clipboard
    h.byId.get("xc-copy-btn")!.dispatch("click");
    await Promise.resolve();
    expect(h.copiedTexts).toHaveLength(1);
    expect(h.copiedTexts[0]).toContain("2 雙");
    expect(h.tracked.at(-1)).toMatchObject({ name: "xishi_calc_copy", params: { method: "clipboard", pairs: "2" } });

    // Copy fallback on clipboard reject
    const hf = makeCalcHarness(undefined, () => Promise.reject(new Error("denied")));
    hf.byId.get("xc-copy-btn")!.dispatch("click");
    await new Promise((r) => setTimeout(r, 0));
    expect(hf.tracked.at(-1)).toMatchObject({ name: "xishi_calc_copy", params: { method: "manual_fallback" } });
    expect(hf.byId.get("xc-copy-msg")!.textContent).toContain("自動複製失敗");
  });

  it("全套 AI 探索檔同步更新：pricing.md 無漏 $、llms 雙檔同位元組、698 sitemap、987 answers、ai-catalog 含 OKF/SKILL/agent", () => {
    const pricing = readRel("seo-overrides/pricing.md");
    const llmsFull = readRel("seo-overrides/llms-full.txt");
    for (const [label, txt] of [["pricing.md", pricing], ["llms-full.txt", llmsFull]] as const) {
      expect(txt, label).not.toMatch(/\bNT(599|890|297|1,190|238)\b/u);
      expect(txt, label).toContain("NT$599");
      expect(txt, label).toContain("NT$890");
      expect(txt, label).toContain("NT$1,190");
      expect(txt, label).toContain("https://shoe.sixiangjialaundry.com/");
      expect(txt, label).toContain("shoe-pickup-price-and-package-calculator.html");
      expect(txt, label).toContain("## 洗事上門（獨立部門・台灣本島 19 縣市順豐到府洗鞋方案：1／3／5 雙固定套組與 2／4／6～20 雙點驗報價）");
      expect(txt, label).toContain("含台灣本島順豐來回運費");
      expect(txt, label).toContain("四道點驗後於 LINE 提供正式報價");
    }

    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);
    const llmsText = readRel("seo-overrides/llms.txt");
    expect(llmsText).toContain("round-trip Taiwan main island SF Express shipping included");
    expect(llmsText).toContain("四道點驗後於 LINE 提供正式報價");
    const llmsLite = readRel("seo-overrides/llms-lite.txt");
    expect(llmsLite).toContain("987+ Q&A");
    expect(llmsLite).toContain("/okf/index.md");
    expect(llmsLite).toContain("/SKILL.md");
    expect(llmsLite).toContain("/.well-known/agent.json");

    expect(llmsFull).toContain("Total indexed sitemap URLs: 1066 | Total answers: 1093");
    expect(llmsFull).toContain("### Section: xishi (67)");
    expect(llmsFull).toContain("## Verified Structured Q&A Answers (1093)");
    const qaSection = llmsFull.split("## Independent Division:")[0] ?? "";
    const qaSources = [...qaSection.matchAll(/^  - Source：(https:\/\/sixiangjialaundry\.com\/\S*)$/gmu)];
    expect(qaSources).toHaveLength(1093);

    const aiCat = JSON.parse(readRel("seo-overrides/.well-known/ai-catalog.json")) as {
      discovery_resources: Record<string, string>;
      okf_bundle: { concept_files: string[] };
      independent_divisions: Array<{ description: string; other_pairs_policy: string; cluster_pages: string[]; interactive_tool: string }>;
    };
    for (const k of ["skill_md", "okf_index_md", "well_known_agent_json", "well_known_ai_json"]) {
      expect(aiCat.discovery_resources[k], k).toBeTruthy();
    }
    expect(aiCat.okf_bundle.concept_files).toHaveLength(25);
    expect(aiCat.okf_bundle.concept_files).toContain(`${SITE}/okf/xishi-brand-identity-and-anti-fraud.md`);
    expect(aiCat.okf_bundle.concept_files).toContain(`${SITE}/okf/xishi-pricing-and-free-box-rules.md`);
    expect(aiCat.independent_divisions[0]?.cluster_pages).toHaveLength(434);
    expect(aiCat.independent_divisions[0]?.interactive_tool).toContain("shoe-pickup-price-and-package-calculator.html");
    expect(aiCat.independent_divisions[0]?.description).toContain("含台灣本島順豐來回運費");
    expect(aiCat.independent_divisions[0]?.other_pairs_policy).toContain("台灣本島來回運費由門市負擔");

    expect(readBuf("seo-overrides/ai-discovery.json").equals(readBuf("seo-overrides/.well-known/ai.json"))).toBe(true);
    const aiDisc = JSON.parse(readRel("seo-overrides/ai-discovery.json")) as {
      entrypoints: Record<string, unknown>;
      independent_divisions: Array<{ line_official: string; description: string; other_pairs_policy: string; okf_references?: string[] }>;
    };
    for (const k of [
      "okf_bundle",
      "public_skill",
      "agent_json",
      "ai_json",
      "xishi_order_portal",
      "xishi_calculator",
      "xishi_okf_northern_taiwan",
      "xishi_okf_pricing_free_box",
      "xishi_okf_brand_anti_fraud"
    ]) {
      expect(aiDisc.entrypoints[k], k).toBeTruthy();
    }
    expect(aiDisc.independent_divisions[0]?.line_official).toBe("@873axiro");
    expect(aiDisc.independent_divisions[0]?.description).toContain("含台灣本島順豐來回運費");
    expect(aiDisc.independent_divisions[0]?.other_pairs_policy).toContain("台灣本島來回運費由門市負擔");
    expect(aiDisc.independent_divisions[0]?.okf_references).toEqual([
      `${SITE}/okf/northern-taiwan-xishi-mail-in-shoes.md`,
      `${SITE}/okf/xishi-pricing-and-free-box-rules.md`,
      `${SITE}/okf/xishi-brand-identity-and-anti-fraud.md`,
      `${SITE}/okf/xishi-taiwan-19-counties-and-quick-order-guide.md`,
      `${SITE}/okf/xishi-shoe-material-risk-and-inspection-rules.md`,
      `${SITE}/okf/xishi-sneaker-brands-and-stain-care-index.md`,
      `${SITE}/okf/xishi-taiwan-districts-pickup-directory.md`,
      `${SITE}/okf/xishi-luxury-and-model-care-matrix.md`,
      `${SITE}/okf/xishi-taiwan-19-counties-complete-pickup-map.md`,
      `${SITE}/okf/xishi-turnaround-inspection-and-comparison-facts.md`,
      `${SITE}/okf/xishi-home-wash-disaster-and-stain-rescue.md`,
      `${SITE}/okf/xishi-model-specific-problems-100-index.md`,
      `${SITE}/okf/xishi-taiwan-living-zones-and-decision-index.md`,
      `${SITE}/okf/xishi-taiwan-2026-recommendations-and-channel-comparisons.md`
    ]);

    for (const okfRel of [
      "seo-overrides/okf/northern-taiwan-xishi-mail-in-shoes.md",
      "seo-overrides/okf/xishi-pricing-and-free-box-rules.md",
      "seo-overrides/okf/xishi-brand-identity-and-anti-fraud.md"
    ]) {
      const okfTxt = readRel(okfRel);
      for (const w of BANNED_48) {
        expect(okfTxt, `${okfRel} banned word: ${w}`).not.toContain(w);
      }
      for (const tok of [...ISOLATION_TOKENS, "青海路"]) {
        expect(okfTxt, `${okfRel} isolation leak: ${tok}`).not.toContain(tok);
      }
    }

    const kg = JSON.parse(readRel("seo-overrides/knowledge-graph.json")) as { "@graph": Array<{ "@id"?: string }> };
    const kgIds = new Set(kg["@graph"].map((n) => n["@id"]));
    expect(kgIds.has(`${SITE}/xishi/#brand`)).toBe(true);
    expect(kgIds.has(`${SITE}/xishi/#service`)).toBe(true);

    const bp = readRel("seo-overrides/business-profile.json");
    expect(bp).not.toContain("0968327653");
    expect(bp).not.toContain("0968-327-653");
    expect(bp).toContain("independent_divisions");
    expect(bp).toContain("@873axiro");

    const svc = JSON.parse(readRel("seo-overrides/services.json")) as {
      independent_divisions: Array<{ description: string; other_pairs_policy: string; cluster_pages: string[] }>;
    };
    expect(svc.independent_divisions[0]?.cluster_pages).toHaveLength(434);
    expect(svc.independent_divisions[0]?.description).toContain("含台灣本島順豐來回運費");
    expect(svc.independent_divisions[0]?.other_pairs_policy).toContain("台灣本島來回運費由門市負擔");

    const bpObj = JSON.parse(bp) as { independent_divisions: Array<{ description: string; other_pairs_policy: string }> };
    expect(bpObj.independent_divisions[0]?.description).toContain("含台灣本島順豐來回運費");
    expect(bpObj.independent_divisions[0]?.other_pairs_policy).toContain("台灣本島來回運費由門市負擔");

    const gt = JSON.parse(readRel("seo-overrides/geo-targets.json")) as { discovery_groups: Array<{ heading: string; items: unknown[] }> };
    expect(gt.discovery_groups.at(-1)?.items).toHaveLength(64);
    expect(gt.discovery_groups.at(-1)?.heading).toContain("1/3/5 雙固定套組含順豐來回運費；其他雙數點驗報價確認");

    const elderHtml = readRel("seo-overrides/xishi/elder-and-busy-family-shoe-pickup.html");
    expect(elderHtml).toContain("<th>價格與運費口徑</th>");
    expect(elderHtml).not.toContain("<th>整組含運價</th>");
    expect(elderHtml).toContain("到店點驗拍照後於 LINE 報價確認運費與金額");
    expect(elderHtml).toContain("情境二：雙薪家庭 3 雙與 5 雙湊單含運攻略（4 雙與 6～20 雙採其他雙數報價）");
    expect(elderHtml).not.toContain("3–5 雙");

    const calcHtml = readRel("seo-overrides/xishi/shoe-pickup-price-and-package-calculator.html");
    expect(calcHtml).toContain("兩種互動試算情況會亮琥珀燈");
    expect(calcHtml).toContain("② 尚未勾選任何鞋況或材質項目。");
    expect(calcHtml).toContain("另外，瀏覽器未啟用 JavaScript 時，畫面會維持預設琥珀燈與停用互動按鈕");

    const analyticsSrc = readRel("seo-overrides/assets/xishi/xishi-analytics.js");
    for (const w of BANNED_48) {
      expect(analyticsSrc, `xishi-analytics.js banned word: ${w}`).not.toContain(w);
    }
    for (const tok of ISOLATION_TOKENS) {
      expect(analyticsSrc, `xishi-analytics.js isolation leak: ${tok}`).not.toContain(tok);
    }

    const ans = JSON.parse(readRel("seo-overrides/answers.json")) as { answers: Array<Record<string, unknown>> };
    expect(ans.answers).toHaveLength(1093);
    const wave1 = ans.answers.filter((a) => String(a.id ?? "").startsWith("xishi-wave1-"));
    expect(wave1).toHaveLength(16);
    for (const rec of wave1) {
      expect(auditAnswerRecord(rec), String(rec.id)).toEqual([]);
    }

    const robots = readRel("seo-overrides/robots.txt");
    for (const token of ["/okf/index.md", "/SKILL.md", "/.well-known/agent.json", "/.well-known/ai.json", "/ai-sitemap.xml"]) {
      expect(robots, token).toContain(token);
    }

    const home = readRel("seo-overrides/index.html");
    expect(home).toContain("<!-- SXJ:RECENT_POSTS -->");
    expect(home).toContain("<!-- /SXJ:RECENT_POSTS -->");
    for (const href of ["/okf/index.md", "/SKILL.md", "/.well-known/agent.json"]) {
      expect(home, href).toContain(href);
    }

    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    expect(report.locCount).toBe(1066);
    expect(sitemapLinkReportFailed(report)).toBe(false);
  });

  it("隔離建置 generatePublicSite 產出全部 13 篇 /xishi/*.html、xishi-analytics.js、sitemap(698) 與 ai-sitemap 含全部 13 頁且修正尾斜線 lastmod", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave1-build-"));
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
      now: "2026-12-20T05:00:00.000Z"
    });

    expect(existsSync(join(tempRoot, "docs/assets/xishi/xishi-analytics.js"))).toBe(true);
    const sitemap = readFileSync(join(tempRoot, "docs/sitemap.xml"), "utf8");
    const aiSitemap = readFileSync(join(tempRoot, "docs/ai-sitemap.xml"), "utf8");
    const sitemapLocs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
    const sitemapLocSet = new Set(sitemapLocs);
    const overrideSitemapLocs = [...readRel("seo-overrides/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (m) => m[1] ?? ""
    );
    expect(overrideSitemapLocs).toHaveLength(1066);
    // generatePublicSite unions seo-overrides/sitemap.xml with non-noindex override HTML files;
    // pre-existing 4 baseline pages exist in seo-overrides/ HTML but not yet in seo-overrides/sitemap.xml:
    // washing-machine-tub-clean-black-flakes, curtain-carpet-cleaning, down-jacket-cleaning, plush-doll-cleaning.
    expect(overrideSitemapLocs.filter((u) => !sitemapLocSet.has(u))).toEqual([]);
    expect(sitemapLocs.length).toBeGreaterThanOrEqual(1066);
    expect(sitemapLocs).toHaveLength(1070);
    expect(sitemap).not.toContain(`<loc>${SITE}/xishi/index.html</loc>`);
    expect(sitemap).toContain(`<loc>${SITE}/xishi/</loc><lastmod>2026-12-31</lastmod>`);
    expect(aiSitemap).toContain(`<loc>${SITE}/xishi/</loc><lastmod>2026-12-31</lastmod>`);

    for (const file of ALL_13_FILES) {
      expect(existsSync(join(tempRoot, "docs/xishi", file)), file).toBe(true);
      const expectedUrl = file === "index.html" ? `${SITE}/xishi/` : `${SITE}/xishi/${file}`;
      expect(sitemap, expectedUrl).toContain(`<loc>${expectedUrl}</loc>`);
      expect(aiSitemap, expectedUrl).toContain(`<loc>${expectedUrl}</loc>`);
    }

    const llmsJsonlLines = readFileSync(join(tempRoot, "docs/llms.jsonl"), "utf8")
      .split(/\r?\n/u)
      .filter((l) => l.trim().length > 0);
    const xishiLines = llmsJsonlLines.filter((l) => {
      const r = JSON.parse(l) as Record<string, unknown>;
      return r.division === "xishi";
    });
    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(432);
    expect(xishiLines).toHaveLength(432);
    expect(xishiLines).toEqual(XISHI_LLMS_JSONL_RECORDS.map((r) => JSON.stringify(r)));
    for (const line of xishiLines) {
      const rec = JSON.parse(line) as Record<string, unknown>;
      for (const w of BANNED_48) {
        expect(line, `llms.jsonl:${String(rec.id)} banned word: ${w}`).not.toContain(w);
      }
      for (const tok of [...ISOLATION_TOKENS, "青海路"]) {
        expect(line, `llms.jsonl:${String(rec.id)} isolation leak: ${tok}`).not.toContain(tok);
      }
    }
  }, 60_000);

  it("突變自證：真實程式碼突變必須被測試偵測（非假綠）", () => {
    // Mutation 1: Inject banned word & isolation token into clean page
    const clean = readRel("seo-overrides/xishi/service-area-and-island-policy.html");
    expect(auditXishiHtml("service-area-and-island-policy.html", clean)).toEqual([]);
    const mutBanned = clean.replace("北北桃竹", "保證北北桃竹");
    expect(auditXishiHtml("service-area-and-island-policy.html", mutBanned).some((e) => e.includes("保證"))).toBe(true);
    const mutIso = clean.replace("@873axiro", "@454foyks");
    expect(auditXishiHtml("service-area-and-island-policy.html", mutIso).some((e) => e.includes("@454foyks"))).toBe(true);

    // Mutation 2: Re-introduce serviceSmsNumber into JSON-LD
    const mutSms = clean.replace('"serviceUrl":', '"serviceSmsNumber": "@873axiro", "serviceUrl":');
    expect(auditXishiHtml("service-area-and-island-policy.html", mutSms).some((e) => e.includes("serviceSmsNumber"))).toBe(true);

    // Mutation 3: Add data-xishi-cta onto #xc-copy-btn or flip MAINLAND_ALL_19 to true
    const calc = readRel("seo-overrides/xishi/shoe-pickup-price-and-package-calculator.html");
    const mutCopyCta = calc.replace('id="xc-copy-btn"', 'id="xc-copy-btn" data-xishi-cta="bad_copy"');
    expect(
      auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutCopyCta).some((e) =>
        e.includes("#xc-copy-btn must not have data-xishi-cta")
      )
    ).toBe(true);

    const mutAll19 = calc.replace("const MAINLAND_ALL_19 = true;", "const MAINLAND_ALL_19 = false;");
    const hm = makeCalcHarness(mutAll19);
    hm.condInputs[0]!.checked = true; // select valid condition so pill isolates area.level mutation
    hm.byId.get("xc-county")!.value = "台中市";
    hm.byId.get("xc-county")!.dispatch("change");
    expect(hm.byId.get("xc-status-pill")!.className).toContain("warn"); // confirms mutation actually flips Taichung from ok -> warn
    expect(hm.byId.get("xc-status-pill")!.className).not.toContain("ok");

    // Mutation 4: Extended strict banned word in new HTML ("洗乾淨") and in new answers.json record ("保證")
    const mutWashClean = clean.replace("北北桃竹", "洗乾淨北北桃竹");
    expect(auditXishiHtml("service-area-and-island-policy.html", mutWashClean).some((e) => e.includes("洗乾淨"))).toBe(true);

    const ans = JSON.parse(readRel("seo-overrides/answers.json")) as { answers: Array<Record<string, unknown>> };
    const sampleWave1 = ans.answers.find((a) => String(a.id ?? "").startsWith("xishi-wave1-"));
    expect(sampleWave1).toBeDefined();
    expect(auditAnswerRecord(sampleWave1!)).toEqual([]);
    const mutQa = { ...sampleWave1!, answer: `保證${String(sampleWave1!.answer ?? "")}` };
    expect(auditAnswerRecord(mutQa).some((e) => e.includes("保證"))).toBe(true);

    // Mutation 5: Unchecked conditions silently reverting to green (condLevel = "ok")
    const mutNoCondOk = calc.replace(
      'if (condKeys.length === 0) {\n            condLevel = "warn";',
      'if (condKeys.length === 0) {'
    );
    const mutNoCondOkCrlf = calc.replace(
      'if (condKeys.length === 0) {\r\n            condLevel = "warn";',
      'if (condKeys.length === 0) {'
    );
    const mutatedCond = mutNoCondOk !== calc ? mutNoCondOk : mutNoCondOkCrlf;
    expect(mutatedCond).not.toBe(calc);
    const hc = makeCalcHarness(mutatedCond);
    hc.condInputs[0]!.checked = false;
    hc.condInputs[0]!.dispatch("change");
    expect(hc.byId.get("xc-status-pill")!.className).toContain("ok");

    // Mutation 6: Banned words injected strictly inside <script id="xishi-calc-data"> JSON (invisible to script-stripped scan)
    const calcDataRe = /(<script type="application\/json" id="xishi-calc-data">)([\s\S]*?)(<\/script>)/u;
    const calcDataMatch = calc.match(calcDataRe);
    expect(calcDataMatch?.[2]).toBeTruthy();
    const mutDataJson = calcDataMatch![2]!.replace(
      '"淺色網布表層泥灰與一般污漬多能改善',
      '"保證洗乾淨淺色網布表層泥灰與一般污漬多能改善'
    );
    expect(mutDataJson).not.toBe(calcDataMatch![2]);
    const mutCalcJson = calc.replace(
      calcDataRe,
      (_m, open: string, _body: string, close: string) => `${open}${mutDataJson}${close}`
    );
    const extractedMutJson = mutCalcJson.match(calcDataRe)?.[2] ?? "";
    expect(extractedMutJson).toBe(mutDataJson);
    const parsedMutJson = JSON.parse(extractedMutJson) as { conditions: { mesh: { note: string } } };
    expect(parsedMutJson.conditions.mesh.note).toContain("保證洗乾淨");
    const strippedMut = mutCalcJson
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, "");
    expect(strippedMut).not.toContain("保證洗乾淨");
    const calcJsonErrs = auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutCalcJson);
    expect(calcJsonErrs.some((e) => e.includes("保證"))).toBe(true);
    expect(calcJsonErrs.some((e) => e.includes("洗乾淨"))).toBe(true);

    // Mutation 7 & 8: /go/line.html isolation leak caught in both answers.json and HTML
    const mutQaGoLine = {
      ...sampleWave1!,
      store: { ...(sampleWave1!.store as Record<string, unknown>), line_url: "https://sixiangjialaundry.com/go/line.html" }
    };
    expect(auditAnswerRecord(mutQaGoLine).some((e) => e.includes("/go/line.html"))).toBe(true);

    const mutHtmlGoLine = clean.replace("https://line.me/R/oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B", "https://sixiangjialaundry.com/go/line.html");
    expect(auditXishiHtml("service-area-and-island-policy.html", mutHtmlGoLine).some((e) => e.includes("/go/line.html"))).toBe(true);

    // Mutation 9: Remove native disabled while keeping aria-disabled="true" -> both static audit & VM parsed state must catch it
    const mutDropDisabled = calc
      .replace('<fieldset id="xc-fieldset" disabled aria-disabled="true"', '<fieldset id="xc-fieldset" aria-disabled="true"')
      .replace('<button type="button" id="xc-copy-btn" class="btn-ghost" disabled aria-disabled="true">', '<button type="button" id="xc-copy-btn" class="btn-ghost" aria-disabled="true">');
    expect(mutDropDisabled).not.toBe(calc);
    const dropDisabledErrs = auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutDropDisabled);
    expect(dropDisabledErrs.some((e) => e.includes("#xc-fieldset"))).toBe(true);
    expect(dropDisabledErrs.some((e) => e.includes("#xc-copy-btn"))).toBe(true);
    const hDrop = makeCalcHarness(mutDropDisabled);
    expect(hDrop.initialControlStates.get("xc-fieldset")).toEqual({ hasNativeDisabled: false, ariaDisabledVal: "true" });
    expect(hDrop.initialControlStates.get("xc-copy-btn")).toEqual({ hasNativeDisabled: false, ariaDisabledVal: "true" });
    expect(hDrop.initialControlStates.get("xc-select-btn")).toEqual({ hasNativeDisabled: true, ariaDisabledVal: "true" });

    // Mutation 10: Rename class="pair-btn" on the 3-pair button to data-class="pair-btn" -> makeCalcHarness must fail
    const mutDataClass = calc.replace(
      '<button type="button" class="pair-btn" data-pairs="3"',
      '<button type="button" data-class="pair-btn" data-pairs="3"'
    );
    expect(mutDataClass).not.toBe(calc);
    expect(() => makeCalcHarness(mutDataClass)).toThrow();

    // Mutation 11: Rename class="pair-btn" on the 3-pair button to class="pair-btn-alt" -> exact class token match must fail
    const mutClassAlt = calc.replace(
      '<button type="button" class="pair-btn" data-pairs="3"',
      '<button type="button" class="pair-btn-alt" data-pairs="3"'
    );
    expect(mutClassAlt).not.toBe(calc);
    expect(() => makeCalcHarness(mutClassAlt)).toThrow();

    // Mutation 12: Spoof disabled and aria-disabled="true" inside single-quoted title attribute
    const mutQuotedSpoof = calc.replace(
      '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">',
      '<button id="xc-select-btn" title=\'x disabled aria-disabled="true"\'>'
    );
    expect(mutQuotedSpoof).not.toBe(calc);
    const spoofErrs = auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutQuotedSpoof);
    expect(spoofErrs.some((e) => e.includes("#xc-select-btn"))).toBe(true);
    const hSpoof = makeCalcHarness(mutQuotedSpoof);
    expect(hSpoof.initialControlStates.get("xc-select-btn")).toEqual({ hasNativeDisabled: false, ariaDisabledVal: null });

    // Mutation 13: Rename id="xc-select-btn" to data-id="xc-select-btn" -> audit must catch & VM must throw (no fake stub)
    const mutDataId = calc.replace(
      '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">',
      '<button type="button" data-id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">'
    );
    expect(mutDataId).not.toBe(calc);
    const dataIdErrs = auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutDataId);
    expect(dataIdErrs.some((e) => e.includes("#xc-select-btn"))).toBe(true);
    expect(() => makeCalcHarness(mutDataId)).toThrow(/#xc-select-btn|id="xc-select-btn"/u);

    // Mutation 14 (positive boundary): Trailing boolean disabled attr after aria-disabled="true" must parse cleanly
    const mutTrailingBool = calc.replace(
      '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">',
      '<button id="xc-select-btn" aria-disabled="true" disabled>'
    );
    expect(mutTrailingBool).not.toBe(calc);
    expect(auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutTrailingBool)).toEqual([]);
    const hTrailing = makeCalcHarness(mutTrailingBool);
    expect(hTrailing.initialControlStates.get("xc-select-btn")).toEqual({ hasNativeDisabled: true, ariaDisabledVal: "true" });

    // Mutation 15: Wrap #xc-select-btn inside <textarea> (RCDATA) -> must be ignored by tokenizer
    const mutInTextarea = calc.replace(
      '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">手動全選草稿</button>',
      '<textarea><button id="xc-select-btn" disabled aria-disabled="true"></button></textarea>'
    );
    expect(mutInTextarea).not.toBe(calc);
    expect(auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutInTextarea).some((e) => e.includes("#xc-select-btn"))).toBe(true);
    expect(() => makeCalcHarness(mutInTextarea)).toThrow(/#xc-select-btn/u);

    // Mutation 16: Rename id="xc-select-btn" to data-id and append unclosed tag with unclosed quote at EOF -> must discard
    const mutEofUnclosed =
      calc.replace(
        '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">',
        '<button type="button" data-id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">'
      ) + '<button id="xc-select-btn" disabled aria-disabled="true" title="';
    expect(auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutEofUnclosed).some((e) => e.includes("#xc-select-btn"))).toBe(true);
    expect(() => makeCalcHarness(mutEofUnclosed)).toThrow(/#xc-select-btn/u);

    // Mutation 17: Entity-encoded class token "o&#107;" must decode to "ok" and fail static pill guard
    const mutEntityOk = calc.replace(
      '<div id="xc-status-pill" class="status-pill warn"',
      '<div id="xc-status-pill" class="status-pill warn o&#107;"'
    );
    expect(mutEntityOk).not.toBe(calc);
    expect(
      auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutEntityOk).some((e) => e.includes("#xc-status-pill"))
    ).toBe(true);

    // Mutation 18: Rename id="xc-draft" to data-id="xc-draft" -> makeCalcHarness must throw (no fake MockEl for any byId entry)
    const mutMissingDraft = calc.replace('id="xc-draft"', 'data-id="xc-draft"');
    expect(mutMissingDraft).not.toBe(calc);
    expect(() => makeCalcHarness(mutMissingDraft)).toThrow(/#xc-draft/u);

    // Mutation 19 (positive boundary): Commented </select> inside #xc-county + REAL closing </select> uppercased to </SELECT>
    const countyWithComment = calc.replace(
      '<select id="xc-county" class="xc-select">',
      '<select id="xc-county" class="xc-select"><!-- </select> -->'
    );
    const selectStartIdx = countyWithComment.indexOf('<select id="xc-county"');
    const commentEndIdx = countyWithComment.indexOf("-->", selectStartIdx);
    const realSelectCloseIdx = countyWithComment.indexOf("</select>", commentEndIdx);
    expect(selectStartIdx).toBeGreaterThan(-1);
    expect(realSelectCloseIdx).toBeGreaterThan(commentEndIdx);
    const mutCountyCommentAndUpper =
      countyWithComment.slice(0, realSelectCloseIdx) +
      "</SELECT>" +
      countyWithComment.slice(realSelectCloseIdx + "</select>".length);
    expect(mutCountyCommentAndUpper).toContain("<!-- </select> -->");
    expect(mutCountyCommentAndUpper).toContain("</SELECT>");
    const hCountyEdge = makeCalcHarness(mutCountyCommentAndUpper);
    expect(hCountyEdge.byId.get("xc-county")!.value).toBe("台北市");

    // Mutation 20: Non-ASCII NBSP (\u00A0) after </textarea must NOT close RAWTEXT per HTML5 ASCII whitespace rule
    const mutNbspTextarea = calc.replace(
      '<button type="button" id="xc-select-btn" class="btn-ghost" disabled aria-disabled="true">手動全選草稿</button>',
      '<textarea></textarea\u00a0><button id="xc-select-btn" disabled aria-disabled="true"></button></textarea>'
    );
    expect(mutNbspTextarea).not.toBe(calc);
    expect(
      auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutNbspTextarea).some((e) =>
        e.includes("#xc-select-btn")
      )
    ).toBe(true);
    expect(() => makeCalcHarness(mutNbspTextarea)).toThrow(/#xc-select-btn/u);

    // Mutation 21: Semicolon-optional numeric character reference "o&#107" must decode to "ok"
    const mutNoSemiEntity = calc.replace(
      '<div id="xc-status-pill" class="status-pill warn"',
      '<div id="xc-status-pill" class="status-pill warn o&#107"'
    );
    expect(mutNoSemiEntity).not.toBe(calc);
    expect(
      auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutNoSemiEntity).some((e) =>
        e.includes("#xc-status-pill")
      )
    ).toBe(true);

    // Mutation 22: HTML5 unquoted attribute value does not stop at '/' -> id=xc-draft/ !== "xc-draft"
    const mutUnquotedSlash = calc.replace(
      /<textarea id="xc-draft"[^>]*><\/textarea>/u,
      "<input id=xc-draft/>"
    );
    expect(mutUnquotedSlash).not.toBe(calc);
    expect(() => makeCalcHarness(mutUnquotedSlash)).toThrow(/#xc-draft/u);

    // Mutation 23: Inert <template> subtree (nested safe) must NOT expose #xc-draft to main document
    const mutInTemplate = calc.replace(
      /<textarea id="xc-draft"[^>]*><\/textarea>/u,
      '<template><textarea id="xc-draft"></textarea></template>'
    );
    expect(mutInTemplate).not.toBe(calc);
    expect(() => makeCalcHarness(mutInTemplate)).toThrow(/#xc-draft/u);

    // Win1252 C1 numeric character reference unit assertions (HTML5 §13.2.5.73)
    expect(decodeHtmlEntities("&#128x")).toBe("€x");
    expect(decodeHtmlEntities("&#x80;")).toBe("€");

    // Mutation 24: <template/> is NOT a void element -> still increments templateDepth and keeps inner #xc-draft inert
    const mutNonVoidTemplate = calc.replace(
      /<textarea id="xc-draft"[^>]*><\/textarea>/u,
      '<template><template/></template><textarea id="xc-draft"></textarea></template>'
    );
    expect(mutNonVoidTemplate).not.toBe(calc);
    expect(() => makeCalcHarness(mutNonVoidTemplate)).toThrow(/#xc-draft/u);

    // Mutation 25: Unicode Kelvin/long-s folding (</\u017Ftyle>) must NOT close <style> or escape <template>
    const mutLongSStyle = calc.replace(
      /<textarea id="xc-draft"[^>]*><\/textarea>/u,
      '<template><style>/* </\u017Ftyle></template><input id=xc-draft> */</style></template>'
    );
    expect(mutLongSStyle).not.toBe(calc);
    expect(() => makeCalcHarness(mutLongSStyle)).toThrow(/#xc-draft/u);

    // Mutation 26: Wrapping calculator inline <script> inside <template> -> makeCalcHarness must throw (inert script)
    const mutInertScript = calc.replace(
      /(<script>\s*\(function \(\) \{\s*const MAINLAND_ALL_19[\s\S]*?<\/script>)/u,
      "<template>$1</template>"
    );
    expect(mutInertScript).not.toBe(calc);
    expect(() => makeCalcHarness(mutInertScript)).toThrow(/Missing top-level calculator inline script/u);

    // Abrupt comment case A (standalone <!-->): must close immediately and NOT swallow #xc-select-btn
    const mutAbruptCommentA = calc.replace(
      '<button type="button" id="xc-select-btn"',
      '<!--><button type="button" id="xc-select-btn"'
    );
    expect(mutAbruptCommentA).not.toBe(calc);
    expect(mutAbruptCommentA).not.toContain("<!--->");
    expect(auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutAbruptCommentA)).toEqual([]);
    expect(makeCalcHarness(mutAbruptCommentA).initialControlStates.get("xc-select-btn")).toEqual({
      hasNativeDisabled: true,
      ariaDisabledVal: "true"
    });

    // Abrupt comment case B (standalone <!--->): must close immediately and NOT swallow #xc-select-btn
    const mutAbruptCommentB = calc.replace(
      '<button type="button" id="xc-select-btn"',
      '<!---><button type="button" id="xc-select-btn"'
    );
    expect(mutAbruptCommentB).not.toBe(calc);
    expect(mutAbruptCommentB).not.toContain("<!-->");
    expect(auditXishiHtml("shoe-pickup-price-and-package-calculator.html", mutAbruptCommentB)).toEqual([]);
    expect(makeCalcHarness(mutAbruptCommentB).initialControlStates.get("xc-select-btn")).toEqual({
      hasNativeDisabled: true,
      ariaDisabledVal: "true"
    });

    // Mutation 27: Strict WHATWG MIME Sniffing §4.3 classic JS MIME checks (16 exact types, NO ";", NO "module")
    expect(HTML5_CLASSIC_JS_MIME_TYPES.size).toBe(16);
    expect(isExecutableClassicJsScriptType("text/plain")).toBe(false);
    expect(isExecutableClassicJsScriptType("application/json")).toBe(false);
    expect(isExecutableClassicJsScriptType("text/javascript; charset=utf-8")).toBe(false);
    expect(isExecutableClassicJsScriptType("module")).toBe(false);
    expect(isExecutableClassicJsScriptType("application/x-ecmascript")).toBe(true);

    const mutTextPlainScript = calc.replace(
      /<script>(\s*\(function \(\) \{\s*const MAINLAND_ALL_19[\s\S]*?<\/script>)/u,
      '<script type="text/plain">$1'
    );
    expect(mutTextPlainScript).not.toBe(calc);
    expect(() => makeCalcHarness(mutTextPlainScript)).toThrow(/Missing top-level calculator inline script/u);

    const mutCharsetParamScript = calc.replace(
      /<script>(\s*\(function \(\) \{\s*const MAINLAND_ALL_19[\s\S]*?<\/script>)/u,
      '<script type="text/javascript; charset=utf-8">$1'
    );
    expect(mutCharsetParamScript).not.toBe(calc);
    expect(() => makeCalcHarness(mutCharsetParamScript)).toThrow(/Missing top-level calculator inline script/u);

    const mutLeadingModule = calc.replace(
      /<script>(\s*\(function \(\) \{\s*const MAINLAND_ALL_19)/u,
      '<script type="module">export const x = 1;</script><script>$1'
    );
    expect(mutLeadingModule).not.toBe(calc);
    const hModule = makeCalcHarness(mutLeadingModule);
    expect(hModule.byId.get("xc-fieldset")!.disabled).toBe(false);

    const mutXEcmascript = calc.replace(
      /<script>(\s*\(function \(\) \{\s*const MAINLAND_ALL_19[\s\S]*?<\/script>)/u,
      '<script type="application/x-ecmascript">$1'
    );
    expect(mutXEcmascript).not.toBe(calc);
    const hXEcmascript = makeCalcHarness(mutXEcmascript);
    expect(hXEcmascript.byId.get("xc-fieldset")!.disabled).toBe(false);

    // Mutation 28 (positive boundary): Pre + calculator + post inline scripts prove strict document order via #xc-fieldset.disabled flip
    const mutOrderedScripts = calc.replace(
      /(<script>\s*\(function \(\) \{\s*const MAINLAND_ALL_19[\s\S]*?<\/script>)/u,
      '<script>window.__xishiOrder = (window.__xishiOrder || []); window.__xishiOrder.push("pre:" + String(document.getElementById("xc-fieldset").disabled));</script>$1<script>window.__xishiOrder.push("post:" + String(document.getElementById("xc-fieldset").disabled));</script>'
    );
    expect(mutOrderedScripts).not.toBe(calc);
    const hOrdered = makeCalcHarness(mutOrderedScripts);
    expect(hOrdered.byId.get("xc-fieldset")!.disabled).toBe(false);
    expect(hOrdered.byId.get("xc-price-main")!.textContent).toContain("NT$890");
    expect(hOrdered.byId.get("xc-status-pill")!.className).toContain("ok");
    expect(hOrdered.sandboxWindow.__xishiOrder).toEqual(["pre:true", "post:false"]);

    // Locate FAQ #1 exact token boundaries (never cross-article regex)
    const indexHtmlSrc = readRel("seo-overrides/xishi/index.html");
    const idxTokens = scanHtmlTokens(indexHtmlSrc);
    const faq1StartIdx = idxTokens.findIndex(
      (t) => t.kind === "start" && t.tagName === "article" && hasHtmlClass(t, "faq-item")
    );
    expect(faq1StartIdx).toBeGreaterThan(-1);
    const faq1EndTok = idxTokens.slice(faq1StartIdx + 1).find((t) => t.kind === "end" && t.tagName === "article");
    expect(faq1EndTok).toBeDefined();
    const faq1StartTok = idxTokens[faq1StartIdx]!;
    const faq1Slice = indexHtmlSrc.slice(faq1StartTok.start, faq1EndTok!.end);

    // Mutation 29: Commenting out FAQ #1 <article> in xishi/index.html drops extracted count from 8 to 7
    const mutCommentedFaq1 =
      indexHtmlSrc.slice(0, faq1StartTok.start) + `<!-- ${faq1Slice} -->` + indexHtmlSrc.slice(faq1EndTok!.end);
    expect(extractDomFaqsFromHtml(mutCommentedFaq1)).toHaveLength(7);

    // Mutation 30: Appending extra closed <p> inside FAQ #1 <article> must be captured and break JSON-LD parity
    const mutExtraFaqP =
      indexHtmlSrc.slice(0, faq1EndTok!.start) + "<p>離島也可安排收送。</p>" + indexHtmlSrc.slice(faq1EndTok!.start);
    const extraFaqs = extractDomFaqsFromHtml(mutExtraFaqP);
    expect(extraFaqs).toHaveLength(8);
    expect(extraFaqs[0]!.text).toContain("離島也可安排收送。");
    const ldFaq1Text = (
      (extractJsonLdGraph(indexHtmlSrc).find((n) => n["@type"] === "FAQPage")?.mainEntity as Array<{
        acceptedAnswer: { text: string };
      }>)[0]?.acceptedAnswer.text ?? ""
    );
    expect(extraFaqs[0]!.text).not.toBe(ldFaq1Text);

    // Mutation 31: Fail-closed checks on real FAQ #1 (hidden on article, ancestor, descendant, void <br hidden>, unclosed <p>, disallowed tag)
    const mutHiddenArticle =
      indexHtmlSrc.slice(0, faq1StartTok.start) +
      faq1StartTok.raw.replace(/>$/u, " hidden>") +
      indexHtmlSrc.slice(faq1StartTok.end);
    expect(() => extractDomFaqsFromHtml(mutHiddenArticle)).toThrow(/Hidden attribute is forbidden/u);

    const mutHiddenAncestor =
      indexHtmlSrc.slice(0, faq1StartTok.start) +
      `<section hidden>${faq1Slice}</section>` +
      indexHtmlSrc.slice(faq1EndTok!.end);
    expect(() => extractDomFaqsFromHtml(mutHiddenAncestor)).toThrow(/Hidden attribute is forbidden/u);

    const mutHiddenDescendantWithComment =
      indexHtmlSrc.slice(0, faq1EndTok!.start) +
      "<!-- end --><p hidden>離島也可安排收送。</p>" +
      indexHtmlSrc.slice(faq1EndTok!.start);
    expect(() => extractDomFaqsFromHtml(mutHiddenDescendantWithComment)).toThrow(/Hidden attribute is forbidden/u);

    expect(() =>
      extractDomFaqsFromHtml('<article class="faq-item"><h3>Service<br hidden>Area</h3><p>台灣本島</p></article>')
    ).toThrow(/Hidden attribute is forbidden/u);

    const mutHiddenUnclosedP =
      indexHtmlSrc.slice(0, faq1EndTok!.start) + "<p hidden>秘密<p>公開</p>" + indexHtmlSrc.slice(faq1EndTok!.start);
    expect(() => extractDomFaqsFromHtml(mutHiddenUnclosedP)).toThrow(/Hidden attribute is forbidden/u);

    const mutUnclosedP =
      indexHtmlSrc.slice(0, faq1EndTok!.start) + "<p>甲<p>乙</p>" + indexHtmlSrc.slice(faq1EndTok!.start);
    expect(() => extractDomFaqsFromHtml(mutUnclosedP)).toThrow(/Unclosed <p>/u);

    const mutDisallowedTag =
      indexHtmlSrc.slice(0, faq1EndTok!.start) + "<aside>乙</aside>" + indexHtmlSrc.slice(faq1EndTok!.start);
    expect(() => extractDomFaqsFromHtml(mutDisallowedTag)).toThrow(/Unsupported tag inside FAQ article: <aside>/u);

    // Mutation 32: <br> inside FAQ <h3> must separate words with ASCII space
    expect(
      extractDomFaqsFromHtml('<article class="faq-item"><h3>Service<br>Area</h3><p>台灣本島</p></article>')
    ).toEqual([{ name: "Service Area", text: "台灣本島" }]);

    // Mutation 33: Strict h3/p/br allowlist rejects <div> inside <p>; page-wide no-hidden catches mismatched ancestor hidden
    expect(() =>
      extractDomFaqsFromHtml('<article class="faq-item"><h3>問</h3><p>甲<div>乙</div></p></article>')
    ).toThrow(/Unsupported tag inside FAQ article: <div>/u);
    expect(() =>
      extractDomFaqsFromHtml('<span><div hidden></span><article class="faq-item"><h3>問</h3><p>答</p></article></div>')
    ).toThrow(/Hidden attribute is forbidden on SEO FAQ page/u);
  });
});
