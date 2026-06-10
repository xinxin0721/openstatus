import { describe, expect, test } from "bun:test";
import type { ResolvedRoute } from "../resolve-route";
import { resolveEmailDomainAction } from "./resolve-email-domain-action";

const pathnameRoute: ResolvedRoute = {
  type: "pathname",
  prefix: "acme",
  locale: "en",
  localeExplicit: true,
  rewritePath: "/acme/en",
};

const hostnameRoute: ResolvedRoute = {
  type: "hostname",
  prefix: "acme",
  locale: "en",
  localeExplicit: true,
  rewritePath: "/acme/en",
};

const customDomainRoute: ResolvedRoute = {
  type: "hostname",
  prefix: "status.acme.com",
  locale: "en",
  localeExplicit: true,
  rewritePath: "/status.acme.com/en",
};

const page = {
  slug: "acme",
  customDomain: "",
  accessType: "email-domain" as const,
  authEmailDomains: ["acme.com"],
};

const customDomainPage = {
  slug: "acme",
  customDomain: "status.acme.com",
  accessType: "email-domain" as const,
  authEmailDomains: ["acme.com"],
};

const defaults = {
  host: "localhost:3000",
  isSelfHosted: false,
};

describe("resolveEmailDomainAction", () => {
  test("non-email-domain page: passes (null)", () => {
    expect(
      resolveEmailDomainAction({
        ...defaults,
        route: pathnameRoute,
        page: { ...page, accessType: "public" as const },
        pathname: "/acme/en",
        authEmail: null,
        redirectParam: null,
        origin: "http://localhost:3000",
      }),
    ).toBeNull();
  });

  test("gate-in pathname: no email → redirect to /acme/login with redirect param", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en",
      authEmail: null,
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.pathname).toBe("/acme/login");
    expect(action?.url?.searchParams.get("redirect")).toBe("/acme/en");
  });

  test("gate-in pathname: deep path preserved in redirect param", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en/events/123",
      authEmail: null,
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.pathname).toBe("/acme/login");
    expect(action?.url?.searchParams.get("redirect")).toBe("/acme/en/events/123");
  });

  test("gate-in pathname: email domain mismatch → redirect with redirect param", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en",
      authEmail: "user@other.com",
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.searchParams.get("redirect")).toBe("/acme/en");
  });

  test("gate-in hostname: redirect to /login with redirect param", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "acme.localhost:3000",
      route: hostnameRoute,
      page,
      pathname: "/en",
      authEmail: null,
      redirectParam: null,
      origin: "http://acme.localhost:3000",
    });
    expect(action?.url?.pathname).toBe("/login");
    expect(action?.url?.searchParams.get("redirect")).toBe("/en");
  });

  test("gate-in custom-domain: redirects to https://{customDomain}/login", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "status.acme.com",
      route: customDomainRoute,
      page: customDomainPage,
      pathname: "/en",
      authEmail: null,
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in-custom-domain");
    expect(action?.url?.toString()).toBe(
      "https://status.acme.com/login?redirect=%2Fen",
    );
  });

  test("gate-in custom-domain skipped in self-hosted", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      isSelfHosted: true,
      host: "status.acme.com",
      route: pathnameRoute,
      page: customDomainPage,
      pathname: "/acme/en",
      authEmail: null,
      redirectParam: null,
      origin: "http://self.hosted",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.host).toBe("self.hosted");
  });

  test("gate-in custom-domain skipped when host is {slug}.stpg.dev", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "acme.stpg.dev",
      route: hostnameRoute,
      page: customDomainPage,
      pathname: "/en",
      authEmail: null,
      redirectParam: null,
      origin: "https://acme.stpg.dev",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.host).toBe("acme.stpg.dev");
  });

  test("gate-out pathname: authorised email on /login → /acme", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/login",
      authEmail: "user@acme.com",
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-out");
    expect(action?.url?.pathname).toBe("/acme");
  });

  test("gate-out hostname: authorised email on /login → /", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "acme.localhost:3000",
      route: hostnameRoute,
      page,
      pathname: "/login",
      authEmail: "user@acme.com",
      redirectParam: null,
      origin: "http://acme.localhost:3000",
    });
    expect(action?.url?.pathname).toBe("/");
  });

  test("gate-out pathname with redirectParam: honours the redirect target", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/login",
      authEmail: "user@acme.com",
      redirectParam: "/acme/en/events",
      origin: "http://localhost:3000",
    });
    expect(action?.url?.pathname).toBe("/acme/en/events");
  });

  test("gate-out hostname with redirectParam: honours the redirect target", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "acme.localhost:3000",
      route: hostnameRoute,
      page,
      pathname: "/login",
      authEmail: "user@acme.com",
      redirectParam: "/en/events",
      origin: "http://acme.localhost:3000",
    });
    expect(action?.url?.pathname).toBe("/en/events");
  });

  test("gate-out custom-domain: redirects to https://{customDomain}/", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "status.acme.com",
      route: customDomainRoute,
      page: customDomainPage,
      pathname: "/login",
      authEmail: "user@acme.com",
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-out-custom-domain");
    expect(action?.url?.toString()).toBe("https://status.acme.com/");
  });

  test("gate-out custom-domain: honours redirectParam", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      host: "status.acme.com",
      route: customDomainRoute,
      page: customDomainPage,
      pathname: "/login",
      authEmail: "user@acme.com",
      redirectParam: "/events",
      origin: "http://localhost:3000",
    });
    expect(action?.url?.toString()).toBe("https://status.acme.com/events");
  });

  test("authorised email off /login: passes (null)", () => {
    expect(
      resolveEmailDomainAction({
        ...defaults,
        route: pathnameRoute,
        page,
        pathname: "/acme/en",
        authEmail: "user@acme.com",
        redirectParam: null,
        origin: "http://localhost:3000",
      }),
    ).toBeNull();
  });

  test("unauthorised email on /login: passes (null — user already on gate)", () => {
    expect(
      resolveEmailDomainAction({
        ...defaults,
        route: pathnameRoute,
        page,
        pathname: "/acme/login",
        authEmail: "user@other.com",
        redirectParam: null,
        origin: "http://localhost:3000",
      }),
    ).toBeNull();
  });

  test("email without @ → treated as unauthorised", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en",
      authEmail: "malformed",
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
  });

  test("path ending in /some-login is NOT treated as /login (exact match)", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en/some-login",
      authEmail: null,
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-in");
    expect(action?.url?.pathname).toBe("/acme/login");
  });

  test("authorised email on /some-login is NOT gate-out (exact match)", () => {
    expect(
      resolveEmailDomainAction({
        ...defaults,
        route: pathnameRoute,
        page,
        pathname: "/acme/en/some-login",
        authEmail: "user@acme.com",
        redirectParam: null,
        origin: "http://localhost:3000",
      }),
    ).toBeNull();
  });

  test("gate-in with locale-prefixed login path: /acme/en/login recognised as gate", () => {
    expect(
      resolveEmailDomainAction({
        ...defaults,
        route: pathnameRoute,
        page,
        pathname: "/acme/en/login",
        authEmail: "user@other.com",
        redirectParam: null,
        origin: "http://localhost:3000",
      }),
    ).toBeNull();
  });

  test("gate-out with locale-prefixed login path: /acme/en/login triggers gate-out", () => {
    const action = resolveEmailDomainAction({
      ...defaults,
      route: pathnameRoute,
      page,
      pathname: "/acme/en/login",
      authEmail: "user@acme.com",
      redirectParam: null,
      origin: "http://localhost:3000",
    });
    expect(action?.reason).toBe("email-domain-gate-out");
  });
});
