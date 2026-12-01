// src/utils/productImage.js
// Satu-satunya cara mengambil gambar produk: Base64 dari product-service.
// Tidak ada URL eksternal / gambar dummy.

const IMAGE_FIELDS = ['image', 'imageBase64', 'gambar', 'foto', 'thumbnail', 'image_url']

// Placeholder 1x1 dari seed database hanya beberapa puluh karakter.
// Anggap sebagai "belum ada foto" supaya tidak direntangkan jadi kotak putih.
const MIN_BASE64_LENGTH = 800
const BASE64_ONLY = /^[A-Za-z0-9+/=]+$/

// Tebak MIME dari tanda tangan Base64 (magic bytes), default JPEG sesuai
// permintaan saat tipe tidak dikenal.
function detectImageMime(base64) {
  if (/^iVBORw0KGgo/.test(base64)) return 'image/png'
  if (/^\/9j\//.test(base64)) return 'image/jpeg'
  if (/^R0lGOD/.test(base64)) return 'image/gif'
  if (/^UklGR/.test(base64)) return 'image/webp'
  if (/^Qk/.test(base64)) return 'image/bmp'
  return 'image/jpeg'
}

function getRawImageField(product) {
  for (const field of IMAGE_FIELDS) {
    const value = product?.[field]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

// Mengembalikan src yang siap dipakai <img>, atau '' bila harus memakai placeholder.
export function getProductImageSrc(product) {
  const value = getRawImageField(product)
  if (!value || value.toLocaleLowerCase() === 'null') return ''

  // Sudah berbentuk data URI: pakai apa adanya.
  if (/^data:image\//i.test(value)) return value

  const compact = value.replace(/\s/g, '')
  if (compact.length < MIN_BASE64_LENGTH || !BASE64_ONLY.test(compact)) return ''

  return `data:${detectImageMime(compact)};base64,${compact}`
}
