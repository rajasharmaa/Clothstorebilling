import { Product, ClothingCategory, CLOTHING_CATEGORIES } from '../types';

/**
 * Ponytail: minimal, stdlib Blob CSV export with UTF-8 BOM
 * No external dependencies. Works in Browsers, Android WebView, and Electron.
 */
export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number | undefined | null)[][]
) {
  const escapeCell = (val: string | number | undefined | null) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];

  // \uFEFF BOM ensures Microsoft Excel and Google Sheets render UTF-8 (Hindi/Devanagari, ₹ symbol) properly
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parse stock CSV (Name,Category,SKU,Barcode,Size,Color,Cost,Selling,MRP,Stock) into Product[]
 */
export function parseStockCSV(
  csvText: string,
  shopName = 'Tara',
  lowStockThreshold = 3
): { products: Product[]; variantCount: number } {
  const clean = csvText.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { products: [], variantCount: 0 };

  const parseRow = (line: string) =>
    line
      .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
      .map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim());

  const grouped = new Map<string, Product>();
  let variantCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseRow(lines[i]);
    const name = cols[0];
    if (!name) continue;
    const cat = (
      CLOTHING_CATEGORIES.includes(cols[1] as ClothingCategory) ? cols[1] : 'Other'
    ) as ClothingCategory;
    const sku = cols[2] || `${cat.slice(0, 3).toUpperCase()}-${i}`;
    const barcode = cols[3] || '';
    const size = cols[4] || 'Free';
    const color = cols[5] || 'Mix';
    const cost = Math.max(0, parseFloat(cols[6]) || 0);
    const price = Math.max(0, parseFloat(cols[7]) || 0);
    const mrp = Math.max(price, parseFloat(cols[8]) || price);
    const stock = Math.max(0, parseInt(cols[9], 10) || 0);

    const key = `${name.toLowerCase()}::${cat}`;
    let prod = grouped.get(key);
    if (!prod) {
      prod = {
        id: `prod_${Date.now()}_${i}`,
        name,
        code: `${cat.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-3)}${i}`,
        category: cat,
        brand: shopName,
        variants: [],
        active: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      grouped.set(key, prod);
    }
    prod.variants.push({
      id: `var_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      sku,
      barcode,
      size,
      color,
      purchasePrice: cost,
      sellingPrice: price,
      mrp,
      stock,
      minStockAlert: lowStockThreshold,
    });
    variantCount++;
  }

  return { products: Array.from(grouped.values()), variantCount };
}
