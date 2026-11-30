import { createHash } from "node:crypto";
import { z } from "zod";
import { parseMoney } from "./finance";

export const SIMPLEFIN_HOSTS = [
  "bridge.simplefin.org",
  "beta-bridge.simplefin.org",
];
export type SimplefinCode =
  | "invalid_token"
  | "claim_rejected"
  | "access_rejected"
  | "subscription_required"
  | "rate_limited"
  | "unavailable"
  | "invalid_payload"
  | "setup_required"
  | "already_connected";
const messages: Record<SimplefinCode, string> = {
  invalid_token:
    "Use a new setup token from SimpleFIN Bridge. Only its HTTPS Bridge endpoints are supported.",
  claim_rejected:
    "SimpleFIN could not claim this token. It may already have been used. Disable it in SimpleFIN and create a new token.",
  access_rejected:
    "SimpleFIN access was rejected or revoked. Reconnect using a new setup token.",
  subscription_required:
    "SimpleFIN requires an active subscription. Check your SimpleFIN account.",
  rate_limited: "SimpleFIN is limiting requests. Wait before checking again.",
  unavailable:
    "Cannot reach SimpleFIN. Check the server's network access and try again later. If a token claim was interrupted, disable that token and create a new one.",
  invalid_payload:
    "SimpleFIN returned data this app could not read. Your previous account snapshot was preserved.",
  setup_required:
    "Bank connections need server configuration before they can be used.",
  already_connected:
    "This SimpleFIN access is already connected to your household.",
};
export class SimplefinError extends Error {
  constructor(public code: SimplefinCode) {
    super(messages[code]);
    this.name = "SimplefinError";
  }
}
export function simplefinMessage(code: string | null) {
  return code && code in messages ? messages[code as SimplefinCode] : null;
}
export type SimplefinTransport = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;
function trustedUrl(value: string, credentials: boolean) {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !SIMPLEFIN_HOSTS.includes(url.hostname) ||
      (url.port && url.port !== "443") ||
      url.hash ||
      url.search
    )
      throw new Error();
    if (credentials) {
      if (
        !url.username ||
        !url.password ||
        url.pathname.replace(/\/$/, "") !== "/simplefin" ||
        decodeURIComponent(url.username).includes(":")
      )
        throw new Error();
      decodeURIComponent(url.password);
    } else if (
      url.username ||
      url.password ||
      !/^\/simplefin\/claim\/[^/]+\/?$/.test(url.pathname)
    )
      throw new Error();
    return url;
  } catch {
    throw new SimplefinError("invalid_token");
  }
}
export function claimUrlFromToken(token: string) {
  const normalized = token
    .trim()
    .replace(/\s/g, "")
    .replaceAll("-", "+")
    .replaceAll("_", "/");
  if (normalized.length > 6000 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(normalized))
    throw new SimplefinError("invalid_token");
  const bytes = Buffer.from(normalized, "base64");
  if (
    bytes.toString("base64").replace(/=+$/, "") !==
    normalized.replace(/=+$/, "")
  )
    throw new SimplefinError("invalid_token");
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SimplefinError("invalid_token");
  }
  return trustedUrl(decoded, false).toString();
}
async function boundedText(response: Response, max: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new SimplefinError("invalid_payload");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new SimplefinError("invalid_payload");
      }
      chunks.push(value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    );
  } catch (error) {
    if (error instanceof SimplefinError) throw error;
    throw new SimplefinError("invalid_payload");
  } finally {
    reader.releaseLock();
  }
}
async function request(
  url: string,
  init: RequestInit,
  transport: SimplefinTransport,
) {
  try {
    return await transport(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SimplefinError("unavailable");
  }
}
export async function claimSimplefinToken(
  token: string,
  transport: SimplefinTransport = fetch,
) {
  const response = await request(
    claimUrlFromToken(token),
    { method: "POST", headers: { Accept: "text/plain" } },
    transport,
  );
  if (response.status === 403) throw new SimplefinError("claim_rejected");
  if (response.status === 429) throw new SimplefinError("rate_limited");
  if (!response.ok) throw new SimplefinError("unavailable");
  return trustedUrl(
    (await boundedText(response, 4096)).trim(),
    true,
  ).toString();
}
export function sanitizeProviderText(value: string) {
  return value
    .replace(/https?:\/\/\S+/gi, "[link removed]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}
const epochSeconds = z.number().int().min(0).max(4102444800);
const transactionSchema = z.object({
  id: z.string().min(1).max(300),
  posted: epochSeconds,
  amount: z.string().max(80),
  description: z.string().max(10_000),
  pending: z.boolean().optional(),
});
const payloadSchema = z.object({
  errors: z.array(z.string().max(10_000)).max(50).optional().default([]),
  errlist: z
    .array(z.object({ msg: z.string().max(10_000) }))
    .max(50)
    .optional()
    .default([]),
  accounts: z
    .array(
      z.object({
        id: z.string().min(1).max(300),
        name: z.string().min(1).max(300),
        conn_id: z.string().max(300).optional(),
        org: z
          .object({
            domain: z.string().max(200).optional(),
            name: z.string().max(300).optional(),
          })
          .optional(),
        currency: z.string().min(1).max(200),
        balance: z.string().max(80),
        "available-balance": z.string().max(80).optional(),
        "balance-date": epochSeconds,
        transactions: z.array(transactionSchema).max(10_000).optional(),
      }),
    )
    .max(500),
});
export type SimplefinAccount = {
  providerKey: string;
  name: string;
  institution: string;
  currency: string;
  balanceCents: number | null;
  balanceAsOf: string | null;
};
export type SimplefinActivityPreview = {
  from: string;
  through: string;
  received: number;
  rows: {
    account: string;
    institution: string;
    date: string;
    description: string;
    amountCents: number;
  }[];
};
export type SimplefinFeed = {
  from: string;
  through: string;
  accounts: SimplefinAccount[];
  errors: string[];
  entries: {
    providerRef: string;
    externalId: string;
    posted: number;
    date: string;
    description: string;
    amountCents: number;
  }[];
};
export function simplefinAccountRef(providerKey: string) {
  return createHash("sha256").update(providerKey).digest("hex");
}
export function simplefinCents(value: string) {
  if (!/^[+-]?\d+(\.\d+)?$/.test(value))
    throw new SimplefinError("invalid_payload");
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^[+-]/, "").split(".");
  if (fraction.slice(2).replace(/0/g, ""))
    throw new SimplefinError("invalid_payload");
  try {
    return (
      (negative ? -1 : 1) *
      parseMoney(
        `${whole}${fraction ? "." + fraction.slice(0, 2).padEnd(2, "0") : ""}`,
      )
    );
  } catch {
    throw new SimplefinError("invalid_payload");
  }
}
async function fetchSimplefinPayload(
  accessUrl: string,
  params: Record<string, string>,
  limit: number,
  transport: SimplefinTransport,
) {
  const url = trustedUrl(accessUrl, true);
  const authorization =
    "Basic " +
    Buffer.from(
      `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`,
    ).toString("base64");
  url.username = "";
  url.password = "";
  url.pathname = url.pathname.replace(/\/$/, "") + "/accounts";
  url.search = new URLSearchParams(params).toString();
  const response = await request(
    url.toString(),
    {
      method: "GET",
      headers: { Authorization: authorization, Accept: "application/json" },
    },
    transport,
  );
  if (response.status === 403 || response.status === 401)
    throw new SimplefinError("access_rejected");
  if (response.status === 402)
    throw new SimplefinError("subscription_required");
  if (response.status === 429) throw new SimplefinError("rate_limited");
  if (!response.ok) throw new SimplefinError("unavailable");
  try {
    return payloadSchema.parse(JSON.parse(await boundedText(response, limit)));
  } catch (error) {
    if (error instanceof SimplefinError) throw error;
    throw new SimplefinError("invalid_payload");
  }
}

function accountSummary(payload: z.infer<typeof payloadSchema>) {
  const accounts = payload.accounts.map((a): SimplefinAccount => ({
    providerKey: JSON.stringify([a.conn_id || a.org?.domain || "", a.id]),
    name: sanitizeProviderText(a.name),
    institution: sanitizeProviderText(
      a.org?.name || a.org?.domain || "SimpleFIN",
    ),
    currency: a.currency,
    balanceCents: a.currency === "USD" ? simplefinCents(a.balance) : null,
    balanceAsOf: a["balance-date"]
      ? new Date(a["balance-date"] * 1000).toISOString()
      : null,
  }));
  if (new Set(accounts.map((a) => a.providerKey)).size !== accounts.length)
    throw new SimplefinError("invalid_payload");
  return {
    accounts,
    errors: [
      ...new Set(
        [...payload.errors, ...payload.errlist.map((e) => e.msg)].map(
          sanitizeProviderText,
        ),
      ),
    ].slice(0, 20),
  };
}

export async function fetchSimplefinAccounts(
  accessUrl: string,
  transport: SimplefinTransport = fetch,
) {
  return accountSummary(
    await fetchSimplefinPayload(
      accessUrl,
      { "balances-only": "1" },
      1_048_576,
      transport,
    ),
  );
}

export async function fetchSimplefinFeed(
  accessUrl: string,
  now: Date,
  transport: SimplefinTransport = fetch,
): Promise<SimplefinFeed> {
  const secondsPerDay = 86_400;
  const end = Math.floor(now.getTime() / 1000) + 1;
  const start =
    Math.floor((end - 1) / secondsPerDay) * secondsPerDay - 29 * secondsPerDay;
  const payload = await fetchSimplefinPayload(
    accessUrl,
    { "start-date": String(start), "end-date": String(end) },
    4_194_304,
    transport,
  );
  const summary = accountSummary(payload);
  const entries: SimplefinFeed["entries"] = [];
  const dateOnly = (seconds: number) =>
    new Date(seconds * 1000).toISOString().slice(0, 10);
  for (const [index, rawAccount] of payload.accounts.entries()) {
    const account = summary.accounts[index];
    if (account.currency !== "USD") continue;
    const seen = new Set<string>();
    const providerRef = simplefinAccountRef(account.providerKey);
    for (const transaction of rawAccount.transactions ?? []) {
      const { posted } = transaction;
      if (transaction.pending || posted < start || posted >= end) continue;
      if (seen.has(transaction.id)) throw new SimplefinError("invalid_payload");
      seen.add(transaction.id);
      entries.push({
        providerRef,
        externalId: transaction.id,
        date: dateOnly(posted),
        description:
          sanitizeProviderText(transaction.description) || "Unlabeled activity",
        amountCents: simplefinCents(transaction.amount),
        posted,
      });
    }
  }
  entries.sort((a, b) => b.posted - a.posted);
  return {
    ...summary,
    from: dateOnly(start),
    through: dateOnly(end - 1),
    entries,
  };
}

export function simplefinActivityPreview(
  feed: SimplefinFeed,
): SimplefinActivityPreview {
  const accounts = new Map(
    feed.accounts.map((account) => [
      simplefinAccountRef(account.providerKey),
      account,
    ]),
  );
  return {
    from: feed.from,
    through: feed.through,
    received: feed.entries.length,
    rows: feed.entries
      .slice(0, 50)
      .map(({ providerRef, date, description, amountCents }) => {
        const account = accounts.get(providerRef)!;
        return {
          account: account.name,
          institution: account.institution,
          date,
          description,
          amountCents,
        };
      }),
  };
}

export async function fetchSimplefinActivity(
  accessUrl: string,
  now: Date,
  transport: SimplefinTransport = fetch,
) {
  const feed = await fetchSimplefinFeed(accessUrl, now, transport);
  return {
    accounts: feed.accounts,
    errors: feed.errors,
    activity: simplefinActivityPreview(feed),
  };
}
