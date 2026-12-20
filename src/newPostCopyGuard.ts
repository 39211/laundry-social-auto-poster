/**
 * 2026-11-05 起的新貼文（標題與正文）不得再帶功效向「除霉」、標準以外的「防水」。
 * 免費收送只允許「免費收送」；可見文字裡的「台中全市」禁止出現。
 * 網址、href／src、路徑與檔名不掃，citywide slug 可以留。這道閘門不改歷史檔。
 * 更早的日曆、r6 檔與已上線歷史頁不在這道閘門裡。
 */

export const APPROVED_FREE_PICKUP_PHRASE = "免費收送";
const BANNED_CITYWIDE_PHRASE = "台中全市";

/** 含這天。更早的 date 直接放行。 */
export const NEW_POST_COPY_GUARD_FROM = "2026-11-05";

/** 「防水」只允許包在這兩個寫法裡。防潑水本身不含「防水」，仍先剝掉以免誤判。 */
const WATERPROOF_ALLOWED = ["防潑水", "防水透氣鞋"] as const;

export type NewPostCopyField = "title" | "body";
export type NewPostCopyRule = "除霉" | "防水" | "免費" | "台中全市";
export type YouTubeMetadataField = "title" | "description" | "tags";
export type YouTubeMetadataRule =
  | NewPostCopyRule
  | "hashtag"
  | "legacy_domain"
  | "legacy_mobile"
  | "missing_site_link"
  | "missing_site_utm"
  | "down_jacket_care_label"
  | "pillow_all_white";

export const YOUTUBE_CANONICAL_SITE_PREFIX = "https://sixiangjialaundry.com/";
export const LEGACY_GITHUB_IO_DOMAIN = "39211.github.io";
const LEGACY_MOBILE_RE = /0968[-\s]?327[-\s]?653/u;
// Keep RFC 3986 legal characters including apostrophe (') and balanced parens/brackets inside URLs;
// only terminate at whitespace, RFC 3986 unwise/delim chars (<>"`{}\|^), or full-width CJK punctuation.
const TOP_LEVEL_URL_RE = /https?:\/\/[^\s<>"`{}\\|^（）【】「」『』《》〈〉。，、；：！？]+/giu;
const URL_FORBIDDEN_PRECEDING_CHAR_RE = /[A-Za-z0-9=&?/+%._~-]/u;
const YOUTUBE_UTM_CAMPAIGN_RE = /^[A-Za-z0-9._-]+$/u;
const SITE_HOST = "sixiangjialaundry.com";

function trimUnbalancedClosingDelims(raw: string, precedingChar: string): string {
  let out = raw;
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["(", ")"],
    ["[", "]"]
  ];
  let closingSingleQuoteStripped = false;
  let changed = true;
  while (changed) {
    changed = false;
    for (const [open, close] of pairs) {
      if (out.endsWith(close)) {
        const opens = out.split(open).length - 1;
        const closes = out.split(close).length - 1;
        if (closes > opens) {
          out = out.slice(0, -1);
          changed = true;
        }
      }
    }
    if (!closingSingleQuoteStripped && precedingChar === "'" && out.endsWith("'")) {
      out = out.slice(0, -1);
      closingSingleQuoteStripped = true;
      changed = true;
    }
  }
  return out;
}

