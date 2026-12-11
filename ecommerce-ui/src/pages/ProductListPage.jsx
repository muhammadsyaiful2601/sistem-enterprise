// src/pages/ProductListPage.jsx
// Storefront: hero + trust bar + katalog filter/sort.
// Pencarian real-time tetap di navbar; data tetap dari product-service + review-service.

import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, SearchX } from 'lucide-react'
import { getProductsWithRating } from '../api/aggregate'
import AsyncView from '../components/AsyncView'
import HeroBanner from '../components/HeroBanner'
import ProductCard from '../components/ProductCard'
import ProductCreateModal from '../components/ProductCreateModal'
import TrustBar from '../components/TrustBar'
import { useAuth } from '../auth/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { useVisiblePolling } from '../hooks/useVisiblePolling'
import { CATEGORY_FILTERS, getProductCategory } from '../utils/productCatalog'
import { getRatingSummary } from '../utils/rating'
import { describeError } from '../utils/format'

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Paling Sesuai' },
  { value: 'price-asc', label: 'Harga: Terendah' },
  { value: 'price-desc', label: 'Harga: Tertinggi' },
  { value: 'rating', label: 'Rating Tertinggi' },
]

function scrollToCatalog() {
  document.getElementById('katalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export default function ProductListPage({ userId, query, onQueryChange, onCartAdded, catalogRevision = 0 }) {
  // catalogRevision naik setiap kali review baru disimpan di halaman detail.
  // Dengan begitu kartu dan hero selalu memakai ringkasan rating terbaru.
  const { loading, data, error, reload, refresh } = useAsync(getProductsWithRating, [catalogRevision])
  useVisiblePolling(refresh)
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [availability, setAvailability] = useState('all')
  const [sort, setSort] = useState('relevance')
  const [creatingProduct, setCreatingProduct] = useState(false)

  // Kategori menjadi bagian dari URL agar tautan footer (?kategori=SSD)
  // dan pill kategori selalu selaras tanpa effect tambahan.
  const requestedCategory = searchParams.get('kategori')

  // Daftar pilihan tetap mengikuti data: kategori utama selalu tampil,
  // kategori tak dikenal dari backend tetap ditambahkan di belakang.
  const categories = useMemo(() => {
    if (!data) return CATEGORY_FILTERS
    const extra = [...new Set(data.map(getProductCategory))]
      .filter((item) => !CATEGORY_FILTERS.includes(item))
    return [...CATEGORY_FILTERS, ...extra]
  }, [data])

  // Produk paling populer: rating tertinggi, lalu jumlah ulasan terbanyak.
  // Tie-break memakai id agar hasilnya stabil walau semua produk belum punya ulasan.
  const featuredProduct = useMemo(() => {
    if (!data?.length) return null
    return [...data].sort((a, b) => {
      const ratingA = getRatingSummary(a)
      const ratingB = getRatingSummary(b)
      const ratingDiff = ratingB.average - ratingA.average
      if (ratingDiff) return ratingDiff
      return ratingB.total - ratingA.total || a.id - b.id
    })[0]
  }, [data])

  const activeCategory = categories.includes(requestedCategory) ? requestedCategory : 'Semua'

  function selectCategory(item) {
    const next = new URLSearchParams(searchParams)
    if (item === 'Semua') next.delete('kategori')
    else next.set('kategori', item)
    setSearchParams(next, { replace: true })
  }

  function clearCategory() {
    const next = new URLSearchParams(searchParams)
    next.delete('kategori')
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (location.hash !== '#katalog') return
    const frame = window.requestAnimationFrame(scrollToCatalog)
    return () => window.cancelAnimationFrame(frame)
  }, [location.hash, loading])

  const products = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')
    const filtered = (data || []).filter((product) => {
      const searchable = `${product.name || ''} ${product.description || ''}`
        .toLocaleLowerCase('id-ID')
      const matchesQuery = !normalizedQuery || searchable.includes(normalizedQuery)
      const matchesCategory = activeCategory === 'Semua' || getProductCategory(product) === activeCategory
      const matchesAvailability =
        availability === 'all' ||
        (availability === 'available' ? product.stock > 0 : product.stock <= 0)
      return matchesQuery && matchesCategory && matchesAvailability
    })

    const sorted = [...filtered]
    if (sort === 'price-asc') {
      sorted.sort((a, b) => Number(a.price) - Number(b.price) || a.id - b.id)
    } else if (sort === 'price-desc') {
      sorted.sort((a, b) => Number(b.price) - Number(a.price) || a.id - b.id)
    } else if (sort === 'rating') {
      sorted.sort((a, b) =>
        getRatingSummary(b).average - getRatingSummary(a).average || a.id - b.id
      )
    }
    return sorted
  }, [activeCategory, availability, data, query, sort])

  function resetFilters() {
    onQueryChange('')
    clearCategory()
    setAvailability('all')
    setSort('relevance')
  }

  function showFeatured() {
    if (!featuredProduct) {
      scrollToCatalog()
      return
    }
    navigate(`/products/${featuredProduct.id}`)
  }

  return (
    <>
      <HeroBanner product={featuredProduct} onShopNow={scrollToCatalog} onFeatured={showFeatured} />
      <TrustBar />

      <section className="catalog-page" id="katalog">
        <div className="page-heading catalog-heading">
          <div>
            <p className="eyebrow">KOLEKSI PRODUK</p>
            <h1>Temukan favoritmu.</h1>
            <p className="page-intro">Jelajahi koleksi pilihan dengan mudah dan nyaman.</p>
          </div>
          <span className="catalog-count">
            {loading ? 'Memuat koleksi...' : `${products.length} produk ditemukan`}
          </span>
          {user?.role === 'admin' && (
            <button
              type="button"
              className="button-primary catalog-add-product"
              onClick={() => setCreatingProduct(true)}
            >
              <Plus size={17} aria-hidden="true" />
              Tambah produk
            </button>
          )}
        </div>

        <div className="catalog-toolbar">
          <div className="category-pills" aria-label="Filter kategori">
            {categories.map((item) => (
              <button
                className={`category-pill${item === activeCategory ? ' is-active' : ''}`}
                key={item}
                type="button"
                aria-pressed={item === activeCategory}
                onClick={() => selectCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="catalog-controls">
            <label className="sort-filter">
              <span>Urutkan</span>
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>

            <label className="availability-filter">
              <span>Ketersediaan</span>
              <select value={availability} onChange={(event) => setAvailability(event.target.value)}>
                <option value="all">Semua produk</option>
                <option value="available">Tersedia</option>
                <option value="sold-out">Habis</option>
              </select>
            </label>
          </div>
        </div>

        <AsyncView
          loading={loading}
          error={data ? null : error}
          onRetry={reload}
          loadingContent={
            <div className="grid" role="status" aria-label="Memuat produk">
              {Array.from({ length: 6 }, (_, index) => (
                <div className="card skeleton-card" key={index}>
                  <div className="skeleton skeleton-art" />
                  <div className="skeleton-copy">
                    <div className="skeleton skeleton-line short" />
                    <div className="skeleton skeleton-line" />
                    <div className="skeleton skeleton-line medium" />
                  </div>
                </div>
              ))}
            </div>
          }
        >
          {data && error && (
            <p className="alert alert-error" role="alert">
              Gagal memperbarui katalog: {describeError(error)}. Data terakhir tetap ditampilkan.
            </p>
          )}
          {products.length ? (
            <div className="grid">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  userId={userId}
                  onCartAdded={onCartAdded}
                  onProductChanged={reload}
                />
              ))}
            </div>
          ) : (
            <div className="empty-results">
              <span className="empty-results-icon" aria-hidden="true"><SearchX size={25} /></span>
              <h2>Produk tidak ditemukan</h2>
              <p className="muted">Coba ubah kata kunci, kategori, atau filter ketersediaan.</p>
              <button className="button-secondary reset-filter-button" type="button" onClick={resetFilters}>
                Reset filter
              </button>
            </div>
          )}
        </AsyncView>
      </section>
      {creatingProduct && (
        <ProductCreateModal
          onClose={() => setCreatingProduct(false)}
          onCreated={() => {
            setCreatingProduct(false)
            refresh()
          }}
        />
      )}
    </>
  )
}
