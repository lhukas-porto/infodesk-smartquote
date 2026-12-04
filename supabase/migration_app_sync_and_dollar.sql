-- ==============================================================================
-- INFODESK SMARTQUOTE — SINCRONIZAÇÃO GLOBAL EM BANCO + COLUNAS DE DÓLAR (US$)
-- 100% Idempotente: seguro para executar no SQL Editor do Supabase.
-- ==============================================================================

-- 1. Colunas nativas de origem em Dólar (US$) e % de acréscimo
ALTER TABLE IF EXISTS public.products
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;

ALTER TABLE IF EXISTS public.quote_items
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;

-- 2. Tabela de estado sincronizado em nuvem para funcionalidades operacionais
-- (divisões/splits de compra, kits comerciais, prefixos de empresas, análises manuais,
--  metadados de dólar e registros complementares de compras)
CREATE TABLE IF NOT EXISTS public.app_sync_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated full access app_sync_state" ON public.app_sync_state;
CREATE POLICY "Allow authenticated full access app_sync_state"
  ON public.app_sync_state
  FOR ALL
  USING (auth.role() = 'authenticated' OR auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');