function inspectYouTubeDescriptionSiteUrls(description: string): { siteCount: number; allValid: boolean } {
  let siteCount = 0;
  let allValid = true;
  for (const match of description.matchAll(TOP_LEVEL_URL_RE)) {
    const start = match.index ?? 0;
    const precedingChar = start > 0 ? description[start - 1]! : "";
    if (precedingChar && URL_FORBIDDEN_PRECEDING_CHAR_RE.test(precedingChar)) {
      continue;
    }
    const cleaned = trimUnbalancedClosingDelims(match[0], precedingChar);
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      if (/^https?:\/\/sixiangjialaundry\.com(?:[:/?#]|$)/iu.test(cleaned)) {
        siteCount += 1;
        allValid = false;
      }
      continue;
    }
    if (parsed.hostname.toLowerCase() !== SITE_HOST) continue;
    siteCount += 1;
    const sources = parsed.searchParams.getAll("utm_source");
    const mediums = parsed.searchParams.getAll("utm_medium");
    const campaigns = parsed.searchParams.getAll("utm_campaign");
    const ok =
      parsed.protocol === "https:" &&
      parsed.port === "" &&
      parsed.username === "" &&
      parsed.password === "" &&
      sources.length === 1 &&
      sources[0] === "youtube" &&
      mediums.length === 1 &&
      mediums[0] === "social" &&
      campaigns.length === 1 &&
      YOUTUBE_UTM_CAMPAIGN_RE.test(campaigns[0]!);
    if (!ok) allValid = false;
  }
  return { siteCount, allValid };
}

export interface NewPostCopyViolation {
  rule: NewPostCopyRule;
  field: NewPostCopyField;
  excerpt: string;
}

export interface NewPostCopyInput {
  /** 缺日期時視為新貼文，避免漏傳日期就繞過。 */
  date?: string;
  title?: string;
  body?: string;
}

export function isNewPostCopyGuardDate(date: string | undefined): boolean {
  if (!date) return true;
  return date >= NEW_POST_COPY_GUARD_FROM;
}

function excerptAround(text: string, needle: string): string {
  const index = text.indexOf(needle);
  if (index < 0) return needle;
  const start = Math.max(0, index - 8);
  const end = Math.min(text.length, index + needle.length + 8);
  return text.slice(start, end).replace(/\s+/gu, " ");
}

/** 可見文字。網址、href／src、路徑、citywide slug 與檔名先拿掉，避免擋到連結。 */
function visibleCopy(text: string): string {
  return text
    .replace(/\b(?:href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, " ")
    .replace(/https?:\/\/[^\s<>"']+/giu, " ")
    .replace(/\]\([^)\s]*\)/gu, "]")
    .replace(/(?:^|[\s"'=])(?:\/|\.\/|\.\.\/)[^\s<>"']+/gu, " ")
    .replace(/(?:^|[\s"'=])[^\s<>"']*citywide[^\s<>"']*/giu, " ")
    .replace(/(?:^|[\s"'=])[^\s<>"']+\.(?:html?|json|md|txt|png|jpe?g|webp|pdf)\b/giu, " ");
}

export function findNewPostCopyViolations(text: string, field: NewPostCopyField): NewPostCopyViolation[] {
  const violations: NewPostCopyViolation[] = [];
  if (text.includes("除霉")) {
    violations.push({ rule: "除霉", field, excerpt: excerptAround(text, "除霉") });
  }

  let waterproof = text;
  for (const allowed of WATERPROOF_ALLOWED) {
    waterproof = waterproof.replaceAll(allowed, "");
  }
  if (waterproof.includes("防水")) {
    violations.push({ rule: "防水", field, excerpt: excerptAround(waterproof, "防水") });
  }

  const visible = visibleCopy(text);
  if (visible.includes(BANNED_CITYWIDE_PHRASE)) {
    violations.push({
      rule: "台中全市",
      field,
      excerpt: excerptAround(visible, BANNED_CITYWIDE_PHRASE)
    });
  }

  const withoutApprovedFree = text.replaceAll(APPROVED_FREE_PICKUP_PHRASE, "");
  if (withoutApprovedFree.includes("免費")) {
    violations.push({ rule: "免費", field, excerpt: excerptAround(withoutApprovedFree, "免費") });
  }

  return violations;
}

export function newPostCopyViolations(input: NewPostCopyInput): NewPostCopyViolation[] {
  if (!isNewPostCopyGuardDate(input.date)) return [];
  return [
    ...findNewPostCopyViolations(input.title ?? "", "title"),
    ...findNewPostCopyViolations(input.body ?? "", "body")
  ];
}

export function assertNewPostCopyAllowed(input: NewPostCopyInput): void {
  const violations = newPostCopyViolations(input);
  if (violations.length === 0) return;
  const detail = violations
    .map((item) => `${item.field} 含「${item.rule}」（${item.excerpt}）`)
    .join("；");
  throw new Error(
    `新貼文（${input.date ?? "未標日期"}）不可發佈禁用措辭。${detail}。除霉請改寫成發霉語境；防水只允許「防潑水」與品類名「防水透氣鞋」；免費只允許「${APPROVED_FREE_PICKUP_PHRASE}」，且不得出現「${BANNED_CITYWIDE_PHRASE}」。`
  );
}

export function assertDailySlotMayShip(
  date: string,
  slot: { topic?: string; facebook_caption?: string; instagram_caption?: string }
): void {
  assertNewPostCopyAllowed({
    date,
    title: slot.topic ?? "",
    body: `${slot.facebook_caption ?? ""}\n${slot.instagram_caption ?? ""}`
  });
}

export interface YouTubeMetadataViolation {
  rule: YouTubeMetadataRule;
  field: YouTubeMetadataField;
  excerpt: string;
}

export interface YouTubeMetadataInput {
  date?: string;
  title: string;
  description: string;
  tags?: readonly string[];
}

export function findYouTubeMetadataStructuralViolations(
  input: Pick<YouTubeMetadataInput, "title" | "description" | "tags">
): YouTubeMetadataViolation[] {
  const violations: YouTubeMetadataViolation[] = [];
  const entries: Array<{ field: YouTubeMetadataField; text: string }> = [
    { field: "title", text: input.title },
    { field: "description", text: input.description }
  ];
  if (input.tags && input.tags.length > 0) {
    entries.push({ field: "tags", text: input.tags.join(" ") });
  }

  for (const { field, text } of entries) {
    if (text.includes("#")) {
      violations.push({ rule: "hashtag", field, excerpt: excerptAround(text, "#") });
    }
    const lower = text.toLowerCase();
    const legacyIndex = lower.indexOf(LEGACY_GITHUB_IO_DOMAIN);
    if (legacyIndex >= 0) {
      violations.push({
        rule: "legacy_domain",
        field,
        excerpt: excerptAround(text, text.slice(legacyIndex, legacyIndex + LEGACY_GITHUB_IO_DOMAIN.length))
      });
    }
    const mobileMatch = text.match(LEGACY_MOBILE_RE);
    if (mobileMatch) {
      violations.push({
        rule: "legacy_mobile",
        field,
        excerpt: excerptAround(text, mobileMatch[0])
      });
    }
  }

  const siteCheck = inspectYouTubeDescriptionSiteUrls(input.description);
  if (siteCheck.siteCount === 0) {
    violations.push({
      rule: "missing_site_link",
      field: "description",
      excerpt: "missing https://sixiangjialaundry.com/"
    });
  } else if (!siteCheck.allValid) {
    violations.push({
      rule: "missing_site_utm",
      field: "description",
      excerpt: "every sixiangjialaundry.com URL must use https with single utm_source=youtube&utm_medium=social&utm_campaign=<non-empty>"
    });
  }

  const combined = `${input.title}\n${input.description}`;
  if (/(?:羽絨外套|羽絨衣)/u.test(combined) && !combined.includes("先看洗標")) {
    const downField: YouTubeMetadataField = /(?:羽絨外套|羽絨衣)/u.test(input.title) ? "title" : "description";
    violations.push({
      rule: "down_jacket_care_label",
      field: downField,
      excerpt: excerptAround(combined, combined.includes("羽絨外套") ? "羽絨外套" : "羽絨衣")
    });
  }
  if (combined.includes("全白")) {
    const whiteField: YouTubeMetadataField = input.title.includes("全白") ? "title" : "description";
    violations.push({
      rule: "pillow_all_white",
      field: whiteField,
      excerpt: excerptAround(combined, "全白")
    });
  }

  return violations;
}

export function assertYouTubeMetadataStructuralAllowed(
  input: Pick<YouTubeMetadataInput, "title" | "description" | "tags">
): void {
  const violations = findYouTubeMetadataStructuralViolations(input);
  if (violations.length === 0) return;
  const detail = violations
    .map((item) => `${item.field} 違反「${item.rule}」（${item.excerpt}）`)
    .join("；");
  throw new Error(
    `YouTube Shorts 中繼資料不可包含 #hashtag/#Shorts 或 ${LEGACY_GITHUB_IO_DOMAIN}，且說明欄必須包含帶非空 UTM 之 ${YOUTUBE_CANONICAL_SITE_PREFIX}。${detail}`
  );
}

export function youtubeMetadataViolations(input: YouTubeMetadataInput): YouTubeMetadataViolation[] {
  const copyViolations: YouTubeMetadataViolation[] = newPostCopyViolations({
    date: input.date,
    title: input.title,
    body: input.description
  }).map((item) => ({
    rule: item.rule,
    field: item.field === "title" ? "title" : "description",
    excerpt: item.excerpt
  }));
  return [...copyViolations, ...findYouTubeMetadataStructuralViolations(input)];
}

export function assertYouTubeMetadataCopyAllowed(input: YouTubeMetadataInput): void {
  assertNewPostCopyAllowed({
    date: input.date,
    title: input.title,
    body: input.description
  });
  assertYouTubeMetadataStructuralAllowed(input);
}
