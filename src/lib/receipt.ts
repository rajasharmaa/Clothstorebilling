import { Sale, ShopSettings } from '../types';

// Standard ISO/IEC 15417 Code 128 bar/space width patterns (0..106)
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export function encodeCode128Bars(text: string): number[] {
  const clean = (text || '0000').replace(/[^\x20-\x7E]/g, '');
  const codes: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop
  const widths: number[] = [];
  for (const c of codes) {
    const pat = CODE128_PATTERNS[c] || CODE128_PATTERNS[0];
    for (let j = 0; j < pat.length; j++) {
      widths.push(Number(pat[j]));
    }
  }
  return widths;
}

export function generateCode128SVG(text: string, height = 38): string {
  const bars = encodeCode128Bars(text);
  const totalUnits = bars.reduce((a, b) => a + b, 0);
  let x = 0;
  let rects = '';
  bars.forEach((w, i) => {
    if (i % 2 === 0) {
      rects += `<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`;
    }
    x += w;
  });
  return `<svg viewBox="0 0 ${totalUnits} ${height}" width="100%" height="${height}" preserveAspectRatio="none" style="display:block;max-width:220px;margin:0 auto;">${rects}</svg>`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(amount)
    .replace('₹', '₹ ');
}

export function generateThermalReceiptHTML(
  sale: Sale,
  settings: ShopSettings,
  paperWidth: '58mm' | '80mm' = '80mm'
): string {
  const is58 = paperWidth === '58mm';
  // Physical printable area on thermal heads: 58mm roll (~218px max), 80mm roll (~72mm)
  const printableWidth = is58 ? '58mm' : '72mm';
  const baseFontSize = is58 ? '10px' : '13px';
  const headingSize = is58 ? '13.5px' : '19px';
  const smallFontSize = is58 ? '9.5px' : '11.5px';
  const microFontSize = is58 ? '9px' : '11px';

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

  const fmtPct = (pct: number) =>
    `${pct.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`;

  const itemsHtml = sale.items
    .map((item, idx) => {
      const itemNet = item.finalAmount.toFixed(2);
      const skuPrefix =
        item.sku && item.sku.toUpperCase() !== 'CUSTOM' ? `${item.sku} - ` : '';
      const sizeStr = item.size ? ` (${item.size})` : '';
      const colorStr = item.color || 'Mix';
      const itemBase = item.rate * item.quantity;
      const itemPct =
        item.discountAmount > 0
          ? item.discountPercent > 0
            ? item.discountPercent
            : itemBase > 0
            ? (item.discountAmount / itemBase) * 100
            : 0
          : 0;
      const disBadge = itemPct > 0 ? ` (-${fmtPct(itemPct)})` : '';

      return `
      <div style="border-bottom: 1px dashed #000; padding: 4px 0;">
        <div style="font-weight: 800; color: #000; font-size: ${baseFontSize}; line-height: 1.3; word-break: break-word;">
          ${idx + 1}. ${skuPrefix}${item.productName || 'Item'}${sizeStr}
        </div>
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 4px; width: 100%; min-width: 0; font-size: ${microFontSize}; color: #000; margin-top: 2px;">
          <span style="min-width: 0; overflow-wrap: break-word;">${colorStr} | <span class="num">${item.quantity} x ${item.rate.toFixed(2)}</span>${disBadge ? ` <strong class="num">${disBadge}</strong>` : ''}</span>
          <span class="num" style="font-weight: 800; font-size: ${baseFontSize};">${itemNet}</span>
        </div>
      </div>
    `;
    })
    .join('');

  const totalQty = sale.items.reduce((sum, i) => sum + i.quantity, 0);
  const rawTotal = Math.max(0, sale.totalOriginalAmount - sale.totalDiscount);
  const roundOff =
    typeof sale.roundOff === 'number'
      ? sale.roundOff
      : Math.round((sale.finalPayable - rawTotal + Number.EPSILON) * 100) / 100;
  const returnAmt = Math.max(0, sale.amountReceived - sale.finalPayable);
  const discountPercent =
    sale.totalOriginalAmount > 0
      ? (sale.totalDiscount / sale.totalOriginalAmount) * 100
      : 0;
  const discountPctStr = fmtPct(discountPercent);
  const barcodeSvg = generateCode128SVG(sale.billNumber, is58 ? 32 : 38);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt - ${sale.billNumber}</title>
  <style>
    @page {
      margin: 0;
      size: ${paperWidth} auto;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0 auto;
      padding: ${is58 ? '3mm 2.5mm 16px 2.5mm' : '6px 4px 28px 4px'};
      width: ${printableWidth};
      max-width: ${is58 ? '218px' : printableWidth};
      font-size: ${baseFontSize};
      line-height: ${is58 ? '1.3' : '1.35'};
      color: #000;
      word-break: break-word;
      overflow-wrap: break-word;
      overflow-x: hidden;
      overflow-y: auto;
    }
    .thermal-58mm {
      width: 100%;
      box-sizing: border-box;
      overflow-x: hidden;
      font-size: 10px;
      line-height: 1.3;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .bold { font-weight: 700; }
    .num {
      white-space: nowrap;
      flex-shrink: 0;
      text-align: right;
      font-variant-numeric: tabular-nums;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .flex-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      width: 100%;
      min-width: 0;
      gap: 4px;
    }
    .flex-row > span:first-child {
      min-width: 0;
      overflow-wrap: break-word;
    }
    .divider {
      border-top: 1px dashed #000;
      width: 100%;
      margin: ${is58 ? '4px 0' : '6px 0'};
    }
    .double-divider {
      border-top: 2px dashed #000;
      width: 100%;
      margin: ${is58 ? '4px 0' : '6px 0'};
    }
    .discount-banner {
      background: #000;
      color: #fff;
      font-weight: ${is58 ? '700' : '800'};
      padding: ${is58 ? '3px 5px' : '4px 6px'};
      border-radius: 2px;
      margin: 3px 0;
      width: 100%;
      box-sizing: border-box;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: nowrap;
      gap: 4px;
      font-size: ${is58 ? '10px' : '13px'};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .discount-banner span {
      white-space: nowrap;
      flex-shrink: 0;
    }
    .savings-strip {
      border-top: 1px dashed #000;
      border-bottom: 1px dashed #000;
      padding: ${is58 ? '3px 2px' : '4px 2px'};
      margin: ${is58 ? '4px 0' : '6px 0'};
      width: 100%;
      text-align: center;
      font-weight: 800;
      font-size: ${smallFontSize};
      text-transform: uppercase;
      letter-spacing: 0.2px;
      color: #000;
      white-space: nowrap;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: inherit;
      color: #000;
    }
    th {
      border-bottom: 1px dashed #000;
      padding: 3px 0;
      font-weight: 700;
      font-size: ${smallFontSize};
      text-transform: uppercase;
      color: #000;
    }
    .savings-box {
      border: 1px dashed #000;
      background: #f4f4f4;
      padding: 5px;
      margin: 6px 0;
      text-align: center;
      font-weight: 800;
      font-size: ${baseFontSize};
      letter-spacing: 0.3px;
      color: #000;
    }
    .footer-box {
      margin-top: 8px;
      font-size: ${smallFontSize};
      color: #000;
      line-height: 1.35;
      word-break: break-word;
      overflow-wrap: break-word;
    }
    @media print {
      html, body {
        width: ${printableWidth} !important;
        max-width: ${printableWidth} !important;
        margin: 0 auto !important;
        padding: ${is58 ? '2mm 2mm 8mm 2mm' : '3mm 2mm 12mm 2mm'} !important;
        color: #000 !important;
      }
    }
  </style>
</head>
<body class="${is58 ? 'thermal-58mm' : 'thermal-80mm'}">
  <div class="text-center">
    <div style="font-size: ${headingSize}; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; color: #000; line-height: 1.25;">
      ${settings?.shopName || 'TARA COLLECTION'}
    </div>
    <div style="font-size: ${smallFontSize}; font-weight: 700; margin-top: 2px; color: #000; line-height: 1.3;">
      ${settings?.tagline || ''}
    </div>
    <div style="font-size: ${microFontSize}; font-weight: 600; margin-top: 2px; color: #000; line-height: 1.35;">
      ${settings?.address || ''}
    </div>
    <div style="font-size: ${smallFontSize}; font-weight: 700; margin-top: 2px; color: #000;">
      Ph: ${settings?.phone || ''}
    </div>
    <div style="margin-top: 5px; font-weight: 800; font-size: ${smallFontSize}; letter-spacing: 0.5px; color: #000;">
      *** RETAIL CASH MEMO ***
    </div>
  </div>

  <div class="divider"></div>

  <div style="line-height: 1.35; font-size: ${smallFontSize};">
    ${
      is58
        ? `
    <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"><strong>Memo #:</strong> <span class="num" style="font-weight: 800;">${sale.billNumber}</span></div>
    <div class="flex-row">
      <span class="num">${formattedDate}</span>
      <span class="num">${formattedTime}</span>
    </div>
    <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"><strong>Cashier:</strong> ${sale.cashierName.replace(/\s*\(Cashier\)\s*/i, '').trim()}</div>
    `
        : `
    <div class="flex-row">
      <span><strong>Memo #:</strong> <span class="num" style="font-weight: 800;">${sale.billNumber}</span></span>
      <span class="num"><strong>Date:</strong> ${formattedDate}</span>
    </div>
    <div class="flex-row">
      <span style="white-space: nowrap;"><strong>Cashier:</strong> ${sale.cashierName}</span>
      <span class="num"><strong>Time:</strong> ${formattedTime}</span>
    </div>
    `
    }
    ${sale.customerName || sale.customerMobile
      ? `<div style="margin-top: 2px; word-break: break-word;"><strong>Customer:</strong> ${sale.customerName || 'Walk-in'}${sale.customerMobile ? ` (<span class="num">${sale.customerMobile}</span>)` : ''}</div>`
      : ''
    }
  </div>

  <div class="divider"></div>

  <div class="flex-row" style="font-weight: 800; font-size: ${smallFontSize}; text-transform: uppercase; border-bottom: 1px dashed #000; padding-bottom: 3px;">
    <span>SN &nbsp; Item &amp; Details</span>
    <span class="num">Net</span>
  </div>
  <div>
    ${itemsHtml}
  </div>

  <div style="line-height: 1.5; font-size: ${baseFontSize}; margin-top: 5px;">
    <div class="flex-row">
      <span style="font-weight: 600;">Total Qty :</span>
      <span class="num" style="font-weight: 700;">${totalQty.toFixed(2)}</span>
    </div>
    <div class="flex-row">
      <span style="font-weight: 600;">Amount :</span>
      <span class="num" style="font-weight: 700;">₹${sale.totalOriginalAmount.toFixed(2)}</span>
    </div>
    ${sale.totalDiscount > 0
      ? `
    <div class="discount-banner">
      <span>${is58 ? `DISC (${discountPctStr} OFF)` : `DISCOUNT (${discountPctStr} OFF)`}</span>
      <span class="num">-₹${sale.totalDiscount.toFixed(2)}</span>
    </div>`
      : ''
    }
    ${Math.abs(roundOff) > 0.001
      ? `
    <div class="flex-row">
      <span style="font-weight: 600;">Total Amount :</span>
      <span class="num" style="font-weight: 700;">₹${rawTotal.toFixed(2)}</span>
    </div>
    <div class="flex-row">
      <span style="font-weight: 600;">Round Off :</span>
      <span class="num" style="font-weight: 700;">${roundOff > 0 ? '+' : ''}₹${roundOff.toFixed(2)}</span>
    </div>`
      : ''
    }
  </div>

  <div class="double-divider"></div>

  <div class="flex-row" style="font-size: ${is58 ? '12.5px' : '17px'}; font-weight: 900; color: #000;">
    <span>Net Amount :</span>
    <span class="num">₹${sale.finalPayable.toFixed(2)}</span>
  </div>

  ${sale.totalDiscount > 0
    ? `
  <div class="savings-strip">
    &#9733; ${is58 ? `SAVED ₹${sale.totalDiscount.toFixed(2)} (${discountPctStr})` : `YOU SAVED ₹${sale.totalDiscount.toFixed(2)} (${discountPctStr})`} &#9733;
  </div>`
    : ''
  }

  <div style="line-height: 1.45; font-size: ${smallFontSize}; margin-top: 4px;">
    <div class="flex-row">
      <span style="font-weight: 600;">Received Amt :</span>
      <span class="num" style="font-weight: 700;">₹${sale.amountReceived.toFixed(2)}</span>
    </div>
    <div class="flex-row">
      <span style="font-weight: 600;">Return Amt :</span>
      <span class="num" style="font-weight: 700;">₹${returnAmt.toFixed(2)}</span>
    </div>
    <div style="font-weight: 700; padding-top: 2px;">${sale.paymentMode} - <span class="num">₹${sale.finalPayable.toFixed(2)}</span></div>
    <div class="flex-row" style="font-weight: 700;">
      <span>Due : <span class="num">₹${sale.balanceDue.toFixed(2)}</span></span>
      <span>${sale.balanceDue <= 0 ? 'PAID' : 'DUE'}</span>
    </div>
  </div>

  <div style="border: 1px solid #000; height: 28px; margin: 8px 0 6px;"></div>

  <div class="text-center" style="margin: 6px 0;">
    ${barcodeSvg}
    <div style="font-family: monospace; font-size: ${smallFontSize}; font-weight: 700; letter-spacing: 1px; margin-top: 2px;">${sale.billNumber}</div>
  </div>

  <div class="footer-box" style="text-align: left;">
    <div style="font-weight: 800; font-size: ${smallFontSize}; color: #000; margin-bottom: 2px;">Terms &amp; Conditions</div>
    ${settings?.exchangePolicy
        ? `<div style="font-size: ${microFontSize}; font-weight: 600; color: #000; line-height: 1.35;">${settings.exchangePolicy}</div>`
        : ''
    }
    <div class="text-center" style="margin-top: 6px; font-weight: 800; font-size: ${smallFontSize}; color: #000;">|| Thank You Visit Again ||</div>
  </div>
</body>
</html>
`;
}

export function generateA4ReceiptHTML(sale: Sale, settings: ShopSettings): string {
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

  const payStatus =
    sale.balanceDue <= 0 ? 'PAID' : sale.amountReceived > 0 ? 'PARTIAL' : 'PENDING';

  const billBase = Math.max(0, sale.totalOriginalAmount - sale.totalItemDiscount);
  const billDiscPct =
    sale.billDiscountType === 'PERCENT' && sale.billDiscountPercent > 0
      ? sale.billDiscountPercent
      : billBase > 0
        ? (sale.billDiscountAmount / billBase) * 100
        : 0;
  const cleanPct = (n: number) => `${n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`;

  const rows = sale.items
    .map((item, idx) => {
      const lineBase = item.rate * item.quantity;
      const itemPct =
        item.discountPercent > 0
          ? item.discountPercent
          : lineBase > 0
            ? (item.discountAmount / lineBase) * 100
            : 0;
      return `
    <tr style="border-bottom: 1px solid #e2e8f0;">
      <td style="padding: 10px 8px; vertical-align: top;">
        <div style="font-weight: 700; color: #0f172a; word-break: break-word;">${idx + 1}. ${item.productName}</div>
        <div style="font-size: 12px; color: #475569; margin-top: 2px;">Size: ${item.size} &nbsp;|&nbsp; Colour: ${item.color}</div>
        ${item.discountAmount > 0
          ? `<div style="font-size: 11.5px; font-weight: 700; color: #15803d; margin-top: 2px;">Discount: ${cleanPct(itemPct)} (-₹${item.discountAmount.toFixed(2)})</div>`
          : ''
        }
      </td>
      <td style="padding: 10px 8px; text-align: center; vertical-align: top; font-weight: 700;">${item.quantity}</td>
      <td style="padding: 10px 8px; text-align: right; vertical-align: top;">₹${item.rate.toFixed(2)}</td>
      <td style="padding: 10px 8px; text-align: right; vertical-align: top; font-weight: 700; color: #0f172a;">
        ₹${item.finalAmount.toFixed(2)}
      </td>
    </tr>`;
    })
    .join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Retail Cash Memo - ${sale.billNumber}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 20px;
      color: #0f172a;
      background: #fff;
      font-size: 13px;
      line-height: 1.45;
    }
    table { width: 100%; border-collapse: collapse; }
    th {
      background: #0f172a;
      color: #fff;
      padding: 8px;
      font-weight: 700;
      font-size: 12px;
      letter-spacing: 0.3px;
    }
  </style>
</head>
<body>
  <div style="text-align: center; border-bottom: 2px solid #1d4ed8; padding-bottom: 12px; margin-bottom: 12px;">
    <img src="${settings.logoUrl || './logo.jpg'}" alt="Logo" style="height: 52px; margin: 0 auto 6px; display: block; object-fit: contain;" />
    <div style="font-size: 22px; font-weight: 800; color: #0f172a; letter-spacing: 0.5px;">${settings.shopName.toUpperCase()}</div>
    <div style="font-size: 12px; font-weight: 700; color: #1d4ed8; margin-top: 2px;">${settings.tagline.toUpperCase()}</div>
    <div style="font-size: 12px; color: #475569; margin-top: 3px;">${settings.address}</div>
    <div style="font-size: 12px; font-weight: 700; color: #1e293b; margin-top: 2px;">Phone / WhatsApp: ${settings.phone}</div>
  </div>

  <div style="text-align: center; font-size: 14px; font-weight: 800; letter-spacing: 1px; color: #0f172a; padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; margin-bottom: 12px;">
    RETAIL CASH MEMO
  </div>

  <div style="display: flex; justify-content: space-between; gap: 16px; margin-bottom: 14px; font-size: 12.5px;">
    <div style="space-y: 3px;">
      <div><span style="color: #64748b;">Bill Number:</span> <strong>${sale.billNumber}</strong></div>
      <div><span style="color: #64748b;">Bill Date:</span> <strong>${formattedDate}</strong></div>
      <div><span style="color: #64748b;">Bill Time:</span> <strong>${formattedTime}</strong></div>
      ${sale.cashierName ? `<div><span style="color: #64748b;">Cashier:</span> <strong>${sale.cashierName}</strong></div>` : ''}
    </div>
    <div style="text-align: right;">
      ${sale.customerName ? `<div><span style="color: #64748b;">Customer Name:</span> <strong>${sale.customerName}</strong></div>` : ''}
      ${sale.customerMobile ? `<div><span style="color: #64748b;">Customer Mobile:</span> <strong>${sale.customerMobile}</strong></div>` : ''}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="text-align: left; width: 54%;">ITEM DESCRIPTION</th>
        <th style="width: 10%; text-align: center;">QTY</th>
        <th style="text-align: right; width: 18%;">RATE</th>
        <th style="text-align: right; width: 18%;">AMOUNT</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>

  <div style="margin-top: 16px; margin-left: auto; width: 56%; min-width: 240px; font-size: 12.5px;">
    <table style="width: 100%;">
      <tr>
        <td style="padding: 4px 0; color: #475569;">Subtotal:</td>
        <td style="padding: 4px 0; text-align: right; font-weight: 600;">₹${sale.totalOriginalAmount.toFixed(2)}</td>
      </tr>
      ${sale.totalItemDiscount > 0 ? `
      <tr>
        <td style="padding: 4px 0; color: #15803d; font-weight: 600;">Item Discount:</td>
        <td style="padding: 4px 0; text-align: right; color: #15803d; font-weight: 700;">-₹${sale.totalItemDiscount.toFixed(2)}</td>
      </tr>` : ''}
      ${sale.billDiscountAmount > 0 ? `
      <tr>
        <td style="padding: 4px 0; color: #15803d; font-weight: 600;">Bill Discount${billDiscPct > 0 ? ` (${cleanPct(billDiscPct)})` : ''}:</td>
        <td style="padding: 4px 0; text-align: right; color: #15803d; font-weight: 700;">-₹${sale.billDiscountAmount.toFixed(2)}</td>
      </tr>` : ''}
      ${sale.totalDiscount > 0 ? `
      <tr>
        <td style="padding: 4px 0; color: #15803d; font-weight: 700;">Total Discount:</td>
        <td style="padding: 4px 0; text-align: right; color: #15803d; font-weight: 700;">-₹${sale.totalDiscount.toFixed(2)}</td>
      </tr>` : ''}
      <tr>
        <td colspan="2" style="padding-top: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center; background: #eff6ff; border: 1.5px solid #1d4ed8; border-radius: 6px; padding: 8px 10px;">
            <span style="font-size: 14px; font-weight: 800; color: #0f172a;">GRAND TOTAL:</span>
            <span style="font-size: 16px; font-weight: 900; color: #1d4ed8;">₹${sale.finalPayable.toFixed(2)}</span>
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding: 5px 0 2px; color: #475569;">Payment Mode:</td>
        <td style="padding: 5px 0 2px; text-align: right; font-weight: 700;">${sale.paymentMode}</td>
      </tr>
      <tr>
        <td style="padding: 2px 0; color: #475569;">Amount Paid:</td>
        <td style="padding: 2px 0; text-align: right; font-weight: 600;">₹${sale.amountReceived.toFixed(2)}</td>
      </tr>
      ${sale.balanceDue > 0 ? `
      <tr>
        <td style="padding: 2px 0; color: #b91c1c; font-weight: 700;">Balance Due:</td>
        <td style="padding: 2px 0; text-align: right; color: #b91c1c; font-weight: 700;">₹${sale.balanceDue.toFixed(2)}</td>
      </tr>` : ''}
      <tr>
        <td style="padding: 2px 0; color: #475569;">Payment Status:</td>
        <td style="padding: 2px 0; text-align: right; font-weight: 700; color: ${payStatus === 'PAID' ? '#15803d' : '#b45309'};">${payStatus}</td>
      </tr>
    </table>
  </div>

  ${sale.totalDiscount > 0 ? `
  <div style="margin-top: 14px; background: #f0fdf4; border: 1px solid #86efac; border-radius: 6px; padding: 8px; text-align: center; color: #15803d; font-weight: 800; font-size: 13px;">
    YOU SAVED ₹${sale.totalDiscount.toFixed(2)} ON THIS BILL!
  </div>` : ''}

  <div style="margin-top: 22px; text-align: center; border-top: 1px solid #cbd5e1; padding-top: 12px;">
    <div style="font-weight: 800; font-size: 12.5px; color: #0f172a;">
      ${(settings.receiptFooter || `THANK YOU FOR SHOPPING AT ${settings.shopName}!`).toUpperCase()}
    </div>
    ${settings.exchangePolicy ? `<div style="font-size: 11px; color: #475569; margin-top: 4px;">${settings.exchangePolicy}</div>` : ''}
  </div>
</body>
</html>
`;
}

/**
 * Generate formatted text for instant WhatsApp sharing
 */
export function generateWhatsAppMessage(sale: Sale, settings: ShopSettings): string {
  const dateObj = new Date(sale.date);
  const formattedDate = dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  let msg = `*${settings.shopName}*\n`;
  msg += `${settings.tagline}\n`;
  msg += `Address: ${settings.address}\n`;
  msg += `Phone: ${settings.phone}\n\n`;
  msg += `*RETAIL CASH MEMO*\n`;
  msg += `Bill No: *${sale.billNumber}*\n`;
  msg += `Date: ${formattedDate}\n`;
  if (sale.customerName) msg += `Customer: ${sale.customerName}\n`;
  msg += `--------------------------------\n`;

  sale.items.forEach((item, i) => {
    msg += `${i + 1}. *${item.productName}*\n`;
    msg += `   Size: ${item.size} | Colour: ${item.color} | Qty: ${item.quantity}\n`;
    msg += `   Rate: Rs. ${item.rate.toFixed(2)} | Amount: *Rs. ${item.finalAmount.toFixed(2)}*\n`;
    if (item.discountAmount > 0) {
      msg += `   (Discount: -Rs. ${item.discountAmount.toFixed(2)})\n`;
    }
  });

  msg += `--------------------------------\n`;
  msg += `Subtotal: Rs. ${sale.totalOriginalAmount.toFixed(2)}\n`;
  if (sale.totalDiscount > 0) {
    msg += `Total Discount: -Rs. ${sale.totalDiscount.toFixed(2)}\n`;
  }
  msg += `*GRAND TOTAL: Rs. ${sale.finalPayable.toFixed(2)}*\n`;
  if (sale.totalDiscount > 0) {
    msg += `*YOU SAVED: Rs. ${sale.totalDiscount.toFixed(2)}!*\n`;
  }
  msg += `Payment Mode: ${sale.paymentMode}\n`;
  if (sale.balanceDue > 0) {
    msg += `Balance Due: Rs. ${sale.balanceDue.toFixed(2)}\n`;
  }
  msg += `\n${settings.receiptFooter}\n`;
  msg += `Exchange policy: ${settings.exchangePolicy}`;

  return msg;
}

/**
 * Trigger print via Native Android Print, Android USB OTG RawBT, Electron silent print, or hidden iframe
 */
export async function triggerPrint(
  sale: Sale,
  settings: ShopSettings,
  paperWidth: '58mm' | '80mm' | 'A4' = '80mm',
  mode: 'auto' | 'rawbt' | 'standard' = 'auto'
): Promise<{ success: boolean; message?: string }> {
  type WinWithNative = Window & {
    electronAPI?: { silentPrint: (h: string, p: string, w: string) => Promise<{ success?: boolean }> };
    AndroidPrint?: {
      printHTML?: (h: string, name: string) => void;
      printRawBT?: (b64: string) => boolean;
    };
  };
  const win = typeof window !== 'undefined' ? (window as unknown as WinWithNative) : undefined;
  const isElectron = !!win?.electronAPI;
  const androidPrint = win?.AndroidPrint;

  const html =
    paperWidth === 'A4'
      ? generateA4ReceiptHTML(sale, settings)
      : generateThermalReceiptHTML(sale, settings, paperWidth);

  // 1. Android Native APK Environment (Phone APK)
  if (androidPrint && typeof androidPrint.printHTML === 'function') {
    const base64Html = btoa(unescape(encodeURIComponent(html)));

    if (mode === 'rawbt') {
      try {
        const sent = androidPrint.printRawBT(base64Html);
        return {
          success: sent,
          message: sent
            ? 'OTG Thermal Printer ko command bhej di gayi!'
            : 'RawBT Thermal Printer app kholi ja rahi hai...',
        };
      } catch (e) {
        console.warn('AndroidPrint RawBT failed, falling back to system print', e);
      }
    }

    // Default or fallback on Android: Native System PrintManager
    try {
      androidPrint.printHTML(html, `Bill_${sale.billNumber}`);
      return { success: true, message: 'Android Print dialog khul raha hai...' };
    } catch (e) {
      console.warn('AndroidPrint printHTML failed', e);
    }
  }

  // 2. Electron Silent Print (for Windows Desktop / Portable EXE)
  if (isElectron) {
    try {
      // Pass html string as first argument to avoid [object Object] coercion in Electron IPC
      const res = await win?.electronAPI?.silentPrint(html, '', paperWidth);
      if (res && res.success) return { success: true, message: 'Print sent to desktop printer!' };
    } catch (e) {
      console.warn('Electron silent print failed, falling back', e);
    }
  }

  // 3. Direct Android USB OTG RawBT Print via custom URI (Browser fallback)
  if (mode === 'rawbt') {
    try {
      const base64Html = btoa(unescape(encodeURIComponent(html)));
      window.location.href = `rawbt:data:text/html;base64,${base64Html}`;
      return { success: true, message: 'Sent to OTG Thermal Printer!' };
    } catch (e) {
      console.warn('RawBT intent failed, falling back to spooler', e);
    }
  }

  // 4. Robust Hidden Iframe Print (Browser & Web fallback)
  return new Promise((resolve) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();

        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            setTimeout(() => {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            }, 3000);
            resolve({ success: true, message: 'Print window opened' });
          } catch (err) {
            console.error('Iframe print error', err);
            window.print();
            resolve({ success: true });
          }
        }, 400);
      } else {
        window.print();
        resolve({ success: true });
      }
    } catch (err) {
      console.error('Print failed', err);
      window.print();
      resolve({ success: true });
    }
  });
}

/**
 * Direct 1-tap OTG USB Thermal Printer function for Android
 */
export function printViaOTGUsb(
  sale: Sale,
  settings: ShopSettings,
  paperWidth: '58mm' | '80mm' = '80mm'
): Promise<{ success: boolean; message?: string }> {
  return triggerPrint(sale, settings, paperWidth, 'rawbt');
}
