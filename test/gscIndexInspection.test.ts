import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  DEFAULT_INSPECTION_CONCURRENCY,
  fetchSitemapPageUrls,
  indexInspectionPath,
  inspectUrls,
  parseConcurrencyOption,
  parseSitemapPageUrls,
  recordIndexInspection,
  sitemapPageUrls
} from "../src/gscIndexInspection";

// Same discipline as gscSearchAnalytics.test.ts: unmeasured must never read as
// zero, and "indexed" must count only Google's indexed states — the word
// "indexed" also appears inside "Crawled - currently not indexed", which is
// the opposite claim.

const CONFIGURED = {
  GSC_CLIENT_ID: "client",
  GSC_CLIENT_SECRET: "secret",
  GSC_REFRESH_TOKEN: "refresh",
  GSC_SITE_URL: "sc-domain:example.com"
} as NodeJS.ProcessEnv;

function stubFetch(byUrl: Record<string, unknown>) {
  return (async (url: string | URL, init?: RequestInit) => {
    const target = String(url);
    if (target.includes("oauth2.googleapis.com")) {
      return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body ?? "{}"));
    const inspected = body.inspectionUrl as string;
    const result = byUrl[inspected];
    if (result === undefined) {
      return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 });
    }
    return new Response(
      JSON.stringify({ inspectionResult: { indexStatusResult: result } }),
      { status: 200 }
    );
  }) as unknown as typeof fetch;
}

