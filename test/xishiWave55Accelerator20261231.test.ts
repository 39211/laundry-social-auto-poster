import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { checkSitemapLinks, EXPECTED_LOC_COUNT, sitemapLinkReportFailed, WAVE8_BANNED_MARKERS } from "../scripts/check-sitemap-links";
import { generatePublicSite, XISHI_LLMS_JSONL_RECORDS } from "../src/generatePublicSite";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = "https://sixiangjialaundry.com";
const TODAY = "2026-12-31";
const LOCAL_WIN_PYTHON = process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, "Python", "pythoncore-3.14-64", "python.exe")
  : "";
const PYTHON_EXE =
  process.env.PYTHON ||
  (LOCAL_WIN_PYTHON && existsSync(LOCAL_WIN_PYTHON) ? LOCAL_WIN_PYTHON : process.platform === "win32" ? "python" : "python3");

const NEW_W55_OKF = "seo-overrides/okf/xishi-taiwan-2026-recommendations-and-channel-comparisons.md";

const CTR_22_FILES = [
  "no-box-packaging-and-sf-pickup-guide.html",
  "midsole-hydrolysis-and-aged-glue-self-check-guide.html",
  "taoyuan-shoe-pickup.html",
  "taoyuan-zhongli-qingpu-hsr-shoe-pickup.html",
  "nike-air-force-1-dunk-leather-mail-in-care.html",
  "tainan-shoe-pickup.html",
  "dr-martens-leather-boot-mail-in-care.html",
  "converse-1970s-canvas-foxing-mail-in-care.html",
  "tainan-stsp-shanhua-xinshi-shoe-pickup.html",
  "taoyuan-district-bade-guishan-pingzhen-shoe-pickup.html",
  "ugg-sheepskin-snow-boot-mail-in-care.html",
  "birkenstock-cork-suede-sandal-mail-in-care.html",
  "new-balance-2002r-990-suede-mesh-mail-in-care.html",
  "shoe-pickup-price-and-package-calculator.html",
  "jeans-indigo-dye-transfer-on-suede-sneakers-mail-in.html",
  "hsinchu-zhubei-concierge-shoe-pickup.html",
  "hsinchu-zhubei-hsr-science-park-shoe-pickup.html",
  "keelung-yilan-rainy-shoe-pickup.html",
  "central-south-changhua-chiayi-shoe-pickup.html",
  "adidas-samba-gazelle-spezial-suede-mail-in-care.html",
  "miaoli-pingtung-hualien-taitung-shoe-pickup.html",
  "shoe-yellowing-and-sole-oxidation-limit.html"
] as const;

const O04_FROZEN_GUIDES = new Set([
  "guides/sticky-bag-lining.html",
  "guides/suede-bag-care.html",
  "guides/washing-machine-shoe-risk.html",
  "guides/lambskin-bag-care.html",
  "guides/leather-belt-care.html",
  "guides/shoe-drying-heat-risk.html"
]);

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
const BARE_TWD_RE = /(?<!NT\$)(?<!\d)(?:599|890|1190|1,190|238|297)(?!\d)|\d+元/u;
const VALID_PARALLEL_PACKAGE_RE = /1\s*[／/]\s*3\s*[／/]\s*5\s*雙[^。；，,\n$]{0,16}?NT\$\s*599\s*[／/]\s*NT\$\s*890\s*[／/]\s*NT\$\s*(?:1,190|1190)(?!\d)/gu;
const BAD_PARALLEL_PACKAGE_PRICE_RE = /1\s*[／/]\s*3\s*[／/]\s*5\s*雙[^。；，,\n$]{0,16}?NT\$\s*(?!599\s*[／/]\s*NT\$\s*890\s*[／/]\s*NT\$\s*(?:1,190|1190)(?:\D|$))/u;
const BAD_PACKAGE_PRICE_RE = /(?:(?<!\d)1\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$\s*(?!599(?:\D|$))|(?<!\d)3\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$\s*(?!890(?:\D|$))|(?<!\d)5\s*雙\s*(?:(?:固定)?含運(?:方案|價)?\s*)?NT\$\s*(?!(?:1,190|1190)(?:\D|$)))/u;
const BAD_NONFIXED_TIER_RE = /(?<!\d)(?:0|2|4|[6-9]|[1-9]\d+)\s*雙\s*(?:固定含運|含運固定|固定價|均一含運)(?:方案|價)?(?:\s*NT\$\s*[\d,]+)?/u;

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

function collectStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") out.push(node);
  else if (Array.isArray(node)) for (const x of node) collectStrings(x, out);
  else if (node && typeof node === "object") for (const v of Object.values(node as Record<string, unknown>)) collectStrings(v, out);
  return out;
}

function findBadPackagePrice(text: string): string | null {
  const withoutValidParallel = text.replace(VALID_PARALLEL_PACKAGE_RE, " ");
  return (
    withoutValidParallel.match(BAD_PARALLEL_PACKAGE_PRICE_RE)?.[0] ??
    withoutValidParallel.match(BAD_PACKAGE_PRICE_RE)?.[0] ??
    withoutValidParallel.match(BAD_NONFIXED_TIER_RE)?.[0] ??
    null
  );
}

function auditText(text: string, label: string): string[] {
  const errs: string[] = [];
  const decoded = decodePercentSafe(decodeHtmlEntities(text));
  const compact = decoded.replace(/[\t\r\n]+/gu, "");
  for (const w of BANNED_ALL) {
    if (text.includes(w) || decoded.includes(w)) errs.push(`${label}: banned "${w}"`);
  }
  for (const tok of ISOLATION_TOKENS) {
    if (text.includes(tok) || decoded.includes(tok) || compact.includes(tok)) errs.push(`${label}: leak "${tok}"`);
  }
  return errs;
}

