// src/pages/LoginPage.jsx
// Halaman login: username dan password, lalu kembali ke halaman yang tadi dituju.
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Eye, EyeOff, X } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { describeError } from '../utils/format'

const DEMO_ACCOUNTS = ['budi', 'siti', 'admin']
const FEEDBACK_LIFETIME_MS = 6000

export default function LoginPage() {
  const { user, notice, clearNotice, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from ?? '/'

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(clearNotice, FEEDBACK_LIFETIME_MS)
    return () => window.clearTimeout(timer)
  }, [notice, clearNotice])

  useEffect(() => {
    if (!error) return undefined
    const timer = window.setTimeout(() => setError(null), FEEDBACK_LIFETIME_MS)
    return () => window.clearTimeout(timer)
  }, [error])

  // Sudah login: tidak perlu melihat halaman ini.
  if (user) return <Navigate to={from} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await login(username, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  function fillDemoAccount(demoUsername) {
    setUsername(demoUsername)
    setPassword('rahasia123')
  }

  return (
    <section className="login-layout">
      <div className="login-card">
        <header className="login-header">
          <span className="login-mark" aria-hidden="true">T</span>
          <h1>Selamat datang kembali</h1>
          <p>Masuk ke akun Toko Online Syaiful untuk melanjutkan belanja.</p>
        </header>

        {notice && (
          <div className="login-feedback login-notice" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="Tutup notifikasi" onClick={clearNotice}>
              <X aria-hidden="true" />
            </button>
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-field" htmlFor="login-username">
            <span>Username</span>
            <input
              id="login-username"
              className="login-input"
              value={username}
              autoComplete="username"
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>

          <label className="login-field" htmlFor="login-password">
            <span>Password</span>
            <span className="login-password-wrap">
              <input
                id="login-password"
                className="login-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                autoComplete="current-password"
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                className="login-password-toggle"
                type="button"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
          </label>

          {error && (
            <div className="login-feedback login-error" role="alert">
              <AlertCircle aria-hidden="true" />
              <span>{describeError(error)}</span>
              <button type="button" aria-label="Tutup pesan error" onClick={() => setError(null)}>
                <X aria-hidden="true" />
              </button>
            </div>
          )}

          <button className="login-submit" type="submit" disabled={submitting}>
            {submitting ? 'Memproses...' : 'Masuk'}
          </button>
        </form>

        <aside className="login-demo">
          <p>Akun contoh: budi, siti, atau admin. Password: rahasia123</p>
          <div className="login-demo-actions" role="group" aria-label="Isi akun contoh">
            {DEMO_ACCOUNTS.map((demoUsername) => (
              <button
                key={demoUsername}
                type="button"
                onClick={() => fillDemoAccount(demoUsername)}
              >
                {demoUsername}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </section>
  )
}