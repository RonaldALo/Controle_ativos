/* =====================================================================
   CONFIGURAÇÃO DO INVENTÁRIO
   Este é o ÚNICO arquivo que você precisa editar.
   Nas próximas atualizações do sistema, mantenha o SEU config.js.
   ===================================================================== */

/* URL do Apps Script (Implantar > Gerenciar implantações > URL que termina em /exec) */
const API_PADRAO = 'https://script.google.com/macros/s/AKfycbxto7lwSg8FS-ibP8VW0yNX2DnZex1CiwKFhZFd4RHlVeQrZCNS1jGaM0l9NvdmBATL/exec';

/* Localidades: cada uma vira uma aba na planilha. Para incluir uma cidade, é só adicionar aqui. */
const LOCALIDADES = ['GVO', 'Uberlândia', 'Juiz de Fora', 'Montes Claros'];

/* Catálogo de modelos por tipo — sempre "Marca Modelo" (a 1ª palavra vira a marca).
   O técnico escolhe na lista; "Outro (digitar)" abre campos para digitar à mão. */
const CATALOGO = {
  Desktop: ['Dell OptiPlex 3080', 'Dell OptiPlex 7090', 'Lenovo ThinkCentre M70q', 'HP ProDesk 400'],
  Notebook: ['Dell Latitude 5420', 'Lenovo ThinkPad E14', 'HP ProBook 440'],
  Monitor: ['Dell P2422H', 'LG 24MK430H', 'AOC 24B1H'],
  Celular: ['Samsung Galaxy A54', 'Motorola Moto G84', 'Apple iPhone 13'],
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

/* Estados possíveis do ativo */
const ESTADOS = ['Estoque', 'Defeito', 'Descarte', 'Em uso'];

/* Estado que já vem marcado no formulário do técnico */
const ESTADO_PADRAO = 'Estoque';

/* Mostrar o campo Patrimônio no formulário? (true = sim, false = não) */
const USAR_PATRIMONIO = false;

/* Marcas sugeridas quando o técnico escolhe "Outro (digitar)" */
const MARCAS = ['Dell', 'Lenovo', 'HP', 'Positivo', 'Samsung', 'Apple', 'Motorola', 'Logitech', 'Multilaser', 'LG', 'AOC', 'Epson'];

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
