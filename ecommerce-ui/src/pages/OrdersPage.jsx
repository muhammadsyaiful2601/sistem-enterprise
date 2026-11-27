// src/pages/OrdersPage.jsx
// Halaman pesanan: daftar pesanan dari order-service, lengkap dengan item yang
// di-snapshot saat checkout dan simulasi pembayaran.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getOrders, payOrder } from '../api/orderApi'
import AsyncView from '../components/AsyncView'
import { useAsync } from '../hooks/useAsync'
import { describeError, formatRupiah } from '../utils/format'

const STATUS_FILTERS = [
  { value: 'all', label: 'Semua status' },
  { value: 'PENDING', label: 'Menunggu bayar' },
  { value: 'PAID', label: 'Sudah dibayar' },
]

export default function OrdersPage({ userId }) {
  const [status, setStatus] = useState('all')
  const [payingId, setPayingId] = useState(null)
  const [notice, setNotice] = useState(null)
  const { loading, data, error, reload } = useAsync(
    () => getOrders(userId, status),
    [userId, status]
  )

  async function handlePay(orderId) {
    if (payingId !== null) return
    setPayingId(orderId)
    setNotice(null)
    try {
      await payOrder(orderId)
      setNotice({ type: 'success', text: `Pesanan #${orderId} berhasil dibayar.` })
      reload()
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) })
    } finally {
      setPayingId(null)
    }
  }

  const orders = data || []

  return (
    <section className="orders-page">
      <div className="page-heading catalog-heading">
        <div>
          <p className="eyebrow">RIWAYAT PEMBELIAN</p>
          <h1>Pesanan saya.</h1>
          <p className="page-intro">
            User {userId} · Pesanan dibuat oleh order-service dari isi keranjangmu.
          </p>
        </div>
        <span className="catalog-count">{data ? `${orders.length} pesanan` : 'Memuat...'}</span>
      </div>

      <div className="orders-toolbar">
        <label className="filter-field">
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            {STATUS_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <Link className="text-link" to="/cart">Lihat keranjang <span aria-hidden="true">→</span></Link>
      </div>

      {notice && (
        <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          <p>{notice.text}</p>
        </div>
      )}

      <AsyncView
        loading={loading}
        error={error}
        onRetry={reload}
        loadingContent={
          <div className="orders-list" role="status" aria-label="Memuat pesanan">
            {[1, 2].map((item) => (
              <div className="card skeleton-card" key={item}>
                <div className="skeleton-copy">
                  <div className="skeleton skeleton-line short" />
                  <div className="skeleton skeleton-line medium" />
                </div>
              </div>
            ))}
          </div>
        }
      >
        {orders.length === 0 ? (
          <div className="cart-empty">
            <div className="cart-empty-art" aria-hidden="true">🧾</div>
            <p className="eyebrow">BELUM ADA PESANAN</p>
            <h2>Belum ada pesanan untuk ditampilkan</h2>
            <p className="muted">Isi keranjangmu lalu lakukan checkout untuk membuat pesanan.</p>
            <Link className="button-primary shop-button" to="/">Mulai belanja <span aria-hidden="true">→</span></Link>
          </div>
        ) : (
          <div className="orders-list">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <header className="order-card-head">
                  <div>
                    <span className="order-number">Pesanan #{order.id}</span>
                    <small className="muted">
                      {new Date(order.created_at).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </small>
                  </div>
                  <span className={`order-status status-${String(order.status).toLowerCase()}`}>
                    {order.status}
                  </span>
                </header>

                <ul className="order-items">
                  {(order.order_items || []).map((item) => (
                    <li key={item.id}>
                      <span className="order-item-name">{item.product_name}</span>
                      <span className="muted">
                        {formatRupiah(item.unit_price)} × {item.quantity}
                      </span>
                      <strong>{formatRupiah(item.subtotal)}</strong>
                    </li>
                  ))}
                </ul>

                <footer className="order-card-foot">
                  <div className="order-total">
                    <span>Total pesanan</span>
                    <strong>{formatRupiah(order.total_amount)}</strong>
                  </div>
                  {order.status === 'PENDING' && (
                    <button
                      type="button"
                      className="button-primary pay-button"
                      disabled={payingId !== null}
                      onClick={() => handlePay(order.id)}
                    >
                      {payingId === order.id ? (
                        <><span className="button-spinner" /> Memproses...</>
                      ) : (
                        'Bayar sekarang'
                      )}
                    </button>
                  )}
                </footer>
              </article>
            ))}
          </div>
        )}
      </AsyncView>
    </section>
  )
}
