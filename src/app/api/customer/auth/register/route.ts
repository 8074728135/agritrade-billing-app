import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createCustomerSessionToken,
  hashPassword,
  setCustomerSessionCookie,
} from "@/lib/auth";
import { STATE_NAME_BY_CODE, validateGstin } from "@/lib/states";

const CustomerRegisterSchema = z.object({
  sellerId: z.string().min(1, "Select a store."),
  name: z.string().trim().min(2, "Full name is required."),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  email: z.string().trim().email("Enter a valid email address.").toLowerCase().optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters."),
  stateCode: z.string().trim().refine((v) => STATE_NAME_BY_CODE.has(v), "Select a valid Indian state."),
  address: z.string().trim().optional().default(""),
  gstin: z.string().trim().optional().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CustomerRegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const gstCheck = validateGstin(d.gstin);
    if (!gstCheck.valid) {
      return NextResponse.json({ error: gstCheck.error }, { status: 400 });
    }

    const store = await prisma.seller.findUnique({
      where: { id: d.sellerId },
      select: { id: true },
    });
    if (!store) {
      return NextResponse.json({ error: "Selected store was not found." }, { status: 404 });
    }

    const existing = await prisma.customer.findUnique({
      where: {
        sellerId_phone: {
          sellerId: d.sellerId,
          phone: d.phone,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: existing.passwordHash
            ? "An account with this mobile number already exists. Please sign in."
            : "This mobile number is already registered in store records. Ask the store owner or use a different number.",
        },
        { status: 409 },
      );
    }

    const passwordHash = await hashPassword(d.password);
    const customer = await prisma.customer.create({
      data: {
        sellerId: d.sellerId,
        name: d.name,
        phone: d.phone,
        email: d.email || null,
        passwordHash,
        gstin: d.gstin.toUpperCase() || null,
        stateCode: d.stateCode,
        address: d.address,
        preferredLanguage: "en",
      },
    });

    const token = await createCustomerSessionToken({
      customerId: customer.id,
      sellerId: customer.sellerId,
      phone: customer.phone,
      language: customer.preferredLanguage,
    });
    await setCustomerSessionCookie(token);

    return NextResponse.json(
      { ok: true, role: "CUSTOMER", customerId: customer.id },
      { status: 201 },
    );
  } catch (err) {
    console.error("Customer register error:", err);
    return NextResponse.json({ error: "Customer registration failed." }, { status: 500 });
  }
}
