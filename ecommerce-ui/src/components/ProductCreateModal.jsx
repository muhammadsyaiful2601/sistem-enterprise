import { useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { addProduct } from '../api/productApi'
import { describeError } from '../utils/format'
import { getProductImageSrc } from '../utils/productImage'

const EMPTY_FORM = {
  name: '',
  description: '',
  price: '',
  stock: '',
  image: '',
}

export default function ProductCreateModal({ onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const imageInputRef = useRef(null)

  function handleImageChange(event) {
    const file = event.target.files?.[0]
    if (!file) return

    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Foto harus berformat PNG atau JPEG.')
      event.target.value = ''
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran foto maksimal 2 MB.')
      event.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('Gagal membaca file foto.')
        return
      }
      setForm((current) => ({ ...current, image: reader.result }))
      setPreviewFailed(false)
      setError(null)
    }
    reader.onerror = () => setError('Gagal membaca file foto.')
    reader.readAsDataURL(file)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    if (!form.image) {
      setError('Pilih foto produk sebelum menyimpan.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await addProduct({
        ...form,
        name: form.name.trim(),
        price: Number(form.price),
        stock: Number(form.stock),
      })
      onCreated()
    } catch (requestError) {
      setError(describeError(requestError))
      setSaving(false)
    }
  }

  const previewSrc = getProductImageSrc({ image: form.image })

  return (
    <div className="product-edit-overlay">
      <section
        className="product-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-product-title"
      >
        <header className="product-edit-header">
          <div>
            <p className="eyebrow">MANAJEMEN PRODUK</p>
            <h2 id="create-product-title">Tambah produk</h2>
          </div>
          <button
            type="button"
            className="product-edit-close"
            aria-label="Tutup form tambah produk"
            disabled={saving}
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </header>

        <form className="product-edit-form" onSubmit={handleSubmit}>
          <label className="product-edit-field">
            Nama produk
            <input
              required
              maxLength={150}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="product-edit-field">
            Deskripsi
            <textarea
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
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
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </label>
            <label className="product-edit-field">
              Stok
              <input
                required
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(event) => setForm({ ...form, stock: event.target.value })}
              />
            </label>
          </div>
          <div className="product-edit-image-preview">
            {previewSrc && !previewFailed ? (
              <img
                src={previewSrc}
                alt="Pratinjau foto produk baru"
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
            <button
              type="button"
              className="product-edit-upload-button"
              onClick={() => imageInputRef.current?.click()}
            >
              <Upload size={16} aria-hidden="true" />
              {form.image ? 'Ganti foto' : 'Tambah foto'}
            </button>
            <small>Foto PNG/JPEG wajib diisi, maksimal 2 MB.</small>
          </div>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <div className="product-edit-actions">
            <button
              type="button"
              className="button-secondary"
              disabled={saving}
              onClick={onClose}
            >
              Batal
            </button>
            <button type="submit" className="button-primary" disabled={saving}>
              {saving ? 'Menyimpan...' : <><Plus size={16} aria-hidden="true" /> Tambah produk</>}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
