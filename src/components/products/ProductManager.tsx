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
  Plus,
  Search,
  Edit2,
  Trash2,
  Shirt,
  X,
  PlusCircle,
  Check,
  AlertTriangle,
  Archive,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronRight,
  Printer,
  List,
  LayoutGrid,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../lib/i18n';
import { generateCode128SVG } from '../../lib/receipt';

const COLOR_SWATCHES: Record<string, string> = {
  black: '#0f172a',
  white: '#f8fafc',
  blue: '#2563eb',
  'navy blue': '#1e3a8a',
  'dark blue': '#1e40af',
  'sky blue': '#38bdf8',
  red: '#dc2626',
  maroon: '#7f1d1d',
  green: '#16a34a',
  olive: '#4d7c0f',
  grey: '#64748b',
  gray: '#64748b',
  charcoal: '#334155',
  brown: '#78350f',
  beige: '#d6d3d1',
  khaki: '#a16207',
  yellow: '#eab308',
  orange: '#ea580c',
  pink: '#ec4899',
  purple: '#9333ea',
};

function getColorHex(color: string): string {
  return COLOR_SWATCHES[color.trim().toLowerCase()] || '#94a3b8';
}

interface ProductManagerProps {
  currentUser: User;
  shopSettings: ShopSettings;
}

