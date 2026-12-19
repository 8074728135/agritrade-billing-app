import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireCustomerSession } from "@/lib/auth";
import { buildUpiPaymentUri } from "@/lib/upi-and-media";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const amountPaiseRaw = Number.parseInt(searchParams.get("amountPaise") ?? "0", 10);
  const amountPaise = Number.isFinite(amountPaiseRaw) && amountPaiseRaw > 0 ? amountPaiseRaw : 0;
  const note = (searchParams.get("note") ?? `Order ${customer.name}`).slice(0, 35);

  const payeeUpiId = customer.seller.upiId || "msgowrish@sbi";
  const rupees = Math.floor(amountPaise / 100);
  const paise = String(Math.abs(amountPaise % 100)).padStart(2, "0");
  const amountStr = `${rupees}.${paise}`;

  const upiUri = buildUpiPaymentUri({
    upiId: payeeUpiId,
    payeeName: customer.seller.businessName,
    amountPaise,
    note,
    scheme: "upi://pay",
  });
  const phonePeUri = buildUpiPaymentUri({
    upiId: payeeUpiId,
    payeeName: customer.seller.businessName,
    amountPaise,
    note,
    scheme: "phonepe://pay",
  });
  const gpayUri = buildUpiPaymentUri({
    upiId: payeeUpiId,
    payeeName: customer.seller.businessName,
    amountPaise,
    note,
    scheme: "tez://upi/pay",
  });
  const paytmUri = buildUpiPaymentUri({
    upiId: payeeUpiId,
    payeeName: customer.seller.businessName,
    amountPaise,
    note,
    scheme: "paytmmp://pay",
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
      payeeName: customer.seller.businessName,
      payeePhone: customer.seller.phone,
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
