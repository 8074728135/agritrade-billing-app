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
