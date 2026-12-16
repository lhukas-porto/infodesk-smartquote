-- ==============================================================================
-- INFODESK SMARTQUOTE — SCHEMA SQL COMPLETO PARA SUPABASE
-- Execute este script no SQL Editor do Supabase (Dashboard -> SQL Editor -> New query)
-- ==============================================================================

-- 1. Habilitar extensões necessárias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 2. TABELA: company_settings (Configurações Gerais & Fiscais da Infodesk)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS company_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL DEFAULT 'Lucas Porto da Fonseca-ME',
  trade_name TEXT NOT NULL DEFAULT 'Infodesk — Informática & Tecnologia',
  cnpj TEXT NOT NULL DEFAULT '15.266.716/0001-02',
  state_registration TEXT NOT NULL DEFAULT '07.602.330/001-92',
  address TEXT NOT NULL DEFAULT 'CLSW 304 Bloco A Sala 108 – Sudoeste',
  city_state TEXT NOT NULL DEFAULT 'Brasília – DF',
  phone TEXT NOT NULL DEFAULT '(61) 3033-5373',
  whatsapp TEXT NOT NULL DEFAULT '(61) 9 9627-2630',
  email TEXT NOT NULL DEFAULT 'lucas@infodesk.net.br',
  representative_name TEXT NOT NULL DEFAULT 'Lucas Porto',
  default_validity_days TEXT NOT NULL DEFAULT '03 (três) dias ou enquanto durar o estoque.',
  default_payment_terms TEXT NOT NULL DEFAULT 'Faturado.',
  default_delivery_days TEXT NOT NULL DEFAULT 'em até 10 (dez) dias úteis após autorização de fornecimento.',
  default_warranty_terms TEXT NOT NULL DEFAULT '06 (seis) meses contra eventuais problemas de fabricação. Garantia balcão. Exceto para Monitor/Impressora/Nobreak (garantia 1 ano na rede autorizada).',
  default_opening_text TEXT NOT NULL DEFAULT 'Em atenção ao que foi solicitado por Vossa Senhoria, enviamos proposta para Orçamento diversos, conforme especificações e condições a seguir.',
  default_markup_percent NUMERIC(6,2) NOT NULL DEFAULT 35.00,
  default_tax_percent NUMERIC(6,2) NOT NULL DEFAULT 6.00,
  default_shipping_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  daily_dollar_rate NUMERIC(8,4) NOT NULL DEFAULT 5.6000,
  google_workspace_connected BOOLEAN NOT NULL DEFAULT true,
  google_account_email TEXT DEFAULT 'lucas@infodesk.net.br',
  registered_categories TEXT[] DEFAULT ARRAY[]::TEXT[],
  registered_units TEXT[] DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migração retroativa idempotente para Categorias, Unidades e Dólar do Dia:
ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS registered_categories TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS registered_units TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS daily_dollar_rate NUMERIC(8,4) DEFAULT 5.6000;


-- ==============================================================================
-- 3. TABELA: client_companies (Empresas Clientes & Cidades de Destino de Frete)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS client_companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  prefix TEXT DEFAULT 'À',
  default_delivery_location TEXT DEFAULT 'Brasília',
  locations TEXT[] NOT NULL DEFAULT ARRAY['Brasília'],
  last_used TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migração retroativa idempotente:
ALTER TABLE client_companies ADD COLUMN IF NOT EXISTS prefix TEXT DEFAULT 'À';

-- ==============================================================================
-- 4. TABELA: client_contacts (Compradores e Contatos das Empresas)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS client_contacts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES client_companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT DEFAULT 'Sr.',
  email TEXT,
  phone TEXT,
  location TEXT,
  last_used TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Remoção retroativa do campo role / cargo:
ALTER TABLE client_contacts DROP COLUMN IF EXISTS role;

