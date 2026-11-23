'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const flow = require('../damage-workflow');

test('coleta todos os registros e preserva motivos nas devoluções parciais', () => {
  const records = [], product = {code: 10116, name: 'Calopsita', barcode: '7897190284081'};
  flow.register(records, {product, quantity: 4, reason: 'Rasgada'}, ['Rasgada', 'Molhada']);
  flow.register(records, {product, quantity: 6, reason: 'Molhada'}, ['Rasgada', 'Molhada']);
  flow.collect(records, 10116);
  flow.reprocess(records, 10116, 7);
  flow.receive(records, 10116, 5, 'receipt');
  assert.deepEqual(records.map(({damaged, processing, available, received}) => [damaged, processing, available, received]), [[0, 0, 0, 4], [0, 3, 2, 1]]);
  assert.deepEqual(records.map(x => x.reason), ['Rasgada', 'Molhada']);
  assert.throws(() => flow.reprocess(records, 10116, 4), /superior/);
  assert.throws(() => flow.receive(records, 10116, 3, 'receipt'), /superior/);
});

test('recusa quantidades inválidas e exige observação no motivo Outro', () => {
  const records = [], product = {code: 1, name: 'Produto'};
  assert.throws(() => flow.register(records, {product, quantity: 0, reason: 'Outro'}, ['Outro']));
  assert.throws(() => flow.register(records, {product, quantity: 1, reason: 'Outro'}, ['Outro']), /observação/);
  assert.equal(records.length, 0);
});

test('relatório filtra pela data local do registro e mostra saldos atuais', () => {
  const records = [], product = {code: 1, name: 'Produto', brand: 'Marca'};
  const entry = flow.register(records, {product, quantity: 10, reason: 'Rasgada'}, ['Rasgada']);
  entry.events[0].at = '2026-11-01T01:00:00.000Z'; // Ainda é 31/10 em São Paulo.
  flow.collect(records, 1);
  flow.reprocess(records, 1, 4);
  flow.receive(records, 1, 2, 'recibo');
  const result = flow.report(records, {from: '2026-10-01', to: '2026-10-31', brand: 'Marca'});
  assert.deepEqual(result.totals, {damagedUnits: 10, awaitingCollection: 0, awaitingReprocessing: 6, awaitingReceipt: 2, received: 2});
  assert.deepEqual(result.reasons, [{name: 'Rasgada', quantity: 10}]);
  assert.equal(flow.report(records, {from: '2026-11-01'}).entries.length, 0);
});

test('Top 5 usa unidades e recência sem incluir o sexto colocado empatado',()=>{
  const records=[];
  [21,8,5,5,3,3].forEach((quantity,i)=>{
    const reason='Motivo '+i,product={code:i+1,name:'Produto '+i};
    const row=flow.register(records,{product,quantity,reason},[reason]);
    row.events[0].at=`2026-11-0${i+1}T15:00:00.000Z`;
  });
  const r=flow.report(records,{from:'2026-11-01',to:'2026-11-06'});
  assert.deepEqual(r.products.map(p=>p.code),[1,2,4,3,6]);
  assert.deepEqual(r.reasons.map(p=>p.name),['Motivo 0','Motivo 1','Motivo 3','Motivo 2','Motivo 5']);
  assert.deepEqual(r.dates.map(p=>p.date),['2026-11-01','2026-11-02','2026-11-04','2026-11-03','2026-11-06']);
  assert.equal(r.entries.length,6);
  assert.equal(r.totals.damagedUnits,45);
});

test('monitor usa as datas reais de entrada e conserva o saldo de saídas parciais',()=>{
  const records=[],product={code:1,name:'Produto'},reason='Rasgada';
  const row=flow.register(records,{product,quantity:12,reason},[reason]);
  const stamp=(day)=>`2026-11-${day}T15:00:00.000Z`;
  row.events.at(-1).at=stamp(23);
  assert.equal(flow.monitor(records).damaged[0].stageAt,stamp(23));
  flow.collect(records,1);row.events.at(-1).at=stamp(24);
  flow.reprocess(records,1,4);row.events.at(-1).at=stamp(25);
  flow.reprocess(records,1,6);row.events.at(-1).at=stamp(26);
  flow.receive(records,1,3,'recibo');row.events.at(-1).at=stamp(27);
  const m=flow.monitor(records);
  assert.deepEqual(m.damaged,[]);
  assert.deepEqual(m.processing.map(r=>[r.stageAt,r.stageQuantity]),[[stamp(24),2]]);
  assert.deepEqual(m.available.map(r=>[r.stageAt,r.stageQuantity]),[[stamp(26),6],[stamp(25),1]]);
});
