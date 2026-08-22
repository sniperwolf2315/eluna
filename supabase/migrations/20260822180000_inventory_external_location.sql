-- Ubicación "external" para entradas/salidas que no son traslado tienda↔vendedor.
-- Debe aplicarse y commitearse antes de usarla en funciones (enum PG).
-- npx supabase db query --linked --file supabase/migrations/20260822180000_inventory_external_location.sql

alter type public.inventory_location add value if not exists 'external';
