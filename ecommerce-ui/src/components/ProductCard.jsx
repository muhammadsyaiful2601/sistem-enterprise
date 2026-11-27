// src/components/ProductCard.jsx
// Kartu produk retail: gambar 4:3 + fallback cerdas, badge kategori/stok,
// rating sejajar, dan dua CTA (detail + tambah ke keranjang).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, ImageOff, Plus } from 'lucide-react'
import { addToCart } from '../api/cartApi'
import { formatRupiah } from '../utils/format'
import {
  getProductCategory,
  getProductImage,
  getProductImageFallback,
  hasProductImage,
} from '../utils/productCatalog'
import StarRating from './StarRating'

// Komponen gambar dipisah supaya state fallback ikut ter-reset otomatis
// lewat key saat sumber gambar produk berubah (tanpa effect sinkronisasi).
function ProductImage({ product, name, category }) {
  const primaryImage = getProductImage(product)
  const fallbackImage = getProductImageFallback(product)
  const [useFallback, setUseFallback] = useState(() => !hasProductImage(product))
  const [fallbackFailed, setFallbackFailed] = useState(false)

  function handleImageError() {
    if (!useFallback && primaryImage !== fallbackImage) {
      setUseFallback(true)
      return
    }
    setFallbackFailed(true)
  }

  return (
    <div className="product-card-media aspect-[4/3]">
      {!fallbackFailed ? (
        <img
          className="product-card-image transition-transform duration-300 group-hover:scale-105"
          src={useFallback ? fallbackImage : primaryImage}
          alt={`${name} - ${category}`}
          loading="lazy"
          onError={handleImageError}
        />
      ) : (
        <div className="product-image-fallback" role="img" aria-label={`Foto ${name} belum dapat dimuat`}>
          <ImageOff size={26} strokeWidth={1.6} aria-hidden="true" />
          <span>Foto belum dapat dimuat</span>
        </div>
      )}

      <span className="category-badge">{category}</span>
      <span className={`stock-badge ${product.stock > 0 ? 'is-available' : 'is-sold-out'}`}>
        Stok: {product.stock}
      </span>
    </div>
  )
}

export default function ProductCard({ product, userId, onCartAdded }) {
  const { id, name, description, price, stock, rating } = product
  const category = getProductCategory(product)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [actionError, setActionError] = useState(false)

  useEffect(() => {
    if (!added) return undefined
    const timer = window.setTimeout(() => setAdded(false), 1600)
    return () => window.clearTimeout(timer)
  }, [added])

  async function handleQuickAdd() {
    if (adding || stock <= 0) return
    setAdding(true)
    setActionError(false)
    try {
      await addToCart(userId, id, 1)
      setAdded(true)
      onCartAdded?.()
    } catch {
      setActionError(true)
    } finally {
      setAdding(false)
    }
  }

  return (
    <article className="product-card group transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
      <ProductImage key={`${id}:${getProductImage(product)}`} product={product} name={name} category={category} />

      <div className="product-card-body">
        <h3 className="product-card-title">
          <Link to={`/products/${id}`}>{name}</Link>
        </h3>
        <p className="product-card-description">
          {description || 'Deskripsi produk belum tersedia.'}
        </p>

        <div className="product-card-rating">
          {rating && Number(rating.total_reviews) > 0 ? (
            <StarRating
              average={Number(rating.average_rating)}
              total={Number(rating.total_reviews)}
            />
          ) : (
            <span className="rating-empty text-xs text-stone-400">Belum ada ulasan</span>
          )}
        </div>

        <div className="product-card-footer">
          <p className="product-card-price">{formatRupiah(price)}</p>
          <div className="product-card-actions">
            <Link className="button-detail" to={`/products/${id}`}>
              Lihat Detail <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
            <button
              className="button-add"
              type="button"
              disabled={adding || stock <= 0}
              onClick={handleQuickAdd}
              aria-label={`Tambah ${name} ke keranjang`}
              title={stock > 0 ? 'Tambah ke keranjang' : 'Stok habis'}
            >
              {added ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
              {added ? 'Ditambah' : 'Keranjang'}
            </button>
          </div>
          {actionError && (
            <p className="product-card-action-error" role="alert">Gagal menambah ke keranjang.</p>
          )}
        </div>
      </div>
    </article>
  )
}
