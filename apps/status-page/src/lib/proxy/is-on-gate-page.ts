import type { ResolvedRoute } from "../resolve-route";
import { buildExternalPath } from "./build-external-path";

/**
 * Exact-match check for whether the user is on a gate page (`/login` or
 * `/restricted`). Replaces the previous `endsWith` pattern, which also matched
 * unrelated paths like `/acme/en/some-login`.
 *
 * Accounts for both locale-less and locale-prefixed variants:
 *   - pathname routing: `/{prefix}/{segment}` or `/{prefix}/{locale}/{segment}`
 *   - hostname routing: `/{segment}` or `/{locale}/{segment}`
 */
export function isOnGatePage(
  pathname: string,
  route: Pick<ResolvedRoute, "type" | "prefix" | "locale">,
  segment: string,
): boolean {
  const withoutLocale = buildExternalPath(route, `/${segment}`);
  const withLocale = buildExternalPath(route, `/${route.locale}/${segment}`);
  const normalised =
    pathname.endsWith("/") && pathname.length > 1
      ? pathname.slice(0, -1)
      : pathname;
  return normalised === withoutLocale || normalised === withLocale;
}
