// src/components/StoreFooter.jsx
// Footer toko: identitas, navigasi kategori, bantuan, dan copyright.

import { Link } from 'react-router-dom'
import { ArrowUpRight, Mail, PackageSearch, ShoppingBag } from 'lucide-react'
import { CATEGORY_FILTERS } from '../utils/productCatalog'

const CATEGORIES = CATEGORY_FILTERS.filter((item) => item !== 'Semua')

export default function StoreFooter() {
  return (
    <footer className="store-footer border-t border-stone-200 bg-white">
      <div className="footer-inner mx-auto max-w-7xl">
        <div className="footer-brand">
          <Link className="brand" to="/">
            <span className="brand-mark" aria-hidden="true">T</span>
            <span>Toko Online Syaiful</span>
          </Link>
          <p>
            Kurasi laptop, penyimpanan, dan aksesoris kerja yang praktis, bergaransi,
            dan siap menemani produktivitas harianmu.
          </p>
          <a className="footer-contact" href="mailto:halo@tokoonlinesyaiful.id">
            <Mail size={15} aria-hidden="true" />
            halo@tokoonlinesyaiful.id
          </a>
        </div>

        <nav className="footer-column" aria-label="Kategori produk">
          <h2>Jelajahi Kategori</h2>
          {CATEGORIES.map((category) => (
            <Link key={category} to={`/?kategori=${encodeURIComponent(category)}#katalog`}>
              {category}
            </Link>
          ))}
        </nav>

        <nav className="footer-column" aria-label="Bantuan pelanggan">
          <h2>Bantuan Pelanggan</h2>
          <Link to="/cart"><ShoppingBag size={14} aria-hidden="true" /> Keranjang Saya</Link>
          <Link to="/orders"><PackageSearch size={14} aria-hidden="true" /> Lacak Pesanan</Link>
          <Link to="/#katalog">Semua Produk <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </nav>
      </div>

      <div className="footer-bottom mx-auto max-w-7xl">
        <span>© {new Date().getFullYear()} Toko Online Syaiful. Seluruh hak dilindungi.</span>
        <span>Dibuat untuk belanja yang lebih sederhana.</span>
      </div>
    </footer>
  )
}
