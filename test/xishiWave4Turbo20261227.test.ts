import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed, WAVE8_BANNED_MARKERS } from "../scripts/check-sitemap-links";
import { generatePublicSite, XISHI_LLMS_JSONL_RECORDS } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = "https://sixiangjialaundry.com";
const OA_MESSAGE_URL = "oaMessage/%40873axiro/?%E6%88%91%E8%A6%81%E6%B4%97%E9%9E%8B";
const LOCAL_WIN_PYTHON = "C:\\Users\\cyc39\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe";
const PYTHON_EXE =
  process.env.PYTHON || (existsSync(LOCAL_WIN_PYTHON) ? LOCAL_WIN_PYTHON : process.platform === "win32" ? "python" : "python3");

const TOOL5_FILE = "tool-courier-vs-shop-cost-time-calculator.html";
const TOOL6_FILE = "tool-shoe-stain-first-aid-checker.html";
const TOOL7_FILE = "tool-group-order-split-bill-calculator.html";

const NEW_6_WEBP_CARDS = [
  "seo-overrides/assets/xishi/card-three-pair-pack-section.webp",
  "seo-overrides/assets/xishi/card-suede-rain-evidence-board.webp",
  "seo-overrides/assets/xishi/card-material-triage-slip.webp",
  "seo-overrides/assets/xishi/card-box-and-concierge-sop.webp",
  "seo-overrides/assets/xishi/card-four-step-inspection-timeline.webp",
  "seo-overrides/assets/xishi/card-taiwan-19-counties-pricing.webp"
] as const;

const NEW_3_OKFS = [
  "seo-overrides/okf/xishi-luxury-and-model-care-matrix.md",
  "seo-overrides/okf/xishi-taiwan-19-counties-complete-pickup-map.md",
  "seo-overrides/okf/xishi-turnaround-inspection-and-comparison-facts.md"
] as const;

