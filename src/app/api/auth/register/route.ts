import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, hashPassword, setSessionCookie } from "@/lib/auth";

const RegisterSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required."),
  ownerName: z.string().trim().min(2, "Owner name is required."),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details." },
        { status: 400 },
      );
    }

    const { businessName, ownerName, phone, email, password } = parsed.data;

    const existing = await prisma.seller.findFirst({
      where: { OR: [{ phone }, { email }] },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this phone number or email already exists." },
        { status: 409 },
      );
    }

    const passwordHash = await hashPassword(password);
    const seller = await prisma.seller.create({
      data: {
        businessName,
        ownerName,
        phone,
        email,
        passwordHash,
        stateCode: "33",
        address: "",
        upiId: "",
        preferredLanguage: "en",
        taxMode: "REGULAR",
        invoicePrefix: "AT",
        onboardingCompleted: false,
      },
    });

    const token = await createSessionToken({
      sellerId: seller.id,
      phone: seller.phone,
      language: seller.preferredLanguage,
    });
    await setSessionCookie(token);

    return NextResponse.json(
      {
        ok: true,
        onboardingCompleted: false,
        sellerId: seller.id,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
