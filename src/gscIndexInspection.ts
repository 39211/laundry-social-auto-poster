import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { getFlag, getOption, isMain } from "./cli";
import { writeJsonAtomic } from "./logging";
import { projectRoot } from "./paths";
import { getZonedDateParts } from "./scheduler";
import { getConfig } from "./config";

// Which of our pages Google has actually indexed, straight from the URL
// Inspection API, one verdict per sitemap URL. The sitemap report already said
// "submitted: 24, indexed: 0" (2026-08-21) but only as a single opaque number;
// this records WHERE each page sits (unknown / discovered / crawled-not-indexed
// / indexed) so the daily report can show movement day over day, and so a page
// stuck in one state for a week is visible instead of averaged away.
//
// Read-only by design: the inspection endpoint works with the
// webmasters.readonly scope this machine's GSC_REFRESH_TOKEN already carries
// (docs-internal/gsc-search-analytics-setup.md). There is no API to REQUEST
// indexing for normal pages — that stays a Search Console UI action — so this
// module measures and never mutates.

export interface UrlInspectionRow {
  url: string;
  /** e.g. PASS / NEUTRAL / FAIL / VERDICT_UNSPECIFIED, from indexStatusResult.verdict */
  verdict: string;
  /** e.g. "Submitted and indexed", "Discovered - currently not indexed" */
  coverage_state: string;
  robots_txt_state: string;
  indexing_state: string;
  last_crawl_time: string | null;
  page_fetch_state: string;
  google_canonical: string | null;
  user_canonical: string | null;
  /** HTTP error surface when a single inspection failed; row kept for honesty. */
  error?: string;
}

export interface IndexInspectionReport {
  date: string;
  site_url: string;
  generated_at: string;
  total: number;
  /** coverage_state -> count, the day's one-line summary. */
  states: Record<string, number>;
  indexed_count: number;
  rows: UrlInspectionRow[];
}

interface GscCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  siteUrl: string;
}

function credentials(env: NodeJS.ProcessEnv): GscCredentials {
  const clientId = env.GSC_CLIENT_ID ?? "";
  const clientSecret = env.GSC_CLIENT_SECRET ?? "";
  const refreshToken = env.GSC_REFRESH_TOKEN ?? "";
  const siteUrl = env.GSC_SITE_URL ?? "";
  const missing = [
    !clientId && "GSC_CLIENT_ID",
    !clientSecret && "GSC_CLIENT_SECRET",
    !refreshToken && "GSC_REFRESH_TOKEN",
    !siteUrl && "GSC_SITE_URL"
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`GSC index inspection is not configured; missing ${missing.join(", ")}.`);
  }
  return { clientId, clientSecret, refreshToken, siteUrl };
}

async function accessToken(creds: GscCredentials, fetcher: typeof fetch, timeoutMs: number): Promise<string> {
  let response: Response;
  try {
    response = await fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: creds.refreshToken,
        grant_type: "refresh_token"
      }).toString(),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`GSC token refresh failed or timed out after ${timeoutMs}ms: ${reason}`);
  }
  if (!response.ok) {
    let bodySnippet = "";
    try {
      bodySnippet = await response.text();
    } catch (bodyError) {
      const bodyReason = bodyError instanceof Error ? bodyError.message : String(bodyError);
      bodySnippet = `(failed to read response body: ${bodyReason})`;
    }
    throw new Error(`GSC token refresh failed: HTTP ${response.status} ${bodySnippet}`.trim());
  }
  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token) throw new Error("GSC token refresh returned no access_token.");
  return payload.access_token;
}

/**
 * The sitemap is the definition of "pages we ask Google to index", so the
 * inspection list comes from the local docs/sitemap.xml rather than a second
 * hand-maintained list that would drift from it. Post pages carry noindex by
 * deliberate choice and are absent from the sitemap, so they are absent here
 * too — inspecting them would only report the noindex we wrote ourselves.
 */
