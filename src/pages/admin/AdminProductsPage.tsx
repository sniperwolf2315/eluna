import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice } from '@/lib/format'
import {
  createProduct,
  deleteProduct,
  fetchAdminProducts,
  fetchCategories,
  uploadProductImage,
} from '@/lib/admin'
import { getPrimaryImage } from '@/lib/products'
import type { Product } from '@/types/database'

export function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('0')
  const [categoryId, setCategoryId] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function load() {
    Promise.all([fetchAdminProducts(), fetchCategories()])
      .then(([prods, cats]) => {
        setProducts(prods)
        setCategories(cats)
        if (cats[0]) setCategoryId(cats[0].id)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const product = await createProduct({
        name,
        description,
        price: Number(price),
        stock: Number(stock),
        categoryId: categoryId || null,
        isActive: true,
      })
      if (imageFile) {
        await uploadProductImage(product.id, imageFile)
      }
      setShowForm(false)
      setName('')
      setDescription('')
      setPrice('')
      setStock('0')
      setImageFile(null)
      load()
    } catch {
      alert('Error al crear producto. ¿Creaste el bucket product-images en Supabase?')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este producto?')) return
    try {
      await deleteProduct(id)
      setProducts((p) => p.filter((x) => x.id !== id))
    } catch {
      alert('No se pudo eliminar.')
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Productos</h1>
        <button type="button" className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Cancelar' : '+ Nuevo producto'}
        </button>
      </div>

      {showForm && (
        <form className="form admin-form" onSubmit={handleCreate}>
          <label>
            Nombre *
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Descripción
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="form-row">
            <label>
              Precio (COP) *
              <input type="number" required min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <label>
              Stock *
              <input type="number" required min={0} value={stock} onChange={(e) => setStock(e.target.value)} />
            </label>
          </div>
          <label>
            Categoría
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Imagen
            <input type="file" accept="image/*" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Guardando…' : 'Crear producto'}
          </button>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Precio</th>
              <th>Stock</th>
              <th>Activo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const img = getPrimaryImage(p)
              return (
                <tr key={p.id}>
                  <td>
                    <div className="table-product">
                      {img ? <img src={img} alt="" width={40} height={40} /> : null}
                      <span>{p.name}</span>
                    </div>
                  </td>
                  <td>{formatPrice(p.price)}</td>
                  <td>{p.stock}</td>
                  <td>{p.is_active ? 'Sí' : 'No'}</td>
                  <td>
                    <button type="button" className="btn btn-ghost" onClick={() => handleDelete(p.id)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
