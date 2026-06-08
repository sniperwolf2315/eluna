import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { validateCartAgainstCatalog } from '@/lib/cartValidation'
import { lineTotalCop } from '@/lib/format'
import { buildCartLineId, type CartItem } from '@/types/database'

const STORAGE_KEY = 'eluna-cart'

interface CartContextValue {
  items: CartItem[]
  itemCount: number
  subtotal: number
  addItem: (item: Omit<CartItem, 'quantity' | 'lineId'>, quantity?: number) => void
  removeItem: (lineId: string) => void
  updateQuantity: (lineId: string, quantity: number) => void
  replaceItems: (items: CartItem[]) => void
  clearCart: () => void
  cartNotice: string | null
  clearCartNotice: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

function normalizeCartItem(raw: CartItem): CartItem {
  const variantId = raw.variantId ?? null
  const lineId = raw.lineId ?? buildCartLineId(raw.productId, variantId)
  return {
    ...raw,
    lineId,
    variantId,
    colorLabel: raw.colorLabel ?? null,
    dispatchMode: raw.dispatchMode ?? 'store',
  }
}

function loadCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as CartItem[]) : []
    return parsed.map(normalizeCartItem)
  } catch {
    return []
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadCart)
  const [cartNotice, setCartNotice] = useState<string | null>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }, [items])

  useEffect(() => {
    if (items.length === 0) return
    let cancelled = false
    validateCartAgainstCatalog(items)
      .then(({ valid, removedNames }) => {
        if (cancelled) return
        if (removedNames.length === 0) return
        setItems(valid)
        setCartNotice(
          `Se quitaron del carrito productos que ya no existen (IDs antiguos tras cambios en la tienda): ${removedNames.join(', ')}.`
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const addItem = useCallback(
    (item: Omit<CartItem, 'quantity' | 'lineId'>, quantity = 1) => {
      const lineId = buildCartLineId(item.productId, item.variantId ?? null)
      setItems((prev) => {
        const existing = prev.find((i) => i.lineId === lineId)
        if (existing) {
          const nextQty = Math.min(existing.quantity + quantity, item.stock)
          return prev.map((i) =>
            i.lineId === lineId ? { ...i, quantity: nextQty } : i
          )
        }
        return [
          ...prev,
          {
            ...item,
            lineId,
            quantity: Math.min(quantity, item.stock),
          },
        ]
      })
    },
    []
  )

  const removeItem = useCallback((lineId: string) => {
    setItems((prev) => prev.filter((i) => i.lineId !== lineId))
  }, [])

  const updateQuantity = useCallback((lineId: string, quantity: number) => {
    setItems((prev) =>
      prev
        .map((i) => {
          if (i.lineId !== lineId) return i
          if (quantity <= 0) return null
          return { ...i, quantity: Math.min(quantity, i.stock) }
        })
        .filter((i): i is CartItem => i !== null)
    )
  }, [])

  const replaceItems = useCallback((next: CartItem[]) => setItems(next), [])

  const clearCart = useCallback(() => setItems([]), [])

  const clearCartNotice = useCallback(() => setCartNotice(null), [])

  const itemCount = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  )

  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + lineTotalCop(i.price, i.quantity), 0),
    [items]
  )

  const value = useMemo(
    () => ({
      items,
      itemCount,
      subtotal,
      addItem,
      removeItem,
      updateQuantity,
      replaceItems,
      clearCart,
      cartNotice,
      clearCartNotice,
    }),
    [
      items,
      itemCount,
      subtotal,
      addItem,
      removeItem,
      updateQuantity,
      replaceItems,
      clearCart,
      cartNotice,
      clearCartNotice,
    ]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart debe usarse dentro de CartProvider')
  return ctx
}