function readRel(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function readBuf(rel: string): Buffer {
  return readFileSync(join(ROOT, rel));
}

interface ParsedHtmlAudit {
  anchors: string[];
  bases: string[];
  jsonLdScripts: string[];
  topStripsInMain: Array<{ text: string; hrefs: string[] }>;
}

const PY_HTML_AUDIT = `
import json, re, sys
from html.parser import HTMLParser
INERT_TAGS = {"template", "noscript", "script", "style"}
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
CSS_COMMENT_RE = re.compile(r"/\\*[\\s\\S]*?\\*/")
HIDDEN_STYLE_RE = re.compile(r"(?:^|;)\\s*(?:display\\s*:\\s*none|visibility\\s*:\\s*hidden)\\b", re.I)
class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.anchors, self.bases, self.json_ld, self.top_strips = [], [], [], []
        self._ld, self._buf = False, []
        self._open_stack = []
        self._strip_depth = 0
        self._cur_strip = None
    def _is_inert(self, tag, amap):
        if tag in INERT_TAGS or "hidden" in amap:
            return True
        if amap.get("aria-hidden", "").strip().lower() == "true":
            return True
        cleaned_style = CSS_COMMENT_RE.sub("", amap.get("style", ""))
        return bool(HIDDEN_STYLE_RE.search(cleaned_style))
    def _in_main_visible(self):
        in_main = False
        for tag, inert in self._open_stack:
            if inert:
                return False
            if tag == "main":
                in_main = True
        return in_main
    def _handle_open(self, tag, attrs, self_closing):
        t = tag.lower()
        amap = {}
        for k, v in attrs: amap.setdefault(k.lower(), "" if v is None else v)
        inert_here = self._is_inert(t, amap)
        pushed = False
        if not self_closing and t not in VOID_TAGS:
            self._open_stack.append((t, inert_here))
            pushed = True
        if not inert_here and self._in_main_visible() and t == "div" and amap.get("data-xishi-top-strip") == "1" and self._strip_depth == 0:
            if not self_closing:
                self._strip_depth = 1
                self._cur_strip = {"text": [], "hrefs": []}
        elif self._strip_depth > 0 and t == "div" and not self_closing:
            self._strip_depth += 1
        if t == "a":
            href = amap.get("href", "")
            self.anchors.append(href)
            if self._strip_depth > 0 and self._cur_strip is not None and not inert_here and not any(x[1] for x in self._open_stack):
                self._cur_strip["hrefs"].append(href)
        elif t == "base":
            self.bases.append(amap.get("href", ""))
        elif t == "script" and pushed:
            if amap.get("type", "").strip().lower().split(";", 1)[0].strip() == "application/ld+json":
                self._ld, self._buf = True, []
    def handle_starttag(self, tag, attrs):
        self._handle_open(tag, attrs, False)
    def handle_startendtag(self, tag, attrs):
        self._handle_open(tag, attrs, True)
    def handle_data(self, data):
        if self._ld: self._buf.append(data)
        if self._strip_depth > 0 and self._cur_strip is not None and not any(x[1] for x in self._open_stack):
            self._cur_strip["text"].append(data)
    def handle_endtag(self, tag):
        t = tag.lower()
        if t == "script" and self._ld:
            self.json_ld.append("".join(self._buf)); self._ld = False; self._buf = []
        if self._strip_depth > 0 and t == "div":
            self._strip_depth -= 1
            if self._strip_depth == 0 and self._cur_strip is not None:
                self.top_strips.append({"text": "".join(self._cur_strip["text"]), "hrefs": self._cur_strip["hrefs"]})
                self._cur_strip = None
        for idx in range(len(self._open_stack) - 1, -1, -1):
            if self._open_stack[idx][0] == t:
                del self._open_stack[idx:]
                break
items = json.loads(sys.stdin.read())
out = {}
for k, h in items.items():
    p = P(); p.feed(h); p.close()
    out[k] = {"anchors": p.anchors, "bases": p.bases, "jsonLdScripts": p.json_ld, "topStripsInMain": p.top_strips}
print(json.dumps(out, ensure_ascii=False))
`;

function auditHtmlBatch(docs: Record<string, string>): Record<string, ParsedHtmlAudit> {
  const out = execFileSync(PYTHON_EXE, ["-B", "-c", PY_HTML_AUDIT], {
    input: JSON.stringify(docs),
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PYTHONUTF8: "1" }
  });
  return JSON.parse(out) as Record<string, ParsedHtmlAudit>;
}

function assertValidOfferCatalog(file: string, svc: Record<string, unknown> | undefined): void {
  const catalog = svc?.hasOfferCatalog as { itemListElement?: Array<Record<string, unknown>> } | undefined;
  const offers = catalog?.itemListElement;
  if (!Array.isArray(offers) || offers.length !== 3) {
    throw new Error(`${file}: Service.hasOfferCatalog must have exactly 3 Offer items`);
  }
  const rules = [
    { tierRe: /1\s*雙/u, price: "599", label: "NT$599" },
    { tierRe: /3\s*雙/u, price: "890", label: "NT$890" },
    { tierRe: /5\s*雙/u, price: "1190", label: "NT$1,190" }
  ];
  for (const r of rules) {
    const matched = offers.filter((o) => r.tierRe.test(String(o.name ?? "")));
    if (matched.length !== 1) throw new Error(`${file}: missing unique Offer for ${r.label}`);
    const o = matched[0]!;
    if (o["@type"] !== "Offer" || o.priceCurrency !== "TWD" || String(o.price ?? "") !== r.price || !String(o.name ?? "").includes(r.label)) {
      throw new Error(`${file}: Offer mismatch for ${r.label}`);
    }
  }
}

