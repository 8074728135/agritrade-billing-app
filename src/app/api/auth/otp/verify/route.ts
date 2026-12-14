import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, setSessionCookie, verifyOtpHash } from "@/lib/auth";

const VerifyOtpSchema = z.object({
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number."),
  otp: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit OTP."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = VerifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid OTP input." },
        { status: 400 },
      );
    }

    const { phone, otp } = parsed.data;

    const challenge = await prisma.otpChallenge.findFirst({
      where: {
        phone,
        consumed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!challenge) {
      return NextResponse.json({ error: "OTP expired or not found. Please request a new one." }, { status: 401 });
    }

    if (challenge.attempts >= 5) {
      return NextResponse.json({ error: "Too many failed attempts. Request a new OTP." }, { status: 429 });
    }

    const valid = await verifyOtpHash(otp, challenge.codeHash);
    if (!valid) {
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json({ error: "Incorrect OTP. Please try again." }, { status: 401 });
    }

    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumed: true },
    });

    let seller = await prisma.seller.findUnique({ where: { phone } });
    if (!seller) {
      seller = await prisma.seller.create({
        data: {
          phone,
          businessName: "My Agro Store",
          ownerName: "Seller",
          stateCode: "33",
          address: "",
          upiId: "",
          preferredLanguage: "en",
          taxMode: "REGULAR",
          invoicePrefix: "AT",
          onboardingCompleted: false,
        },
      });
    }

    const token = await createSessionToken({
      sellerId: seller.id,
      phone: seller.phone,
      language: seller.preferredLanguage,
    });
    await setSessionCookie(token);

    return NextResponse.json({
      ok: true,
      onboardingCompleted: seller.onboardingCompleted,
      sellerId: seller.id,
    });
  } catch (err) {
    console.error("OTP verify error:", err);
    return NextResponse.json({ error: "Verification failed." }, { status: 500 });
  }
}
