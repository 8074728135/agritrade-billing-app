import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireCustomerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const amountPaiseRaw = Number.parseInt(searchParams.get("amountPaise") ?? "0", 10);
  const amountPaise = Number.isFinite(amountPaiseRaw) && amountPaiseRaw > 0 ? amountPaiseRaw : 0;
  const note = (searchParams.get("note") ?? `Order - ${customer.name}`).slice(0, 60);
  const tr = (searchParams.get("ref") ?? `AT${Date.now().toString(36).toUpperCase()}`).slice(0, 35);

  const payeeUpiId = customer.seller.upiId || "msgowrish@sbi";
  const rupees = Math.floor(amountPaise / 100);
  const paise = String(Math.abs(amountPaise % 100)).padStart(2, "0");
  const amountStr = `${rupees}.${paise}`;

  const query = new URLSearchParams({
    pa: payeeUpiId,
    pn: customer.seller.businessName,
    ...(amountPaise > 0 ? { am: amountStr } : {}),
    cu: "INR",
    tn: note,
    tr,
  }).toString();

  const upiUri = `upi://pay?${query}`;
  const phonePeUri = `phonepe://pay?${query}`;
  const gpayUri = `tez://upi/pay?${query}`;
  const paytmUri = `paytmmp://pay?${query}`;

  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    width: 196,
    margin: 1,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  return NextResponse.json(
    {
      ok: true,
      payeeUpiId,
      payeeName: customer.seller.businessName,
      amountPaise,
      amountStr,
      upiUri,
      phonePeUri,
      gpayUri,
      paytmUri,
      qrDataUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
