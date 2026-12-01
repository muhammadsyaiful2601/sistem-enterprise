// src/utils/rating.js
// Satu helper untuk membaca ringkasan rating dari dua sumber yang ada:
//   - gateway /catalog        -> product.rating = { average_rating, total_reviews }
//   - review-service         -> payload.summary = { average_rating, total_reviews }
// Kartu katalog, hero, dan halaman detail memakai helper ini supaya angkanya selalu konsisten.

export function getRatingSummary(source) {
  const summary =
    source?.rating ??
    source?.summary ??
    source?.reviews?.summary ??
    (source?.average_rating !== undefined ? source : null) ??
    {}

  const total = Number(summary.total_reviews ?? summary.total ?? 0) || 0
  const average = Number(summary.average_rating ?? summary.average ?? 0) || 0

  return { average, total, hasReviews: total > 0 }
}

// Backend menyimpan 2 desimal; tampilan storefront memakai 1 desimal.
export const formatRating = (value) => (Number(value) || 0).toFixed(1)
