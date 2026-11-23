'use strict';

// Each occurrence keeps separate balances so one product can be in multiple
// stages at the same time after a partial return.
const crypto = require('crypto');
const positiveInteger = value => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Informe uma quantidade inteira maior que zero.');
  return n;
};
const matching = (records, productCode, key) => records.filter(r => String(r.productCode) === String(productCode) && r[key] > 0);
const now = () => new Date().toISOString();

function register(records, { product, quantity, reason, observation = '' }, reasons) {
  if (!product || !product.code || !product.name) throw new Error('Produto não encontrado no catálogo.');
  if (!reasons.includes(reason)) throw new Error('Selecione um motivo válido.');
  if (reason.toLowerCase() === 'outro' && !String(observation).trim()) throw new Error('Informe uma observação para o motivo Outro.');
  const item = { id: crypto.randomUUID(), productCode: product.code, product: product.name, brand: product.brand || '', barcode: String(product.barcode || ''), reason, observation: String(observation).trim(), quantity: positiveInteger(quantity), damaged: 0, processing: 0, available: 0, received: 0, events: [] };
  item.damaged = item.quantity;
  item.events.push({ type: 'REGISTRADO', quantity: item.quantity, at: now() });
  records.push(item);
  return item;
}

function collect(records, productCode, expected) {
  const items = matching(records, productCode, 'damaged');
  if (!items.length) throw new Error('Nenhuma avaria aguardando coleta para este produto.');
  if (expected !== undefined && positiveInteger(expected) !== items.reduce((n,item)=>n+item.damaged,0)) throw Error('O saldo mudou. Atualize e leia o código novamente.');
  const at = now();
  for (const item of items) { const quantity = item.damaged; item.damaged = 0; item.processing += quantity; item.events.push({ type: 'COLETADO', quantity, at }); }
  return items;
}

// Allocate partial operations oldest-first, preserving their original reason.
function move(records, productCode, quantity, from, to, type, extra = {}) {
  const items = matching(records, productCode, from).sort((a, b) => a.events[0].at.localeCompare(b.events[0].at));
  const amount = positiveInteger(quantity);
  if (items.reduce((sum, item) => sum + item[from], 0) < amount) throw new Error('Quantidade superior ao saldo disponível.');
  let remaining = amount;
  const at = now();
  for (const item of items) { const n = Math.min(remaining, item[from]); if (!n) continue; item[from] -= n; item[to] += n; item.events.push({ type, quantity: n, at, ...extra }); remaining -= n; }
}

function reprocess(records, productCode, quantity) { return move(records, productCode, quantity, 'processing', 'available', 'REPROCESSADO'); }
function receive(records, productCode, quantity, receiptId) {
  if (!receiptId) throw new Error('Recebimento inválido.');
  return move(records, productCode, quantity, 'available', 'received', 'RECEBIDO', { receiptId });
}

// Report periods refer to the date on which the damage was registered, in
// Brazil's operational time zone; balances show its present situation.
function report(records, filters = {}) {
  for(const key of ['from','to'])if(filters[key]&&(!/^\d{4}-\d{2}-\d{2}$/.test(filters[key])||!Number.isFinite(Date.parse(filters[key]))||new Date(filters[key]).toISOString().slice(0,10)!==filters[key]))throw Error('Informe datas válidas.');
  if(filters.from&&filters.to&&filters.from>filters.to)throw Error('O início deve ser anterior ou igual ao fim.');
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = value => {const parts = Object.fromEntries(formatter.formatToParts(new Date(value)).map(({type,value})=>[type,value]));return parts.year+'-'+parts.month+'-'+parts.day};
  const entries = records.filter(item => {
    const date = day(item.events[0].at);
    return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to) &&
      (!filters.productCode || String(item.productCode) === String(filters.productCode)) &&
      (!filters.brand || item.brand === filters.brand) && (!filters.reason || item.reason === filters.reason);
  });
  const totals = { damagedUnits: 0, awaitingCollection: 0, awaitingReprocessing: 0, awaitingReceipt: 0, received: 0 };
  const byReason = new Map(), byProduct = new Map(), byDate = new Map();
  const increment = (map, key, fields, item, at) => {
    const row=map.get(key)||{...fields,quantity:0,latest:at};
    row.quantity+=item.quantity;
    if(at>row.latest)row.latest=at;
    map.set(key,row);
  };
  const top = map => [...map.values()].sort((a,b)=>b.quantity-a.quantity || b.latest.localeCompare(a.latest)
    || String(a.name??a.date).localeCompare(String(b.name??b.date),'pt-BR') || String(a.code??'').localeCompare(String(b.code??'')))
    .slice(0,5).map(({latest,...row})=>row);
  for (const item of entries) {
    totals.damagedUnits += item.quantity;
    totals.awaitingCollection += item.damaged;
    totals.awaitingReprocessing += item.processing;
    totals.awaitingReceipt += item.available;
    totals.received += item.received;
    const at=item.events[0].at,date=day(at);
    increment(byReason,item.reason,{name:item.reason},item,at);
    increment(byProduct,String(item.productCode),{code:item.productCode,name:item.product},item,at);
    increment(byDate,date,{date},item,at);
  }
  return { entries, totals, reasons:top(byReason), products:top(byProduct), dates:top(byDate) };
}

// Match receipts against the oldest pending reprocessed quantities in each
// occurrence. Keep each remaining quantity associated with its actual entry date.
function monitor(records) {
  const stages={damaged:[],processing:[],available:[]};
  for(const item of records){
    const push=(stage,stageAt,stageQuantity)=>stages[stage].push({...item,stageAt,stageQuantity});
    if(item.damaged>0)push('damaged',item.events[0].at,item.damaged);
    if(item.processing>0)push('processing',item.events.find(e=>e.type==='COLETADO').at,item.processing);
    if(item.available>0){
      let consumed=item.received;
      const pending=new Map();
      for(const e of item.events.filter(e=>e.type==='REPROCESSADO')){
        const used=Math.min(consumed,e.quantity);
        consumed-=used;
        if(e.quantity>used)pending.set(e.at,(pending.get(e.at)||0)+e.quantity-used);
      }
      for(const [at,quantity] of pending)push('available',at,quantity);
    }
  }
  for(const items of Object.values(stages))items.sort((a,b)=>b.stageAt.localeCompare(a.stageAt)||a.id.localeCompare(b.id));
  return stages;
}

function resolvePendingCode(records, value, stage) {
  const barcode=String(value||'').trim();
  const codes=new Set(records.filter(r=>barcode && r.barcode===barcode && r[stage]>0).map(r=>String(r.productCode)));
  if(codes.size!==1)throw Error(codes.size?'Código de barras associado a mais de um produto.':'Nenhum saldo nesta etapa para este código de barras.');
  return [...codes][0];
}
function reportOptions(records){
  return {products:[...new Map(records.map(r=>[r.productCode,r.product])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')),brands:[...new Set(records.map(r=>r.brand).filter(Boolean))].sort(),reasons:[...new Set(records.map(r=>r.reason))].sort()};
}
module.exports = { register, collect, reprocess, receive, report, monitor, resolvePendingCode, reportOptions };
