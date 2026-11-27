// src/utils/productCatalog.js
// Kategori & gambar produk diturunkan dari data product-service.
// product-service belum punya kolom category/thumbnail, jadi mapping ini
// menjadi satu-satunya tempat yang perlu diubah saat backend menambahkannya.

export const CATEGORY_FILTERS = ['Semua', 'Laptop', 'Webcam', 'USB-C', 'SSD', 'Stand']

const CATEGORY_PATTERNS = [
  ['USB-C', /usb[-\s]?c|type[-\s]?c|hub usb|\bhub\b|kabel/i],
  ['Webcam', /webcam|web cam|kamera|camera/i],
  ['SSD', /\bssd\b|penyimpanan|hardisk|hard disk|storage/i],
  ['Stand', /stand|dudukan|bracket/i],
  ['Laptop', /laptop|notebook|komputer|\bpc\b/i],
]

const CATEGORY_IMAGES = {
  Laptop: '/images/laptop.jpg',
  Webcam: '/images/webcam.jpg',
  'USB-C': '/images/usb-c.jpg',
  SSD: '/images/ssd.jpg',
  Stand: '/images/stand.jpg',
  Lainnya: '/images/accessories.jpg',
}

export function getProductCategory(product) {
  if (product?.category && CATEGORY_FILTERS.includes(product.category)) return product.category
  const text = `${product?.name || ''} ${product?.description || ''}`.toLocaleLowerCase('id-ID')
  const matched = CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(text))
  return matched?.[0] || 'Lainnya'
}

// Kembalikan sumber gambar milik produk, atau string kosong bila tidak layak dipakai.
// Base64 1x1 dari seed database sengaja dianggap placeholder, bukan foto produk.
function getProductImageSource(product) {
  const raw = product?.image || product?.thumbnail || product?.image_url
  if (typeof raw !== 'string') return ''

  const value = raw.trim()
  if (!value || value.toLocaleLowerCase() === 'null') return ''

  if (/^data:image\//i.test(value)) {
    // Data URI pendek hampir selalu placeholder 1x1.
    const payload = value.split(',')[1] || ''
    return payload.length > 800 ? value : ''
  }

  if (/^(https?:\/\/|\/|\.\/|\.\.\/)/i.test(value)) return value

  // Base64 mentah dari database: tambahkan prefix agar bisa dirender browser.
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(value) && value.length > 800) {
    return `data:image/png;base64,${value}`
  }

  return ''
}

export function getProductImage(product) {
  return getProductImageSource(product) || getProductImageFallback(product)
}

// Foto cadangan saat gambar asli kosong ATAU gagal dimuat lewat onError.
export function getProductImageFallback(product) {
  return CATEGORY_IMAGES[getProductCategory(product)] || CATEGORY_IMAGES.Lainnya
}

export function hasProductImage(product) {
  return Boolean(getProductImageSource(product))
}
