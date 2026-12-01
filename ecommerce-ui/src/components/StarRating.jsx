// src/components/StarRating.jsx
// Menampilkan rata-rata rating dan jumlah ulasan dengan format yang sama
// di kartu katalog, hero, dan halaman detail.

import { formatRating, getRatingSummary } from '../utils/rating'

export default function StarRating({ average, total, summary, compact = false }) {
  const rating = getRatingSummary(summary ?? { average_rating: average, total_reviews: total })

  if (!rating.total) return <span className="muted">Belum ada ulasan</span>

  const filled = Math.round(rating.average)

  return (
    <span className="stars" title={`${formatRating(rating.average)} dari 5`}>
      {'★'.repeat(filled)}
      {'☆'.repeat(5 - filled)}
      {!compact && (
        <span className="muted">
          {' '}
          {formatRating(rating.average)} ({rating.total} ulasan)
        </span>
      )}
    </span>
  )
}
