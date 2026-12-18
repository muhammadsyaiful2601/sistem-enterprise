// src/components/StarRating.jsx
// Menampilkan rata-rata rating dan jumlah ulasan dengan format yang sama
// di halaman detail, ringkasan rating, dan kartu ulasan.
// Glyph bintang memakai PeekRating (mode readOnly) agar tampilannya seragam.

import PeekRating from './PeekRating'
import { formatRating, getRatingSummary } from '../utils/rating'

export default function StarRating({ average, total, summary, compact = false }) {
  const rating = getRatingSummary(summary ?? { average_rating: average, total_reviews: total })

  if (!rating.total) return <span className="muted">Belum ada ulasan</span>

  const filled = Math.round(rating.average)

  return (
    <div className="stars" title={`${formatRating(rating.average)} dari 5`}>
      <PeekRating
        value={filled}
        count={5}
        shape="star"
        readOnly
        showTip={false}
        lift={0}
        size={compact ? 14 : 16}
        activeColor="#c18124"
        idleColor="#d9d3c7"
        ariaLabel={`${formatRating(rating.average)} dari 5 bintang`}
        className="rating-stars"
      />
      {!compact && (
        <span className="muted">
          {' '}
          {formatRating(rating.average)} ({rating.total} ulasan)
        </span>
      )}
    </div>
  )
}
