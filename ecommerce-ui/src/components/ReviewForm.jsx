// src/components/ReviewForm.jsx
// Formulir untuk menulis review. Mengirim ke review-service lewat reviewApi.
// Star picker memakai PeekRating (React Bits) dengan label Bahasa Indonesia.

import { useState } from 'react'
import { createReview } from '../api/reviewApi'
import { describeError } from '../utils/format'
import PeekRating from './PeekRating'

// Label per bintang, ditampilkan sebagai tooltip PeekRating saat pratinjau.
// Urutan naik dari kiri ke kanan: bintang pertama = 1, terakhir = 5.
const RATING_LABELS = ['Buruk', 'Kurang', 'Cukup', 'Baik', 'Sangat baik']

// Emoji suasana yang ditampilkan di baris status saat rating berubah.
const RATING_EMOJI = {
  1: '😞',
  2: '😕',
  3: '🙂',
  4: '😊',
  5: '🤩',
}

export default function ReviewForm({ productId, userId, onCreated }) {
  const [rating, setRating] = useState(5)
  // Pratinjau hover supaya baris status ikut menunjukkan bintang yang disorot.
  const [previewRating, setPreviewRating] = useState(null)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault() // cegah browser memuat ulang halaman
    setSubmitting(true)
    setError(null)
    try {
      await createReview({ productId, userId, rating, comment })
      setComment('')
      // Induk akan mengambil ringkasan terbaru dan menyegarkan katalog global.
      onCreated?.()
    } catch (err) {
      setError(err)
    } finally {
      setSubmitting(false)
    }
  }

  const shownRating = previewRating ?? rating
  const ratingLabel = RATING_LABELS[shownRating - 1]

  return (
    <form className="form review-form" onSubmit={handleSubmit}>
      <h3>Tulis ulasan</h3>
      <p className="muted">Berbagi sebagai user {userId}</p>
      <div className="form-field">
        <span>Rating</span>
        <PeekRating
          value={rating}
          onChange={setRating}
          onPreview={setPreviewRating}
          count={5}
          shape="star"
          labels={RATING_LABELS}
          activeColor="#E8A93D"
          idleColor="#D8D0C2"
          tipColor="#202023"
          tipTextColor="#f5f5f5"
          size={32}
          lift={7}
          magnify={1.15}
          riseDuration={320}
          popScale={1.3}
          showTip
          allowClear={false}
          ariaLabel="Pilih rating 1 sampai 5 bintang"
          className="review-rating"
        />
        <p className="star-picker-value" aria-live="polite">
          <span key={shownRating} className="star-picker-emoji" aria-hidden="true">
            {RATING_EMOJI[shownRating]}
          </span>
          {shownRating} dari 5 bintang — {ratingLabel}
        </p>
      </div>
      <label className="form-field">
        Komentar
        <textarea
          rows="3"
          maxLength="1000"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
      {error && <p className="alert alert-error">{describeError(error)}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? 'Mengirim...' : 'Kirim review'}
      </button>
    </form>
  )
}
