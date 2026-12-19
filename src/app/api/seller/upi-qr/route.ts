import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireSellerSession } from "@/lib/auth";
import { buildUpiPaymentUri } from "@/lib/upi-and-media";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const amountPaiseRaw = Number.parseInt(searchParams.get("amountPaise") ?? "0", 10);
  const amountPaise = Number.isFinite(amountPaiseRaw) && amountPaiseRaw > 0 ? amountPaiseRaw : 0;
  const note = (searchParams.get("note") ?? `Bill ${seller.businessName}`).slice(0, 35);

  const payeeUpiId = seller.upiId || "msgowrish@sbi";
  const rupees = Math.floor(amountPaise / 100);
  const paise = String(Math.abs(amountPaise % 100)).padStart(2, "0");
  const amountStr = `${rupees}.${paise}`;

  const upiUri = buildUpiPaymentUri({
    upiId: payeeUpiId,
    payeeName: seller.businessName,
    amountPaise,
    note,
  });
  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    width: 240,
    margin: 2,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  return NextResponse.json(
    {
      ok: true,
      payeeUpiId,
      payeeName: seller.businessName,
      payeePhone: seller.phone,
      amountPaise,
      amountStr,
      upiUri,
      qrDataUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