describe("gsc url-inspection reader", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "gsc-index-"));
    await mkdir(join(root, "docs"), { recursive: true });
    await mkdir(join(root, "data", "insights", "gsc-index"), { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("refuses to run when the read side is not configured", async () => {
    await expect(
      inspectUrls({ urls: ["https://example.com/"], env: {} as NodeJS.ProcessEnv, fetchImpl: stubFetch({}) })
    ).rejects.toThrow(/not configured/);
  });

  it("reads page URLs from the sitemap and leaves image URLs out", async () => {
    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<?xml version="1.0"?><urlset>
        <url><loc>https://example.com/</loc></url>
        <url><loc>https://example.com/guides/a.html</loc></url>
        <url><loc>https://example.com/assets/services/hero.png</loc></url>
      </urlset>`
    );
    expect(sitemapPageUrls(root)).toEqual(["https://example.com/", "https://example.com/guides/a.html"]);
  });

  it("counts only truly indexed states, not 'currently not indexed' ones", async () => {
    // Mutation guard: loosening the indexed matcher to a bare /indexed/i match
    // makes this go red, because "Crawled - currently not indexed" contains
    // the word "indexed" while meaning the opposite.
    const report = await inspectUrls({
      urls: ["https://example.com/", "https://example.com/a.html", "https://example.com/b.html"],
      env: CONFIGURED,
      fetchImpl: stubFetch({
        "https://example.com/": { verdict: "PASS", coverageState: "Submitted and indexed" },
        "https://example.com/a.html": {
          verdict: "NEUTRAL",
          coverageState: "Crawled - currently not indexed"
        },
        "https://example.com/b.html": {
          verdict: "NEUTRAL",
          coverageState: "Discovered - currently not indexed"
        }
      }),
      now: new Date("2026-08-21T02:00:00Z")
    });
    expect(report.total).toBe(3);
    expect(report.indexed_count).toBe(1);
    expect(report.states).toEqual({
      "Submitted and indexed": 1,
      "Crawled - currently not indexed": 1,
      "Discovered - currently not indexed": 1
    });
  });

  it("keeps a failed inspection as an ERROR row instead of dropping the URL", async () => {
    const report = await inspectUrls({
      urls: ["https://example.com/", "https://example.com/missing.html"],
      env: CONFIGURED,
      fetchImpl: stubFetch({
        "https://example.com/": { verdict: "PASS", coverageState: "Submitted and indexed" }
      }),
      now: new Date("2026-08-21T02:00:00Z")
    });
    expect(report.total).toBe(2);
    const failed = report.rows.find((row) => row.url.endsWith("missing.html"));
    expect(failed?.verdict).toBe("ERROR");
    expect(failed?.error).toMatch(/429/);
    expect(report.indexed_count).toBe(1);
  });

  it("records the report keyed by the inspection date", async () => {
    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<urlset><url><loc>https://example.com/</loc></url></urlset>`
    );
    const { report, path } = await recordIndexInspection({
      root,
      env: CONFIGURED,
      fetchImpl: stubFetch({
        "https://example.com/": { verdict: "PASS", coverageState: "Submitted and indexed" }
      }),
      now: new Date("2026-08-21T02:00:00Z")
    });
    expect(path).toBe(indexInspectionPath(report.date, root));
    const saved = JSON.parse(await readFile(path, "utf8"));
    expect(saved.total).toBe(1);
    expect(saved.indexed_count).toBe(1);
    expect(saved.rows[0].url).toBe("https://example.com/");
  });

  it("fetches page URLs from a remote sitemapUrl when provided", async () => {
    const remoteSitemap = `<?xml version="1.0"?><urlset>
      <url><loc>https://example.com/</loc></url>
      <url><loc>https://example.com/guides/remote.html</loc></url>
      <url><loc>https://example.com/guides/remote.html</loc></url>
      <url><loc>https://example.com/assets/pic.webp</loc></url>
    </urlset>`;
    const baseFetch = stubFetch({
      "https://example.com/": { verdict: "PASS", coverageState: "Submitted and indexed" },
      "https://example.com/guides/remote.html": {
        verdict: "NEUTRAL",
        coverageState: "Crawled - currently not indexed"
      }
    });
    const remoteFetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url) === "https://example.com/sitemap.xml") {
        return new Response(remoteSitemap, { status: 200 });
      }
      return baseFetch(url, init);
    }) as unknown as typeof fetch;

    const { report, path } = await recordIndexInspection({
      root,
      sitemapUrl: "https://example.com/sitemap.xml",
      env: CONFIGURED,
      fetchImpl: remoteFetch,
      now: new Date("2026-08-21T02:00:00Z")
    });
    expect(report.total).toBe(2);
    expect(report.indexed_count).toBe(1);
    expect(report.rows.map((row) => row.url)).toEqual([
      "https://example.com/",
      "https://example.com/guides/remote.html"
    ]);
    const saved = JSON.parse(await readFile(path, "utf8"));
    expect(saved.total).toBe(2);
  });

  it("uses default concurrency 8 for inspectUrls", async () => {
    expect(DEFAULT_INSPECTION_CONCURRENCY).toBe(8);
    const urls = Array.from({ length: 16 }, (_, idx) => `https://example.com/p${idx}.html`);
    let active = 0;
    let maxActive = 0;
    let releaseFirstWave!: () => void;
    const firstWaveGate = new Promise<void>((resolve) => {
      releaseFirstWave = resolve;
    });
    const safetyTimer = setTimeout(releaseFirstWave, 200);
    const concurrentFetch = (async (url: string | URL) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (maxActive >= DEFAULT_INSPECTION_CONCURRENCY) {
        releaseFirstWave();
      }
      await firstWaveGate;
      active -= 1;
      return new Response(
        JSON.stringify({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" } } }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const report = await inspectUrls({ urls, env: CONFIGURED, fetchImpl: concurrentFetch });
    clearTimeout(safetyTimer);
    expect(report.total).toBe(16);
    expect(report.indexed_count).toBe(16);
    expect(maxActive).toBe(DEFAULT_INSPECTION_CONCURRENCY);
  });

  it("turns malformed or failing response.json() and response.text() into ERROR rows without aborting the batch", async () => {
    const faultyFetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.inspectionUrl === "https://example.com/bad-json.html") {
        return new Response("not-json", { status: 200 });
      }
      if (body.inspectionUrl === "https://example.com/bad-err-stream.html") {
        return {
          ok: false,
          status: 429,
          text: async () => {
            throw new Error("stream aborted");
          }
        } as unknown as Response;
      }
      return new Response(
        JSON.stringify({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" } } }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const report = await inspectUrls({
      urls: [
        "https://example.com/ok.html",
        "https://example.com/bad-json.html",
        "https://example.com/bad-err-stream.html"
      ],
      env: CONFIGURED,
      fetchImpl: faultyFetch
    });
    expect(report.total).toBe(3);
    expect(report.indexed_count).toBe(1);
    const badJson = report.rows.find((row) => row.url.endsWith("bad-json.html"));
    expect(badJson?.verdict).toBe("ERROR");
    expect(badJson?.coverage_state).toBe("inspection-failed");
    const badStream = report.rows.find((row) => row.url.endsWith("bad-err-stream.html"));
    expect(badStream?.verdict).toBe("ERROR");
    expect(badStream?.error).toMatch(/429/);
    expect(badStream?.error).toMatch(/stream aborted/);
  });

  it("refuses to overwrite an existing daily report when all URL inspections fail", async () => {
    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<urlset><url><loc>https://example.com/</loc></url></urlset>`
    );
    const existingPath = indexInspectionPath("2026-08-21", root);
    await writeFile(existingPath, JSON.stringify({ sentinel: "keep-me", indexed_count: 1 }));

    await expect(
      recordIndexInspection({
        root,
        env: CONFIGURED,
        fetchImpl: stubFetch({}),
        now: new Date("2026-08-21T02:00:00Z")
      })
    ).rejects.toThrow(/refusing to overwrite/);

    const preserved = JSON.parse(await readFile(existingPath, "utf8"));
    expect(preserved.sentinel).toBe("keep-me");
    expect(await readdir(join(root, "data", "insights", "gsc-index"))).toEqual(["2026-08-21.json"]);
  });

  it("refuses to overwrite existing daily report on empty local sitemap or HTTP 200 missing indexStatusResult", async () => {
    await writeFile(join(root, "docs", "sitemap.xml"), `<urlset/>`);
    const existingPath = indexInspectionPath("2026-08-21", root);
    await writeFile(existingPath, JSON.stringify({ sentinel: "keep-empty", indexed_count: 1 }));

    await expect(
      recordIndexInspection({
        root,
        env: CONFIGURED,
        fetchImpl: stubFetch({}),
        now: new Date("2026-08-21T02:00:00Z")
      })
    ).rejects.toThrow(/refusing to overwrite/);

    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<urlset><url><loc>https://example.com/</loc></url></urlset>`
    );
    const emptyPayloadFetch = (async (url: string | URL) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as unknown as typeof fetch;

    await expect(
      recordIndexInspection({
        root,
        env: CONFIGURED,
        fetchImpl: emptyPayloadFetch,
        now: new Date("2026-08-21T02:00:00Z")
      })
    ).rejects.toThrow(/refusing to overwrite/);

    const preserved = JSON.parse(await readFile(existingPath, "utf8"));
    expect(preserved.sentinel).toBe("keep-empty");
  });

  it("treats array indexStatusResult as ERROR and refuses overwrite", async () => {
    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<urlset><url><loc>https://example.com/</loc></url></urlset>`
    );
    const existingPath = indexInspectionPath("2026-08-21", root);
    await writeFile(existingPath, JSON.stringify({ sentinel: "keep-array", indexed_count: 1 }));

    const arrayPayloadFetch = (async (url: string | URL) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      return new Response(JSON.stringify({ inspectionResult: { indexStatusResult: [] } }), { status: 200 });
    }) as unknown as typeof fetch;

    await expect(
      recordIndexInspection({
        root,
        env: CONFIGURED,
        fetchImpl: arrayPayloadFetch,
        now: new Date("2026-08-21T02:00:00Z")
      })
    ).rejects.toThrow(/refusing to overwrite/);

    const preserved = JSON.parse(await readFile(existingPath, "utf8"));
    expect(preserved.sentinel).toBe("keep-array");
  });

  it("rejects empty indexStatusResult object {} and counts verdict=PASS missing coverageState as indexed", async () => {
    await writeFile(
      join(root, "docs", "sitemap.xml"),
      `<urlset><url><loc>https://example.com/</loc></url></urlset>`
    );
    const existingPath = indexInspectionPath("2026-08-21", root);
    await writeFile(existingPath, JSON.stringify({ sentinel: "keep-obj", indexed_count: 1 }));

    const emptyObjFetch = (async (url: string | URL) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      return new Response(JSON.stringify({ inspectionResult: { indexStatusResult: {} } }), { status: 200 });
    }) as unknown as typeof fetch;

    await expect(
      recordIndexInspection({
        root,
        env: CONFIGURED,
        fetchImpl: emptyObjFetch,
        now: new Date("2026-08-21T02:00:00Z")
      })
    ).rejects.toThrow(/refusing to overwrite/);

    const passOnlyReport = await inspectUrls({
      urls: ["https://example.com/"],
      env: CONFIGURED,
      fetchImpl: stubFetch({ "https://example.com/": { verdict: "PASS" } })
    });
    expect(passOnlyReport.indexed_count).toBe(1);
    expect(passOnlyReport.rows[0]?.verdict).toBe("PASS");

    const passNotIndexedReport = await inspectUrls({
      urls: ["https://example.com/not-indexed.html"],
      env: CONFIGURED,
      fetchImpl: stubFetch({
        "https://example.com/not-indexed.html": { verdict: "PASS", coverageState: "Crawled - currently not indexed" }
      })
    });
    expect(passNotIndexedReport.indexed_count).toBe(0);
    expect(passNotIndexedReport.rows[0]?.coverage_state).toBe("Crawled - currently not indexed");

    const coverageOnlyReport = await inspectUrls({
      urls: ["https://example.com/coverage-only.html"],
      env: CONFIGURED,
      fetchImpl: stubFetch({
        "https://example.com/coverage-only.html": { coverageState: "Submitted and indexed" }
      })
    });
    expect(coverageOnlyReport.indexed_count).toBe(1);
    expect(coverageOnlyReport.rows[0]?.verdict).toBe("VERDICT_UNSPECIFIED");
    expect(coverageOnlyReport.rows[0]?.coverage_state).toBe("Submitted and indexed");
  });

  it("preserves sitemap URL order even when later requests finish earlier", async () => {
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const orderFetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.inspectionUrl === "https://example.com/slow.html") {
        await slowGate;
      } else {
        releaseSlow();
      }
      return new Response(
        JSON.stringify({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" } } }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const report = await inspectUrls({
      urls: ["https://example.com/slow.html", "https://example.com/fast.html"],
      env: CONFIGURED,
      fetchImpl: orderFetch
    });
    expect(report.rows.map((row) => row.url)).toEqual([
      "https://example.com/slow.html",
      "https://example.com/fast.html"
    ]);
  });

  it("aborts a stalled per-URL inspection request via AbortSignal.timeout without aborting the batch", async () => {
    const stallFetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.inspectionUrl === "https://example.com/stall.html") {
        return await new Promise<Response>((_, reject) => {
          const sig = init?.signal;
          if (!sig) return;
          if (sig.aborted) {
            reject(sig.reason ?? new Error("aborted"));
            return;
          }
          sig.addEventListener("abort", () => reject(sig.reason ?? new Error("aborted")), { once: true });
        });
      }
      return new Response(
        JSON.stringify({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" } } }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const report = await inspectUrls({
      urls: ["https://example.com/ok.html", "https://example.com/stall.html"],
      env: CONFIGURED,
      fetchImpl: stallFetch,
      requestTimeoutMs: 25
    });
    expect(report.total).toBe(2);
    expect(report.indexed_count).toBe(1);
    const stalled = report.rows.find((row) => row.url.endsWith("stall.html"));
    expect(stalled?.verdict).toBe("ERROR");
    expect(stalled?.coverage_state).toBe("inspection-failed");
  });

  it("decodes XML entities in one pass, handles CDATA/namespaces/interleaved preamble, and excludes image:loc", async () => {
    expect(
      parseSitemapPageUrls(
        `<?xml version="1.0"?><!-- Migrated from <sitemapindex> --><s:urlset xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9"><s:url><s:loc>https://example.com/search?a=1&amp;b=2&amp;c=&#38;amp;</s:loc></s:url></s:urlset>`
      )
    ).toEqual(["https://example.com/search?a=1&b=2&c=&amp;"]);
    expect(
      parseSitemapPageUrls(
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc>https://example.com/a</loc><image:loc>https://example.com/hero.jpg?v=2</image:loc></url><url><loc><![CDATA[https://example.com/b?x=1&amp;raw=1]]></loc></url></urlset>`
      )
    ).toEqual(["https://example.com/a", "https://example.com/b?x=1&amp;raw=1"]);
    expect(
      parseSitemapPageUrls(
        `<s:urlset xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:p="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><s:url><s:loc>https://example.com/a</s:loc><image:loc>https://example.com/hero.jpg?v=2</image:loc></s:url><s:url><p:loc>https://example.com/b</p:loc></s:url></s:urlset>`
      )
    ).toEqual(["https://example.com/a", "https://example.com/b"]);
    expect(
      parseSitemapPageUrls(
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><!--pages--><url><loc>https://example.com/a</loc></url><url xmlns:p="http://www.sitemaps.org/schemas/sitemap/0.9"><p:loc>https://example.com/b</p:loc></url><url data-note="xmlns='urn:memo'"><loc>https://example.com/c</loc></url><url><loc>https://example.com/hero.jpg?v=2</loc></url><url><loc>https://example.com/guide?preview=hero.jpg</loc></url></urlset><!--end-->`
      )
    ).toEqual([
      "https://example.com/a",
      "https://example.com/b",
      "https://example.com/c",
      "https://example.com/guide?preview=hero.jpg"
    ]);
    expect(() =>
      parseSitemapPageUrls(`<urlset><url><loc>https://example.com/a</loc></url><url><lastmod>2026-12-14</lastmod></url></urlset>`)
    ).toThrow(/Malformed sitemap XML/);
    expect(() =>
      parseSitemapPageUrls(`<urlset><url><loc>https://example.com/a</loc></url><url><loc>https://example.com/b</url></urlset>`)
    ).toThrow(/Malformed sitemap XML/);
    expect(() =>
      parseSitemapPageUrls(
        `<urlset><url><loc>https://example.com/a</loc></url><url xmlns="" xmlns="urn:other"><loc>https://example.com/b</loc></url></urlset>`
      )
    ).toThrow(/duplicate attribute/);
    expect(() =>
      parseSitemapPageUrls(`<urlset><url><loc>https://example.com/a</loc></url>`)
    ).toThrow(/Truncated sitemap XML/);
    expect(() =>
      parseSitemapPageUrls(
        `<!DOCTYPE sitemapindex [<!ELEMENT sitemapindex ANY>]><?build ok?><sitemapindex><sitemap><loc>https://example.com/sub.xml</loc></sitemap></sitemapindex>`
      )
    ).toThrow(/sitemapindex/);

    const indexFetch = (async (url: string | URL) => {
      const target = String(url);
      if (target === "https://example.com/sitemap.xml") {
        return new Response(
          `<!DOCTYPE sitemapindex [<!ELEMENT sitemapindex ANY>]><?build ok?><sitemapindex><sitemap><loc>https://example.com/sub.xml.gz</loc></sitemap><sitemap><loc>https://example.com/images.xml</loc></sitemap></sitemapindex>`,
          { status: 200 }
        );
      }
      if (target === "https://example.com/sub.xml.gz") {
        const gz = gzipSync(
          Buffer.from(`<urlset><url><loc>https://example.com/p?x=1&amp;y=2</loc></url></urlset>`, "utf8")
        );
        return new Response(gz, { status: 200, headers: { "Content-Type": "application/gzip" } });
      }
      if (target === "https://example.com/images.xml") {
        return new Response(
          `<urlset><url><loc>https://example.com/hero.jpg</loc></url><url><loc>https://example.com/hero.avif</loc></url><url><loc>https://example.com/anim.gif</loc></url></urlset>`,
          { status: 200 }
        );
      }
      if (target === "https://example.com/index-with-empty-child.xml") {
        return new Response(
          `<sitemapindex><sitemap><loc>https://example.com/sub.xml.gz</loc></sitemap><sitemap><loc>https://example.com/empty.xml</loc></sitemap></sitemapindex>`,
          { status: 200 }
        );
      }
      if (target === "https://example.com/404.xml") {
        return new Response("not found", { status: 404 });
      }
      if (target === "https://example.com/empty.xml") {
        return new Response(`<urlset></urlset>`, { status: 200 });
      }
      throw new Error("network down");
    }) as unknown as typeof fetch;

    await expect(fetchSitemapPageUrls("https://example.com/sitemap.xml", indexFetch)).resolves.toEqual([
      "https://example.com/p?x=1&y=2"
    ]);
    await expect(fetchSitemapPageUrls("https://example.com/404.xml", indexFetch)).rejects.toThrow(/HTTP 404/);
    await expect(fetchSitemapPageUrls("https://example.com/empty.xml", indexFetch)).rejects.toThrow(/no page URLs/);
    await expect(fetchSitemapPageUrls("https://example.com/index-with-empty-child.xml", indexFetch)).rejects.toThrow(/no page URLs/);
    await expect(fetchSitemapPageUrls("https://example.com/err.xml", indexFetch)).rejects.toThrow(/network down/);
  });

  it("validates --concurrency option strictly as a bounded positive integer", () => {
    expect(parseConcurrencyOption(undefined)).toBeUndefined();
    expect(parseConcurrencyOption("8")).toBe(8);
    for (const bad of ["0", "-2", "abc", "2.5", "", "33", "9".repeat(309)]) {
      expect(() => parseConcurrencyOption(bad)).toThrow(/Invalid --concurrency/);
    }
  });
});
