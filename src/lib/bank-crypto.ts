import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { SimplefinError } from "./simplefin";

export function bankEncryptionKey(
  value = process.env.BANK_DATA_ENCRYPTION_KEY,
) {
  if (!value || !/^[a-f0-9]{64}$/i.test(value))
    throw new SimplefinError("setup_required");
  return Buffer.from(value, "hex");
}
export function encryptBankAccess(
  value: string,
  context: string,
  key = bankEncryptionKey(),
) {
  const nonce = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    nonce.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}
export function decryptBankAccess(
  value: string,
  context: string,
  key = bankEncryptionKey(),
) {
  try {
    const parts = value.split(":");
    if (parts.length !== 4 || parts[0] !== "v1") throw new Error();
    if (
      Buffer.from(parts[1], "base64url").length !== 12 ||
      Buffer.from(parts[2], "base64url").length !== 16 ||
      !parts[3]
    )
      throw new Error();
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(parts[1], "base64url"),
    );
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new SimplefinError("setup_required");
  }
}
