// src/utils/productCatalog.js
// Kategori diturunkan dari data product-service (belum ada kolom category).
// Tidak ada mapping gambar di sini: gambar hanya berasal dari Base64 produk.

export const CATEGORY_FILTERS = ['Semua', 'Laptop', 'Webcam', 'USB-C', 'SSD', 'Stand']

// Urutan penting: USB-C & Stand sebelum Laptop/USB agar tidak salah label.
const CATEGORY_PATTERNS = [
  ['USB-C', /usb[-\s]?c|type[-\s]?c|hub usb|\bhub\b|kabel/i],
  ['Webcam', /webcam|web cam|kamera|camera/i],
  ['SSD', /\bssd\b|penyimpanan|hardisk|hard disk|storage/i],
  ['Stand', /stand|dudukan|bracket/i],
  ['Laptop', /laptop|notebook|komputer|\bpc\b/i],
]

export function getProductCategory(product) {
  if (product?.category && CATEGORY_FILTERS.includes(product.category)) return product.category
  const text = `${product?.name || ''} ${product?.description || ''}`.toLocaleLowerCase('id-ID')
  const matched = CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(text))
  return matched?.[0] || 'Lainnya'
}