export function decodeXmlEntities(raw: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'"
  };
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    if (entity.startsWith("#x")) {
      const cp = Number.parseInt(entity.slice(2), 16);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (entity.startsWith("#")) {
      const cp = Number.parseInt(entity.slice(1), 10);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    return named[entity] ?? full;
  });
}

function findXmlTagEnd(src: string, start: number): number {
  let quote: string | null = null;
  for (let i = start; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "\"" || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function skipXmlDoctype(src: string, start: number): number {
  let quote: string | null = null;
  let bracketDepth = 0;
  for (let i = start + 9; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "\"" || ch === "'") {
      quote = ch;
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
    } else if (ch === ">" && bracketDepth === 0) {
      return i + 1;
    }
  }
  throw new Error("Truncated sitemap XML: unclosed <!DOCTYPE> declaration.");
}

interface XmlStackFrame {
  qname: string;
  localName: string;
  nsUri: string;
  nsDecls: Map<string, string>;
  isItemContainer: boolean;
  hasTargetLoc: boolean;
  isTargetLoc: boolean;
}

function resolveXmlNamespace(
  stack: XmlStackFrame[],
  localDecls: Map<string, string>,
  prefix: string
): string {
  if (localDecls.has(prefix)) return localDecls.get(prefix)!;
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const decls = stack[i]!.nsDecls;
    if (decls.has(prefix)) return decls.get(prefix)!;
  }
  if (prefix === "") return "";
  if (prefix === "xml") return "http://www.w3.org/XML/1998/namespace";
  throw new Error(`Malformed sitemap XML: unbound namespace prefix "${prefix}".`);
}

