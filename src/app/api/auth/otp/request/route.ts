import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkOtpRateLimit, generateSixDigitOtp, hashOtp } from "@/lib/auth";

const RequestOtpSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid phone number." },
        { status: 400 },
      );
    }

    const { phone } = parsed.data;
    const rate = await checkOtpRateLimit(phone);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many OTP requests. Try again in ${rate.retryAfterSec ?? 900} seconds.` },
        { status: 429 },
      );
    }

    const code = generateSixDigitOtp();
    const codeHash = await hashOtp(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await prisma.otpChallenge.create({
      data: {
        phone,
        codeHash,
        expiresAt,
      },
    });

    // In production, integrate an SMS gateway (MSG91/Twilio/DLT).
    // For local/demo verification without paid SMS, return devOtp only outside production.
    const isDev = process.env.NODE_ENV !== "production";
    if (isDev) {
      console.info(`[AgriTrade OTP] ${phone} -> ${code}`);
    }

    return NextResponse.json({
      ok: true,
      message: "OTP sent.",
      ...(isDev ? { devOtp: code } : {}),
    });
  } catch (err) {
    console.error("OTP request error:", err);
    return NextResponse.json({ error: "Failed to issue OTP." }, { status: 500 });
  }
}
