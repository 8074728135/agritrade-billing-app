import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { formatPaise, paiseToIndianWords } from "./money";
import { formatQuantity, unitLabel, type UnitCode } from "./units";
import { getStateName } from "./states";

export interface PdfInvoiceData {
  invoiceNumber: string;
  documentType: "TAX_INVOICE" | "BILL_OF_SUPPLY";
  issuedAt: Date;
  placeOfSupplyState: string;
  paymentStatus: string;
  seller: {
    businessName: string;
    ownerName: string;
    address: string;
    phone: string;
    gstin: string | null;
    stateCode: string;
    upiId: string;
    bankDetails: string | null;
    taxMode: string;
    preferredLanguage: "en" | "ta" | "te" | "hi";
  };
  customer: {
    name: string;
    phone: string;
    gstin: string | null;
    stateCode: string;
    address: string;
  } | null;
  items: Array<{
    nameSnapshot: string;
    hsnSnapshot: string;
    unitSnapshot: string;
    quantityThousandths: number;
    pricePaiseSnapshot: number;
    gstRateBpsSnapshot: number;
    taxableValuePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

const FONTS_DIR = path.join(process.cwd(), "assets", "fonts");

function getFontPath(filename: string): string {
  return path.join(FONTS_DIR, filename);
}

function selectRegionalFont(lang: "en" | "ta" | "te" | "hi"): string | null {
  switch (lang) {
    case "ta":
      return getFontPath("NotoSansTamil-Regular.ttf");
    case "te":
      return getFontPath("NotoSansTelugu-Regular.ttf");
    case "hi":
      return getFontPath("NotoSansDevanagari-Regular.ttf");
    default:
      return null;
  }
}

function containsNonLatinScript(text: string): "ta" | "te" | "hi" | null {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  return null;
}

export function buildUpiUri(upiId: string, businessName: string, grandTotalPaise: number, invoiceNumber: string): string {
  const rupees = (Math.floor(grandTotalPaise / 100)).toString();
  const paise = String(Math.abs(grandTotalPaise % 100)).padStart(2, "0");
  const amountStr = `${rupees}.${paise}`;
  const params = new URLSearchParams({
    pa: upiId,
    pn: businessName,
    am: amountStr,
    cu: "INR",
    tn: `Invoice ${invoiceNumber}`,
  });
  return `upi://pay?${params.toString()}`;
}

export async function generateInvoicePdfBuffer(data: PdfInvoiceData): Promise<Buffer> {
  const baseFont = getFontPath("NotoSans-Regular.ttf");
  const monoFont = getFontPath("JetBrainsMono-Regular.ttf");
  if (!fs.existsSync(baseFont)) {
    throw new Error(`Required PDF font missing at ${baseFont}`);
  }

  const upiUri = buildUpiUri(
    data.seller.upiId,
    data.seller.businessName,
    data.grandTotalPaise,
    data.invoiceNumber,
  );
  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    width: 110,
    margin: 1,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });
  const qrBase64 = qrDataUrl.replace(/^data:image\/png;base64,/, "");
  const qrBuffer = Buffer.from(qrBase64, "base64");

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      info: {
        Title: `${data.documentType === "BILL_OF_SUPPLY" ? "Bill of Supply" : "Tax Invoice"} ${data.invoiceNumber}`,
        Author: data.seller.businessName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Register embedded Noto Sans + regional fonts + JetBrains Mono
    doc.registerFont("NotoSans", baseFont);
    if (fs.existsSync(monoFont)) {
      doc.registerFont("Mono", monoFont);
    }
    const taFont = getFontPath("NotoSansTamil-Regular.ttf");
    const teFont = getFontPath("NotoSansTelugu-Regular.ttf");
    const hiFont = getFontPath("NotoSansDevanagari-Regular.ttf");
    if (fs.existsSync(taFont)) doc.registerFont("NotoTamil", taFont);
    if (fs.existsSync(teFont)) doc.registerFont("NotoTelugu", teFont);
    if (fs.existsSync(hiFont)) doc.registerFont("NotoHindi", hiFont);

    const pickFontForText = (text: string): string => {
      const script = containsNonLatinScript(text) ?? (selectRegionalFont(data.seller.preferredLanguage) ? data.seller.preferredLanguage : null);
      if (script === "ta" && fs.existsSync(taFont)) return "NotoTamil";
      if (script === "te" && fs.existsSync(teFont)) return "NotoTelugu";
      if (script === "hi" && fs.existsSync(hiFont)) return "NotoHindi";
      return "NotoSans";
    };

    const pageWidth = doc.page.width - 72; // 523pt
    const leftX = 36;
    const rightX = leftX + pageWidth;

    // Paper border card styling matching design system
    doc.rect(leftX - 8, 28, pageWidth + 16, doc.page.height - 56).strokeColor("#E2E8F0").lineWidth(1).stroke();

    // Header band
    doc.fillColor("#047857").font("NotoSans").fontSize(18).text(data.seller.businessName, leftX, 40, { width: 320 });
    doc.fillColor("#475569").font("NotoSans").fontSize(9).text(data.seller.address, leftX, 64, { width: 310 });
    doc.text(
      `Phone: ${data.seller.phone}  |  State: ${getStateName(data.seller.stateCode)} (${data.seller.stateCode})`,
      leftX,
      88,
      { width: 320 },
    );
    doc.text(
      data.seller.gstin
        ? `GSTIN: ${data.seller.gstin} (${data.seller.taxMode})`
        : `Tax Status: ${data.seller.taxMode}`,
      leftX,
      102,
      { width: 320 },
    );

    // Document Type & Invoice Meta on right
    const docHeading = data.documentType === "BILL_OF_SUPPLY" ? "BILL OF SUPPLY" : "TAX INVOICE";
    doc.fillColor("#0F172A").font("NotoSans").fontSize(15).text(docHeading, rightX - 180, 40, {
      width: 180,
      align: "right",
    });
    doc.fillColor("#0F172A").font(fs.existsSync(monoFont) ? "Mono" : "NotoSans").fontSize(10).text(
      `# ${data.invoiceNumber}`,
      rightX - 180,
      62,
      { width: 180, align: "right" },
    );
    const issuedDateStr = data.issuedAt.toISOString().slice(0, 10);
    doc.fillColor("#475569").font("NotoSans").fontSize(9).text(`Date: ${issuedDateStr}`, rightX - 180, 78, {
      width: 180,
      align: "right",
    });
    doc.text(`Status: ${data.paymentStatus}`, rightX - 180, 92, { width: 180, align: "right" });

    // Divider
    doc.moveTo(leftX, 122).lineTo(rightX, 122).strokeColor("#CBD5E1").lineWidth(1).stroke();

    // Customer & Place of Supply box
    const custY = 132;
    doc.rect(leftX, custY, pageWidth, 44).fillAndStroke("#F8FAFC", "#E2E8F0");
    doc.fillColor("#475569").font("NotoSans").fontSize(8).text("BILL TO", leftX + 10, custY + 6);
    const custName = data.customer ? data.customer.name : "Walk-in Customer";
    doc.fillColor("#0F172A").font(pickFontForText(custName)).fontSize(10).text(custName, leftX + 10, custY + 18, { width: 260 });
    const custMeta = data.customer
      ? `${data.customer.phone}${data.customer.gstin ? `  |  GSTIN: ${data.customer.gstin}` : ""}`
      : "Direct counter sale";
    doc.fillColor("#475569").font("NotoSans").fontSize(8.5).text(custMeta, leftX + 10, custY + 31, { width: 280 });

    doc.fillColor("#475569").font("NotoSans").fontSize(8).text("PLACE OF SUPPLY", rightX - 190, custY + 6, {
      width: 180,
      align: "right",
    });
    doc.fillColor("#0F172A").font("NotoSans").fontSize(9.5).text(
      `${getStateName(data.placeOfSupplyState)} (${data.placeOfSupplyState})`,
      rightX - 190,
      custY + 20,
      { width: 180, align: "right" },
    );

    // Table Header
    const isBillOfSupply = data.documentType === "BILL_OF_SUPPLY";
    let y = 190;
    doc.rect(leftX, y, pageWidth, 24).fill("#F1F5F9");
    doc.fillColor("#0F172A").font("NotoSans").fontSize(8.5);

    if (isBillOfSupply) {
      doc.text("Item", leftX + 6, y + 7, { width: 210 });
      doc.text("HSN", leftX + 220, y + 7, { width: 48 });
      doc.text("Qty", leftX + 272, y + 7, { width: 65, align: "center" });
      doc.text("Rate", leftX + 340, y + 7, { width: 80, align: "right" });
      doc.text("Amount", leftX + 425, y + 7, { width: 92, align: "right" });
    } else {
      doc.text("Item", leftX + 6, y + 7, { width: 145 });
      doc.text("HSN", leftX + 154, y + 7, { width: 42 });
      doc.text("Qty", leftX + 198, y + 7, { width: 54, align: "center" });
      doc.text("Rate", leftX + 254, y + 7, { width: 62, align: "right" });
      doc.text("Taxable", leftX + 318, y + 7, { width: 66, align: "right" });
      doc.text("Tax", leftX + 386, y + 7, { width: 58, align: "right" });
      doc.text("Amount", leftX + 446, y + 7, { width: 71, align: "right" });
    }

    y += 24;
    const moneyFont = "NotoSans"; // NotoSans has full ₹ glyph coverage; Mono also uses NotoSans for ₹

    for (let idx = 0; idx < data.items.length; idx++) {
      const item = data.items[idx];
      if (y > 670) {
        doc.addPage();
        y = 40;
      }
      const rowBg = idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
      doc.rect(leftX, y, pageWidth, 24).fill(rowBg);
      doc.moveTo(leftX, y + 24).lineTo(rightX, y + 24).strokeColor("#E2E8F0").lineWidth(0.5).stroke();

      const qtyText = `${formatQuantity(item.quantityThousandths, item.unitSnapshot as UnitCode)} ${unitLabel(item.unitSnapshot as UnitCode)}`;
      const itemFont = pickFontForText(item.nameSnapshot);
      const itemTax = item.cgstPaise + item.sgstPaise + item.igstPaise;

      if (isBillOfSupply) {
        doc.fillColor("#0F172A").font(itemFont).fontSize(8.5).text(item.nameSnapshot, leftX + 6, y + 7, { width: 210, ellipsis: true });
        doc.fillColor("#475569").font(moneyFont).fontSize(8.5).text(item.hsnSnapshot, leftX + 220, y + 7, { width: 48 });
        doc.fillColor("#0F172A").font(moneyFont).text(qtyText, leftX + 272, y + 7, { width: 65, align: "center" });
        doc.text(formatPaise(item.pricePaiseSnapshot), leftX + 340, y + 7, { width: 80, align: "right" });
        doc.text(formatPaise(item.lineTotalPaise), leftX + 425, y + 7, { width: 92, align: "right" });
      } else {
        doc.fillColor("#0F172A").font(itemFont).fontSize(8.5).text(item.nameSnapshot, leftX + 6, y + 7, { width: 145, ellipsis: true });
        doc.fillColor("#475569").font(moneyFont).fontSize(8.5).text(item.hsnSnapshot, leftX + 154, y + 7, { width: 42 });
        doc.fillColor("#0F172A").font(moneyFont).text(qtyText, leftX + 198, y + 7, { width: 54, align: "center" });
        doc.text(formatPaise(item.pricePaiseSnapshot), leftX + 254, y + 7, { width: 62, align: "right" });
        doc.text(formatPaise(item.taxableValuePaise), leftX + 318, y + 7, { width: 66, align: "right" });
        doc.text(`${formatPaise(itemTax)} (${(item.gstRateBpsSnapshot / 100).toFixed(0)}%)`, leftX + 386, y + 7, { width: 58, align: "right" });
        doc.text(formatPaise(item.lineTotalPaise), leftX + 446, y + 7, { width: 71, align: "right" });
      }
      y += 24;
    }

    // Totals summary block
    y += 14;
    if (y > 640) {
      doc.addPage();
      y = 40;
    }

    const summaryX = rightX - 220;
    const drawSummaryRow = (label: string, val: string, bold = false) => {
      doc.fillColor(bold ? "#0F172A" : "#475569")
        .font("NotoSans")
        .fontSize(bold ? 10.5 : 9)
        .text(label, summaryX, y, { width: 110, align: "left" });
      doc.fillColor("#0F172A")
        .font("NotoSans")
        .fontSize(bold ? 11 : 9)
        .text(val, summaryX + 110, y, { width: 110, align: "right" });
      y += bold ? 20 : 16;
    };

    drawSummaryRow("Taxable Value", formatPaise(data.subtotalPaise));
    if (!isBillOfSupply) {
      if (data.igstPaise > 0) {
        drawSummaryRow("IGST", formatPaise(data.igstPaise));
      } else {
        drawSummaryRow("CGST", formatPaise(data.cgstPaise));
        drawSummaryRow("SGST", formatPaise(data.sgstPaise));
      }
    }
    if (data.roundOffPaise !== 0) {
      const sign = data.roundOffPaise > 0 ? "+" : "";
      drawSummaryRow("Round Off", `${sign}${formatPaise(data.roundOffPaise)}`);
    }
    doc.moveTo(summaryX, y).lineTo(rightX, y).strokeColor("#CBD5E1").lineWidth(1).stroke();
    y += 6;
    drawSummaryRow("Grand Total", formatPaise(data.grandTotalPaise), true);

    // Grand total in words
    const words = paiseToIndianWords(data.grandTotalPaise);
    doc.fillColor("#475569").font("NotoSans").fontSize(8.5).text(`Amount in words: ${words}`, leftX, y - 36, {
      width: 280,
    });

    // Footer with UPI QR Code & Terms
    const footerY = Math.max(y + 18, 665);
    doc.moveTo(leftX, footerY).lineTo(rightX, footerY).strokeColor("#E2E8F0").lineWidth(1).stroke();
    doc.image(qrBuffer, leftX, footerY + 10, { width: 88, height: 88 });
    doc.fillColor("#0F172A").font("NotoSans").fontSize(9.5).text("Scan & Pay via UPI", leftX + 100, footerY + 14);
    doc.fillColor("#475569").font("NotoSans").fontSize(8.5).text(`UPI ID: ${data.seller.upiId}`, leftX + 100, footerY + 30);
    doc.text(`Exact Amount: ${formatPaise(data.grandTotalPaise)}`, leftX + 100, footerY + 44);
    if (data.seller.bankDetails) {
      doc.text(`Bank: ${data.seller.bankDetails}`, leftX + 100, footerY + 58, { width: 250 });
    }
    doc.fillColor("#475569").font("NotoSans").fontSize(8).text(
      "Terms: Goods once sold are checked at counter. Subject to local jurisdiction.",
      leftX + 100,
      footerY + 76,
      { width: 280 },
    );
    doc.fillColor("#0F172A").font("NotoSans").fontSize(8.5).text(
      "This is a computer-generated invoice",
      rightX - 180,
      footerY + 84,
      { width: 180, align: "right" },
    );

    doc.end();
  });
}
