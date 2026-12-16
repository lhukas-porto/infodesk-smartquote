# AGENTS.md — REGRAS DO PROJETO INFODESK SMARTQUOTE

## 🎨 DIRETRIZ VISUAL OBRIGATÓRIA (PADRÃO REFERÊNCIA DA FOTO)

Toda e qualquer interface criada no SmartQuote DEVE seguir estritamente o padrão da tela oficial de **Nova Proposta Comercial**:

1. **Títulos Principais (H1)**:
   - `text-lg md:text-xl font-bold text-slate-900 tracking-tight` (Classe: `.sq-page-title`).
   - Badge de código: `px-2.5 py-0.5 bg-amber-50 text-amber-900 border border-amber-300 text-[10px] font-bold font-mono uppercase tracking-wider rounded-lg shadow-sm` (`.sq-badge-code`).
   - Subtítulo: `text-xs text-slate-500 mt-0.5` (`.sq-page-subtitle`).

2. **Tópicos de Seções (H2/H3)**:
   - **SEMPRE EM NEGRITO MARCADO**: `text-sm font-bold text-slate-900 flex items-center gap-2` (Classe: `.sq-section-title`).
   - Sempre acompanhados de ícone colorido de referência (`w-4 h-4 text-amber-600` ou semântico).

3. **Botões**:
   - Altura padrão uniforme: ~40px (`py-2.5 px-3.5` a `px-4`).
   - Cantos arredondados: `rounded-xl`.
   - Peso do texto: `font-bold text-xs`.
   - Paleta oficial:
     - Neutro/Rascunho: `.sq-btn-neutral` (`bg-white hover:bg-slate-100 text-slate-700 border border-slate-300`)
     - Excel/Outlined: `.sq-btn-excel` (`bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300`)
     - Primário Ouro Âmbar: `.sq-btn-primary` (`bg-amber-600 hover:bg-amber-700 text-white shadow-sm`)
     - WhatsApp / Sucesso: `.sq-btn-emerald` (`bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm`)

4. **Cards de Métricas (Dashboard Superior)**:
   - `bg-white border border-slate-300/80 p-3.5 sm:p-4 rounded-2xl shadow-sm`.
   - Rótulo superior: `text-[10px] font-bold uppercase tracking-wider text-slate-500` (`.sq-metric-label`).
   - Valor numérico: `text-base sm:text-lg font-bold text-slate-900 font-mono whitespace-nowrap` (`.sq-metric-value`).
   - Legenda inferior: `text-[10px] text-slate-400 font-medium` (`.sq-metric-sub`).

5. **Formulários e Inputs**:
   - Rótulos (Labels): `block text-xs font-semibold text-slate-700 mb-1.5` (`.sq-label`).
   - Campos de entrada: `w-full h-10 px-3.5 bg-white border border-slate-200 hover:border-slate-300 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 rounded-xl text-xs sm:text-sm text-slate-900` (`.sq-input`).
   - **PROIBIDO PLACEHOLDERS (REGRA DO LUCAS)**: É terminantemente proibido utilizar o atributo `placeholder` em qualquer campo de entrada (`<input>`, `<textarea>`, `<select>`) no sistema. Os campos devem ser limpos, sem textos cinzas de exemplo dentro deles. A identificação do campo deve ser feita sempre pelo label/rótulo superior ou pelo contexto.

Consulte `.agents/rules/UI_DESIGN_SYSTEM.md` e `src/index.css` para todas as classes e especificações.

---

## 🛑 CONTROLE DE TESTES VISUAIS E DE BROWSER (REGRA DO LUCAS)

- O teste de browser/DOM (subagente de navegação, captura visual ou inspeção DOM) **NUNCA deve ser executado de forma automática**.
- Execute testes via browser/DOM **EXCLUSIVAMENTE** quando o Lucas pedir explicitamente (ex: *"faça o teste no browser"*, *"teste o DOM"*, *"teste a tela"*).
- Para verificações rotineiras e seguras de entrega de código, utilize validação estática (`npm run build` / `tsc`) e testes unitários sem abrir ou inspecionar o navegador sem permissão.

---

## 🏷️ DIRETRIZ DE CATEGORIZAÇÃO OFICIAL DE PRODUTOS (REGRA DO LUCAS)

Todo e qualquer produto novo cadastrado, importado ou descoberto por IA/NCM deve ser classificado OBRIGATORIAMENTE em uma das seguintes categorias oficiais:

