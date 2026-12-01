// src/components/Navbar.jsx
// Navbar sticky: brand, pencarian real-time, navigasi, badge keranjang, dan profil user.

import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Check,
  ChevronDown,
  ClipboardList,
  Compass,
  Search,
  ShoppingCart,
  UserRound,
} from 'lucide-react'
import { getCart } from '../api/cartApi'
import { useAsync } from '../hooks/useAsync'

const USERS = [1, 2, 3, 4, 5]

export default function Navbar({ userId, onUserChange, query, onQueryChange, cartRevision }) {
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { data: cart } = useAsync(() => getCart(userId), [userId, cartRevision])

  const cartCount = cart?.items?.reduce((total, item) => total + item.quantity, 0) || 0

  useEffect(() => {
    function handleOutsideClick(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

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

          <div className="profile-menu" ref={profileRef}>
            <button
              className="profile-trigger"
              type="button"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((open) => !open)}
            >
              <span className="user-avatar" aria-hidden="true"><UserRound /></span>
              <span className="profile-name">User {userId}</span>
              <ChevronDown aria-hidden="true" />
            </button>
            {profileOpen && (
              <div className="profile-dropdown" role="menu" aria-label="Pilih user">
                <p className="profile-dropdown-label">Pilih user</p>
                {USERS.map((id) => (
                  <button
                    className={`profile-option${id === userId ? ' is-active' : ''}`}
                    key={id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onUserChange(id)
                      setProfileOpen(false)
                    }}
                  >
                    User {id}
                    {id === userId && <Check aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
