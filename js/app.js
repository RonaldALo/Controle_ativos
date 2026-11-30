/* Inventário de Ativos — lógica do app (não precisa editar) */
const CAMPOS = ['serial', 'patrimonio', 'marca', 'modelo', 'obs'];

const $ = id => document.getElementById(id);
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('inv_' + k); return v === null ? d : JSON.parse(v) } catch (e) { return d } },
  set: (k, v) => { try { localStorage.setItem('inv_' + k, JSON.stringify(v)) } catch (e) { } }
};

let itens = LS.get('itens', []);
let cfg = LS.get('cfg', { tecnico: '', localidade: '', api: '' });
let hist = LS.get('hist', []);
// Opções do config.js (com valores padrão caso o config seja de uma versão antiga)
const USAR_PAT = typeof USAR_PATRIMONIO !== 'undefined' ? !!USAR_PATRIMONIO : false;
const ESTADO_INI = (typeof ESTADO_PADRAO !== 'undefined' && ESTADOS.includes(ESTADO_PADRAO)) ? ESTADO_PADRAO
  : (ESTADOS.includes('Estoque') ? 'Estoque' : ESTADOS[0]);
let editId = null, tipoSel = LS.get('ultimoTipo', TIPOS[0][0]), estadoSel = ESTADO_INI;
const MQ = typeof MODELOS_QUANTIDADE !== 'undefined' ? MODELOS_QUANTIDADE : [];   // modelos contados (sem serial)
const TC = typeof TIPOS_COM_CONDICAO !== 'undefined' ? TIPOS_COM_CONDICAO : [];   // tipos com Novo/Usado
const CONDICOES = ['Novo', 'Usado'];
const nomeCat = i => [i.marca, i.modelo].filter(Boolean).join(' ');
const ehContado = (marca, modelo) => MQ.includes([marca, modelo].filter(Boolean).join(' '));
const qtdDe = i => Math.max(1, Number(i.qtd) || 1);
const totalItens = arr => arr.reduce((s, i) => s + qtdDe(i), 0);
let condSel = '';
let ultimoSalvo = null;            // evita "Já lido" do item que acabou de ser salvo
let SEQ = LS.get('seq', null); if (SEQ && SEQ.doAdicionar) SEQ = null;   // leitura contínua: { tipo, marca, modelo, estado, obsFixa, n }
let campoAlvo = null;

// URL fixa no código; localidade pode vir no link (?local=GVO)
const qs = new URLSearchParams(location.search);
cfg.api = API_PADRAO;
if (LOCALIDADES.includes(qs.get('local'))) cfg.localidade = qs.get('local');
if (!LOCALIDADES.includes(cfg.localidade)) cfg.localidade = '';
LS.set('cfg', cfg);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icone = t => (TIPOS.find(x => x[0] === t) || ['', '📦'])[1];
// Abrir/fechar janelas. Enquanto alguma estiver aberta, a página de trás fica travada (não rola).
const abrir = id => { $(id).classList.add('show'); travarFundo(); };
const fechar = id => { $(id).classList.remove('show'); travarFundo(); };
let fundoY = 0;
function travarFundo() {
  const aberto = !!document.querySelector('.ov.show, .scan-ov.show'), b = document.body;
  if (aberto && !b.classList.contains('travado')) {
    fundoY = window.scrollY; b.style.top = `-${fundoY}px`; b.classList.add('travado');
  } else if (!aberto && b.classList.contains('travado')) {
    b.classList.remove('travado'); b.style.top = ''; window.scrollTo(0, fundoY);
  }
}

function toast(msg, tipo = 'ok') {
  const t = $('toast'); t.textContent = msg; t.className = 'toast show ' + tipo;
  clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast', 2600);
}
function beep() {
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)();
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 1500; g.gain.value = .12; o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + .09);
  } catch (e) { }
  if (navigator.vibrate) navigator.vibrate(70);
}
function persistir() { LS.set('itens', itens); render(); }

/* ========= TELA INICIAL ========= */
function contarDuplicados() {
  const c = {};
  itens.forEach(i => { const k = (i.serial || '').toUpperCase(); if (k) c[k] = (c[k] || 0) + 1; });
  return c;
}
const nItens = n => `${n} ${n === 1 ? 'item' : 'itens'}`;
// Status do topo: soma TODOS os envios de hoje nesta localidade (não só o último)
function resumoEnvios() {
  const hoje = agoraBR().slice(0, 10);
  const doDia = hist.filter(h => (h.quando || '').startsWith(hoje) && h.local === cfg.localidade);
  if (!doDia.length) { const u = hist[0]; return `Último envio em ${esc(u.quando.slice(0, 10))} às ${esc(u.quando.slice(11, 16))} · ${nItens(u.un ?? u.qtd)}`; }
  const tot = doDia.reduce((s, h) => s + (h.un ?? h.qtd), 0);
  return `Hoje: ${nItens(tot)} em ${doDia.length} envio${doDia.length > 1 ? 's' : ''} · último às ${esc(doDia[0].quando.slice(11, 16))}`;
}
const descModelo = o => [o.marca, o.modelo].filter(Boolean).join(' ') || 'sem modelo';
const classeEstado = e => ({ 'Em uso': 'ok', 'Estoque': 'est', 'Defeito': 'def', 'Descarte': 'desc' }[e] || '');

