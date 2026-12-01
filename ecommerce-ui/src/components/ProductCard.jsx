// src/components/ProductCard.jsx
// Kartu produk: tinggi seragam, gambar Base64, badge absolute, rating sejajar,
// dan dua tombol nyata (Lihat Detail + tambah keranjang).

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { addToCart } from '../api/cartApi'
import { formatRupiah } from '../utils/format'
import { getProductCategory } from '../utils/productCatalog'
import { formatRating, getRatingSummary } from '../utils/rating'
import ProductImage from './ProductImage'

export default function ProductCard({ product, userId, onCartAdded }) {
  const { id, name, description, price, stock } = product
  const category = getProductCategory(product)
  const navigate = useNavigate()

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

  const { average, total } = getRatingSummary(product)

  return (
    <article className="product-card">
      <div className="product-card-media">
        <ProductImage
          key={`${id}:${getImageKey(product)}`}
          product={product}
          alt={`${name} - ${category}`}
          imageClassName="product-card-image"
        />
        <span className="category-badge">{category}</span>
        <span className={`stock-badge ${stock > 0 ? 'is-available' : 'is-sold-out'}`}>
          Stok: {stock}
        </span>
      </div>

      <div className="product-card-body">
        <div className="product-card-copy">
          <h3 className="product-card-title">{name}</h3>
          <p className="product-card-description">
            {description || 'Deskripsi produk belum tersedia.'}
          </p>
          <div className="product-card-rating">
            {total > 0 ? (
              <span className="rating-value">★ {formatRating(average)} ({total} ulasan)</span>
            ) : (
              <span className="rating-empty">Belum ada ulasan</span>
            )}
          </div>
        </div>

        <div className="product-card-footer">
          <p className="product-card-price">{formatRupiah(price)}</p>
          <div className="product-card-actions">
            <button
              className="button-detail"
              type="button"
              onClick={() => navigate(`/products/${id}`)}
            >
              Lihat Detail
            </button>
            <button
              className="button-add"
              type="button"
              disabled={adding || stock <= 0}
              onClick={handleQuickAdd}
              aria-label={`Tambah ${name} ke keranjang`}
              title={added ? 'Ditambahkan' : stock > 0 ? 'Tambah ke keranjang' : 'Stok habis'}
            >
              {added ? '✓' : <Plus size={18} strokeWidth={2} aria-hidden="true" />}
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

// Dipakai sebagai key supaya state "gagal memuat" ikut ter-reset
// saat field gambar produk berubah.
function getImageKey(product) {
  return String(product?.image || product?.imageBase64 || product?.gambar || product?.foto || '')
}
