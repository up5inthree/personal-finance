import type { SimplefinTransport } from "../../src/lib/simplefin";
import { describe, expect, it, vi } from "vitest";
import {
  bankEncryptionKey,
  decryptBankAccess,
  encryptBankAccess,
} from "../../src/lib/bank-crypto";
import {
  claimSimplefinToken,
  claimUrlFromToken,
  fetchSimplefinAccounts,
  fetchSimplefinActivity,
  sanitizeProviderText,
  simplefinCents,
  SimplefinError,
} from "../../src/lib/simplefin";

const claimUrl = "https://bridge.simplefin.org/simplefin/claim/fixture-token";
const token = Buffer.from(claimUrl).toString("base64");
const access =
  "https://fixture-user:fixture-pass@bridge.simplefin.org/simplefin";
const account = {
  id: "account-1",
  name: "Checking",
  org: { domain: "example.test", name: "Example Bank" },
  currency: "USD",
  balance: "123.4500",
  "balance-date": 1794240000,
};
describe("SimpleFIN transport", () => {
  it("decodes the claim token and posts only to the trusted HTTPS endpoint", async () => {
    expect(claimUrlFromToken(token)).toBe(claimUrl);
    const transport = vi.fn<SimplefinTransport>(
      async () => new Response(access),
    );
    expect(await claimSimplefinToken(token, transport)).toBe(access);
    expect(transport.mock.calls[0][0]).toBe(claimUrl);
    expect(transport.mock.calls[0][1]).toMatchObject({
      method: "POST",
      redirect: "error",
      cache: "no-store",
    });
  });
  it.each([
    "http://bridge.simplefin.org/simplefin/claim/a",
    "https://127.0.0.1/simplefin/claim/a",
    "https://bridge.simplefin.org.evil.test/simplefin/claim/a",
    "https://bridge.simplefin.org:8443/simplefin/claim/a",
    "https://bridge.simplefin.org/simplefin/claim/a?next=secret",
    "https://bridge.simplefin.org/other",
    "https://u:p@bridge.simplefin.org/simplefin/claim/a",
  ])("rejects untrusted claim URL %s", (url) =>
    expect(() =>
      claimUrlFromToken(Buffer.from(url).toString("base64")),
    ).toThrow(SimplefinError),
  );
  it("rejects invalid base64 without making a request", async () => {
    const transport = vi.fn();
    await expect(
      claimSimplefinToken("not a token!", transport),
    ).rejects.toThrow(SimplefinError);
    expect(transport).not.toHaveBeenCalled();
  });
  it("does not blindly retry a claimed token", async () => {
    const transport = vi.fn(
      async () => new Response("private provider details", { status: 403 }),
    );
    await expect(claimSimplefinToken(token, transport)).rejects.toMatchObject({
      code: "claim_rejected",
    });
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("keeps credentials out of the request URL and requests balances only", async () => {
    const transport = vi.fn<SimplefinTransport>(async () =>
      Response.json({ errors: [], accounts: [account] }),
    );
    const result = await fetchSimplefinAccounts(access, transport);
    const [url, init] = transport.mock.calls[0];
    expect(url).toBe(
      "https://bridge.simplefin.org/simplefin/accounts?balances-only=1",
    );
    expect(init).toMatchObject({
      headers: {
        Authorization:
          "Basic " +
          Buffer.from("fixture-user:fixture-pass").toString("base64"),
      },
      redirect: "error",
    });
    expect(result.accounts[0].balanceCents).toBe(12345);
  });
  it("previews only recent posted USD activity and keeps provider IDs out of the preview", async () => {
    const now = new Date("2026-11-21T16:00:00Z");
    const posted = Date.parse("2026-11-20T00:00:00Z") / 1000;
    const transaction = {
      id: "provider-id",
      posted,
      amount: "-12.3400",
      description: "Book shop",
    };
    const transport = vi.fn<SimplefinTransport>(async () =>
      Response.json({
        errors: ["One bank is temporarily unavailable"],
        accounts: [
          {
            ...account,
            transactions: [
              {
                ...transaction,
                id: "old",
                posted: Date.parse("2026-10-22T23:59:59Z") / 1000,
              },
              { ...transaction, id: "pending", pending: true, posted: 0 },
              transaction,
            ],
          },
          {
            ...account,
            id: "second",
            name: "Savings",
            transactions: [
              { ...transaction, posted: posted + 86_400, amount: "200.00" },
            ],
          },
          {
            ...account,
            id: "third",
            currency: "EUR",
            transactions: [transaction],
          },
        ],
      }),
    );
    const { activity, errors } = await fetchSimplefinActivity(
      access,
      now,
      transport,
    );
    const url = new URL(transport.mock.calls[0][0]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      "start-date": String(Date.parse("2026-10-23T00:00:00Z") / 1000),
      "end-date": String(now.getTime() / 1000 + 1),
    });
    expect(activity).toEqual({
      from: "2026-10-23",
      through: "2026-11-21",
      received: 2,
      rows: [
        {
          date: "2026-11-21",
          description: "Book shop",
          account: "Savings",
          institution: "Example Bank",
          amountCents: 20000,
        },
        {
          date: "2026-11-20",
          description: "Book shop",
          account: "Checking",
          institution: "Example Bank",
          amountCents: -1234,
        },
      ],
    });
    expect(errors).toHaveLength(1);
  });
  it("rejects duplicate provider transaction IDs within one account", async () => {
    const now = new Date("2026-11-21T16:00:00Z");
    const transaction = {
      id: "one",
      posted: now.getTime() / 1000,
      amount: "12.34",
      description: "Credit",
    };
    await expect(
      fetchSimplefinActivity(access, now, async () =>
        Response.json({
          accounts: [{ ...account, transactions: [transaction, transaction] }],
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("reports provider errors as safe text and leaves other currencies unsupported", async () => {
    const result = await fetchSimplefinAccounts(access, async () =>
      Response.json({
        errors: [
          "Cannot fetch https://fixture-user:fixture-pass@bridge.simplefin.org/private\n<script>",
        ],
        accounts: [{ ...account, currency: "EUR", balance: "42.123" }],
      }),
    );
    expect(result.errors[0].includes("fixture-pass")).toBe(false);
    expect(result.accounts[0].balanceCents).toBeNull();
    expect(sanitizeProviderText("a\nb")).toBe("a b");
  });
  it.each([
    [402, "subscription_required"],
    [403, "access_rejected"],
    [429, "rate_limited"],
    [500, "unavailable"],
  ])("handles provider status %i", async (status, code) => {
    await expect(
      fetchSimplefinAccounts(
        access,
        async () =>
          new Response("do not echo credentials", { status: status as number }),
      ),
    ).rejects.toMatchObject({ code });
  });
  it("sanitizes network exceptions and rejects malformed/oversized payloads", async () => {
    await expect(
      fetchSimplefinAccounts(access, async () => {
        throw new Error(access);
      }),
    ).rejects.toMatchObject({ code: "unavailable" });
    await expect(
      fetchSimplefinAccounts(access, async () =>
        Response.json({ accounts: [{ ...account, balance: "NaN" }] }),
      ),
    ).rejects.toMatchObject({ code: "invalid_payload" });
    await expect(
      fetchSimplefinAccounts(
        access,
        async () => new Response("x".repeat(1_048_577)),
      ),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("rejects duplicate account identities instead of silently merging them", async () => {
    await expect(
      fetchSimplefinAccounts(access, async () =>
        Response.json({ accounts: [account, account] }),
      ),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("keeps money exact and refuses rounding fractional cents", () => {
    expect(simplefinCents("-0.0100")).toBe(-1);
    expect(simplefinCents("123.45000")).toBe(12345);
    expect(() => simplefinCents("1.001")).toThrow();
    expect(() => simplefinCents("1e3")).toThrow();
  });
});
describe("bank credential storage", () => {
  const key = bankEncryptionKey("11".repeat(32));
  it("encrypts with fresh nonces and binds ciphertext to one household and connection", () => {
    const encrypted = encryptBankAccess(access, "household:connection", key);
    expect(encrypted.includes("fixture-pass")).toBe(false);
    expect(decryptBankAccess(encrypted, "household:connection", key)).toBe(
      access,
    );
    expect(encryptBankAccess(access, "household:connection", key)).not.toBe(
      encrypted,
    );
    expect(() => decryptBankAccess(encrypted, "other:connection", key)).toThrow(
      SimplefinError,
    );
    expect(() =>
      decryptBankAccess(
        encrypted,
        "household:connection",
        bankEncryptionKey("22".repeat(32)),
      ),
    ).toThrow(SimplefinError);
  });
  it("rejects tampered, truncated, or unsupported ciphertext and weak keys", () => {
    const encrypted = encryptBankAccess(access, "context", key).split(":");
    encrypted[2] = "AA";
    expect(() =>
      decryptBankAccess(encrypted.join(":"), "context", key),
    ).toThrow(SimplefinError);
    expect(() => decryptBankAccess("v0:bad", "context", key)).toThrow(
      SimplefinError,
    );
    expect(() => bankEncryptionKey("short")).toThrow(SimplefinError);
  });
});
