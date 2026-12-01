import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeAll, describe, expect, it } from "vitest";
import { generatePublicSite } from "../src/generatePublicSite";

// 2026-12-02 SEO/GEO audit follow-up (N22 PR):
// - answers that AI engines quote must read standalone, so none of the
//   machine-readable outputs may point at "本頁" / "這頁" (the quoted passage has no page);
// - stale internal notes (Place ID "null until verified", "needs regen/override sync",
//   "two daily social slots 11:30 and 20:30") must not ship in llms*.txt or JSON;
// - the /campaign/ price rows are reference prices that need 看過實品再報價.

const SITE = "https://sixiangjialaundry.com";
const DEICTIC = /本頁|這頁/u;
const STALE_NOTES = [
  "Place ID remains null until verified",
  "still needs regen/override sync",
  "two daily social slots",
  "11:30 and 20:30",
  "Two daily social slots"
];

async function writeCalendar(root: string, date: string, options: { carouselSlot1?: boolean } = {}): Promise<void> {
  await Promise.all([
    mkdir(join(root, "data", "content-calendar"), { recursive: true }),
    mkdir(join(root, "docs", "content-calendar"), { recursive: true })
  ]);
  const calendar = `${JSON.stringify(
    {
      date,
      timezone: "Asia/Taipei",
      generated_at: `${date}T00:00:00.000Z`,
      slots: [
        {
          slot: 1,
          time: "11:30",
          category: "knowledge",
          topic: "Sneaker edge inspection",
          instagram_caption: "IG caption #test",
          facebook_caption: "FB caption #test",
          image_prompt: "photo prompt",
          ...(options.carouselSlot1
            ? {
                media_type: "carousel",
                carousel_items: [
                  {
                    slide: 3,
                    image_prompt: "slide 3 prompt",
                    local_image_path: `docs/assets/${date}/slot-01-slide-03.png`,
                    public_image_url: ""
                  },
                  {
                    slide: 1,
                    image_prompt: "slide 1 prompt",
                    local_image_path: `docs/assets/${date}/slot-01.png`,
                    public_image_url: ""
                  },
                  {
                    slide: 2,
                    image_prompt: "slide 2 prompt",
                    local_image_path: `docs/assets/${date}/slot-01-slide-02.png`,
                    public_image_url: ""
                  }
                ]
              }
            : {}),
          visual_route: "shop-inspection",
          traffic_route: "object-proof",
          search_intent: "problem-diagnosis",
          target_queries: ["台中洗鞋店", "白鞋泛黃怎麼辦"],
          evidence_type: "first-party-inspection",
          local_image_path: `docs/assets/${date}/slot-01.png`,
          public_image_url: "",
          status: "pending"
        },
        {
          slot: 2,
          time: "19:30",
          category: "situation",
          topic: "Bag corner care",
          instagram_caption: "IG caption 2 #test",
          facebook_caption: "FB caption 2 #test",
          image_prompt: "photo prompt 2",
          visual_route: "macro-detail",
          traffic_route: "value-prop-lead",
          search_intent: "trust-proof",
          target_queries: ["台中洗包包", "洗包包會不會掉色"],
          evidence_type: "real-case-photo",
          local_image_path: `docs/assets/${date}/slot-02.png`,
          public_image_url: "",
          status: "pending"
        }
      ]
    },
    null,
    2
  )}\n`;

  await Promise.all([
    writeFile(join(root, "data", "content-calendar", `${date}.json`), calendar, "utf8"),
    writeFile(join(root, "docs", "content-calendar", `${date}.json`), calendar, "utf8")
  ]);
}

async function writeApprovalLog(root: string, date: string, slots = [1, 2]): Promise<void> {
  await mkdir(join(root, "data", "approved-log"), { recursive: true });
  const entries = slots.flatMap((slot) =>
    (["facebook", "instagram"] as const).map((platform) => ({
      date,
      slot,
      platform,
      status: "approved",
      approved_by: "Test",
      note: "Approved for public SEO sync",
      created_at: `${date}T02:20:00.000Z`
    }))
  );

  await writeFile(join(root, "data", "approved-log", `${date}.json`), `${JSON.stringify(entries, null, 2)}\n`, "utf8");
}

async function writeBusinessProfile(root: string): Promise<void> {
  await mkdir(join(root, "data"), { recursive: true });
  const profile = await readFile(join(process.cwd(), "data", "business-profile.json"), "utf8");
  await writeFile(join(root, "data", "business-profile.json"), profile, "utf8");
}


async function walk(dir: string, accept: (path: string) => boolean): Promise<string[]> {
  const found: string[] = [];
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) found.push(...(await walk(path, accept)));
    else if (accept(path)) found.push(path);
  }
  return found;
}

