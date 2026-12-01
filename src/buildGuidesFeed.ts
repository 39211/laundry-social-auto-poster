import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getFlag, getOption, isMain } from "./cli";

/**
 * N22: Atom feed of the newest guide pages.
 *
 * The site has a sitemap but no feed that covers /guides/ (rss.xml only carries
 * daily posts). This builds a small Atom 1.0 feed from seo-overrides/guides so a
 * crawler or reader can see the freshest guides in one 30-entry document.
 *
 * Rules that keep it honest:
 * - entries come only from guide pages that are in seo-overrides/sitemap.xml,
 *   are indexable and canonical to themselves;
 * - `updated` is the page's sitemap lastmod, never a generated "now";
 * - the WebSub hub is only declared here (rel="hub"). This module never sends a
 *   ping; publishing to the hub is a separate, owner-approved action.
 */

export const GUIDES_FEED_SITE = "https://sixiangjialaundry.com";
export const GUIDES_FEED_PATH = "guides-feed.xml";
export const GUIDES_FEED_LIMIT = 30;
export const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/";
export const GUIDES_FEED_TITLE = "私享家洗衣店 洗護指南更新";
export const GUIDES_FEED_SUBTITLE = "台中私享家洗衣店最近更新的洗鞋、洗包、衣物與寢具指南。";

export interface GuidesFeedEntry {
  url: string;
  title: string;
  summary: string;
  updated: string;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&apos;");
}

function decodeHtml(value: string): string {
  return value
    .replace(/&quot;/gu, '"')
    .replace(/&#39;|&apos;/gu, "'")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&amp;/gu, "&");
}

function metaContent(html: string, name: string): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gu) ?? []) {
    const nameMatch = /\b(?:name|property)=["']([^"']+)["']/u.exec(tag);
    if (nameMatch?.[1] !== name) continue;
    const content = /\bcontent=(?:"([^"]*)"|'([^']*)')/u.exec(tag);
    const raw = content?.[1] ?? content?.[2];
    if (raw !== undefined) return decodeHtml(raw).replace(/\s+/gu, " ").trim();
  }
  return undefined;
}

function canonicalHref(html: string): string | undefined {
  for (const tag of html.match(/<link\b[^>]*>/gu) ?? []) {
    if (!/\brel=["']canonical["']/u.test(tag)) continue;
    return /\bhref=["']([^"']+)["']/u.exec(tag)?.[1];
  }
  return undefined;
}

/** Sitemap entries in file order. Pages added later sit later in the file. */
export function readSitemapEntries(sitemapXml: string): Array<{ loc: string; lastmod: string; order: number }> {
  const entries: Array<{ loc: string; lastmod: string; order: number }> = [];
  for (const match of sitemapXml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/gu)) {
    entries.push({ loc: (match[1] ?? "").trim(), lastmod: (match[2] ?? "").trim(), order: entries.length });
  }
  return entries;
}

export async function collectGuidesFeedEntries(
  overridesRoot: string,
  limit = GUIDES_FEED_LIMIT
): Promise<GuidesFeedEntry[]> {
  const sitemap = await readFile(join(overridesRoot, "sitemap.xml"), "utf8");
  const guidePrefix = `${GUIDES_FEED_SITE}/guides/`;
  const candidates = readSitemapEntries(sitemap).filter(
    (entry) => entry.loc.startsWith(guidePrefix) && entry.loc.endsWith(".html") && /^\d{4}-\d{2}-\d{2}$/u.test(entry.lastmod)
  );
  const entries: Array<GuidesFeedEntry & { order: number }> = [];
  for (const candidate of candidates) {
    const html = await readFile(join(overridesRoot, "guides", candidate.loc.slice(guidePrefix.length)), "utf8");
    if (canonicalHref(html) !== candidate.loc) continue;
    if (/noindex/iu.test(metaContent(html, "robots") ?? "")) continue;
    const title = /<title>([^<]*)<\/title>/u.exec(html)?.[1];
    const summary = metaContent(html, "description");
    if (!title || !summary) continue;
    entries.push({
      url: candidate.loc,
      title: decodeHtml(title).replace(/\s+/gu, " ").trim(),
      summary,
      updated: candidate.lastmod,
      order: candidate.order
    });
  }
  // Newest lastmod first; inside one day the page appended to the sitemap last is newest.
  entries.sort((a, b) => (a.updated === b.updated ? b.order - a.order : a.updated < b.updated ? 1 : -1));
  return entries.slice(0, limit).map(({ order: _order, ...entry }) => entry);
}

function atomTimestamp(date: string): string {
  return `${date}T00:00:00+08:00`;
}

export function renderGuidesFeed(entries: GuidesFeedEntry[]): string {
  if (entries.length === 0) throw new Error("guides feed needs at least one entry");
  const updated = entries.map((entry) => entry.updated).reduce((max, value) => (value > max ? value : max), "");
  const feedUrl = `${GUIDES_FEED_SITE}/${GUIDES_FEED_PATH}`;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="zh-Hant-TW">',
    `  <id>${escapeXml(feedUrl)}</id>`,
    `  <title>${escapeXml(GUIDES_FEED_TITLE)}</title>`,
    `  <subtitle>${escapeXml(GUIDES_FEED_SUBTITLE)}</subtitle>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(feedUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(`${GUIDES_FEED_SITE}/knowledge/`)}"/>`,
    `  <link rel="hub" href="${escapeXml(WEBSUB_HUB_URL)}"/>`,
    `  <updated>${atomTimestamp(updated)}</updated>`,
    "  <author>",
    "    <name>私享家洗衣店</name>",
    `    <uri>${escapeXml(`${GUIDES_FEED_SITE}/`)}</uri>`,
    "  </author>"
  ];
  for (const entry of entries) {
    lines.push(
      "  <entry>",
      `    <id>${escapeXml(entry.url)}</id>`,
      `    <title>${escapeXml(entry.title)}</title>`,
      `    <link rel="alternate" type="text/html" href="${escapeXml(entry.url)}"/>`,
      `    <updated>${atomTimestamp(entry.updated)}</updated>`,
      `    <summary type="text">${escapeXml(entry.summary)}</summary>`,
      "  </entry>"
    );
  }
  lines.push("</feed>", "");
  return lines.join("\n");
}

