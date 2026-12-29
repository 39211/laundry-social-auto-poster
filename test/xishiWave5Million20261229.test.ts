import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed } from "../scripts/check-sitemap-links";
import { generatePublicSite, XISHI_LLMS_JSONL_RECORDS } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = "https://sixiangjialaundry.com";
const LOCAL_WIN_PYTHON = process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, "Python", "pythoncore-3.14-64", "python.exe")
  : "";
const PYTHON_EXE =
  process.env.PYTHON ||
  (LOCAL_WIN_PYTHON && existsSync(LOCAL_WIN_PYTHON) ? LOCAL_WIN_PYTHON : process.platform === "win32" ? "python" : "python3");

const TOOL8_FILE = "tool-home-wash-disaster-triage.html";
const TOOL9_FILE = "tool-seasonal-shoe-care-frequency-planner.html";
const TOOL10_FILE = "tool-taiwan-city-shoe-cleaning-price-comparator.html";

const NEW_3_W5_OKFS = [
  "seo-overrides/okf/xishi-home-wash-disaster-and-stain-rescue.md",
  "seo-overrides/okf/xishi-model-specific-problems-100-index.md",
  "seo-overrides/okf/xishi-taiwan-living-zones-and-decision-index.md"
] as const;

const BANNED_ALL = [
  "保證", "變全新", "恢復原色", "除臭", "殺菌", "滅菌", "除蟎", "防水", "賠",
  "退單", "不下水", "如新", "陰乾", "除霉", "上色覆蓋", "只補", "白鞋", "小白鞋",
  "不保證", "全新", "回白", "全白", "像新的", "像新的一樣", "煥然一新", "100%",
  "第一", "最好", "唯一", "最大", "最小", "最新", "最終", "洗乾淨", "洗掉",
  "除掉", "完全去除", "除味", "退費", "補償", "負責", "永久", "免費到府",
  "本頁", "這頁", "本店實拍", "潤髮", "潤絲",
  "台中全市", "4m-rA6hxf6", "social-fa-", "social_fa",
  "潤髮乳", "護髮乳", "潤絲精", "39211.github.io", "符合CNS", "符合 CNS"
] as const;

const ISOLATION_TOKENS = [
  "@454foyks", "04-2452-7411", "0968327653", "0968-327-653", "/go/line.html", "lin.ee/w8qGVqM", "青海路"
] as const;

const TRUNCATED_TOKEN_RE = /sixiangjialaundry\.c(?!om)|NT\$(?:(?=\D|$)|[1-9](?![\d,])|59(?!9)|89(?!0)|1,(?!\d{3}(?!\d))|23(?!8)|29(?!7))|@8(?!73axiro)|多穿兩年|？。/u;

