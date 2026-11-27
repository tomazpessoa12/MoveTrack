'use strict';
const damageLabels={damaged:'Avariado · aguardando coleta',processing:'Aguardando reprocesso',available:'Avaria reprocessada · disponível para recebimento',received:'Recebido',awaitingWriteoff:'Aguardando baixa',writtenOff:'Baixa confirmada'};
const damageStages={
  awaitingWriteoff:['Aguardando Baixa','Baixe no Sankhya antes de confirmar no MoveTrack.','trash-arrow-down'],
  damaged:['Avariado','Aguardando coleta','square-fragile'],
  processing:['Reprocesso','Aguardando reprocesso','clock-rotate-left'],
  available:['Avaria reprocessada','Disponível para recebimento','recycle']
};
const damageMetrics=[['damagedUnits','Unidades avariadas','square-fragile','damaged'],['awaitingCollection','Aguardando coleta','box-open','damaged'],['awaitingReprocessing','Aguardando reprocesso','clock-rotate-left','processing'],['awaitingReceipt','Disponíveis para recebimento','recycle','available'],['received','Recebidas','circle-check','received'],['awaitingWriteoff','Aguardando baixa','trash-arrow-down','awaitingWriteoff'],['writtenOff','Baixas confirmadas','circle-check','writtenOff']];
const damageProduct=(item,extra='')=>`<span class="damage-product ${extra}">${mtProductImage(item)}<span class="damage-product-copy"><strong>${esc(item.product)}</strong><small>Cód. ${esc(mtProductCode(item)??'—')}</small></span></span>`;
function damageGroups(stage){
  const groups=new Map();
  for(const row of state.damageQueue||[]){
    if(!row[stage])continue;
    const key=String(row.productCode);
    const item=groups.get(key)||{...row,quantity:0,barcodes:new Set()};
    item.quantity+=row[stage];item.barcodes.add(row.barcode);groups.set(key,item);
  }
  return [...groups.values()].sort((a,b)=>a.product.localeCompare(b.product,'pt-BR'));
}
function damageStageCounts(groups){
  const units=groups.reduce((sum,item)=>sum+item.quantity,0);
  return `<span class="mt-pending-count" title="Produtos diferentes">${fmt(groups.length)} <small>${groups.length===1?'produto':'produtos'}</small></span><span class="mt-pending-count" title="Unidades nesta etapa">${fmt(units)} <small>und</small></span>`;
}
function damageList(stage){
  const [heading,hint,icon]=damageStages[stage],groups=damageGroups(stage);
  return `<section class="damage-stage damage-tone-${stage}"><header><span class="damage-stage-icon">${mtIcon(icon)}</span><div><h3>${heading}</h3><p>${hint}</p></div><div class="damage-stage-counts">${damageStageCounts(groups)}</div></header><ul class="damage-items damage-products" data-damage-stage="${stage}">${damageRows(groups,stage)}</ul></section>`;
}
function damageRows(groups,stage){
  return groups.map(d=>`<li>${damageProduct(d)}<strong class="damage-count">${fmt(d.quantity)} <small>und</small></strong>${stage==='processing'?`<button type="button" class="secondary" data-writeoff-product="${esc(d.productCode)}">Não pode ser refeito</button>`:''}</li>`).join('')||'<li class="small">Nenhum produto nesta etapa.</li>';
}
function damageActions(mode){
  const actions=mode==='production'?[['collect','Coletar avarias'],['reprocess','Registrar reprocesso']]:mode==='register'?[['register','Registrar avaria']]:[['receive','Adicionar ao recebimento']];
  return actions.map(([id,caption])=>`<section class="card"><h3>${caption}</h3><div class="scanner"><button type="button" data-damage-scan="${id}">Ler código de barras</button>${route==='/admin'?`<details><summary>Digitar código manualmente</summary><form class="form" data-damage-manual="${id}"><label>Código de barras<input name="barcode" inputmode="numeric" autocomplete="off" required></label><button>Consultar</button></form></details>`:''}</div></section>`).join('');
}
function damagePage(mode){
  return `<div class="damage-page damage-${mode==='production'?'production':'logistics'}"><div class="damage-grid">${damageActions(mode)}</div>${mode==='production'?damageList('damaged')+damageList('processing'):mode==='register'?damageList('damaged'):damageList('available')+`<section class="card"><p class="small">Após a leitura, finalize na tela de transferências com assinatura.</p>${damageBatch()}</section>`}</div>`;
}
function damageBatch(){
  const rows=(state.batchDamages||[]).map(item=>`<li>${damageProduct(item)}<strong class="damage-count">${fmt(item.quantity)} <small>und</small></strong><button type="button" class="secondary" data-damage-remove="${esc(item.barcode)}">Retirar</button></li>`);
  return `<div class="damage-batch"><h3>Avarias no recebimento</h3><ul class="damage-items">${rows.join('')||'<li class="small">Nenhuma avaria incluída.</li>'}</ul></div>`;
}
function damageWriteoffPage(){
  const rows=(state.damageQueue||[]).filter(d=>d.awaitingWriteoff>0);
  const groups=damageGroups('awaitingWriteoff');
  return `<section class="damage-stage damage-tone-awaitingWriteoff"><header><span class="damage-stage-icon">${mtIcon('trash-arrow-down')}</span><div><h3>Aguardando Baixa</h3><p>Baixe os itens no Sankhya antes de confirmar aqui.</p></div><div class="damage-stage-counts">${damageStageCounts(groups)}</div></header><ul class="damage-items damage-products">${rows.map(d=>`<li><label class="writeoff-option"><input type="checkbox" class="mt-product-select" data-writeoff-id="${esc(d.id)}" data-quantity="${d.awaitingWriteoff}">${damageProduct(d)}<strong class="damage-count">${fmt(d.awaitingWriteoff)} und</strong></label></li>`).join('')||'<li class="small">Nenhuma baixa pendente.</li>'}</ul><div class="actions"><button type="button" id="confirm-writeoff" disabled>Confirmar baixa</button></div></section>`;
}
const damagePost=(path,payload)=>api(path,{method:'POST',body:JSON.stringify(payload)});
async function damageScan(action,value){
  const barcode=String(value).trim();
  try{
    const stage={collect:'damaged',reprocess:'processing',receive:'available'}[action];
    let item;
    if(action==='register'){
      const {product}=await damagePost('/public/damages/lookup',{barcode});item={product:product.name,productCode:product.code};
    }else{
      Object.assign(state,await api(route==='/admin'?'/bootstrap':'/public/bootstrap'));
      const matches=damageGroups(stage).filter(d=>d.barcodes.has(barcode));
      if(matches.length!==1)throw Error(matches.length?'O código identifica mais de um produto.':'Nenhum saldo nesta etapa para este código de barras.');
      item=matches[0];
    }
    if(action==='receive'&&(state.batchDamages||[]).some(d=>String(d.productCode)===String(item.productCode)))throw Error('Este produto já está no recebimento. Retire o item para alterar a quantidade.');
    const title={register:'Registrar avaria',collect:'Confirmar coleta inteira',reprocess:'Registrar reprocesso',receive:'Adicionar ao recebimento'}[action];
    const quantityField=`<label>Quantidade${item.quantity?' (saldo: '+fmt(item.quantity)+')':''}<input type="number" name="quantity" min="1" step="1" ${item.quantity?'max="'+item.quantity+'"':''} ${action==='receive'?'value="'+item.quantity+'"':''} required></label>`;
    const reasons=(state.damageReasons||[]).map(r=>`<option>${esc(r)}</option>`).join('');
    const m=mtModal(`<h2>${title}</h2>${damageProduct(item,'damage-modal-product')}<form class="form damage-confirm">
      ${action==='collect'?`<p>Confirme a coleta física de todas as ${fmt(item.quantity)} unidades avariadas.</p>`:action==='register'?`<div class="damage-register-fields">${quantityField}<label>Motivo<select name="reason" required><option value="">Selecione</option>${reasons}</select></label></div>
      <label class="damage-observation">Observação <small data-observation-label>(opcional)</small><textarea name="observation" maxlength="600" rows="5"></textarea></label>`:quantityField}
      <p class="damage-error" role="alert" hidden></p><div class="actions"><button type="button" class="secondary" data-close>Cancelar</button><button>Confirmar</button></div></form>`);
    const form=m.querySelector('form'),submit=form.querySelector('button:not([type])'),errorBox=form.querySelector('.damage-error');
    form.querySelector('[name=reason]')?.addEventListener('change',e=>{const required=e.target.value.toLowerCase()==='outro';form.elements.observation.required=required;form.querySelector('[data-observation-label]').textContent=required?'(obrigatória para Outro)':'(opcional)'});
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;errorBox.hidden=true;
      const fields=Object.fromEntries(new FormData(form));const quantity=action==='collect'?item.quantity:Number(fields.quantity);
      try{
        if(action==='receive'){(state.batchDamages||=[]).push({barcode,quantity,product:item.product,productCode:item.productCode})}
        else await damagePost('/public/damages'+(action==='register'?'':'/'+action),{...fields,barcode,quantity});
        mtCloseModal(m);state.feedback={text:action==='receive'?'Avaria incluída. Confirme o recebimento na tela de transferências.':'Movimentação de avaria registrada.'};await load();
      }catch(error){errorBox.textContent=error.message;errorBox.hidden=false;submit.disabled=false}
    };
  }catch(error){msg(error.message,true)}
}
function damageWire(root){
  root.querySelectorAll('[data-writeoff-product]').forEach(button=>button.onclick=async()=>{
    const item=damageGroups('processing').find(d=>String(d.productCode)===button.dataset.writeoffProduct);if(!item)return;
    const dialog=mtModal(`<h2>Não pode ser refeito</h2><p>${esc(item.product)} · ${fmt(item.quantity)} und em reprocesso</p><form class="form" data-writeoff-form><label>Quantidade para baixa<input name="quantity" type="number" min="1" max="${item.quantity}" step="1" required></label><p class="small">As unidades informadas seguem para a Logística, em Aguardando Baixa.</p><p class="damage-error" role="alert" hidden></p><div class="actions"><button type="button" class="secondary" data-close>Cancelar</button><button type="submit">Enviar para baixa</button></div></form>`);
    const form=dialog.querySelector('form'),save=form.querySelector('[type=submit]');
    form.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;
      try{await damagePost('/public/damages/writeoff/flag',{productCode:item.productCode,quantity:Number(form.elements.quantity.value)});mtCloseModal(dialog);state.feedback={text:'Unidades enviadas para baixa.'};await load()}
      catch(error){const node=form.querySelector('[role=alert]');node.textContent=error.message;node.hidden=false;save.disabled=false}
    };
  });
  const writeoff=root.querySelector('#confirm-writeoff');
  if(writeoff){
    const checks=[...root.querySelectorAll('[data-writeoff-id]')];
    const selected=()=>checks.filter(input=>input.checked).map(input=>({id:input.dataset.writeoffId,quantity:Number(input.dataset.quantity)}));
    checks.forEach(input=>input.onchange=()=>{writeoff.disabled=!selected().length});
    writeoff.onclick=async()=>{
      const items=selected();if(writeoff.disabled||!items.length)return;
      writeoff.disabled=true;
      try{if(!await mtConfirmAction(`Confirma que deu baixa no Sankhya em ${fmt(items.reduce((sum,row)=>sum+row.quantity,0))} und?`))return;
        await damagePost('/public/damages/writeoff/confirm',{items});state.feedback={text:'Baixa confirmada no MoveTrack.'};await load();
      }catch(error){msg(error.message,true)}finally{writeoff.disabled=!selected().length}
    };
  }
  root.querySelectorAll('[data-damage-scan]').forEach(b=>b.onclick=()=>camera(code=>damageScan(b.dataset.damageScan,code)));
  root.querySelectorAll('[data-damage-manual]').forEach(f=>f.onsubmit=e=>{e.preventDefault();damageScan(f.dataset.damageManual,new FormData(f).get('barcode'))});
  root.querySelectorAll('[data-damage-remove]').forEach(b=>b.onclick=()=>{
    state.batchDamages=(state.batchDamages||[]).filter(d=>d.barcode!==b.dataset.damageRemove);
    b.closest('.damage-batch').outerHTML=damageBatch();damageWire(root);
    const c=root.querySelector('#confirm');if(c)c.disabled=!(root.querySelector('#signature').dataset.signed&&(state.batch.length+(state.batchPartials||[]).length+state.batchDamages.length));
  });
}
function damageSettings(root){
  const section=document.createElement('section');section.className='settings-section damage-settings';
  section.innerHTML='<h3>Motivos de avarias</h3><p class="small">Altere os motivos disponíveis para novos registros. O histórico mantém o texto original.</p><form class="form"><div class="damage-reasons"></div><div class="actions"><button type="button" class="secondary">Adicionar motivo</button><button>Salvar motivos</button></div></form>';
  const settings=root.querySelector('#settings');if(settings)settings.after(section);else root.append(section);
  const list=section.querySelector('.damage-reasons');
  const add=(reason='')=>{
    const row=document.createElement('div');row.className='damage-reason';
    row.innerHTML=`<input aria-label="Motivo de avaria" name="reason" maxlength="120" value="${esc(reason)}" required><button type="button" class="secondary">Remover</button>`;
    row.querySelector('button').onclick=()=>row.remove();list.append(row);return row;
  };
  (state.damageReasons||[]).forEach(add);section.querySelector('.actions .secondary').onclick=()=>add().querySelector('input').focus();
  section.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const result=await damagePost('/admin/damage-reasons',{reasons:new FormData(e.target).getAll('reason')});state.damageReasons=result.reasons;msg('Motivos salvos.')}catch(error){msg(error.message,true)}};
}
function damageChart(title,icon,rows){
  const max=Math.max(1,...rows.map(r=>r.quantity));
  return `<section class="card damage-chart"><h3 class="damage-chart-heading">${mtIcon(icon)}<span>${title}</span></h3>${rows.length?rows.map(r=>`<div class="damage-chart-row"><div class="damage-chart-label">${r.code?damageProduct({product:r.name,productCode:r.code}):`<span>${esc(r.name)}</span>`}<strong>${fmt(r.quantity)}</strong></div><div class="damage-bar"><i style="width:${r.quantity/max*100}%"></i></div></div>`).join(''):'<p class="small">Sem registros no período.</p>'}</section>`;
}
const damageDateFormatter=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Recife',dateStyle:'short',timeStyle:'short'});
function damageOccurrence(r){
  const timestamp=r.stageAt??r.events[0].at;
  return `<details class="damage-occurrence"><summary class="damage-occurrence-grid">
      ${damageProduct(r)}<strong class="damage-occurrence-qty">${fmt(r.stageQuantity??r.quantity)} <small>und</small></strong>
      <span class="damage-reason-tag">${esc(r.reason)}</span>
      <time datetime="${esc(timestamp)}">${damageDateFormatter.format(new Date(timestamp))}</time>
      <span class="damage-occurrence-arrow">${mtIcon('chevron-right')}</span>
    </summary><div class="damage-occurrence-detail">
    <div class="damage-stage-badges">${Object.keys(damageLabels).filter(k=>r[k]).map(k=>`<span class="damage-tone-${k}">${mtIcon(damageStages[k]?.[2]||'circle-check')} ${damageLabels[k]} · <strong>${fmt(r[k])} und</strong></span>`).join('')}</div>
    ${r.observation?`<p><strong>Observação:</strong> ${esc(r.observation)}</p>`:''}
    <div class="actions">${r.awaitingWriteoff>0?`<button type="button" class="secondary" data-damage-admin="undo" data-id="${esc(r.id)}">Desfazer baixa pendente</button>`:''}<button type="button" class="danger" data-damage-admin="remove" data-id="${esc(r.id)}">Remover avaria</button></div>
    <h4>Histórico da ocorrência</h4><ul>${r.events.map(v=>`<li><strong>${esc(({REGISTRADO:'Registro da avaria',COLETADO:'Coleta',REPROCESSADO:'Reprocesso',RECEBIDO:'Recebimento',SEM_REPROCESSO:'Enviada para baixa',BAIXA_CONFIRMADA:'Baixa confirmada',BAIXA_PENDENTE_DESFEITA:'Baixa pendente desfeita'})[v.type]||v.type)}</strong> · ${fmt(v.quantity)} und <time datetime="${esc(v.at)}">${damageDateFormatter.format(new Date(v.at))}</time>${v.receiptId?'<small>Recibo '+esc(v.receiptId)+'</small>':''}</li>`).join('')}</ul></div></details>`;
}
const damageOccurrenceSortFields={
  product:r=>r.product,
  quantity:r=>r.stageQuantity??r.quantity,
  reason:r=>r.reason,
  date:r=>Date.parse(r.stageAt??r.events[0].at)
};
function damageSortRows(rows,{column,direction}){
  const field=damageOccurrenceSortFields[column];
  const compare=(a,b)=>typeof a==='number'?a-b:String(a).localeCompare(String(b),'pt-BR',{numeric:true,sensitivity:'base'});
  return [...rows].sort((a,b)=>direction*compare(field(a),field(b)) || damageOccurrenceSortFields.date(b)-damageOccurrenceSortFields.date(a));
}
function damageDrawOccurrences(list,rows,key,stateKey,dateLabel,empty){
  const sort=state[stateKey]||{column:'date',direction:-1};
  const sorted=damageSortRows(rows,sort);
  const expanded=new Set([...list.querySelectorAll('details[open]')].map(el=>el.dataset.occurrenceKey));
  const fields={product:'Produto',quantity:'Quantidade',reason:'Motivo',date:dateLabel};
  list.innerHTML=sorted.length?`<div class="damage-occurrence-grid damage-occurrence-head" role="group" aria-label="Ordenar ocorrências">${Object.entries(fields).map(([column,label])=>{
    const active=sort.column===column,direction=active?(sort.direction===1?'↑':'↓'):'↕';
    return `<button type="button" class="secondary" data-damage-sort="${column}" aria-pressed="${active}" aria-label="${label}${active?(sort.direction===1?', ordem crescente':', ordem decrescente'):''}"><span>${label}</span><span aria-hidden="true">${direction}</span></button>`;
  }).join('')}<span></span></div>${sorted.map(damageOccurrence).join('')}`:`<p class="small">${empty}</p>`;
  for(const button of list.querySelectorAll('[data-damage-admin]'))button.onclick=async()=>{
    const remove=button.dataset.damageAdmin==='remove';button.disabled=true;
    try{
      if(!await mtConfirmAction(remove?'Remover esta ocorrência inteira dos saldos e dos relatórios? A assinatura e os demais itens do recibo serão mantidos.':'Devolver todas as unidades com baixa pendente desta ocorrência para o reprocesso?'))return;
      const url=remove?'/admin/damages/occurrence':'/admin/damages/writeoff/undo';
      await api(url,{method:remove?'DELETE':'POST',body:JSON.stringify({id:button.dataset.id})});
      state.feedback={text:remove?'Ocorrência removida.':'Baixa pendente desfeita.'};await load();
    }catch(error){msg(error.message,true)}finally{button.disabled=false}
  };
  list.querySelectorAll('details').forEach((el,i)=>{
    const row=sorted[i];el.dataset.occurrenceKey=key+':'+row.id+':'+(row.stageAt??'');
    if(expanded.has(el.dataset.occurrenceKey))el.open=true;
  });
  for(const button of list.querySelectorAll('[data-damage-sort]'))button.onclick=()=>{
    const column=button.dataset.damageSort;
    state[stateKey]={column,direction:sort.column===column?-sort.direction:['product','reason'].includes(column)?1:-1};
    damageDrawOccurrences(list,rows,key,stateKey,dateLabel,empty);
    list.querySelector('[data-damage-sort="'+column+'"]').focus();
  };
}
function damageReport(root){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Recife'}).format(new Date());
  const initial=state.damageFilters||{from:today.slice(0,8)+'01',to:today};
  root.innerHTML=`<section class="card"><h2>Relatório de Avarias</h2><form class="form"><div class="damage-filters"><div class="damage-filter-row damage-filter-primary">
    <label>Início<input name="from" type="date" value="${esc(initial.from)}" required></label>
    <label>Fim<input name="to" type="date" value="${esc(initial.to)}" required></label>
    <label>Produto<select name="productCode"><option value="">Todos</option></select></label>
    </div><div class="damage-filter-row damage-filter-secondary"><label>Marca<select name="brand"><option value="">Todas</option></select></label>
    <label>Motivo<select name="reason"><option value="">Todos</option></select></label>
    <div class="actions"><button>Aplicar filtros</button><button type="button" class="secondary damage-pdf">Baixar PDF</button></div></div></div></form></section><div class="damage-results" aria-live="polite"></div>`;
  const form=root.querySelector('form'),results=root.querySelector('.damage-results');
  const fetchReport=async filters=>{
    results.textContent='Carregando…';
    try{
      const d=await damagePost('/admin/damages/report',filters);if(!root.isConnected)return;
      state.damageFilters=filters;
      for(const [key,options] of Object.entries({productCode:d.options.products.map(([code,name])=>[code,code+' · '+name]),brand:d.options.brands.map(x=>[x,x]),reason:d.options.reasons.map(x=>[x,x])})){
        const el=form.elements[key];el.length=1;for(const [value,label] of options)el.add(new Option(label,value));el.value=filters[key]||'';
      }
      results.innerHTML=`<p class="small">O período considera a data do registro. Os saldos mostram a situação atual.</p><div class="damage-metrics">${damageMetrics.map(([key,label,icon,tone])=>`<div class="card damage-metric damage-tone-${tone}"><span class="damage-metric-icon">${mtIcon(icon)}</span><div><strong>${fmt(d.totals[key])}</strong><span>${label}</span></div></div>`).join('')}</div><div class="damage-grid">${damageChart('Avarias por motivo','list-ul',d.reasons)}${damageChart('Produtos com mais avarias','wine-glass-crack',d.products)}${damageChart('Evolução das avarias','chart-column',d.dates.map(({date,quantity})=>({name:date.split('-').reverse().join('/'),quantity})))}</div><section class="card damage-occurrences"><h3>Ocorrências</h3><div class="damage-report-list"></div></section>`;
      damageDrawOccurrences(results.querySelector('.damage-report-list'),d.entries,'report','damageReportSort','Data do registro','Sem ocorrências no período.');
    }catch(error){results.textContent=error.message}
  };
  form.onsubmit=e=>{e.preventDefault();fetchReport(Object.fromEntries(new FormData(form)))};
  form.querySelector('.damage-pdf').onclick=async e=>{
    if(!form.reportValidity())return;
    const b=e.currentTarget;b.disabled=true;try{
      const r=await fetch('/api/admin/damages/report.pdf',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+state.token},body:JSON.stringify(Object.fromEntries(new FormData(form)))});if(!r.ok)throw Error((await r.json()).error);
      const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='MoveTrack-Avarias.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){msg(error.message,true)}finally{b.disabled=false}
  };
  fetchReport(initial);
}
const damageMonitorStages=[
  ['damaged','Aguardando coleta','square-fragile'],
  ['processing','Aguardando reprocesso','clock-rotate-left'],
  ['available','Aguardando recebimento','recycle'],
  ['awaitingWriteoff','Aguardando baixa','trash-arrow-down']
];
function damageMonitor(root){
  root.innerHTML=`<section class="card damage-monitor-summary"><h2>Monitor de Avarias</h2><div class="damage-metrics damage-monitor-filters" role="group" aria-label="Filtrar por etapa">${damageMonitorStages.map(([key,label,icon])=>`<button type="button" class="secondary damage-metric damage-tone-${key}" data-monitor-stage="${key}" aria-pressed="${(state.damageMonitorStage||'damaged')===key}"><span class="damage-metric-icon">${mtIcon(icon)}</span><span class="damage-monitor-title">${label}</span><span class="damage-monitor-totals"><strong data-monitor-count>—</strong><span class="damage-monitor-products" data-monitor-products></span></span></button>`).join('')}</div></section><section class="card damage-occurrences"><h3>Ocorrências</h3><div class="damage-monitor-list" aria-live="polite">Carregando…</div></section>`;
  const list=root.querySelector('.damage-monitor-list'),buttons=[...root.querySelectorAll('[data-monitor-stage]')];
  let entries;
  const draw=()=>{
    if(!entries)return;
    const key=state.damageMonitorStage||'damaged';
    for(const button of buttons){
      const stage=button.dataset.monitorStage;
      button.setAttribute('aria-pressed',String(stage===key));
      const products=new Set(entries[stage].map(row=>String(row.productCode))).size;
      button.querySelector('[data-monitor-count]').textContent=fmt(entries[stage].reduce((total,row)=>total+row.stageQuantity,0))+' und';
      button.querySelector('[data-monitor-products]').textContent=fmt(products)+(products===1?' produto':' produtos');
    }
    damageDrawOccurrences(list,entries[key],key,'damageMonitorSort','Entrada na etapa','Nenhuma avaria aguardando nesta etapa.');
  };
  buttons.forEach(button=>button.onclick=()=>{state.damageMonitorStage=button.dataset.monitorStage;buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));draw()});
  let inFlight=false;
  const refresh=async()=>{
    if(inFlight||!list.isConnected)return;
    inFlight=true;
    try{const snapshot=await api('/admin/damages/monitor');if(list.isConnected){entries=snapshot;draw()}}
    catch(error){if(list.isConnected)list.textContent=error.message}
    finally{inFlight=false}
  };
  list.refreshDamageMonitor=refresh;
  refresh();
}
const damageBaseProduction=production, damageBaseLogistics=logistics, damageBaseAdmin=admin;
production=function(){damageBaseProduction();if(state.productionView==='avarias')damageReplace('production')};
logistics=function(){
  damageBaseLogistics();
  if(state.logisticsView==='registrar-avarias')damageReplace('register');
  if(state.logisticsView==='receber-avarias')damageReplace('receive');
  if(state.logisticsView==='baixar-avarias')damageReplace('writeoff');
  damageWriteoffNavCount();
  if(state.logisticsView==='paletes')damageReceiptView();
};
function damageReplace(mode){
  const nav=app.querySelector('.beta-tabs');if(!nav)return;
  while(nav.nextElementSibling)nav.nextElementSibling.remove();
  nav.insertAdjacentHTML('afterend',mode==='writeoff'?damageWriteoffPage():damagePage(mode));damageWire(app);
}
function damageWriteoffNavCount(){
  const total=(state.damageQueue||[]).reduce((sum,row)=>sum+(row.awaitingWriteoff||0),0);
  app.querySelectorAll('[data-logistics="baixar-avarias"],[data-mt-view="baixar-avarias"]').forEach(button=>{
    button.querySelector('.writeoff-nav-count')?.remove();
    if(total)button.insertAdjacentHTML('beforeend',`<small class="writeoff-nav-count" title="${fmt(total)} unidades aguardando baixa">${fmt(total)}</small>`);
  });
}
function damageReceiptView(){
  const panel=app.querySelector('.receipt-extra-items');if(!panel)return;
  const partials=(state.batchPartials||[]).map(id=>(state.partials||[]).find(p=>p.id===id&&p.status==='PENDENTE')).filter(Boolean);
  const section=(title,items,kind)=>`<section class="receipt-item-section"><h2 class="receipt-item-heading">${title}<span class="receipt-item-count">${fmt(items.length)}</span></h2><ul class="damage-items">${items.map(item=>`<li>${damageProduct(item)}<strong class="damage-count">${fmt(item.quantity)} und</strong><button type="button" class="secondary" data-receipt-remove="${kind}" data-id="${esc(kind==='partial'?item.id:item.barcode)}">Retirar</button></li>`).join('')||'<li class="small">Nenhum item adicionado.</li>'}</ul></section>`;
  panel.innerHTML=section('Avulsos',partials,'partial')+section('Avarias',state.batchDamages||[],'damage');
  panel.querySelectorAll('[data-receipt-remove]').forEach(button=>button.onclick=()=>{
    if(button.dataset.receiptRemove==='partial')state.batchPartials=(state.batchPartials||[]).filter(id=>id!==button.dataset.id);
    else state.batchDamages=(state.batchDamages||[]).filter(item=>item.barcode!==button.dataset.id);
    damageReceiptView();
    const confirm=app.querySelector('#confirm'),signature=app.querySelector('#signature');
    if(confirm&&signature)confirm.disabled=!(signature.dataset.signed&&(state.batch.length+(state.batchPartials||[]).length+(state.batchDamages||[]).length));
  });
}
admin=function(){
  const requested=state.adminView||'relatorio';
  const view=mtCanView(requested)?requested:'relatorio';state.adminView=view;
  const modes={'producao-avarias':'production','registrar-avarias':'register','receber-avarias':'receive'};
  damageBaseAdmin();
  const root=app.querySelector('.mt-admin-content');if(!root)return;
  if(modes[view]){root.innerHTML=damagePage(modes[view]);damageWire(root)}
  if(view==='configuracoes')damageSettings(root);
  if(view==='relatorio-avarias')damageReport(root);
  if(view==='monitor-avarias')damageMonitor(root);
  if(view==='receber')damageReceiptView();
  if(view==='baixar-avarias'){root.innerHTML=damageWriteoffPage();damageWire(root)}
  damageWriteoffNavCount();
};
const damageApplyLive=mtApplyLive;
mtApplyLive=function(){
  const previous=state.damageQueue,previousPartials=state.partials;damageApplyLive();
  if(previousPartials!==state.partials)damageReceiptView();
  if(previous!==state.damageQueue){
    app.querySelectorAll('[data-damage-stage]').forEach(list=>{
      const groups=damageGroups(list.dataset.damageStage);
      list.innerHTML=damageRows(groups,list.dataset.damageStage);
      list.closest('.damage-stage').querySelector('.damage-stage-counts').innerHTML=damageStageCounts(groups);
    });
    damageWriteoffNavCount();
    damageWire(app);
    if(!app.querySelector('[data-writeoff-id]:checked')){
      const writeoff=app.querySelector('#confirm-writeoff');
      if(writeoff){writeoff.closest('.damage-stage').outerHTML=damageWriteoffPage();damageWire(app);}
    }
    app.querySelector('.damage-monitor-list')?.refreshDamageMonitor();
  }
};
load();
