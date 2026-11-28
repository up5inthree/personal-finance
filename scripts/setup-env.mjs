import { randomBytes } from "node:crypto";
import {
  writeFileSync,
  existsSync,
  readFileSync,
  appendFileSync,
} from "node:fs";

if (existsSync(".env")) {
  console.log("Existing .env preserved.");
} else {
  const password = randomBytes(24).toString("hex");
  writeFileSync(
    ".env",
    `DATABASE_URL=postgresql://household:${password}@127.0.0.1:5432/household\nPOSTGRES_PASSWORD=${password}\nBETTER_AUTH_SECRET=${randomBytes(32).toString("hex")}\nBETTER_AUTH_URL=http://localhost:3000\nBOOTSTRAP_TOKEN=${randomBytes(32).toString("hex")}\n`,
    { mode: 0o600, flag: "wx" },
  );
  console.log(
    "Created private .env with unique local secrets. Use its BOOTSTRAP_TOKEN on /setup; keep it private.",
  );
}
const current = readFileSync(".env", "utf8");
if (!/^\s*BANK_DATA_ENCRYPTION_KEY\s*=/m.test(current)) {
  appendFileSync(
    ".env",
    `${current.endsWith("\n") ? "" : "\n"}BANK_DATA_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}\n`,
  );
  console.log(
    "Added a private bank-data encryption key; existing settings were preserved. Include this key in secure server backups.",
  );
}
