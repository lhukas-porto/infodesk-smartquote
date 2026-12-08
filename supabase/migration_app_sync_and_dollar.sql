-- ==============================================================================
-- INFODESK SMARTQUOTE — SINCRONIZAÇÃO GLOBAL EM BANCO + COLUNAS DE DÓLAR (US$)
-- 100% Idempotente: seguro para executar no SQL Editor do Supabase.
-- ==============================================================================

-- 1. Colunas nativas de origem em Dólar (US$) e % de acréscimo + cotação diária do dólar
ALTER TABLE IF EXISTS public.products
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;

ALTER TABLE IF EXISTS public.quote_items
  ADD COLUMN IF NOT EXISTS dollar_price NUMERIC,
  ADD COLUMN IF NOT EXISTS dollar_surcharge_percent NUMERIC;

ALTER TABLE IF EXISTS public.company_settings
  ADD COLUMN IF NOT EXISTS daily_dollar_rate NUMERIC DEFAULT 5.60;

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

-- 3. Índices de performance para evitar statement timeout (57014) ao carregar centenas de propostas e itens
CREATE INDEX IF NOT EXISTS idx_quote_items_quote_id ON public.quote_items(quote_id);
CREATE INDEX IF NOT EXISTS idx_quotes_updated_at ON public.quotes(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_created_at ON public.quotes(created_at DESC);

-- 4. Habilitar Supabase Realtime nas tabelas principais para sincronização automática entre dispositivos
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['quotes', 'quote_items', 'products', 'company_settings', 'client_companies', 'procurement_items', 'app_sync_state']
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE IF EXISTS public.%I REPLICA IDENTITY FULL', tbl);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;
