-- Adiciona colunas de origem em Dólar (US$) e % de acréscimo em products e quote_items
ALTER TABLE IF EXISTS public.products
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;

ALTER TABLE IF EXISTS public.quote_items
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;
