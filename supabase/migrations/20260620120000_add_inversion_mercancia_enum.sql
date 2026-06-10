-- Tipo de gasto: inversión del propietario en mercancía (debe aplicarse antes de usarlo en reportes)
alter type public.expense_type add value if not exists 'inversion_mercancia';