-- ==============================================================================
-- 5. TABELA: products (Catálogo de Produtos com Part Number e NCM)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  part_number TEXT,
  ncm TEXT,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT DEFAULT 'Informática & Tecnologia',
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  unit TEXT NOT NULL DEFAULT 'Un.',
  supplier TEXT,
  stock INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Garantir constraint UNIQUE no campo sku caso a tabela já existisse sem ela
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_sku_key'
  ) THEN
    ALTER TABLE products ADD CONSTRAINT products_sku_key UNIQUE (sku);
  END IF;
EXCEPTION
  WHEN others THEN NULL;
END $$;

-- ==============================================================================
-- 6. TABELA: quotes (Propostas Comerciais / Orçamentos)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  client_company TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  client_email TEXT NOT NULL,
  client_phone TEXT,
  subject TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Brasília',
  date TEXT NOT NULL,
  validity_days TEXT NOT NULL,
  payment_terms TEXT NOT NULL,
  delivery_days TEXT NOT NULL,
  warranty_terms TEXT NOT NULL,
  delivery_location TEXT DEFAULT 'Brasília',
  shipping_terms TEXT,
  opening_text TEXT NOT NULL,
  show_product_images BOOLEAN NOT NULL DEFAULT false,
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_shipping NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_taxes NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_profit NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  average_margin NUMERIC(6,2) NOT NULL DEFAULT 35.00,
  global_markup_percent NUMERIC(6,2) DEFAULT 35.00,
  global_tax_percent NUMERIC(6,2) NOT NULL DEFAULT 6.00,
  global_shipping NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'draft',
  recipient_emails TEXT[] DEFAULT ARRAY[]::TEXT[],
  cc_emails TEXT[] DEFAULT ARRAY[]::TEXT[],
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE quotes ADD COLUMN IF NOT EXISTS recipient_emails TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS cc_emails TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS global_markup_percent NUMERIC(6,2) DEFAULT 35.00;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS client_order_number TEXT;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS approved_total_amount NUMERIC(12,2);

-- ==============================================================================
-- 7. TABELA: quote_items (Itens da Proposta com Imagem Proporcional 4cm)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS quote_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  item_number INTEGER NOT NULL,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  raw_search_query TEXT,
  part_number TEXT,
  ncm TEXT,
  image_url TEXT,
  show_image BOOLEAN NOT NULL DEFAULT false,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'Un.',
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  shipping_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  tax_percent NUMERIC(6,2) NOT NULL DEFAULT 6.00,
  markup_percent NUMERIC(6,2) NOT NULL DEFAULT 35.00,
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  supplier TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migração retroativa idempotente para fornecedor do item e compras reais:
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS supplier TEXT;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS approved BOOLEAN DEFAULT false;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS approved_quantity INTEGER;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS purchase_status TEXT DEFAULT 'pending';
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS actual_cost_price NUMERIC(12,2);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS actual_unit_cost_price NUMERIC(12,2);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS actual_purchase_url TEXT;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS actual_shipping_cost NUMERIC(10,2) DEFAULT 0.00;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS shipping_pending BOOLEAN DEFAULT false;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS purchased_at TEXT;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS purchase_notes TEXT;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS actual_tax_percent NUMERIC(6,2);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS client_order_number TEXT;

