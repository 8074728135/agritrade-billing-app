import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";

const LoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter your owner username or email.")
    .optional(),
  email: z.string().trim().optional(),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid credentials." },
        { status: 400 },
      );
    }

    const rawId = (parsed.data.identifier || parsed.data.email || "").trim().toLowerCase();
    if (!rawId) {
      return NextResponse.json({ error: "Enter your owner username or email." }, { status: 400 });
    }

    const seller = await prisma.seller.findFirst({
      where: {
        OR: [{ username: rawId }, { email: rawId }],
      },
    });

    if (!seller || !seller.passwordHash) {
      return NextResponse.json({ error: "Invalid username/email or password." }, { status: 401 });
    }

    const match = await verifyPassword(parsed.data.password, seller.passwordHash);
    if (!match) {
      return NextResponse.json({ error: "Invalid username/email or password." }, { status: 401 });
    }

    const token = await createSessionToken({
      sellerId: seller.id,
      phone: seller.phone,
      language: seller.preferredLanguage,
    });
    await setSessionCookie(token);

    return NextResponse.json({
      ok: true,
      role: "SELLER",
      onboardingCompleted: seller.onboardingCompleted,
      sellerId: seller.id,
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Sign in failed." }, { status: 500 });
  }
}
