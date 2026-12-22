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
const PYTHON_EXE = "C:\\Users\\cyc39\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe";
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

function stripStyle(html: string): string {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, "");
}

function stripStyleAndScript(html: string): string {
  return stripStyle(html).replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, "");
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

function auditAnchorAndHidden(html: string, label: string): string[] {
  const errors: string[] = [];
  const noStyleScript = stripStyleAndScript(html);

  const hiddenTagMatch = noStyleScript.match(/<[a-zA-Z][^>]*\shidden(?:\s|=|>|\/)/u);
  if (hiddenTagMatch) {
    errors.push(`${label}: unexpected standalone hidden attribute: ${hiddenTagMatch[0]}`);
  }

  for (const m of noStyleScript.matchAll(/<a\b([^>]*)>/giu)) {
    const attrs = m[1] ?? "";
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu);
    const href = decodeHtmlEntities(hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "");
    if (/\/quick-order(?:\b|\/|\?|#|$)/iu.test(href)) {
      errors.push(`${label}: forbidden unsigned /quick-order link: ${href}`);
    }
    if (href.includes("@873axiro") || href.toLowerCase().includes("%40873axiro")) {
      if (!/\bdata-xishi-cta\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>]+)/iu.test(attrs)) {
        errors.push(`${label}: @873axiro link missing data-xishi-cta: ${href}`);
      }
    }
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
    const p = body.match(/<p\b[^>]*>([\s\S]*?)<\/p>/iu);
    out.push({
      index,
      question: h3?.[1] ? normalizeInlineText(h3[1]) : "",
      answer: p?.[1] ? normalizeInlineText(p[1]) : ""
    });
  }
  return out;
}

