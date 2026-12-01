import { useEffect, useRef, useState } from 'react'

const standardWidths = [400, 640, 960, 1280, 1600]

export default function ResponsiveImage({
  src, alt = '', sizes = '100vw', widths = standardWidths,
  priority = false, frameClassName = '', className = '', onError, ...props
}) {
  const frame = useRef(null)
  const [visible, setVisible] = useState(false)
  const ready = priority || visible

  useEffect(() => {
    if (ready) return
    if (!('IntersectionObserver' in window)) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      setVisible(true)
    })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [ready])

  const cdn = src.startsWith('https://images.unsplash.com/')
  const base = cdn ? new URL(src) : null
  const variant = (width, format) => {
    base.searchParams.delete('auto')
    base.searchParams.set('w', width)
    base.searchParams.set('fm', format)
    base.searchParams.set('q', format === 'avif' ? '58' : '74')
    return base.href
  }
  const srcSet = (format) => widths.map((width) => `${variant(width, format)} ${width}w`).join(', ')

  return (
    <picture ref={frame} className={`image-frame ${frameClassName}`}>
      {ready && cdn && <source type="image/avif" srcSet={srcSet('avif')} sizes={sizes} />}
      {ready && cdn && <source type="image/webp" srcSet={srcSet('webp')} sizes={sizes} />}
      <img
        src={ready ? (cdn ? variant(widths[Math.floor(widths.length / 2)], 'jpg') : src) : undefined}
        data-image-state={ready ? undefined : 'pending'}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding={priority ? undefined : 'async'}
        className={className}
        onError={(event) => {
          event.currentTarget.dataset.imageState = 'error'
          onError?.(event)
        }}
        {...props}
      />
    </picture>
  )
}
