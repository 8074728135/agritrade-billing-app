import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, requireSellerSession, setSessionCookie } from "@/lib/auth";
import { STATE_NAME_BY_CODE, validateGstin } from "@/lib/states";

const ProfileUpdateSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required."),
  ownerName: z.string().trim().min(2, "Owner name is required."),
  address: z.string().trim().min(5, "Shop address is required."),
  stateCode: z
    .string()
    .trim()
    .refine((v) => STATE_NAME_BY_CODE.has(v), "Select a valid Indian state."),
  gstin: z.string().trim().optional().default(""),
  taxMode: z.enum(["REGULAR", "COMPOSITION", "UNREGISTERED"]),
  upiId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID (e.g. shopname@okaxis)."),
  bankDetails: z.string().trim().optional().default(""),
  preferredLanguage: z.enum(["en", "ta", "te", "hi"]),
  invoicePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,4}$/, "Invoice prefix must be 2 to 4 letters/digits."),
  roundOffEnabled: z.boolean().default(true),
});

export async function GET() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ seller });
}

export async function PUT(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = ProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const gstinClean = data.gstin.toUpperCase();
    const gstinCheck = validateGstin(gstinClean);
    if (!gstinCheck.valid) {
      return NextResponse.json({ error: gstinCheck.error }, { status: 400 });
    }

    if (data.taxMode === "REGULAR" && !gstinClean) {
      return NextResponse.json(
        { error: "GSTIN is required for Regular tax mode (or switch to Unregistered / Composition)." },
        { status: 400 },
      );
    }

    const updated = await prisma.seller.update({
      where: { id: seller.id },
      data: {
        businessName: data.businessName,
        ownerName: data.ownerName,
        address: data.address,
        stateCode: data.stateCode,
        gstin: gstinClean || null,
        taxMode: data.taxMode,
        upiId: data.upiId,
        bankDetails: data.bankDetails || null,
        preferredLanguage: data.preferredLanguage,
        invoicePrefix: data.invoicePrefix,
        roundOffEnabled: data.roundOffEnabled,
        onboardingCompleted: true,
      },
      select: {
        id: true,
        businessName: true,
        ownerName: true,
        phone: true,
        email: true,
        gstin: true,
        stateCode: true,
        address: true,
        upiId: true,
        bankDetails: true,
        preferredLanguage: true,
        taxMode: true,
        invoicePrefix: true,
        roundOffEnabled: true,
        onboardingCompleted: true,
      },
    });

    const token = await createSessionToken({
      sellerId: updated.id,
      phone: updated.phone,
      language: updated.preferredLanguage,
    });
    await setSessionCookie(token);

    return NextResponse.json({ ok: true, seller: updated });
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json({ error: "Failed to save store profile." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const langSchema = z.object({ preferredLanguage: z.enum(["en", "ta", "te", "hi"]) });
    const parsed = langSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Unsupported language" }, { status: 400 });
    }
    const updated = await prisma.seller.update({
      where: { id: seller.id },
      data: { preferredLanguage: parsed.data.preferredLanguage },
    });
    const token = await createSessionToken({
      sellerId: updated.id,
      phone: updated.phone,
      language: updated.preferredLanguage,
    });
    await setSessionCookie(token);
    return NextResponse.json({ ok: true, preferredLanguage: updated.preferredLanguage });
  } catch {
    return NextResponse.json({ error: "Failed to update language." }, { status: 500 });
  }
}
