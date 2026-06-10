import { describe, expect, test } from "bun:test";

import { assignComponentSlugs, slugifyComponentName } from "../internal";

describe("slugifyComponentName", () => {
  test("lowercases and hyphenates", () => {
    expect(slugifyComponentName("Frankfurt")).toBe("frankfurt");
    expect(slugifyComponentName("API / v2")).toBe("api-v2");
  });

  test("strips punctuation and collapses/trims hyphens", () => {
    expect(slugifyComponentName("US East (N. Virginia)")).toBe(
      "us-east-n-virginia",
    );
    expect(slugifyComponentName("Amsterdam, Netherlands - (AMS)")).toBe(
      "amsterdam-netherlands-ams",
    );
    expect(slugifyComponentName("  --weird--  ")).toBe("weird");
  });

  test("strips diacritics", () => {
    expect(slugifyComponentName("Zürich")).toBe("zurich");
    expect(slugifyComponentName("São Paulo")).toBe("sao-paulo");
  });

  test("falls back to 'component' when empty", () => {
    expect(slugifyComponentName("")).toBe("component");
    expect(slugifyComponentName("///")).toBe("component");
  });
});

describe("assignComponentSlugs", () => {
  test("assigns fresh slugs to new components", () => {
    const out = assignComponentSlugs({
      existing: [],
      incoming: [
        { upstreamComponentId: "a", name: "Frankfurt" },
        { upstreamComponentId: "b", name: "Stockholm" },
      ],
    });
    expect(out.get("a")).toEqual({ slug: "frankfurt", aliases: [] });
    expect(out.get("b")).toEqual({ slug: "stockholm", aliases: [] });
  });

  test("suffixes colliding slugs deterministically by upstream id", () => {
    const out = assignComponentSlugs({
      existing: [],
      incoming: [
        { upstreamComponentId: "b", name: "api" },
        { upstreamComponentId: "a", name: "API" },
      ],
    });
    // processed in upstream-id order: "a" → api, "b" → api-2
    expect(out.get("a")).toEqual({ slug: "api", aliases: [] });
    expect(out.get("b")).toEqual({ slug: "api-2", aliases: [] });
  });

  test("keeps slug while name is unchanged", () => {
    const out = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "Frankfurt",
          slug: "frankfurt",
          aliases: ["old-name"],
        },
      ],
      incoming: [{ upstreamComponentId: "a", name: "Frankfurt" }],
    });
    expect(out.get("a")).toEqual({ slug: "frankfurt", aliases: ["old-name"] });
  });

  test("on rename, pushes the old slug into aliases", () => {
    const out = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "Frankfurt",
          slug: "frankfurt",
          aliases: [],
        },
      ],
      incoming: [{ upstreamComponentId: "a", name: "EU Central" }],
    });
    expect(out.get("a")).toEqual({
      slug: "eu-central",
      aliases: ["frankfurt"],
    });
  });

  test("new component avoids colliding with another's alias", () => {
    const out = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "EU Central",
          slug: "eu-central",
          aliases: ["frankfurt"],
        },
      ],
      incoming: [
        { upstreamComponentId: "a", name: "EU Central" },
        { upstreamComponentId: "b", name: "Frankfurt" },
      ],
    });
    expect(out.get("a")).toEqual({
      slug: "eu-central",
      aliases: ["frankfurt"],
    });
    expect(out.get("b")).toEqual({ slug: "frankfurt-2", aliases: [] });
  });

  test("successive renames accumulate all old slugs in aliases", () => {
    // simulate A→B (first rename already happened)
    const afterFirst = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "EU Central",
          slug: "eu-central",
          aliases: ["frankfurt"],
        },
      ],
      incoming: [{ upstreamComponentId: "a", name: "EMEA Central" }],
    });
    const a = afterFirst.get("a")!;
    expect(a.slug).toBe("emea-central");
    expect(a.aliases).toContain("frankfurt");
    expect(a.aliases).toContain("eu-central");
    expect(a.aliases).toHaveLength(2);
  });

  test("rename back to original name restores old slug and keeps middle alias", () => {
    // A was "Frankfurt" → "EU Central", now renamed back to "Frankfurt"
    const out = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "EU Central",
          slug: "eu-central",
          aliases: ["frankfurt"],
        },
      ],
      incoming: [{ upstreamComponentId: "a", name: "Frankfurt" }],
    });
    const a = out.get("a")!;
    // reclaims "frankfurt" from own aliases
    expect(a.slug).toBe("frankfurt");
    // middle slug preserved as alias
    expect(a.aliases).toEqual(["eu-central"]);
  });

  test("cross-rename: A→B's name, B→A's name — both get suffixed to avoid alias collisions", () => {
    const out = assignComponentSlugs({
      existing: [
        { upstreamComponentId: "a", name: "API", slug: "api", aliases: [] },
        {
          upstreamComponentId: "b",
          name: "Gateway",
          slug: "gateway",
          aliases: [],
        },
      ],
      incoming: [
        { upstreamComponentId: "a", name: "Gateway" },
        { upstreamComponentId: "b", name: "API" },
      ],
    });
    const a = out.get("a")!;
    const b = out.get("b")!;
    // "a" processes first (upstream-id order): wants "gateway" but it's
    // reserved by existing b → gets "gateway-2", old slug "api" → alias
    expect(a.slug).toBe("gateway-2");
    expect(a.aliases).toEqual(["api"]);
    // "b" processes second: wants "api" but it's reserved as a's alias → "api-2"
    expect(b.slug).toBe("api-2");
    expect(b.aliases).toEqual(["gateway"]);
  });

  test("two new components with same name get stable suffixes", () => {
    const out = assignComponentSlugs({
      existing: [],
      incoming: [
        { upstreamComponentId: "c", name: "API" },
        { upstreamComponentId: "a", name: "API" },
        { upstreamComponentId: "b", name: "API" },
      ],
    });
    // upstream-id order: a, b, c
    expect(out.get("a")!.slug).toBe("api");
    expect(out.get("b")!.slug).toBe("api-2");
    expect(out.get("c")!.slug).toBe("api-3");
  });

  test("vanished component reserves its slug/aliases for future resolution", () => {
    // Component "a" exists but is absent from incoming (vanished upstream).
    // A new component "b" with the same name must not steal "a"'s slug.
    const out = assignComponentSlugs({
      existing: [
        {
          upstreamComponentId: "a",
          name: "API",
          slug: "api",
          aliases: ["old-api"],
        },
      ],
      incoming: [{ upstreamComponentId: "b", name: "API" }],
    });
    // "api" and "old-api" are reserved by the vanished "a"
    expect(out.get("b")!.slug).toBe("api-2");
    expect(out.get("b")!.aliases).toEqual([]);
    // "a" has no assignment (not in incoming)
    expect(out.has("a")).toBe(false);
  });
});