-- ==============================================================================
-- 8. TABELA: incoming_emails (E-mails e Cotações Capturadas)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS incoming_emails (
  id TEXT PRIMARY KEY,
  thread_id TEXT,
  sender_name TEXT NOT NULL,
  sender_company TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  sender_phone TEXT,
  subject TEXT NOT NULL,
  date TEXT NOT NULL,
  snippet TEXT,
  body TEXT,
  body_html TEXT,
  delivery_location TEXT,
  unread BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'new',
  suggested_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 9. ÍNDICES DE ALTA PERFORMANCE
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_client_companies_name ON client_companies(name);
CREATE INDEX IF NOT EXISTS idx_client_contacts_company_id ON client_contacts(company_id);
CREATE INDEX IF NOT EXISTS idx_client_contacts_email ON client_contacts(email);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_products_part_number ON products(part_number);
CREATE INDEX IF NOT EXISTS idx_quotes_code ON quotes(code);
CREATE INDEX IF NOT EXISTS idx_quotes_client_company ON quotes(client_company);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_quote_items_quote_id ON quote_items(quote_id);
CREATE INDEX IF NOT EXISTS idx_incoming_emails_status ON incoming_emails(status);

-- ==============================================================================
-- 10. TRIGGER PARA AUTO-ATUALIZAÇÃO DO CAMPO updated_at
-- ==============================================================================
CREATE OR REPLACE FUNCTION trigger_set_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_timestamp_company_settings ON company_settings;
CREATE TRIGGER set_timestamp_company_settings
BEFORE UPDATE ON company_settings
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_client_companies ON client_companies;
CREATE TRIGGER set_timestamp_client_companies
BEFORE UPDATE ON client_companies
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_client_contacts ON client_contacts;
CREATE TRIGGER set_timestamp_client_contacts
BEFORE UPDATE ON client_contacts
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_products ON products;
CREATE TRIGGER set_timestamp_products
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_quotes ON quotes;
CREATE TRIGGER set_timestamp_quotes
BEFORE UPDATE ON quotes
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

-- ==============================================================================
-- 11. ROW LEVEL SECURITY (RLS) & POLÍTICAS DE ACESSO
-- Permite leitura e escrita pelo frontend web (anon e authenticated)
-- ==============================================================================
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE incoming_emails ENABLE ROW LEVEL SECURITY;

-- Políticas protegidas: Leitura, Inserção e Atualização permitidas para o app
-- Deleções diretas irrestritas são bloqueadas para evitar perda acidental ou vandalismo anônimo

-- company_settings: Leitura e atualização permitidas, deleção bloqueada
DROP POLICY IF EXISTS "Allow public access to company_settings" ON company_settings;
DROP POLICY IF EXISTS "Allow select company_settings" ON company_settings;
DROP POLICY IF EXISTS "Allow update company_settings" ON company_settings;
CREATE POLICY "Allow select company_settings" ON company_settings FOR SELECT USING (true);
CREATE POLICY "Allow update company_settings" ON company_settings FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow insert company_settings" ON company_settings FOR INSERT WITH CHECK (true);

-- client_companies: Leitura, inserção e atualização permitidas
DROP POLICY IF EXISTS "Allow public access to client_companies" ON client_companies;
DROP POLICY IF EXISTS "Allow select client_companies" ON client_companies;
DROP POLICY IF EXISTS "Allow insert client_companies" ON client_companies;
DROP POLICY IF EXISTS "Allow update client_companies" ON client_companies;
DROP POLICY IF EXISTS "Allow delete client_companies" ON client_companies;
CREATE POLICY "Allow select client_companies" ON client_companies FOR SELECT USING (true);
CREATE POLICY "Allow insert client_companies" ON client_companies FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow update client_companies" ON client_companies FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow delete client_companies" ON client_companies FOR DELETE USING (true);

-- client_contacts:
DROP POLICY IF EXISTS "Allow public access to client_contacts" ON client_contacts;
DROP POLICY IF EXISTS "Allow manage client_contacts" ON client_contacts;
CREATE POLICY "Allow manage client_contacts" ON client_contacts FOR ALL USING (true) WITH CHECK (true);

-- products:
DROP POLICY IF EXISTS "Allow public access to products" ON products;
DROP POLICY IF EXISTS "Allow manage products" ON products;
CREATE POLICY "Allow manage products" ON products FOR ALL USING (true) WITH CHECK (true);

-- quotes e quote_items: Leitura, inserção e atualização
DROP POLICY IF EXISTS "Allow public access to quotes" ON quotes;
DROP POLICY IF EXISTS "Allow manage quotes" ON quotes;
CREATE POLICY "Allow manage quotes" ON quotes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public access to quote_items" ON quote_items;
DROP POLICY IF EXISTS "Allow manage quote_items" ON quote_items;
CREATE POLICY "Allow manage quote_items" ON quote_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public access to incoming_emails" ON incoming_emails;
DROP POLICY IF EXISTS "Allow manage incoming_emails" ON incoming_emails;
CREATE POLICY "Allow manage incoming_emails" ON incoming_emails FOR ALL USING (true) WITH CHECK (true);

-- ==============================================================================
-- 12. DADOS INICIAIS (SEED DATA REALISTA)
-- ==============================================================================

-- 12.1 Dados Fiscais da Infodesk
INSERT INTO company_settings (
  company_name, trade_name, cnpj, state_registration, address, city_state,
  phone, whatsapp, email, representative_name, default_markup_percent, default_tax_percent, default_shipping_cost
) VALUES (
  'Lucas Porto da Fonseca-ME',
  'Infodesk — Informática & Tecnologia',
  '15.266.716/0001-02',
  '07.602.330/001-92',
  'CLSW 304 Bloco A Sala 108 – Sudoeste',
  'Brasília – DF',
  '(61) 3033-5373',
  '(61) 9 9627-2630',
  'lucas@infodesk.net.br',
  'Lucas Porto',
  35.00,
  6.00,
  0.00
) ON CONFLICT DO NOTHING;

-- 12.2 Empresas com Cidades de Destino de Frete
INSERT INTO client_companies (id, name, default_delivery_location, locations) VALUES
('comp-ubec', 'Universidade Brasileira de Educação Católica - UBEC', 'Brasília', ARRAY['Brasília', 'Coronel Fabriciano', 'Joinville', 'Itabira']),
('comp-pauloctavio', 'Casa Shopping Paulo Octávio', 'Brasília', ARRAY['Brasília', 'Taguatinga', 'Águas Claras']),
('comp-cnc', 'CNC — Confederação Nacional do Comércio', 'Brasília', ARRAY['Brasília', 'Rio de Janeiro', 'São Paulo']),
('comp-inframerica', 'Inframerica Concessionária do Aeroporto de Brasília', 'Brasília', ARRAY['Brasília', 'Natal']),
('comp-terraco', 'Condomínio Shopping Terraço', 'Brasília', ARRAY['Brasília'])
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  default_delivery_location = EXCLUDED.default_delivery_location,
  locations = EXCLUDED.locations;

-- 12.3 Compradores Vinculados
INSERT INTO client_contacts (id, company_id, name, title, email, phone, location) VALUES
('cont-alex-ubec', 'comp-ubec', 'Alex Pereira da Silva Vasconcellos', 'Sr.', 'alex.vasconcellos@ubec.edu.br', '(61) 3403-2944', 'Brasília'),
('cont-rafael-ubec', 'comp-ubec', 'Rafael Costa', 'Sr.', 'rafael.costa@ubec.edu.br', '(61) 3403-2900', 'Coronel Fabriciano'),
('cont-marcelo-pauloctavio', 'comp-pauloctavio', 'Marcelo Mattos', 'Sr.', 'marcelo.mattos@casashoppingpauloctavio.com', '(61) 3218-4000', 'Brasília'),
('cont-alexandra-cnc', 'comp-cnc', 'Alexandra Oliveira', 'Srta.', 'alexandraoliveira@cnc.org.br', '(61) 3033-0000', 'Brasília'),
('cont-paulo-infra', 'comp-inframerica', 'Paulo Silva', 'Sr.', 'compras@inframerica.aero', '(61) 3364-9000', 'Brasília'),
('cont-mariana-infra', 'comp-inframerica', 'Mariana Duarte', 'Srta.', 'mariana.duarte@inframerica.aero', '(61) 3364-9015', 'Brasília'),
('cont-compras-terraco', 'comp-terraco', 'Equipe de Suprimentos', 'Sr.', 'suprimentos@terraco.com.br', '(61) 3403-2944', 'Brasília')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  location = EXCLUDED.location;

-- 12.4 Produtos Iniciais no Catálogo
INSERT INTO products (sku, part_number, ncm, name, description, category, cost_price, unit, supplier, stock) VALUES
('DEL-MON-27', 'S2722QC', '85285200', 'Monitor Dell 27 4K UHD S2722QC', 'Monitor Dell 27 Polegadas 4K UHD IPS, USB-C 65W, Ajuste de Altura, HDMI, 99% sRGB', 'Monitores', 1850.00, 'Un.', 'Dell Brasil Comercial', 8),
('FUR-CAB-CAT6', '23400108', '85444900', 'Cabo de Rede Furukawa Cat6 Gigalan 100% Cobre', 'Cabo de Rede Furukawa SohoPlus Cat6 U/UTP 4 Pares 23AWG Azul (Caixa 305 metros)', 'Redes & Conectividade', 590.00, 'Cx.', 'Furukawa Electric', 10),
('APC-NOB-1500', 'BR1500M2-BR', '85044040', 'Nobreak Senoidal APC Back-UPS Pro 1500VA', 'Nobreak APC 1500VA / 900W Bivolt Automático, 8 Tomadas, Display LCD, Conexão USB', 'Energia & Nobreaks', 920.00, 'Un.', 'Schneider Electric', 5),
('KNG-SSD-1TB', 'SKC3000S/1024G', '84717040', 'SSD Kingston KC3000 1TB M.2 NVMe', 'SSD Kingston KC3000 PCIe 4.0 NVMe M.2 2280 Leitura 7000MB/s Gravação 6000MB/s', 'Armazenamento', 410.00, 'Un.', 'Kingston Tech BR', 24),
('CIS-SW-24P', 'CBS250-24P-4G', '85176239', 'Switch Cisco Business 24 Portas Gigabit PoE+ CBS250', 'Switch Gerenciável Cisco CBS250-24P-4G 24 Portas Gigabit PoE+ 195W + 4 Portas SFP Gigabit', 'Redes & Conectividade', 2450.00, 'Un.', 'Cisco Distribuição', 3)
ON CONFLICT DO NOTHING;

-- ==============================================================================
-- 13. FUNÇÃO RPC ATÔMICA: save_quote_atomic
-- Salva a proposta comercial e seus itens em uma transação única (BEGIN ... COMMIT)
-- Eliminando o risco de perda de itens caso o insert falhe após o delete
-- ==============================================================================
CREATE OR REPLACE FUNCTION save_quote_atomic(
  p_quote JSONB,
  p_items JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_quote_id UUID;
  v_code TEXT;
BEGIN
  v_code := p_quote->>'code';
  
  -- 1. Upsert da Cotação Principal
  INSERT INTO quotes (
    code,
    client_company,
    contact_person,
    client_email,
    client_phone,
    subject,
    city,
    date,
    validity_days,
    payment_terms,
    delivery_days,
    warranty_terms,
    delivery_location,
    shipping_terms,
    opening_text,
    show_product_images,
    total_cost,
    total_shipping,
    total_taxes,
    total_profit,
    total_amount,
    average_margin,
    global_markup_percent,
    global_tax_percent,
    global_shipping,
    status,
    recipient_emails,
    cc_emails,
    sent_at,
    client_order_number,
    approved_at,
    approved_total_amount,
    updated_at
  ) VALUES (
    v_code,
    p_quote->>'client_company',
    p_quote->>'contact_person',
    p_quote->>'client_email',
    p_quote->>'client_phone',
    p_quote->>'subject',
    COALESCE(p_quote->>'city', 'Brasília'),
    p_quote->>'date',
    p_quote->>'validity_days',
    p_quote->>'payment_terms',
    p_quote->>'delivery_days',
    p_quote->>'warranty_terms',
    p_quote->>'delivery_location',
    p_quote->>'shipping_terms',
    p_quote->>'opening_text',
    COALESCE((p_quote->>'show_product_images')::BOOLEAN, false),
    COALESCE((p_quote->>'total_cost')::NUMERIC, 0),
    COALESCE((p_quote->>'total_shipping')::NUMERIC, 0),
    COALESCE((p_quote->>'total_taxes')::NUMERIC, 0),
    COALESCE((p_quote->>'total_profit')::NUMERIC, 0),
    COALESCE((p_quote->>'total_amount')::NUMERIC, 0),
    COALESCE((p_quote->>'average_margin')::NUMERIC, 0),
    (p_quote->>'global_markup_percent')::NUMERIC,
    (p_quote->>'global_tax_percent')::NUMERIC,
    (p_quote->>'global_shipping')::NUMERIC,
    COALESCE(p_quote->>'status', 'draft'),
    CASE 
      WHEN jsonb_typeof(p_quote->'recipient_emails') = 'array' 
      THEN (SELECT COALESCE(array_agg(x), ARRAY[]::TEXT[]) FROM jsonb_array_elements_text(p_quote->'recipient_emails') t(x))
      ELSE ARRAY[]::TEXT[]
    END,
    CASE 
      WHEN jsonb_typeof(p_quote->'cc_emails') = 'array' 
      THEN (SELECT COALESCE(array_agg(x), ARRAY[]::TEXT[]) FROM jsonb_array_elements_text(p_quote->'cc_emails') t(x))
      ELSE ARRAY[]::TEXT[]
    END,
    CASE WHEN p_quote->>'sent_at' IS NOT NULL THEN (p_quote->>'sent_at')::TIMESTAMPTZ ELSE NULL END,
    p_quote->>'client_order_number',
    CASE WHEN p_quote->>'approved_at' IS NOT NULL THEN (p_quote->>'approved_at')::TIMESTAMPTZ ELSE NULL END,
    (p_quote->>'approved_total_amount')::NUMERIC,
    NOW()
  )
  ON CONFLICT (code) DO UPDATE SET
    client_company = EXCLUDED.client_company,
    contact_person = EXCLUDED.contact_person,
    client_email = EXCLUDED.client_email,
    client_phone = EXCLUDED.client_phone,
    subject = EXCLUDED.subject,
    city = EXCLUDED.city,
    date = EXCLUDED.date,
    validity_days = EXCLUDED.validity_days,
    payment_terms = EXCLUDED.payment_terms,
    delivery_days = EXCLUDED.delivery_days,
    warranty_terms = EXCLUDED.warranty_terms,
    delivery_location = EXCLUDED.delivery_location,
    shipping_terms = EXCLUDED.shipping_terms,
    opening_text = EXCLUDED.opening_text,
    show_product_images = EXCLUDED.show_product_images,
    total_cost = EXCLUDED.total_cost,
    total_shipping = EXCLUDED.total_shipping,
    total_taxes = EXCLUDED.total_taxes,
    total_profit = EXCLUDED.total_profit,
    total_amount = EXCLUDED.total_amount,
    average_margin = EXCLUDED.average_margin,
    global_markup_percent = EXCLUDED.global_markup_percent,
    global_tax_percent = EXCLUDED.global_tax_percent,
    global_shipping = EXCLUDED.global_shipping,
    status = EXCLUDED.status,
    recipient_emails = EXCLUDED.recipient_emails,
    cc_emails = EXCLUDED.cc_emails,
    sent_at = COALESCE(EXCLUDED.sent_at, quotes.sent_at),
    client_order_number = COALESCE(EXCLUDED.client_order_number, quotes.client_order_number),
    approved_at = COALESCE(EXCLUDED.approved_at, quotes.approved_at),
    approved_total_amount = COALESCE(EXCLUDED.approved_total_amount, quotes.approved_total_amount),
    updated_at = NOW()
  RETURNING id INTO v_quote_id;

  -- 2. Deletar itens antigos da proposta
  DELETE FROM quote_items WHERE quote_id = v_quote_id;

  -- 3. Inserir novos itens se houver com dados de compra e aprovação
  IF p_items IS NOT NULL AND jsonb_array_length(p_items) > 0 THEN
    INSERT INTO quote_items (
      id,
      quote_id,
      item_number,
      product_id,
      name,
      description,
      quantity,
      unit,
      cost_price,
      dollar_price,
      dollar_surcharge_percent,
      shipping_cost,
      tax_percent,
      markup_percent,
      unit_price,
      total_price,
      supplier,
      part_number,
      ncm,
      image_url,
      show_image,
      source_url,
      raw_search_query,
      approved,
      approved_quantity,
      purchase_status,
      actual_cost_price,
      actual_unit_cost_price,
      actual_purchase_url,
      actual_shipping_cost,
      shipping_pending,
      payment_method,
      purchased_at,
      purchase_notes,
      actual_tax_percent,
      client_order_number
    )
    SELECT
      CASE WHEN (item->>'id') IS NOT NULL AND (item->>'id') ~ '^[0-9a-fA-F-]{36}$' THEN (item->>'id')::UUID ELSE gen_random_uuid() END,
      v_quote_id,
      COALESCE((item->>'item_number')::INTEGER, 1),
      CASE WHEN (item->>'product_id') IS NOT NULL AND (item->>'product_id') ~ '^[0-9a-fA-F-]{36}$' AND EXISTS (SELECT 1 FROM products p WHERE p.id = (item->>'product_id')::UUID) THEN (item->>'product_id')::UUID ELSE NULL END,
      item->>'name',
      COALESCE(item->>'description', ''),
      COALESCE((item->>'quantity')::INTEGER, 1),
      COALESCE(item->>'unit', 'Un.'),
      COALESCE((item->>'cost_price')::NUMERIC, 0),
      CASE WHEN (item->>'dollar_price') IS NOT NULL THEN (item->>'dollar_price')::NUMERIC ELSE NULL END,
      CASE WHEN (item->>'dollar_surcharge_percent') IS NOT NULL THEN (item->>'dollar_surcharge_percent')::NUMERIC ELSE NULL END,
      COALESCE((item->>'shipping_cost')::NUMERIC, 0),
      COALESCE((item->>'tax_percent')::NUMERIC, 6),
      COALESCE((item->>'markup_percent')::NUMERIC, 0),
      COALESCE((item->>'unit_price')::NUMERIC, 0),
      COALESCE((item->>'total_price')::NUMERIC, 0),
      item->>'supplier',
      item->>'part_number',
      item->>'ncm',
      item->>'image_url',
      COALESCE((item->>'show_image')::BOOLEAN, false),
      item->>'source_url',
      item->>'raw_search_query',
      COALESCE((item->>'approved')::BOOLEAN, false),
      CASE WHEN (item->>'approved_quantity') IS NOT NULL THEN (item->>'approved_quantity')::INTEGER ELSE NULL END,
      COALESCE(item->>'purchase_status', 'pending'),
      CASE WHEN (item->>'actual_cost_price') IS NOT NULL THEN (item->>'actual_cost_price')::NUMERIC ELSE NULL END,
      CASE WHEN (item->>'actual_unit_cost_price') IS NOT NULL THEN (item->>'actual_unit_cost_price')::NUMERIC ELSE NULL END,
      item->>'actual_purchase_url',
      COALESCE((item->>'actual_shipping_cost')::NUMERIC, 0),
      COALESCE((item->>'shipping_pending')::BOOLEAN, false),
      item->>'payment_method',
      item->>'purchased_at',
      item->>'purchase_notes',
      CASE WHEN (item->>'actual_tax_percent') IS NOT NULL THEN (item->>'actual_tax_percent')::NUMERIC ELSE NULL END,
      item->>'client_order_number'
    FROM jsonb_array_elements(p_items) AS item;
  END IF;
END;
$$;

-- ==============================================================================
-- 14. TABELAS NORMALIZADAS DE COMPRAS, FORNECEDORES E PAGAMENTOS
-- ==============================================================================

-- 14.1 TABELA: payment_methods (Formas de Pagamento e Cartões)
CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  type TEXT DEFAULT 'credit_card',
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14.2 TABELA: suppliers (Distribuidores e Fornecedores Oficiais)
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  trade_name TEXT,
  cnpj TEXT,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  whatsapp TEXT,
  website TEXT,
  payment_terms_default TEXT DEFAULT 'Faturado 28D',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14.3 TABELA: procurement_items (Central de Compras, Compras Avulsas e Registro Real)
CREATE TABLE IF NOT EXISTS procurement_items (
  id TEXT PRIMARY KEY,
  quote_id UUID REFERENCES quotes(id) ON DELETE SET NULL,
  quote_code TEXT NOT NULL DEFAULT 'COMPRA DIRETA',
  client_company TEXT NOT NULL DEFAULT 'Infodesk (Uso Interno / Estoque)',
  contact_person TEXT,
  item_id TEXT,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  part_number TEXT,
  ncm TEXT,
  image_url TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'un',
  quoted_cost_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  quoted_unit_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  quoted_total_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  supplier TEXT,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  source_url TEXT,
  purchase_status TEXT NOT NULL DEFAULT 'pending',
  tax_percent NUMERIC(6,2) NOT NULL DEFAULT 9.05,
  is_direct_purchase BOOLEAN NOT NULL DEFAULT true,
  actual_cost_price NUMERIC(12,2),
  actual_unit_cost_price NUMERIC(12,2),
  actual_purchase_url TEXT,
  actual_shipping_cost NUMERIC(10,2) DEFAULT 0.00,
  payment_method TEXT,
  payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
  purchased_at TEXT,
  purchase_notes TEXT,
  approved_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14.4 TABELA: product_categories (Macro-Departamentos Oficiais da Infodesk)
CREATE TABLE IF NOT EXISTS product_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_official BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14.5 TABELA: measurement_units (Unidades de Medida Padronizadas)
CREATE TABLE IF NOT EXISTS measurement_units (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  symbol TEXT,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices adicionais
CREATE INDEX IF NOT EXISTS idx_procurement_purchase_status ON procurement_items(purchase_status);
CREATE INDEX IF NOT EXISTS idx_procurement_is_direct ON procurement_items(is_direct_purchase);
CREATE INDEX IF NOT EXISTS idx_procurement_quote_id ON procurement_items(quote_id);
CREATE INDEX IF NOT EXISTS idx_procurement_product_id ON procurement_items(product_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_name ON suppliers(name);
CREATE INDEX IF NOT EXISTS idx_payment_methods_name ON payment_methods(name);

-- Triggers de timestamp
DROP TRIGGER IF EXISTS set_timestamp_payment_methods ON payment_methods;
CREATE TRIGGER set_timestamp_payment_methods
BEFORE UPDATE ON payment_methods
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_suppliers ON suppliers;
CREATE TRIGGER set_timestamp_suppliers
BEFORE UPDATE ON suppliers
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_procurement_items ON procurement_items;
CREATE TRIGGER set_timestamp_procurement_items
BEFORE UPDATE ON procurement_items
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_product_categories ON product_categories;
CREATE TRIGGER set_timestamp_product_categories
BEFORE UPDATE ON product_categories
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_measurement_units ON measurement_units;
CREATE TRIGGER set_timestamp_measurement_units
BEFORE UPDATE ON measurement_units
FOR EACH ROW EXECUTE FUNCTION trigger_set_timestamp();

-- RLS
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE procurement_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE measurement_units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow manage payment_methods" ON payment_methods;
CREATE POLICY "Allow manage payment_methods" ON payment_methods FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow manage suppliers" ON suppliers;
CREATE POLICY "Allow manage suppliers" ON suppliers FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow manage procurement_items" ON procurement_items;
CREATE POLICY "Allow manage procurement_items" ON procurement_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow manage product_categories" ON product_categories;
CREATE POLICY "Allow manage product_categories" ON product_categories FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow manage measurement_units" ON measurement_units;
CREATE POLICY "Allow manage measurement_units" ON measurement_units FOR ALL USING (true) WITH CHECK (true);

-- Permissões explícitas de acesso para roles anon e authenticated (necessário em projetos Supabase recentes)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;