/**
 * Minimal well-formedness check for the XML this module writes: balanced and
 * correctly nested tags, a single root, quoted attributes, only the five
 * predefined entities, and no characters XML 1.0 forbids. It is a guard, not a
 * general parser.
 */
export function assertWellFormedXml(xml: string): void {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(xml)) throw new Error("XML contains a forbidden control character");
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/u, "");
  const stack: string[] = [];
  let roots = 0;
  let cursor = 0;
  const tagPattern = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*="[^"<]*")*)\s*(\/?)>/gu;
  for (const match of body.matchAll(tagPattern)) {
    const text = body.slice(cursor, match.index);
    if (text.includes("<")) throw new Error(`unexpected "<" in text near ${text.slice(0, 40)}`);
    for (const amp of text.matchAll(/&(?!(?:amp|lt|gt|quot|apos);)/gu)) {
      throw new Error(`bare ampersand near ${text.slice(Math.max(0, (amp.index ?? 0) - 10), (amp.index ?? 0) + 10)}`);
    }
    if (stack.length === 0 && text.trim() !== "") throw new Error("text outside the root element");
    const closing = match[1] ?? "";
    const name = match[2] ?? "";
    const attributes = match[3] ?? "";
    const selfClosing = match[4] ?? "";
    for (const value of attributes.matchAll(/="([^"]*)"/gu)) {
      if (/&(?!(?:amp|lt|gt|quot|apos);)/u.test(value[1] ?? "")) throw new Error(`bad entity in attribute of <${name}>`);
    }
    if (closing) {
      if (stack.pop() !== name) throw new Error(`mismatched closing tag </${name}>`);
    } else if (!selfClosing) {
      if (stack.length === 0) roots += 1;
      stack.push(name);
    } else if (stack.length === 0) {
      roots += 1;
    }
    cursor = (match.index ?? 0) + match[0].length;
  }
  if (body.slice(cursor).trim() !== "") throw new Error("content after the last tag could not be parsed");
  if (stack.length !== 0) throw new Error(`unclosed tag <${stack[stack.length - 1]}>`);
  if (roots !== 1) throw new Error(`expected exactly one root element, found ${roots}`);
}

export async function buildGuidesFeed(overridesRoot: string, limit = GUIDES_FEED_LIMIT): Promise<string> {
  const xml = renderGuidesFeed(await collectGuidesFeedEntries(overridesRoot, limit));
  assertWellFormedXml(xml);
  return xml;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const overridesRoot = getOption(args, "overrides") ?? join(process.cwd(), "seo-overrides");
  const target = join(overridesRoot, GUIDES_FEED_PATH);
  const xml = await buildGuidesFeed(overridesRoot);
  if (getFlag(args, "check")) {
    const current = (await readFile(target, "utf8").catch(() => "")).replace(/\r\n/gu, "\n");
    if (current !== xml) {
      console.error(`${target} is out of date. Run: npm run build-guides-feed`);
      process.exitCode = 1;
      return;
    }
    console.log(`${target} is up to date.`);
    return;
  }
  await mkdir(overridesRoot, { recursive: true });
  await writeFile(target, xml, "utf8");
  console.log(`Wrote ${target}`);
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
