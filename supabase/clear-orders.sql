-- =============================================================================
-- ELUNA — Borrar SOLO pedidos de prueba
-- =============================================================================
-- Conserva: admin, perfiles, categorías, productos, proveedores, Storage.
-- Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

-- Ver cuántos hay antes (opcional)
select count(*) as pedidos, (select count(*) from public.order_items) as lineas
from public.orders;

-- Borrar ítems y pedidos (orden por FK)
delete from public.order_items;
delete from public.orders;

-- Confirmar
select count(*) as pedidos_restantes from public.orders;
