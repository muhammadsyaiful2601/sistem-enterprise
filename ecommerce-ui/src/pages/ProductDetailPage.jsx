// src/pages/ProductDetailPage.jsx
// Halaman detail memakai sumber data dan helper yang sama dengan katalog:
// produk + ringkasan rating dari gateway, daftar ulasan dari review-service.

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ImageOff, Minus, Plus } from 'lucide-react'
import { getProductDetail } from '../api/aggregate'
import { getProductReviews } from '../api/reviewApi'
import { addToCart } from '../api/cartApi'
import AsyncView from '../components/AsyncView'
import ProductImage from '../components/ProductImage'
import ReviewForm from '../components/ReviewForm'
import StarRating from '../components/StarRating'
import { useAsync } from '../hooks/useAsync'
import { useVisiblePolling } from '../hooks/useVisiblePolling'
import { describeError, formatRupiah } from '../utils/format'
import { getProductCategory } from '../utils/productCatalog'
import { formatRating, getRatingSummary } from '../utils/rating'

export default function ProductDetailPage({ userId, onCartAdded, onReviewChanged }) {
  const { id } = useParams()
  const productId = Number(id)
  const { loading, data, error, reload, refresh } = useAsync(() => getProductDetail(id), [id])
  useVisiblePolling(refresh)

  const [reviewOverride, setReviewOverride] = useState(null)
  const [quantityState, setQuantityState] = useState({ key: '', value: 1 })
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState(null)

  const product = data?.product
  const stock = Number(product?.stock) || 0
  const category = getProductCategory(product)

  // Overlay ulasan memakai key productId: otomatis ter-reset saat pindah produk
  // dan langsung memakai hasil fetch terbaru setelah review dikirim.
  const reviews =
    reviewOverride?.productId === productId ? reviewOverride.payload : (data?.reviews ?? null)
  const rating = getRatingSummary(reviews ?? product)
  const reviewList = reviews?.reviews || []

  // Quantity juga ber-key, sehingga tidak perlu effect untuk mengembalikan ke 1.
  const quantityKey = `${id}:${stock}`
  const quantity = quantityState.key === quantityKey ? quantityState.value : 1

  function changeQuantity(updater) {
    setQuantityState((current) => {
      // Pakai nilai dari state sebelumnya supaya beberapa klik cepat tidak hilang.
      const currentValue = current.key === quantityKey ? current.value : 1
      const next = typeof updater === 'function' ? updater(currentValue) : updater
      const clamped = stock > 0 ? Math.min(stock, Math.max(1, next)) : 1
      return { key: quantityKey, value: clamped }
    })
  }

  useEffect(() => {
    if (!notice) return undefined
    const timeout = window.setTimeout(() => setNotice(null), 3600)
    return () => window.clearTimeout(timeout)
  }, [notice])

  async function handleAddToCart() {
    if (adding || stock <= 0) return
    const amount = Math.min(stock, Math.max(1, quantity))
    setAdding(true)
    try {
      await addToCart(userId, productId, amount)
      onCartAdded?.()
      setNotice({
        type: 'success',
        text: `${amount} produk berhasil masuk ke keranjang.`,
      })
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) })
    } finally {
      setAdding(false)
    }
  }

  async function handleReviewCreated() {
    // Beri tahu App agar /catalog di-fetch ulang; kartu & hero ikut ter-update.
    onReviewChanged?.(productId)
    try {
      const fresh = await getProductReviews(productId)
      setReviewOverride({ productId, payload: fresh })
      setNotice({ type: 'success', text: 'Ulasan tersimpan. Rating produk diperbarui.' })
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) })
    }
  }

  return (
    <section className="detail-page">
      <Link className="back-link" to="/">
        <span aria-hidden="true">←</span> Kembali ke produk
      </Link>

      <AsyncView
        loading={loading}
        error={data ? null : error}
        onRetry={reload}
        loadingContent={
          <div className="detail-skeleton" role="status" aria-label="Memuat detail produk">
            <div className="skeleton skeleton-detail-art" />
            <div className="detail-skeleton-copy">
              <div className="skeleton skeleton-line short" />
              <div className="skeleton skeleton-line title-line" />
              <div className="skeleton skeleton-line medium" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-button" />
            </div>
          </div>
        }
      >
        {data && error && (
          <p className="alert alert-error" role="alert">
            Gagal memperbarui produk: {describeError(error)}. Data terakhir tetap ditampilkan.
          </p>
        )}
        {product && (
          <>
            <div className="detail-layout">
              <div className="detail-visual">
                <ProductImage
                  key={`detail:${product.id}`}
                  product={product}
                  alt={`Foto ${product.name}`}
                  className="detail-product-image"
                  emptyLabel="Belum ada foto produk"
                  emptyIcon={ImageOff}
                />
              </div>

              <div className="detail-info">
                <div className="detail-badges">
                  <span className="detail-badge category">{category}</span>
                  <span className={`stock-pill ${stock > 0 ? 'is-available' : 'is-sold-out'}`}>
                    {stock > 0 ? `Tersedia · Stok: ${stock}` : 'Stok habis'}
                  </span>
                </div>

                <h1>{product.name}</h1>
                <p className="detail-description">{product.description}</p>

                <div className="detail-rating">
                  <StarRating summary={reviews ?? product} />
                </div>

                <div className="detail-price-block">
                  <span className="price-label">Harga</span>
                  <p className="price detail-price">{formatRupiah(product.price)}</p>
                  <p className="stock-copy">{stock} produk tersedia</p>
                </div>

                <div className="actions">
                  <div className="quantity-control">
                    <span>Jumlah</span>
                    <div className="quantity-stepper" role="group" aria-label="Jumlah pembelian">
                      <button
                        type="button"
                        aria-label="Kurangi jumlah"
                        disabled={quantity <= 1}
                        onClick={() => changeQuantity((value) => Math.max(1, value - 1))}
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <output aria-live="polite">{quantity}</output>
                      <button
                        type="button"
                        aria-label="Tambah jumlah"
                        disabled={stock <= 0 || quantity >= stock}
                        onClick={() => changeQuantity((value) => Math.min(stock, value + 1))}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    className="button-primary add-button"
                    type="button"
                    disabled={adding || stock <= 0}
                    onClick={handleAddToCart}
                  >
                    {adding ? (
                      <>
                        <span className="button-spinner" /> Menambahkan...
                      </>
                    ) : (
                      'Masukkan ke keranjang'
                    )}
                  </button>
                </div>

                <div className="detail-note">
                  <span aria-hidden="true">✓</span> Transaksi nyaman, pilihan lebih mudah
                </div>
              </div>
            </div>

            <section className="reviews-section" aria-labelledby="reviews-title">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">DARI KOMUNITAS</p>
                  <h2 id="reviews-title">Ulasan &amp; Penilaian</h2>
                </div>
                <span className="review-count">{rating.total} ulasan</span>
              </div>

              <div className="reviews-grid">
                <div className="reviews-summary-column">
                  <div className="rating-summary-card">
                    <div className="rating-score" aria-label={`Rating ${formatRating(rating.average)} dari 5`}>
                      <strong>{formatRating(rating.average)}</strong>
                      <span>/ 5</span>
                    </div>
                    <div className="rating-summary-copy">
                      <StarRating summary={reviews ?? product} />
                      <p className="muted">
                        Berdasarkan {rating.total} ulasan pembeli
                      </p>
                    </div>
                  </div>

                  {reviewList.length ? (
                    <ul className="reviews">
                      {reviewList.map((review) => (
                        <li className="review-card" key={review.id}>
                          <div className="review-card-head">
                            <span className="review-avatar" aria-hidden="true">
                              U{review.user_id}
                            </span>
                            <div className="review-author">
                              <strong>User {review.user_id}</strong>
                              <small>
                                {new Date(review.created_at).toLocaleDateString('id-ID', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </small>
                            </div>
                            <StarRating average={review.rating} total={1} compact />
                          </div>
                          <p>{review.comment || <em className="muted">Tanpa komentar</em>}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="review-empty">
                      <span className="review-empty-icon" aria-hidden="true">✳</span>
                      <div>
                        <strong>Jadilah yang pertama memberi ulasan</strong>
                        <p className="muted">Bagikan pengalamanmu untuk membantu pembeli lain.</p>
                      </div>
                    </div>
                  )}
                </div>

                <aside className="reviews-form-column" aria-label="Tulis ulasan">
                  <ReviewForm productId={productId} onCreated={handleReviewCreated} />
                </aside>
              </div>
            </section>
          </>
        )}
      </AsyncView>

      {notice && (
        <div
          className={`toast toast-${notice.type}`}
          role={notice.type === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-icon" aria-hidden="true">{notice.type === 'success' ? '✓' : '!'}</span>
          <span>{notice.text}</span>
          <button type="button" aria-label="Tutup notifikasi" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
    </section>
  )
}