function decodePercentSafe(input: string): string {
  let out = input;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(/(?:%[0-9a-fA-F]{2})+/gu, (seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

function safeFromCodePoint(cp: number, fallback: string): string {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/&nbsp;/giu, " ")
    .replace(/&tab;/giu, "\t")
    .replace(/&newline;/giu, "\n")
    .replace(/&commat;/giu, "@")
    .replace(/&sol;/giu, "/")
    .replace(/&percnt;/giu, "%")
    .replace(/&dollar;/giu, "$")
    .replace(/&period;/giu, ".")
    .replace(/&colon;/giu, ":")
    .replace(/&(?:hyphen|dash);/giu, "-")
    .replace(/&#(\d+);?/gu, (raw, dec: string) => safeFromCodePoint(Number(dec), raw))
    .replace(/&#[xX]([0-9a-fA-F]+);?/gu, (raw, hex: string) => safeFromCodePoint(Number.parseInt(hex, 16), raw))
    .replace(/&amp;/giu, "&");
}

function collectJsonLdStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") {
    out.push(node);
  } else if (Array.isArray(node)) {
    for (const item of node) collectJsonLdStrings(item, out);
  } else if (node && typeof node === "object") {
    for (const v of Object.values(node as Record<string, unknown>)) collectJsonLdStrings(v, out);
  }
  return out;
}

function extractDecodedJsonLdText(scripts: string[]): string {
  const parts: string[] = [];
  for (const raw of scripts) {
    collectJsonLdStrings(JSON.parse(raw), parts);
  }
  return parts.join("\n");
}

const BARE_TWD_RE = /(?<!NT\$)(?<!\d)(?:599|890|1190|1,190|238|297)(?!\d)|\d+元/u;
const VALID_PARALLEL_PACKAGE_RE = /1\s*[／/]\s*3\s*[／/]\s*5\s*雙[^。；，,\n$]{0,16}?NT\$599\s*[／/]\s*NT\$890\s*[／/]\s*NT\$(?:1,190|1190)(?!\d)/gu;
const BAD_PARALLEL_PACKAGE_PRICE_RE = /1\s*[／/]\s*3\s*[／/]\s*5\s*雙[^。；，,\n$]{0,16}?NT\$(?!599\s*[／/]\s*NT\$890\s*[／/]\s*NT\$(?:1,190|1190)(?:\D|$))/u;
const BAD_PACKAGE_PRICE_RE = /(?:(?<!\d)1\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$(?!599(?:\D|$))|(?<!\d)3\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$(?!890(?:\D|$))|(?<!\d)5\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$(?!(?:1,190|1190)(?:\D|$)))/u;
const BAD_NONFIXED_TIER_RE = /(?<!\d)(?:0|2|4|[6-9]|[1-9]\d+)\s*雙\s*(?:固定含運|含運固定|固定價|均一含運)(?:方案|價)?(?:\s*NT\$\s*[\d,]+)?/u;

function findBadPackagePrice(text: string): string | null {
  const withoutValidParallel = text.replace(VALID_PARALLEL_PACKAGE_RE, " ");
  const pmParallel = withoutValidParallel.match(BAD_PARALLEL_PACKAGE_PRICE_RE);
  if (pmParallel) return pmParallel[0];
  const pmSingle = withoutValidParallel.match(BAD_PACKAGE_PRICE_RE);
  if (pmSingle) return pmSingle[0];
  const pmNonFixed = withoutValidParallel.match(BAD_NONFIXED_TIER_RE);
  return pmNonFixed ? pmNonFixed[0] : null;
}

function auditTextIsolationAndBanned(text: string, label: string): string[] {
  const errs: string[] = [];
  const decoded = decodePercentSafe(decodeHtmlEntities(text));
  const compact = decoded.replace(/[\t\r\n]+/gu, "");
  for (const w of BANNED_ALL) {
    if (text.includes(w) || decoded.includes(w)) errs.push(`${label}: banned "${w}"`);
  }
  for (const tok of ISOLATION_TOKENS) {
    if (text.includes(tok) || decoded.includes(tok) || compact.includes(tok)) errs.push(`${label}: isolation leak "${tok}"`);
  }
  return errs;
}

function auditXishiJsonlRecords(records: ReadonlyArray<Record<string, unknown>>): string[] {
  const errs: string[] = [];
  for (const o of records) {
    const raw = JSON.stringify(o);
    const prose = collectJsonLdStrings(o).join("\n");
    const decodedProse = decodePercentSafe(decodeHtmlEntities(prose));
    errs.push(...auditTextIsolationAndBanned(raw, String(o.id)));
    const tm = decodedProse.match(TRUNCATED_TOKEN_RE) ?? prose.match(TRUNCATED_TOKEN_RE);
    if (tm) errs.push(`${String(o.id)}: truncated/exaggerated token "${tm[0]}"`);
    const bm = decodedProse.match(BARE_TWD_RE);
    if (bm) errs.push(`${String(o.id)}: bare TWD "${bm[0]}"`);
    const badPkg = findBadPackagePrice(decodedProse);
    if (badPkg) errs.push(`${String(o.id)}: wrong package price "${badPkg}"`);
  }
  return errs;
}

function readRel(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function readBuf(rel: string): Buffer {
  return readFileSync(join(ROOT, rel));
}

function toLf(text: string): string {
  return text.replace(/\r\n/gu, "\n");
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
  addEventListener: (type: string, fn: () => void) => void;
  dispatch: (type: string) => void;
  setAttribute: (name: string, val: string) => void;
  removeAttribute: (name: string) => void;
  replaceChildren: () => void;
  appendChild: (child: MockElement) => void;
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
    replaceChildren() {
      el.children = [];
      el.textContent = "";
    },
    appendChild(child) {
      el.children.push(child);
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

interface ParsedHtmlAudit {
  anchors: string[];
  bases: string[];
  jsonLdScripts: string[];
}

const PY_HTML_AUDIT = `
import json, sys
from html.parser import HTMLParser

class AuditParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.anchors = []
        self.bases = []
        self.json_ld = []
        self._in_json_ld = False
        self._buf = []
    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == "a":
            for k, v in attrs:
                if k.lower() == "href":
                    self.anchors.append(v or "")
        elif t == "base":
            for k, v in attrs:
                if k.lower() == "href":
                    self.bases.append(v or "")
        elif t == "script":
            amap = {}
            for k, v in attrs:
                amap.setdefault(k.lower(), v or "")
            stype = amap.get("type", "").strip().lower().split(";", 1)[0].strip()
            if stype == "application/ld+json":
                self._in_json_ld = True
                self._buf = []
    def handle_data(self, data):
        if self._in_json_ld:
            self._buf.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self._in_json_ld:
            self.json_ld.append("".join(self._buf))
            self._in_json_ld = False
            self._buf = []

items = json.loads(sys.stdin.read())
out = {}
for key, html_str in items.items():
    p = AuditParser()
    p.feed(html_str)
    p.close()
    out[key] = {"anchors": p.anchors, "bases": p.bases, "jsonLdScripts": p.json_ld}
print(json.dumps(out, ensure_ascii=False))
`;

function auditHtmlBatchWithHtml5Parser(docs: Record<string, string>): Record<string, ParsedHtmlAudit> {
  const out = execFileSync(PYTHON_EXE, ["-B", "-c", PY_HTML_AUDIT], {
    input: JSON.stringify(docs),
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PYTHONUTF8: "1" }
  });
  return JSON.parse(out) as Record<string, ParsedHtmlAudit>;
}

function extractSchemaPrefixes(ctx: unknown, inherited: Set<string>): Set<string> {
  const next = new Set<string>(inherited);
  if (Array.isArray(ctx)) {
    for (const item of ctx) {
      for (const p of extractSchemaPrefixes(item, next)) next.add(p);
    }
    return next;
  }
  if (ctx && typeof ctx === "object") {
    for (const [k, v] of Object.entries(ctx as Record<string, unknown>)) {
      if (typeof v === "string" && /^https?:\/\/schema\.org\/?$/iu.test(v.trim())) {
        next.add(k.toLowerCase());
      } else if (v && typeof v === "object") {
        const idVal = (v as Record<string, unknown>)["@id"];
        if (typeof idVal === "string" && /^https?:\/\/schema\.org\/?$/iu.test(idVal.trim())) {
          next.add(k.toLowerCase());
        }
      }
    }
  }
  return next;
}

function normalizeSchemaType(raw: string, schemaPrefixes: Set<string>): string {
  const trimmed = raw.trim().replace(/^https?:\/\/schema\.org\//iu, "");
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx > 0) {
    const prefix = trimmed.slice(0, colonIdx).toLowerCase();
    if (prefix === "schema" || schemaPrefixes.has(prefix)) {
      return trimmed.slice(colonIdx + 1);
    }
  }
  return trimmed;
}

function collectJsonLdNodes(
  node: unknown,
  outTypes: Set<string>,
  outBreadcrumbs: Array<{ itemListElement?: Array<{ item?: string }> }>,
  schemaPrefixes: Set<string> = new Set<string>(["schema"])
): void {
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdNodes(item, outTypes, outBreadcrumbs, schemaPrefixes);
    return;
  }
  if (node && typeof node === "object") {
    const rec = node as Record<string, unknown>;
    const activePrefixes = "@context" in rec ? extractSchemaPrefixes(rec["@context"], schemaPrefixes) : schemaPrefixes;
    const t = rec["@type"];
    const normTypes: string[] = [];
    if (typeof t === "string") normTypes.push(normalizeSchemaType(t, activePrefixes));
    else if (Array.isArray(t)) for (const x of t) if (typeof x === "string") normTypes.push(normalizeSchemaType(x, activePrefixes));
    for (const nt of normTypes) {
      outTypes.add(nt);
      if (nt === "BreadcrumbList") {
        outBreadcrumbs.push(rec as { itemListElement?: Array<{ item?: string }> });
      }
    }
    for (const v of Object.values(rec)) collectJsonLdNodes(v, outTypes, outBreadcrumbs, activePrefixes);
  }
}

function extractJsonLdGraphsAndTypesFromScripts(scripts: string[]) {
  const types = new Set<string>();
  const graphs: Array<Record<string, unknown>> = [];
  const breadcrumbs: Array<{ itemListElement?: Array<{ item?: string }> }> = [];
  for (const raw of scripts) {
    const parsed = JSON.parse(raw) as { "@graph"?: Array<Record<string, unknown>> };
    collectJsonLdNodes(parsed, types, breadcrumbs);
    if (Array.isArray(parsed["@graph"])) graphs.push(...parsed["@graph"]);
  }
  return { blockCount: scripts.length, types, graphs, breadcrumbs };
}

function isSameMainHost(u: URL): boolean {
  return u.hostname.toLowerCase() === "sixiangjialaundry.com";
}

function assertWave5NoReverseMainSiteLinks(
  file: string,
  parsed: ParsedHtmlAudit,
  breadcrumbs: Array<{ itemListElement?: Array<{ item?: string }> }>
): void {
  let baseUrl = `${SITE}/xishi/`;
  if (parsed.bases.length > 0) {
    const firstBase = parsed.bases[0]!.replace(/[\t\r\n]+/gu, "").trim();
    const resolvedBase = new URL(firstBase, `${SITE}/xishi/`);
    if (isSameMainHost(resolvedBase) && !resolvedBase.pathname.startsWith("/xishi/")) {
      throw new Error(`Wave 5 page ${file} <base href> escaped /xishi/: ${firstBase} -> ${resolvedBase.href}`);
    }
    if (resolvedBase.origin !== SITE) {
      throw new Error(`Wave 5 page ${file} <base href> escaped /xishi/: ${firstBase} -> ${resolvedBase.href}`);
    }
    baseUrl = resolvedBase.href;
  }
  for (const rawHref of parsed.anchors) {
    const href = rawHref.replace(/[\t\r\n]+/gu, "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    const resolved = new URL(href, baseUrl);
    if (isSameMainHost(resolved)) {
      if (!resolved.pathname.startsWith("/xishi/") && !resolved.pathname.startsWith("/assets/xishi/")) {
        throw new Error(`Wave 5 page ${file} internal link escaped /xishi/: href=${href} -> ${resolved.pathname}`);
      }
    }
  }
  if (breadcrumbs.length < 1) {
    throw new Error(`Wave 5 page ${file} missing BreadcrumbList`);
  }
  for (const bc of breadcrumbs) {
    if (!bc.itemListElement || bc.itemListElement.length < 2) {
      throw new Error(`Wave 5 page ${file} incomplete BreadcrumbList`);
    }
    for (const item of bc.itemListElement) {
      const u = new URL(String(item.item ?? ""));
      if (u.origin !== SITE || !u.pathname.startsWith("/xishi/")) {
        throw new Error(`Wave 5 page ${file} BreadcrumbList item leaked non-/xishi/ URL: ${String(item.item)} -> ${u.pathname}`);
      }
    }
  }
}

function assertValidOfferCatalog(file: string, svc: Record<string, unknown> | undefined): void {
  const catalog = svc?.hasOfferCatalog as { itemListElement?: Array<Record<string, unknown>> } | undefined;
  const offers = catalog?.itemListElement;
  if (!Array.isArray(offers) || offers.length !== 3) {
    throw new Error(`${file}: Service.hasOfferCatalog must have exactly 3 Offer items`);
  }
  const expected: Array<{ tierRe: RegExp; price: string; label: string }> = [
    { tierRe: /1\s*雙/u, price: "599", label: "NT$599" },
    { tierRe: /3\s*雙/u, price: "890", label: "NT$890" },
    { tierRe: /5\s*雙/u, price: "1190", label: "NT$1,190" }
  ];
  for (const rule of expected) {
    const matched = offers.filter((o) => rule.tierRe.test(String(o.name ?? "")));
    if (matched.length !== 1) {
      throw new Error(`${file}: Service.hasOfferCatalog missing unique Offer for ${rule.label}`);
    }
    const offer = matched[0]!;
    if (offer["@type"] !== "Offer" || offer.priceCurrency !== "TWD" || String(offer.price ?? "") !== rule.price) {
      throw new Error(`${file}: Service.hasOfferCatalog Offer mismatch for ${rule.label}: got price=${String(offer.price)} currency=${String(offer.priceCurrency)}`);
    }
    if (!String(offer.name ?? "").includes(rule.label)) {
      throw new Error(`${file}: Service.hasOfferCatalog Offer name missing ${rule.label}`);
    }
  }
}

describe("洗事上門 Wave 5 百萬曝光擴張（405 頁・+250 新頁・Tool #8–#10・13 OKF・1073 Q&A・402 JSONL）", () => {
  it("全站 405 頁 /xishi/*.html（含 250 篇 Wave 5 新頁）0 禁詞、0 混線、0 反向主站外漏、0 斷鏈、唯一標題與入鏈 >= 5", () => {
    const xishiDir = join(ROOT, "seo-overrides/xishi");
    const allFiles = readdirSync(xishiDir).filter((f) => f.endsWith(".html")).sort();
    expect(allFiles).toHaveLength(405);

    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(402);
    const wave5FileSet = new Set(
      XISHI_LLMS_JSONL_RECORDS.slice(152, 402).map((r) => String(r.url).replace(`${SITE}/xishi/`, ""))
    );
    expect(wave5FileSet.size).toBe(250);

    const rawHtmlByFile: Record<string, string> = {};
    for (const f of allFiles) {
      rawHtmlByFile[f] = readRel(`seo-overrides/xishi/${f}`);
    }
    const parsedByFile = auditHtmlBatchWithHtml5Parser(rawHtmlByFile);

    const seenTitles = new Map<string, string>();
    const seenCtas = new Map<string, string>();
    const inbound = new Map<string, Set<string>>(allFiles.map((f) => [f, new Set<string>()]));
    let w5Checked = 0;

    for (const file of allFiles) {
      const html = rawHtmlByFile[file]!;
      const parsed = parsedByFile[file]!;
      const noStyle = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "");
      const noSs = noStyle.replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, "");

      const title = html.match(/<title>([\s\S]*?)<\/title>/iu)?.[1]?.trim() ?? "";
      expect(title, `${file} empty title`).toBeTruthy();
      expect(seenTitles.has(title), `Duplicate title in ${file} and ${seenTitles.get(title)}`).toBe(false);
      seenTitles.set(title, file);

      for (const m of noSs.matchAll(/data-xishi-cta="([^"]+)"/gu)) {
        const cta = m[1]!;
        expect(seenCtas.has(cta), `Duplicate data-xishi-cta "${cta}" in ${file} and ${seenCtas.get(cta)}`).toBe(false);
        seenCtas.set(cta, file);
      }

      for (const hm of noSs.matchAll(/href="(?:https:\/\/sixiangjialaundry\.com)?\/xishi\/([^"#?]*)"/gu)) {
        const rel = hm[1] || "index.html";
        if (rel.endsWith(".pdf")) continue;
        expect(existsSync(join(xishiDir, rel)), `${file} broken link to ${rel}`).toBe(true);
        if (rel !== file) inbound.get(rel)?.add(file);
      }

      if (!wave5FileSet.has(file)) continue;
      w5Checked++;

      // Astra R4 #1: scan raw AND entity+percent-decoded DOM/Meta AND JSON-LD for banned words & isolation leaks
      const decodedDom = decodeHtmlEntities(noSs);
      const decodedJsonLd = extractDecodedJsonLdText(parsed.jsonLdScripts);
      expect(auditTextIsolationAndBanned(noStyle, `${file}:raw`), `${file} raw banned/leak`).toEqual([]);
      expect(auditTextIsolationAndBanned(decodedDom, `${file}:dom`), `${file} decoded DOM banned/leak`).toEqual([]);
      expect(auditTextIsolationAndBanned(parsed.anchors.join("\n"), `${file}:href`), `${file} HTML5-unescaped anchors banned/leak`).toEqual([]);
      expect(auditTextIsolationAndBanned(decodedJsonLd, `${file}:ld`), `${file} decoded JSON-LD banned/leak`).toEqual([]);
      expect(html, `${file} body visual card`).toContain('data-xishi-visual-card="1"');
      expect(html, `${file} quick estimate bar`).toContain('data-xishi-quickbar="1"');

      // Check bare TWD and package prices on visible text & decoded JSON-LD
      const visible = decodedDom.replace(/<[^>]+>/gu, " ");
      expect(visible, `${file} bare TWD`).not.toMatch(BARE_TWD_RE);
      expect(findBadPackagePrice(visible), `${file} visible wrong package price`).toBeNull();
      expect(findBadPackagePrice(decodedJsonLd), `${file} JSON-LD wrong package price`).toBeNull();

      const dm = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u);
      const descText = dm?.[1] ?? "";
      expect(descText.length, `${file} desc > 98`).toBeLessThanOrEqual(98);
      expect((descText.match(/（/gu) ?? []).length, `${file} unbalanced parens`).toBe((descText.match(/）/gu) ?? []).length);
      expect((descText.match(/「/gu) ?? []).length, `${file} unbalanced quotes`).toBe((descText.match(/」/gu) ?? []).length);
      // Astra R2 #3 & R3 #2: scan DECODED HTML DOM/Meta (entities decoded) + JSON.parse-decoded JSON-LD strings (\u0024 decoded)
      expect(decodedDom, `${file} decoded DOM/Meta truncated/exaggerated token`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(decodedJsonLd, `${file} decoded JSON-LD truncated/exaggerated token`).not.toMatch(TRUNCATED_TOKEN_RE);

      const { blockCount, types, graphs, breadcrumbs } = extractJsonLdGraphsAndTypesFromScripts(parsed.jsonLdScripts);
      expect(blockCount, `${file} JSON-LD`).toBeGreaterThanOrEqual(1);
      for (const badType of ["Product", "AggregateRating", "Review"]) {
        expect(types.has(badType), `${file} forbidden JSON-LD @type ${badType}`).toBe(false);
      }
      const svc = graphs.find((n) => n["@type"] === "Service");
      assertValidOfferCatalog(file, svc);
      const wp = graphs.find((n) => n["@type"] === "WebPage");
      expect(wp?.primaryImageOfPage, `${file} WebPage.primaryImageOfPage`).toBeTruthy();
      expect(wp?.dateModified, `${file} WebPage.dateModified`).toBe("2026-12-29");

      assertWave5NoReverseMainSiteLinks(file, parsed, breadcrumbs);
    }

    expect(w5Checked).toBe(250);
    for (const [file, srcs] of inbound.entries()) {
      expect(srcs.size, `${file} inbound links < 5 (got ${srcs.size})`).toBeGreaterThanOrEqual(5);
    }

    // Negative mutation tests proving HTML5 parser + URL guard catches escapes & aliased forbidden schema types
    const validBc = [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "洗事上門", item: `${SITE}/xishi/` },
          { "@type": "ListItem", position: 2, name: "測試頁", item: `${SITE}/xishi/demo.html` }
        ]
      }
    ];
    const mutDocs = auditHtmlBatchWithHtml5Parser({
      rel: `<a href="../">回首頁</a>`,
      dataHref: `<a data-href="/xishi/" href="/">回主站</a>`,
      entitySlash: `<a href="&#47;">回首頁</a>`,
      tabSlash: `<a href="&Tab;/">回首頁</a>`,
      baseEscape: `<head><base href="/"></head><body><a href="./">首頁</a></body>`,
      absRoot: `<a href="${SITE}/">回主站</a>`,
      httpRoot: `<a href="http://sixiangjialaundry.com/">回主站</a>`,
      safe: `<a href="/xishi/">總覽</a>`,
      aliasedSchema: `<script type='application/ld+json'>{"@context":{"s":"https://schema.org/"},"@type":"s:Product"}</script>`
    });
    for (const k of ["rel", "dataHref", "entitySlash", "tabSlash", "baseEscape", "absRoot", "httpRoot"] as const) {
      expect(() => assertWave5NoReverseMainSiteLinks(`mut-${k}.html`, mutDocs[k]!, validBc)).toThrow(/escaped \/xishi\//u);
    }
    // Astra R4 #1, R5 #3 & R6 #1 negative mutations: encoded %40454foyks, decimal &#64;, uppercase hex &#X40;, named &commat;, &Tab; URL split MUST be caught
    expect(auditTextIsolationAndBanned(`<a href="https://line.me/R/oaMessage/%40454foyks/">客服</a>`, "mut-pct").length).toBeGreaterThan(0);
    expect(auditTextIsolationAndBanned(`<p>&#64;454foyks</p>`, "mut-ent").length).toBeGreaterThan(0);
    expect(auditTextIsolationAndBanned(`<p>&#X40;454foyks</p>`, "mut-upper-hex").length).toBeGreaterThan(0);
    expect(auditTextIsolationAndBanned(`<p>&commat;454foyks</p>`, "mut-named-at").length).toBeGreaterThan(0);
    expect(auditTextIsolationAndBanned(`<a href="https://lin.ee/w8q&Tab;GVqM">客服</a>`, "mut-tab-url").length).toBeGreaterThan(0);
    const tabAnchorParsed = auditHtmlBatchWithHtml5Parser({ tabLeak: `<a href="https://lin.ee/w8q&Tab;GVqM">客服</a>` });
    expect(auditTextIsolationAndBanned(tabAnchorParsed.tabLeak!.anchors.join("\n"), "mut-html5-tab").length).toBeGreaterThan(0);
    // Astra R6 #3 negative mutation: Service.hasOfferCatalog 3-pair Offer price mismatch ("599" instead of "890") MUST throw
    expect(() =>
      assertValidOfferCatalog("mut-offer.html", {
        hasOfferCatalog: {
          itemListElement: [
            { "@type": "Offer", name: "1 雙含運方案（NT$599）", price: "599", priceCurrency: "TWD" },
            { "@type": "Offer", name: "3 雙含運方案（NT$890）", price: "599", priceCurrency: "TWD" },
            { "@type": "Offer", name: "5 雙家庭含運方案（NT$1,190）", price: "1190", priceCurrency: "TWD" }
          ]
        }
      })
    ).toThrow(/Offer mismatch/u);
    // Astra R6 #2 negative mutation: non-1/3/5 fixed-price claim MUST be caught
    expect(findBadPackagePrice("2 雙固定含運 NT$890")).toBeTruthy();
    expect(extractJsonLdGraphsAndTypesFromScripts(mutDocs.aliasedSchema!.jsonLdScripts).types.has("Product")).toBe(true);
    // Negative mutation proof (Astra Wave 5 R1 #1, R2 #3, R3 #2): entity-encoded HTML (NT&#36;89) & Unicode-escaped JSON-LD (NT\u002489) MUST be caught!
    for (const badDom of [
      `<p>1雙 NT$5。</p>`,
      `<p>3 雙 NT&#36;89。</p>`,
      `<meta name="description" content="5雙 NT$1,。" />`,
      `<p>鞋齡直接多穿兩年</p>`
    ]) {
      expect(TRUNCATED_TOKEN_RE.test(decodeHtmlEntities(badDom)), `Must catch decoded DOM token: ${badDom}`).toBe(true);
    }
    const badLdDecoded = extractDecodedJsonLdText([`{"acceptedAnswer":{"text":"3 雙 NT\\u002489。"}}`]);
    expect(TRUNCATED_TOKEN_RE.test(badLdDecoded), "Must catch Unicode-escaped JSON-LD NT\\u002489").toBe(true);
    expect(TRUNCATED_TOKEN_RE.test("1雙 NT$599、3雙 NT$890、5雙 NT$1,190，LINE @873axiro。")).toBe(false);
  }, 60_000);

  it("Tool #8（居家洗鞋踩雷急救診斷器）no-JS fail-closed、7 大情境燈號、追蹤與 stale-async 剪貼簿防競態全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL8_FILE}`);
    expect(html).toContain('id="xhd-fieldset" disabled aria-disabled="true"');
    expect(html).toContain('id="xhd-copy-btn" class="btn-ghost" disabled aria-disabled="true"');
    // Astra R5 MEDIUM: Tool #8 lead must align with its 7 actual select options (oil belongs to Tool #6)
    expect(html).not.toContain("沾染黑油");
    expect(html).toContain("漂白酒精掉色");
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = [
      "xhd-fieldset", "xhd-action", "xhd-mat", "xhd-pill", "xhd-box",
      "xhd-title", "xhd-desc", "xhd-steps", "xhd-draft", "xhd-copy-btn", "xhd-copy-msg"
    ];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    // Astra R3 #3: mirror real no-JS HTML initial disabled + aria-disabled="true" state before script runs
    els["xhd-fieldset"]!.disabled = true;
    els["xhd-fieldset"]!.setAttribute("aria-disabled", "true");
    els["xhd-copy-btn"]!.disabled = true;
    els["xhd-copy-btn"]!.setAttribute("aria-disabled", "true");
    els["xhd-action"]!.value = "toothpaste";
    els["xhd-mat"]!.value = "mesh_canvas";

    const env = createVmEnv(els, true);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xhd-fieldset"]!.disabled).toBe(false);
    expect(els["xhd-fieldset"]!.attrs.get("aria-disabled")).toBeUndefined();
    expect(els["xhd-copy-btn"]!.disabled).toBe(false);
    expect(els["xhd-copy-btn"]!.attrs.get("aria-disabled")).toBeUndefined();
    expect(els["xhd-pill"]!.className).toContain("ok");
    expect(els["xhd-steps"]!.children).toHaveLength(3);
    expect(env.tracked).toHaveLength(0);

    // Check warn & stop cases
    els["xhd-action"]!.value = "washer";
    els["xhd-action"]!.dispatch("change");
    expect(els["xhd-pill"]!.className).toContain("warn");
    expect(env.tracked.at(-1)?.event).toBe("xishi_disaster_triage_use");

    for (const stopAct of ["dryer_heat", "bleach_alc", "hydrolysis"]) {
      els["xhd-action"]!.value = stopAct;
      els["xhd-action"]!.dispatch("change");
      expect(els["xhd-pill"]!.className, stopAct).toContain("stop");
    }

    // Stale async clipboard race guard
    els["xhd-copy-btn"]!.dispatch("click");
    const stale = env.clipboardQueue[0]!;
    els["xhd-action"]!.value = "suede_wet";
    els["xhd-action"]!.dispatch("change");
    stale.resolve();
    await flushMicrotasks();
    expect(els["xhd-copy-msg"]!.textContent).toBe("");
    expect(env.tracked.filter((e) => e.event === "xishi_disaster_triage_copy")).toHaveLength(0);

    els["xhd-copy-btn"]!.dispatch("click");
    env.clipboardQueue[1]!.resolve();
    await flushMicrotasks();
    expect(els["xhd-copy-msg"]!.textContent).toContain("已複製");
    expect(env.tracked.filter((e) => e.event === "xishi_disaster_triage_copy")).toHaveLength(1);

    // Astra R2 #2: two rapid clicks on the SAME options (click #2 resolves first, click #1 rejects later -> must NOT overwrite success!)
    els["xhd-copy-btn"]!.dispatch("click");
    const firstClick = env.clipboardQueue[2]!;
    els["xhd-copy-btn"]!.dispatch("click");
    const secondClick = env.clipboardQueue[3]!;
    secondClick.resolve();
    await flushMicrotasks();
    expect(els["xhd-copy-msg"]!.textContent).toContain("已複製");
    firstClick.reject(new Error("late failure"));
    await flushMicrotasks();
    expect(els["xhd-copy-msg"]!.textContent).toContain("已複製");
    expect(els["xhd-copy-msg"]!.textContent).not.toContain("複製失敗");
  });

  it("Tool #9（換季收鞋與送洗頻率試算器）no-JS fail-closed、高濕／都會／換季週期與方案試算全過", () => {
    const html = readRel(`seo-overrides/xishi/${TOOL9_FILE}`);
    expect(html).toContain('id="xfr-fieldset" disabled aria-disabled="true"');
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = ["xfr-fieldset", "xfr-climate", "xfr-wear", "xfr-count", "xfr-pill", "xfr-box", "xfr-title", "xfr-desc", "xfr-plan", "xfr-tip"];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    els["xfr-fieldset"]!.disabled = true;
    els["xfr-fieldset"]!.setAttribute("aria-disabled", "true");
    els["xfr-climate"]!.value = "humid";
    els["xfr-wear"]!.value = "heavy";
    els["xfr-count"]!.value = "3";

    const env = createVmEnv(els);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xfr-fieldset"]!.disabled).toBe(false);
    expect(els["xfr-fieldset"]!.attrs.get("aria-disabled")).toBeUndefined();
    expect(els["xfr-pill"]!.className).toContain("warn");
    expect(els["xfr-pill"]!.textContent).toContain("4 週");
    expect(els["xfr-plan"]!.textContent).toContain("NT$890");

    els["xfr-climate"]!.value = "south";
    els["xfr-wear"]!.value = "seasonal";
    els["xfr-count"]!.value = "5";
    els["xfr-count"]!.dispatch("change");
    expect(els["xfr-pill"]!.className).toContain("ok");
    expect(els["xfr-title"]!.textContent).toContain("換季入櫃前必洗一次");
    expect(els["xfr-plan"]!.textContent).toContain("NT$1,190");
    expect(env.tracked.at(-1)?.event).toBe("xishi_freq_planner_use");
  });

  it("Tool #10（全台 19 縣市洗鞋行情對照器）no-JS fail-closed、正負差額與 3 雙不誤寫單雙反超全過", () => {
    const html = readRel(`seo-overrides/xishi/${TOOL10_FILE}`);
    expect(html).toContain('id="xcp-fieldset" disabled aria-disabled="true"');
    // Astra Wave 5 R1 #4: Tool #10 meta/schema must honestly state it compares shop cleaning price only (excluding commute/fuel cost)
    expect(html).not.toContain("加上通勤油資");
    expect(html).toContain("尚未計入停車油資");
    // Astra R2 #1: static no-JS default estimate must match default options (tp + suede NT$380 x 3 = NT$1,140)
    expect(html).toContain("洗事上門含運 NT$890 vs 雙北地區實體參考約 NT$1,140");
    expect(html).not.toContain("NT$1,050");
    // Astra R6 MEDIUM: Tool #10 sub text must match completion-then-confirm-SF-return flow
    expect(html).not.toContain("洗畢送回");
    expect(html).toContain("約 5～7 個工作天完成，洗畢確認後交順豐寄回");
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = ["xcp-fieldset", "xcp-region", "xcp-tier", "xcp-pairs", "xcp-pill", "xcp-box", "xcp-title", "xcp-desc", "xcp-main", "xcp-sub"];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    els["xcp-fieldset"]!.disabled = true;
    els["xcp-fieldset"]!.setAttribute("aria-disabled", "true");
    els["xcp-region"]!.value = "tp";
    els["xcp-tier"]!.value = "suede";
    els["xcp-pairs"]!.value = "3";

    const env = createVmEnv(els);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xcp-fieldset"]!.disabled).toBe(false);
    expect(els["xcp-fieldset"]!.attrs.get("aria-disabled")).toBeUndefined();
    // tp suede = 380 * 3 = 1140 vs 890 -> save 250
    expect(els["xcp-pill"]!.className).toContain("ok");
    expect(els["xcp-pill"]!.textContent).toContain("NT$250");

    // Negative diff on 3 pairs (tnkh std = 250 * 3 = 750 vs 890 -> diff -140): must NEVER mislabel as 單雙!
    els["xcp-region"]!.value = "tnkh";
    els["xcp-tier"]!.value = "std";
    els["xcp-pairs"]!.value = "3";
    els["xcp-pairs"]!.dispatch("change");
    expect(els["xcp-pill"]!.className).toContain("warn");
    expect(els["xcp-pill"]!.textContent).toContain("3 雙純現金差約 NT$140");
    expect(els["xcp-pill"]!.textContent).not.toContain("單雙");
    expect(els["xcp-title"]!.textContent).not.toContain("單雙");
    expect(env.tracked.at(-1)?.event).toBe("xishi_city_price_comp_use");

    // 5 pairs in tnkh std (250 * 5 = 1250 vs 1190 -> ok, save NT$60)
    els["xcp-pairs"]!.value = "5";
    els["xcp-pairs"]!.dispatch("change");
    expect(els["xcp-pill"]!.className).toContain("ok");
    expect(els["xcp-pill"]!.textContent).toContain("NT$60");

    // 1 pair in tp std (300 vs 599 -> warn, mentions 單雙)
    els["xcp-region"]!.value = "tp";
    els["xcp-tier"]!.value = "std";
    els["xcp-pairs"]!.value = "1";
    els["xcp-pairs"]!.dispatch("change");
    expect(els["xcp-pill"]!.className).toContain("warn");
    expect(els["xcp-pill"]!.textContent).toContain("單雙現金多約 NT$299");
  });

  it("3 篇新 Wave 5 OKF（共 13 篇洗事 OKF）、50 筆 Wave 5 Q&A [1023..1072]（1:1 同步）、402 JSONL、1036 sitemap、405 xishi/sitemap 與 0 康熙 PDF 全過", async () => {
    for (const rel of NEW_3_W5_OKFS) {
      const txt = readRel(rel);
      expect(txt.length, rel).toBeGreaterThan(1000);
      const fmMatch = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/u);
      expect(fmMatch, `${rel} missing YAML frontmatter`).toBeTruthy();
      for (const fmLine of (fmMatch?.[1] ?? "").split(/\r?\n/u)) {
        if (/^(?:title|description):\s+/u.test(fmLine) && fmLine.includes("#")) {
          expect(fmLine, `${rel} unquoted '#' in YAML: ${fmLine}`).toMatch(/^(?:title|description):\s+"[^"]*"$/u);
        }
      }
      // Astra R5 #2: OKF must run raw + HTML-entity/percent-decoded isolation, banned, truncated, bare TWD & package-price audits
      expect(auditTextIsolationAndBanned(txt, rel), `${rel} banned/leak`).toEqual([]);
      const decodedOkf = decodePercentSafe(decodeHtmlEntities(txt));
      expect(txt, `${rel} raw truncated token`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(decodedOkf, `${rel} decoded truncated token`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(decodedOkf, `${rel} bare TWD`).not.toMatch(BARE_TWD_RE);
      expect(findBadPackagePrice(decodedOkf), `${rel} wrong package price`).toBeNull();
      for (const ln of txt.split(/\r?\n/u)) {
        if (ln.startsWith("| ") && !ln.startsWith("| ---")) {
          expect((ln.match(/（/gu) ?? []).length, `OKF unbalanced parens: ${ln}`).toBe((ln.match(/）/gu) ?? []).length);
        }
      }
    }

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string; division?: string }>;
    };
    expect(ansJson.answers).toHaveLength(1073);
    const tail50 = ansJson.answers.slice(1023, 1073);
    expect(tail50).toHaveLength(50);
    expect(tail50.every((a) => a.id.startsWith("xishi-wave5-"))).toBe(true);
    for (const qa of tail50) {
      const qaText = `${qa.question}\n${qa.answer}\n${qa.source_url}`;
      expect(auditTextIsolationAndBanned(qaText, qa.id), `${qa.id} banned/leak`).toEqual([]);
      const decodedQa = decodePercentSafe(decodeHtmlEntities(qaText));
      expect(decodedQa, `${qa.id} truncated`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(decodedQa, `${qa.id} bare TWD`).not.toMatch(BARE_TWD_RE);
      expect(findBadPackagePrice(decodedQa), `${qa.id} wrong package price`).toBeNull();
    }

    const lf = toLf(readRel("seo-overrides/llms-full.txt"));
    expect(lf).toContain("Total indexed sitemap URLs: 1036 | Total answers: 1073");
    const qaStart = lf.indexOf("## Verified Structured Q&A Answers (1073)");
    const qaEnd = lf.indexOf("\n## Independent Division:", qaStart);
    const blocks = lf.slice(qaStart, qaEnd).split(/^(?=- \*\*Q\*\*：)/mu).filter((b) => b.startsWith("- **Q**："));
    expect(blocks).toHaveLength(1073);
    expect(blocks.slice(1023, 1073).map((b) => b.trim())).toEqual(
      tail50.map((a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`)
    );

    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(402);
    expect(new Set(XISHI_LLMS_JSONL_RECORDS.map((r) => String(r.id))).size).toBe(402);
    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);

    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(1036);
    expect(report.locCount).toBe(1036);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    // PDF verification via pypdf
    const pdfPath = join(ROOT, "seo-overrides/xishi/xishi-taiwan-mail-in-shoe-care-handbook-2026.pdf");
    const pyOut = execFileSync(
      PYTHON_EXE,
      ["-c", "import json,sys,pypdf; r=pypdf.PdfReader(sys.argv[1]); print(json.dumps({'pages':len(r.pages),'text':'\\n'.join((p.extract_text() or '') for p in r.pages)}, ensure_ascii=False))", pdfPath],
      { encoding: "utf8", windowsHide: true, maxBuffer: 24 * 1024 * 1024, env: { ...process.env, PYTHONUTF8: "1" } }
    );
    const pdf = JSON.parse(pyOut) as { pages: number; text: string };
    expect(pdf.pages).toBeGreaterThanOrEqual(12);
    expect([...pdf.text.matchAll(/[\u2E80-\u2FDF]/gu)]).toHaveLength(0);
    expect(pdf.text).toContain("Tool #10");

    // Isolated generatePublicSite deep-equality verification on all 402 xishi JSONL records
    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave5-million-"));
    mkdirSync(join(tempRoot, "data"), { recursive: true });
    writeFileSync(join(tempRoot, "data", "business-profile.json"), readRel("data/business-profile.json"), "utf8");
    const tempOverrides = join(tempRoot, "seo-overrides");
    await symlink(join(ROOT, "seo-overrides"), tempOverrides, "junction");
    onTestFinished(async () => {
      await unlink(tempOverrides).catch(() => undefined);
      rmSync(tempRoot, { recursive: true, force: true });
    }, 30_000);

    await generatePublicSite({ root: tempRoot, baseUrl: SITE, now: "2026-12-29T15:55:00.000Z" });
    const builtXishiJsonl = readFileSync(join(tempRoot, "docs/llms.jsonl"), "utf8")
      .split(/\r?\n/u)
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((o) => o.division === "xishi");
    expect(builtXishiJsonl).toHaveLength(402);
    expect(builtXishiJsonl).toEqual(XISHI_LLMS_JSONL_RECORDS);
    // Astra R2 #4, R3 #1, R4 #3: independently audit ALL 402 built JSONL records (incl. %40454foyks, bare TWD, and wrong package prices like 5 雙 NT$119)
    expect(auditXishiJsonlRecords(builtXishiJsonl)).toEqual([]);
    const mutJsonlErrs = auditXishiJsonlRecords([
      { ...builtXishiJsonl[0]!, summary: "3 雙 NT$89，LINE https://line.me/R/oaMessage/%40454foyks/" },
      { ...builtXishiJsonl[0]!, summary: "5 雙 NT$119 含運、3 雙 890 含運" },
      // Astra R5 #1: enumerated list with 、 or ／ separator MUST catch wrong package price on 3雙
      { ...builtXishiJsonl[0]!, summary: "1雙 NT$599、3雙 NT$599、5雙 NT$1,190 含運" },
      { ...builtXishiJsonl[0]!, summary: "1雙 NT$599／3雙 NT$599 含運" },
      { ...builtXishiJsonl[0]!, summary: "1／3／5 雙固定含運 NT$599／NT$599／NT$1,190" }
    ]);
    expect(mutJsonlErrs.some((e) => e.includes("@454foyks"))).toBe(true);
    expect(mutJsonlErrs.some((e) => e.includes("NT$89"))).toBe(true);
    expect(mutJsonlErrs.filter((e) => e.includes("wrong package price")).length).toBeGreaterThanOrEqual(4);
    expect(mutJsonlErrs.some((e) => e.includes("bare TWD"))).toBe(true);
    expect(auditTextIsolationAndBanned("客服 https://line.me/R/oaMessage/%40454foyks/", "mut-okf-pct").length).toBeGreaterThan(0);
  }, 60_000);
});
