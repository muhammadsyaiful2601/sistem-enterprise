// src/App.jsx
// Kerangka aplikasi: navigasi, pemilih user, dan peta halaman (routes).

import { lazy, Suspense, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import Navbar from './components/Navbar'
import ProductListPage from './pages/ProductListPage'
import StoreFooter from './components/StoreFooter'

// Halaman sekunder (keranjang membawa komponen drag & drop yang berat)
// dimuat terpisah supaya bundle awal katalog tetap ringan.
const CartPage = lazy(() => import('./pages/CartPage'))
const OrdersPage = lazy(() => import('./pages/OrdersPage'))
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'))

export default function App() {
  // User aktif disimpan di localStorage supaya tidak kembali ke 1 saat halaman dimuat ulang.
  const [userId, setUserId] = useState(
    () => Number(localStorage.getItem('userId')) || 1
  )
  // Pencarian dipakai bersama navbar dan katalog; revisi keranjang membuat
  // badge di navbar segar setelah item ditambahkan/diubah.
  const [query, setQuery] = useState('')
  const [cartRevision, setCartRevision] = useState(0)
  // Naik saat ulasan baru disimpan di detail supaya katalog & hero
  // mengambil ringkasan rating terbaru dari gateway tanpa refresh manual.
  const [catalogRevision, setCatalogRevision] = useState(0)

  function changeUser(value) {
    setUserId(value)
    localStorage.setItem('userId', String(value))
  }

  function notifyCartChanged() {
    setCartRevision((revision) => revision + 1)
  }

  function notifyCatalogChanged() {
    setCatalogRevision((revision) => revision + 1)
  }

  return (
    <>
      <Navbar
        userId={userId}
        onUserChange={changeUser}
        query={query}
        onQueryChange={setQuery}
        cartRevision={cartRevision}
      />
      <main className="container">
        <Suspense
          fallback={
            <div className="loading-state" role="status">
              <span className="spinner" /> Memuat halaman...
            </div>
          }
        >
          <Routes>
            <Route
              path="/"
              element={
                <ProductListPage
                  userId={userId}
                  query={query}
                  onQueryChange={setQuery}
                  onCartAdded={notifyCartChanged}
                  catalogRevision={catalogRevision}
                />
              }
            />
            <Route
              path="/products/:id"
              element={
                <ProductDetailPage
                  userId={userId}
                  onCartAdded={notifyCartChanged}
                  onReviewChanged={notifyCatalogChanged}
                />
              }
            />
            <Route path="/cart" element={<CartPage userId={userId} onCartChange={notifyCartChanged} />} />
            <Route path="/orders" element={<OrdersPage userId={userId} />} />
            <Route path="*" element={<p>Halaman tidak ditemukan.</p>} />
          </Routes>
        </Suspense>
      </main>
      <StoreFooter />
    </>
  )
}