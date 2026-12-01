// src/components/HeroBanner.jsx
// Hero katalog. Kolom kanan menampilkan produk paling populer dari data asli.

import { ArrowRight, ArrowUpRight, BadgeCheck, Truck } from 'lucide-react'
import { formatRupiah } from '../utils/format'
import { formatRating, getRatingSummary } from '../utils/rating'
import ProductImage from './ProductImage'

export default function HeroBanner({ product, onShopNow, onFeatured }) {
  const { average, total } = getRatingSummary(product)

  return (
    <section className="hero-wrap" aria-labelledby="hero-title">
      <div className="hero-panel">
        <div className="hero-copy">
          <span className="hero-badge">
            <BadgeCheck size={14} aria-hidden="true" />
            KOLEKSI WORKSPACE &amp; PRODUKTIVITAS
          </span>

          <h1 id="hero-title" className="hero-title">
            Upgrade Setup Kerja &amp; Kuliah
            <span>Lebih Maksimal.</span>
          </h1>

          <p className="hero-subtitle">
            Kurasi laptop, penyimpanan eksternal, dan aksesoris esensial bergaransi resmi
            dengan pengiriman cepat.
          </p>

          <div className="hero-actions">
            <button className="hero-primary" type="button" onClick={onShopNow}>
              Belanja Sekarang <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button className="hero-secondary" type="button" onClick={onFeatured}>
              Lihat Produk Unggulan <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="hero-visual">
          {product ? (
            <article className="hero-featured-card">
              <div className="hero-featured-media">
                <ProductImage
                  key={`featured:${product.id}`}
                  product={product}
                  alt={`Produk terpopuler: ${product.name}`}
                />
                <span className="hero-featured-badge">PRODUK TERPOPULER</span>
              </div>
              <div className="hero-featured-body">
                <span className="hero-featured-caption">Pilihan terbaik untukmu</span>
                <h2 className="hero-featured-name">{product.name}</h2>
                <div className="hero-featured-rating">★ {formatRating(average)} ({total} ulasan)</div>
                <div className="hero-featured-price">
                  <span>Harga</span>
                  <strong>{formatRupiah(product.price)}</strong>
                </div>
              </div>
            </article>
          ) : (
            <div className="hero-featured-empty">Memuat produk unggulan...</div>
          )}

          <div className="hero-floating hero-floating-shipping">
            <span className="hero-floating-icon" aria-hidden="true"><Truck size={17} /></span>
            <span><strong>Gratis Ongkir</strong><small>Se-Indonesia</small></span>
          </div>
        </div>
      </div>
    </section>
  )
}
