// src/components/ReviewForm.jsx
// Formulir untuk menulis review. Mengirim ke review-service lewat reviewApi.

import { useEffect, useRef, useState } from 'react'
import { createReview } from '../api/reviewApi'
import { describeError } from '../utils/format'

// Urutan naik dari kiri ke kanan: bintang pertama (paling kiri) = 1,
// bintang terakhir (paling kanan) = 5, sesuai kebiasaan form ulasan.
const RATING_CHOICES = [
  { value: 1, label: 'Buruk' },
  { value: 2, label: 'Kurang' },
  { value: 3, label: 'Cukup' },
  { value: 4, label: 'Baik' },
  { value: 5, label: 'Sangat baik' },
]

// Emoji suasana yang ditampilkan di baris status saat rating berubah.
const RATING_EMOJI = {
  1: '😞',
  2: '😕',
  3: '🙂',
  4: '😊',
  5: '🤩',
}

// Emoji yang diledakkan dari bintang yang diklik.
const SPARK_EMOJI = ['⭐', '✨', '🌟']
const SPARK_COUNT = 6
const SPARK_LIFETIME_MS = 900

export default function ReviewForm({ productId, userId, onCreated }) {
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  // Hover hanya menampilkan pratinjau; nilai tersimpan tetap dari klik bintang.
  const [hoveredRating, setHoveredRating] = useState(null)
  const [sparks, setSparks] = useState([])

  const pickerRef = useRef(null)
  const timersRef = useRef([])

  // Bersihkan timer ledakan saat komponen ditutup supaya tidak ada setState
  // yang berjalan setelah unmount.
  useEffect(() => {
    const timers = timersRef.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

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

  function handleStarClick(event, value) {
    setRating(value)

    // Pengguna yang meminta pengurangan animasi tidak mendapat ledakan emoji.
    const prefersReducedMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    )?.matches
    if (prefersReducedMotion) return

    const star = event.currentTarget
    const picker = pickerRef.current
    if (!star || !picker) return

    // Posisi ledakan dihitung relatif terhadap kotak pilih bintang.
    const starRect = star.getBoundingClientRect()
    const pickerRect = picker.getBoundingClientRect()
    const originX = starRect.left - pickerRect.left + starRect.width / 2
    const originY = starRect.top - pickerRect.top + starRect.height / 2
    const burstId = `${Date.now()}-${Math.random()}`

    const burst = Array.from({ length: SPARK_COUNT }, (_, index) => ({
      id: `${burstId}-${index}`,
      burstId,
      emoji: SPARK_EMOJI[index % SPARK_EMOJI.length],
      x: originX,
      y: originY,
      dx: `${(Math.random() - 0.5) * 120}px`,
      dy: `${-35 - Math.random() * 55}px`,
      rotate: `${(Math.random() - 0.5) * 70}deg`,
      delay: `${index * 45}ms`,
    }))

    setSparks((current) => [...current, ...burst])

    const timer = window.setTimeout(() => {
      setSparks((current) => current.filter((spark) => spark.burstId !== burstId))
      timersRef.current = timersRef.current.filter((item) => item !== timer)
    }, SPARK_LIFETIME_MS)
    timersRef.current.push(timer)
  }

  return (
    <form className="form review-form" onSubmit={handleSubmit}>
      <h3>Tulis ulasan</h3>
      <p className="muted">Berbagi sebagai user {userId}</p>
      <div className="form-field">
        <span id={`rating-label-${productId}`}>Rating</span>
        <div
          className="star-picker"
          ref={pickerRef}
          role="radiogroup"
          aria-labelledby={`rating-label-${productId}`}
          aria-label="Pilih rating 1 sampai 5 bintang"
          onMouseLeave={() => setHoveredRating(null)}
        >
          {sparks.map((spark) => (
            <span
              key={spark.id}
              className="star-spark"
              aria-hidden="true"
              style={{
                left: spark.x,
                top: spark.y,
                '--dx': spark.dx,
                '--dy': spark.dy,
                '--rotate': spark.rotate,
                animationDelay: spark.delay,
              }}
            >
              {spark.emoji}
            </span>
          ))}

          {RATING_CHOICES.map(({ value, label }) => (
            <button
              key={value}
              className={`star-option${(hoveredRating ?? rating) >= value ? ' is-active' : ''}${
                rating === value ? ' is-current' : ''
              }`}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} bintang — ${label}`}
              title={label}
              onClick={(event) => handleStarClick(event, value)}
              onMouseEnter={() => setHoveredRating(value)}
            >
              ★
            </button>
          ))}
        </div>
        <p className="star-picker-value" aria-live="polite">
          <span key={rating} className="star-picker-emoji" aria-hidden="true">
            {RATING_EMOJI[rating]}
          </span>
          {rating} dari 5 bintang — {RATING_CHOICES.find((item) => item.value === rating)?.label}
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
