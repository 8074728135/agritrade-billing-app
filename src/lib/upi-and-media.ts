import { z } from "zod";

const DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export const OptionalProductImageSchema = z
  .string()
  .trim()
  .max(400_000, "Product image is too large (max ~300 KB). Please pick a smaller image.")
  .refine(
    (v) => {
      if (!v) return true;
      if (DATA_IMAGE_REGEX.test(v)) return true;
      try {
        const url = new URL(v);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    },
    "Provide a valid image URL (https://...) or upload a PNG/JPEG/WebP photo.",
  )
  .nullable()
  .optional();

export const UPI_ID_REGEX = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9]{2,}$/;
export const UPI_REF_REGEX = /^[A-Za-z0-9\-_]{8,40}$/;

export function normalizeOptionalUpiReference(raw: string | undefined): string {
  return (raw ?? "").trim();
}

/**
 * Builds an NPCI-compliant UPI QR / intent URI using RFC 3986 %20 encoding
 * (not '+' from URLSearchParams) and omits unsigned merchant-only fields like 'tr'
 * so personal P2P VPAs (e.g. @sbi) don't trigger malformed-intent alerts in UPI scanners.
 */
export function buildUpiPaymentUri(opts: {
  upiId: string;
  payeeName: string;
  amountPaise?: number;
  note?: string;
  scheme?: "upi://pay" | "phonepe://pay" | "tez://upi/pay" | "paytmmp://pay";
}): string {
  const cleanName = opts.payeeName.replace(/[^a-zA-Z0-9 .\-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Merchant";
  const cleanNote = (opts.note ?? "Order Payment")
    .replace(/[^a-zA-Z0-9 .\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 35) || "Order Payment";

  const pairs: Array<[string, string]> = [
    ["pa", opts.upiId.trim()],
    ["pn", cleanName],
    ["cu", "INR"],
    ["tn", cleanNote],
  ];

  if (typeof opts.amountPaise === "number" && opts.amountPaise > 0) {
    const rupees = Math.floor(opts.amountPaise / 100);
    const paise = String(Math.abs(opts.amountPaise % 100)).padStart(2, "0");
    pairs.splice(2, 0, ["am", `${rupees}.${paise}`]);
  }

  const query = pairs
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

  return `${opts.scheme ?? "upi://pay"}?${query}`;
}