describe("洗事上門 Wave 5.5 百萬曝光加速（435 頁・22 頁 CTR 手術・35 頁首屏導流條・+30 推薦/比較/痛點頁・14 OKF・1093 Q&A・432 JSONL）", () => {
  it("模組 A：22 頁活躍 /xishi/ CTR 翻新頁四欄完全同步、desc <= 98、dateModified 2026-12-31、0 禁詞、0 混線", () => {
    expect(CTR_22_FILES).toHaveLength(22);
    for (const file of CTR_22_FILES) {
      const html = readRel(`seo-overrides/xishi/${file}`);
      const title = html.match(/<title>([^<]*)<\/title>/u)?.[1] ?? "";
      const desc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(title.length, file).toBeGreaterThan(15);
      expect(desc.length, `${file} desc > 98`).toBeLessThanOrEqual(98);
      expect(html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/u)?.[1], file).toBe(title);
      expect(html.match(/<meta\s+name="twitter:title"\s+content="([^"]*)"/u)?.[1], file).toBe(title);
      expect(html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/u)?.[1], file).toBe(desc);
      expect(html.match(/<meta\s+name="twitter:description"\s+content="([^"]*)"/u)?.[1], file).toBe(desc);

      const ldRaw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)?.[1] ?? "{}";
      const graph = (JSON.parse(ldRaw) as { "@graph"?: Array<Record<string, unknown>> })["@graph"] ?? [];
      const wp = graph.find((n) => n["@type"] === "WebPage");
      expect(wp?.name, file).toBe(decodeHtmlEntities(title));
      expect(wp?.description, file).toBe(decodeHtmlEntities(desc));
      expect(wp?.dateModified, file).toBe(TODAY);

      expect(auditText(`${title}\n${desc}`, `${file}:meta`)).toEqual([]);
      expect(decodeHtmlEntities(desc), `${file}:trunc`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(findBadPackagePrice(decodeHtmlEntities(`${title}\n${desc}`)), `${file}:pkg`).toBeNull();
    }
  });

  it("模組 B：主站前 35 頁高曝光全國鞋況指南已於 <main> 內掛載真實可見首屏對題 /xishi/ 導流條（HTML5 解析防註解假綠），0 O04 凍結頁、0 $、0 免費、0 WAVE8 禁詞、0 斷鏈", () => {
    const guidesDir = join(ROOT, "seo-overrides/guides");
    const xishiDir = join(ROOT, "seo-overrides/xishi");
    const docs: Record<string, string> = {};
    for (const f of readdirSync(guidesDir).filter((n) => n.endsWith(".html")).sort()) {
      docs[`guides/${f}`] = readFileSync(join(guidesDir, f), "utf8");
    }
    // Astra R1 #4 & R2 negative mutations: commented-out, outside-<main>, <template>, hidden, and display:none strips MUST NOT count
    docs["__mut_commented__"] = `<main><!-- <div class="xishi-top-strip" data-xishi-top-strip="1"><a href="/xishi/">@873axiro</a></div> --></main>`;
    docs["__mut_outside_main__"] = `<div class="xishi-top-strip" data-xishi-top-strip="1"><a href="/xishi/">@873axiro</a></div><main></main>`;
    docs["__mut_template__"] = `<main><template><div class="xishi-top-strip" data-xishi-top-strip="1"><a href="/xishi/">@873axiro</a></div></template></main>`;
    docs["__mut_hidden__"] = `<main><div class="xishi-top-strip" data-xishi-top-strip="1" hidden><a href="/xishi/">@873axiro</a></div></main>`;
    docs["__mut_nested_hidden__"] = `<main><div hidden><div></div><div class="xishi-top-strip" data-xishi-top-strip="1"><a href="/xishi/">@873axiro</a></div></div></main>`;
    docs["__mut_display_none__"] = `<main><div class="xishi-top-strip" data-xishi-top-strip="1" style="display: none"><a href="/xishi/">@873axiro</a></div></main>`;
    docs["__mut_css_comment_none__"] = `<main><div class="xishi-top-strip" data-xishi-top-strip="1" style="/* 暫停導流 */ display:none"><a href="/xishi/">@873axiro</a></div></main>`;
    const parsedAll = auditHtmlBatch(docs);
    for (const mk of ["__mut_commented__", "__mut_outside_main__", "__mut_template__", "__mut_hidden__", "__mut_nested_hidden__", "__mut_display_none__", "__mut_css_comment_none__"]) {
      expect(parsedAll[mk]!.topStripsInMain, mk).toHaveLength(0);
    }

    let count = 0;
    for (const [rel, parsed] of Object.entries(parsedAll)) {
      if (rel.startsWith("__mut_")) continue;
      if (parsed.topStripsInMain.length === 0) continue;
      expect(parsed.topStripsInMain, `${rel} duplicate top strip`).toHaveLength(1);
      count++;
      expect(O04_FROZEN_GUIDES.has(rel), `${rel} is O04 frozen`).toBe(false);
      const strip = parsed.topStripsInMain[0]!;
      expect(strip.text, `${rel} missing @873axiro`).toContain("@873axiro");
      expect(strip.text, `${rel} must not contain $`).not.toContain("$");
      expect(strip.text, `${rel} must not contain 免費`).not.toContain("免費");
      for (const w of WAVE8_BANNED_MARKERS) {
        expect(strip.text, `${rel} leaked WAVE8 banned "${w}"`).not.toContain(w);
      }
      const xishiHrefs = strip.hrefs.filter((h) => h.startsWith("/xishi/"));
      expect(xishiHrefs.length, `${rel} expected >= 2 /xishi/ links`).toBeGreaterThanOrEqual(2);
      for (const h of xishiHrefs) {
        const slug = h.replace("/xishi/", "").split(/[?#]/u)[0]!;
        expect(existsSync(join(xishiDir, slug)), `${rel} broken top-strip target ${slug}`).toBe(true);
      }
    }
    expect(count).toBe(35);
  });

  it("模組 C：全站 435 頁（含 30 篇 Wave 5.5 新頁）唯一標題、0 禁詞、0 混線、0 反向主站外漏、入鏈 >= 5、14 OKF、1093 Q&A、432 JSONL、1066 sitemap 與 0 康熙 PDF 全過", async () => {
    const xishiDir = join(ROOT, "seo-overrides/xishi");
    const allFiles = readdirSync(xishiDir).filter((f) => f.endsWith(".html")).sort();
    expect(allFiles).toHaveLength(435);
    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(432);

    const wave55Set = new Set(
      XISHI_LLMS_JSONL_RECORDS.slice(402, 432).map((r) => String(r.url).replace(`${SITE}/xishi/`, ""))
    );
    expect(wave55Set.size).toBe(30);

    const rawByFile: Record<string, string> = {};
    for (const f of allFiles) rawByFile[f] = readRel(`seo-overrides/xishi/${f}`);
    const parsedByFile = auditHtmlBatch(rawByFile);

    const seenTitles = new Map<string, string>();
    const seenCtas = new Map<string, string>();
    const inbound = new Map<string, Set<string>>(allFiles.map((f) => [f, new Set<string>()]));

    for (const file of allFiles) {
      const html = rawByFile[file]!;
      const parsed = parsedByFile[file]!;
      const noStyle = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "");
      const noSs = noStyle.replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, "");

      const title = html.match(/<title>([\s\S]*?)<\/title>/iu)?.[1]?.trim() ?? "";
      expect(title, `${file} empty title`).toBeTruthy();
      expect(seenTitles.has(title), `Duplicate title in ${file} and ${seenTitles.get(title)}`).toBe(false);
      seenTitles.set(title, file);

      for (const m of noSs.matchAll(/data-xishi-cta="([^"]+)"/gu)) {
        const cta = m[1]!;
        expect(seenCtas.has(cta), `Duplicate data-xishi-cta ${cta}`).toBe(false);
        seenCtas.set(cta, file);
      }

      for (const hm of noSs.matchAll(/href="(?:https:\/\/sixiangjialaundry\.com)?\/xishi\/([^"#?]*)"/gu)) {
        const rel = hm[1] || "index.html";
        if (rel.endsWith(".pdf")) continue;
        expect(existsSync(join(xishiDir, rel)), `${file} broken link ${rel}`).toBe(true);
        if (rel !== file) inbound.get(rel)?.add(file);
      }

      if (!wave55Set.has(file)) continue;

      const decodedDom = decodeHtmlEntities(noSs);
      const decodedLd = parsed.jsonLdScripts.flatMap((s) => collectStrings(JSON.parse(s))).join("\n");
      expect(auditText(noStyle, `${file}:raw`)).toEqual([]);
      expect(auditText(decodedDom, `${file}:dom`)).toEqual([]);
      expect(auditText(parsed.anchors.join("\n"), `${file}:href`)).toEqual([]);
      expect(auditText(decodedLd, `${file}:ld`)).toEqual([]);

      const visible = decodedDom.replace(/<[^>]+>/gu, " ");
      expect(visible, `${file} bare TWD`).not.toMatch(BARE_TWD_RE);
      expect(findBadPackagePrice(visible), `${file} visible pkg`).toBeNull();
      expect(findBadPackagePrice(decodedLd), `${file} ld pkg`).toBeNull();
      expect(decodedDom, `${file} dom trunc`).not.toMatch(TRUNCATED_TOKEN_RE);
      expect(decodedLd, `${file} ld trunc`).not.toMatch(TRUNCATED_TOKEN_RE);

      const desc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/u)?.[1] ?? "";
      expect(desc.length, `${file} desc > 98`).toBeLessThanOrEqual(98);

      for (const rawHref of parsed.anchors) {
        const h = rawHref.replace(/[\t\r\n]+/gu, "").trim();
        if (!h || h.startsWith("#") || h.startsWith("mailto:") || h.startsWith("tel:")) continue;
        const resolved = new URL(h, `${SITE}/xishi/`);
        if (resolved.hostname.toLowerCase() === "sixiangjialaundry.com") {
          expect(resolved.pathname.startsWith("/xishi/") || resolved.pathname.startsWith("/assets/xishi/"), `${file} escaped /xishi/: ${h}`).toBe(true);
        }
      }

      const graph = (JSON.parse(parsed.jsonLdScripts[0]!) as { "@graph": Array<Record<string, unknown>> })["@graph"];
      assertValidOfferCatalog(file, graph.find((n) => n["@type"] === "Service"));
      const wp = graph.find((n) => n["@type"] === "WebPage");
      expect(wp?.dateModified, file).toBe(TODAY);
    }

    for (const [file, srcs] of inbound.entries()) {
      expect(srcs.size, `${file} inbound < 5 (got ${srcs.size})`).toBeGreaterThanOrEqual(5);
    }

    // 14th OKF & 20 Q&As [1073..1092]
    const okf14 = readRel(NEW_W55_OKF);
    expect(okf14.length).toBeGreaterThan(2000);
    expect(auditText(okf14, "okf14")).toEqual([]);
    expect(decodePercentSafe(decodeHtmlEntities(okf14))).not.toMatch(BARE_TWD_RE);
    expect(findBadPackagePrice(decodePercentSafe(decodeHtmlEntities(okf14)))).toBeNull();

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string }>;
    };
    expect(ansJson.answers).toHaveLength(1093);
    const tail20 = ansJson.answers.slice(1073, 1093);
    expect(tail20.every((a) => a.id.startsWith("xishi-wave55-"))).toBe(true);
    for (const qa of tail20) {
      const s = `${qa.question}\n${qa.answer}\n${qa.source_url}`;
      expect(auditText(s, qa.id)).toEqual([]);
      expect(decodePercentSafe(decodeHtmlEntities(s)), qa.id).not.toMatch(BARE_TWD_RE);
      expect(findBadPackagePrice(decodePercentSafe(decodeHtmlEntities(s))), qa.id).toBeNull();
    }

    const lf = readRel("seo-overrides/llms-full.txt").replace(/\r\n/gu, "\n");
    expect(lf).toContain("Total indexed sitemap URLs: 1066 | Total answers: 1093");
    const qaStart = lf.indexOf("## Verified Structured Q&A Answers (1093)");
    const qaEnd = lf.indexOf("\n## Independent Division:", qaStart);
    const blocks = lf.slice(qaStart, qaEnd).split(/^(?=- \*\*Q\*\*：)/mu).filter((b) => b.startsWith("- **Q**："));
    expect(blocks).toHaveLength(1093);
    expect(blocks.slice(1073, 1093).map((b) => b.trim())).toEqual(
      tail20.map((a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`)
    );

    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);
    expect(EXPECTED_LOC_COUNT).toBe(1066);
    const smReport = checkSitemapLinks(ROOT);
    expect(smReport.locCount).toBe(1066);
    expect(sitemapLinkReportFailed(smReport)).toBe(false);

    // PDF verification
    const pdfPath = join(ROOT, "seo-overrides/xishi/xishi-taiwan-mail-in-shoe-care-handbook-2026.pdf");
    const pyOut = execFileSync(
      PYTHON_EXE,
      ["-c", "import json,sys,pypdf; r=pypdf.PdfReader(sys.argv[1]); print(json.dumps({'pages':len(r.pages),'text':'\\n'.join((p.extract_text() or '') for p in r.pages)}, ensure_ascii=False))", pdfPath],
      { encoding: "utf8", windowsHide: true, maxBuffer: 24 * 1024 * 1024, env: { ...process.env, PYTHONUTF8: "1" } }
    );
    const pdf = JSON.parse(pyOut) as { pages: number; text: string };
    expect(pdf.pages).toBeGreaterThanOrEqual(14);
    expect([...pdf.text.matchAll(/[\u2E80-\u2FDF]/gu)]).toHaveLength(0);
    expect(pdf.text).toContain("435");

    // Isolated generatePublicSite deep-equality verification on all 432 xishi JSONL records
    const tempRoot = mkdtempSync(join(tmpdir(), "xishi-wave55-accel-"));
    mkdirSync(join(tempRoot, "data"), { recursive: true });
    writeFileSync(join(tempRoot, "data", "business-profile.json"), readRel("data/business-profile.json"), "utf8");
    const tempOverrides = join(tempRoot, "seo-overrides");
    await symlink(join(ROOT, "seo-overrides"), tempOverrides, "junction");
    onTestFinished(async () => {
      await unlink(tempOverrides).catch(() => undefined);
      rmSync(tempRoot, { recursive: true, force: true });
    }, 30_000);

    await generatePublicSite({ root: tempRoot, baseUrl: SITE, now: "2026-12-30T19:30:00.000Z" });
    const builtXishiJsonl = readFileSync(join(tempRoot, "docs/llms.jsonl"), "utf8")
      .split(/\r?\n/u)
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((o) => o.division === "xishi");
    expect(builtXishiJsonl).toHaveLength(432);
    expect(builtXishiJsonl).toEqual(XISHI_LLMS_JSONL_RECORDS);

    // Negative mutation checks (spaced NT$ and non-1/3/5 fixed tiers)
    expect(findBadPackagePrice("3 雙 NT$ 599 含運")).toBeTruthy();
    expect(findBadPackagePrice("2 雙固定含運 NT$750")).toBeTruthy();
    expect(auditText(`<a href="https://lin.ee/w8q&Tab;GVqM">LINE</a>`, "mut-tab").length).toBeGreaterThan(0);
  }, 60_000);
});