function parseStartTagDetails(rawTag: string): {
  qname: string;
  prefix: string;
  localName: string;
  nsDecls: Map<string, string>;
  selfClosing: boolean;
} {
  const trimmedEnd = rawTag.trimEnd();
  const selfClosing = trimmedEnd.endsWith("/");
  const body = selfClosing ? trimmedEnd.slice(0, -1).trimEnd() : rawTag;
  const wsMatch = /\s/.exec(body);
  const qname = wsMatch ? body.slice(0, wsMatch.index) : body;
  const attrStr = wsMatch ? body.slice(wsMatch.index) : "";
  const nameMatch = /^(?:([A-Za-z_][\w.-]*):)?([A-Za-z_][\w.-]*)$/.exec(qname);
  if (!nameMatch) {
    throw new Error(`Malformed sitemap XML: invalid element name "${qname}".`);
  }
  const nsDecls = new Map<string, string>();
  const seenAttrs = new Set<string>();
  const attrRegex = /\s+([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
  let lastIndex = 0;
  let attrMatch: RegExpExecArray | null;
  while ((attrMatch = attrRegex.exec(attrStr)) !== null) {
    lastIndex = attrRegex.lastIndex;
    const attrName = attrMatch[1]!;
    if (seenAttrs.has(attrName)) {
      throw new Error(`Malformed sitemap XML: duplicate attribute "${attrName}" in <${qname}>.`);
    }
    seenAttrs.add(attrName);
    const attrValue = (attrMatch[2] ?? attrMatch[3] ?? "").trim();
    if (attrName === "xmlns") {
      nsDecls.set("", attrValue);
    } else if (attrName.startsWith("xmlns:")) {
      nsDecls.set(attrName.slice(6), attrValue);
    }
  }
  if (attrStr.slice(lastIndex).trim().length > 0) {
    throw new Error(`Malformed sitemap XML: invalid attribute syntax in <${qname}>.`);
  }
  return {
    qname,
    prefix: nameMatch[1] ?? "",
    localName: nameMatch[2]!,
    nsDecls,
    selfClosing
  };
}

export function parseSitemapXml(xml: string): { kind: "urlset" | "sitemapindex"; locs: string[] } {
  const src = xml.startsWith("\uFEFF") ? xml.slice(1) : xml;
  const stack: XmlStackFrame[] = [];
  const locs: string[] = [];
  const seenLocs = new Set<string>();
  let rootSeen = false;
  let rootClosed = false;
  let rootKind: "urlset" | "sitemapindex" = "urlset";
  let rootNsUri = "";
  let collectingLoc = false;
  let locBuffer = "";
  let pos = 0;

  while (pos < src.length) {
    const nextLt = src.indexOf("<", pos);
    if (nextLt === -1) {
      if (src.slice(pos).trim().length > 0) {
        throw new Error("Malformed sitemap XML: unexpected trailing text.");
      }
      break;
    }
    if (nextLt > pos) {
      const text = src.slice(pos, nextLt);
      if (stack.length === 0) {
        if (text.trim().length > 0) {
          throw new Error("Malformed sitemap XML: text outside root element.");
        }
      } else if (collectingLoc) {
        locBuffer += decodeXmlEntities(text);
      }
    }

    pos = nextLt;
    if (src.startsWith("<!--", pos)) {
      const end = src.indexOf("-->", pos + 4);
      if (end === -1) throw new Error("Truncated sitemap XML: unclosed comment.");
      pos = end + 3;
    } else if (src.startsWith("<![CDATA[", pos)) {
      if (stack.length === 0) throw new Error("Malformed sitemap XML: CDATA outside element.");
      const end = src.indexOf("]]>", pos + 9);
      if (end === -1) throw new Error("Truncated sitemap XML: unclosed CDATA section.");
      if (collectingLoc) locBuffer += src.slice(pos + 9, end);
      pos = end + 3;
    } else if (src.startsWith("<?", pos)) {
      const end = src.indexOf("?>", pos + 2);
      if (end === -1) throw new Error("Truncated sitemap XML: unclosed processing instruction.");
      pos = end + 2;
    } else if (src.slice(pos, pos + 9).toUpperCase() === "<!DOCTYPE") {
      if (rootSeen) throw new Error("Malformed sitemap XML: <!DOCTYPE> after root element.");
      pos = skipXmlDoctype(src, pos);
    } else if (src.startsWith("</", pos)) {
      const end = src.indexOf(">", pos + 2);
      if (end === -1) throw new Error("Truncated sitemap XML: unclosed end tag.");
      const qname = src.slice(pos + 2, end).trim();
      const top = stack.pop();
      if (!top || top.qname !== qname) {
        throw new Error(`Malformed sitemap XML: mismatched closing tag </${qname}>.`);
      }
      if (top.isTargetLoc) {
        const value = locBuffer.trim();
        if (value) {
          if (stack[1]) stack[1].hasTargetLoc = true;
          if (!seenLocs.has(value)) {
            seenLocs.add(value);
            locs.push(value);
          }
        }
        collectingLoc = false;
        locBuffer = "";
      } else if (top.isItemContainer && !top.hasTargetLoc) {
        throw new Error(`Malformed sitemap XML: <${top.qname}> missing required <loc> element.`);
      }
      if (stack.length === 0) {
        rootClosed = true;
      }
      pos = end + 1;
    } else {
      if (rootClosed) {
        throw new Error("Malformed sitemap XML: content after root element.");
      }
      if (collectingLoc) {
        throw new Error("Malformed sitemap XML: unexpected nested element inside <loc>.");
      }
      const tagEnd = findXmlTagEnd(src, pos + 1);
      if (tagEnd === -1) {
        throw new Error("Truncated sitemap XML: unclosed start tag.");
      }
      const tag = parseStartTagDetails(src.slice(pos + 1, tagEnd));
      const nsUri = resolveXmlNamespace(stack, tag.nsDecls, tag.prefix);
      if (!rootSeen) {
        const lower = tag.localName.toLowerCase();
        if (lower !== "urlset" && lower !== "sitemapindex") {
          throw new Error(`Invalid sitemap XML root element <${tag.qname}>.`);
        }
        rootSeen = true;
        rootKind = lower;
        rootNsUri = nsUri;
      }
      const parent = stack[1];
      const expectedParent = rootKind === "urlset" ? "url" : "sitemap";
      const isItemContainer =
        stack.length === 1 && nsUri === rootNsUri && tag.localName.toLowerCase() === expectedParent;
      const isTargetLoc =
        stack.length === 2 &&
        tag.localName.toLowerCase() === "loc" &&
        nsUri === rootNsUri &&
        parent !== undefined &&
        parent.nsUri === rootNsUri &&
        parent.localName.toLowerCase() === expectedParent;

      if (tag.selfClosing) {
        if (isItemContainer) {
          throw new Error(`Malformed sitemap XML: <${tag.qname}> missing required <loc> element.`);
        }
        if (stack.length === 0) {
          rootClosed = true;
        }
      } else {
        stack.push({
          qname: tag.qname,
          localName: tag.localName,
          nsUri,
          nsDecls: tag.nsDecls,
          isItemContainer,
          hasTargetLoc: false,
          isTargetLoc
        });
        if (isTargetLoc) {
          collectingLoc = true;
          locBuffer = "";
        }
      }
      pos = tagEnd + 1;
    }
  }

  if (!rootSeen || !rootClosed || stack.length > 0) {
    throw new Error("Truncated sitemap XML: unexpected end of document.");
  }
  return { kind: rootKind, locs };
}

export function isMediaAssetUrl(url: string): boolean {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/, 1)[0] ?? url;
  }
  return /\.(png|jpg|jpeg|gif|webp|avif|svg|mp4|webm)$/i.test(path);
}

