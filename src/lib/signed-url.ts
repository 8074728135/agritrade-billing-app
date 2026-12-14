import crypto from "node:crypto";

function getSigningSecret(): string {
  return (
    process.env.PDF_SIGNING_SECRET ||
    process.env.AUTH_SECRET ||
    "agritrade-dev-pdf-hmac-secret-change-in-production"
  );
}

export interface SignedPdfPayload {
  invoiceId: string;
  sellerId: string;
  customerId?: string;
  exp: number;
}

export function createSignedPdfToken(
  invoiceId: string,
  sellerId: string,
  ttlSeconds = 300,
  customerId?: string,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: SignedPdfPayload = {
    invoiceId,
    sellerId,
    ...(customerId ? { customerId } : {}),
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySignedPdfToken(
  token: string,
):
  | { valid: true; payload: SignedPdfPayload }
  | { valid: false; reason: "malformed" | "signature" | "expired" } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "malformed" };
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: "signature" };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SignedPdfPayload;
    if (
      typeof parsed.invoiceId !== "string" ||
      typeof parsed.sellerId !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return { valid: false, reason: "malformed" };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp < nowSec) {
      return { valid: false, reason: "expired" };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: "malformed" };
  }
}
