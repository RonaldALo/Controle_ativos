/* =====================================================================
   CONFIGURAÇÃO DO INVENTÁRIO
   Este é o ÚNICO arquivo que você precisa editar.
   Nas próximas atualizações do sistema, mantenha o SEU config.js.
   ===================================================================== */

/* URL do Apps Script (Implantar > Gerenciar implantações > URL que termina em /exec) */
const API_PADRAO = 'https://script.google.com/macros/s/AKfycbxto7lwSg8FS-ibP8VW0yNX2DnZex1CiwKFhZFd4RHlVeQrZCNS1jGaM0l9NvdmBATL/exec';

/* Localidades: cada uma vira uma aba na planilha. Para incluir uma cidade, é só adicionar aqui. */
const LOCALIDADES = ['CTG', 'CEC', 'GVO', 'DFM'];

/* Catálogo de modelos por tipo — sempre "Marca Modelo".
   ATENÇÃO: a 1ª palavra vira a marca. Marca com duas palavras deve ir junta, sem espaço (ex: 'WesternDigital Blue 1TB').
   O técnico escolhe na lista; se o modelo não estiver aqui, ele usa "Outro modelo" e descreve na observação.
   Tipo com lista vazia (ex: Outro: []) abre direto o formulário para descrever o item. */
const CATALOGO = {
  Desktop: ['Dell OptiPlex 3080', 'Dell OptiPlex 7090', 'Lenovo ThinkCentre M70q', 'HP ProDesk 400'],
  // Versões do mesmo modelo (só muda o fim do nome) aparecem juntas num card: "ThinkPad E14" → Gen 1, Gen 2…
  Notebook: [
    'Lenovo ThinkPad E14 Gen 1', 'Lenovo ThinkPad E14 Gen 2', 'Lenovo ThinkPad E14 Gen 3', 'Lenovo ThinkPad E14 Gen 4', 'Lenovo ThinkPad E14 Gen 5', 
    'Lenovo ThinkPad T14 Gen 1', 'Lenovo ThinkPad T14 Gen 2', 'Lenovo ThinkPad T14 Gen 3', 'Lenovo ThinkPad T14 Gen 4','Lenovo ThinkPad T14 Gen 5','Lenovo ThinkPad T14 Gen 6',
    'Lenovo ThinkPad T490', 'Lenovo ThinkPad T495',
    'HP ProBook 440 G6', 'HP ProBook 440 G7', 'HP ProBook 440 G8', 'HP ProBook 440 G9', 'HP ProBook 440 G10',
    'HP EliteBook 840 G8', 'HP EliteBook 840 G9'
  ],
  Monitor: ['Dell P2422H', 'LG 24MK430H', 'AOC 24B1H'],
  Celular: [
    'Samsung Galaxy A14', 'Samsung Galaxy A34', 'Samsung Galaxy A54',
    'Motorola Moto G54', 'Motorola Moto G84',
    'Apple iPhone 11', 'Apple iPhone 12', 'Apple iPhone 13', 'Apple iPhone 14',
    'Xiaomi Redmi Note 12'
  ],
  Teclado: ['Logitech K120', 'Dell KB216', 'Multilaser TC193', 'Logitech K270 sem fio'],
  Mouse: ['Logitech M90', 'Dell MS116', 'Multilaser MO255', 'Logitech M170 sem fio'],
  Impressora: ['HP LaserJet M404', 'Epson L3250', 'Brother DCP-L2540'],
  Cabo: ['Genérico HDMI 2m', 'Genérico DisplayPort 1,8m', 'Belkin Thunderbolt 4'],
  Outro: []
};

/* Tipos de ativo (nome e ícone). Se criar um tipo novo, adicione também no CATALOGO. */
const TIPOS = [
  ['Desktop', '🖥️'], ['Notebook', '💻'], ['Monitor', '📺'], ['Celular', '📱'],
  ['Teclado', '⌨️'], ['Mouse', '🖱️'], ['Impressora', '🖨️'], ['Cabo', '🔌'], ['Outro', '📦']
];

/* Estados possíveis do ativo.
   'Em uso', 'Estoque', 'Defeito' e 'Descarte' têm cor própria e entram nas somas "defeito / descarte" dos relatórios.
   Pode criar outros (ganham uma cor extra e aparecem na barra "Ativos por estado"), mas evite renomear esses quatro. */
const ESTADOS = ['Estoque', 'Defeito', 'Descarte', 'Em uso'];

/* Estado que já vem marcado no formulário do técnico */
const ESTADO_PADRAO = 'Estoque';

/* Mostrar o campo Patrimônio no formulário? (true = sim, false = não) */
const USAR_PATRIMONIO = false;

/* Modelos SEM número de série: o técnico informa a QUANTIDADE em vez de ler o serial.
   Escreva exatamente como está no CATALOGO. Ex: teclado/mouse com fio, cabos.
   Os que NÃO estão aqui (ex: mouse sem fio) pedem número de série normalmente. */
const MODELOS_QUANTIDADE = [
  'Logitech K120', 'Dell KB216', 'Multilaser TC193',
  'Logitech M90', 'Dell MS116', 'Multilaser MO255',
  'Genérico HDMI 2m', 'Genérico DisplayPort 1,8m', 'Belkin Thunderbolt 4'
];

/* Tipos que pedem a condição Novo / Usado (com ou sem serial) */
const TIPOS_COM_CONDICAO = ['Teclado', 'Mouse', 'Cabo'];
