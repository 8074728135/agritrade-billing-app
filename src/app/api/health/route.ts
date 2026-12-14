import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "connected", timestamp: new Date().toISOString() });
  } catch (err) {
    return NextResponse.json(
      { ok: false, db: "error", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 },
    );
  }
}
