import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const stores = await prisma.seller.findMany({
    where: {
      onboardingCompleted: true,
      products: { some: { isActive: true } },
    },
    orderBy: [{ username: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      businessName: true,
      stateCode: true,
    },
  });
  return NextResponse.json({ stores });
}
