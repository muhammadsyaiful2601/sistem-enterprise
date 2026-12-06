// src/components/ProductCard.jsx
// Kartu produk: tinggi seragam, gambar Base64, badge absolute, rating sejajar,
// dan dua tombol nyata (Lihat Detail + tambah keranjang).

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { addToCart } from '../api/cartApi'
import { deleteProduct, updateProduct } from '../api/productApi'
import { describeError, formatRupiah } from '../utils/format'
import { getProductImageSrc } from '../utils/productImage'
import { getProductCategory } from '../utils/productCatalog'
import { formatRating, getRatingSummary } from '../utils/rating'
import { useAuth } from '../auth/AuthContext'
import ProductImage from './ProductImage'

export default function ProductCard({ product, userId, onCartAdded, onProductChanged }) {
  const { id, name, description, price, stock } = product
  const category = getProductCategory(product)
  const navigate = useNavigate()
  const { user } = useAuth()

  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [cartError, setCartError] = useState(false)
  const [adminError, setAdminError] = useState(null)
  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const imageInputRef = useRef(null)

  const isAdmin = user?.role === 'admin'

  useEffect(() => {
    if (!added) return undefined
    const timer = window.setTimeout(() => setAdded(false), 1600)
    return () => window.clearTimeout(timer)
  }, [added])

  async function handleQuickAdd() {
    if (adding || stock <= 0) return
    setAdding(true)
    setCartError(false)
    try {
      await addToCart(userId, id, 1)
      setAdded(true)
      onCartAdded?.()
    } catch {
      setCartError(true)
    } finally {
      setAdding(false)
    }
  }

  function openEditForm() {
    setPreviewFailed(false)
    setEditForm({
      name,
      description: description || '',
      price: String(price),
      stock: String(stock),
      image: product.image || product.imageBase64 || product.gambar || product.foto || '',
    })
    setAdminError(null)
    setEditing(true)
  }

  async function handleEditSubmit(event) {
    event.preventDefault()
    if (!editForm || saving) return

    setSaving(true)
    setAdminError(null)
    try {
      await updateProduct(id, {
        ...editForm,
        name: editForm.name.trim(),
        price: Number(editForm.price),
        stock: Number(editForm.stock),
        image: editForm.image.trim().replace(/\s/g, ''),
      })
      setEditing(false)
      onProductChanged?.()
    } catch (error) {
      setAdminError(describeError(error))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (deleting || !window.confirm(`Hapus produk "${name}"?`)) return

    setDeleting(true)
    setAdminError(null)
    try {
      await deleteProduct(id)
      onProductChanged?.()
    } catch (error) {
      setAdminError(describeError(error))
      setDeleting(false)
    }
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setAdminError('Gambar harus berformat PNG atau JPEG.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setAdminError('Ukuran gambar maksimal 2 MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setAdminError('Gagal membaca file gambar.')
        return
      }
      setPreviewFailed(false)
      setEditForm((current) => ({ ...current, image: reader.result }))
      setAdminError(null)
    }
    reader.onerror = () => setAdminError('Gagal membaca file gambar.')
    reader.readAsDataURL(file)
  }

  function handleRemoveImage() {
    setPreviewFailed(false)
    setAdminError(null)
    setEditForm((current) => ({ ...current, image: '' }))
  }

  const { average, total } = getRatingSummary(product)
  const previewSrc = editForm ? getProductImageSrc({ image: editForm.image }) : ''

  return (
    <>
      <article className="product-card">
        <div className="product-card-media">
          <ProductImage
            key={`${id}:${getImageKey(product)}`}
            product={product}
            alt={`${name} - ${category}`}
            imageClassName="product-card-image"
          />
          <span className="category-badge">{category}</span>
          <span className={`stock-badge ${stock > 0 ? 'is-available' : 'is-sold-out'}`}>
            Stok: {stock}
          </span>
        </div>

        <div className="product-card-body">
          <div className="product-card-copy">
            <h3 className="product-card-title">{name}</h3>
            <p className="product-card-description">
              {description || 'Deskripsi produk belum tersedia.'}
            </p>
            <div className="product-card-rating">
              {total > 0 ? (
                <span className="rating-value">★ {formatRating(average)} ({total} ulasan)</span>
              ) : (
                <span className="rating-empty">Belum ada ulasan</span>
              )}
            </div>
          </div>

          <div className="product-card-footer">
            <p className="product-card-price">{formatRupiah(price)}</p>
            <div className="product-card-actions">
              <button
                className="button-detail"
                type="button"
                onClick={() => navigate(`/products/${id}`)}
              >
                Lihat Detail
              </button>
              <button
                className="button-add"
                type="button"
                disabled={adding || stock <= 0}
                onClick={handleQuickAdd}
                aria-label={`Tambah ${name} ke keranjang`}
                title={added ? 'Ditambahkan' : stock > 0 ? 'Tambah ke keranjang' : 'Stok habis'}
              >
                {added ? '✓' : <Plus size={18} strokeWidth={2} aria-hidden="true" />}
              </button>
            </div>
            {cartError && (
              <p className="product-card-action-error" role="alert">Gagal menambah ke keranjang.</p>
            )}
            {isAdmin && (
              <div className="product-admin-actions">
                <button type="button" onClick={openEditForm}>
                  <Pencil size={14} aria-hidden="true" /> Edit
                </button>
                <button
                  type="button"
                  className="product-admin-delete"
                  disabled={deleting}
                  onClick={handleDelete}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {deleting ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            )}
            {adminError && !editing && <p className="product-card-action-error" role="alert">{adminError}</p>}
          </div>
        </div>
      </article>

      {editing && editForm && (
        <div className="product-edit-overlay">
          <section className="product-edit-dialog" role="dialog" aria-modal="true" aria-labelledby={`edit-product-title-${id}`}>
            <header className="product-edit-header">
              <div>
                <p className="eyebrow">MANAJEMEN PRODUK</p>
                <h2 id={`edit-product-title-${id}`}>Edit produk</h2>
              </div>
              <button
                type="button"
                className="product-edit-close"
                aria-label="Tutup form edit"
                disabled={saving}
                onClick={() => setEditing(false)}
              >
                <X aria-hidden="true" />
              </button>
            </header>

            <form className="product-edit-form" onSubmit={handleEditSubmit}>
              <label className="product-edit-field">
                Nama produk
                <input
                  required
                  maxLength={150}
                  value={editForm.name}
                  onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                />
              </label>
              <label className="product-edit-field">
                Deskripsi
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(event) => setEditForm({ ...editForm, description: event.target.value })}
                />
              </label>
              <div className="product-edit-grid">
                <label className="product-edit-field">
                  Harga (Rp)
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={editForm.price}
                    onChange={(event) => setEditForm({ ...editForm, price: event.target.value })}
                  />
                </label>
                <label className="product-edit-field">
                  Stok
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={editForm.stock}
                    onChange={(event) => setEditForm({ ...editForm, stock: event.target.value })}
                  />
                </label>
              </div>
              <div className="product-edit-image-preview">
                {previewSrc && !previewFailed ? (
                  <img
                    src={previewSrc}
                    alt="Pratinjau foto produk"
                    onError={() => setPreviewFailed(true)}
                  />
                ) : (
                  <span>Pratinjau foto akan tampil di sini</span>
                )}
              </div>
              <div className="product-edit-image-upload">
                <input
                  ref={imageInputRef}
                  className="product-edit-file-input"
                  type="file"
                  accept="image/png,image/jpeg"
                  aria-label="Pilih foto produk"
                  onChange={handleImageChange}
                />
                <div className="product-edit-image-buttons">
                  <button
                    type="button"
                    className="product-edit-upload-button"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <Upload size={16} aria-hidden="true" />
                    Tambah foto
                  </button>
                  {editForm.image && (
                    <button
                      type="button"
                      className="product-edit-remove-image-button"
                      onClick={handleRemoveImage}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      Hapus foto
                    </button>
                  )}
                </div>
                <small>PNG/JPEG maksimal 2 MB. Foto akan tampil sebagai pratinjau.</small>
              </div>
              {adminError && <p className="alert alert-error" role="alert">{adminError}</p>}
              <div className="product-edit-actions">
                <button
                  type="button"
                  className="button-secondary"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  Batal
                </button>
                <button type="submit" className="button-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Simpan perubahan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

// Dipakai sebagai key supaya state "gagal memuat" ikut ter-reset
// saat field gambar produk berubah.
function getImageKey(product) {
  return String(product?.image || product?.imageBase64 || product?.gambar || product?.foto || '')
}
