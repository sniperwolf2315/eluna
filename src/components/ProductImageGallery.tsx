import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProductImage } from '@/types/database'

interface ProductImageGalleryProps {
  images: ProductImage[]
  productName: string
}

export function ProductImageGallery({ images, productName }: ProductImageGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const touchStartX = useRef(0)

  const count = images.length
  const active = images[activeIndex]

  const goTo = useCallback(
    (index: number) => {
      if (count === 0) return
      setActiveIndex((index + count) % count)
    },
    [count]
  )

  const goPrev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo])
  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo])

  useEffect(() => {
    setActiveIndex(0)
  }, [images])

  useEffect(() => {
    if (activeIndex >= count && count > 0) setActiveIndex(0)
  }, [activeIndex, count])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (count <= 1) return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count, goPrev, goNext])

  if (count === 0) {
    return <div className="product-gallery product-gallery--empty">Sin imagen</div>
  }

  if (count === 1) {
    return (
      <div className="product-gallery product-gallery--single">
        <img src={active.url} alt={active.alt_text ?? productName} />
      </div>
    )
  }

  return (
    <div className="product-gallery" aria-label={`Galería de ${productName}`}>
      <div
        className="product-gallery-stage"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? 0
        }}
        onTouchEnd={(e) => {
          const endX = e.changedTouches[0]?.clientX ?? touchStartX.current
          const delta = endX - touchStartX.current
          if (Math.abs(delta) < 48) return
          if (delta < 0) goNext()
          else goPrev()
        }}
      >
        {images.map((img, i) => (
          <img
            key={img.id}
            src={img.url}
            alt={img.alt_text ?? `${productName} — foto ${i + 1}`}
            className={i === activeIndex ? 'is-active' : ''}
            loading={i === 0 ? 'eager' : 'lazy'}
          />
        ))}

        <button
          type="button"
          className="product-gallery-arrow product-gallery-arrow--prev"
          onClick={goPrev}
          aria-label="Imagen anterior"
        >
          ‹
        </button>
        <button
          type="button"
          className="product-gallery-arrow product-gallery-arrow--next"
          onClick={goNext}
          aria-label="Imagen siguiente"
        >
          ›
        </button>

        <span className="product-gallery-counter" aria-live="polite">
          {activeIndex + 1} / {count}
        </span>
      </div>

      <div className="product-gallery-dots" role="tablist" aria-label="Seleccionar imagen">
        {images.map((img, i) => (
          <button
            key={img.id}
            type="button"
            role="tab"
            aria-selected={i === activeIndex}
            aria-label={`Imagen ${i + 1}`}
            className={i === activeIndex ? 'is-active' : ''}
            onClick={() => goTo(i)}
          />
        ))}
      </div>

      <div className="product-gallery-thumbs" role="tablist" aria-label="Miniaturas">
        {images.map((img, i) => (
          <button
            key={img.id}
            type="button"
            role="tab"
            aria-selected={i === activeIndex}
            className={`product-gallery-thumb${i === activeIndex ? ' is-active' : ''}`}
            onClick={() => goTo(i)}
          >
            <img src={img.url} alt="" />
          </button>
        ))}
      </div>
    </div>
  )
}
