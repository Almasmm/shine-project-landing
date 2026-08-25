import { useCallback, useEffect } from 'react'
import { X, ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Fullscreen photo viewer for landing galleries.
 * Keyboard: ← → navigate, Esc closes. Sharp, dark, gold accents.
 */
export default function Lightbox({ images, index, onClose, onIndex }) {
  const prev = useCallback(() => onIndex((index - 1 + images.length) % images.length), [index, images.length, onIndex])
  const next = useCallback(() => onIndex((index + 1) % images.length), [index, images.length, onIndex])

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') prev()
      if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handler)
      document.body.style.overflow = ''
    }
  }, [onClose, prev, next])

  if (index === null || index === undefined) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 animate-fade-in" onClick={onClose}>
      <button
        onClick={onClose}
        className="absolute right-5 top-5 cursor-pointer p-2 text-white/60 transition-colors hover:text-white"
        aria-label="Закрыть"
      >
        <X className="h-7 w-7" />
      </button>

      <button
        onClick={(e) => { e.stopPropagation(); prev() }}
        className="absolute left-3 top-1/2 -translate-y-1/2 cursor-pointer p-3 text-white/50 transition-colors hover:text-white sm:left-6"
        aria-label="Предыдущее фото"
      >
        <ChevronLeft className="h-9 w-9" />
      </button>

      <img
        src={images[index]}
        alt={`Фото ${index + 1}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[86vh] max-w-[88vw] object-contain animate-fade-up"
      />

      <button
        onClick={(e) => { e.stopPropagation(); next() }}
        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer p-3 text-white/50 transition-colors hover:text-white sm:right-6"
        aria-label="Следующее фото"
      >
        <ChevronRight className="h-9 w-9" />
      </button>

      <p className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[12px] uppercase tracking-[0.24em]" style={{ color: '#C9A84C' }}>
        {index + 1} / {images.length}
      </p>
    </div>
  )
}
