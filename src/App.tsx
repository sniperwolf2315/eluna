import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { CartProvider } from '@/context/CartContext'
import { Layout } from '@/components/Layout'
import { AdminLayout } from '@/components/AdminLayout'
import { HomePage } from '@/pages/HomePage'
import { ProductsPage } from '@/pages/ProductsPage'
import { ProductDetailPage } from '@/pages/ProductDetailPage'
import { CartPage } from '@/pages/CartPage'
import { CheckoutPage } from '@/pages/CheckoutPage'
import { OrderPage } from '@/pages/OrderPage'
import { OrderPaymentPage } from '@/pages/OrderPaymentPage'
import { AdminHomeRedirect } from '@/components/AdminHomeRedirect'
import { RequireAdmin } from '@/components/RequireAdmin'
import { AdminLoginPage } from '@/pages/admin/AdminLoginPage'
import { AdminOrdersPage } from '@/pages/admin/AdminOrdersPage'
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage'
import { AdminProductsPage } from '@/pages/admin/AdminProductsPage'
import { AdminCategoriesPage } from '@/pages/admin/AdminCategoriesPage'
import { AdminSuppliersPage } from '@/pages/admin/AdminSuppliersPage'
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage'
import { AdminVendorPanelPage } from '@/pages/admin/AdminVendorPanelPage'
import { VendorInventoryPage } from '@/pages/admin/VendorInventoryPage'
import { VendorCatalogPage } from '@/pages/admin/VendorCatalogPage'
import { AdminAccountingPage } from '@/pages/admin/AdminAccountingPage'
import { AdminPhysicalSalesPage } from '@/pages/admin/AdminPhysicalSalesPage'
import { VendorSalesPage } from '@/pages/admin/VendorSalesPage'
import { VendorWalletPage } from '@/pages/admin/VendorWalletPage'
import { AdminInventoryControlPage } from '@/pages/admin/AdminInventoryControlPage'
import { VendorMovementsPage } from '@/pages/admin/VendorMovementsPage'
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage'

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="productos" element={<ProductsPage />} />
              <Route path="productos/:slug" element={<ProductDetailPage />} />
              <Route path="carrito" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="pedido/:id/pagar" element={<OrderPaymentPage />} />
              <Route path="pedido/:id" element={<OrderPage />} />
            </Route>

            <Route path="admin/login" element={<AdminLoginPage />} />

            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<AdminHomeRedirect />} />
              <Route
                path="dashboard"
                element={
                  <RequireAdmin>
                    <AdminDashboardPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="pedidos"
                element={
                  <RequireAdmin>
                    <AdminOrdersPage />
                  </RequireAdmin>
                }
              />
              <Route path="catalogo" element={<VendorCatalogPage />} />
              <Route path="inventario" element={<VendorInventoryPage />} />
              <Route path="mi-cartera" element={<VendorWalletPage />} />
              <Route path="apartados" element={<VendorSalesPage />} />
              <Route path="movimientos" element={<VendorMovementsPage />} />
              <Route
                path="control-inventario"
                element={
                  <RequireAdmin>
                    <AdminInventoryControlPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="vendedores"
                element={
                  <RequireAdmin>
                    <AdminVendorPanelPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="ventas-fisicas"
                element={
                  <RequireAdmin>
                    <AdminPhysicalSalesPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="contabilidad"
                element={
                  <RequireAdmin>
                    <AdminAccountingPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="productos"
                element={
                  <RequireAdmin>
                    <AdminProductsPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="categorias"
                element={
                  <RequireAdmin>
                    <AdminCategoriesPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="proveedores"
                element={
                  <RequireAdmin>
                    <AdminSuppliersPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="usuarios"
                element={
                  <RequireAdmin>
                    <AdminUsersPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="configuracion"
                element={
                  <RequireAdmin>
                    <AdminSettingsPage />
                  </RequireAdmin>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  )
}