function checkTextCompliance(text: string, label: string): string[] {
  const errors: string[] = [];
  for (const tok of ISOLATION_TOKENS) {
    if (text.includes(tok)) errors.push(`${label}: isolation token ${tok}`);
  }
  if (text.includes("青海路")) {
    errors.push(`${label}: isolation token 青海路`);
  }
  for (const w of ALL_BANNED) {
    if (text.includes(w)) errors.push(`${label}: banned word ${w}`);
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

function mountTool2Runtime(html: string) {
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
        return Promise.resolve();
      }
    }
  };

  vm.runInNewContext(inlineJs, { window: win, document: doc, navigator: nav, console });
  return { els, tracked, copiedTexts };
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
      expect(auditAnchorAndHidden(html, file), file).toEqual([]);

      const graph = extractJsonLdGraph(html);
      const types = graph.map((n) => n["@type"]);
      for (const reqType of ["Service", "WebPage", "HowTo", "FAQPage", "BreadcrumbList"]) {
        expect(types, `${file} missing JSON-LD ${reqType}`).toContain(reqType);
      }

      const webPage = graph.find((n) => n["@type"] === "WebPage")!;
      expect(webPage.author, `${file} WebPage.author`).toBeTruthy();
      expect(webPage.publisher, `${file} WebPage.publisher`).toBeTruthy();
      expect(webPage.dateModified, `${file} WebPage.dateModified`).toBe("2026-12-22");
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
    expect(indexWebPage.dateModified).toBe("2026-12-22");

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

    for (const [label, tag] of [
      ["#xt-fieldset", fieldsetTag],
      ["#xt-copy-btn", copyBtnTag],
      ["#xt-select-btn", selectBtnTag]
    ] as const) {
      expect(tag, `${label} missing`).toBeTruthy();
      expect(tag, `${label} disabled`).toMatch(/\bdisabled\b/u);
      expect(tag, `${label} aria-disabled`).toContain('aria-disabled="true"');
    }
    expect(copyBtnTag).not.toContain("data-xishi-cta");
    expect(pillTag).toContain("warn");
    expect(pillTag).not.toMatch(/\bok\b/u);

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
    await Promise.resolve();
    expect(copiedTexts).toHaveLength(1);
    expect(copiedTexts[0]).toContain("找真人");
    const copyEvents = tracked.filter((e) => e.event === "xishi_triage_copy");
    expect(copyEvents).toHaveLength(1);
    expect(copyEvents[0]?.payload.pairs_tier).toBe("over20");
    expect(els["xt-copy-msg"]!.textContent).toContain("已複製快篩備忘草稿");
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
      maxBuffer: 16 * 1024 * 1024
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
  }, 30_000);

  it("2 篇新 OKF、24 筆新 Q&A [933..956]（LF/CRLF 逐字對齊）、40 筆 JSONL、robots/ai/llms 同位元組一致性", () => {
    for (const okfRel of NEW_OKF_FILES) {
      const okfTxt = readRel(okfRel);
      expect(okfTxt.length, okfRel).toBeGreaterThan(200);
      expect(checkTextCompliance(okfTxt, okfRel), okfRel).toEqual([]);
    }

    const ansJson = JSON.parse(readRel("seo-overrides/answers.json")) as {
      answers: Array<{ id: string; question: string; answer: string; source_url: string }>;
    };
    expect(ansJson.answers).toHaveLength(957);
    const tail24 = ansJson.answers.slice(933, 957);
    expect(tail24).toHaveLength(24);
    expect(new Set(tail24.map((a) => a.id)).size).toBe(24);
    for (const a of tail24) {
      expect(a.id.startsWith("xishi-wave2-"), a.id).toBe(true);
      expect(checkTextCompliance(JSON.stringify(a), `answers:${a.id}`), a.id).toEqual([]);
    }

    const llmsFullRaw = readRel("seo-overrides/llms-full.txt");
    for (const variant of [toLf(llmsFullRaw), toLf(llmsFullRaw).replace(/\n/gu, "\r\n")]) {
      const qaHeader = "## Verified Structured Q&A Answers (957)";
      const qaStart = variant.indexOf(qaHeader);
      const qaEnd = variant.indexOf("\n## Independent Division:", qaStart);
      expect(qaStart).toBeGreaterThanOrEqual(0);
      expect(qaEnd).toBeGreaterThan(qaStart);
      const blocks = variant
        .slice(qaStart, qaEnd)
        .split(/^(?=- \*\*Q\*\*：)/mu)
        .filter((b) => b.startsWith("- **Q**："));
      expect(blocks).toHaveLength(957);
      const actualTail24 = blocks.slice(933, 957).map((b) => toLf(b).trim());
      const expectedTail24 = tail24.map(
        (a) => `- **Q**：${a.question}\n  - A：${a.answer}\n  - Source：${a.source_url}`
      );
      expect(actualTail24).toEqual(expectedTail24);
    }

    // 40 XISHI_LLMS_JSONL_RECORDS uniqueness & compliance
    expect(XISHI_LLMS_JSONL_RECORDS).toHaveLength(40);
    const ids = XISHI_LLMS_JSONL_RECORDS.map((r) => String(r.id ?? ""));
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(40);
    for (const rec of XISHI_LLMS_JSONL_RECORDS) {
      expect(checkTextCompliance(JSON.stringify(rec), `jsonl:${String(rec.id)}`)).toEqual([]);
    }

    // robots.txt & exact byte parity
    expect(readRel("seo-overrides/robots.txt")).toContain(`# xishi-handbook-pdf: ${SITE}/xishi/${HANDBOOK_PDF_NAME}`);
    expect(readBuf("seo-overrides/.well-known/ai.json").equals(readBuf("seo-overrides/ai-discovery.json"))).toBe(true);
    expect(readBuf("seo-overrides/llms.txt").equals(readBuf("seo-overrides/.well-known/llms.txt"))).toBe(true);

    // Negative & positive self-checks on local validators (non-vacuous guard)
    expect(auditAnchorAndHidden('<div hidden>x</div>', "mut-hidden")).not.toEqual([]);
    expect(auditAnchorAndHidden('<span class="step-badge" aria-hidden="true">1</span>', "allow-aria-hidden")).toEqual([]);
    expect(auditAnchorAndHidden('<a href="https://line.me/R/ti/p/@873axiro">x</a>', "mut-cta")).not.toEqual([]);
    expect(auditAnchorAndHidden('<a href="https://shoe.sixiangjialaundry.com/quick-order">x</a>', "mut-qo")).not.toEqual([]);
    expect(checkTextCompliance("符合CNS標準", "mut-cns")).not.toEqual([]);
    expect(checkTextCompliance("https://lin.ee/w8qGVqM", "mut-line-leak")).not.toEqual([]);
  });

  it("隔離建置 generatePublicSite 產出全部 25 篇 /xishi/*.html、PDF 與 sitemap.xml(656 override / 660 built)", async () => {
    const report = checkSitemapLinks(ROOT);
    expect(EXPECTED_LOC_COUNT).toBe(656);
    expect(report.locCount).toBe(656);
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
    expect(overrideSitemapLocs).toHaveLength(656);

    const builtSitemap = readFileSync(join(tempRoot, "docs/sitemap.xml"), "utf8");
    const builtSitemapLocs = [...builtSitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
    expect(builtSitemapLocs.length).toBeGreaterThanOrEqual(656);
    expect(builtSitemapLocs).toHaveLength(660);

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
    expect(builtXishiJsonl).toHaveLength(40);
  }, 60_000);
});
