import { jsPDF } from 'jspdf';
import { Sale, SaleItemSnapshot, ShopSettings } from '../types';
import { encodeCode128Bars } from './receipt';

const PAGE_WIDTH = 210; // A4 width in mm
const PAGE_HEIGHT = 297; // A4 height in mm
const MARGIN = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM_SAFE_Y = PAGE_HEIGHT - 16;

function formatRs(amount: number): string {
  return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function cleanPct(pct: number): string {
  return `${pct.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`;
}

function getPaymentStatus(sale: Sale): 'PAID' | 'PARTIAL' | 'PENDING' {
  if (sale.balanceDue <= 0) return 'PAID';
  if (sale.amountReceived > 0) return 'PARTIAL';
  return 'PENDING';
}

function getItemDiscountText(item: SaleItemSnapshot): string | null {
  if (!item.discountAmount || item.discountAmount <= 0) return null;
  const lineBase = item.rate * item.quantity;
  const pct =
    item.discountPercent > 0
      ? item.discountPercent
      : lineBase > 0
        ? (item.discountAmount / lineBase) * 100
        : 0;
  return `${cleanPct(pct)} (-${formatRs(item.discountAmount)})`;
}

function getBillDiscountLabel(sale: Sale): string {
  const base = Math.max(0, sale.totalOriginalAmount - sale.totalItemDiscount);
  const pct =
    sale.billDiscountType === 'PERCENT' && sale.billDiscountPercent > 0
      ? sale.billDiscountPercent
      : base > 0
        ? (sale.billDiscountAmount / base) * 100
        : 0;
  return pct > 0 ? `Bill Discount (${cleanPct(pct)})` : 'Bill Discount';
}

/**
 * Generates an A4 professional English Retail Cash Memo PDF for TARA COLLECTION
 */
export function generateReceiptPDF(sale: Sale, settings: ShopSettings): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > BOTTOM_SAFE_Y) {
      doc.addPage();
      y = 14;
    }
  };

  // --- SECTION A: SHOP HEADER ---
  const shopName = settings.shopName || 'TARA COLLECTION';
  const tagline = settings.tagline || "MEN'S WEAR | SPORTS WEAR";
  const address = settings.address || 'Chhawni, Opp. Laxmi Narayan Doodh Dairy, Indore (M.P.)';
  const phone = settings.phone || '7000627153';

  if (settings.logoUrl && settings.logoUrl.startsWith('data:image/')) {
    try {
      const fmt = settings.logoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(settings.logoUrl, fmt, PAGE_WIDTH / 2 - 9, y, 18, 18);
      y += 21;
    } catch {
      // Skip invalid logo gracefully
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42); // #0F172A
  doc.text(shopName.toUpperCase(), PAGE_WIDTH / 2, y, { align: 'center' });

  y += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(29, 78, 216); // #1D4ED8
  doc.text(tagline.toUpperCase(), PAGE_WIDTH / 2, y, { align: 'center' });

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(address, CONTENT_WIDTH - 20);
  doc.text(addrLines, PAGE_WIDTH / 2, y, { align: 'center' });
  y += addrLines.length * 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(`Phone / WhatsApp: ${phone}`, PAGE_WIDTH / 2, y, { align: 'center' });

  // --- SECTION B: DOCUMENT TITLE ---
  y += 5;
  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('RETAIL CASH MEMO', PAGE_WIDTH / 2, y, { align: 'center' });

  y += 3.5;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);

  // --- SECTION C: BILL INFORMATION (2-COLUMN) ---
  y += 6;
  const dateObj = new Date(sale.date);
  const formattedDate = dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = dateObj.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const leftRows: Array<[string, string]> = [
    ['Bill Number:', sale.billNumber],
    ['Bill Date:', formattedDate],
    ['Bill Time:', formattedTime],
  ];
  if (sale.cashierName?.trim()) {
    leftRows.push(['Cashier:', sale.cashierName.trim()]);
  }

  const rightRows: Array<[string, string]> = [];
  if (sale.customerName?.trim()) {
    rightRows.push(['Customer Name:', sale.customerName.trim()]);
  }
  if (sale.customerMobile?.trim()) {
    rightRows.push(['Customer Mobile:', sale.customerMobile.trim()]);
  }

  const maxInfoRows = Math.max(leftRows.length, rightRows.length);
  const rightColX = MARGIN + CONTENT_WIDTH * 0.54;

  for (let i = 0; i < maxInfoRows; i++) {
    if (leftRows[i]) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(leftRows[i][0], MARGIN, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(leftRows[i][1], MARGIN + 26, y);
    }
    if (rightRows[i]) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(rightRows[i][0], rightColX, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(rightRows[i][1], rightColX + 32, y);
    }
    y += 5;
  }

  // --- SECTION D: PURCHASED ITEMS ---
  y += 2;
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, y, CONTENT_WIDTH, 7.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('ITEM DESCRIPTION', MARGIN + 3, y + 5);
  doc.text('QTY', MARGIN + 108, y + 5, { align: 'center' });
  doc.text('RATE', MARGIN + 140, y + 5, { align: 'right' });
  doc.text('AMOUNT', PAGE_WIDTH - MARGIN - 3, y + 5, { align: 'right' });
  y += 7.5;

  sale.items.forEach((item, index) => {
    const nameLines = doc.splitTextToSize(`${index + 1}. ${item.productName}`, 94);
    const discountText = getItemDiscountText(item);
    const rowHeight = Math.max(12, nameLines.length * 4.2 + 7 + (discountText ? 4.2 : 0));

    ensureSpace(rowHeight + 2);

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(MARGIN, y, CONTENT_WIDTH, rowHeight, 'F');
    }

    const textY = y + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(nameLines, MARGIN + 3, textY);

    const metaY = textY + nameLines.length * 4.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Size: ${item.size}  |  Colour: ${item.color}`, MARGIN + 6, metaY);

    if (discountText) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(21, 128, 61); // #15803D
      doc.text(`Discount: ${discountText}`, MARGIN + 6, metaY + 4.2);
    }

    // Numeric columns aligned with item's first line
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.quantity), MARGIN + 108, textY, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.text(formatRs(item.rate), MARGIN + 140, textY, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.text(formatRs(item.finalAmount), PAGE_WIDTH - MARGIN - 3, textY, { align: 'right' });

    y += rowHeight;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  });

  // --- SECTION E: BILL CALCULATION ---
  ensureSpace(48);
  y += 6;
  const calcX = MARGIN + 88;
  const valX = PAGE_WIDTH - MARGIN - 2;

  const drawCalcRow = (
    label: string,
    value: string,
    color: [number, number, number] = [51, 65, 85],
    bold = false
  ) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(label, calcX, y);
    doc.text(value, valX, y, { align: 'right' });
    y += 5.5;
  };

  drawCalcRow('Subtotal:', formatRs(sale.totalOriginalAmount));

  if (sale.totalItemDiscount > 0) {
    drawCalcRow('Item Discount:', `-${formatRs(sale.totalItemDiscount)}`, [21, 128, 61], true);
  }
  if (sale.billDiscountAmount > 0) {
    drawCalcRow(
      `${getBillDiscountLabel(sale)}:`,
      `-${formatRs(sale.billDiscountAmount)}`,
      [21, 128, 61],
      true
    );
  }
  if (sale.totalDiscount > 0) {
    drawCalcRow('Total Discount:', `-${formatRs(sale.totalDiscount)}`, [21, 128, 61], true);
  }
  const rawPayable = Math.max(0, sale.totalOriginalAmount - sale.totalDiscount);
  const roundOff =
    typeof sale.roundOff === 'number'
      ? sale.roundOff
      : Math.round((sale.finalPayable - rawPayable + Number.EPSILON) * 100) / 100;
  if (Math.abs(roundOff) > 0.001) {
    drawCalcRow(
      'Round Off:',
      `${roundOff > 0 ? '+' : '-'}${formatRs(Math.abs(roundOff))}`,
      [71, 85, 105],
      false
    );
  }

  // Grand Total Highlight Box
  y += 1;
  doc.setFillColor(239, 246, 255); // #EFF6FF
  doc.setDrawColor(29, 78, 216); // #1D4ED8
  doc.setLineWidth(0.5);
  doc.roundedRect(calcX - 3, y - 4, PAGE_WIDTH - MARGIN - calcX + 3, 10, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('GRAND TOTAL:', calcX, y + 2.5);
  doc.setTextColor(29, 78, 216);
  doc.text(formatRs(sale.finalPayable), valX, y + 2.5, { align: 'right' });
  y += 11;

  // --- SECTION F: PAYMENT INFORMATION ---
  ensureSpace(26);
  const payStatus = getPaymentStatus(sale);
  drawCalcRow('Payment Mode:', sale.paymentMode, [51, 65, 85], true);
  drawCalcRow('Amount Paid:', formatRs(sale.amountReceived), [15, 23, 42], false);
  if (sale.balanceDue > 0) {
    drawCalcRow('Balance Due:', formatRs(sale.balanceDue), [185, 28, 28], true);
  }
  drawCalcRow(
    'Payment Status:',
    payStatus,
    payStatus === 'PAID' ? [21, 128, 61] : [180, 83, 9],
    true
  );

  // --- SECTION G: CUSTOMER SAVINGS ---
  if (sale.totalDiscount > 0) {
    ensureSpace(14);
    y += 2;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(134, 239, 172);
    doc.setLineWidth(0.4);
    doc.roundedRect(MARGIN, y, CONTENT_WIDTH, 8.5, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(21, 128, 61);
    doc.text(
      `YOU SAVED ${formatRs(sale.totalDiscount)} ON THIS BILL!`,
      PAGE_WIDTH / 2,
      y + 5.7,
      { align: 'center' }
    );
    y += 12;
  }

  // --- SECTION H: BARCODE & FOOTER ---
  ensureSpace(34);
  y += 2;
  const bars = encodeCode128Bars(sale.billNumber);
  const totalUnits = bars.reduce((a, b) => a + b, 0);
  const barcodeWidth = 56;
  const unitW = barcodeWidth / totalUnits;
  let bx = (PAGE_WIDTH - barcodeWidth) / 2;
  doc.setFillColor(15, 23, 42);
  bars.forEach((w, idx) => {
    if (idx % 2 === 0) {
      doc.rect(bx, y, w * unitW, 10, 'F');
    }
    bx += w * unitW;
  });
  y += 13.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(sale.billNumber, PAGE_WIDTH / 2, y, { align: 'center' });

  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    (settings.receiptFooter || `THANK YOU FOR SHOPPING AT ${shopName}!`).toUpperCase(),
    PAGE_WIDTH / 2,
    y,
    { align: 'center' }
  );

  if (settings.exchangePolicy?.trim()) {
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const policyLines = doc.splitTextToSize(settings.exchangePolicy.trim(), CONTENT_WIDTH - 10);
    doc.text(policyLines, PAGE_WIDTH / 2, y, { align: 'center' });
  }

  return doc;
}

/**
 * Downloads the A4 Retail Cash Memo PDF
 */
export function downloadReceiptPDF(sale: Sale, settings: ShopSettings): void {
  const doc = generateReceiptPDF(sale, settings);
  const filename = `Tara_Collection_Bill_${sale.billNumber}.pdf`;
  doc.save(filename);
}

/**
 * Shares the A4 Customer PDF via Android Native FileProvider (WhatsApp), Web Share API, or Desktop fallback
 */
export async function sharePDFOnWhatsApp(
  sale: Sale,
  settings: ShopSettings,
  recipientMobile?: string
): Promise<{ success: boolean; method: 'web_share' | 'whatsapp_web' }> {
  const targetMobile = (recipientMobile || sale.customerMobile || '').replace(/\D/g, '');
  const doc = generateReceiptPDF(sale, settings);
  const filename = `Tara_Collection_Bill_${sale.billNumber}.pdf`;
  const shareText = `Greetings from ${settings.shopName}! Please find attached your Retail Cash Memo #${sale.billNumber} (Total: ${formatRs(sale.finalPayable)}). Thank you for shopping with us!`;

  // 1. Native Android APK Share via FileProvider
  const androidPrint = (
    window as unknown as {
      AndroidPrint?: { sharePDF?: (b64: string, name: string, msg: string) => boolean };
    }
  ).AndroidPrint;
  if (androidPrint && typeof androidPrint.sharePDF === 'function') {
    const dataUri = doc.output('datauristring');
    const base64Pdf = dataUri.split(',')[1] || '';
    if (base64Pdf && androidPrint.sharePDF(base64Pdf, filename, shareText)) {
      return { success: true, method: 'web_share' };
    }
  }

  const pdfBlob = doc.output('blob');

  // 2. Native Web Share API with File Attachment (Mobile browsers)
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    const file = new File([pdfBlob], filename, { type: 'application/pdf' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `${settings.shopName} - Cash Memo #${sale.billNumber}`,
          text: shareText,
        });
        return { success: true, method: 'web_share' };
      } catch (err) {
        console.log('Native share closed/cancelled', err);
      }
    }
  }

  // 3. Fallback for Desktop Browsers (download PDF + open WhatsApp chat)
  doc.save(filename);

  const cleanMobile = targetMobile.length === 10 ? `91${targetMobile}` : targetMobile;
  const message = encodeURIComponent(
    `Greetings from *${settings.shopName}*! Here is your Retail Cash Memo *#${sale.billNumber}* (Total: *${formatRs(sale.finalPayable)}*).\n\nYour PDF invoice has been downloaded. Thank you for shopping with us!`
  );

  const whatsappUrl = cleanMobile
    ? `https://api.whatsapp.com/send?phone=${cleanMobile}&text=${message}`
    : `https://api.whatsapp.com/send?text=${message}`;

  window.open(whatsappUrl, '_blank');
  return { success: true, method: 'whatsapp_web' };
}
