import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createCustomerSessionToken,
  setCustomerSessionCookie,
  verifyPassword,
} from "@/lib/auth";

const CustomerLoginSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your mobile number or email."),
  password: z.string().min(6, "Password must be at least 6 characters."),
  sellerId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CustomerLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login details." },
        { status: 400 },
      );
    }

    const idClean = parsed.data.identifier.trim().toLowerCase();
    const customer = await prisma.customer.findFirst({
      where: {
        ...(parsed.data.sellerId ? { sellerId: parsed.data.sellerId } : {}),
        passwordHash: { not: null },
        OR: [{ phone: idClean }, { email: idClean }],
      },
    });

    if (!customer || !customer.passwordHash) {
      return NextResponse.json({ error: "Invalid phone/email or password." }, { status: 401 });
    }

    const ok = await verifyPassword(parsed.data.password, customer.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: "Invalid phone/email or password." }, { status: 401 });
    }

    const token = await createCustomerSessionToken({
      customerId: customer.id,
      sellerId: customer.sellerId,
      phone: customer.phone,
      language: customer.preferredLanguage,
    });
    await setCustomerSessionCookie(token);

    return NextResponse.json({
      ok: true,
      role: "CUSTOMER",
      customerId: customer.id,
    });
  } catch (err) {
    console.error("Customer login error:", err);
    return NextResponse.json({ error: "Customer sign in failed." }, { status: 500 });
  }
}
