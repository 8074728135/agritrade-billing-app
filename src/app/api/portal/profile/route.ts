import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createCustomerSessionToken,
  requireCustomerSession,
  setCustomerSessionCookie,
} from "@/lib/auth";

export async function PATCH(req: NextRequest) {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = z
    .object({ preferredLanguage: z.enum(["en", "ta", "te", "hi"]) })
    .safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported language." }, { status: 400 });
  }

  const updated = await prisma.customer.update({
    where: { id: customer.id },
    data: { preferredLanguage: parsed.data.preferredLanguage },
  });

  const token = await createCustomerSessionToken({
    customerId: updated.id,
    sellerId: updated.sellerId,
    phone: updated.phone,
    language: updated.preferredLanguage,
  });
  await setCustomerSessionCookie(token);

  return NextResponse.json({ ok: true, preferredLanguage: updated.preferredLanguage });
}
