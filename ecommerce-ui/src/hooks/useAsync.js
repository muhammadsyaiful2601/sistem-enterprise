// src/hooks/useAsync.js
// Hook untuk menjalankan fungsi async dan melacak statusnya: loading, data, atau error.
// Dipakai di setiap halaman supaya pola memuat data tidak ditulis berulang.

import { useCallback, useEffect, useState } from 'react'

export function useAsync(asyncFn, deps = [], onData) {
  const [requestVersion, setRequestVersion] = useState({ count: 0, background: false })
  const [result, setResult] = useState({ key: null })
  const depsKey = JSON.stringify(deps)

  // key mengidentifikasi permintaan yang sedang berlaku. Background refresh
  // mempertahankan data aktif sampai hasil baru tersedia.
  const key = `${depsKey}:${requestVersion.count}`
  const keepPreviousData =
    requestVersion.background &&
    result.depsKey === depsKey &&
    result.data !== undefined

  useEffect(() => {
    let cancelled = false

    asyncFn()
      .then((data) => {
        if (!cancelled) {
          setResult({ key, depsKey, data, error: null })
          onData?.(data)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setResult((current) => ({
            key,
            depsKey,
            data: requestVersion.background && current.depsKey === depsKey
              ? current.data
              : null,
            error,
          }))
        }
      })

    // Dijalankan saat komponen ditutup atau key berubah: abaikan hasil permintaan lama.
    return () => {
      cancelled = true
    }
    // asyncFn dan onData sengaja tidak dimasukkan karena keduanya dibuat ulang
    // di setiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loading = result.key !== key && !keepPreviousData
  const error = result.key === key ? result.error : null
  const reload = useCallback(
    () => setRequestVersion((current) => ({ count: current.count + 1, background: false })),
    [],
  )
  const refresh = useCallback(
    () => setRequestVersion((current) => ({ count: current.count + 1, background: true })),
    [],
  )

  return {
    loading,
    data: result.data,
    error,
    reload,
    refresh,
  }
}
