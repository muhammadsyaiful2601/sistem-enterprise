// src/components/HeroBanner.jsx
// Hero katalog: copywriting + CTA di kiri, visual setup kerja dengan floating badge di kanan.

import { ArrowRight, ArrowUpRight, BadgeCheck, Truck } from 'lucide-react'

export default function HeroBanner({ onShopNow, onFeatured }) {
  return (
    <section className="hero-wrap" aria-labelledby="hero-title">
      <div className="hero-panel mx-auto max-w-7xl rounded-3xl">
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
            <button className="button-primary hero-primary" type="button" onClick={onShopNow}>
              Belanja Sekarang <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button className="button-secondary hero-secondary" type="button" onClick={onFeatured}>
              Lihat Produk Unggulan <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="hero-proof">
            <span className="hero-proof-avatars" aria-hidden="true">
              <i>A</i><i>S</i><i>R</i>
            </span>
            <span>Dipercaya 2.000+ pelanggan untuk kebutuhan kerja &amp; kuliah</span>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-image-frame">
            <img
              src="/images/hero-workspace.jpg"
              alt="Setup meja kerja modern dengan laptop dan aksesoris produktivitas"
            />
          </div>
          <div className="hero-floating hero-floating-rating">
            <span className="hero-floating-icon" aria-hidden="true">★</span>
            <span><strong>4.9</strong><small>Rating Pelanggan</small></span>
          </div>
          <div className="hero-floating hero-floating-shipping">
            <span className="hero-floating-icon" aria-hidden="true"><Truck size={17} /></span>
            <span><strong>Gratis Ongkir</strong><small>Se-Indonesia</small></span>
          </div>
        </div>
      </div>
    </section>
  )
}
