import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireSellerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const amountPaiseRaw = Number.parseInt(searchParams.get("amountPaise") ?? "0", 10);
  const amountPaise = Number.isFinite(amountPaiseRaw) && amountPaiseRaw > 0 ? amountPaiseRaw : 0;
  const note = (searchParams.get("note") ?? `In-Shop Bill - ${seller.businessName}`).slice(0, 60);

  const payeeUpiId = seller.upiId || "msgowrish@sbi";
  const rupees = Math.floor(amountPaise / 100);
  const paise = String(Math.abs(amountPaise % 100)).padStart(2, "0");
  const amountStr = `${rupees}.${paise}`;

  const query = new URLSearchParams({
    pa: payeeUpiId,
    pn: seller.businessName,
    ...(amountPaise > 0 ? { am: amountStr } : {}),
    cu: "INR",
    tn: note,
  }).toString();

  const upiUri = `upi://pay?${query}`;
  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    width: 220,
    margin: 1,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  return NextResponse.json(
    {
      ok: true,
      payeeUpiId,
      payeeName: seller.businessName,
      amountPaise,
      amountStr,
      upiUri,
      qrDataUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
