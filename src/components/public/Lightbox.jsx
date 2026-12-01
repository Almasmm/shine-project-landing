import ResponsiveImage from './ResponsiveImage'
import { useEffect, useRef } from 'react'
import { X, ChevronLeft, ChevronRight } from 'lucide-react'

export default function Lightbox({ images, captions, index, onClose, onIndex }) {
  const dialogRef = useRef(null)
  const caption = captions?.[index]
  const hasMultiplePhotos = images.length > 1
  const prev = () => onIndex((index - 1 + images.length) % images.length)
  const next = () => onIndex((index + 1) % images.length)

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label="Фотографии ресторана"
      className="photo-viewer bg-charcoal text-ivory"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (!hasMultiplePhotos || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
        event.preventDefault()
        if (event.key === 'ArrowLeft') prev()
        else next()
      }}
    >
      <button
        type="button"
        onClick={onClose}
        className="photo-viewer-control justify-self-end"
        aria-label="Закрыть"
      >
        <X aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </button>

      <div
        className="photo-viewer-stage"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <figure className="photo-viewer-figure">
          <ResponsiveImage
            key={images[index]}
            src={images[index]}
            alt={caption || `Фото ${index + 1}`}
            sizes="(min-width: 1200px) 1100px, 90vw"
            priority
            frameClassName="photo-viewer-image-frame"
            className="photo-viewer-image"
          />
          {caption && (
            <figcaption className="mt-3 shrink-0 text-center font-serif text-[clamp(1.25rem,4vw,2rem)] italic leading-tight">
              {caption}
            </figcaption>
          )}
        </figure>
      </div>

      <div className="photo-viewer-footer">
        {hasMultiplePhotos && (
          <button type="button" onClick={prev} className="photo-viewer-control justify-self-start" aria-label="Предыдущее фото">
            <ChevronLeft aria-hidden="true" className="size-6" strokeWidth={1.5} />
          </button>
        )}
        <div className="col-start-2 text-center" aria-live="polite">
          <p className="text-xs tabular-nums text-gold-light">
            {caption && <span className="sr-only">{caption}. </span>}
            Фото {index + 1} из {images.length}
          </p>
        </div>
        {hasMultiplePhotos && (
          <button type="button" onClick={next} className="photo-viewer-control justify-self-end" aria-label="Следующее фото">
            <ChevronRight aria-hidden="true" className="size-6" strokeWidth={1.5} />
          </button>
        )}
      </div>
    </dialog>
  )
}