function render() {
  $('quem').innerHTML = configOk() ? `${esc(cfg.tecnico)} · ${esc(cfg.localidade)} <span class="trocar">trocar</span>` : 'Toque aqui para escolher técnico e localidade';
  if (!configOk()) {
    $('hero').innerHTML = `<div class="setup"><b>Antes de começar</b><span>Informe seu nome e a localidade do inventário.</span>
      <button class="btn big full" onclick="abrirConfig()">Escolher técnico e localidade</button></div>`;
  }
  const dup = contarDuplicados();
  const ehDup = i => dup[(i.serial || '').toUpperCase()] > 1;
  const nDup = itens.filter(ehDup).length, ult = hist[0];

  const linha = (cls, titulo, sub) => `<div class="hero-st ${cls}"><i></i><div class="hs-txt"><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  const status = itens.length
    ? linha('pend', 'Aguardando envio', nDup ? `<span class="w">⚠ ${nDup} serial${nDup > 1 ? 's' : ''} duplicado${nDup > 1 ? 's' : ''}</span>` : 'Toque em Enviar quando terminar')
    : ult ? linha('ok', 'Tudo enviado', resumoEnvios())
      : linha('', 'Pronto para começar', '');
  const tot = totalItens(itens);
  if (configOk()) $('hero').innerHTML = `<div class="hero-n"><b>${tot}</b><span>${tot === 1 ? 'item' : 'itens'}</span></div>${status}`;

  $('seqAtiva').innerHTML = SEQ ? `<div class="seq-card">
      <div><small>Leitura contínua ativa</small><b>${esc(SEQ.tipo)} · ${esc(descModelo(SEQ))}</b>
        <span>${SEQ.condicao ? esc(SEQ.condicao) + ' · ' : ''}${esc(SEQ.estado)}${SEQ.obsFixa ? ' · ' + esc(SEQ.obsFixa) : ''} · ${SEQ.n || 0} lido${(SEQ.n || 0) === 1 ? '' : 's'}</span></div>
      <div class="seq-acts"><button class="btn" onclick="abrirScanner()">Continuar</button><button class="btn sec" onclick="encerrarSeq()">Encerrar</button></div>
    </div>` : '';

  $('boxBusca').hidden = itens.length < 6;
  const q = $('busca').value.trim().toLowerCase();
  const vis = q ? itens.filter(i => [i.serial, i.patrimonio, i.marca, i.modelo, i.obs, i.tipo].join(' ').toLowerCase().includes(q)) : itens;
  $('tituloLista').textContent = 'Itens lidos';
  $('btnEnviar').disabled = !itens.length;
  $('nEnviar').textContent = tot || '';

  $('lista').innerHTML = vis.length ? vis.map(i => `
    <div class="item" onclick="editar('${i.id}')">
      <div class="ico">${icone(i.tipo)}</div>
      <div class="info">
        <b>${esc(descModelo(i) === 'sem modelo' ? i.tipo : descModelo(i))}</b>
        <div class="meta">${i.serial ? esc(i.serial) : `<span class="un">${qtdDe(i)} un.</span>`}${i.condicao ? ' · ' + esc(i.condicao) : ''}${i.patrimonio ? ' · PAT ' + esc(i.patrimonio) : ''}</div>
      </div>
      <div class="right">
        <span class="tag ${classeEstado(i.estado)}">${esc(i.estado)}</span>
        <small>${ehDup(i) ? '<span class="dupx">⚠ dup</span> ' : ''}${i.obs ? '💬 ' : ''}${esc((i.lidoEm || '').slice(11, 16))}</small>
      </div>
    </div>`).join('')
    : `<div class="empty"><div class="big">${itens.length ? '🔎' : '📦'}</div>${itens.length ? 'Nada encontrado.' : 'Nenhum item na lista.<br>Toque em <strong>＋ Adicionar</strong> para começar.'}</div>`;
}

/* ========= FORMULÁRIO ========= */
function renderTipos() {
  $('types').innerHTML = TIPOS.map(([t, i]) => `<button class="tchip ${t === tipoSel ? 'on' : ''}" onclick="selecionarTipo('${t}')"><i>${i}</i>${t}</button>`).join('');
  $('estados').innerHTML = ESTADOS.map(e => `<button class="${e === estadoSel ? 'on' : ''}" onclick="estadoSel='${e}';renderTipos()">${e}</button>`).join('');
  const on = $('types').querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('boxCond').hidden = !TC.includes(tipoSel);
  $('conds').innerHTML = CONDICOES.map(c => `<button class="${c === condSel ? 'on' : ''}" onclick="condSel='${c}';renderTipos()">${c}</button>`).join('');
  renderModelos();
}
// Modelo sem serial → esconde o serial e mostra a quantidade
function modoQtd() {
  if (ehContado($('marca').value.trim(), $('modelo').value.trim())) return true;
  return !!editId && !!$('boxQtd').dataset.contado;          // item contado fora da lista, em edição
}
function atualizarModoQtd() {
  const q = modoQtd();
  $('boxSerial').hidden = q; $('boxQtd').hidden = !q;
  if (!editId) {
    $('boxRepetir').hidden = q;
    if (q) { $('btnSalvarProx').textContent = 'Salvar contagem'; $('btnSalvarProx').onclick = () => salvar(false); $('btnF3').hidden = true; }
    else { $('btnSalvarProx').onclick = () => salvar(true); $('btnF3').hidden = false; toggleRepetir(true); }
  }
}
function passoQtd(id, n) { const el = $(id); el.value = Math.max(0, (parseInt(el.value) || 0) + n) || ''; }
function selecionarTipo(t) {
  if (t !== tipoSel) { $('marca').value = ''; $('modelo').value = ''; }
  tipoSel = t; renderTipos();
}
// Modelo é sempre escolhido da lista (sem digitação). Fora do catálogo → "Modelo não cadastrado" + descrição obrigatória.
const NAO_CAD = 'Não cadastrado';
const ehNaoCad = o => (o.modelo || '') === NAO_CAD && !o.marca;
function renderModelos() {
  const lista = CATALOGO[tipoSel] || [];
  const atual = [$('marca').value, $('modelo').value].filter(Boolean).join(' ');
  const legado = atual && atual !== NAO_CAD && !lista.includes(atual);   // item antigo com modelo digitado
  $('catModelo').innerHTML = '<option value="">Selecione o modelo…</option>' +
    lista.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('') +
    (legado ? `<option value="__legado">${esc(atual)} (registro antigo)</option>` : '') +
    (atual === NAO_CAD ? '<option value="__nc">Modelo não cadastrado</option>' : '');
  $('catModelo').value = lista.includes(atual) ? atual : legado ? '__legado' : atual === NAO_CAD ? '__nc' : '';
  avisoNaoCad();
  atualizarModoQtd();
}
function escolherModelo() {
  const v = $('catModelo').value;
  if (v === '__legado') return;
  if (v === '__nc') { $('marca').value = ''; $('modelo').value = NAO_CAD; }
  else { const [marca, ...resto] = v.split(' '); $('marca').value = v ? marca : ''; $('modelo').value = v ? resto.join(' ') : ''; }
  avisoNaoCad();
  atualizarModoQtd();
}
function avisoNaoCad() {
  const nc = $('catModelo').value === '__nc';
  $('ncAviso').hidden = !nc;
  if (nc) { $('btnObs').hidden = true; $('boxObs').hidden = false; $('lblObs').textContent = 'Descreva o modelo (obrigatório)'; $('obs').placeholder = 'Ex: monitor Philips 22", preto'; }
  else { $('lblObs').textContent = 'Observação'; $('obs').placeholder = 'Ex: tela riscada, sem fonte…'; }
}
function atualizarSugestoes() {
  const marcas = [...new Set([...itens.map(i => i.marca).filter(Boolean), ...MARCAS])];
  const modelos = [...new Set(itens.map(i => i.modelo).filter(Boolean))];
  $('lMarcas').innerHTML = marcas.map(m => `<option value="${esc(m)}">`).join('');
  $('lModelos').innerHTML = modelos.map(m => `<option value="${esc(m)}">`).join('');
}
function mostrarObs() { $('btnObs').hidden = true; $('boxObs').hidden = false; $('obs').focus(); }
function toggleRepetir(inicial) {
  const on = $('chkRepetir').checked;
  $('boxObsFixa').hidden = !on;
  if (!editId) $('btnSalvarProx').textContent = on ? 'Salvar e iniciar leitura contínua' : 'Salvar e ler próximo';
  if (!inicial) LS.set('repetir', on);
}
function abrirForm(dados = {}) {
  if (!configOk()) { abrirConfig(); toast('Escolha seu nome e a localidade primeiro', 'warn'); return; }
  editId = dados.id || null;
  const novo = !editId;
  $('fTitulo').textContent = novo ? 'Novo ativo' : 'Editar ativo';
  $('fHint').textContent = novo ? (dados.serial ? 'Código lido. Escolha o modelo e salve.' : 'Digite ou leia o número de série.') : 'Corrija o que for preciso.';
  if (dados.tipo) tipoSel = dados.tipo;
  estadoSel = dados.estado || ESTADO_INI;
  condSel = dados.condicao || '';
  $('fQtd').value = dados.qtd || 1;
  $('boxQtd').dataset.contado = (dados.id && !dados.serial && !dados.patrimonio) ? '1' : '';   // item contado (ex: "Outro modelo") continua por quantidade na edição
  // novo item: reaproveita marca/modelo do último do mesmo tipo (agiliza itens iguais)
  const ultimo = novo ? itens.find(i => i.tipo === tipoSel) : null;
  CAMPOS.forEach(c => $(c).value = dados[c] ?? ((c === 'marca' || c === 'modelo') && ultimo ? ultimo[c] : ''));
  $('boxPat').hidden = !(USAR_PAT || dados.patrimonio);
  const temObs = !!dados.obs; $('boxObs').hidden = !temObs; $('btnObs').hidden = temObs;

  $('boxRepetir').hidden = !novo;
  $('chkRepetir').checked = novo && LS.get('repetir', false);
  $('obsFixa').value = LS.get('obsFixa', '');
  toggleRepetir(true);

  const [b1, b2, b3] = [$('btnSalvarProx'), $('btnF2'), $('btnF3')];
  if (novo) {
    b1.onclick = () => salvar(true);
    b2.textContent = 'Cancelar'; b2.className = 'btn sec'; b2.onclick = fecharForm;
    b3.textContent = 'Só salvar'; b3.className = 'btn sec'; b3.onclick = () => salvar(false); b3.hidden = false;
  } else {
    b1.textContent = 'Salvar alterações'; b1.onclick = () => salvar(false);
    b2.textContent = 'Excluir'; b2.className = 'btn danger'; b2.onclick = () => excluir(editId);
    b3.textContent = 'Cancelar'; b3.className = 'btn sec'; b3.onclick = fecharForm; b3.hidden = false;
  }
  atualizarSugestoes(); renderTipos(); abrir('ovForm');
  $('ovForm').querySelector('.sheet').scrollTop = 0;
  if (!dados.serial && novo) setTimeout(() => $('serial').focus(), 250);
}
function fecharForm() { fechar('ovForm'); editId = null; }

function salvar(proximo) {
  const d = { tipo: tipoSel, estado: estadoSel };
  CAMPOS.forEach(c => d[c] = $(c).value.trim());
  d.serial = d.serial.toUpperCase();
  const qtdModo = modoQtd();
  d.condicao = TC.includes(tipoSel) ? condSel : '';
  if (TC.includes(tipoSel) && !condSel) { toast('Escolha a condição: Novo ou Usado', 'warn'); return; }
  if (!(d.marca || d.modelo)) { toast('Escolha o modelo', 'warn'); return; }
  if (d.modelo === NAO_CAD && !d.marca && !d.obs) { toast('Descreva o modelo na observação', 'warn'); $('obs').focus(); return; }
  if (qtdModo) {
    d.serial = ''; d.qtd = parseInt($('fQtd').value) || 0;
    if (d.qtd < 1) { toast('Informe a quantidade', 'warn'); return; }
    if (!(d.marca || d.modelo)) { toast('Escolha o modelo', 'warn'); return; }
  } else {
    d.qtd = 1;
    if (!d.serial && !d.patrimonio) { toast('Informe o número de série', 'warn'); $('serial').focus(); return; }
  }
  const novo = !editId;
  if (novo && qtdModo && somarContagem(d)) { fecharForm(); return; }
  const continua = novo && proximo && $('chkRepetir').checked;
  if (continua && !(d.marca || d.modelo)) { toast('Escolha o modelo para a leitura contínua', 'warn'); return; }
  if (continua && d.modelo === NAO_CAD) { toast('Leitura contínua só com modelo do catálogo', 'warn'); return; }
  const repetido = d.serial && itens.some(i => i.id !== editId && (i.serial || '').toUpperCase() === d.serial);
  if (repetido && !confirm(`O serial ${d.serial} já está na lista.\nSalvar mesmo assim?`)) return;

  if (continua) {
    const obsFixa = $('obsFixa').value.trim(); LS.set('obsFixa', obsFixa);
    if (obsFixa && !d.obs.includes(obsFixa)) d.obs = [obsFixa, d.obs].filter(Boolean).join(' · ');
    SEQ = { tipo: d.tipo, marca: d.marca, modelo: d.modelo, estado: d.estado, condicao: d.condicao, obsFixa, n: 1 }; LS.set('seq', SEQ);
  }
  if (novo) itens.unshift({ id: novoId(), lidoEm: agoraBR(), ...d });
  else Object.assign(itens.find(i => i.id === editId), d);
  LS.set('ultimoTipo', tipoSel);
  ultimoSalvo = { serial: d.serial, t: Date.now() };
  persistir(); fecharForm();
  toast(novo ? `Salvo ✔  ${itens.length} na lista` : 'Alterado ✔');
  if (proximo && !qtdModo) setTimeout(abrirScanner, 250);
}
// Mesmo modelo + condição + estado já contado (e ainda não enviado) → soma em vez de duplicar
function somarContagem(d) {
  const ex = itens.find(i => !i.serial && i.tipo === d.tipo && i.marca === d.marca && i.modelo === d.modelo && (i.condicao || '') === (d.condicao || '') && i.estado === d.estado
    && (d.modelo !== NAO_CAD || (i.obs || '') === (d.obs || '')));
  if (!ex) return false;
  const antes = qtdDe(ex); ex.qtd = antes + d.qtd;
  if (d.obs && d.modelo !== NAO_CAD) ex.obs = [ex.obs, d.obs].filter(Boolean).join(' · ');
  ex.lidoEm = agoraBR(); persistir();
  toast(`Somado: já tinha ${antes}, agora ${ex.qtd}`);
  return true;
}
const configOk = () => !!(cfg.tecnico && cfg.localidade && LOCALIDADES.includes(cfg.localidade));
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function editar(id) { abrirForm(itens.find(i => i.id === id)); }
function excluir(id) {
  const i = itens.find(x => x.id === id); if (!i) return;
  if (!confirm(`Excluir ${i.tipo} ${i.serial || i.patrimonio}?`)) return;
  itens = itens.filter(x => x.id !== id); persistir(); fecharForm(); toast('Excluído', 'warn');
}
function agoraBR() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* ========= SCANNER =========
   Câmera própria em alta resolução + foco contínuo + zoom, e leitura só da área da moldura.
   Só aceita o código que estiver DENTRO da moldura, mais perto do centro, e parado por ~0,8 s (ou ao tocar nele). */
const FORMATOS = ['code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'codabar', 'qr_code', 'data_matrix'];
const SC = {
  stream: null, track: null, ativo: false, detector: null, canvas: document.createElement('canvas'),
  cand: '', candDesde: 0, candVisto: 0, roi: null, lanterna: false, cameras: [], camIdx: 0
};
const TEMPO_CONFIRMA = 800;   // ms parado no mesmo código para aceitar sozinho

function lerCampo(campo) { campoAlvo = campo; fechar('ovForm'); abrirScanner(); }

async function obterDetector() {
  if (SC.detector) return SC.detector;
  if ('BarcodeDetector' in window) {               // Android/Chrome: leitor nativo (ML Kit)
    try {
      const sup = await BarcodeDetector.getSupportedFormats();
      if (sup.includes('code_128')) return SC.detector = new BarcodeDetector({ formats: FORMATOS.filter(f => sup.includes(f)) });
    } catch (e) { }
  }
  if (window.BarcodeDetectionAPI)                   // iPhone e outros: ZXing-C++ em WebAssembly
    return SC.detector = new BarcodeDetectionAPI.BarcodeDetector({ formats: FORMATOS });
  throw new Error('leitor indisponível');
}

async function abrirScanner() {
  if (!configOk()) { abrirConfig(); toast('Escolha seu nome e a localidade primeiro', 'warn'); return; }
  $('scanTitulo').textContent = campoAlvo === 'patrimonio' ? 'Leia a etiqueta de patrimônio' : (SEQ && !campoAlvo) ? 'Leitura contínua' : 'Aponte para o código de barras';
  atualizarSeqBar(); SC.pausado = false;
  SC.ignorar = (ultimoSalvo && Date.now() - ultimoSalvo.t < 15000) ? ultimoSalvo.serial : '';
  abrir('ovScan');
  try { await obterDetector(); }
  catch (e) { fecharScanner(); toast('Leitor não carregou. Verifique a internet.', 'err'); return; }
  try { await ligarCamera(LS.get('camId', null)); }
  catch (e) { fecharScanner(); toast('Não foi possível abrir a câmera. Permita o acesso nas configurações.', 'err'); return; }
  SC.ativo = true; limparCandidato();
  loopLeitura();
}

async function ligarCamera(deviceId) {
  pararCamera();
  const video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  if (deviceId) video.deviceId = { exact: deviceId }; else video.facingMode = { ideal: 'environment' };
  try { SC.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video }); }
  catch (e) { if (!deviceId) throw e; LS.set('camId', null); return ligarCamera(null); }
  SC.track = SC.stream.getVideoTracks()[0];
  const v = $('video'); v.srcObject = SC.stream; await v.play().catch(() => { });

  // Lista câmeras traseiras (Android costuma ter várias: principal, grande angular, macro…)
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const tras = devs.filter(d => !/front|frontal|user|facetime/i.test(d.label));
    SC.cameras = tras.length ? tras : devs;
    SC.camIdx = Math.max(0, SC.cameras.findIndex(d => d.deviceId === SC.track.getSettings().deviceId));
    // Na primeira vez no Android, prefere a câmera principal ("camera2 0")
    if (!deviceId && !LS.get('camId', null)) {
      const principal = SC.cameras.find(d => /camera2 0\b|camera 0\b/i.test(d.label));
      if (principal && principal.deviceId !== SC.track.getSettings().deviceId) return ligarCamera(principal.deviceId);
    }
  } catch (e) { }
  $('btnCam').hidden = SC.cameras.length < 2;

  // Foco contínuo, zoom inicial e lanterna (quando o aparelho permite)
  const caps = SC.track.getCapabilities ? SC.track.getCapabilities() : {};
  const adv = [];
  if ((caps.focusMode || []).includes('continuous')) adv.push({ focusMode: 'continuous' });
  if (caps.zoom && caps.zoom.max > 1) {
    const max = Math.min(caps.zoom.max, 6), ini = Math.min(Math.max(caps.zoom.min, LS.get('zoom', 1.8)), max);
    const z = $('zoom'); z.min = caps.zoom.min; z.max = max; z.step = caps.zoom.step || 0.1; z.value = ini;
    $('zoomMax').textContent = Math.round(max) + '×'; $('zoomBox').hidden = false;
    adv.push({ zoom: ini });
  } else $('zoomBox').hidden = true;
  if (adv.length) await SC.track.applyConstraints({ advanced: adv }).catch(() => { });
  $('btnTorch').hidden = !caps.torch; SC.lanterna = false; $('btnTorch').classList.remove('on');
}

function pararCamera() {
  if (SC.stream) SC.stream.getTracks().forEach(t => t.stop());
  SC.stream = null; SC.track = null; $('video').srcObject = null;
}

// Recorta a área da moldura (em pixels reais do vídeo) e lê só ela — mais rápido e mais preciso
function recortar() {
  const v = $('video'), vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh) return null;
  let sx, sy, sw, sh, bx, by, bw, bh;
  {
    const cam = $('cam').getBoundingClientRect(), box = $('scanBox').getBoundingClientRect();
    const esc = Math.max(cam.width / vw, cam.height / vh);            // object-fit: cover
    const ox = (cam.width - vw * esc) / 2, oy = (cam.height - vh * esc) / 2;
    const mx = box.width * 0.08, my = box.height * 0.35;                   // folga ao redor da moldura
    sx = Math.max(0, (box.left - cam.left - mx - ox) / esc);
    sy = Math.max(0, (box.top - cam.top - my - oy) / esc);
    sw = Math.min(vw - sx, (box.width + 2 * mx) / esc);
    sh = Math.min(vh - sy, (box.height + 2 * my) / esc);
    bx = (box.left - cam.left - ox) / esc; by = (box.top - cam.top - oy) / esc;   // moldura em pixels do vídeo
    bw = box.width / esc; bh = box.height / esc;
  }
  const k = Math.min(1, 1600 / sw);                                     // limita tamanho para ficar rápido
  const c = SC.canvas; c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
  SC.roi = { x0: (bx - sx) * k, y0: (by - sy) * k, x1: (bx - sx + bw) * k, y1: (by - sy + bh) * k };
  return c;
}

// Escolhe o código cujo centro está DENTRO da moldura e mais perto do centro dela
function escolher(res) {
  const r = SC.roi; if (!r) return null;
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  let melhor = null, dist = Infinity;
  res.forEach(b => {
    const val = (b.rawValue || '').trim(); if (!val) return;
    const bb = b.boundingBox || {}; const mx = bb.x + bb.width / 2, my = bb.y + bb.height / 2;
    if (!(mx >= r.x0 && mx <= r.x1 && my >= r.y0 && my <= r.y1)) return;
    const d = Math.hypot(mx - cx, my - cy);
    if (d < dist) { dist = d; melhor = { val, format: b.format }; }
  });
  return melhor;
}
function limparCandidato() {
  SC.cand = ''; SC.candDesde = 0; SC.candVisto = 0;
  $('scanCand').hidden = true; $('scanBox').classList.remove('hit'); $('candBar').style.width = '0';
}
function usarCandidato() { if (SC.cand) aoLer(SC.cand); }

async function loopLeitura() {
  if (!SC.ativo) return;
  if (SC.pausado) { setTimeout(loopLeitura, 150); return; }
  try {
    const img = recortar();
    const agora = Date.now();
    if (img) {
      let alvo = escolher(await SC.detector.detect(img));
      if (alvo && SC.ignorar && alvo.val.toUpperCase() === SC.ignorar.toUpperCase()) alvo = null;                           // item que acabou de ser salvo
      if (alvo) {
        if (alvo.val !== SC.cand) { SC.cand = alvo.val; SC.candDesde = agora; }   // código novo: recomeça a contagem
        SC.candVisto = agora;
        $('candTxt').textContent = alvo.val; $('scanCand').hidden = false; $('scanBox').classList.add('hit');
        const prog = Math.min(1, (agora - SC.candDesde) / TEMPO_CONFIRMA);
        $('candBar').style.width = (prog * 100) + '%';
        if (prog >= 1) aoLer(alvo.val);
      } else if (SC.cand && agora - SC.candVisto > 450) {
        limparCandidato();                                                        // saiu da moldura: zera
      }
    }
  } catch (e) { }
  setTimeout(loopLeitura, 50);
}

function aoLer(codigo) {
  if (!SC.ativo || SC.pausado) return;
  if (SEQ && !campoAlvo) { salvarSeq(codigo.trim()); return; }
  SC.ativo = false;
  const alvo = campoAlvo; campoAlvo = null;
  beep(); fecharScanner();
  if (alvo) {
    abrir('ovForm'); $(alvo).value = alvo === 'serial' ? codigo.toUpperCase() : codigo;
    toast('Lido: ' + codigo);
  } else {
    const ja = itens.find(i => (i.serial || '').toUpperCase() === codigo.toUpperCase());
    if (ja) toast('⚠ Esse serial já foi lido antes', 'warn');
    abrirForm({ serial: codigo.toUpperCase() });
  }
}

async function aplicarZoom(z) {
  LS.set('zoom', Number(z));
  if (SC.track) await SC.track.applyConstraints({ advanced: [{ zoom: Number(z) }] }).catch(() => { });
}
async function refocar() {                                               // toque na tela: força novo foco
  if (!SC.track) return;
  const modos = (SC.track.getCapabilities?.().focusMode) || [];
  if (modos.includes('single-shot')) await SC.track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] }).catch(() => { });
  if (modos.includes('continuous')) setTimeout(() => SC.track && SC.track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { }), 900);
  $('scanTip').textContent = 'Focando…'; setTimeout(() => $('scanTip').textContent = 'Mantenha o código dentro da moldura · toque na tela para focar', 1200);
}
async function alternarLanterna() {
  if (!SC.track) return;
  SC.lanterna = !SC.lanterna;
  await SC.track.applyConstraints({ advanced: [{ torch: SC.lanterna }] }).catch(() => { });
  $('btnTorch').classList.toggle('on', SC.lanterna);
}
async function trocarCamera() {
  if (SC.cameras.length < 2) return;
  const prox = SC.cameras[(SC.camIdx + 1) % SC.cameras.length];
  LS.set('camId', prox.deviceId);
  try { await ligarCamera(prox.deviceId); toast('Câmera ' + ((SC.camIdx || 0) + 1) + ' de ' + SC.cameras.length); }
  catch (e) { toast('Não foi possível trocar de câmera', 'err'); }
}
function fecharScanner() {
  SC.ativo = false; SC.pausado = false; fechar('ovScan'); pararCamera(); limparCandidato();
  $('seqSalvo').hidden = true; $('obsPop').hidden = true;
  if (SEQ && SEQ.doAdicionar) { SEQ = null; if ($('ovAdd').classList.contains('show')) renderAddItem(); }
  render();
  if (campoAlvo && !$('ovForm').classList.contains('show')) { abrir('ovForm'); campoAlvo = null; }
}

/* --- Leitura contínua --- */
function atualizarSeqBar() {
  const on = !!SEQ && !campoAlvo;
  $('seqBar').hidden = !on;
  $('seqBar').querySelector('button').hidden = !!(SEQ && SEQ.doAdicionar);          // "Trocar modelo" não se aplica no Adicionar
  $('seqBar').querySelectorAll('button')[1].textContent = (SEQ && SEQ.doAdicionar) ? 'Concluir' : 'Encerrar';
  if (on) { $('sbDesc').textContent = `${descModelo(SEQ)}${SEQ.condicao ? ' · ' + SEQ.condicao : ''} · ${SEQ.estado}`; $('sbCount').textContent = SEQ.n || 0; }
}
function salvarSeq(codigo) {
  const serial = codigo.toUpperCase();
  limparCandidato(); SC.ignorar = codigo;
  if (itens.some(i => (i.serial || '').toUpperCase() === serial)) {
    toast(`Já lido: ${serial}`, 'warn'); if (navigator.vibrate) navigator.vibrate([60, 60, 60]); return;
  }
  const item = {
    id: novoId(), lidoEm: agoraBR(), tipo: SEQ.tipo, estado: SEQ.estado, serial, patrimonio: '',
    marca: SEQ.marca, modelo: SEQ.modelo, obs: SEQ.obsFixa || '', condicao: SEQ.condicao || '', qtd: 1
  };
  itens.unshift(item); SEQ.n = (SEQ.n || 0) + 1; LS.set('itens', itens);
  if (SEQ.doAdicionar) AD.agora.unshift(item.id); else LS.set('seq', SEQ);
  beep(); SC.ultimoId = item.id; atualizarSeqBar();
  $('ssSerial').textContent = '✔ ' + serial;
  $('ssModelo').textContent = `${descModelo(item)} · ${itens.length} na lista`;
  $('seqSalvo').hidden = false;
  clearTimeout(SC._salvo); SC._salvo = setTimeout(() => $('seqSalvo').hidden = true, 4000);
}
function obsUltimo() {
  const i = itens.find(x => x.id === SC.ultimoId); if (!i) return;
  clearTimeout(SC._salvo); $('seqSalvo').hidden = true;
  SC.pausado = true; $('opSerial').textContent = i.serial; $('opTxt').value = '';
  $('obsPop').hidden = false; setTimeout(() => $('opTxt').focus(), 50);
}
function fecharObsPop() { $('obsPop').hidden = true; SC.pausado = false; }
function salvarObsPop() {
  const i = itens.find(x => x.id === SC.ultimoId), t = $('opTxt').value.trim();
  if (i && t) { i.obs = [i.obs, t].filter(Boolean).join(' · '); LS.set('itens', itens); toast('Observação salva'); }
  fecharObsPop();
}
function desfazerUltimo() {
  const antes = itens.length;
  itens = itens.filter(x => x.id !== SC.ultimoId);
  if (itens.length < antes && SEQ) { SEQ.n = Math.max(0, (SEQ.n || 1) - 1); LS.set('seq', SEQ); }
  LS.set('itens', itens); clearTimeout(SC._salvo); $('seqSalvo').hidden = true; atualizarSeqBar();
  toast('Leitura desfeita', 'warn');
}
function trocarModeloSeq() {
  SEQ = null; LS.set('seq', null); LS.set('repetir', true); atualizarSeqBar();
  $('scanTitulo').textContent = 'Aponte para o código de barras';
  toast('Leia o próximo item e escolha o novo modelo');
}
function encerrarSeq() {
  if (SEQ && SEQ.doAdicionar) { fecharScanner(); return; }
  SEQ = null; LS.set('seq', null); LS.set('repetir', false);
  if ($('ovScan').classList.contains('show')) fecharScanner(); else render();
  toast('Leitura contínua encerrada');
}

// Pré-carrega o leitor do iPhone para o 1º scan ser rápido
window.addEventListener('load', () => {
  if (!('BarcodeDetector' in window) && window.BarcodeDetectionAPI) {
    try { BarcodeDetectionAPI.prepareZXingModule({ fireImmediately: true }); } catch (e) { }
  }
});

/* ========= ADICIONAR: tipo → modelo → serial ou quantidade =========
   O técnico só escolhe o que tem na mão. O config.js decide:
   modelo em MODELOS_QUANTIDADE → contagem; senão → número de série (digitar ou escanear). */
let AD = { tipo: '', nome: '', cond: '', estado: ESTADO_INI, agora: [] };
const tiposComModelo = () => TIPOS.filter(([t]) => (CATALOGO[t] || []).length);
function resumoModelo(tipo, nome) {
  const arr = itens.filter(i => i.tipo === tipo && nomeCat(i) === nome);
  if (!arr.length) return '';
  if (!MQ.includes(nome)) return `${arr.length} lido${arr.length > 1 ? 's' : ''}`;
  const por = {}; arr.forEach(i => { const k = i.condicao || 'un.'; por[k] = (por[k] || 0) + qtdDe(i); });
  return Object.entries(por).map(([k, n]) => k === 'un.' ? `${n} un.` : `${n} ${k.toLowerCase()}${n > 1 ? 's' : ''}`).join(' · ');
}
function abrirAdd() {
  if (!configOk()) { abrirConfig(); toast('Escolha seu nome e a localidade primeiro', 'warn'); return; }
  AD = { tipo: '', nome: '', cond: '', estado: ESTADO_INI, agora: [] };
  addPasso('tipo'); abrir('ovAdd');
}
function fecharAdd() { fechar('ovAdd'); render(); }
function addPasso(p) {
  $('aPTipo').hidden = p !== 'tipo'; $('aPModelo').hidden = p !== 'modelo'; $('aPItem').hidden = p !== 'item';
  if (p === 'tipo') {
    $('aTipos').innerHTML = tiposComModelo().map(([t, i]) => {
      const n = totalItens(itens.filter(x => x.tipo === t));
      return `<button class="tbtn" onclick="AD.tipo='${t}';addPasso('modelo')"><i>${i}</i><b>${esc(t)}</b>${n ? `<small>${n} na lista</small>` : ''}</button>`;
    }).join('');
  }
  if (p === 'modelo') {
    $('aTipoTit').textContent = `${icone(AD.tipo)} ${AD.tipo}`;
    $('aModelos').innerHTML = (CATALOGO[AD.tipo] || []).map((m, k) => {
      const r = resumoModelo(AD.tipo, m), cont = MQ.includes(m);
      return `<button class="ccard ${r ? 'feito' : ''}" onclick="addModelo(${k})"><b>${esc(m)}</b>
        <small><span class="modo ${cont ? 'q' : 's'}">${cont ? 'contagem' : 'com serial'}</span>${r ? ' · ' + r : ''}</small></button>`;
    }).join('');
  }
  if (p === 'item') renderAddItem();
  $('ovAdd').querySelector('.sheet').scrollTop = 0;
}
function addModelo(k) {
  AD.nome = CATALOGO[AD.tipo][k]; AD.cond = ''; AD.estado = ESTADO_INI; AD.agora = [];
  $('aSerial').value = ''; $('aQtd').value = ''; $('aObs').value = ''; $('aBoxObs').hidden = true; $('aBtnObs').hidden = false;
  addPasso('item');
}
const addContado = () => MQ.includes(AD.nome);
function renderAddItem() {
  const cont = addContado();
  $('aIco').textContent = icone(AD.tipo); $('aModeloTit').textContent = AD.nome;
  $('aModo').textContent = AD.tipo + (cont ? ' · sem número de série (contagem)' : ' · com número de série');
  $('aBoxCond').hidden = !TC.includes(AD.tipo);
  $('aCond').innerHTML = CONDICOES.map(c => `<button class="${c === AD.cond ? 'on' : ''}" onclick="AD.cond='${c}';renderAddItem()">${c}</button>`).join('');
  $('aEstados').innerHTML = ESTADOS.map(e => `<button class="${e === AD.estado ? 'on' : ''}" onclick="AD.estado='${e}';renderAddItem()">${e}</button>`).join('');
  $('aSerialBox').hidden = cont; $('aQtdBox').hidden = !cont;
  if (cont) {
    const ja = resumoModelo(AD.tipo, AD.nome);
    $('aInfo').innerHTML = ja ? `Já contado nesta lista: <b>${ja}</b>. Com a mesma condição e estado, a quantidade é <b>somada</b>.` : '';
    $('aBtnFim').textContent = 'Salvar contagem';
  } else {
    AD.agora = AD.agora.filter(id => itens.some(i => i.id === id));
    const lista = AD.agora.map(id => itens.find(i => i.id === id));
    $('aLista').innerHTML = lista.length ? `<div class="al-tit">Adicionados agora <b>${lista.length}</b></div>` +
      lista.map(i => `<div class="al-item"><span class="mono">${esc(i.serial)}</span><button onclick="addDesfazer('${i.id}')" aria-label="Remover">✕</button></div>`).join('') : '';
    $('aBtnFim').textContent = lista.length ? `Concluir · ${lista.length} adicionado${lista.length > 1 ? 's' : ''}` : 'Concluir';
  }
}
function condOk() {
  if (TC.includes(AD.tipo) && !AD.cond) { toast('Escolha a condição: Novo ou Usado', 'warn'); return false; }
  return true;
}
function addNovoSerial(serial, silencioso) {
  serial = (serial || '').trim().toUpperCase();
  if (!serial) { if (!silencioso) toast('Digite o número de série', 'warn'); return false; }
  if (itens.some(i => (i.serial || '').toUpperCase() === serial)) {
    toast(`Já está na lista: ${serial}`, 'warn'); if (navigator.vibrate) navigator.vibrate([60, 60, 60]);
    if ($('aSerial').value.trim().toUpperCase() === serial) $('aSerial').value = '';
    return false;
  }
  const [marca, ...resto] = AD.nome.split(' ');
  const item = {
    id: novoId(), lidoEm: agoraBR(), tipo: AD.tipo, marca, modelo: resto.join(' '), estado: AD.estado,
    condicao: TC.includes(AD.tipo) ? AD.cond : '', serial, patrimonio: '', obs: $('aObs').value.trim(), qtd: 1
  };
  itens.unshift(item); AD.agora.unshift(item.id); LS.set('itens', itens);
  return item;
}
function addSerialDigitado() {
  if (!condOk()) return;
  const it = addNovoSerial($('aSerial').value);
  if (!it) return;
  beep(); toast(`✔ ${it.serial}`); $('aSerial').value = ''; renderAddItem(); $('aSerial').focus();
}
function addEscanear() {
  if (!condOk()) return;
  const [marca, ...resto] = AD.nome.split(' ');
  SEQ = {
    tipo: AD.tipo, marca, modelo: resto.join(' '), estado: AD.estado, condicao: TC.includes(AD.tipo) ? AD.cond : '',
    obsFixa: $('aObs').value.trim(), n: AD.agora.length, doAdicionar: true
  };
  abrirScanner();
}
function addDesfazer(id) {
  itens = itens.filter(i => i.id !== id); AD.agora = AD.agora.filter(x => x !== id); persistir(); renderAddItem();
}
function addConcluir() {
  if (!addContado()) {
    const n = AD.agora.length;
    if ($('aSerial').value.trim()) { if (!condOk()) return; const it = addNovoSerial($('aSerial').value); if (it) { beep(); $('aSerial').value = ''; } }
    fecharAdd(); if (n || AD.agora.length) toast(`✔ ${AD.agora.length} ${AD.nome} adicionado${AD.agora.length > 1 ? 's' : ''}`);
    return;
  }
  if (!condOk()) return;
  const qtd = parseInt($('aQtd').value) || 0;
  if (qtd < 1) { toast('Informe a quantidade', 'warn'); return; }
  const [marca, ...resto] = AD.nome.split(' ');
  const d = {
    tipo: AD.tipo, marca, modelo: resto.join(' '), condicao: TC.includes(AD.tipo) ? AD.cond : '', estado: AD.estado,
    qtd, serial: '', patrimonio: '', obs: $('aObs').value.trim()
  };
  if (!somarContagem(d)) { itens.unshift({ id: novoId(), lidoEm: agoraBR(), ...d }); persistir(); toast(`✔ ${AD.nome} · ${d.condicao ? d.condicao + ' · ' : ''}${qtd} un.`); }
  beep(); addPasso('modelo');
}
// Botão "Digitar" dentro da câmera: volta para o campo de serial (ou abre o formulário fora do Adicionar)
function digitarDoScanner() {
  const doAdd = SEQ && SEQ.doAdicionar;
  fecharScanner();
  if (doAdd) setTimeout(() => $('aSerial').focus(), 200); else abrirForm();
}

/* ========= CONFIG ========= */
function abrirConfig() {
  $('cTecnico').value = cfg.tecnico;
  $('cLocalidade').innerHTML = '<option value="">Selecione…</option>' +
    LOCALIDADES.map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
  $('cLocalidade').value = cfg.localidade;
  abrir('ovConfig');
}
function salvarConfig() {
  const t = $('cTecnico').value.trim(), l = $('cLocalidade').value;
  if (!t || !l) { toast('Preencha técnico e localidade', 'warn'); return; }
  cfg = { tecnico: t, localidade: l, api: API_PADRAO }; LS.set('cfg', cfg);
  fechar('ovConfig'); render(); toast('Configuração salva');
}
async function testarConexao() {
  const a = API_PADRAO;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(a)) { toast('URL do Apps Script não configurada no código', 'warn'); return; }
  try {
    const r = await fetch(a); const j = await r.json();
    j.ok ? toast(`Conectado à planilha "${j.planilha}" ✔`) : toast('Resposta inesperada', 'err');
  } catch (e) { toast('Não conectou. Confira a implantação (acesso: Qualquer pessoa).', 'err'); }
}

/* ========= ENVIO ========= */
function confirmarEnvio() {
  if (!itens.length) return;
  if (!cfg.localidade) { abrirConfig(); toast('Selecione a localidade', 'warn'); return; }
  const cont = {}; itens.forEach(i => cont[i.tipo] = (cont[i.tipo] || 0) + qtdDe(i));
  const dupN = Object.values(contarDuplicados()).filter(n => n > 1).length;
  $('envioResumo').textContent = `${totalItens(itens)} itens · ${cfg.tecnico} · ${cfg.localidade}` + (dupN ? ` · ⚠ ${dupN} serial(is) duplicado(s)` : '');
  $('envioTipos').innerHTML = Object.entries(cont).map(([t, n]) => `<div><span>${icone(t)} ${t}</span><b>${n}</b></div>`).join('');
  abrir('ovEnvio');
}
async function enviar() {
  const btn = $('btnConfirmar'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Enviando…';
  const lote = (cfg.localidade.normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'INV') + '-' + Date.now().toString(36).toUpperCase();
  const corpo = { lote, tecnico: cfg.tecnico, localidade: cfg.localidade, itens: itens.map(({ id, ...r }) => r) };
  try {
    const r = await fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro);
    hist.unshift({ lote, qtd: j.qtd, un: totalItens(itens), quando: agoraBR(), local: cfg.localidade }); LS.set('hist', hist.slice(0, 50));
    itens = []; persistir(); fechar('ovEnvio');
    toast(`✔ ${j.qtd} itens enviados para a aba ${j.aba || cfg.localidade}`);
  } catch (e) {
    toast('Falha no envio. Seus itens continuam salvos — tente de novo.', 'err');
  } finally {
    btn.disabled = false; btn.innerHTML = '⬆ Confirmar envio';
  }
}

/* ========= EXTRAS ========= */
function abrirHist() {
  $('histLista').innerHTML = hist.length
    ? hist.map(h => `<div><span><b>${esc(h.lote)}</b><br><small style="color:var(--mut)">${esc(h.quando)} · ${esc(h.local)}</small></span><b>${nItens(h.un ?? h.qtd)}</b></div>`).join('')
    : '<p class="hint" style="padding:16px 0">Nenhum envio ainda.</p>';
  abrir('ovHist');
}
function exportarCSV() {
  if (!itens.length) { toast('Lista vazia', 'warn'); return; }
  const cols = ['tipo', 'patrimonio', 'serial', 'marca', 'modelo', 'condicao', 'qtd', 'estado', 'obs', 'lidoEm'];
  const linhas = [['Técnico', 'Localidade', ...cols].join(';'),
  ...itens.map(i => [cfg.tecnico, cfg.localidade, ...cols.map(c => i[c] || '')].map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'))];
  const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `inventario_${(cfg.localidade || 'local').replace(/\s+/g, '_')}_${Date.now()}.csv`; a.click();
}

$('busca').addEventListener('input', render);
/* ========= PAINEL DE RELATÓRIOS =========
   Visão geral (uma linha por localidade) → clique abre o detalhe da localidade.
   A lista item a item só aparece quando você busca, ou no Excel/PDF. */
const REL = { itens: [], tec: '', view: 'geral', local: null, det: null, buscaLocal: '', fTipo: '', fEstado: '', pagL: 0 };
let relBuscou = false;
const pad2 = n => String(n).padStart(2, '0');
const isoDe = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const hojeISO = (off = 0) => { const d = new Date(); d.setDate(d.getDate() - off); return isoDe(d); };
const isoBR = s => s ? s.split('-').reverse().join('/') : '';
const fmt = n => Number(n).toLocaleString('pt-BR');
const chaveSerial = i => (i.serial || '').trim().toUpperCase();
const IC_DOWN = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg>';
const IC_PRINT = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>';
const IC_CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
const IC_BACK = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>';

/* --- modo / login --- */
function setModo(m) {
  document.body.classList.toggle('modo-rel', m === 'rel');
  $('btnModo').textContent = m === 'rel' ? '📷' : '📊';
  $('btnModo').title = m === 'rel' ? 'Ir para o coletor' : 'Ir para relatórios';
  $('btnCfg').style.display = m === 'rel' ? 'none' : '';
  try { sessionStorage.setItem('inv_modo', m); } catch (e) { }
  if (m === 'rel') {
    $('quem').textContent = 'Painel de relatórios';
    if (sessionStorage.getItem('inv_senha') && !relBuscou) carregar(true);
  } else { render(); if (!configOk()) abrirConfig(); }
}
function trocarModo() { setModo(document.body.classList.contains('modo-rel') ? 'col' : 'rel'); }
function entrarRel() {
  const s = $('relSenha').value;
  if (!s) { toast('Digite a senha', 'warn'); return; }
  try { sessionStorage.setItem('inv_senha', s); } catch (e) { }
  carregar(true);
}
function verSenha() { const i = $('relSenha'); i.type = i.type === 'password' ? 'text' : 'password'; i.focus(); }
function sairRel() {
  try { sessionStorage.removeItem('inv_senha'); } catch (e) { }
  Object.assign(REL, { itens: [], view: 'geral', local: null, det: null });
  relBuscou = false; $('relSenha').value = ''; $('relView').innerHTML = ''; $('gRes').innerHTML = '';
  $('relApp').hidden = true; $('relLogin').hidden = false; document.body.classList.remove('logado');
}
function mostrarRelApp() { $('relLogin').hidden = true; $('relApp').hidden = false; document.body.classList.add('logado'); }

/* --- período (mês) --- */
function mesAtual() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
function limitesMes(v) { const [y, m] = v.split('-').map(Number); return { de: isoDe(new Date(y, m - 1, 1)), ate: isoDe(new Date(y, m, 0)) }; }
function nomeMes(v) { const [y, m] = v.split('-').map(Number); const t = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); }
function mudarMes(delta) {
  const [y, m] = ($('fMes').value || mesAtual()).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1); $('fMes').value = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  carregar();
}

/* --- servidor --- */
async function api(corpo) {
  const r = await fetch(API_PADRAO, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ senha: sessionStorage.getItem('inv_senha'), ...corpo })
  });
  const j = await r.json();
  if (!j.ok) {
    if (j.erro === 'senha') { sairRel(); toast('Senha incorreta', 'err'); }
    else if (j.erro === 'Lote vazio') { sairRel(); toast('Apps Script desatualizado: publique a nova versão do Code.gs', 'err'); }
    const e = new Error(j.erro); e.tratado = true; throw e;
  }
  return j;
}
function carregando() { $('relView').innerHTML = '<div class="doc carregando"><div class="spin"></div>Carregando…</div>'; }

async function carregar(login) {
  if (!sessionStorage.getItem('inv_senha')) return;
  if (!$('fMes').value) $('fMes').value = mesAtual();
  const btnE = $('btnEntrar'); btnE.disabled = true; btnE.innerHTML = '<span class="spin"></span> Verificando…';
  if (!login) carregando();
  try {
    const { de, ate } = limitesMes($('fMes').value);
    const j = await api({ acao: 'relatorio', de, ate, localidade: '' });
    mostrarRelApp(); relBuscou = true;
    REL.itens = j.itens || [];
    const tecs = [...new Set(REL.itens.map(i => i.tecnico).filter(Boolean))].sort();
    if (REL.tec && !tecs.includes(REL.tec)) REL.tec = '';
    $('fTec').innerHTML = '<option value="">Todos os técnicos</option>' + tecs.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
    $('fTec').value = REL.tec;
    if (REL.view === 'local' && REL.local) abrirLocal(REL.local); else renderGeral();
  } catch (e) {
    if (login) sairRel();
    if (!e.tratado) toast('Não foi possível carregar o relatório', 'err');
  } finally {
    btnE.disabled = false; btnE.innerHTML = 'Entrar';
  }
}

/* --- cálculos --- */
const porTec = lista => REL.tec ? lista.filter(i => i.tecnico === REL.tec) : lista;
function resumoLocal(lista) {
  const serC = {}; lista.forEach(i => { const k = chaveSerial(i); if (k) serC[k] = (serC[k] || 0) + 1; });
  const dups = new Set(Object.keys(serC).filter(k => serC[k] > 1));
  const est = k => totalItens(lista.filter(i => i.estado === k));
  const ult = lista.reduce((m, i) => (i.dia + i.recebido) > (m ? m.dia + m.recebido : '') ? i : m, null);
  return {
    n: totalItens(lista), dups, uso: est('Em uso'), estoque: est('Estoque'), defeito: est('Defeito'), descarte: est('Descarte'),
    ultimo: ult, tecnicos: [...new Set(lista.map(i => i.tecnico).filter(Boolean))].sort()
  };
}
function linhasGeral() {
  const itens = porTec(REL.itens);
  const locs = [...LOCALIDADES, ...[...new Set(itens.map(i => i.localidade))].filter(l => !LOCALIDADES.includes(l)).sort()];
  // Localidades com envio primeiro (na ordem do config), depois as sem envio
  return locs.map(l => ({ l, r: resumoLocal(itens.filter(i => i.localidade === l)) }))
    .sort((a, b) => (b.r.n ? 1 : 0) - (a.r.n ? 1 : 0));
}

/* --- VISÃO GERAL --- */
function renderAtual() { REL.view === 'local' ? renderLocal() : renderGeral(); }
// Tipos presentes no mês (na ordem do config), para as colunas da visão geral
function tiposDoMes(itens) {
  const tem = new Set(itens.map(i => i.tipo));
  return [...TIPOS.map(t => t[0]).filter(t => tem.has(t)), ...[...tem].filter(t => !TIPOS.some(x => x[0] === t)).sort()];
}
function renderGeral() {
  REL.view = 'geral'; REL.local = null; REL.det = null;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const itens = porTec(REL.itens), linhas = linhasGeral(), tipos = tiposDoMes(itens);
  const conta = (lista, t) => totalItens(lista.filter(i => i.tipo === t));
  const comEnvio = linhas.filter(x => x.r.n), semEnvio = linhas.filter(x => !x.r.n);
  const feitas = comEnvio.length, total = totalItens(itens);
  const defDesc = linhas.reduce((s, x) => s + x.r.defeito + x.r.descarte, 0);
  const modelos = new Set(itens.map(i => i.tipo + '|' + i.marca + ' ' + i.modelo)).size;
  $('relView').innerHTML = `<article class="doc">
    <div class="ov-head">
      <div>
        <div class="eyebrow">Inventário de ativos${REL.tec ? ' · técnico: ' + esc(REL.tec) : ''}</div>
        <h2>${esc(nomeMes($('fMes').value))}</h2>
      </div>
      <div class="doc-acts no-print">
        <button class="btn ok" onclick="excelGeral()" ${total ? '' : 'disabled'}>${IC_DOWN} Excel</button>
        <button class="btn ghost" onclick="window.print()">${IC_PRINT} PDF</button>
      </div>
    </div>
    <div class="kpis k4 ov-kpis">
      <div class="kpi main"><b>${fmt(total)}</b><span>ativos inventariados</span></div>
      <div class="kpi"><b>${feitas}<small> / ${linhas.length}</small></b><span>localidades com envio</span></div>
      <div class="kpi"><b>${fmt(modelos)}</b><span>modelos diferentes</span></div>
      <div class="kpi"><b>${fmt(defDesc)}</b><span>defeito / descarte</span></div>
    </div>
    <div class="tblwrap ovwrap" style="max-height:none;${feitas ? '' : 'display:none'}"><table class="ovt"><thead><tr><th>Localidade</th>${tipos.map(t => `<th class="num">${esc(t)}</th>`).join('')}<th class="num tot">Total</th><th>Último envio</th><th></th></tr></thead><tbody>` +
    comEnvio.map(({ l, r }) => {
      const li = itens.filter(i => i.localidade === l);
      const dup = r.dups.size ? `<span class="tagdup" title="${r.dups.size} serial(is) lido(s) mais de uma vez — veja no detalhe">⚠ ${r.dups.size}</span>` : '';
      return `<tr class="lrow ${r.n ? '' : 'vazio'}" onclick="abrirLocal('${esc(l).replace(/'/g, "\\'")}')">
        <td class="loc"><span class="lnome">${esc(l)}</span>${r.n ? dup : '<span class="semenvio">sem envio no mês</span>'}</td>
        ${tipos.map(t => { const n = conta(li, t); return `<td class="num">${n ? fmt(n) : '<span class="muted">—</span>'}</td>`; }).join('')}
        <td class="num tot">${r.n ? `<b>${fmt(r.n)}</b>` : '<span class="muted">—</span>'}</td>
        <td>${r.ultimo ? esc(r.ultimo.recebido) : '<span class="muted">—</span>'}</td><td class="chev">${IC_CHEV}</td></tr>`;
    }).join('') + (total ? `<tr class="totrow"><td>Total</td>${tipos.map(t => `<td class="num">${fmt(conta(itens, t))}</td>`).join('')}<td class="num tot">${fmt(total)}</td><td></td><td></td></tr>` : '') +
    `</tbody></table></div>
    ${!feitas ? '<div class="rel-vazio"><b>Nenhum envio neste mês</b>Escolha outro mês nas setas acima.</div>' : ''}
    ${semEnvio.length ? `<div class="sem-envio"><span class="se-tit">Sem envio no mês <b>${semEnvio.length}</b></span>
      <div class="se-lista">${semEnvio.map(({ l }) => `<button onclick="abrirLocal('${esc(l).replace(/'/g, "\\'")}')">${esc(l)}</button>`).join('')}</div></div>` : ''}
    <div class="doc-foot"><span>Inventário de Ativos · ${esc(nomeMes($('fMes').value))}</span><span>Gerado em ${esc(agoraBR().slice(0, 16))}</span></div>
  </article>`;
}

/* --- DETALHE DA LOCALIDADE --- */
// Voltar para a visão geral: botão, tecla Esc ou botão "voltar" do navegador/celular
function voltarGeral() {
  if (history.state && history.state.local) history.back(); else { renderGeral(); window.scrollTo({ top: 0 }); }
}
window.addEventListener('popstate', () => {
  if (!document.body.classList.contains('modo-rel')) return;
  if (history.state && history.state.local) abrirLocal(history.state.local, true);
  else if (REL.view === 'local') { renderGeral(); window.scrollTo({ top: 0 }); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && REL.view === 'local' && document.body.classList.contains('modo-rel') && !document.querySelector('.ov.show')) voltarGeral();
});

async function abrirLocal(l, semHistorico) {
  if (!semHistorico) history.pushState({ local: l }, '', location.pathname + location.search + '#' + encodeURIComponent(l));
  REL.view = 'local'; REL.local = l; Object.assign(REL, { buscaLocal: '', fTipo: '', fEstado: '', pagL: 0 }); carregando();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  try {
    const { de, ate } = limitesMes($('fMes').value);
    const j = await api({ acao: 'relatorio', de, ate, localidade: l });
    if (REL.local !== l) return;
    REL.det = { itens: j.itens || [], anterior: j.anterior || null };
    renderLocal();
  } catch (e) { if (!e.tratado) { toast('Não foi possível abrir a localidade', 'err'); renderGeral(); } }
}
function calcLocal() {
  const itens = porTec(REL.det.itens), r = resumoLocal(itens), ant = REL.det.anterior;
  const ordemTipo = t => { const k = TIPOS.findIndex(x => x[0] === t); return k < 0 ? 99 : k; };
  const lista = [...itens].sort((a, b) => ordemTipo(a.tipo) - ordemTipo(b.tipo) || (a.marca + a.modelo).localeCompare(b.marca + b.modelo) || chaveSerial(a).localeCompare(chaveSerial(b)));
  const porTipo = [...new Set(itens.map(i => i.tipo))].sort((a, b) => ordemTipo(a) - ordemTipo(b)).map(t => ({ t, n: totalItens(itens.filter(i => i.tipo === t)) }));
  const tecCont = r.tecnicos.map(t => ({ t, n: totalItens(itens.filter(i => i.tecnico === t)) })).sort((a, b) => b.n - a.n);
  let cmp = null;
  if (ant && !REL.tec) {
    const atual = new Map(), antes = new Map();
    itens.forEach(i => { const k = chaveSerial(i); if (k && !atual.has(k)) atual.set(k, i); });
    ant.itens.forEach(i => { const k = chaveSerial(i); if (k && !antes.has(k)) antes.set(k, i); });
    cmp = {
      de: ant.de, ate: ant.ate, totalAnt: antes.size,
      mantidos: [...atual.keys()].filter(k => antes.has(k)).length,
      novos: [...atual.entries()].filter(([k]) => !antes.has(k)).map(([, i]) => i),
      faltando: [...antes.entries()].filter(([k]) => !atual.has(k)).map(([, i]) => i)
    };
  }
  // Saldo por modelo (anterior x atual)
  const chaveMod = i => [i.tipo, ([i.marca, i.modelo].filter(Boolean).join(' ') || '(sem modelo)') + (i.condicao ? ` (${i.condicao})` : '')].join('|');
  const saldo = new Map();
  const somar = (lista, campo) => lista.forEach(i => { const k = chaveMod(i); const o = saldo.get(k) || { tipo: i.tipo, modelo: k.split('|')[1], ant: 0, atual: 0 }; o[campo] += qtdDe(i); saldo.set(k, o); });
  const unicos = arr => { const m = new Map(); arr.forEach(i => { const k = chaveSerial(i) || Math.random(); if (!m.has(k)) m.set(k, i); }); return [...m.values()]; };
  somar(unicos(itens), 'atual');
  if (cmp) somar(unicos(ant.itens), 'ant');
  const saldoLista = [...saldo.values()].map(o => ({ ...o, dif: o.atual - o.ant }))
    .sort((a, b) => ordemTipo(a.tipo) - ordemTipo(b.tipo) || a.modelo.localeCompare(b.modelo));
  return {
    r, lista, porTipo, tecCont, cmp, saldo: saldoLista,
    temPat: itens.some(i => i.patrimonio && i.patrimonio !== 'undefined')
  };
}
const periodoTxt = (de, ate) => de === ate ? isoBR(de) : `${isoBR(de)} a ${isoBR(ate)}`;
function badgeEstado(e) {
  const c = { 'Em uso': 'uso', 'Estoque': 'est', 'Defeito': 'def', 'Descarte': 'desc' }[e] || '';
  return `<span class="badge-e ${c}">${esc(e || '—')}</span>`;
}
function tabelaItens(arr, c, extra) {
  return `<div class="tblwrap" style="max-height:none"><table class="tbl"><thead><tr><th>Tipo</th><th>Marca / Modelo</th><th>Serial</th>${c.temPat ? '<th>Patrimônio</th>' : ''}<th>Estado</th><th>Técnico</th><th>Data</th>${extra ? '<th>Obs.</th>' : ''}</tr></thead><tbody>` +
    arr.map(i => `<tr class="${c.r.dups.has(chaveSerial(i)) ? 'dup' : ''}"><td>${esc(i.tipo)}</td><td>${esc([i.marca, i.modelo].filter(Boolean).join(' '))}</td><td class="mono">${i.serial ? esc(i.serial) : `<span class="un">${qtdDe(i)} un.</span>`}${c.r.dups.has(chaveSerial(i)) ? ' ⚠' : ''}</td>${c.temPat ? `<td class="mono">${esc(i.patrimonio)}</td>` : ''}<td>${badgeEstado(i.estado)}${i.condicao ? ` <span class="cond-tag">${esc(i.condicao)}</span>` : ''}</td><td>${esc(i.tecnico)}</td><td>${esc(i.recebido)}</td>${extra ? `<td>${esc(i.obs)}</td>` : ''}</tr>`).join('') +
    '</tbody></table></div>';
}
function tabelaDif(arr) {
  return `<table class="tbl"><thead><tr><th>Tipo</th><th>Marca / Modelo</th><th>Serial</th><th>Visto em</th></tr></thead><tbody>` +
    arr.map(i => `<tr><td>${esc(i.tipo)}</td><td>${esc([i.marca, i.modelo].filter(Boolean).join(' '))}</td><td class="mono">${esc(i.serial)}</td><td>${esc(i.recebido)}</td></tr>`).join('') + '</tbody></table>';
}

function renderLocal() {
  if (!REL.det) return;
  const c = calcLocal(), r = c.r, l = REL.local, mes = nomeMes($('fMes').value);
  REL._c = c;
  const voltar = `<div class="det-bar no-print">
      <button class="det-back" onclick="voltarGeral()" title="Voltar (Esc)">${IC_BACK}<span>Todas as localidades</span></button>
      <div class="det-crumb"><span>${esc(mes)}</span><span class="sep">/</span><b>${esc(l)}</b></div>
      <div class="det-acts">
        <button class="btn ok" onclick="excelLocal()" ${r.n ? '' : 'disabled'}>${IC_DOWN} Excel</button>
        <button class="btn ghost" onclick="pdfLocal()" ${r.n ? '' : 'disabled'}>${IC_PRINT} PDF</button>
      </div></div>`;
  const acoes = '';
  const cab = `<div class="doc-head">
      <div><div class="eyebrow">Relatório de inventário${REL.tec ? ' · técnico: ' + esc(REL.tec) : ''}</div><h2>${esc(l)}</h2>
        <div class="meta" style="text-transform:none">${esc(mes)}${r.ultimo ? ` &nbsp;·&nbsp; último envio <b>${esc(r.ultimo.recebido)}</b>` : ''}</div></div>${acoes}</div>`;

  if (!r.n) {
    $('relView').innerHTML = `<article class="doc">${voltar}${cab}<div class="rel-vazio"><b>Sem inventário neste mês</b>Nenhum ativo de ${esc(l)} foi enviado em ${esc(mes)}${REL.tec ? ' por ' + esc(REL.tec) : ''}.</div></article>`;
    return;
  }
  const maxT = Math.max(...c.porTipo.map(x => x.n));
  let cmpHtml;
  if (c.cmp) {
    cmpHtml = `<div class="cmp">
        <div class="ok"><b>${fmt(c.cmp.mantidos)}</b><span>permaneceram</span></div>
        <div class="novo"><b>${fmt(c.cmp.novos.length)}</b><span>entraram</span></div>
        <div class="falta"><b>${fmt(c.cmp.faltando.length)}</b><span>saíram</span></div></div>
      <div class="cmp-note">Comparado com o inventário de <b>${esc(periodoTxt(c.cmp.de, c.cmp.ate))}</b> (${fmt(c.cmp.totalAnt)} ativos).</div>
      ${c.cmp.faltando.length ? `<button class="lnk no-print" onclick="verDif('faltando')">Ver o que saiu (${c.cmp.faltando.length}) ›</button>` : ''}
      ${c.cmp.novos.length ? `<button class="lnk no-print" style="margin-left:14px" onclick="verDif('novos')">Ver o que entrou (${c.cmp.novos.length}) ›</button>` : ''}`;
  } else {
    cmpHtml = `<div class="cmp-note">${REL.tec ? 'A comparação considera a equipe toda. Escolha "Todos os técnicos" para ver.' : 'Não há inventário anterior desta localidade. Este passa a ser a referência.'}</div>`;
  }

  $('relView').innerHTML = `<article class="doc">${voltar}${cab}
    <div class="kpis k4">
      <div class="kpi main"><b>${fmt(r.n)}</b><span>ativos inventariados</span></div>
      <div class="kpi"><b>${fmt(c.saldo.length)}</b><span>modelos diferentes</span></div>
      <div class="kpi bad"><b>${fmt(r.defeito + r.descarte)}</b><span>defeito / descarte</span></div>
      <div class="kpi warn"><b>${fmt(r.dups.size)}</b><span>seriais duplicados</span></div>
    </div>
    <div class="doc-grid">
      <section><h3>Comparação com o inventário anterior</h3>${cmpHtml}</section>
      <section><h3>Equipe</h3><div class="equipe">${c.tecCont.map(x => `<div><span>${esc(x.t)}</span><b>${fmt(x.n)}</b></div>`).join('')}</div></section>
    </div>
    <div id="difBox"></div>
    ${saldoHtml(c)}
    <section class="no-print">
      <div class="sec-head"><h3>Ativos inventariados</h3>
        <div class="tools">
          <select id="locEstado" onchange="REL.fEstado=this.value;REL.pagL=0;renderItensLocal()">
            <option value="">Todos os estados</option>${ESTADOS.map(e => `<option ${REL.fEstado === e ? 'selected' : ''}>${e}</option>`).join('')}
          </select>
          <input id="locBusca" placeholder="Buscar serial, modelo, técnico…" value="${esc(REL.buscaLocal)}" oninput="REL.buscaLocal=this.value;REL.pagL=0;renderItensLocal()">
        </div>
      </div>
      <div class="filters" id="locTipos"></div>
      <div id="locRes"></div>
    </section>
    <div class="print-only" id="printLista"></div>
    <div class="sign"><div>Responsável pelo inventário</div><div>Gestor de TI</div></div>
    <div class="doc-foot"><span>Inventário de Ativos · ${esc(l)} · ${esc(mes)}</span><span>Gerado em ${esc(agoraBR().slice(0, 16))}</span></div>
  </article>`;
  renderItensLocal();
}
function saldoHtml(c) {
  if (!c.saldo.length) return '';
  const sinal = d => d > 0 ? `<b class="pos">+${fmt(d)}</b>` : d < 0 ? `<b class="neg">−${fmt(-d)}</b>` : '<span class="muted">0</span>';
  const corpo = c.cmp
    ? `<thead><tr><th>Tipo</th><th>Modelo</th><th class="num">Anterior</th><th class="num">Atual</th><th class="num">Diferença</th></tr></thead><tbody>` +
    c.saldo.map(x => `<tr><td>${esc(x.tipo)}</td><td>${esc(x.modelo)}</td><td class="num">${fmt(x.ant)}</td><td class="num"><b>${fmt(x.atual)}</b></td><td class="num">${sinal(x.dif)}</td></tr>`).join('')
    : `<thead><tr><th>Tipo</th><th>Modelo</th><th class="num">Quantidade</th></tr></thead><tbody>` +
    c.saldo.map(x => `<tr><td>${esc(x.tipo)}</td><td>${esc(x.modelo)}</td><td class="num"><b>${fmt(x.atual)}</b></td></tr>`).join('');
  return `<section><h3>${c.cmp ? 'Saldo por modelo · anterior × atual' : 'Quantidade por modelo'}</h3><div class="scrollbox saldo"><table class="tbl">${corpo}</tbody></table></div></section>`;
}
function verDif(tipo) {
  const c = REL._c, arr = c.cmp[tipo];
  const titulo = tipo === 'faltando' ? 'Saíram desde o último inventário' : 'Entraram desde o último inventário';
  $('difBox').innerHTML = `<section><div class="sec-head"><h3>${titulo} (${arr.length})</h3><button class="lnk no-print" style="margin:0" onclick="$('difBox').innerHTML=''">Fechar ✕</button></div><div class="scrollbox">${tabelaDif(arr)}</div></section>`;
  $('difBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
const POR_PAG_LOCAL = 25;
function renderItensLocal() {
  const c = REL._c, box = $('locRes'); if (!box) return;
  const q = REL.buscaLocal.trim().toLowerCase();
  const base = c.lista.filter(i => (!REL.fEstado || i.estado === REL.fEstado) &&
    (!q || [i.serial, i.patrimonio, i.marca, i.modelo, i.tecnico, i.tipo, i.obs].join(' ').toLowerCase().includes(q)));
  const cont = {}; base.forEach(i => cont[i.tipo] = (cont[i.tipo] || 0) + 1);
  if (REL.fTipo && !cont[REL.fTipo]) REL.fTipo = '';
  $('locTipos').innerHTML = [['', 'Todos', base.length], ...Object.keys(cont).map(t => [t, t, cont[t]])]
    .map(([v, t, n]) => `<button class="chip ${REL.fTipo === v ? 'on' : ''}" onclick="REL.fTipo='${esc(v)}';REL.pagL=0;renderItensLocal()">${esc(t)}<small>${fmt(n)}</small></button>`).join('');
  const lista = REL.fTipo ? base.filter(i => i.tipo === REL.fTipo) : base;
  if (!lista.length) { box.innerHTML = '<div class="rel-vazio" style="padding:28px"><b>Nada encontrado</b>Ajuste a busca ou os filtros.</div>'; return; }
  const totalPag = Math.ceil(lista.length / POR_PAG_LOCAL);
  REL.pagL = Math.min(REL.pagL || 0, totalPag - 1);
  const ini = REL.pagL * POR_PAG_LOCAL, pagina = lista.slice(ini, ini + POR_PAG_LOCAL);
  box.innerHTML = tabelaItens(pagina, c, true) + `<div class="pager"><span>${fmt(ini + 1)}–${fmt(ini + pagina.length)} de ${fmt(lista.length)}</span>${totalPag > 1 ? `<div>
      <button ${REL.pagL === 0 ? 'disabled' : ''} onclick="REL.pagL--;renderItensLocal()" aria-label="Anterior">${IC_BACK}</button>
      <button ${REL.pagL >= totalPag - 1 ? 'disabled' : ''} onclick="REL.pagL++;renderItensLocal()" aria-label="Próxima">${IC_CHEV}</button></div>` : ''}</div>`;
}

/* --- BUSCA GLOBAL ("onde está?") --- */
async function buscarGlobal() {
  const q = $('gBusca').value.trim();
  if (q.length < 3) { toast('Digite pelo menos 3 caracteres', 'warn'); return; }
  const b = $('btnGBusca'); b.disabled = true; b.innerHTML = '<span class="spin"></span>';
  try {
    const j = await api({ acao: 'buscar', q });
    const arr = j.itens || [];
    $('gRes').innerHTML = `<div class="doc gres">
      <div class="top3"><h3>Resultados para “${esc(q)}” ${j.total ? `(${fmt(j.total)})` : ''}</h3><button class="x" onclick="$('gRes').innerHTML=''" aria-label="Fechar">✕</button></div>
      ${arr.length ? `<div class="tblwrap" style="max-height:340px"><table class="tbl"><thead><tr><th>Serial</th><th>Tipo / Modelo</th><th>Localidade</th><th>Estado</th><th>Visto em</th><th>Técnico</th></tr></thead><tbody>` +
        arr.map((i, k) => `<tr><td class="mono">${esc(i.serial)}${k === 0 ? '<span class="ultimo">último registro</span>' : ''}</td><td>${esc(i.tipo)} · ${esc([i.marca, i.modelo].filter(Boolean).join(' '))}</td><td><b>${esc(i.localidade)}</b></td><td>${badgeEstado(i.estado)}</td><td>${esc(i.recebido)}</td><td>${esc(i.tecnico)}</td></tr>`).join('') +
        `</tbody></table></div>${j.total > arr.length ? `<div class="cmp-note">Mostrando os ${arr.length} registros mais recentes.</div>` : ''}`
        : '<div class="cmp-note">Nenhum ativo com esse serial foi encontrado em nenhuma localidade.</div>'}
    </div>`;
  } catch (e) { if (!e.tratado) toast('Não foi possível buscar', 'err'); }
  finally { b.disabled = false; b.innerHTML = 'Buscar'; }
}

/* --- PDF --- */
function pdfLocal() {
  const c = REL._c;
  $('printLista').innerHTML = `<section><h3>Ativos inventariados (${fmt(c.r.n)})</h3>${tabelaItens(c.lista, c, true)}</section>`;
  const t = document.title;
  document.title = `Inventario_${REL.local.replace(/\s+/g, '_')}_${$('fMes').value}`;
  setTimeout(() => { window.print(); document.title = t; $('printLista').innerHTML = ''; }, 50);
}

/* --- Excel --- */
const larg = (ws, w) => { ws['!cols'] = w.map(x => ({ wch: x })); return ws; };
function semXLSX() { if (typeof XLSX === 'undefined') { toast('Gerador de Excel não carregou. Verifique a internet.', 'err'); return true; } return false; }
const linhaItem = (i, dups) => ({
  'Localidade': i.localidade, 'Tipo': i.tipo, 'Marca': i.marca, 'Modelo': i.modelo, 'Serial': i.serial,
  'Condição': i.condicao || '', 'Quantidade': qtdDe(i), 'Estado': i.estado, 'Técnico': i.tecnico, 'Recebido em': i.recebido, 'Observação': i.obs, 'Duplicado': dups && dups.has(chaveSerial(i)) ? 'Sim' : ''
});

function excelGeral() {
  if (semXLSX()) return;
  const linhas = linhasGeral(), mes = nomeMes($('fMes').value), wb = XLSX.utils.book_new();
  const itensT = porTec(REL.itens), tipos = tiposDoMes(itensT);
  const conta = (lista, t) => totalItens(lista.filter(i => i.tipo === t));
  const resumo = [['Inventário de Ativos — ' + mes], ['Gerado em', agoraBR().slice(0, 16)], ...(REL.tec ? [['Técnico', REL.tec]] : []), [],
  ['Localidade', ...tipos, 'Total', 'Defeito/descarte', 'Duplicados', 'Último envio'],
  ...linhas.map(({ l, r }) => {
    const li = itensT.filter(i => i.localidade === l);
    return [l, ...tipos.map(t => conta(li, t)), r.n, r.defeito + r.descarte, r.dups.size, r.ultimo ? r.ultimo.recebido : ''];
  }),
  ['TOTAL', ...tipos.map(t => conta(itensT, t)), itensT.length, linhas.reduce((s, x) => s + x.r.defeito + x.r.descarte, 0), linhas.reduce((s, x) => s + x.r.dups.size, 0), '']];
  XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.aoa_to_sheet(resumo), [22, ...tipos.map(() => 11), 9, 15, 11, 17]), 'Resumo');
  const todos = porTec(REL.itens);
  const dups = new Set(); linhas.forEach(x => x.r.dups.forEach(k => dups.add(k)));
  XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.json_to_sheet(todos.map(i => linhaItem(i, dups))), [16, 12, 12, 22, 22, 10, 11, 11, 18, 17, 28, 10]), 'Ativos');
  XLSX.writeFile(wb, `inventario_geral_${$('fMes').value}${REL.tec ? '_' + REL.tec.replace(/\s+/g, '_') : ''}.xlsx`);
}
function excelLocal() {
  if (semXLSX()) return;
  const c = REL._c, r = c.r, l = REL.local, wb = XLSX.utils.book_new();
  const resumo = [['Relatório de Inventário — ' + l], ['Mês', nomeMes($('fMes').value)], ['Gerado em', agoraBR().slice(0, 16)], ...(REL.tec ? [['Técnico', REL.tec]] : []), [],
  ['Indicador', 'Quantidade'], ['Ativos inventariados', r.n], ['Modelos diferentes', c.saldo.length], ['Em estoque', r.estoque], ['Defeito', r.defeito], ['Descarte', r.descarte], ['Seriais duplicados', r.dups.size], [],
  ['Tipo', 'Quantidade'], ...c.porTipo.map(x => [x.t, x.n]), [], ['Técnico', 'Ativos'], ...c.tecCont.map(x => [x.t, x.n])];
  if (c.cmp) resumo.push([], ['Comparado com o inventário de', periodoTxt(c.cmp.de, c.cmp.ate)], ['Ativos no inventário anterior', c.cmp.totalAnt],
    ['Permaneceram', c.cmp.mantidos], ['Entraram', c.cmp.novos.length], ['Saíram', c.cmp.faltando.length]);
  XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.aoa_to_sheet(resumo), [32, 26]), 'Resumo');
  const saldoWs = c.cmp
    ? c.saldo.map(x => ({ 'Tipo': x.tipo, 'Modelo': x.modelo, 'Anterior': x.ant, 'Atual': x.atual, 'Diferença': x.dif }))
    : c.saldo.map(x => ({ 'Tipo': x.tipo, 'Modelo': x.modelo, 'Quantidade': x.atual }));
  XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.json_to_sheet(saldoWs), [12, 30, 10, 10, 11]), 'Saldo por modelo');
  XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.json_to_sheet(c.lista.map(i => linhaItem(i, r.dups))), [16, 12, 12, 22, 22, 10, 11, 11, 18, 17, 28, 10]), 'Ativos');
  if (c.cmp) {
    const simples = i => ({ 'Tipo': i.tipo, 'Marca': i.marca, 'Modelo': i.modelo, 'Serial': i.serial, 'Técnico': i.tecnico, 'Visto em': i.recebido });
    if (c.cmp.faltando.length) XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.json_to_sheet(c.cmp.faltando.map(simples)), [12, 12, 22, 22, 18, 17]), 'Saíram');
    if (c.cmp.novos.length) XLSX.utils.book_append_sheet(wb, larg(XLSX.utils.json_to_sheet(c.cmp.novos.map(simples)), [12, 12, 22, 22, 18, 17]), 'Entraram');
  }
  XLSX.writeFile(wb, `inventario_${l.replace(/\s+/g, '_')}_${$('fMes').value}.xlsx`);
}

/* ========= INÍCIO ========= */
render();
let modoInicial = 'col';
try { modoInicial = sessionStorage.getItem('inv_modo') || (matchMedia('(pointer:fine)').matches && innerWidth >= 900 ? 'rel' : 'col'); } catch (e) { }
if (qs.get('modo') === 'rel' || qs.get('modo') === 'col') modoInicial = qs.get('modo');
setModo(modoInicial);
if (modoInicial === 'col' && !configOk()) abrirConfig();

// Sombra na barra do detalhe quando ela "gruda" no topo
window.addEventListener('scroll', () => {
  const b = document.querySelector('.det-bar'); if (!b) return;
  b.classList.toggle('solta', b.getBoundingClientRect().top <= 0 && window.scrollY > 120);
}, { passive: true });