export const ProductManager: React.FC<ProductManagerProps> = ({ currentUser, shopSettings }) => {
  const { tr, language } = useLanguage();
  const [products, setProducts] = useState<Product[]>(StorageService.getProducts());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'STOCK_ASC' | 'RATE_DESC'>('NEWEST');
  const [hideCost, setHideCost] = useState(false);
  const [compactView, setCompactView] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [bulkPriceModal, setBulkPriceModal] = useState<{
    category: string;
    mode: 'ADD_RS' | 'SUB_RS' | 'ADD_PCT' | 'SET';
    value: string;
  } | null>(null);

  // Modal states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const reload = () => {
    setProducts(StorageService.getProducts());
  };

  // KPI Metrics
  const totalProductsCount = products.length;
  const totalVariantsCount = products.reduce((sum, p) => sum + p.variants.length, 0);
  const totalStockUnits = products.reduce(
    (sum, p) => sum + p.variants.reduce((vSum, v) => vSum + v.stock, 0),
    0
  );
  const lowOrOutCount = products.filter((p) =>
    p.variants.some((v) => v.stock <= 5)
  ).length;

  const filteredProducts = products
    .filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (stockStatusFilter === 'LOW' && !p.variants.some((v) => v.stock > 0 && v.stock <= 5)) {
        return false;
      }
      if (stockStatusFilter === 'OUT' && !p.variants.some((v) => v.stock <= 0)) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const matchBase =
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q);
      const matchVar = p.variants.some(
        (v) =>
          v.sku.toLowerCase().includes(q) ||
          v.barcode.toLowerCase().includes(q) ||
          v.size.toLowerCase().includes(q) ||
          v.color.toLowerCase().includes(q)
      );
      return matchBase || matchVar;
    })
    .sort((a, b) => {
      if (sortBy === 'STOCK_ASC') {
        const sa = a.variants.reduce((s, v) => s + v.stock, 0);
        const sb = b.variants.reduce((s, v) => s + v.stock, 0);
        return sa - sb;
      }
      if (sortBy === 'RATE_DESC') {
        const ra = Math.max(...a.variants.map((v) => v.sellingPrice), 0);
        const rb = Math.max(...b.variants.map((v) => v.sellingPrice), 0);
        return rb - ra;
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  const handleQuickStockAdjust = (productId: string, variantId: string, delta: number) => {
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

  const handlePrintBarcodeLabel = (p: Product, v: ProductVariant) => {
    const code = (v.barcode || v.sku || p.code).trim();
    const svg = generateCode128SVG(code, 34);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:50mm 30mm;margin:1mm;}body{font-family:Arial,sans-serif;margin:0;padding:2mm;text-align:center;color:#000;}</style></head><body>
      <div style="font-size:9px;font-weight:900;text-transform:uppercase;">${shopSettings.shopName}</div>
      <div style="font-size:10px;font-weight:700;margin:1px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name}</div>
      <div style="font-size:8.5px;margin-bottom:2px;">Size: <strong>${v.size}</strong> | ${v.color} &nbsp; <strong>₹${v.sellingPrice.toLocaleString('en-IN')}</strong></div>
      ${svg}
      <div style="font-family:monospace;font-size:8px;font-weight:700;margin-top:1px;">${code}</div>
    </body></html>`;
    const w = window.open('', '_blank', 'width=320,height=220');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 250);
    }
  };

  const handleOpenAdd = () => {
    const code = 'TC-' + Math.floor(100 + Math.random() * 900);
    const newProduct: Product = {
      id: 'prod_' + Date.now(),
      name: '',
      code: code,
      category: 'Jeans',
      brand: 'Tara Collection',
      description: '',
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      variants: [
        {
          id: 'var_' + Date.now() + '_1',
          productId: '',
          sku: `${code}-M-BLK`,
          barcode: `${Math.floor(8900000000 + Math.random() * 100000000)}`,
          size: 'M',
          color: 'Black',
          purchasePrice: 400,
          sellingPrice: 799,
          mrp: 999,
          stock: 10,
          minStockAlert: 3,
        },
      ],
    };
    newProduct.variants[0].productId = newProduct.id;
    setEditingProduct(newProduct);
    setIsEditModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    if (!editingProduct.name.trim()) {
      toast.error('Product name is required');
      return;
    }
    if (editingProduct.variants.length === 0) {
      toast.error('At least one size/color variant is required');
      return;
    }

    StorageService.saveProduct(editingProduct);
    toast.success(`Saved product: ${editingProduct.name}`);
    setIsEditModalOpen(false);
    setEditingProduct(null);
    reload();
  };

  const handleDeleteProduct = (p: Product) => {
    if (currentUser.role === 'CASHIER') {
      toast.error('Cashiers cannot delete products');
      return;
    }
    if (confirm(`Archive or delete ${p.name}? Historical bills will be preserved.`)) {
      const res = StorageService.deleteProduct(p.id);
      if (res.success) {
        toast.success(`Product ${p.name} updated/archived`);
        reload();
      } else {
        toast.error(res.error || 'Failed to delete');
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-50 select-none">
      {/* Header Bar */}
      <div className="p-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Shirt className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-extrabold text-slate-900 text-lg">
              {language === 'hi' ? 'कपड़े व उत्पाद मास्टर' : 'Product & Variant Master'}
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'hi' ? 'साइज़, रंग और भाव के अनुसार कपड़ों का कैटलॉग' : 'Manage clothing catalogue with size, color, barcodes, and rates'}
            </p>
          </div>
        </div>

        {currentUser.role !== 'CASHIER' && (
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setBulkPriceModal({ category: categoryFilter, mode: 'ADD_RS', value: '' })}
              className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs rounded-xl transition-colors"
            >
              Bulk Rate Update
            </button>
            <button
              onClick={handleOpenAdd}
              className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'hi' ? 'नया कपड़ा जोड़ें' : 'Add New Clothing Item'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Top KPI Summary Strip */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 grid grid-cols-4 gap-3 shrink-0">
        <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">Total Products</span>
          <span className="text-base font-black font-mono text-slate-900 tabular-nums">{totalProductsCount}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">Variants / SKUs</span>
          <span className="text-base font-black font-mono text-blue-700 tabular-nums">{totalVariantsCount}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">Total Stock Units</span>
          <span className="text-base font-black font-mono text-emerald-700 tabular-nums">{totalStockUnits} pcs</span>
        </div>
        <button
          type="button"
          onClick={() => setStockStatusFilter((prev) => (prev === 'LOW' ? 'ALL' : 'LOW'))}
          className={`border rounded-lg px-3 py-2 flex items-center justify-between transition-colors text-left ${
            stockStatusFilter === 'LOW'
              ? 'bg-amber-50 border-amber-400'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
          title="Click to filter Low / Out-of-Stock items"
        >
          <span className="text-[11px] font-semibold text-amber-800 uppercase">Low / Out Alerts</span>
          <span className="text-base font-black font-mono text-amber-700 tabular-nums">{lowOrOutCount}</span>
        </button>
      </div>

      {/* 2-Row Filter Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-white space-y-2.5 shrink-0">
        {/* Row 1: Search, Status, Sort, Privacy Eye, Compact Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={language === 'hi' ? 'कपड़े का नाम, कोड या साइज़ से खोजें...' : 'Search by Name, Code, SKU, Barcode, Size...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <select
            value={stockStatusFilter}
            onChange={(e) => setStockStatusFilter(e.target.value as typeof stockStatusFilter)}
            className="px-2.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">All Stock</option>
            <option value="LOW">Low Stock &le; 5</option>
            <option value="OUT">Out of Stock</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="NEWEST">Newest</option>
            <option value="STOCK_ASC">Stock Low-High</option>
            <option value="RATE_DESC">Rate High-Low</option>
          </select>

          {currentUser.role !== 'CASHIER' && (
            <button
              type="button"
              onClick={() => setHideCost((v) => !v)}
              className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center space-x-1.5 shrink-0 transition-colors ${
                hideCost
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
              title="Mask purchase cost when customers are nearby"
            >
              {hideCost ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{hideCost ? 'Show Cost' : 'Hide Cost'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !compactView;
              setCompactView(next);
              if (next) {
                const all: Record<string, boolean> = {};
                products.forEach((pr) => {
                  all[pr.id] = true;
                });
                setCollapsedIds(all);
              } else {
                setCollapsedIds({});
              }
            }}
            className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center space-x-1.5 shrink-0"
            title="Toggle Compact / Expanded View"
          >
            {compactView ? <LayoutGrid className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
            <span>{compactView ? 'Expanded' : 'Compact'}</span>
          </button>
        </div>

        {/* Row 2: Scrollable Category Pills with Counts */}
        <div className="relative">
          <div className="flex items-center space-x-1.5 text-xs overflow-x-auto pb-0.5 pr-6 scrollbar-none">
            <button
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-colors ${
                categoryFilter === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({products.length})
            </button>
            {CLOTHING_CATEGORIES.map((cat) => {
              const count = products.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-lg font-semibold shrink-0 transition-colors ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent" />
        </div>
      </div>

      {/* Product List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 scrollbar-thin">
        {filteredProducts.length === 0 ? (
          <div className="text-center py-16 text-slate-400 text-xs">
            No products matching criteria. Click "Add New Clothing Item" to create one.
          </div>
        ) : (
          filteredProducts.map((p) => {
            const totalStock = p.variants.reduce((acc, v) => acc + v.stock, 0);
            const isCollapsed = !!collapsedIds[p.id];

            return (
              <div
                key={p.id}
                className="bg-white rounded-xl border border-slate-200 p-3.5 hover:border-slate-300 transition-colors space-y-2.5"
              >
                {/* Product Summary Row */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                      }
                      className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 shrink-0"
                      title={isCollapsed ? 'Expand variants' : 'Collapse variants'}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2">
                        <span className="text-[10px] font-bold uppercase text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded shrink-0">
                          {p.category}
                        </span>
                        <h3 className="font-bold text-sm text-slate-900 truncate">{p.name}</h3>
                        {!p.active && (
                          <span className="text-[10px] bg-rose-100 text-rose-700 font-bold px-1.5 py-0.2 rounded">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Code: {p.code} • Brand: {p.brand} • {p.variants.length} Variants • {totalStock} pcs
                      </div>
                    </div>
                  </div>

                  {currentUser.role !== 'CASHIER' && (
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const clone: Product = JSON.parse(JSON.stringify(p));
                          const newVar: ProductVariant = {
                            id: 'var_' + Date.now(),
                            productId: clone.id,
                            sku: `${clone.code}-NEW`,
                            barcode: `${Math.floor(8900000000 + Math.random() * 100000000)}`,
                            size: 'L',
                            color: 'Black',
                            purchasePrice: clone.variants[0]?.purchasePrice ?? 400,
                            sellingPrice: clone.variants[0]?.sellingPrice ?? 799,
                            mrp: clone.variants[0]?.mrp ?? 999,
                            stock: 5,
                            minStockAlert: 3,
                          };
                          clone.variants.push(newVar);
                          setEditingProduct(clone);
                          setIsEditModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                      >
                        + Variant
                      </button>
                      <button
                        onClick={() => {
                          setEditingProduct(JSON.parse(JSON.stringify(p)));
                          setIsEditModalOpen(true);
                        }}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit Product & Variants"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(p)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Archive Product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Variants Matrix Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto bg-slate-50/70 rounded-lg border border-slate-200/80">
                    <table className="table-fixed w-full text-left text-xs">
                      <thead className="bg-slate-100/90 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-2 px-3 w-[20%]">SKU / Barcode</th>
                          <th className="py-2 px-2 w-[8%]">Size</th>
                          <th className="py-2 px-2 w-[14%]">Color</th>
                          {currentUser.role !== 'CASHIER' && (
                            <th className="py-2 px-2 w-[12%] text-right">Purchase Cost</th>
                          )}
                          <th className="py-2 px-2 w-[14%] text-right">MRP</th>
                          <th className="py-2 px-2 w-[12%] text-right">Selling Rate</th>
                          <th className="py-2 px-2 w-[10%] text-right">Available Stock</th>
                          <th className="py-2 px-3 w-[10%] text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 font-medium">
                        {p.variants.map((v) => {
                          const discPct =
                            v.mrp > v.sellingPrice && v.mrp > 0
                              ? Math.round(((v.mrp - v.sellingPrice) / v.mrp) * 100)
                              : 0;
                          return (
                            <tr key={v.id} className="hover:bg-white transition-colors">
                              <td className="py-2 px-3 truncate">
                                <span className="font-mono text-[11px] bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                                  {v.sku || v.barcode || '—'}
                                </span>
                              </td>
                              <td className="py-2 px-2">
                                <span className="font-bold text-slate-800 bg-white border border-slate-200 px-1.5 py-0.5 rounded text-[11px]">
                                  {v.size}
                                </span>
                              </td>
                              <td className="py-2 px-2 truncate">
                                <span className="inline-flex items-center space-x-1.5 text-slate-700">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                                    style={{ backgroundColor: getColorHex(v.color) }}
                                  />
                                  <span className="truncate">{v.color}</span>
                                </span>
                              </td>
                              {currentUser.role !== 'CASHIER' && (
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500">
                                  {hideCost ? (
                                    <span className="tracking-widest text-slate-400">••••</span>
                                  ) : (
                                    `₹${v.purchasePrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                  )}
                                </td>
                              )}
                              <td className="py-2 px-2 text-right font-mono tabular-nums">
                                <span className="text-slate-500 line-through">
                                  ₹{v.mrp.toLocaleString('en-IN')}
                                </span>
                                {discPct > 0 && (
                                  <span className="ml-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1 rounded">
                                    -{discPct}%
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-blue-700">
                                ₹{v.sellingPrice.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-2 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded font-mono tabular-nums font-bold text-[11px] ${
                                    v.stock <= 0
                                      ? 'bg-rose-100 text-rose-700'
                                      : v.stock <= 5
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {v.stock} pcs
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <div className="inline-flex items-center justify-end space-x-1">
                                  {currentUser.role !== 'CASHIER' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleQuickStockAdjust(p.id, v.id, -1)}
                                        className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                                        title="-1 Stock"
                                      >
                                        -
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleQuickStockAdjust(p.id, v.id, 1)}
                                        className="w-5 h-5 rounded bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 font-bold text-[11px]"
                                        title="+1 Stock"
                                      >
                                        +
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handlePrintBarcodeLabel(p, v)}
                                    className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200"
                                    title="Print Barcode Label"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  {currentUser.role !== 'CASHIER' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingProduct(JSON.parse(JSON.stringify(p)));
                                        setIsEditModalOpen(true);
                                      }}
                                      className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-50"
                                      title="Edit Variant"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bulk Price Update Modal */}
      {bulkPriceModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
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
              toast.success(`Updated selling price for ${count} variants!`);
            }}
            className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Bulk Price Update</h3>
              <button type="button" onClick={() => setBulkPriceModal(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={bulkPriceModal.category}
              onChange={(e) => setBulkPriceModal({ ...bulkPriceModal, category: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-medium"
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
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-medium"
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
              className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg font-bold font-mono text-blue-700"
            />
            <button type="submit" className="w-full py-2.5 bg-blue-600 text-white font-bold text-xs rounded-lg">
              Apply to All Matching Products
            </button>
          </form>
        </div>
      )}

      {/* ================= EDIT / ADD PRODUCT MODAL ================= */}
      {isEditModalOpen && editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="font-bold text-base">
                {editingProduct.id.includes('prod_') && editingProduct.name ? 'Edit' : 'Create'}{' '}
                Clothing Product
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-6 overflow-y-auto space-y-5 text-xs">
                {/* Product Core Details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProduct.name}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, name: e.target.value })
                      }
                      placeholder="e.g. Slim Fit Denim Jeans"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Product Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProduct.code}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, code: e.target.value })
                      }
                      placeholder="e.g. JNS-001"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Category *
                    </label>
                    <select
                      value={editingProduct.category}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          category: e.target.value as ClothingCategory,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      {CLOTHING_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">Brand</label>
                    <input
                      type="text"
                      value={editingProduct.brand}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, brand: e.target.value })
                      }
                      placeholder="e.g. Tara Classic"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">Status</label>
                    <select
                      value={editingProduct.active ? 'true' : 'false'}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          active: e.target.value === 'true',
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="true">Active (Sellable)</option>
                      <option value="false">Archived / Hidden</option>
                    </select>
                  </div>
                </div>

                {/* Variants Section */}
                <div className="pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-800">
                        Size & Color Variants
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Each variant maintains individual stock, SKU, barcode, and pricing
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const newV: ProductVariant = {
                          id: 'var_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
                          productId: editingProduct.id,
                          sku: `${editingProduct.code}-${STANDARD_SIZES[1]}-BLU`,
                          barcode: `${Math.floor(8900000000 + Math.random() * 100000000)}`,
                          size: '32',
                          color: 'Blue',
                          purchasePrice: 400,
                          sellingPrice: 799,
                          mrp: 999,
                          stock: 10,
                          minStockAlert: 3,
                        };
                        setEditingProduct({
                          ...editingProduct,
                          variants: [...editingProduct.variants, newV],
                        });
                      }}
                      className="px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg font-bold flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Variant</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {editingProduct.variants.map((v, idx) => (
                      <div
                        key={v.id}
                        className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-2 items-center"
                      >
                        <div>
                          <label className="text-[10px] font-bold text-slate-500">Size</label>
                          <input
                            type="text"
                            value={v.size}
                            onChange={(e) => {
                              const vars = [...editingProduct.variants];
                              vars[idx].size = e.target.value;
                              setEditingProduct({ ...editingProduct, variants: vars });
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500">Color</label>
                          <input
                            type="text"
                            value={v.color}
                            onChange={(e) => {
                              const vars = [...editingProduct.variants];
                              vars[idx].color = e.target.value;
                              setEditingProduct({ ...editingProduct, variants: vars });
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500">Cost (₹)</label>
                          <input
                            type="number"
                            value={v.purchasePrice}
                            onChange={(e) => {
                              const vars = [...editingProduct.variants];
                              vars[idx].purchasePrice = parseFloat(e.target.value) || 0;
                              setEditingProduct({ ...editingProduct, variants: vars });
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500">Rate (₹)</label>
                          <input
                            type="number"
                            value={v.sellingPrice}
                            onChange={(e) => {
                              const vars = [...editingProduct.variants];
                              vars[idx].sellingPrice = parseFloat(e.target.value) || 0;
                              setEditingProduct({ ...editingProduct, variants: vars });
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono font-bold text-blue-700"
                          />
                        </div>
                        <div className="flex items-center space-x-1">
                          <div className="flex-1">
                            <label className="text-[10px] font-bold text-slate-500">Stock</label>
                            <input
                              type="number"
                              value={v.stock}
                              onChange={(e) => {
                                const vars = [...editingProduct.variants];
                                vars[idx].stock = parseInt(e.target.value) || 0;
                                setEditingProduct({ ...editingProduct, variants: vars });
                              }}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono font-bold"
                            />
                          </div>
                          {editingProduct.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const vars = editingProduct.variants.filter((_, i) => i !== idx);
                                setEditingProduct({ ...editingProduct, variants: vars });
                              }}
                              className="mt-3 p-1.5 text-rose-500 hover:bg-rose-100 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end space-x-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