1. **Informática, Hardware & Periféricos** (SSDs, pendrives, teclados, mouses, tablets, suportes, peças de informática)
2. **Redes, Conectividade & Telefonia** (switches, roteadores, cabos de rede Furukawa, keystones, patch cords, HDMI, Starlink, telefones IP)
3. **Áudio, Vídeo & Apresentação** (projetores, webcams, gimbals, microfones, headsets, iluminação de estúdio/softbox)
4. **Monitores, Displays & TVs** (monitores para PC, telas de projeção, Smart TVs, antenas HDTV)
5. **Energia, Nobreaks & Baterias** (nobreaks, pilhas AA/AAA, baterias 9V, carregadores de pilhas, testadores)
6. **Impressão & Automação Comercial** (impressoras de etiquetas térmicas, leitores de código de barras, rotuladores, laminadoras térmicas, sistemas de pagers)
7. **Papelaria, Artes & Material de Escritório** (canetas, lápis, giz, tintas artísticas/telas, pincéis, pranchetas, binders, clipes)
8. **Elétrica & Iluminação Tática** (cabos flexíveis Corfio, eletrodutos, caixas de luz de embutir, lanternas táticas)
9. **Construção, Acabamento & Marcenaria** (cimento, areia, massas PVA/acrílica, tintas de parede, gesso, piso vinílico, rodapés, MDF, parafusos, buchas)
10. **Ferramentas & Instrumentos de Medição** (alicates, chaves combinadas, serras, parafusadeiras, trenas, termômetros com calibração RBC, carrinhos de transporte)
11. **Equipamentos & Insumos Industriais** (seringas industriais Nordson, pontas/agulhas dosadoras, lentes de laser CO2, filamentos 3D)
12. **Eletrodomésticos, Refrigeração & Copa** (geladeiras, frigobares, cooktops, chaleiras elétricas, chuveiros, organizadores de pia, cumbucas)
13. **Limpeza, Higiene & Descartáveis** (álcool 70%, dispensers/refis de odores sanitários, estopas, borrifadores, assentos sanitários)
14. **Pet Shop & Veterinária** (rações secas/úmidas, caminhas pet, acessórios para animais)
15. **Diversos & Sazonais** (itens sazonais ou excepcionais que não se enquadram nos departamentos acima)

**PROIBIDO**: Criar categorias fragmentadas (ex: "Armazenamento & SSDs", "Periféricos & Cabos", "Refrigeração, Geladeiras & Frigobares", "Ferramentas Elétricas"). Use sempre os macro-departamentos oficiais acima.

---

## 🚨 DIRETRIZ DE TOLERÂNCIA ZERO A ERROS SILENCIOSOS (REGRA DO LUCAS)

**ORIGEM & OBJETIVO**: Nas palavras do Lucas: *"Tudo o que a gente fizer modificação e tiver um erro silencioso, esse erro passe a não ser mais silencioso, que ele seja mostrado na tela porque aí eu consigo dar um feedback melhor para você e a gente já mata na mosca o que precisa resolver."*

### Regras Mandatórias para Todos os Agentes (Shiva, Hades, Atlas, Ravena, Kerberos):
1. **PROIBIDO ENGOLIR ERROS**:
   - É terminantemente proibido capturar uma exceção com `catch (err) { console.error(err); }` ou não fazer nada.
   - NUNCA assumir falhas silenciosas em chamadas de API (Gemini, Supabase, OCR, WebSearch), manipulação de dados ou parsing de arquivos.

2. **EXIBIÇÃO VISUAL OBRIGATÓRIA NA UI**:
   - Todo erro ou falha que afete o fluxo do usuário DEVE ser exibido na tela usando o serviço oficial `reportError(titulo, erro, contexto)` (ou componente visual destacado).
   - O alerta na tela deve conter:
     - Título claro da operação que falhou.
     - Mensagem compreensível do erro.
     - Detalhes técnicos acessíveis (código HTTP, mensagem da API, stack).
     - Botão funcional de **"Copiar Erro para Resolver"**, permitindo que o Lucas copie em 1 clique e envie no chat.

3. **CAPTURA GLOBAL ATIVA**:
   - O sistema possui ouvintes globais em `src/services/errorReporter.ts` e renderiza através de `src/components/GlobalErrorToaster.tsx`. Mesmo erros assíncronos não tratados (Unhandled Rejections) e exceções de runtime disparam o toast visual na tela.

4. **FEEDBACK & "MATAR NA MOSCA"**:
   - Sempre que o Lucas reportar uma mensagem ou colar o log copiado do toast de erro, os agentes devem analisar a causa raiz imediatamente (RCA), sem desculpas nem rodeios, e implementar o fix definitivo no primeiro ciclo de correção.

---

## 🛡️ REGRA DE OURO: PROTEÇÃO CONTRA ESTOURO DE COTA / EGRESS NO SUPABASE (REGRA DO LUCAS)

1. **PROIBIDO GERAR TRÁFEGO EXCESSIVO NO BANCO**:
   - É terminantemente proibido implementar qualquer alteração que faça polling frequente, loops de re-sincronização, `select('*')` repetido em tabelas grandes (com base64), re-upload em massa do catálogo/propostas ou disparos automáticos que possam estourar o limite de Egress/cota do plano gratuito do Supabase.

2. **AVISO OBRIGATÓRIO ANTES DE EXECUTAR**:
   - Se qualquer melhoria ou nova funcionalidade tiver risco de aumentar significativamente o consumo de banda (egress), storage ou número de requisições no Supabase, o agente **DEVE PARAR, NÃO ALTERAR NADA e AVISAR O LUCAS ANTES** explicando o impacto e propondo uma alternativa leve/incremental.

3. **VALIDAÇÃO DE IMPACTO**:
   - Toda alteração em `src/services/supabase.ts`, `src/utils/storage.ts` ou hooks de sincronização em `src/App.tsx` deve manter ou **reduzir** o volume de dados trafegados com o Supabase — nunca aumentar.