export function isSitemapIndexXml(xml: string): boolean {
  return parseSitemapXml(xml).kind === "sitemapindex";
}

export function parseSitemapPageUrls(xml: string): string[] {
  const parsed = parseSitemapXml(xml);
  if (parsed.kind === "sitemapindex") {
    throw new Error("Expected a sitemap <urlset>, received <sitemapindex>.");
  }
  // Service images share the sitemap with pages; an image URL has no index
  // verdict of its own, so only page documents are inspected.
  return parsed.locs.filter((url) => !isMediaAssetUrl(url));
}

export function sitemapPageUrls(root = projectRoot()): string[] {
  const xml = readFileSync(join(root, "docs", "sitemap.xml"), "utf8");
  return parseSitemapPageUrls(xml);
}

async function fetchSitemapPageUrlsRecursive(
  sitemapUrl: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  maxDepth: number,
  isTopLevel: boolean
): Promise<string[]> {
  let xml: string;
  try {
    const response = await fetchImpl(sitemapUrl, {
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      xml = gunzipSync(bytes).toString("utf8");
    } else {
      xml = new TextDecoder("utf-8").decode(bytes);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Sitemap fetch failed (${sitemapUrl}): ${reason}`);
  }

  const parsed = parseSitemapXml(xml);
  let pages: string[];
  if (parsed.kind === "sitemapindex") {
    if (maxDepth <= 0) {
      throw new Error(`Sitemap index nesting depth exceeded at ${sitemapUrl}.`);
    }
    if (parsed.locs.length === 0) {
      throw new Error(`Fetched sitemap index (${sitemapUrl}) contained no child sitemaps.`);
    }
    const seen = new Set<string>();
    pages = [];
    for (const childUrl of parsed.locs) {
      const childPages = await fetchSitemapPageUrlsRecursive(childUrl, fetchImpl, timeoutMs, maxDepth - 1, false);
      for (const pageUrl of childPages) {
        if (seen.has(pageUrl)) continue;
        seen.add(pageUrl);
        pages.push(pageUrl);
      }
    }
  } else {
    if (parsed.locs.length === 0) {
      throw new Error(`Fetched sitemap (${sitemapUrl}) contained no page URLs (empty <urlset>).`);
    }
    pages = parsed.locs.filter((url) => !isMediaAssetUrl(url));
  }

  if (isTopLevel && pages.length === 0) {
    throw new Error(`Fetched sitemap (${sitemapUrl}) contained no page URLs.`);
  }
  return pages;
}

export async function fetchSitemapPageUrls(
  sitemapUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = DEFAULT_INSPECTION_TIMEOUT_MS,
  maxDepth = 1
): Promise<string[]> {
  return fetchSitemapPageUrlsRecursive(sitemapUrl, fetchImpl, timeoutMs, maxDepth, true);
}

/**
 * One URL Inspection call per sitemap page, sequentially. Every call carries a
 * deadline: on 2026-09-04 23:15 a single call that never returned held the loop
 * for the Scheduled Task's whole PT10M limit (zero rows written, 267014
 * TERMINATED), and the seo-exposure-review that follows in gsc-collect.ps1 never
 * ran, so the day's verdict was lost. A stalled call now becomes one
 * "inspection-failed" row and the loop moves on.
 */
export const DEFAULT_INSPECTION_TIMEOUT_MS = 20_000;
/** Parallel inspections; 8 keeps ~529 URLs within ~6-9 min while staying well below Google's 600 QPM limit. */
export const DEFAULT_INSPECTION_CONCURRENCY = 8;
export const MAX_INSPECTION_CONCURRENCY = 32;

export async function inspectUrls(input: {
  urls: string[];
  root?: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** Per-request deadline for the token refresh and each inspection call. */
  requestTimeoutMs?: number;
  /** How many inspection calls run at once; results keep sitemap order. */
  concurrency?: number;
}): Promise<IndexInspectionReport> {
  const fetcher = input.fetchImpl ?? fetch;
  const timeoutMs = input.requestTimeoutMs ?? DEFAULT_INSPECTION_TIMEOUT_MS;
  const concurrency = Math.max(1, input.concurrency ?? DEFAULT_INSPECTION_CONCURRENCY);
  const creds = credentials(input.env ?? process.env);
  const token = await accessToken(creds, fetcher, timeoutMs);
  const now = input.now ?? new Date();

  // Each call costs ~7 s at Google's end regardless of what we do; 89 sitemap
  // URLs in sequence is ~10.5 min, past the Scheduled Task's PT10M. A small
  // worker pool keeps the wall clock under the limit; rows keep sitemap order.
  const rows: UrlInspectionRow[] = new Array(input.urls.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < input.urls.length) {
      const index = next;
      next += 1;
      rows[index] = await inspectOne(input.urls[index]!);
    }
  };

  async function inspectOne(url: string): Promise<UrlInspectionRow> {
    try {
      const response = await fetcher("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionUrl: url, siteUrl: creds.siteUrl }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        let bodySnippet = "";
        try {
          bodySnippet = await response.text();
        } catch (bodyError) {
          const bodyReason = bodyError instanceof Error ? bodyError.message : String(bodyError);
          bodySnippet = `(failed to read response body: ${bodyReason})`;
        }
        return {
          url,
          verdict: "ERROR",
          coverage_state: "inspection-failed",
          robots_txt_state: "",
          indexing_state: "",
          last_crawl_time: null,
          page_fetch_state: "",
          google_canonical: null,
          user_canonical: null,
          error: `HTTP ${response.status} ${bodySnippet}`.trim().slice(0, 300)
        };
      }
      const payload = (await response.json()) as {
        inspectionResult?: {
          indexStatusResult?: {
            verdict?: string;
            coverageState?: string;
            robotsTxtState?: string;
            indexingState?: string;
            lastCrawlTime?: string;
            pageFetchState?: string;
            googleCanonical?: string;
            userCanonical?: string;
          };
        };
      };
      const status = payload?.inspectionResult?.indexStatusResult;
      const hasVerdict = typeof status?.verdict === "string" && status.verdict.trim().length > 0;
      const hasCoverage = typeof status?.coverageState === "string" && status.coverageState.trim().length > 0;
      if (!status || typeof status !== "object" || Array.isArray(status) || (!hasVerdict && !hasCoverage)) {
        return {
          url,
          verdict: "ERROR",
          coverage_state: "inspection-failed",
          robots_txt_state: "",
          indexing_state: "",
          last_crawl_time: null,
          page_fetch_state: "",
          google_canonical: null,
          user_canonical: null,
          error: "URL Inspection API response missing inspectionResult.indexStatusResult"
        };
      }
      return {
        url,
        verdict: status.verdict ?? "VERDICT_UNSPECIFIED",
        coverage_state: status.coverageState ?? "unknown",
        robots_txt_state: status.robotsTxtState ?? "",
        indexing_state: status.indexingState ?? "",
        last_crawl_time: status.lastCrawlTime ?? null,
        page_fetch_state: status.pageFetchState ?? "",
        google_canonical: status.googleCanonical ?? null,
        user_canonical: status.userCanonical ?? null
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        url,
        verdict: "ERROR",
        coverage_state: "inspection-failed",
        robots_txt_state: "",
        indexing_state: "",
        last_crawl_time: null,
        page_fetch_state: "",
        google_canonical: null,
        user_canonical: null,
        error: `request failed or timed out after ${timeoutMs}ms: ${reason}`.slice(0, 300)
      };
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, input.urls.length) }, () => worker()));

  const states: Record<string, number> = {};
  for (const row of rows) {
    states[row.coverage_state] = (states[row.coverage_state] ?? 0) + 1;
  }
  // "Indexed" only when Google says the page is in the index — the coverage
  // strings all start with "Submitted and indexed" / "Indexed, not submitted
  // in sitemap" for indexed pages. Matching the word alone would also match
  // "not indexed", which is the opposite claim.
  const indexed = rows.filter(
    (row) =>
      row.verdict !== "ERROR" &&
      ((row.verdict === "PASS" && !/\bnot indexed\b/i.test(row.coverage_state)) ||
        /^(submitted and indexed|indexed\b)/i.test(row.coverage_state))
  ).length;

  return {
    date: getZonedDateParts(now, getConfig().timezone).date,
    site_url: creds.siteUrl,
    generated_at: now.toISOString(),
    total: rows.length,
    states,
    indexed_count: indexed,
    rows
  };
}

export function indexInspectionPath(date: string, root = projectRoot()): string {
  return join(root, "data", "insights", "gsc-index", `${date}.json`);
}

export async function recordIndexInspection(input: {
  root?: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  sitemapUrl?: string;
  concurrency?: number;
}): Promise<{ report: IndexInspectionReport; path: string }> {
  const root = projectRoot(input.root);
  const fetcher = input.fetchImpl ?? fetch;
  const urls = input.sitemapUrl
    ? await fetchSitemapPageUrls(input.sitemapUrl, fetcher)
    : sitemapPageUrls(root);
  if (urls.length === 0) {
    throw new Error("Sitemap contained no page URLs; refusing to overwrite daily report.");
  }
  const report = await inspectUrls({
    urls,
    root,
    now: input.now,
    env: input.env,
    fetchImpl: fetcher,
    concurrency: input.concurrency
  });
  if (report.total > 0 && report.rows.every((row) => row.verdict === "ERROR")) {
    throw new Error(`All ${report.total} URL inspections failed; refusing to overwrite daily report.`);
  }
  const path = indexInspectionPath(report.date, root);
  await writeJsonAtomic(path, report);
  return { report, path };
}

export function parseConcurrencyOption(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new Error(`Invalid --concurrency value "${raw}"; expected a positive integer.`);
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_INSPECTION_CONCURRENCY) {
    throw new Error(
      `Invalid --concurrency value "${raw}"; expected integer between 1 and ${MAX_INSPECTION_CONCURRENCY}.`
    );
  }
  return parsed;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const noFail = getFlag(args, "no-fail");
  try {
    const sitemapUrl = getOption(args, "sitemap-url");
    const concurrency = parseConcurrencyOption(getOption(args, "concurrency"));
    const { report, path } = await recordIndexInspection({
      root: getOption(args, "root"),
      sitemapUrl,
      concurrency
    });
    console.log(
      JSON.stringify(
        {
          date: report.date,
          total: report.total,
          indexed_count: report.indexed_count,
          states: report.states,
          path: path.replace(/\\/g, "/")
        },
        null,
        2
      )
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (noFail) {
      console.log(JSON.stringify({ skipped: true, reason: message }));
      return;
    }
    throw error;
  }
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
