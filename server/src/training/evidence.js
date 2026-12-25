import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";

// Keep the dedicated key stable and independent of JWT rotation. Unprefixed
// records remain readable when field encryption is enabled after installation.
function key(id = "1") {
  if (!/^\d{1,4}$/.test(id))
    throw Error("Invalid TRAINING_EVIDENCE_KEY version");
  const raw =
    process.env[
      id === "1" ? "TRAINING_EVIDENCE_KEY" : "TRAINING_EVIDENCE_KEY_" + id
    ];
  if (!/^[0-9a-f]{64}$/i.test(raw || ""))
    throw new Error("A 32-byte hex TRAINING_EVIDENCE_KEY is required");
  return Buffer.from(raw, "hex");
}
export function seal(value, batch, user, date) {
  if (
    !process.env.TRAINING_EVIDENCE_KEY &&
    !process.env.TRAINING_KEY_VERSION &&
    process.env.NODE_ENV !== "production"
  )
    return value;
  const version = process.env.TRAINING_KEY_VERSION || "1";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(version), iv);
  cipher.setAAD(Buffer.from([batch, user, date].join("/")));
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return (
    "gcm" +
    version +
    ":" +
    Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64")
  );
}
export function readEvidence(value, row) {
  const tag = /^gcm(\d+):/.exec(value);
  if (!tag) return value;
  const data = Buffer.from(value.slice(tag[0].length), "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(tag[1]),
    data.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from([row.batch, row.user, row.date].join("/")));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    decipher.update(data.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
