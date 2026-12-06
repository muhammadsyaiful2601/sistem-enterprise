import { useEffect } from 'react'

const REFRESH_INTERVAL_MS = 10_000

export function useVisiblePolling(refresh) {
  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') refresh()
    }

    const timer = window.setInterval(refreshWhenVisible, REFRESH_INTERVAL_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [refresh])
}
