// src/components/TrustBar.jsx
// Strip kepercayaan 4 kolom tepat di bawah hero banner.

import { CreditCard, Headset, ShieldCheck, Truck } from 'lucide-react'

const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: 'Garansi Resmi 100%',
    description: 'Produk original & terjamin',
  },
  {
    icon: Truck,
    title: 'Pengiriman Cepat',
    description: 'Packing aman ke seluruh wilayah',
  },
  {
    icon: CreditCard,
    title: 'Pembayaran Aman',
    description: 'Transaksi terenkripsi & mudah',
  },
  {
    icon: Headset,
    title: 'Layanan Pelanggan',
    description: 'Bantuan responsif setiap hari',
  },
]

export default function TrustBar() {
  return (
    <section className="trust-bar mx-auto max-w-7xl" aria-label="Keunggulan layanan">
      {TRUST_ITEMS.map(({ icon: Icon, title, description }) => (
        <div className="trust-item" key={title}>
          <span className="trust-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
          <span className="trust-copy">
            <strong>{title}</strong>
            <small>{description}</small>
          </span>
        </div>
      ))}
    </section>
  )
}