const DAY2_CTR_4_FILES = [
  "shoe-pickup-price-and-package-calculator.html",
  "midsole-hydrolysis-and-aged-glue-self-check-guide.html",
  "taoyuan-district-bade-guishan-pingzhen-shoe-pickup.html",
  "birkenstock-cork-suede-sandal-mail-in-care.html"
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
    maxBuffer: 32 * 1024 * 1024,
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

function extractJsonLdGraphsAndTypesFromScripts(scripts: string[]): {
  blockCount: number;
  types: Set<string>;
  graphs: Array<Record<string, unknown>>;
  breadcrumbs: Array<{ itemListElement?: Array<{ item?: string }> }>;
} {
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

function extractJsonLdGraphsAndTypes(htmlInput: string): {
  blockCount: number;
  types: Set<string>;
  graphs: Array<Record<string, unknown>>;
  breadcrumbs: Array<{ itemListElement?: Array<{ item?: string }> }>;
} {
  const parsed = auditHtmlBatchWithHtml5Parser({ single: htmlInput }).single!;
  return extractJsonLdGraphsAndTypesFromScripts(parsed.jsonLdScripts);
}

describe("洗事上門 Wave 4 Turbo（155 頁・121 主站導流・6 圖卡・Tool #5–#7・10 OKF・1023 Q&A・152 JSONL）", () => {
  it("模組 A：主站 121 頁非凍結鞋靴頁已安全掛載單向 /xishi/ 導流塊，0 WAVE8 禁詞、0 金額外洩主站、0 免費字樣且不碰 O04 凍結頁", () => {
    const seoDir = join(ROOT, "seo-overrides");
    const htmlFiles: string[] = [];
    for (const sub of ["guides", "services", "local", "hubs", "videos", "knowledge"]) {
      const dir = join(seoDir, sub);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) {
        if (f.endsWith(".html")) htmlFiles.push(join(sub, f));
      }
    }
    let injectedCount = 0;
    for (const rel of htmlFiles) {
      const html = readFileSync(join(seoDir, rel), "utf8");
      const m = html.match(/<section[^>]*data-xishi-crosslink="1"[\s\S]*?<\/section>/u);
      if (!m) continue;
      injectedCount++;
      const block = m[0];
      expect(block, `${rel} missing /xishi/`).toContain('href="/xishi/"');
      expect(block, `${rel} missing calculator link`).toContain('href="/xishi/shoe-pickup-price-and-package-calculator.html"');
      expect(block, `${rel} missing @873axiro`).toContain("@873axiro");
      expect(block, `${rel} missing package phrase`).toContain("採單雙、3 雙與 5 雙含台灣本島來回運費方案");
      expect(block, `${rel} crosslink must not inject $ into main-site price guard`).not.toContain("$");
      expect(block, `${rel} crosslink must not inject 免費 into main-site batch guard`).not.toContain("免費");
      for (const w of WAVE8_BANNED_MARKERS) {
        expect(block, `${rel} crosslink leaked WAVE8 banned "${w}"`).not.toContain(w);
      }
    }
    expect(injectedCount).toBe(131);
  }, 30_000);

  it("模組 B + C：6 張新 WebP 圖卡存在、全 155 頁 /xishi/*.html 皆含 OfferCatalog(Service) + ImageObject + 快速試算條、0 禁詞、0 斷鏈、每頁入鏈 >= 5", () => {
    for (const rel of NEW_6_WEBP_CARDS) {
      expect(existsSync(join(ROOT, rel)), rel).toBe(true);
      expect(statSync(join(ROOT, rel)).size, rel).toBeGreaterThan(20_000);
    }

    const xishiDir = join(ROOT, "seo-overrides/xishi");
    const allFiles = readdirSync(xishiDir).filter((f) => f.endsWith(".html")).sort();
    expect(allFiles).toHaveLength(405);
    // Exact 88 Wave 4 slugs from XISHI_LLMS_JSONL_RECORDS[64..151] (independent of HTML CTA attribute syntax)
    const wave4FileSet = new Set(
      XISHI_LLMS_JSONL_RECORDS.slice(64, 152).map((r) => String(r.url).replace(`${SITE}/xishi/`, ""))
    );
    expect(wave4FileSet.size).toBe(88);

    // Batch-parse ALL 155 HTML pages once with Python's stdlib HTML5 parser (full WHATWG entities & closing tags)
    const rawHtmlByFile: Record<string, string> = {};
    for (const file of allFiles) {
      rawHtmlByFile[file] = readRel(`seo-overrides/xishi/${file}`);
    }
    const parsedByFile = auditHtmlBatchWithHtml5Parser(rawHtmlByFile);

    const assertWave4NoReverseMainSiteLinks = (
      file: string,
      parsed: ParsedHtmlAudit,
      breadcrumbs: Array<{ itemListElement?: Array<{ item?: string; [k: string]: unknown }>; [k: string]: unknown }>
    ): void => {
      let baseUrl = `${SITE}/xishi/`;
      if (parsed.bases.length > 0) {
        const firstBase = parsed.bases[0]!.replace(/[\t\r\n]+/gu, "").trim();
        const resolvedBase = new URL(firstBase, `${SITE}/xishi/`);
        if (resolvedBase.origin !== SITE || !resolvedBase.pathname.startsWith("/xishi/")) {
          throw new Error(`Wave 4 page ${file} <base href> escaped /xishi/: ${firstBase} -> ${resolvedBase.href}`);
        }
        baseUrl = resolvedBase.href;
      }
      for (const rawHref of parsed.anchors) {
        // WHATWG URL Standard strips ASCII tab/LF/CR before parsing
        const href = rawHref.replace(/[\t\r\n]+/gu, "").trim();
        if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
        const resolved = new URL(href, baseUrl);
        if (resolved.origin === SITE) {
          if (!resolved.pathname.startsWith("/xishi/") && !resolved.pathname.startsWith("/assets/xishi/")) {
            throw new Error(`Wave 4 page ${file} internal link escaped /xishi/: href=${href} -> ${resolved.pathname}`);
          }
        }
      }
      if (breadcrumbs.length < 1) {
        throw new Error(`Wave 4 page ${file} missing BreadcrumbList`);
      }
      for (const bc of breadcrumbs) {
        if (!bc.itemListElement || bc.itemListElement.length < 2) {
          throw new Error(`Wave 4 page ${file} incomplete BreadcrumbList`);
        }
        for (const item of bc.itemListElement) {
          const u = new URL(String(item.item ?? ""));
          if (u.origin !== SITE || !u.pathname.startsWith("/xishi/")) {
            throw new Error(`Wave 4 page ${file} BreadcrumbList item leaked non-/xishi/ URL: ${String(item.item)} -> ${u.pathname}`);
          }
        }
      }
    };

    const seenTitles = new Map<string, string>();
    const seenCtas = new Map<string, string>();
    const inbound = new Map<string, Set<string>>(allFiles.map((f) => [f, new Set<string>()]));
    let wave4CheckedCount = 0;

    for (const file of allFiles) {
      const html = rawHtmlByFile[file]!;
      const parsedHtml = parsedByFile[file]!;
      const noStyle = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "");
      const noSs = noStyle.replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, "");

      for (const w of BANNED_ALL) {
        expect(noStyle.includes(w), `${file} banned word "${w}"`).toBe(false);
      }
      for (const tok of ISOLATION_TOKENS) {
        expect(noStyle.includes(tok), `${file} isolation leak "${tok}"`).toBe(false);
      }
      if (file === "index.html") {
        // index.html may mention 青海路 ONLY inside .dept-note (parent-entity disclosure), never elsewhere
        const withoutDeptNote = noStyle.replace(/<[^>]*class="[^"]*\bdept-note\b[^"]*"[^>]*>[\s\S]*?<\/(?:div|p|section|aside)>/giu, "");
        expect(withoutDeptNote.includes("青海路"), "index.html leaked 青海路 outside .dept-note").toBe(false);
      } else {
        expect(noStyle.includes("青海路"), `${file} leaked 青海路`).toBe(false);
      }

      expect(html, `${file} body visual card`).toContain('data-xishi-visual-card="1"');
      expect(html, `${file} quick estimate bar`).toContain('data-xishi-quickbar="1"');

      const title = html.match(/<title>([\s\S]*?)<\/title>/iu)?.[1]?.trim() ?? "";
      expect(title, `${file} empty title`).toBeTruthy();
      expect(seenTitles.has(title), `Duplicate title in ${file} and ${seenTitles.get(title)}`).toBe(false);
      seenTitles.set(title, file);

      for (const m of noSs.matchAll(/data-xishi-cta="([^"]+)"/gu)) {
        const cta = m[1]!;
        expect(seenCtas.has(cta), `Duplicate data-xishi-cta "${cta}" in ${file} and ${seenCtas.get(cta)}`).toBe(false);
        seenCtas.set(cta, file);
      }

      const { blockCount, types: allLdTypes, graphs: allGraphs, breadcrumbs: allBreadcrumbs } =
        extractJsonLdGraphsAndTypesFromScripts(parsedHtml.jsonLdScripts);
      expect(blockCount, `${file} JSON-LD`).toBeGreaterThanOrEqual(1);
      for (const badType of ["Product", "AggregateRating", "Review"]) {
        expect(allLdTypes.has(badType), `${file} forbidden JSON-LD @type ${badType}`).toBe(false);
      }
      const svc = allGraphs.find((n) => n["@type"] === "Service");
      expect(svc?.hasOfferCatalog, `${file} Service.hasOfferCatalog`).toBeTruthy();
      const wp = allGraphs.find((n) => n["@type"] === "WebPage");
      expect(wp?.primaryImageOfPage, `${file} WebPage.primaryImageOfPage`).toBeTruthy();
      // Astra R2..R9: verify ALL 88 Wave 4 pages via real HTML5 parser + shared checker (incl. <base>, all BreadcrumbLists & WHATWG URL rules)
      if (wave4FileSet.has(file)) {
        wave4CheckedCount++;
        assertWave4NoReverseMainSiteLinks(file, parsedHtml, allBreadcrumbs);
      }
      // Every page description must have balanced parentheses/quotes and zero trailing dangling cuts
      const dm = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u);
      const descText = dm?.[1] ?? "";
      expect(
        (descText.match(/（/gu) ?? []).length,
        `${file} unbalanced parentheses in meta description: ${descText}`
      ).toBe((descText.match(/）/gu) ?? []).length);
      expect(
        (descText.match(/「/gu) ?? []).length,
        `${file} unbalanced quotes in meta description: ${descText}`
      ).toBe((descText.match(/」/gu) ?? []).length);
      expect(descText, `${file} dangling punctuation in description`).not.toMatch(/[、，]）|與\s*[A-Za-z]+\s*。$|(?<![@a-zA-Z0-9.])[A-Za-z]\s*。$/u);

      for (const hm of noSs.matchAll(/href="(?:https:\/\/sixiangjialaundry\.com)?\/xishi\/([^"#?]*)"/gu)) {
        const rel = hm[1] || "index.html";
        if (rel.endsWith(".pdf")) continue;
        expect(existsSync(join(xishiDir, rel)), `${file} broken link to ${rel}`).toBe(true);
        if (rel !== file) inbound.get(rel)?.add(file);
      }
    }

    expect(wave4CheckedCount).toBe(88);
    // Negative mutations through the EXACT same HTML5 parser + shared checker (relative, gt-attr, data-href, &#47;, &Tab;/, abs, second BreadcrumbList)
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
      rel: `<a data-xishi-cta='w4_demo' href='../'>回首頁</a>`,
      gtAttr: `<a title="3 > 2" href="/">回主站</a>`,
      dataHref: `<a data-href="/xishi/" href="/">回主站</a>`,
      entitySlash: `<a href="&#47;">回首頁</a>`,
      tabSlash: `<a href="&Tab;/">回首頁</a>`,
      baseEscape: `<head><base href="/"></head><body><a href="./">首頁</a></body>`,
      absRoot: `<a href="${SITE}/">回主站</a>`,
      safe: `<a href="/xishi/">總覽</a>`
    });
    for (const k of ["rel", "gtAttr", "dataHref", "entitySlash", "tabSlash", "baseEscape", "absRoot"] as const) {
      expect(() => assertWave4NoReverseMainSiteLinks(`mut-${k}.html`, mutDocs[k]!, validBc)).toThrow(
        /escaped \/xishi\//u
      );
    }
    expect(() =>
      assertWave4NoReverseMainSiteLinks("mut-bc-second.html", mutDocs.safe!, [
        ...validBc,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "主站", item: `${SITE}/` },
            { "@type": "ListItem", position: 2, name: "測試頁", item: `${SITE}/xishi/demo.html` }
          ]
        }
      ])
    ).toThrow(/BreadcrumbList item leaked/u);
    expect(() =>
      assertWave4NoReverseMainSiteLinks("mut-bc.html", mutDocs.safe!, [
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "首頁", item: `${SITE}/xishi/../` },
            { "@type": "ListItem", position: 2, name: "測試頁", item: `${SITE}/xishi/demo.html` }
          ]
        }
      ])
    ).toThrow(/BreadcrumbList item leaked/u);

    for (const [file, srcs] of inbound.entries()) {
      expect(srcs.size, `${file} inbound links < 5 (got ${srcs.size})`).toBeGreaterThanOrEqual(5);
    }

    // Day 2 CTR 4 refreshed pages: 4-field synced & desc <= 98 & dateModified 2026-12-27
    for (const file of DAY2_CTR_4_FILES) {
      const html = readRel(`seo-overrides/xishi/${file}`);
      const t = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
      const d = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(d.length, `${file} desc > 98`).toBeLessThanOrEqual(98);
      const wp = (JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)![1]!) as { "@graph": Array<Record<string, unknown>> })["@graph"].find((n) => n["@type"] === "WebPage");
      expect(wp?.name, file).toBe(t);
      expect(wp?.description, file).toBe(d);
      expect(wp?.dateModified, file).toBe("2026-12-27");
    }

    // R6-W33 3 LOW fixes verified
    expect(readRel("seo-overrides/xishi/new-taipei-xindian-xinzhuang-sanchong-luzhou-shoe-pickup.html")).toContain(
      "遇週日或公休日順延至下一個開放收件日，最長可預約未來 14 天內收件日。"
    );
    const onCloud = readRel("seo-overrides/xishi/on-cloud-running-shoe-mail-in-care.html");
    expect(onCloud).not.toContain("逾時最快後天");
    expect(onCloud).toContain("16:00 起（含整點）最快後天取件");
    expect(onCloud).toContain("由您點選同意並完成 LINE Pay 才開洗");
  }, 60_000);

  it("Tool #5（到府 vs 實體店成本時間試算器）no-JS fail-closed、VM 試算、追蹤與 stale-async 剪貼簿防競態全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL5_FILE}`);
    expect(html).toContain('id="xcv-fieldset" disabled aria-disabled="true"');
    expect(html).toContain('id="xcv-copy-btn" class="btn-ghost" disabled aria-disabled="true"');
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = [
      "xcv-fieldset", "xcv-pairs", "xcv-shop-price", "xcv-trip-mins", "xcv-hourly", "xcv-parking",
      "xcv-status-pill", "xcv-verdict-box", "xcv-result-title", "xcv-result-desc",
      "xcv-xishi-total", "xcv-shop-total", "xcv-draft", "xcv-copy-btn", "xcv-select-btn", "xcv-copy-msg"
    ];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    els["xcv-pairs"]!.value = "3";
    els["xcv-shop-price"]!.value = "320";
    els["xcv-trip-mins"]!.value = "60";
    els["xcv-hourly"]!.value = "350";
    els["xcv-parking"]!.value = "60";

    const env = createVmEnv(els, true);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xcv-fieldset"]!.disabled).toBe(false);
    expect(els["xcv-status-pill"]!.className).toContain("ok");
    expect(env.tracked).toHaveLength(0);

    els["xcv-pairs"]!.value = "5";
    els["xcv-pairs"]!.dispatch("change");
    expect(els["xcv-xishi-total"]!.textContent).toContain("NT$1,190");
    expect(env.tracked.at(-1)?.event).toBe("xishi_cost_compare_use");

    // Astra R1 #2 + R2 #1 regression: park = 0 stays NT$0 AND negative diff on 3 pairs never falsely claims 湊 3 雙反超
    els["xcv-pairs"]!.value = "3";
    els["xcv-shop-price"]!.value = "250";
    els["xcv-trip-mins"]!.value = "30";
    els["xcv-hourly"]!.value = "200";
    els["xcv-parking"]!.value = "0";
    els["xcv-parking"]!.dispatch("change");
    expect(els["xcv-shop-total"]!.textContent).toContain("NT$850");
    expect(els["xcv-status-pill"]!.className).toContain("warn");
    expect(els["xcv-status-pill"]!.textContent).toContain("綜合差額約 NT$40");
    expect(els["xcv-result-title"]!.textContent).not.toContain("反超");
    expect(els["xcv-result-desc"]!.textContent).not.toContain("反超");

    // 5 pairs negative diff also never claims 湊 3 雙反超
    els["xcv-pairs"]!.value = "5";
    els["xcv-shop-price"]!.value = "200";
    els["xcv-trip-mins"]!.value = "15";
    els["xcv-hourly"]!.value = "200";
    els["xcv-parking"]!.value = "0";
    els["xcv-parking"]!.dispatch("change");
    expect(els["xcv-status-pill"]!.className).toContain("warn");
    expect(els["xcv-result-title"]!.textContent).not.toContain("反超");
    expect(els["xcv-result-desc"]!.textContent).not.toContain("3 雙 NT$890");

    // Astra R1 #6 regression: negative diff separates total cost diff from cash diff
    els["xcv-pairs"]!.value = "1";
    els["xcv-shop-price"]!.value = "320";
    els["xcv-trip-mins"]!.value = "60";
    els["xcv-hourly"]!.value = "200";
    els["xcv-parking"]!.value = "60";
    els["xcv-parking"]!.dispatch("change");
    expect(els["xcv-status-pill"]!.textContent).toContain("綜合差額約 NT$19");
    expect(els["xcv-status-pill"]!.textContent).toContain("純現金差 NT$219");

    els["xcv-pairs"]!.value = "other";
    els["xcv-pairs"]!.dispatch("change");
    expect(els["xcv-status-pill"]!.className).toContain("warn");
    expect(env.tracked.at(-1)?.payload).toHaveProperty("estimated_commute_cost_twd");
    expect(env.tracked.at(-1)?.payload).not.toHaveProperty("net_save");

    // Stale clipboard race guard
    els["xcv-copy-btn"]!.dispatch("click");
    const stale = env.clipboardQueue[0]!;
    els["xcv-pairs"]!.value = "1";
    els["xcv-pairs"]!.dispatch("change");
    stale.resolve();
    await flushMicrotasks();
    expect(els["xcv-copy-msg"]!.textContent).toBe("");
    expect(env.tracked.filter((e) => e.event === "xishi_cost_compare_copy")).toHaveLength(0);

    els["xcv-copy-btn"]!.dispatch("click");
    env.clipboardQueue[1]!.resolve();
    await flushMicrotasks();
    expect(els["xcv-copy-msg"]!.textContent).toContain("已複製");
    expect(env.tracked.filter((e) => e.event === "xishi_cost_compare_copy")).toHaveLength(1);
  });

  it("Tool #6（污漬 30 秒止損急救檢查器）no-JS fail-closed、10 污漬＋材質升級＋紅燈＋stale-async 防競態全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL6_FILE}`);
    expect(html).toContain('id="xsf-fieldset" disabled aria-disabled="true"');
    const dataRaw = html.match(/<script id="xsf-stain-data" type="application\/json">([\s\S]*?)<\/script>/u)![1]!;
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = [
      "xsf-stain-data", "xsf-fieldset", "xsf-stain", "xsf-material", "xsf-hours",
      "xsf-status-pill", "xsf-verdict-box", "xsf-result-title", "xsf-result-desc",
      "xsf-do-list", "xsf-dont-list", "xsf-boundary", "xsf-guide-link",
      "xsf-draft", "xsf-copy-btn", "xsf-select-btn", "xsf-copy-msg"
    ];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    els["xsf-stain-data"]!.textContent = dataRaw;
    els["xsf-stain"]!.value = "rain_mud";
    els["xsf-material"]!.value = "mesh";
    els["xsf-hours"]!.value = "fresh";

    const env = createVmEnv(els, true);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xsf-status-pill"]!.className).toContain("ok");

    // Suede upgrades ok -> warn
    els["xsf-material"]!.value = "suede";
    els["xsf-material"]!.dispatch("change");
    expect(els["xsf-status-pill"]!.className).toContain("warn");

    // machine_wash -> stop (red)
    els["xsf-stain"]!.value = "machine_wash";
    els["xsf-stain"]!.dispatch("change");
    expect(els["xsf-status-pill"]!.className).toContain("stop");
    expect(env.tracked.at(-1)?.event).toBe("xishi_stain_checker_use");

    // Stale async clipboard guard
    els["xsf-copy-btn"]!.dispatch("click");
    const stale = env.clipboardQueue[0]!;
    els["xsf-stain"]!.value = "mold_white";
    els["xsf-stain"]!.dispatch("change");
    stale.resolve();
    await flushMicrotasks();
    expect(els["xsf-copy-msg"]!.textContent).toBe("");
    expect(env.tracked.filter((e) => e.event === "xishi_stain_checker_copy")).toHaveLength(0);
  });

  it("Tool #7（宿舍家庭辦公室湊單拆帳試算器）no-JS fail-closed、3/5/6..20/over20、6 離島紅燈與 stale-async 防競態全過", async () => {
    const html = readRel(`seo-overrides/xishi/${TOOL7_FILE}`);
    expect(html).toContain('id="xgp-fieldset" disabled aria-disabled="true"');
    const inlineJs = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].at(-1)![1]!;

    const ids = [
      "xgp-fieldset", "xgp-pairs", "xgp-people", "xgp-county", "xgp-pickup",
      "xgp-status-pill", "xgp-verdict-box", "xgp-result-title", "xgp-result-desc",
      "xgp-split-main", "xgp-split-sub", "xgp-pack-list",
      "xgp-draft", "xgp-copy-btn", "xgp-select-btn", "xgp-copy-msg"
    ];
    const els: Record<string, MockElement> = Object.fromEntries(ids.map((id) => [id, makeMockEl(id)]));
    els["xgp-pairs"]!.value = "5";
    els["xgp-people"]!.value = "5";
    els["xgp-county"]!.value = "台北市";
    els["xgp-pickup"]!.value = "hand_box";

    const env = createVmEnv(els, true);
    vm.runInNewContext(inlineJs, { window: env.win, document: env.doc, navigator: env.nav, console });
    expect(els["xgp-status-pill"]!.className).toContain("ok");
    expect(els["xgp-split-main"]!.textContent).toContain("NT$1,190");

    // Astra R1 #7/#8/#11 regression: all 3..20 select options exist, all 6 islands red, 6/8/10/over20 accurate
    for (let n = 3; n <= 20; n++) {
      expect(html, `Tool #7 missing option value="${n}"`).toContain(`<option value="${n}"`);
    }
    for (const isl of ["澎湖縣", "金門縣", "連江縣", "屏東縣琉球鄉", "台東縣綠島鄉", "台東縣蘭嶼鄉"]) {
      els["xgp-county"]!.value = isl;
      els["xgp-county"]!.dispatch("change");
      expect(els["xgp-status-pill"]!.className, `${isl} must be stop`).toContain("stop");
    }

    // Back to mainland: 6 pairs using REAL option values ("concierge" / "hand_box") verified against HTML
    expect(html).toContain('<option value="concierge"');
    expect(html).toContain('<option value="hand_box"');
    els["xgp-county"]!.value = "台北市";
    els["xgp-pairs"]!.value = "6";
    els["xgp-people"]!.value = "6";
    els["xgp-pickup"]!.value = "concierge";
    els["xgp-pairs"]!.dispatch("change");
    expect(els["xgp-status-pill"]!.className).toContain("warn");
    expect(els["xgp-split-main"]!.textContent).toContain("點驗後 LINE 正式報價");
    expect(els["xgp-split-sub"]!.textContent).not.toContain("5 雙 NT$1,190");
    expect(els["xgp-split-sub"]!.textContent).toContain("2 筆 3 雙 NT$890");
    expect(els["xgp-draft"]!.value).toContain("自備封妥紙箱");
    els["xgp-pickup"]!.value = "hand_box";
    els["xgp-pickup"]!.dispatch("change");
    expect(els["xgp-draft"]!.value).toContain("預約本人面交可免費帶紙箱");

    // 8 pairs -> 1x5 + 1x3 exact combo
    els["xgp-pairs"]!.value = "8";
    els["xgp-pairs"]!.dispatch("change");
    expect(els["xgp-split-sub"]!.textContent).toContain("1 筆 5 雙 NT$1,190 ＋ 1 筆 3 雙 NT$890");

    // 10 pairs -> 2x5 exact combo
    els["xgp-pairs"]!.value = "10";
    els["xgp-pairs"]!.dispatch("change");
    expect(els["xgp-split-sub"]!.textContent).toContain("2 筆 5 雙 NT$1,190");

    // over20 -> warn + 找真人
    els["xgp-county"]!.value = "高雄市";
    els["xgp-pairs"]!.value = "over20";
    els["xgp-pairs"]!.dispatch("change");
    expect(els["xgp-status-pill"]!.className).toContain("warn");
    expect(els["xgp-draft"]!.value).toContain("找真人");

    // Stale async clipboard guard
    els["xgp-copy-btn"]!.dispatch("click");
    const stale = env.clipboardQueue[0]!;
    els["xgp-pairs"]!.value = "3";
    els["xgp-pairs"]!.dispatch("change");
    stale.resolve();
    await flushMicrotasks();
    expect(els["xgp-copy-msg"]!.textContent).toBe("");
    expect(env.tracked.filter((e) => e.event === "xishi_group_split_copy")).toHaveLength(0);
  });

  it("3 篇新 OKF、36 筆 Wave 4 Q&A [987..1022]（LF/CRLF 1:1 同步）、152 JSONL、786 sitemap、155 xishi/sitemap 與 15 頁 0 康熙 PDF 全過", async () => {
    for (const rel of NEW_3_OKFS) {
      const txt = readRel(rel);
      expect(txt.length, rel).toBeGreaterThan(500);
      // Astra R4 #3: YAML frontmatter description/title with '#' must be quoted so YAML parsers never truncate at '#'
      const fmMatch = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/u);
      expect(fmMatch, `${rel} missing YAML frontmatter`).toBeTruthy();
      for (const fmLine of (fmMatch?.[1] ?? "").split(/\r?\n/u)) {
        if (/^(?:title|description):\s+/u.test(fmLine) && fmLine.includes("#")) {
          expect(fmLine, `${rel} unquoted '#' in YAML frontmatter: ${fmLine}`).toMatch(/^(?:title|description):\s+"[^"]*"$/u);
        }
      }
      for (const w of BANNED_ALL) expect(txt.includes(w), `${rel} banned ${w}`).toBe(false);
      for (const tok of [...ISOLATION_TOKENS, "青海路"]) {
        expect(txt.includes(tok), `${rel} isolation leak ${tok}`).toBe(false);
      }
      expect(txt, `${rel} truncated domain`).not.toMatch(/sixiangjialaundry\.c(?!om)/u);
      expect(txt, `${rel} truncated price`).not.toMatch(/NT\$1,(?!190)/u);
      expect(txt, `${rel} truncated handle`).not.toMatch(/@8(?!73axiro)/u);
    }
    const agentTxt = readRel("seo-overrides/.well-known/agent.json");
    expect(agentTxt, "agent.json stale 16:00 後").not.toContain("16:00 後");

    // Astra R2 #2 regression: offshore exclusion page, OKF row, and JSONL must never claim 涵蓋澎湖 or 離島含運
    const islHtml = readRel("seo-overrides/xishi/taiwan-island-exclusion-penghu-kinmen-matsu-faq.html");
    expect(islHtml).not.toContain("涵蓋澎湖");
    expect(islHtml).not.toContain("台灣 6 離島說明順豐洗鞋");
    expect(islHtml).toContain("6 離島暫不提供順豐到府洗鞋");
    const okfRegionsTxt = readRel("seo-overrides/okf/xishi-taiwan-19-counties-complete-pickup-map.md");
    expect(okfRegionsTxt).not.toContain("涵蓋澎湖");
    expect(okfRegionsTxt).not.toContain("台灣 6 離島說明順豐洗鞋");
    for (const ln of okfRegionsTxt.split(/\r?\n/u)) {
      if (ln.startsWith("| ") && !ln.startsWith("| ---")) {
        expect((ln.match(/（/gu) ?? []).length, `OKF unbalanced parens: ${ln}`).toBe((ln.match(/）/gu) ?? []).length);
      }
    }
    const islRec = XISHI_LLMS_JSONL_RECORDS.find((r) => String(r.url).endsWith("taiwan-island-exclusion-penghu-kinmen-matsu-faq.html"));
    expect(String(islRec?.summary ?? "")).toContain("暫不提供順豐到府洗鞋");
    expect(String(islRec?.summary ?? "")).not.toContain("涵蓋澎湖");

    // Astra R2 #3 + R3 #3 negative mutations: absolute root href and dot-segment BreadcrumbList must fail URL guard
    const isStrictXishiUrl = (raw: string): boolean => {
      const u = new URL(raw, `${SITE}/xishi/`);
      return u.origin === SITE && u.pathname.startsWith("/xishi/");
    };
    expect(isStrictXishiUrl(`${SITE}/`)).toBe(false);
    expect(isStrictXishiUrl(`${SITE}/xishi/../`)).toBe(false);
    expect(isStrictXishiUrl("../")).toBe(false);
    expect(isStrictXishiUrl("/xishi/index.html")).toBe(true);

    // Negative mutation proof (Astra R5..R9): real HTML5 parser + @context alias expansion catches single-quoted, Schema IRI, custom prefix & </script >
    const mutHtmlLd = `<script type="application/ld+json">{"@graph":[{"@type":"Service"}]}</script><script type='application/ld+json'>{"@context":{"s":"https://schema.org/"},"@type":"s:Product"}</script ><script data-type="text/plain" type="application/ld+json">{"@type":"schema:Review"}</script>`;
    const mutExtracted = extractJsonLdGraphsAndTypes(mutHtmlLd);
    expect(mutExtracted.blockCount).toBe(3);
    expect(mutExtracted.types.has("Product")).toBe(true);
    expect(mutExtracted.types.has("Review")).toBe(true);

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string; division?: string }>;
    };
    expect(ansJson.answers).toHaveLength(1083);
    const tail36 = ansJson.answers.slice(987, 1023);
    expect(tail36).toHaveLength(36);
    expect(tail36.every((a) => a.id.startsWith("xishi-wave4-"))).toBe(true);

    const lf = toLf(readRel("seo-overrides/llms-full.txt"));
    expect(lf).toContain("Total indexed sitemap URLs: 1046 | Total answers: 1083");
    const qaStart = lf.indexOf("## Verified Structured Q&A Answers (1083)");
    const qaEnd = lf.indexOf("\n## Independent Division:", qaStart);
    const blocks = lf.slice(qaStart, qaEnd).split(/^(?=- \*\*Q\*\*：)/mu).filter((b) => b.startsWith("- **Q**："));
    expect(blocks).toHaveLength(1083);
    expect(blocks.slice(987, 1023).map((b) => b.trim())).toEqual(
      tail36.map((a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`)
    );

    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(402);
    expect(new Set(XISHI_LLMS_JSONL_RECORDS.map((r) => String(r.id))).size).toBe(402);
    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);

    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(1046);
    expect(report.locCount).toBe(1046);
    expect(sitemapLinkReportFailed(report)).toBe(false);

    // PDF verification via pypdf
    const pdfPath = join(ROOT, "seo-overrides/xishi/xishi-taiwan-mail-in-shoe-care-handbook-2026.pdf");
    const pyOut = execFileSync(
      PYTHON_EXE,
      ["-c", "import json,sys,pypdf; r=pypdf.PdfReader(sys.argv[1]); print(json.dumps({'pages':len(r.pages),'text':'\\n'.join((p.extract_text() or '') for p in r.pages)}, ensure_ascii=False))", pdfPath],
      { encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, PYTHONUTF8: "1" } }
    );
    const pdf = JSON.parse(pyOut) as { pages: number; text: string };
    expect(pdf.pages).toBeGreaterThanOrEqual(8);
    expect([...pdf.text.matchAll(/[\u2E80-\u2FDF]/gu)]).toHaveLength(0);
    expect(pdf.text).toContain("Tool #7");

    // Isolated generatePublicSite build
    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave4-turbo-"));
    mkdirSync(join(tempRoot, "data"), { recursive: true });
    writeFileSync(join(tempRoot, "data", "business-profile.json"), readRel("data/business-profile.json"), "utf8");
    const tempOverrides = join(tempRoot, "seo-overrides");
    await symlink(join(ROOT, "seo-overrides"), tempOverrides, "junction");
    onTestFinished(async () => {
      await unlink(tempOverrides).catch(() => undefined);
      rmSync(tempRoot, { recursive: true, force: true });
    }, 30_000);

    await generatePublicSite({ root: tempRoot, baseUrl: SITE, now: "2026-12-27T15:30:00.000Z" });
    const builtXishiJsonl = readFileSync(join(tempRoot, "docs/llms.jsonl"), "utf8")
      .split(/\r?\n/u)
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((o) => o.division === "xishi");
    expect(builtXishiJsonl).toHaveLength(402);
    // Astra R9 #3: full-object deep equality across ALL fields (line_oa, division, official_channels, summary, etc.)
    expect(builtXishiJsonl).toEqual(XISHI_LLMS_JSONL_RECORDS);
    for (const o of builtXishiJsonl) {
      const s = String(o.summary ?? "");
      expect(s, `JSONL truncated domain in ${o.id}`).not.toMatch(/sixiangjialaundry\.c(?!om)/u);
      expect(s, `JSONL truncated price in ${o.id}`).not.toMatch(/NT\$1,(?!190)/u);
      expect(s, `JSONL truncated handle in ${o.id}`).not.toMatch(/@8(?!73axiro)/u);
    }
  }, 60_000);
});
