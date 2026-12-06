import React, { useState } from 'react';
import {
  Product,
  ProductVariant,
  ClothingCategory,
  CLOTHING_CATEGORIES,
  STANDARD_SIZES,
  POPULAR_COLORS,
  User,
  ShopSettings,
} from '../../types';
import { StorageService } from '../../lib/storage';
import {
  Layers,
  Search,
  Plus,
  AlertTriangle,
  Package,
  Edit2,
  Trash2,
  X,
  Check,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  Download,
  Upload,
  Camera,
  Printer,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../lib/i18n';
import { exportToCSV, parseStockCSV } from '../../lib/csvExport';
import { generateCode128SVG } from '../../lib/receipt';
import { CameraScannerModal } from '../pos/CameraScannerModal';

interface MobileStockManagerProps {
  currentUser: User;
  shopSettings: ShopSettings;
}

export const MobileStockManager: React.FC<MobileStockManagerProps> = ({
  currentUser,
  shopSettings,
}) => {
  const { tr, language } = useLanguage();
  const [products, setProducts] = useState<Product[]>(StorageService.getProducts());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');

  // Stock Adjustment Bottom Sheet State
  const [adjustmentTarget, setAdjustmentTarget] = useState<{
    product: Product;
    variant: ProductVariant;
  } | null>(null);
  const [adjustAction, setAdjustAction] = useState<'ADD' | 'REMOVE' | 'SET'>('SET');
  const [adjustQty, setAdjustQty] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<string>('New Stock');
  const [editSellingPrice, setEditSellingPrice] = useState<number>(0);
  const [editBarcode, setEditBarcode] = useState<string>('');
  const [applyPriceToAllSizes, setApplyPriceToAllSizes] = useState<boolean>(false);

  // Add Product Mobile Sheet State
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductCategory, setNewProductCategory] = useState<ClothingCategory>('Jeans');
  const [quickBatchRate, setQuickBatchRate] = useState<string>('999');
  const [quickBatchQty, setQuickBatchQty] = useState<string>('10');
  const [editingProductMeta, setEditingProductMeta] = useState<{
    id: string;
    name: string;
    category: ClothingCategory;
  } | null>(null);
  const [bulkPriceModal, setBulkPriceModal] = useState<{
    category: string;
    mode: 'ADD_RS' | 'SUB_RS' | 'ADD_PCT' | 'SET';
    value: string;
  } | null>(null);
  const [scannerTarget, setScannerTarget] = useState<
    null | { type: 'search' } | { type: 'variant'; index: number } | { type: 'editVariant' }
  >(null);
  const [newProductVariants, setNewProductVariants] = useState<
    Array<{
      size: string;
      color: string;
      purchasePrice: number;
      sellingPrice: number;
      stock: number;
      barcode?: string;
    }>
  >([
    { size: '30', color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 10, barcode: '' },
    { size: '32', color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 10, barcode: '' },
  ]);

  const reload = () => setProducts(StorageService.getProducts());

  const lowStockThreshold = shopSettings.lowStockThresholdDefault || 3;

  // KPI figures
  const totalProducts = products.length;
  const totalStockQty = products.reduce(
    (acc, p) => acc + p.variants.reduce((sum, v) => sum + v.stock, 0),
    0
  );
  const lowStockCount = products.flatMap((p) =>
    p.variants.filter((v) => v.stock > 0 && v.stock <= (v.minStockAlert || lowStockThreshold))
  ).length;
  const outOfStockCount = products.flatMap((p) => p.variants.filter((v) => v.stock <= 0)).length;

  // Filtered products list
  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;

    if (stockStatusFilter === 'LOW') {
      const hasLow = p.variants.some(
        (v) => v.stock > 0 && v.stock <= (v.minStockAlert || lowStockThreshold)
      );
      if (!hasLow) return false;
    } else if (stockStatusFilter === 'OUT') {
      const hasOut = p.variants.some((v) => v.stock <= 0);
      if (!hasOut) return false;
    }

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const matchName = p.name.toLowerCase().includes(q);
    const matchCat = p.category.toLowerCase().includes(q);
    const matchVariant = p.variants.some(
      (v) => v.size.toLowerCase().includes(q) || v.color.toLowerCase().includes(q)
    );
    return matchName || matchCat || matchVariant;
  });

  // Handle stock + permanent price/barcode update submit
  const quickBumpStock = (productId: string, variantId: string, delta: number) => {
    if (currentUser.role === 'CASHIER') {
      toast.error('Cashiers cannot modify stock');
      return;
    }
    const res = StorageService.adjustStock({
      productId,
      variantId,
      type: delta > 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUB',
      quantity: Math.abs(delta),
      reason: 'Quick Manual Adjust',
    });
    if (res.success) reload();
    else if (res.error) toast.error(res.error);
  };

  const handlePrintBarcodeTag = (product: Product, variant: ProductVariant, priceOverride?: number, barcodeOverride?: string) => {
    const code = (barcodeOverride || variant.barcode || variant.sku || product.code).trim();
    const rate = priceOverride ?? variant.sellingPrice;
    const svg = generateCode128SVG(code, 34);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:50mm 30mm;margin:1mm;}body{font-family:Arial,sans-serif;margin:0;padding:2mm;text-align:center;color:#000;}</style></head><body>
      <div style="font-size:9px;font-weight:900;text-transform:uppercase;letter-spacing:0.4px;">${shopSettings.shopName}</div>
      <div style="font-size:10px;font-weight:700;margin:1px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${product.name}</div>
      <div style="font-size:8.5px;margin-bottom:2px;">Size: <strong>${variant.size}</strong> | ${variant.color} &nbsp; <strong style="font-size:11px;">₹${rate.toFixed(0)}</strong></div>
      ${svg}
      <div style="font-family:monospace;font-size:8px;font-weight:700;margin-top:1px;">${code}</div>
    </body></html>`;
    const androidPrint = (window as unknown as { AndroidPrint?: { printHTML?: (h: string, name: string) => void } }).AndroidPrint;
    if (androidPrint?.printHTML) {
      androidPrint.printHTML(html, `Tag_${code}`);
      toast.success('Printing barcode tag...');
      return;
    }
    const w = window.open('', '_blank', 'width=320,height=220');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 250);
    }
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustmentTarget) return;

    if (currentUser.role === 'CASHIER') {
      toast.error('Cashiers cannot modify product price or stock');
      return;
    }

    let priceOrBarcodeUpdated = false;
    if (
      applyPriceToAllSizes ||
      editSellingPrice !== adjustmentTarget.variant.sellingPrice ||
      editBarcode.trim() !== (adjustmentTarget.variant.barcode || '')
    ) {
      const nextPrice = Math.max(0, editSellingPrice);
      const updatedProduct: Product = {
        ...adjustmentTarget.product,
        updatedAt: new Date().toISOString(),
        variants: adjustmentTarget.product.variants.map((v) => {
          if (v.id === adjustmentTarget.variant.id) {
            return { ...v, sellingPrice: nextPrice, barcode: editBarcode.trim() };
          }
          return applyPriceToAllSizes ? { ...v, sellingPrice: nextPrice } : v;
        }),
      };
      StorageService.saveProduct(updatedProduct);
      priceOrBarcodeUpdated = true;
    }

    let adjType: 'ADJUSTMENT_ADD' | 'ADJUSTMENT_SUB' | 'DAMAGE' = 'ADJUSTMENT_ADD';
    let qtyToApply = adjustQty;

    if (adjustAction === 'ADD') {
      adjType = 'ADJUSTMENT_ADD';
      qtyToApply = adjustQty;
    } else if (adjustAction === 'REMOVE') {
      adjType = adjustReason.toLowerCase().includes('damage') ? 'DAMAGE' : 'ADJUSTMENT_SUB';
      qtyToApply = adjustQty;
    } else {
      // SET exact quantity
      const diff = adjustQty - adjustmentTarget.variant.stock;
      if (diff > 0) {
        adjType = 'ADJUSTMENT_ADD';
        qtyToApply = diff;
      } else if (diff < 0) {
        adjType = 'ADJUSTMENT_SUB';
        qtyToApply = Math.abs(diff);
      } else {
        qtyToApply = 0;
      }
    }

    if (qtyToApply > 0) {
      const res = StorageService.adjustStock({
        variantId: adjustmentTarget.variant.id,
        type: adjType,
        quantity: qtyToApply,
        reason: `${adjustReason} (${adjustAction}: ${qtyToApply} pcs)`,
      });
      if (!res.success) {
        toast.error(res.error || 'Failed to adjust stock');
        return;
      }
    }

    if (priceOrBarcodeUpdated || qtyToApply > 0) {
      toast.success(
        language === 'hi'
          ? 'रेट और स्टॉक सेव हो गया! अब हर बिल में यही रेट आएगा।'
          : 'Price & stock saved! Future bills will use this price automatically.'
      );
    } else {
      toast.info('No changes made');
    }

    setAdjustmentTarget(null);
    reload();
  };

  // Add Product form submit
  const handleSaveNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProductName.trim()) {
      toast.error('Product ka naam likhein');
      return;
    }
    if (newProductVariants.length === 0) {
      toast.error('Kam se kam ek size/color jodein');
      return;
    }

    const prodId = 'prod_' + Date.now();
    const newProduct: Product = {
      id: prodId,
      name: newProductName.trim(),
      code: 'TC-' + Math.floor(100 + Math.random() * 900),
      category: newProductCategory,
      brand: 'Tara Collection',
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      variants: newProductVariants.map((v, i) => ({
        id: `var_${Date.now()}_${i}`,
        productId: prodId,
        sku: `TC-${newProductCategory.slice(0, 3).toUpperCase()}-${v.size.trim()}`,
        barcode: v.barcode?.trim() || '',
        size: v.size.trim(),
        color: v.color.trim(),
        purchasePrice: v.purchasePrice,
        sellingPrice: v.sellingPrice,
        mrp: Math.round(v.sellingPrice * 1.25),
        stock: v.stock,
        minStockAlert: lowStockThreshold,
      })),
    };

    StorageService.saveProduct(newProduct);
    toast.success(`Naya product jod diya: ${newProduct.name}`);
    setIsAddProductOpen(false);
    setNewProductName('');
    setNewProductVariants([
      { size: '30', color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 10, barcode: '' },
      { size: '32', color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 10, barcode: '' },
    ]);
    reload();
  };

  const handleStockBarcodeScan = (code: string) => {
    const trimmed = code.trim();
    if (scannerTarget?.type === 'editVariant') {
      setEditBarcode(trimmed);
      toast.success(`Barcode set: ${trimmed}`);
      return;
    }
    if (scannerTarget?.type === 'variant') {
      const arr = [...newProductVariants];
      if (arr[scannerTarget.index]) {
        arr[scannerTarget.index].barcode = trimmed;
        setNewProductVariants(arr);
        toast.success(`Barcode set: ${trimmed}`);
      }
      return;
    }

    // Search mode: find matching variant and open stock adjust or filter
    const q = trimmed.toLowerCase();
    for (const p of products) {
      const matched = p.variants.find(
        (v) => v.barcode.toLowerCase() === q || v.sku.toLowerCase() === q
      );
      if (matched) {
        setSearch(trimmed);
        setAdjustmentTarget({ product: p, variant: matched });
        setEditSellingPrice(matched.sellingPrice);
        setEditBarcode(matched.barcode || '');
        setAdjustAction('SET');
        setAdjustQty(matched.stock);
        toast.success(`Found: ${p.name} (${matched.size})`);
        return;
      }
    }
    setSearch(trimmed);
    toast.info(`Filtered by: ${trimmed}`);
  };

  const handleExportCSV = () => {
    const headers = [
      'Product Name',
      'Category',
      'SKU',
      'Barcode',
      'Size',
      'Color',
      'Cost Price',
      'Selling Price',
      'MRP',
      'Stock Qty',
    ];
    const rows = filteredProducts.flatMap((p) =>
      p.variants.map((v) => [
        p.name,
        p.category,
        v.sku,
        v.barcode,
        v.size,
        v.color,
        v.purchasePrice,
        v.sellingPrice,
        v.mrp,
        v.stock,
      ])
    );
    exportToCSV(`mobile_stock_${categoryFilter}_${new Date().toISOString().split('T')[0]}`, headers, rows);
    toast.success('Stock exported to CSV');
  };

  // Bulk CSV Import (matches exported CSV format: Name,Category,SKU,Barcode,Size,Color,Cost,Selling,MRP,Stock)
  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const { products: imported, variantCount } = parseStockCSV(
        String(ev.target?.result || ''),
        shopSettings.shopName || 'Tara',
        shopSettings.lowStockThresholdDefault || 3
      );
      if (imported.length === 0) {
        toast.error('CSV file is empty or invalid');
        return;
      }
      imported.forEach((p) => StorageService.saveProduct(p));
      reload();
      toast.success(`Imported ${imported.length} products (${variantCount} items)!`);
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50 min-h-0 select-none">
      {/* ================= TOP SEARCH & FILTER BAR ================= */}
      <div className="bg-white border-b border-slate-200 p-3 space-y-2.5 shrink-0 shadow-xs">
        <div className="flex items-center space-x-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={language === 'hi' ? "स्टॉक खोजें (नाम, साइज़, रंग)..." : "Search stock (Name, Size, Color)..."}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none font-medium"
            />
          </div>

          <button
            onClick={() => setScannerTarget({ type: 'search' })}
            className="p-2 bg-slate-100 hover:bg-slate-200 active:scale-95 border border-slate-300 text-slate-700 rounded-xl flex items-center justify-center shrink-0 h-10 w-10"
            title="Scan Barcode to Find/Adjust Stock"
          >
            <Camera className="w-4 h-4 text-blue-600" />
          </button>

          {currentUser.role !== 'CASHIER' && (
            <>
              <button
                onClick={() => setBulkPriceModal({ category: categoryFilter, mode: 'ADD_RS', value: '' })}
                className="px-2.5 py-2 bg-amber-50 hover:bg-amber-100 active:scale-95 border border-amber-300 text-amber-800 font-bold text-xs rounded-xl shrink-0 h-10"
                title="Update prices of multiple items at once"
              >
                ₹ Rate
              </button>
              <button
                onClick={() => setIsAddProductOpen(true)}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center space-x-1 shrink-0 h-10 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>{language === 'hi' ? "नया कपड़ा" : "Add Product"}</span>
              </button>
            </>
          )}

          <button
            onClick={handleExportCSV}
            className="p-2 bg-slate-100 hover:bg-slate-200 active:scale-95 border border-slate-300 text-slate-700 rounded-xl flex items-center justify-center shrink-0 h-10 w-10"
            title="Download Stock CSV"
          >
            <Download className="w-4 h-4 text-slate-700" />
          </button>

          {currentUser.role !== 'CASHIER' && (
            <label
              className="p-2 bg-emerald-50 hover:bg-emerald-100 active:scale-95 border border-emerald-300 text-emerald-700 rounded-xl flex items-center justify-center shrink-0 h-10 w-10 cursor-pointer"
              title="Import Stock CSV (Bulk Upload)"
            >
              <Upload className="w-4 h-4" />
              <input type="file" accept=".csv" onChange={handleImportCSV} className="hidden" />
            </label>
          )}
        </div>

        {/* Category horizontal scroll chips */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
          <button
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition-all ${
              categoryFilter === 'ALL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {language === 'hi' ? "सभी कपड़े" : "All Items"}
          </button>
          {CLOTHING_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition-all ${
                categoryFilter === cat
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Quick Stock Status Filter Pills */}
        <div className="grid grid-cols-3 gap-2 text-xs font-bold pt-1">
          <button
            onClick={() => setStockStatusFilter('ALL')}
            className={`py-2 px-2 rounded-xl border text-center transition-all ${
              stockStatusFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            <div>{language === 'hi' ? "कुल स्टॉक" : "All Stock"}</div>
            <div className="text-[11px] font-mono mt-0.5">{totalStockQty} pcs</div>
          </button>
          <button
            onClick={() => setStockStatusFilter('LOW')}
            className={`py-2 px-2 rounded-xl border text-center transition-all ${
              stockStatusFilter === 'LOW'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <div>{language === 'hi' ? "कम स्टॉक" : "Low Stock"}</div>
            <div className="text-[11px] font-mono mt-0.5">{lowStockCount} items</div>
          </button>
          <button
            onClick={() => setStockStatusFilter('OUT')}
            className={`py-2 px-2 rounded-xl border text-center transition-all ${
              stockStatusFilter === 'OUT'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <div>{language === 'hi' ? "स्टॉक खत्म" : "Out of Stock"}</div>
            <div className="text-[11px] font-mono mt-0.5">{outOfStockCount} items</div>
          </button>
        </div>
      </div>

      {/* ================= PRODUCT STOCK CARDS FEED ================= */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 pb-24">
        {filteredProducts.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-xs">
            Koi product nahi mila. Upar "Naya Product" button dabakar product jodein.
          </div>
        ) : (
          filteredProducts.map((p) => {
            const totalStock = p.variants.reduce((acc, v) => acc + v.stock, 0);

            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-2.5"
              >
                {/* Header */}
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                      {p.category}
                    </span>
                    <h3 className="font-extrabold text-sm text-slate-900 mt-0.5">{p.name}</h3>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span
                      className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                        totalStock <= 0
                          ? 'bg-rose-100 text-rose-700'
                          : totalStock <= 3
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {totalStock} pcs total
                    </span>
                    {currentUser.role !== 'CASHIER' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProductMeta({
                              id: p.id,
                              name: p.name,
                              category: p.category,
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Rename Product"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`"${p.name}" ko delete karein?`)) {
                              const res = StorageService.deleteProduct(p.id);
                              if (res.success) {
                                toast.success('Product deleted');
                                reload();
                              } else {
                                toast.error(res.error || 'Cannot delete product');
                              }
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Delete Product"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Variants Matrix Chips */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-500">
                    {language === 'hi'
                      ? 'Rate (₹) ya Stock badalne ke liye size par tap karein:'
                      : 'Tap any size to set Price (₹) & Stock:'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {p.variants.map((v) => {
                      const isOut = v.stock <= 0;
                      const isLow = !isOut && v.stock <= (v.minStockAlert || lowStockThreshold);

                      return (
                        <div
                          key={v.id}
                          onClick={() => {
                            setAdjustmentTarget({ product: p, variant: v });
                            setEditSellingPrice(v.sellingPrice);
                            setEditBarcode(v.barcode || '');
                            setApplyPriceToAllSizes(false);
                            setAdjustAction('SET');
                            setAdjustQty(v.stock);
                            setAdjustReason('Physical Count Correction');
                          }}
                          className={`p-2.5 rounded-xl border text-left flex flex-col justify-between gap-1.5 cursor-pointer transition-all ${
                            isOut
                              ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                              : isLow
                              ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                              : 'bg-slate-50 border-slate-200 hover:border-blue-400 text-slate-900'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0">
                              <div className="font-black text-xs truncate">
                                Size {v.size} • <span className="font-medium">{v.color}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Rate: ₹{v.sellingPrice}
                              </div>
                            </div>
                            <div className="text-[9px] uppercase font-bold text-blue-600 shrink-0">
                              Edit
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                quickBumpStock(p.id, v.id, -1);
                              }}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-300 font-black text-sm flex items-center justify-center active:scale-90"
                              title="-1 Stock"
                            >
                              -
                            </button>
                            <span
                              className={`text-xs font-black font-mono ${
                                isOut
                                  ? 'text-rose-600'
                                  : isLow
                                  ? 'text-amber-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {v.stock} pcs
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                quickBumpStock(p.id, v.id, 1);
                              }}
                              className="w-7 h-7 rounded-lg bg-blue-600 text-white font-black text-sm flex items-center justify-center active:scale-90"
                              title="+1 Stock"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ================= BOTTOM SHEET: STOCK ADJUSTMENT ================= */}
      {adjustmentTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end justify-center">
          <div className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">Stock Update Karein</h3>
                <p className="text-xs text-blue-300">
                  {adjustmentTarget.product.name} (Size: {adjustmentTarget.variant.size} /{' '}
                  {adjustmentTarget.variant.color})
                </p>
              </div>
              <button
                onClick={() => setAdjustmentTarget(null)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="p-4 space-y-4 text-xs overflow-y-auto">
              {/* Permanent Selling Price & Barcode */}
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-3">
                <div>
                  <label className="block font-bold text-blue-900 uppercase mb-1">
                    {language === 'hi' ? 'बिक्री रेट (₹) — स्थायी प्राइस' : 'Selling Price (₹) — Saved Permanently'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={editSellingPrice || ''}
                    onChange={(e) => setEditSellingPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-lg font-black font-mono border border-blue-300 rounded-xl bg-white text-blue-700"
                  />
                  <p className="text-[11px] text-blue-700 mt-1 font-medium">
                    {language === 'hi'
                      ? 'एक बार सेव करने के बाद हर बिल में यही रेट अपने आप आएगा।'
                      : 'Once saved, every future bill uses this price automatically.'}
                  </p>
                  {adjustmentTarget.product.variants.length > 1 && (
                    <label className="flex items-center space-x-2 mt-2 text-xs font-bold text-blue-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyPriceToAllSizes}
                        onChange={(e) => setApplyPriceToAllSizes(e.target.checked)}
                        className="w-4 h-4 rounded border-blue-300 text-blue-600"
                      />
                      <span>
                        {language === 'hi'
                          ? 'यही रेट सभी साइज़ पर लागू करें'
                          : 'Apply this price to all sizes'}
                      </span>
                    </label>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Barcode (Optional)
                  </label>
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={editBarcode}
                      onChange={(e) => setEditBarcode(e.target.value)}
                      placeholder="Tag barcode scan ya type karein"
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerTarget({ type: 'editVariant' })}
                      className="px-3 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center space-x-1 shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Scan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handlePrintBarcodeTag(
                          adjustmentTarget.product,
                          adjustmentTarget.variant,
                          editSellingPrice,
                          editBarcode
                        )
                      }
                      className="px-3 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center space-x-1 shrink-0"
                      title="Print Barcode Price Sticker"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Tag</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-100 rounded-2xl flex items-center justify-between">
                <span className="font-bold text-slate-700">Abhi Current Stock:</span>
                <span className="text-xl font-black font-mono text-blue-700">
                  {adjustmentTarget.variant.stock} Pieces
                </span>
              </div>

              {/* Action Selector */}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-2">
                  Action Chuniye:
                </label>
                <div className="grid grid-cols-3 gap-2 font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustAction('ADD');
                      setAdjustReason('New Stock Inward');
                    }}
                    className={`py-2.5 rounded-xl border flex flex-col items-center justify-center ${
                      adjustAction === 'ADD'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <Plus className="w-4 h-4 mb-0.5" />
                    <span>+ Add Stock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustAction('REMOVE');
                      setAdjustReason('Damaged / Defect Item');
                    }}
                    className={`py-2.5 rounded-xl border flex flex-col items-center justify-center ${
                      adjustAction === 'REMOVE'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <Minus className="w-4 h-4 mb-0.5" />
                    <span>- Remove Item</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustAction('SET');
                      setAdjustReason('Physical Count Correction');
                    }}
                    className={`py-2.5 rounded-xl border flex flex-col items-center justify-center ${
                      adjustAction === 'SET'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <RotateCcw className="w-4 h-4 mb-0.5" />
                    <span>Set Exact Qty</span>
                  </button>
                </div>
              </div>

              {/* Quantity Input */}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  {adjustAction === 'ADD'
                    ? 'Kitne Piece Jodne Hain (+ Quantity)?'
                    : adjustAction === 'REMOVE'
                    ? 'Kitne Piece Kam Karne Hain (- Quantity)?'
                    : 'Naya Exact Stock Kitna Hai?'}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(parseInt(e.target.value) || 0)}
                  className="w-full px-4 py-3 text-xl font-black font-mono border border-slate-300 rounded-xl text-center focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Reason */}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Karan (Reason):
                </label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl font-medium"
                >
                  <option value="New Stock Inward">New Stock (Naya Mal Aaya)</option>
                  <option value="Damaged / Defect Item">Damaged (Kharaab / Fata Item)</option>
                  <option value="Lost / Missing">Lost (Kho Gaya)</option>
                  <option value="Physical Count Correction">Count Correction (Ginti Thik Ki)</option>
                  <option value="Other Adjustment">Other (Anya)</option>
                </select>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-black text-sm rounded-2xl shadow-xl shadow-blue-500/30"
                >
                  SAVE STOCK ADJUSTMENT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= BOTTOM SHEET: ADD NEW PRODUCT ================= */}
      {isAddProductOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end justify-center">
          <div className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in slide-in-from-bottom duration-200">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">Naya Clothing Product Jodein</h3>
                <p className="text-xs text-slate-400">Mobile form - simple & fast</p>
              </div>
              <button
                onClick={() => setIsAddProductOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewProduct} className="p-4 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Product Ka Naam *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Slim Fit Denim Jeans ya Cotton Shirt"
                  value={newProductName}
                  onChange={(e) => setNewProductName(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Category *
                </label>
                <select
                  value={newProductCategory}
                  onChange={(e) => setNewProductCategory(e.target.value as ClothingCategory)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl font-medium"
                >
                  {CLOTHING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Batch Rate & Stock for All Sizes */}
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-2">
                <div className="font-extrabold text-blue-900 text-[11px] uppercase">
                  {language === 'hi'
                    ? 'एक साथ सभी साइज़ का रेट व स्टॉक भरें (Easy Setup)'
                    : 'Quick Set Same Rate & Stock for All Sizes'}
                </div>
                <div className="grid grid-cols-3 gap-2 items-end">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={quickBatchRate}
                      onChange={(e) => {
                        setQuickBatchRate(e.target.value);
                        const r = parseFloat(e.target.value) || 0;
                        setNewProductVariants((prev) =>
                          prev.map((v) => ({ ...v, sellingPrice: r, purchasePrice: Math.round(r * 0.6) }))
                        );
                      }}
                      className="w-full px-2 py-1.5 text-sm font-black font-mono border border-blue-300 rounded-xl bg-white text-blue-700"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">Qty Each</label>
                    <input
                      type="number"
                      min="0"
                      value={quickBatchQty}
                      onChange={(e) => {
                        setQuickBatchQty(e.target.value);
                        const q = parseInt(e.target.value, 10) || 0;
                        setNewProductVariants((prev) => prev.map((v) => ({ ...v, stock: q })));
                      }}
                      className="w-full px-2 py-1.5 text-sm font-black font-mono border border-blue-300 rounded-xl bg-white text-slate-900"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        const r = parseFloat(quickBatchRate) || 799;
                        const q = parseInt(quickBatchQty, 10) || 5;
                        setNewProductVariants(
                          ['S', 'M', 'L', 'XL', 'XXL'].map((s) => ({
                            size: s,
                            color: 'Mix',
                            purchasePrice: Math.round(r * 0.6),
                            sellingPrice: r,
                            stock: q,
                            barcode: '',
                          }))
                        );
                      }}
                      className="text-[10px] font-bold py-1 px-2 rounded-lg bg-blue-600 text-white"
                    >
                      S-XXL Set
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const r = parseFloat(quickBatchRate) || 999;
                        const q = parseInt(quickBatchQty, 10) || 5;
                        setNewProductVariants(
                          ['28', '30', '32', '34', '36'].map((s) => ({
                            size: s,
                            color: 'Blue',
                            purchasePrice: Math.round(r * 0.6),
                            sellingPrice: r,
                            stock: q,
                            barcode: '',
                          }))
                        );
                      }}
                      className="text-[10px] font-bold py-1 px-2 rounded-lg bg-slate-800 text-white"
                    >
                      28-36 Set
                    </button>
                  </div>
                </div>
              </div>

              {/* Variants Section */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between flex-wrap gap-1.5">
                  <span className="font-extrabold text-slate-800 text-xs uppercase">
                    Sizes, Colours & Stock
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        const base = newProductVariants[0] || { color: 'Mix', purchasePrice: 400, sellingPrice: 799, stock: 5, barcode: '' };
                        setNewProductVariants(['S', 'M', 'L', 'XL', 'XXL'].map((s) => ({ ...base, size: s })));
                      }}
                      className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      S-XXL Pack
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const base = newProductVariants[0] || { color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 5, barcode: '' };
                        setNewProductVariants(['28', '30', '32', '34', '36'].map((s) => ({ ...base, size: s })));
                      }}
                      className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      28-36 Pack
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewProductVariants([
                          ...newProductVariants,
                          { size: '34', color: 'Blue', purchasePrice: 500, sellingPrice: 999, stock: 5, barcode: '' },
                        ]);
                      }}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Size</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {newProductVariants.map((v, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-5 gap-2 items-end"
                    >
                      <div className="col-span-1">
                        <label className="text-[10px] font-bold text-slate-500">Size</label>
                        <input
                          type="text"
                          value={v.size}
                          onChange={(e) => {
                            const arr = [...newProductVariants];
                            arr[idx].size = e.target.value;
                            setNewProductVariants(arr);
                          }}
                          className="w-full px-1.5 py-1 text-xs border rounded bg-white text-center font-bold"
                        />
                      </div>
                      <div className="col-span-1">
                        <label className="text-[10px] font-bold text-slate-500">Colour</label>
                        <input
                          type="text"
                          value={v.color}
                          onChange={(e) => {
                            const arr = [...newProductVariants];
                            arr[idx].color = e.target.value;
                            setNewProductVariants(arr);
                          }}
                          className="w-full px-1.5 py-1 text-xs border rounded bg-white text-center"
                        />
                      </div>
                      <div className="col-span-1">
                        <label className="text-[10px] font-bold text-slate-500">Rate (₹)</label>
                        <input
                          type="number"
                          value={v.sellingPrice}
                          onChange={(e) => {
                            const arr = [...newProductVariants];
                            arr[idx].sellingPrice = parseFloat(e.target.value) || 0;
                            setNewProductVariants(arr);
                          }}
                          className="w-full px-1.5 py-1 text-xs border rounded bg-white text-center font-mono font-bold text-blue-700"
                        />
                      </div>
                      <div className="col-span-1">
                        <label className="text-[10px] font-bold text-slate-500">Stock</label>
                        <input
                          type="number"
                          value={v.stock}
                          onChange={(e) => {
                            const arr = [...newProductVariants];
                            arr[idx].stock = parseInt(e.target.value) || 0;
                            setNewProductVariants(arr);
                          }}
                          className="w-full px-1.5 py-1 text-xs border rounded bg-white text-center font-mono font-bold"
                        />
                      </div>
                      <div className="col-span-1 flex justify-center">
                        {newProductVariants.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewProductVariants(newProductVariants.filter((_, i) => i !== idx));
                            }}
                            className="p-1.5 text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <div className="col-span-5 flex items-center space-x-1.5 pt-1 border-t border-slate-200/70">
                        <input
                          type="text"
                          value={v.barcode || ''}
                          onChange={(e) => {
                            const arr = [...newProductVariants];
                            arr[idx].barcode = e.target.value;
                            setNewProductVariants(arr);
                          }}
                          placeholder="Barcode (Optional - Scan ya type karein)"
                          className="flex-1 px-2 py-1 text-[11px] border rounded bg-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setScannerTarget({ type: 'variant', index: idx })}
                          className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-bold flex items-center space-x-1 shrink-0"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Scan</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3">
                <button
                  type="submit"
                  className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-black text-sm rounded-2xl shadow-xl shadow-blue-500/30"
                >
                  PRODUCT SAVE KAREIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename / Edit Product Meta Modal */}
      {editingProductMeta && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const existing = products.find((p) => p.id === editingProductMeta.id);
              if (!existing || !editingProductMeta.name.trim()) return;
              StorageService.saveProduct({
                ...existing,
                name: editingProductMeta.name.trim(),
                category: editingProductMeta.category,
                updatedAt: new Date().toISOString(),
              });
              reload();
              setEditingProductMeta(null);
              toast.success('Product updated!');
            }}
            className="bg-white rounded-2xl w-full max-w-sm p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900">Edit Product Name &amp; Category</h3>
              <button type="button" onClick={() => setEditingProductMeta(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingProductMeta.name}
              onChange={(e) => setEditingProductMeta({ ...editingProductMeta, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-medium"
            />
            <select
              value={editingProductMeta.category}
              onChange={(e) =>
                setEditingProductMeta({
                  ...editingProductMeta,
                  category: e.target.value as ClothingCategory,
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-medium"
            >
              {CLOTHING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button type="submit" className="w-full py-2.5 bg-blue-600 text-white font-bold text-sm rounded-xl">
              Save Changes
            </button>
          </form>
        </div>
      )}

      {/* Bulk Price Update Modal */}
      {bulkPriceModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = parseFloat(bulkPriceModal.value);
              if (isNaN(val) || val < 0) return;
              const count = StorageService.bulkUpdatePrices(
                bulkPriceModal.category,
                bulkPriceModal.mode,
                val
              );
              reload();
              setBulkPriceModal(null);
              toast.success(`Updated price for ${count} items!`);
            }}
            className="bg-white rounded-2xl w-full max-w-sm p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900">
                {language === 'hi' ? 'एक साथ सभी रेट बदलें (Bulk Rate)' : 'Bulk Price Update'}
              </h3>
              <button type="button" onClick={() => setBulkPriceModal(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={bulkPriceModal.category}
              onChange={(e) => setBulkPriceModal({ ...bulkPriceModal, category: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-medium"
            >
              <option value="ALL">All Categories</option>
              {CLOTHING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={bulkPriceModal.mode}
              onChange={(e) =>
                setBulkPriceModal({
                  ...bulkPriceModal,
                  mode: e.target.value as 'ADD_RS' | 'SUB_RS' | 'ADD_PCT' | 'SET',
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-medium"
            >
              <option value="ADD_RS">+ Increase by ₹ (e.g. +50)</option>
              <option value="SUB_RS">- Decrease by ₹ (e.g. -50)</option>
              <option value="ADD_PCT">+ Increase by % (e.g. +10%)</option>
              <option value="SET">Set Fixed Price ₹</option>
            </select>
            <input
              type="number"
              required
              min="0"
              step="any"
              autoFocus
              placeholder="Enter amount or %"
              value={bulkPriceModal.value}
              onChange={(e) => setBulkPriceModal({ ...bulkPriceModal, value: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-blue-300 rounded-xl font-black font-mono text-blue-700"
            />
            <button type="submit" className="w-full py-2.5 bg-blue-600 text-white font-bold text-sm rounded-xl">
              Update All Matching Prices
            </button>
          </form>
        </div>
      )}

      <CameraScannerModal
        isOpen={scannerTarget !== null}
        onClose={() => setScannerTarget(null)}
        onScan={handleStockBarcodeScan}
        allowContinuous={false}
        title={scannerTarget?.type === 'variant' ? 'Scan Product Tag Barcode' : 'Scan Barcode to Check Stock'}
      />
    </div>
  );
};
