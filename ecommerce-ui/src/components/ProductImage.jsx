// src/components/ProductImage.jsx
// Render gambar Base64 produk. Kosong / gagal dimuat -> empty state netral.
// Dipakai bersama kartu katalog, hero, dan kotak gambar halaman detail.

import { useState } from 'react'
import { Package } from 'lucide-react'
import { getProductImageSrc } from '../utils/productImage'

export default function ProductImage({
  product,
  alt,
  imageClassName = '',
  className = '',
  emptyLabel = 'Belum ada foto',
  emptyIcon: EmptyIcon = Package,
}) {
  const src = getProductImageSrc(product)
  const [failed, setFailed] = useState(false)
  const rootClass = [className, imageClassName].filter(Boolean).join(' ')

  if (!src || failed) {
    return (
      <div
        className={['product-image-placeholder', className].filter(Boolean).join(' ')}
        role="img"
        aria-label={emptyLabel}
      >
        <EmptyIcon size={30} strokeWidth={1.4} aria-hidden="true" />
        <span>{emptyLabel}</span>
      </div>
    )
  }

  return (
    <img
      className={['product-image', rootClass].filter(Boolean).join(' ')}
      src={src}
      alt={alt || 'Foto produk'}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
