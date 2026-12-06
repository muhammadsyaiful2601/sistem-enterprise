// src/components/Navbar.jsx
// Navbar sticky: brand, pencarian real-time, navigasi, badge keranjang, dan profil user.

import { useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import {
  ClipboardList,
  Compass,
  LogIn,
  Search,
  ShoppingCart,
} from 'lucide-react'
import { getCart } from '../api/cartApi'
import { useAsync } from '../hooks/useAsync'

export default function Navbar({ userId, onUserIdSync, query, onQueryChange, cartRevision }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, ready, logout } = useAuth()
  const { data: cart } = useAsync(
    () => (ready && user ? getCart(user.id) : Promise.resolve(null)),
    [ready, user?.id, cartRevision],
  )

  const cartCount = user
    ? cart?.items?.reduce((total, item) => total + item.quantity, 0) || 0
    : 0

  useEffect(() => {
    if (user && userId !== user.id) onUserIdSync(user.id)
  }, [user, userId, onUserIdSync])

  function handleSearch(event) {
    onQueryChange(event.target.value)
    // Dari detail (atau halaman lain) langsung kembali ke katalog dengan query aktif.
    if (location.pathname !== '/') navigate('/')
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'Enter' && location.pathname !== '/') {
      event.preventDefault()
      navigate('/')
    }
  }

  return (
    <header className="navbar">
      <nav className="navbar-inner" aria-label="Navigasi utama">
        <NavLink className="brand" to="/" end>
          <span className="brand-mark" aria-hidden="true">T</span>
          <span>Toko Online Syaiful</span>
        </NavLink>

        <label className="nav-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={handleSearch}
            placeholder="Cari produk..."
            aria-label="Cari produk"
            onKeyDown={handleSearchKeyDown}
          />
        </label>

        <div className="nav-actions">
          <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} to="/" end>
            <Compass aria-hidden="true" />
            <span className="nav-label">Jelajahi</span>
          </NavLink>

          <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} to="/cart">
            <span className="nav-icon-wrap">
              <ShoppingCart aria-hidden="true" />
              {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
            </span>
            <span className="nav-label">Keranjang</span>
          </NavLink>

          <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} to="/orders">
            <ClipboardList aria-hidden="true" />
            <span className="nav-label">Pesanan</span>
          </NavLink>

          {user ? (
            <div className="navbar-session">
              <span>
                {user.name}
                {user.role === 'admin' && ' (admin)'}
              </span>
              <button type="button" onClick={logout}>Keluar</button>
            </div>
          ) : (
            <NavLink
              className={({ isActive }) => `nav-link navbar-auth${isActive ? ' is-active' : ''}`}
              to="/login"
              aria-label="Masuk"
            >
              <LogIn aria-hidden="true" />
              <span>Masuk</span>
            </NavLink>
          )}
        </div>
      </nav>
    </header>
  )
}
