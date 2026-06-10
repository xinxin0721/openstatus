import type { notification } from "@openstatus/db/src/schema";

type NotificationRow = typeof notification.$inferSelect;

/**
 * SHA-256 fingerprint truncated to 16 hex chars. Same scheme as
 * `integration/snapshot.ts` — irreversible but stable, so
 * `changed_fields` still detects credential rotations.
 *
 * Uses Web Crypto for Edge-safety.
 */
async function fingerprint(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

// safe because provider name is always the data key for simple-value providers
const SIMPLE_PROVIDERS = new Set([
  "discord",
  "email",
  "google-chat",
  "pagerduty",
  "slack",
  "sms",
  "whatsapp",
]);

async function sanitizeData(
  provider: string,
  raw: string,
): Promise<string> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "{}";
  }

  if (SIMPLE_PROVIDERS.has(provider)) {
    const val = parsed[provider];
    if (typeof val === "string" && val.length > 0) {
      parsed[provider] = await fingerprint(val);
    }
    return JSON.stringify(parsed);
  }

  switch (provider) {
    case "grafana-oncall":
    case "ms-teams": {
      const inner = parsed[provider];
      if (inner && typeof inner === "object") {
        const obj = inner as Record<string, unknown>;
        if (typeof obj.webhookUrl === "string") {
          obj.webhookUrl = await fingerprint(obj.webhookUrl);
        }
      }
      break;
    }

    case "ntfy": {
      const inner = parsed.ntfy;
      if (inner && typeof inner === "object") {
        const obj = inner as Record<string, unknown>;
        if (typeof obj.token === "string" && obj.token.length > 0) {
          obj.token = await fingerprint(obj.token);
        }
      }
      break;
    }

    case "opsgenie": {
      const inner = parsed.opsgenie;
      if (inner && typeof inner === "object") {
        const obj = inner as Record<string, unknown>;
        if (typeof obj.apiKey === "string") {
          obj.apiKey = await fingerprint(obj.apiKey);
        }
      }
      break;
    }

    case "telegram":
      break;

    case "webhook": {
      const inner = parsed.webhook;
      if (inner && typeof inner === "object") {
        const obj = inner as Record<string, unknown>;
        if (typeof obj.endpoint === "string") {
          obj.endpoint = await fingerprint(obj.endpoint);
        }
        if (Array.isArray(obj.headers)) {
          obj.headers = await Promise.all(
            obj.headers.map(async (h: unknown) => {
              if (
                h &&
                typeof h === "object" &&
                "key" in h &&
                "value" in h
              ) {
                const header = h as { key: string; value: string };
                return {
                  key: header.key,
                  value: await fingerprint(header.value),
                };
              }
              return h;
            }),
          );
        }
      }
      break;
    }
  }

  return JSON.stringify(parsed);
}

/**
 * Audit-safe view of a notification row. Replaces sensitive values
 * inside `data` (webhook URLs, tokens, API keys, phone numbers, email
 * addresses, header values) with irreversible SHA-256 fingerprints.
 *
 * Non-sensitive fields (`provider`, `name`, `id`, timestamps) pass
 * through unchanged so auditors can still see *what* changed without
 * accessing the raw credential.
 */
export async function snapshotNotification(row: NotificationRow) {
  const { data: rawData, ...rest } = row;
  const sanitizedData = await sanitizeData(rest.provider, rawData ?? "{}");
  return { ...rest, data: sanitizedData };
}