describe("generated machine-readable outputs read standalone", () => {
  let root = "";
  let files: string[] = [];

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "laundry-n22-standalone-"));
    await writeBusinessProfile(root);
    await writeCalendar(root, "2026-07-02");
    await writeApprovalLog(root, "2026-07-02");
    await generatePublicSite({ root, baseUrl: SITE, now: "2026-07-02T01:00:00.000Z" });
    files = await walk(join(root, "docs"), (path) => /\.(json|jsonl|txt)$/u.test(path));
  }, 120_000);

  it("produces the outputs under test", () => {
    for (const name of ["knowledge-graph.json", "ai-discovery.json", "answers.json", "llms.jsonl", "services.json", "llms-full.txt", "llms.txt"]) {
      expect(files.some((file) => file.endsWith(name)), name).toBe(true);
    }
  });

  it("never says 本頁 or 這頁 in any generated json, jsonl or txt file", async () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      const hit = DEICTIC.exec(text);
      if (hit) offenders.push(`${file.slice(root.length)}: …${text.slice(Math.max(0, hit.index - 20), hit.index + 20)}…`);
    }
    expect(offenders).toEqual([]);
  });

  it("carries no stale internal note in any generated file", async () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      for (const note of STALE_NOTES) if (text.includes(note)) offenders.push(`${file.slice(root.length)}: ${note}`);
    }
    expect(offenders).toEqual([]);
  });

  it("states the Place ID status from the business profile instead of a fixed note", async () => {
    const profile = JSON.parse(await readFile(join(process.cwd(), "data", "business-profile.json"), "utf8"));
    const llmsFull = await readFile(join(root, "docs", "llms-full.txt"), "utf8");
    if (profile.google_place_id) {
      expect(llmsFull).toContain("the Google Place ID is listed in the business profile");
    } else {
      expect(llmsFull).toContain("no Google Place ID is listed in the business profile");
    }
  });

  it("describes posting cadence without a fixed slot clock", async () => {
    const llms = await readFile(join(root, "docs", "llms.txt"), "utf8");
    expect(llms).toContain("Cadence: posts are published on a rolling schedule");
    const discovery = JSON.parse(await readFile(join(root, "docs", "ai-discovery.json"), "utf8"));
    expect(JSON.stringify(discovery)).toContain("Posts are published on a rolling schedule");
  });
});

describe("source files shipped from seo-overrides and data", () => {
  const read = (relative: string) => readFile(join(process.cwd(), relative), "utf8");

  it.each([
    "data/business-profile.json",
    "seo-overrides/business-profile.json",
    "seo-overrides/llms.txt",
    "seo-overrides/.well-known/llms.txt",
    "seo-overrides/ai-discovery.json"
  ])("%s has no stale internal note", async (path) => {
    const text = await read(path);
    for (const note of STALE_NOTES) expect(text, `${path}: ${note}`).not.toContain(note);
    expect(text).not.toContain("Live HTML JSON-LD still needs");
  });

  it.each([
    "seo-overrides/ai-discovery.json",
    "seo-overrides/llms.txt",
    "seo-overrides/.well-known/llms.txt",
    "seo-overrides/knowledge/index.html",
    "seo-overrides/guides/xitun-laundry-how-to-choose.html",
    "seo-overrides/guides/sheepskin-boot-cleaning.html",
    "seo-overrides/guides/down-clump-after-wash.html",
    "seo-overrides/guides/new-shoe-dye-ruboff.html"
  ])("%s does not point at 本頁 or 這頁", async (path) => {
    expect((await read(path)).match(DEICTIC)?.[0]).toBeUndefined();
  });

  it("keeps the two rewritten guides' description and JSON-LD standalone", async () => {
    for (const [path, lead] of [
      ["seo-overrides/guides/xitun-laundry-how-to-choose.html", "西屯洗衣店怎麼選？整理門市地址"],
      ["seo-overrides/guides/sheepskin-boot-cleaning.html", "雪靴怎麼洗？針對羊皮毛一體雪靴"]
    ] as const) {
      const html = await read(path);
      // meta description, og:description, twitter:description and the JSON-LD description
      expect(html.split(lead).length - 1, path).toBe(4);
    }
  });
});

describe("/campaign/ price rows", () => {
  it("marks every dollar price as 參考價 and 看過實品再報價", async () => {
    const html = await readFile(join(process.cwd(), "seo-overrides", "campaign", "index.html"), "utf8");
    const rows = [...html.matchAll(/<figcaption><span>([^<]*\$[^<]*)<\/span>/gu)].map((match) => match[1]);
    expect(rows.length).toBe(10);
    for (const row of rows) {
      expect(row, row).toContain("參考價");
      expect(row, row).toContain("看過實品再報價");
    }
    // No bare price may sit anywhere else in the visible text outside those rows.
    const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gu, "");
    for (const match of visible.matchAll(/\$\d+/gu)) {
      const around = visible.slice(Math.max(0, (match.index ?? 0) - 120), (match.index ?? 0) + 120);
      expect(around, match[0]).toContain("參考價");
    }
  });

  it("does not say 本頁 in the campaign banner copy", async () => {
    const html = await readFile(join(process.cwd(), "seo-overrides", "campaign", "index.html"), "utf8");
    expect(html).not.toMatch(DEICTIC);
  });
});
