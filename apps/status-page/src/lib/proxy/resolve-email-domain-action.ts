import type { Page } from "@openstatus/db/src/schema";
import { buildExternalPath } from "./build-external-path";
import { isOnGatePage } from "./is-on-gate-page";
import type { Action, ComposeInput } from "./types";

type Input = Pick<
  ComposeInput,
  | "route"
  | "pathname"
  | "host"
  | "isSelfHosted"
  | "authEmail"
  | "redirectParam"
  | "origin"
> & {
  page: Pick<Page, "slug" | "customDomain" | "accessType" | "authEmailDomains">;
};

export function resolveEmailDomainAction({
  route,
  page,
  pathname,
  host,
  isSelfHosted,
  authEmail,
  redirectParam,
  origin,
}: Input): Action | null {
  if (page.accessType !== "email-domain") return null;

  const emailDomain = authEmail?.split("@")[1];
  const isAuthorised = !!(
    emailDomain && page.authEmailDomains.includes(emailDomain)
  );
  const isOnLogin = isOnGatePage(pathname, route, "login");
  const needsCustomDomainRedirect =
    !isSelfHosted && !!page.customDomain && host !== `${page.slug}.stpg.dev`;

  if (!isOnLogin && !isAuthorised) {
    if (needsCustomDomainRedirect) {
      const leading = `/${page.customDomain}`;
      const redirect = pathname.startsWith(leading)
        ? pathname.slice(leading.length)
        : pathname;
      return {
        type: "redirect",
        url: new URL(
          `https://${page.customDomain}/login?redirect=${encodeURIComponent(redirect)}`,
        ),
        reason: "email-domain-gate-in-custom-domain",
      };
    }
    return {
      type: "redirect",
      url: new URL(
        `${origin}${buildExternalPath(route, "/login")}?redirect=${encodeURIComponent(pathname)}`,
      ),
      reason: "email-domain-gate-in",
    };
  }

  if (isOnLogin && isAuthorised) {
    if (needsCustomDomainRedirect) {
      return {
        type: "redirect",
        url: new URL(`https://${page.customDomain}${redirectParam ?? "/"}`),
        reason: "email-domain-gate-out-custom-domain",
      };
    }
    const target = redirectParam ?? buildExternalPath(route, "");
    return {
      type: "redirect",
      url: new URL(`${origin}${target}`),
      reason: "email-domain-gate-out",
    };
  }

  return null;
}
