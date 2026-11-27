'use strict';
const PDFDocument=require('pdfkit');
const {report}=require('./damage-workflow');
const fmt=n=>Number(n).toLocaleString('pt-BR');
const stamp=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Recife',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const labels={damagedUnits:'Registradas',awaitingCollection:'Aguardando coleta',awaitingReprocessing:'Aguardando reprocesso',awaitingReceipt:'Disponíveis para recebimento',received:'Recebidas',awaitingWriteoff:'Aguardando baixa',writtenOff:'Baixas confirmadas'};
module.exports=function damagePdf(data,filters={}){
  const r=report(data.damages||[],filters);
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:'A4',margin:44,info:{Title:'MoveTrack — Relatório de Avarias'}}),chunks=[];
    doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#001834').text('Relatório de Avarias');
    const dateLabel=s=>s?s.split('-').reverse().join('/'):'sem limite';
    doc.font('Helvetica').fontSize(10).text(`Registros de ${dateLabel(filters.from)} a ${dateLabel(filters.to)} · Saldos atuais`);
    doc.text(`Gerado em ${stamp(filters.generatedAt||new Date())} · MoveTrack v${require('./package.json').version}`);
    if(filters.productCode||filters.brand||filters.reason)doc.text([filters.productCode&&'Produto: '+filters.productCode,filters.brand&&'Marca: '+filters.brand,filters.reason&&'Motivo: '+filters.reason].filter(Boolean).join(' · '));
    const head=s=>{if(doc.y>doc.page.height-115)doc.addPage();doc.moveDown().font('Helvetica-Bold').fontSize(13).text(s).moveDown(.35).font('Helvetica').fontSize(10)};
    head('Resumo em unidades');Object.entries(labels).forEach(([key,label])=>doc.text(label+': '+fmt(r.totals[key])));
    function chart(title,rows){
      head(title);const max=Math.max(1,...rows.map(v=>v.quantity));if(!rows.length)doc.text('Sem registros no período.');
      for(const row of rows){
        if(doc.y>doc.page.height-95)doc.addPage();
        doc.text(row.name+' · '+fmt(row.quantity)+' und');
        const x=doc.page.margins.left,y=doc.y+2;
        doc.rect(x,y,240,5).fill('#e7eef5').rect(x,y,240*row.quantity/max,5).fill('#e2752a').fillColor('#001834');doc.y=y+11;
      }
    }
    chart('Avarias por motivo',[...r.reasons].sort((a,b)=>b.quantity-a.quantity));
    chart('Produtos com mais avarias',r.products.map(p=>({...p,name:p.code+' · '+p.name})));
    chart('Datas com mais avarias',r.dates.map(({date,quantity})=>({name:dateLabel(date),quantity})));
    head('Ocorrências');if(!r.entries.length)doc.text('Sem ocorrências no período.');
    for(const item of r.entries.slice().sort((a,b)=>b.events[0].at.localeCompare(a.events[0].at))){
      if(doc.y>doc.page.height-140)doc.addPage();
      doc.font('Helvetica-Bold').text(`${item.product} · Cód. ${item.productCode} · ${fmt(item.quantity)} und`);
      doc.font('Helvetica').text('Motivo: '+item.reason);
      if(item.observation)doc.text('Observação: '+item.observation);
      for(const event of item.events)doc.text(`${stamp(event.at)} · ${event.type} · ${fmt(event.quantity)} und`);
      doc.moveDown(.5);
    }
    doc.end();
  });
};
