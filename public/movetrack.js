/* MoveTrack v1.10.0 — interface de movimentação. */
document.head.insertAdjacentHTML('beforeend','<link rel="stylesheet" href="/movetrack.css">');
const mtIconNames={report:'chart-line',register:'boxes-stacked',pending:'clipboard-list',partial:'box','partial-add':'arrow-up-from-bracket','partial-receive':'mt-arrow-down-from-bracket',receive:'truck',catalog:'tags',settings:'gear',camera:'qrcode',check:'circle-check',alert:'triangle-exclamation',image:'image',collapse:'chevron-left',expand:'chevron-right'};
const mtIcon=name=>{const [viewBox,body]=window.mtFaIcons?.[mtIconNames[name]||name]||window.mtFaIcons['circle-info'];return `<svg viewBox="${viewBox}" fill="currentColor" aria-hidden="true">${body}</svg>`};
const mtCatalog = () => state.products || state.productCatalog || [];
function mtProductCode(item){
 const idCode=value=>{const match=String(value||'').match(/^([1-9]\d*)-\d{6}-\d{2}:\d{2}:\d{2}-\d+(?:::cancelled::.*)?$/);return match?Number(match[1]):null};
 const code=idCode(item.originalQrId)||idCode(item.id)||idCode(item.sourcePalletId)||Number(item.productCode??item.codprod);
 return Number.isSafeInteger(code)&&code>0?code:null;
}
function mtProductImage(item) {
  const code=mtProductCode(item);
  return code?`<span class="mt-product-image"><img src="https://nnpessoa.agilecdn.com.br/${code}.jpg" alt="" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden aria-label="Imagem indisponível">${mtIcon('image')}</span></span>`:`<span class="mt-product-image mt-image-missing" aria-label="Imagem indisponível">${mtIcon('image')}</span>`;
}
function mtProductDetails(item){
 const source=(state.pallets||[]).find(pallet=>pallet.id===item.sourcePalletId);
 const code=mtProductCode(item)||(source?mtProductCode(source):null);
 const known=mtCatalog().find(product=>Number(product.code)===code);
 return{code,name:known?.name||String(item.product||'')};
}

function mtSummaryCard(item){
  const {code,name}=mtProductDetails(item);
  return `<div class="line-product" style="--line:${productLine(name).color}"><strong>${esc(name)}</strong><small>Cód: ${code??'—'} - ${fmt(item.quantity)} unidades</small></div>`;
}
function mtSummaryProducts(items,report=false){
  const sorted=[...items].sort((a,b)=>mtProductDetails(a).name.localeCompare(mtProductDetails(b).name,'pt-BR'));
  const columns=[];for(let i=0;i<sorted.length;i+=2)columns.push(sorted.slice(i,i+2));
  return `<div class="product-scroll mt-summary-products ${report?'report-products':''}" data-item-count="${sorted.length}">${columns.map(column=>`<div class="product-column">${column.map(mtSummaryCard).join('')}</div>`).join('')||'<span class="small">Nenhum item no período.</span>'}</div>`;
}
// Poucos itens usam uma linha; resumos maiores preservam duas linhas por coluna.
function mtSummaryRowCount(count,width,gap=10,cardWidth=210){
  const capacity=Math.max(1,Math.floor((width+gap)/(cardWidth+gap)));
  return count<=capacity?1:2;
}
function mtArrangeSummary(element){
  const style=getComputedStyle(element);
  const width=element.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0);
  const rows=mtSummaryRowCount(Number(element.dataset.itemCount||0),width,parseFloat(style.columnGap)||10,210);
  element.classList.toggle('mt-summary-single-row',rows===1);
}
const mtSummaryWatched=new Set();
const mtSummaryResize=typeof ResizeObserver==='function'?new ResizeObserver(entries=>entries.forEach(entry=>mtArrangeSummary(entry.target))):null;
function mtWatchSummaries(){
  for(const element of mtSummaryWatched){if(!element.isConnected){mtSummaryResize?.unobserve(element);mtSummaryWatched.delete(element)}}
  document.querySelectorAll('.mt-summary-products').forEach(element=>{
    if(mtSummaryWatched.has(element))return;
    mtSummaryWatched.add(element);mtArrangeSummary(element);mtSummaryResize?.observe(element);
  });
}
window.addEventListener('resize',()=>document.querySelectorAll('.mt-summary-products').forEach(mtArrangeSummary));
cards=function(){const s=state.summary;return `<section class="movement-summary"><div class="movement-title">AGUARDANDO TRANSFERÊNCIA</div><div class="movement-counts"><div class="movement-count"><strong>${s.pallets}</strong><span>PALLETS</span></div><div class="movement-count"><strong>${s.partials}</strong><span>AVULSOS</span></div></div><h3 class="mt-summary-title">Resumo de itens</h3>${mtSummaryProducts(s.products)}</section>`};
let mtToastTimer;
function mtToast(message,error=false) {
  clearTimeout(mtToastTimer);
  document.querySelector('.mt-toast')?.remove();
  const element=document.createElement('div');element.className=`mt-toast ${error?'mt-toast-error':'mt-toast-success'}`;
  element.setAttribute('role',error?'alert':'status');
  element.innerHTML=`<span class="mt-toast-icon">${mtIcon(error?'alert':'check')}</span><span>${esc(message)}</span><button type="button" aria-label="Fechar aviso">${mtIcon('xmark')}</button>`;
  let closing=false;
  const close=()=>{
    if(closing)return;closing=true;
    clearTimeout(mtToastTimer);
    const remove=()=>element.remove();
    element.addEventListener('animationend',event=>{
      if(event.target===element && event.animationName==='mt-toast-out')remove();
    });
    element.classList.add('mt-toast-leaving');
    setTimeout(remove,650);
  };
  document.body.append(element);element.querySelector('button').onclick=close;
  mtToastTimer=setTimeout(close,3000);
}
msg=function(message,error=false){mtToast(message,error)};
const mtOriginalLayout=layout;
layout=function(title,content){
  const feedback=state.feedback;
  mtOriginalLayout(title,content);
  const shell=app.querySelector('.shell'),brand=shell?.querySelector('.brand-wrap');
  if(brand)brand.innerHTML=`<img class="mt-header-logo" src="/movetrack-logo.svg" alt="MoveTrack™"><span class="mt-header-area area-label">${route==='/admin'?'ADMIN':route==='/logistica'?'LOGÍSTICA':'PRODUÇÃO'}</span>`;
  const top=shell?.querySelector('.top'),right=document.createElement('div');right.className='mt-header-right';
  right.innerHTML='<img class="mt-melodia" src="/melodia-logo.png" alt="Melodia Pet">';
  const logout=top?.querySelector('#admin-logout');if(logout)right.append(logout);
  top?.append(right);
  shell?.querySelector('#message')?.replaceChildren();
  const footer=document.querySelector('.app-version');if(footer)footer.textContent=`MoveTrack · Melodia Pet · ${SYSTEM_VERSION}`;
  if(feedback)mtToast(feedback.text,!!feedback.error);
};
const mtOriginalTable=table;
const mtOpNumber=value=>String(value??'').trim().replace(/^OP(?:[-\s#:]*|$)/i,'');
opLabel=value=>esc(mtOpNumber(value));
table=function(items,cancel=false){
  const output=mtOriginalTable(items,cancel);
  const container=document.createElement('template');container.innerHTML=output;
  if(cancel)container.content.querySelector('table')?.classList.add('mt-pending-table');
  container.content.querySelectorAll('tbody tr').forEach((row,index)=>{
    const item=items[index],cell=row.querySelector('td');
    if(item&&cell){
      const details=mtProductDetails(item);
      cell.innerHTML=`<span class="mt-pallet-product">${mtProductImage({...item,productCode:details.code})}<span class="mt-pallet-copy"><strong>${esc(details.name)}</strong><small>Cód: ${details.code??'—'}</small></span></span>`;
      const opCell=row.querySelectorAll('td')[1];if(opCell)opCell.textContent=mtOpNumber(item.op);
    }
  });
  return container.innerHTML;
};
function mtDecorateBatch(){
  const list=app.querySelector('.card.span-7 .scanlist');
  if(!list)return;
  const chosen=(state.batch||[]).map(id=>state.pallets?.find(p=>p.id===id&&p.status==='PRONTO')).filter(Boolean);
  list.querySelectorAll(':scope > li').forEach((row,index)=>{if(chosen[index]&&!row.querySelector('.mt-product-image'))row.insertAdjacentHTML('afterbegin',mtProductImage(chosen[index]))});
}
const mtProduction=production,mtLogistics=logistics;
production=function(){mtProduction();mtEnhancePublic()};
logistics=function(){mtLogistics();mtEnhancePublic();mtDecorateBatch()};
function mtEnhancePublic(){app.querySelectorAll('button.camera').forEach(button=>button.classList.add('mt-camera-button'))}
const mtBaseBindPublic=bindPublic;
bindPublic=function(){
  mtBaseBindPublic();
  document.querySelectorAll('.cancel').forEach(button=>button.onclick=async()=>{
    try{
      await api('/public/cancel',{method:'POST',body:JSON.stringify({id:button.dataset.id})});
      state.feedback={text:'Palete cancelado com sucesso.'};load();
    }catch(error){msg(error.message,true)}
  });
};

function mtButtonIconName(button){
  if(button.dataset.logistics==='baixar-avarias'||button.id==='confirm-writeoff')return 'trash-arrow-down';
  const damageIcon={avarias:'square-fragile','registrar-avarias':'square-fragile-plus','receber-avarias':'recycle'}[button.dataset.production||button.dataset.logistics];
  if(damageIcon)return damageIcon;
  if(button.hasAttribute('data-damage-scan'))return 'barcode';
  const id=button.id||'',label=(button.getAttribute('aria-label')||button.textContent||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  if(id==='toggle-password')return label.includes('ocultar')?'eye':'eye-slash';
  if(id==='apply')return 'filter';if(id==='pdf')return 'file-pdf';if(id==='csv')return 'file-csv';
  if(id==='clear')return 'trash';if(id==='test')return 'paper-plane';
  if(button.classList.contains('receipt-row'))return button.getAttribute('aria-expanded')==='true'?'chevron-down':'chevron-right';
  if(button.classList.contains('camera')||/qr code/.test(label))return 'qrcode';
  if(/camera/.test(label))return 'camera';
  if(/senha/.test(label))return 'eye';
  if(/sair|entrar/.test(label))return 'right-from-bracket';
  if(/relatorio/.test(label))return 'chart-line';
  if(/pdf/.test(label))return 'file-pdf';if(/csv/.test(label))return 'file-csv';
  if(/salvar/.test(label))return 'floppy-disk';if(/importar|baixar|exportar/.test(label))return 'download';
  if(/editar/.test(label))return 'pen';if(/remover|retirar|cancelar|excluir|fechar/.test(label))return 'xmark';
  if(/devolver|voltar/.test(label))return 'arrow-rotate-left';if(/limpar/.test(label))return 'trash';
  if(/enviar|teste/.test(label))return 'paper-plane';if(/trocar/.test(label))return 'arrows-rotate';
  if(/zoom|buscar|pesquisar/.test(label))return 'magnifying-glass';
  if(/orden|filtr|aplicar/.test(label))return 'filter';
  if(/pendente/.test(label))return 'clipboard-list';
  if(/avulso/.test(label))return 'box';if(/registrar.*(?:palete|pallet)/.test(label))return 'boxes-stacked';if(/palete|pallet/.test(label))return 'boxes-stacked';
  if(/transferencia|receber/.test(label))return 'truck';
  if(/adicionar|novo|registrar|incluir/.test(label))return 'plus';
  if(/confirmar|continuar/.test(label))return 'check';
  if(/configurac/.test(label))return 'gear';
  return 'circle-info';
}
function mtEnhanceButtons(root=document){
  const buttons=root.querySelectorAll?.('button')||[];
  buttons.forEach(button=>{
    if(button.matches('.mt-menu-item,.mt-menu-area,[data-damage-sort],#mt-collapse,.mt-mobile-menu,.mt-toast button,.receipt-row'))return;
    if(button.querySelector('.mt-button-icon'))return;
    if(button.id==='toggle-password')button.replaceChildren();
    else if(button.querySelector('svg'))return;
    const icon=document.createElement('span');icon.className='mt-button-icon';icon.innerHTML=mtIcon(mtButtonIconName(button));
    button.prepend(icon);button.classList.add('mt-iconized');
  });
}
new MutationObserver(()=>{mtEnhanceButtons();mtWatchSummaries()}).observe(document.body,{childList:true,subtree:true});

const mtNativeFetch=window.fetch.bind(window);
let mtBusyCount=0,mtBusyDelay;
window.fetch=async function(resource,options={}){
  const method=(options.method||'GET').toUpperCase();
  const busy=String(resource).startsWith('/api/')&&method!=='GET'&&!options.mtSkipBusy;
  const active=document.activeElement;
  if(busy){
    mtBusyCount++;
    if(active?.tagName==='BUTTON')active.disabled=true;
    clearTimeout(mtBusyDelay);
    mtBusyDelay=setTimeout(()=>{
      if(mtBusyCount&&!document.querySelector('.mt-busy')){
        const panel=document.createElement('div');panel.className='mt-busy';panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');
        panel.innerHTML='<div><span class="mt-stack-loader" aria-hidden="true"><img class="mt-loader-pallet" src="/assets/loader-pallet.webp" alt=""><img class="mt-loader-box mt-loader-box-base-back" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-left" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-right" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-front" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-top-back" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-one" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-two" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-three" src="/assets/loader-box.webp" alt=""></span><strong>Processando...</strong><small>Aguarde a confirmação da operação.</small></div>';
        document.body.append(panel);
      }
    },160);
  }
  try{return await mtNativeFetch(resource,options)}finally{
    if(busy){mtBusyCount--;if(active?.tagName==='BUTTON')active.disabled=false;if(!mtBusyCount){clearTimeout(mtBusyDelay);document.querySelector('.mt-busy')?.remove()}}
  }
};

const mtOldLogin=adminLogin;
adminLogin=function(){
  state.adminView='relatorio';
  mtOldLogin();
  const shell=app.querySelector('.shell'),panel=app.querySelector('.login');if(!panel)return;
  shell.classList.add('mt-login-page');
  const hero=document.createElement('section');hero.className='mt-login-hero';
  hero.innerHTML=`<div class="mt-hero-top"><img class="mt-hero-logo" src="/movetrack-logo-light.svg" alt="MoveTrack™"><img class="mt-hero-melodia" src="/melodia-logo.png" alt="Melodia Pet"></div><div class="mt-hero-copy"><h1>Seu fluxo em<br><em>boas mãos.</em></h1><p>Do palete pronto ao recebimento: clareza em cada etapa.</p></div><div class="mt-dock-scene" aria-hidden="true"><canvas class="mt-dock-canvas" width="1774" height="887"></canvas></div><div class="mt-hero-bottom">© 2026 Melodia Pet · Todos os direitos reservados.</div>`;
  panel.querySelector('h1').textContent='Acessar MoveTrack';
  panel.querySelector('p.small').textContent='Entre com seu usuário e senha do Sankhya Om.';
  const wrapper=document.createElement('div');wrapper.className='mt-login-grid';panel.parentElement.insertBefore(wrapper,panel);wrapper.append(hero,panel);
  const input=panel.querySelector('[name=password]');input?.setAttribute('autocomplete','current-password');
  mtStartDockScene(hero.querySelector('.mt-dock-canvas'));
};

const mtReleaseNotes=[
 {version:'1.10.0',improvements:['Baixa de avarias, permissões por tela e recebimento com listas compactas.'],fixes:[]},
 {version:'1.9.3',improvements:['Ordenação das ocorrências e novos ajustes no Monitor de Avarias.'],fixes:['O menu destaca a tela e a área atuais desde a abertura.']},
 {version:'1.9.2',improvements:['Monitor de avarias por etapa, Top 5 no relatório, menu agrupado e guia retangular para código de barras.'],fixes:[]},
 {version:'1.9.1',improvements:['Identificação por foto, ícones e cores por etapa e novo layout do relatório de avarias.'],fixes:[]},
 {version:'1.9.0',improvements:['Fluxo completo de avarias com leitura de código de barras, motivos configuráveis e relatórios.'],fixes:[]},
 {version:'1.8.0',improvements:['Login Sankhya Om e aba Integração.'],fixes:['Controle de acesso por código de usuário no servidor.']},
 {version:'1.7.0',improvements:['Atualização manual do catálogo por API Sankhya, com progresso e resumo de resultados.'],fixes:['Resultados inválidos ou incompletos preservam o catálogo anterior.']},
 {version:'1.6.2',improvements:[],fixes:['Seta dos paletes mistos segue o mesmo padrão visual dos recebimentos.']},
 {version:'1.6.1',improvements:['Documentação atualizada com o formato do resumo e a versão atual.'],fixes:['Resumo diário do Discord separa os paletes individuais, mistos e avulsos sem repetir quantidades.']},
 {version:'1.6.0',improvements:['Paletes mistos no Admin e na Produção, com visualização dos produtos e mesclagem reversível.','Resumo do Discord e relatórios passam a contar paletes físicos.'],fixes:['Recebimento exige a leitura de todos os QR Codes de cada palete misto.']},
 {version:'1.5.1',improvements:[
  'Contador de paletes pendentes no canto superior direito do card, junto ao título, no Admin e na Produção.'
 ],fixes:[
  'Contador acompanha registros, cancelamentos, recebimentos e atualização silenciosa, inclusive quando não há pendentes.'
 ]},
 {version:'1.5.0',improvements:[
  'Relatório mensal em PDF enviado pelo webhook configurado, com opção Sim/Não, dia e horário nas configurações.',
  'PDF com paginação PÁG X DE Y, data de geração, versão e os filtros escolhidos.'
 ],fixes:[
  'Produtos identificados pelo código do QR, sem comparar nomes. Nome do cadastro quando disponível; nome do QR nos demais casos.',
  'Código e foto disponíveis mesmo sem cadastro; associação recuperada nos paletes e avulsos antigos sem alterar saldos.'
 ]},
 {version:'1.4.0',improvements:[
  'Atualização silenciosa dos dados a cada cinco minutos com a tela visível e ao retornar à aba, sem perder formulários, assinatura ou recebimento.',
  'Menu do Admin separa Receber transferências e Receber avulsos, sem abas internas; ações de Produção com nomes padronizados e novos ícones de adicionar/receber avulsos.'
 ],fixes:[
  'Linhas de produto: cabeçalho único no desktop e três colunas iguais; no mobile, Nome, Texto identificador e Cor + Remover em três linhas.',
  'Labels individuais deixam de se repetir no desktop. Seleções em andamento são preservadas nas atualizações automáticas.'
 ]},
  {version:'1.3.0',improvements:[
    'Navegação mobile revisada: cabeçalho alinhado e menu lateral sobreposto, com fundo escurecido e fechamento por fora.',
    'Pendentes em três linhas; filtros, catálogo, configurações, assinatura e diálogos adaptados ao celular.',
    'Avulsos com foto, quantidade destacada e ações compactas em todas as áreas, inclusive no desktop.',
    'Recebimento com abas de paletes e avulsos no Admin e containers separados para disponíveis e selecionados.'
  ],fixes:[
    'Avulsos do Admin voltam a permitir apenas criar e devolver; inclusão no recebimento fica em Receber transferências.',
    'Manter conectado persiste por até 30 dias, inclusive após reiniciar o servidor; falhas de rede não apagam o acesso.',
    'Sair invalida a sessão no servidor; labels das linhas de produto permanecem visíveis no celular.'
  ]},
  {version:'1.2.2',improvements:[
    'Ícone de instalação com logo da Melodia Pet no canto superior esquerdo, na diagonal do check.'
  ],fixes:[
    'Novas referências de ícones nos manifestos e atalhos Apple para atualizar a arte instalada.'
  ]},
  {version:'1.2.1',improvements:[
    'Abas operacionais padronizadas como Paletes e Avulsos, com ícones distintos.',
    'Resumo preenche uma única linha quando os itens cabem na largura disponível; demais itens mantêm duas linhas por coluna.',
    'Texto e descrição da cor padrão organizados ao lado do seletor.',
    'Resumos e pendentes com nome destacado e código do produto; ícone instalado com a borda neon aprovada.'
  ],fixes:[
    'Recebimentos com numeração à esquerda, assinatura junto às informações e uma única seta à direita.',
    'Recebimentos com cores aprovadas na prévia e número em destaque separado; alinhamento preservado.'
  ]},
  {version:'1.2.0',improvements:[
    'Nova identidade MoveTrack™, menu lateral por área e ícones Font Awesome Free.',
    'Login com ciclo contínuo na doca: ré de 7 segundos, palete em camadas e partida imediata após carregar.',
    'Catálogo local com importação, edição por ícone, exclusão pela seleção e contador dos produtos exibidos.',
    'Fotos nos paletes, feedback destacado, confirmações e loading de caixas sendo empilhadas no palete.',
    'Relatório com filtros em 17% mês, 17% tipo e 21% ordenação; botões em 45%.'
  ],fixes:[
    'Seletor de mês abre com um clique e mantém a seta alinhada aos demais filtros.',
    'Espaçamento dos filtros, alinhamento dos dias do Discord e ordenação do changelog corrigidos.',
    'Palete cancelado pode ser registrado novamente com o mesmo QR, preservando o histórico.',
    'Cancelamento sem motivo obrigatório, OP sem prefixo repetido e feedback sem duplicidade.',
    'Avisos fecham após 3 segundos com fade subindo; olho da senha e colunas de pendentes alinhados.'
  ]},
  {version:'1.1.9',improvements:[
    'Relatório ordenável por data, paletes e unidades, com data decrescente como padrão.',
    'Filtros com campos e setas uniformes.'
  ],fixes:['Seletor de tipo fecha ao clicar fora.','Ícone da senha acompanha o estado de visualização.']},
  {version:'1.1.8',improvements:[
    'Filtros e ações do relatório lado a lado em telas maiores.',
    'Ordenação com sentido da data e controle de visualização integrado ao campo de senha.'
  ],fixes:['Rótulo e checkboxes do filtro de tipo seguem o padrão visual do sistema.']}
];
function mtRenderChangelog(){
  const grid=app.querySelector('.changelog-grid');if(!grid)return;
  const compare=(a,b)=>{const av=a.version.split('.').map(Number),bv=b.version.split('.').map(Number);for(let i=0;i<3;i++){const delta=bv[i]-av[i];if(delta)return delta}return 0};
  const notes=[...mtReleaseNotes].sort(compare).slice(0,3);
  grid.innerHTML=notes.map((note,index)=>`<article><h4>v${esc(note.version)}${index===0?' <span>Atual</span>':''}</h4><b>Melhorias</b><ul>${note.improvements.map(text=>`<li>${esc(text)}</li>`).join('')}</ul><b>Correções de bugs</b><ul>${note.fixes.map(text=>`<li>${esc(text)}</li>`).join('')}</ul></article>`).join('');
}
const mtPermissionScreens={integracao:'integration',configuracoes:'settings',catalogo:'catalog'};
const mtCanView=id=>!mtPermissionScreens[id]||state.user?.permissions?.[mtPermissionScreens[id]]===true;
const mtAdmin=admin;
admin=function(){
  if(state.adminView==='integracao'&&state.user?.integrationAllowed){
    state.adminView='relatorio';mtAdmin();state.adminView='integracao';const card=app.querySelector('.shell > .card');if(card){card.innerHTML='<h2>Integração</h2><p>Carregando configurações...</p>';mtIntegration(card)}
  }else if(state.adminView==='catalogo'){
    state.adminView='relatorio';mtAdmin();state.adminView='catalogo';
    const card=app.querySelector('.shell > .card');if(card)card.outerHTML=mtCatalogView();
    mtWireCatalog();
  }else mtAdmin();
  if(state.adminView==='configuracoes'){app.querySelector('.discord-webhook')?.remove();app.querySelector('.discord-shared-hint')?.remove()}
  mtSidebar();mtEnhancePublic();mtDecorateBatch();
  mtRenderChangelog();
};
const mtMenu=[['Administração',[['relatorio','Relatório de Recebimentos','receive'],['relatorio-avarias','Relatório de Avarias','square-fragile'],['monitor-avarias','Monitor de Avarias','tachograph-digital'],['catalogo','Catálogo de produtos','catalog'],['configuracoes','Configurações','settings'],['integracao','Integração','link']]],['Produção',[['registrar','Registrar palete','register'],['pendentes','Paletes Pendentes','pending'],['avulso','Adicionar Avulsos','partial-add'],['producao-avarias','Avarias','square-fragile']]],['Logística',[['receber','Receber transferências','receive'],['receber-avulsos','Receber avulsos','partial-receive'],['registrar-avarias','Registrar avarias','square-fragile-plus'],['receber-avarias','Receber avarias','recycle'],['baixar-avarias','Baixar Avarias','trash-arrow-down']]]];
function mtSidebar(){
  const shell=app.querySelector('.shell'),nav=shell?.querySelector('.admin-nav');if(!nav)return;
  const page=document.createElement('div');page.className='mt-admin-layout';
  const aside=document.createElement('aside');aside.className='mt-sidebar';aside.id='mt-sidebar';
  const areaIcons={admin:'settings',production:'register',logistics:'receive'};
  const groupKeys=['admin','production','logistics'];
  const activeView=state.adminView||'relatorio';
  const activeArea=groupKeys[mtMenu.findIndex(([,items])=>items.some(([id])=>id===activeView))];
  if(state.mtOpenArea===undefined)state.mtOpenArea=activeArea;
  aside.innerHTML=`<div class="mt-sidebar-head"><strong>Menu</strong><button type="button" id="mt-collapse" aria-label="Recolher menu" title="Recolher menu">${mtIcon('collapse')}${mtIcon('expand')}</button></div>${mtMenu.map(([group,items],i)=>{
    const key=groupKeys[i],open=state.mtOpenArea===key;
    return `<div class="mt-menu-group mt-group-${key}"><button type="button" class="mt-menu-area mt-menu-${key}${activeArea===key?' active':''}" data-mt-area="${key}" aria-label="${group}${activeArea===key?' (área atual)':''}" ${activeArea===key?'aria-current="true"':''} title="${group}" aria-expanded="${open}" aria-controls="mt-area-${key}">${mtIcon(areaIcons[key])}<span>${group}</span><span class="mt-menu-chevron">${mtIcon('chevron-right')}</span></button><div class="mt-menu-choices" id="mt-area-${key}" ${open?'':'hidden'}>${items.filter(([id])=>mtCanView(id)).map(([id,label,icon])=>`<button type="button" class="mt-menu-item ${activeView===id?'active':''} mt-menu-${key}" data-mt-view="${id}" title="${label}" aria-label="${label}" aria-current="${activeView===id?'page':'false'}">${mtIcon(icon)}<span>${label}</span></button>`).join('')}</div></div>`;
  }).join('')}`;
  const areaButtons=[...aside.querySelectorAll('[data-mt-area]')];
  for(const button of areaButtons)button.onclick=()=>{
    const key=button.dataset.mtArea;
    state.mtOpenArea=state.mtOpenArea===key?null:key;
    for(const control of areaButtons){
      const expanded=control.dataset.mtArea===state.mtOpenArea;
      control.setAttribute('aria-expanded',String(expanded));
      aside.querySelector('#'+control.getAttribute('aria-controls')).hidden=!expanded;
    }
  };
  const main=document.createElement('div');main.className='mt-admin-content';
  while(nav.nextSibling)main.append(nav.nextSibling);
  nav.replaceWith(page);page.append(aside,main);
  if(localStorage.getItem('mt-menu-collapsed')==='1')page.classList.add('mt-collapsed');
  const collapse=aside.querySelector('#mt-collapse');
  const syncToggle=()=>{const name=page.classList.contains('mt-collapsed')?'Expandir menu':'Recolher menu';collapse.setAttribute('aria-label',name);collapse.title=name;collapse.setAttribute('aria-expanded',String(!page.classList.contains('mt-collapsed')))};
  collapse.onclick=()=>{page.classList.toggle('mt-collapsed');localStorage.setItem('mt-menu-collapsed',page.classList.contains('mt-collapsed')?'1':'0');syncToggle()};syncToggle();
  aside.querySelectorAll('[data-mt-view]').forEach(button=>button.onclick=()=>{state.adminView=button.dataset.mtView;admin()});
  const top=shell.querySelector('.top');const mobile=document.createElement('button');mobile.className='mt-mobile-menu';mobile.type='button';mobile.innerHTML=`${mtIcon('bars')}<span>Menu</span>`;mobile.setAttribute('aria-controls','mt-sidebar');mobile.onclick=()=>page.classList.toggle('mt-mobile-open');top.insertBefore(mobile,top.querySelector('.mt-header-right'));
}
function mtCatalogView(){
  return `<section class="card mt-catalog"><div class="mt-catalog-head"><h2>Catálogo de produtos</h2><div class="mt-catalog-actions"><button type="button" id="mt-new" class="mt-catalog-add">Adicionar produto</button><button type="button" id="mt-import" class="mt-catalog-import">Atualizar cadastro</button></div></div><div class="mt-catalog-controls"><label>Buscar por nome, código ou código de barras<input id="mt-search" type="search" placeholder="Digite para pesquisar" value="${esc(state.catalogSearch||'')}"></label><label>Ordenar por<select id="mt-sort"><option value="name">Nome</option><option value="code">Código</option><option value="brand">Marca</option></select></label></div><div class="mt-catalog-selection"><label><input id="mt-select-visible" type="checkbox"> Selecionar itens exibidos</label><div class="mt-catalog-selection-actions"><span id="mt-product-count" class="mt-product-count" role="status" aria-live="polite"></span><button type="button" id="mt-delete-selected" class="danger" disabled>Excluir selecionados (0)</button></div></div><div class="mt-product-list" id="mt-products"></div></section>`;
}
async function mtDeleteProducts(codes){
  if(!codes.length)return;
  try{
    const result=await api('/admin/products',{method:'DELETE',body:JSON.stringify({codes})});
    const selected=state.catalogSelected||new Set();codes.forEach(code=>selected.delete(code));
    state.feedback={text:`${result.deleted} produto${result.deleted===1?'':'s'} excluído${result.deleted===1?'':'s'} do catálogo.`};
    await load();
  }catch(error){msg(error.message,true)}
}
function mtRenderCatalog(){
  const query=(state.catalogSearch||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const sort=state.catalogSort||'name';
  const rows=[...(state.products||[])].filter(item=>[item.name,item.code,item.barcode,item.brand].some(value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query))).sort((a,b)=>sort==='code'?a.code-b.code:String(a[sort]).localeCompare(String(b[sort]),'pt-BR',{numeric:true}));
  const list=document.querySelector('#mt-products');if(!list)return;
  const counter=document.querySelector('#mt-product-count');if(counter)counter.textContent=`${rows.length} produto${rows.length===1?'':'s'}${query?' encontrado'+(rows.length===1?'':'s'):''}`;
  const selected=state.catalogSelected||(state.catalogSelected=new Set());
  list.innerHTML=rows.map(item=>`<article class="mt-product-row"><input class="mt-product-select" type="checkbox" value="${item.code}" aria-label="Selecionar ${esc(item.name)}" ${selected.has(item.code)?'checked':''}>${mtProductImage({productCode:item.code,product:item.name})}<div class="mt-product-info"><strong>${esc(item.name)} ${item.active===false?'<small class="mt-catalog-inactive">INATIVO</small>':''}</strong><span>${esc(item.brand)} · Cód. ${item.code} · EAN ${esc(item.barcode)}</span></div><button type="button" class="secondary mt-edit mt-iconized" data-code="${item.code}" aria-label="Editar ${esc(item.name)}" title="Editar produto">${mtIcon('pen')}</button></article>`).join('')||'<p class="small">Nenhum produto encontrado.</p>';
  list.querySelectorAll('.mt-edit').forEach(button=>button.onclick=()=>mtProductModal((state.products||[]).find(p=>p.code===Number(button.dataset.code))));
  const selectAll=document.querySelector('#mt-select-visible'),deleteButton=document.querySelector('#mt-delete-selected');
  const refresh=()=>{deleteButton.disabled=!selected.size;deleteButton.textContent=`Excluir selecionados (${selected.size})`;selectAll.checked=!!rows.length&&rows.every(row=>selected.has(row.code));selectAll.indeterminate=rows.some(row=>selected.has(row.code))&&!selectAll.checked};
  list.querySelectorAll('.mt-product-select').forEach(box=>box.onchange=()=>{const code=Number(box.value);box.checked?selected.add(code):selected.delete(code);refresh()});
  selectAll.onchange=()=>{rows.forEach(row=>selectAll.checked?selected.add(row.code):selected.delete(row.code));mtRenderCatalog()};
  refresh();
}
function mtWireCatalog(){
  document.querySelector('#mt-search').oninput=event=>{state.catalogSearch=event.target.value;mtRenderCatalog()};
  document.querySelector('#mt-sort').value=state.catalogSort||'name';
  document.querySelector('#mt-sort').onchange=event=>{state.catalogSort=event.target.value;mtRenderCatalog()};
  document.querySelector('#mt-new').onclick=()=>mtProductModal();
  document.querySelector('#mt-import').onclick=mtSynchronizeCatalog;
  document.querySelector('#mt-delete-selected').onclick=()=>mtDeleteProducts([...(state.catalogSelected||[])]);
  mtRenderCatalog();
}
function mtModal(inner){
  const overlay=document.createElement('div');overlay.className='modal mt-modal';
  overlay.innerHTML=`<div class="modal-card" role="dialog" aria-modal="true">${inner}</div>`;document.body.append(overlay);
  overlay.addEventListener('click',event=>{if(event.target===overlay)mtCloseModal(overlay)});
  overlay.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>mtCloseModal(overlay));
  return overlay;
}
function mtConfirmAction(message){
  return new Promise(resolve=>{
    const overlay=mtModal(`<h2>Confirmar ação</h2><p>${esc(message)}</p><div class="actions"><button type="button" class="danger mt-confirm-yes">Confirmar</button><button type="button" class="secondary mt-confirm-no">Voltar</button></div>`);
    const finish=value=>{mtCloseModal(overlay);resolve(value)};
    overlay.querySelector('.mt-confirm-yes').onclick=()=>finish(true);
    overlay.querySelector('.mt-confirm-no').onclick=()=>finish(false);
    overlay.addEventListener('click',event=>{if(event.target===overlay)finish(false)});
    overlay.addEventListener('keydown',event=>{if(event.key==='Escape')finish(false)});
    overlay.querySelector('.mt-confirm-no').focus();
  });
}
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('button.cancel,button.remove,button.av-remove,button.admin-av-remove,button.partial-remove,button.return-partial,button.mt-delete,button#mt-delete-selected,button.line-remove');
  if(!button||button.disabled)return;
  if(button.dataset.mtConfirmed==='1'){delete button.dataset.mtConfirmed;return}
  event.preventDefault();event.stopImmediatePropagation();
  const message=button.matches('.cancel')?'Cancelar este palete pendente? O QR poderá ser registrado novamente.':
    button.matches('.mt-delete,#mt-delete-selected')?'Excluir o produto ou os produtos selecionados do catálogo? Os paletes já registrados permanecem no histórico.':
    button.matches('.line-remove')?'Remover esta linha de produto das configurações?':
    button.matches('.return-partial')?'Devolver unidades avulsas ao palete de origem?':
    'Remover este item do recebimento em andamento?';
  if(await mtConfirmAction(message)){button.dataset.mtConfirmed='1';button.click()}
},true);
function mtProductModal(product){
  const overlay=mtModal(`<h2>${product?'Editar produto':'Novo produto'}</h2><form id="mt-product-form" class="form"><label>Código do produto<input name="code" type="number" min="1" required value="${product?.code||''}"></label><label>Nome do produto<input name="name" required maxlength="180" value="${esc(product?.name||'')}"></label><label>Marca<input name="brand" required maxlength="80" value="${esc(product?.brand||'')}"></label><label>Código de barras (EAN-13)<input name="barcode" required inputmode="numeric" pattern="[0-9]{13}" maxlength="13" value="${esc(product?.barcode||'')}"></label><label class="mt-inline-check"><input name="active" type="checkbox" ${product?.active===false?'':'checked'}> Ativo</label><p class="small">A foto será buscada em CODIGO.jpg pelo código do produto.</p><div class="actions"><button>Salvar produto</button><button type="button" class="secondary" data-close>Cancelar</button></div></form>`);
  overlay.querySelector('form').onsubmit=async event=>{event.preventDefault();const form=new FormData(event.target);try{await api('/admin/products',{method:'POST',body:JSON.stringify({originalCode:product?.code,code:Number(form.get('code')),name:form.get('name'),brand:form.get('brand'),barcode:form.get('barcode'),active:form.has('active')})});mtCloseModal(overlay);state.feedback={text:'Produto salvo no catálogo.'};await load()}catch(error){msg(error.message,true)}};
}
const MT_SQL=`SELECT PRO.CODPROD, OBTEM_NOME_LIMPO(PRO.CODPROD) AS DESCRICAO, PRO.MARCA, BAR.CODBARRA
FROM TGFPRO PRO
JOIN TGFMAR MAR ON MAR.DESCRICAO = PRO.MARCA
JOIN TGFBAR BAR ON BAR.CODPROD = PRO.CODPROD AND BAR.CODVOL = PRO.CODVOL
WHERE PRO.ATIVO = 'S'
AND MAR.AD_SEGMENTO = 'MELODIAPET'`;
function mtParseCSV(text){
  const first=text.replace(/^\uFEFF/,'').split(/\r?\n/)[0];
  const delimiter=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(char==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted}
    else if(char===delimiter&&!quoted){row.push(field);field=''}
    else if((char==='\n'||char==='\r')&&!quoted){if(char==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(cell=>cell.trim()))rows.push(row);row=[];field=''}
    else field+=char;
  }
  if(quoted)throw Error('CSV com aspas não fechadas.');row.push(field);if(row.some(cell=>cell.trim()))rows.push(row);
  const headers=(rows.shift()||[]).map(cell=>cell.replace(/^\uFEFF/,'').trim().toUpperCase());
  const indexes=['CODPROD','DESCRICAO','MARCA','CODBARRA'].map(name=>headers.indexOf(name));
  if(indexes.some(index=>index<0))throw Error('O CSV precisa das colunas CODPROD, DESCRICAO, MARCA e CODBARRA.');
  return rows.map((cells,index)=>{
    if(cells.length!==headers.length)throw Error(`A linha ${index+2} tem um número diferente de colunas.`);
    return {code:cells[indexes[0]].trim(),name:cells[indexes[1]].trim(),brand:cells[indexes[2]].trim(),barcode:cells[indexes[3]].trim()};
  });
}
async function mtSynchronizeCatalog(){
 const panel=document.createElement('div');panel.className='mt-busy mt-catalog-progress';panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');
 panel.innerHTML=`<div><span class="mt-stack-loader" aria-hidden="true"><img class="mt-loader-pallet" src="/assets/loader-pallet.webp" alt=""><img class="mt-loader-box mt-loader-box-base-back" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-left" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-right" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-base-front" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-top-back" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-one" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-two" src="/assets/loader-box.webp" alt=""><img class="mt-loader-box mt-loader-box-three" src="/assets/loader-box.webp" alt=""></span><strong>Atualizando cadastro</strong><small class="mt-catalog-stage">Iniciando atualização...</small><div class="mt-progress-track" role="progressbar" aria-label="Atualização em andamento"><span></span></div><small>O tempo depende da conexão e do Sankhya.</small></div>`;
 document.body.append(panel);const text=panel.querySelector('.mt-catalog-stage');let result,error;
 const stageNames={autenticando:'Autenticando no Sankhya...',consultando:'Consultando produtos da indústria...',validando:'Validando o resultado...',salvando:'Salvando o catálogo...'};
 try{
  const response=await fetch('/api/admin/products/synchronize',{method:'POST',mtSkipBusy:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+state.token},body:'{}'});
  if(!response.ok){let detail;try{detail=await response.json()}catch{}throw Error(detail?.error||'Não foi possível iniciar a atualização.')}
  const reader=response.body?.getReader();if(!reader)throw Error('O navegador não permite acompanhar esta atualização.');const decoder=new TextDecoder();let buffer='';
  function receive(line){if(!line.trim())return;const event=JSON.parse(line);if(stageNames[event.stage])text.textContent=stageNames[event.stage];if(event.stage==='erro')error=event.error;if(event.stage==='concluido')result=event.result}
  while(true){const {value,done}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines)receive(line);if(done)break}if(buffer)receive(buffer);
  if(error)throw Error(error);if(!result)throw Error('A conexão foi interrompida. Confira o catálogo antes de tentar novamente.');
  panel.remove();await load();
  const errors=result.errors||[],hasErrors=errors.length>0;
  const grouped=new Map();for(const item of errors){const code=String(item.code||''),key=code?`code:${code}`:`name:${item.name||'desconhecido'}`;if(!grouped.has(key))grouped.set(key,{code,name:item.name,reasons:[],barcodes:[]});const g=grouped.get(key);if(!g.name&&item.name)g.name=item.name;const barcode=String(item.barcode||'');if(!g.barcodes.includes(barcode))g.barcodes.push(barcode);if(!g.reasons.includes(item.reason))g.reasons.push(item.reason)}
  const cards=[['created','Importados','download','green',result.created],['updated','Atualizados','arrows-rotate','blue',result.updated],['inactivated','Inativados','toggle-off','yellow',result.inactivated],['unchanged','Sem alteração','circle-pause','gray',result.unchanged],['errors','Erros','circle-xmark','red',errors.length]];
  const summary=mtModal(`<div class="mt-sync-heading ${hasErrors?'warning':'success'}">${mtIcon(hasErrors?'triangle-exclamation':'circle-check')}<div><h2>Resumo da atualização</h2><p>${hasErrors?'Os produtos válidos foram processados. Alguns precisam de correção.':'Consulta concluída com sucesso.'}</p></div></div><div class="mt-sync-result">${cards.map(([key,label,icon,color,count])=>`<button type="button" class="mt-sync-stat ${color}" data-sync-status="${key}" aria-pressed="false"><span class="mt-sync-stat-top">${mtIcon(icon)}<strong>${fmt(count)}</strong></span><span>${label}</span></button>`).join('')}</div>${hasErrors?`<p class="mt-sync-info">${mtIcon('circle-info')} Por segurança, os produtos existentes não foram inativados nesta atualização. Corrija os registros e tente novamente.</p>`:''}<div class="mt-sync-detail" aria-live="polite"></div><div class="actions"><button type="button" data-close>Concluir</button></div>`);
  summary.classList.add('mt-sync-summary');
  function showStatus(key){const card=cards.find(c=>c[0]===key),items=key==='errors'?[...grouped.values()]:(result.lists?.[key]||[]);summary.querySelectorAll('[data-sync-status]').forEach(button=>{const active=button.dataset.syncStatus===key;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active))});const detail=summary.querySelector('.mt-sync-detail');detail.innerHTML=`<div class="mt-sync-detail-heading ${card[3]}"><strong>${key==='errors'?'Produtos com erro':'Produtos '+card[1].toLowerCase()}</strong><span>${key==='errors'?`${fmt(errors.length)} ocorrências em ${fmt(items.length)} produtos`:`${fmt(items.length)} produto(s)`}</span></div>${items.length?`<div class="${key==='errors'?'mt-sync-error-list':'mt-sync-product-list'}">${items.map(item=>key==='errors'?`<article class="mt-sync-error-item"><strong>${esc(item.code||'Código não informado')}${item.name?' · '+esc(item.name):''}</strong><div class="mt-sync-barcode">Código de barras: ${item.barcodes.map(code=>esc(code||'Não informado')).join(' · ')}</div><ul>${item.reasons.map(reason=>`<li>${esc(reason)}</li>`).join('')}</ul></article>`:`<div class="mt-sync-product-row"><b>${esc(item.code)}</b><span>${esc(item.name)}<small class="mt-sync-barcode">Código de barras: ${esc(item.barcode||'Não informado')}</small></span></div>`).join('')}</div>`:'<p class="mt-sync-empty">Nenhum produto neste status.</p>'}`};
  summary.querySelectorAll('[data-sync-status]').forEach(button=>button.addEventListener('click',()=>showStatus(button.dataset.syncStatus)));showStatus(hasErrors?'errors':'created');summary.querySelector('[data-close]')?.focus();
 }catch(e){panel.remove();const message=String(e.message||'Falha na atualização.');const dialog=mtModal(`<div class="mt-sync-heading error"><i class="fa-solid fa-circle-xmark" aria-hidden="true"></i><div><h2>Não foi possível atualizar</h2><p>${esc(message)}</p></div></div><p class="mt-sync-info"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> O catálogo foi preservado quando a consulta não pôde ser validada.</p><div class="actions"><button type="button" data-close>Fechar</button></div>`);dialog.querySelector('[data-close]')?.focus()}
}
function mtImportModal(){
  const overlay=mtModal(`<h2>Importar cadastro</h2><p>Execute a consulta no SQL Developer do Sankhya, exporte o resultado em CSV com cabeçalhos e selecione o arquivo abaixo. Os produtos existentes são atualizados pelo código; os demais são adicionados. Nenhum produto é removido.</p><pre class="mt-sql"><code>${esc(MT_SQL)}</code></pre><label>Arquivo CSV<input id="mt-csv" type="file" accept=".csv,text/csv,text/plain"></label><p id="mt-import-preview" class="small">Aguardando arquivo.</p><div class="actions"><button type="button" id="mt-import-confirm" disabled>Importar produtos</button><button type="button" class="secondary" data-close>Cancelar</button></div>`);
  const file=overlay.querySelector('#mt-csv'),confirm=overlay.querySelector('#mt-import-confirm'),preview=overlay.querySelector('#mt-import-preview');let rows=[];
  file.onchange=async()=>{try{rows=mtParseCSV(await file.files[0].text());if(!rows.length)throw Error('Arquivo sem produtos.');const existing=new Set((state.products||[]).map(item=>item.code));const additions=rows.filter(row=>!existing.has(Number(row.code))).length;preview.textContent=`${rows.length} produtos no arquivo · ${additions} novos · ${rows.length-additions} para atualizar.`;confirm.disabled=false}catch(error){rows=[];confirm.disabled=true;preview.textContent=error.message;msg(error.message,true)}};
  confirm.onclick=async()=>{try{const result=await api('/admin/products/import',{method:'POST',body:JSON.stringify({rows})});mtCloseModal(overlay);state.feedback={text:`Cadastro importado: ${result.created} novos e ${result.updated} atualizados.`};await load()}catch(error){msg(error.message,true)}};
}

/* Mobile layout and shared avulso cards approved in the HTML previews. */
const mtIsMobile=()=>matchMedia('(max-width:650px), (min-width:651px) and (max-width:1100px) and (orientation:portrait)').matches;
let mtDrawerReturnFocus;
const mtDrawerBackdrop=document.createElement('div');mtDrawerBackdrop.className='mt-responsive-backdrop';mtDrawerBackdrop.setAttribute('aria-hidden','true');document.body.append(mtDrawerBackdrop);
function mtCloseDrawer(restoreFocus=true){
 document.querySelector('.mt-admin-layout')?.classList.remove('mt-mobile-open');mtDrawerBackdrop.classList.remove('active');document.body.classList.remove('mt-responsive-drawer-open');document.querySelector('.mt-mobile-menu')?.setAttribute('aria-expanded','false');
 const aside=document.querySelector('.mt-sidebar');aside?.removeAttribute('role');aside?.removeAttribute('aria-modal');if(mtIsMobile())aside?.setAttribute('inert','');if(restoreFocus)mtDrawerReturnFocus?.focus();
}
function mtOpenDrawer(){
 mtDrawerReturnFocus=document.querySelector('.mt-mobile-menu');const aside=document.querySelector('.mt-sidebar');if(!aside)return;
 aside.removeAttribute('inert');aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');aside.setAttribute('aria-label','Menu de navegação');document.querySelector('.mt-admin-layout').classList.add('mt-mobile-open');mtDrawerBackdrop.classList.add('active');document.body.classList.add('mt-responsive-drawer-open');mtDrawerReturnFocus?.setAttribute('aria-expanded','true');aside.querySelector('.mt-responsive-drawer-close')?.focus();
}
mtDrawerBackdrop.onclick=()=>mtCloseDrawer();
document.addEventListener('click',event=>{
 if(!mtIsMobile())return;
 if(event.target.closest('.mt-mobile-menu')){event.preventDefault();event.stopImmediatePropagation();document.body.classList.contains('mt-responsive-drawer-open')?mtCloseDrawer():mtOpenDrawer();return}
 if(event.target.closest('.mt-responsive-drawer-close')){event.preventDefault();event.stopImmediatePropagation();mtCloseDrawer();return}
 if(event.target.closest('[data-mt-view]'))mtCloseDrawer(false);
},true);
document.addEventListener('keydown',event=>{
 if(!document.body.classList.contains('mt-responsive-drawer-open'))return;
 if(event.key==='Escape'){event.preventDefault();mtCloseDrawer();return}
 if(event.key==='Tab'){const buttons=[...document.querySelectorAll('.mt-sidebar button:not([disabled])')].filter(e=>e.offsetParent!==null),first=buttons[0],last=buttons.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}
});
let mtMobileFieldId=0;
function mtPendingCounter(){
 const table=app.querySelector('.mt-pending-table'),heading=table?.closest('.card')?.querySelector('h2');if(!heading)return;
 heading.classList.add('mt-pending-heading');let counter=heading.querySelector('.mt-pending-count');
 if(!counter){counter=document.createElement('span');counter.className='mt-pending-count';counter.setAttribute('role','status');counter.setAttribute('aria-live','polite');heading.append(counter)}
 const count=mtPhysicalCount((state.pallets||[]).filter(item=>item.status==='PRONTO')),value=fmt(count);
 if(counter.textContent!==value)counter.textContent=value;
 counter.setAttribute('aria-label',`${value} palete${count===1?'':'s'} pendente${count===1?'':'s'}`);
}
function mtResponsiveDecorate(){
 mtPendingCounter();
 const top=document.querySelector('.shell .top');top?.classList.toggle('mt-responsive-admin-header',route==='/admin'&&mtIsMobile());
 const menu=document.querySelector('.mt-mobile-menu');menu?.setAttribute('aria-expanded',String(document.body.classList.contains('mt-responsive-drawer-open')));menu?.setAttribute('aria-label','Abrir menu');
 const aside=document.querySelector('.mt-sidebar');
 if(aside){if(mtIsMobile()&&!document.body.classList.contains('mt-responsive-drawer-open'))aside.setAttribute('inert','');else aside.removeAttribute('inert');const head=aside.querySelector('.mt-sidebar-head');if(head&&!head.querySelector('.mt-responsive-drawer-close')){const close=document.createElement('button');close.type='button';close.className='mt-responsive-drawer-close';close.setAttribute('aria-label','Fechar menu');close.innerHTML=mtIcon('xmark');head.append(close)}}
 document.querySelectorAll('.mt-pending-table').forEach(table=>{const labels=[...table.querySelectorAll('thead th')].map(e=>e.textContent.trim());table.querySelectorAll('tbody tr').forEach(row=>[...row.cells].forEach((cell,index)=>{const label=labels[index]||'';cell.dataset.label=label;if(/pronto/i.test(label))cell.classList.add('mt-responsive-date');if(cell.querySelector('.cancel'))cell.classList.add('mt-responsive-actions')}))});
 document.querySelectorAll('.config-line').forEach(line=>{for(const [key,text]of [['name','Nome da linha'],['match','Texto identificador'],['color','Cor da linha']]){const input=line.querySelector(`[data-line="${key}"]`);if(!input||line.querySelector(`[data-mobile-label="${key}"]`))continue;if(!input.id)input.id=`mt-mobile-line-${++mtMobileFieldId}-${key}`;const label=document.createElement('label');label.className='mt-responsive-field-label';label.dataset.mobileLabel=key;label.htmlFor=input.id;label.textContent=text;(key==='color'?input.closest('.color-field'):input).before(label)}});
}
new MutationObserver(mtResponsiveDecorate).observe(app,{childList:true,subtree:true});
window.addEventListener('resize',()=>{if(!mtIsMobile()){document.querySelector('.mt-sidebar')?.removeAttribute('inert');if(document.body.classList.contains('mt-responsive-drawer-open'))mtCloseDrawer()}mtResponsiveDecorate()});
function mtAvulsoCard(item,action){
 const details=mtProductDetails(item),label=action==='return'?'Devolver':action==='remove'?'Retirar':'Adicionar',classes=action==='return'?'return-partial':action==='remove'?'av-remove mt-avulso-remove':'av-add mt-avulso-add';
 return `<article class="mt-avulso-card"><div class="mt-avulso-info">${mtProductImage({...item,productCode:details.code})}<div class="mt-avulso-copy"><strong>${esc(details.name)}</strong><small>Cód: ${esc(details.code??'—')} · OP ${esc(mtOpNumber(item.op))}</small></div></div><div class="mt-avulso-footer"><span class="mt-avulso-quantity" aria-label="${fmt(item.quantity)} unidades"><strong>${fmt(item.quantity)}</strong><span>unidades</span></span><button type="button" class="secondary ${classes}" data-id="${esc(item.id)}" aria-label="${label} · ${esc(details.name)}">${label}</button></div></article>`;
}
function mtAvulsoGroups(){
 const pending=(state.partials||[]).filter(item=>item.status==='PENDENTE'),selected=new Set(state.batchPartials||[]),chosen=pending.filter(item=>selected.has(item.id)),available=pending.filter(item=>!selected.has(item.id));
 const group=(items,inBatch)=>`<section class="mt-avulso-group ${inBatch?'mt-selected-group':'mt-available-group'}"><h3 class="mt-avulso-group-title">${mtIcon(inBatch?'truck':'box-open')}<span>${inBatch?'No recebimento':'Disponíveis'}</span><span class="mt-avulso-group-count">${items.length}</span></h3>${items.map(item=>mtAvulsoCard(item,inBatch?'remove':'add')).join('')||`<p class="small">${inBatch?'Nenhum avulso adicionado ao recebimento.':'Nenhum avulso disponível.'}</p>`}</section>`;
 return `<section class="card mt-avulso-groups"><h2>Avulsos para recebimento</h2><p class="small">Adicione ou retire avulsos deste recebimento. A assinatura e a leitura dos paletes ficam na aba Paletes.</p>${group(chosen,true)}${group(available,false)}</section>`;
}
function mtWireAvulsoGroups(render){
 document.querySelectorAll('.av-add,.av-remove').forEach(button=>button.onclick=()=>{const selected=new Set(state.batchPartials||[]);button.matches('.av-add')?selected.add(button.dataset.id):selected.delete(button.dataset.id);state.batchPartials=[...selected];state.feedback={text:button.matches('.av-add')?'Avulso adicionado ao recebimento.':'Avulso retirado do recebimento.'};render()});
}
function mtProductionAvulsos(manual=false){
 const items=(state.partials||[]).filter(item=>item.status==='PENDENTE');
 return `<div class="grid"><section class="card span-4"><h2>Adicionar avulso</h2><p class="small">Leia o QR Code do palete de origem e informe a quantidade.</p><div class="scanner"><button type="button" class="accent camera" data-mode="partial">Ler QR Code</button>${manual?'<details><summary class="small">Inserir código manualmente</summary><form id="partial-form" class="form"><label>Texto do QR Code<input name="code" placeholder="Cole o texto do QR Code do palete" required></label><button type="submit">Continuar</button></form></details>':''}</div></section><section class="card span-8"><h2>Avulsos aguardando transferência</h2>${items.map(item=>mtAvulsoCard(item,'return')).join('')||'<p class="small">Nenhum avulso pendente.</p>'}</section></div>`;
}
function mtWireProductionAvulsos(){bindPublic();const form=document.querySelector('#partial-form');if(form)form.onsubmit=event=>{event.preventDefault();partialCode(new FormData(form).get('code'))};document.querySelectorAll('.return-partial').forEach(button=>button.onclick=()=>returnPartial(button.dataset.id))}
const mtResponsiveProduction=production;
production=function(){mtResponsiveProduction();if(state.productionView!=='avulsos')return;const grid=document.querySelector('.shell>.grid');if(grid){grid.outerHTML=mtProductionAvulsos();mtWireProductionAvulsos()}};
const mtResponsiveLogistics=logistics;
logistics=function(){mtResponsiveLogistics();if(state.logisticsView!=='avulsos')return;const card=document.querySelector('.shell>.card');if(card){card.outerHTML=mtAvulsoGroups();mtWireAvulsoGroups(logistics)}};
const mtResponsiveAdmin=admin;
admin=function(){
 const requested=state.adminView||'relatorio';const avulsos=requested==='receber-avulsos';if(avulsos)state.adminView='receber';
 mtCloseDrawer(false);mtResponsiveAdmin();state.adminView=requested;
 const main=document.querySelector('.mt-admin-content');if(!main)return;
 if(requested==='avulso'){main.innerHTML=mtProductionAvulsos(true);mtWireProductionAvulsos()}
 if(avulsos){main.innerHTML=mtAvulsoGroups();mtWireAvulsoGroups(admin)}
 document.querySelectorAll('[data-mt-view]').forEach(button=>{const active=button.dataset.mtView===requested;button.classList.toggle('active',active);button.setAttribute('aria-current',active?'page':'false')});
 mtResponsiveDecorate();
};

// Preserve the receipt being assembled when switching between Paletes and Avulsos.
const mtWireReceiptDraft=betaWireReceipt;
betaWireReceipt=function(){
 mtWireReceiptDraft();
 const canvas=document.querySelector('#signature'),observation=document.querySelector('#observation');if(!canvas)return;
 const snapshot=()=>{state.receiptDraft={observation:observation?.value||'',signature:canvas.dataset.signed?canvas.toDataURL():null}};
 const draft=state.receiptDraft;
 if(draft){if(observation)observation.value=draft.observation;const confirm=document.querySelector('#confirm');if(draft.signature){canvas.dataset.signed='1';const image=new Image();image.onload=()=>{if(canvas.isConnected)canvas.getContext('2d').drawImage(image,0,0)};image.src=draft.signature;if(confirm)confirm.disabled=!((state.batch||[]).length+(state.batchPartials||[]).length+(state.batchDamages||[]).length)}}
 observation?.addEventListener('input',snapshot);canvas.addEventListener('pointerup',snapshot);canvas.addEventListener('pointerleave',snapshot);document.querySelector('#clear')?.addEventListener('click',snapshot);
};

/* Silent operational updates: keep forms, drafts and canvases mounted. */
const MT_LIVE_INTERVAL=5*60*1000;
let mtLiveETag='',mtLiveInFlight=false,mtLiveLastAttempt=Date.now(),mtLiveEpoch=0,mtLivePending=null;
const mtLiveMutationFetch=window.fetch.bind(window);
window.fetch=async function(resource,options={}){
 const mutation=String(resource).startsWith('/api/')&&(options.method||'GET').toUpperCase()!=='GET';
 if(mutation){mtLiveEpoch++;mtLivePending=null;mtLiveETag=''}
 try{return await mtLiveMutationFetch(resource,options)}finally{if(mutation)mtLiveEpoch++}
};
function mtApplyLive(){
 if(!mtLivePending||document.visibilityState!=='visible'||document.querySelector('.modal,.mt-busy,.mt-mobile-open'))return;
 const snapshot=mtLivePending;mtLivePending=null;
 const liveKeys=['pallets','partials','receipts','summary','productCatalog','productLines','defaultProductColor','damageQueue','damageReasons'];
 for(const key of liveKeys)if(key in snapshot)state[key]=snapshot[key];
 const summaryElement=app.querySelector('.movement-summary');if(summaryElement)summaryElement.outerHTML=cards();
 const pendingTable=app.querySelector('.mt-pending-wrapper');if(pendingTable)pendingTable.outerHTML=table(state.pallets.filter(item=>item.status==='PRONTO'),true);
 const productionAvulsos=route==='/producao'&&state.productionView==='avulsos'||route==='/admin'&&state.adminView==='avulso';
 if(productionAvulsos){
  const section=app.querySelector('.grid>.card.span-8');
  if(section){const items=(state.partials||[]).filter(item=>item.status==='PENDENTE');section.innerHTML='<h2>Avulsos aguardando transferência</h2>'+(items.map(item=>mtAvulsoCard(item,'return')).join('')||'<p class="small">Nenhum avulso pendente.</p>');section.querySelectorAll('.return-partial').forEach(button=>button.onclick=()=>returnPartial(button.dataset.id))}
 }
 const groups=app.querySelector('.mt-avulso-groups');
 if(groups){groups.outerHTML=mtAvulsoGroups();mtWireAvulsoGroups(route==='/admin'?admin:logistics)}
 // Rebind only freshly rendered pending actions; other forms remain untouched.
 if(pendingTable)bindPublic();
 mtResponsiveDecorate();mtEnhanceButtons();mtWatchSummaries();
}
async function mtRefreshLive(){
 if(document.visibilityState!=='visible'||mtLiveInFlight||mtBusyCount>0||route==='/admin'&&!state.token)return;
 mtLiveInFlight=true;mtLiveLastAttempt=Date.now();const epoch=mtLiveEpoch,token=state.token;
 try{
  const response=await fetch(route==='/admin'?'/api/live':'/api/public/live',{headers:{...(route==='/admin'?{Authorization:'Bearer '+token}:{}),...(mtLiveETag?{'If-None-Match':mtLiveETag}:{})},cache:'no-store'});
  if(epoch!==mtLiveEpoch||token!==state.token)return;
  if(response.status===401&&route==='/admin'){sessionStorage.removeItem('adminToken');localStorage.removeItem('adminToken');state.token='';mtLiveETag='';mtLivePending=null;mtCloseDrawer(false);adminLogin();msg('Sessão expirada. Entre novamente.',true);return}
  if(response.status===304){mtApplyLive();return}
  if(!response.ok)return;
  const snapshot=await response.json();if(epoch!==mtLiveEpoch||token!==state.token)return;
  mtLiveETag=response.headers.get('ETag')||'';mtLivePending=snapshot;mtApplyLive();
 }catch{/* Temporary network failures do not clear sessions or interrupt work. */}
 finally{mtLiveInFlight=false}
}
setInterval(mtRefreshLive,MT_LIVE_INTERVAL);
const mtLiveResume=()=>{if(document.visibilityState==='visible'&&Date.now()-mtLiveLastAttempt>15000)mtRefreshLive();else mtApplyLive()};
document.addEventListener('visibilitychange',mtLiveResume);window.addEventListener('focus',mtLiveResume);
new MutationObserver(()=>{if(mtLivePending)mtApplyLive()}).observe(document.body,{childList:true,subtree:true});

const mtCodeReportGroups=reportGroups;
reportGroups=function(){return mtCodeReportGroups().map(receipt=>({...receipt,pallets:receipt.pallets.map(item=>({...item,product:mtProductDetails(item).name})),partials:receipt.partials.map(item=>({...item,product:mtProductDetails(item).name}))}))};
const mtCodeDecorateBatch=mtDecorateBatch;
mtDecorateBatch=function(){mtCodeDecorateBatch();const list=app.querySelector('.card.span-7 .scanlist');if(!list)return;const selected=new Set(state.batch||[]),pendingGroups=new Map();for(const item of state.pallets||[]){if(item.status==='PRONTO'&&item.mixedPalletId&&selected.has(item.id))pendingGroups.set(item.mixedPalletId,(state.pallets||[]).filter(p=>p.status==='PRONTO'&&p.mixedPalletId===item.mixedPalletId&&!selected.has(p.id)).length)}let hint=list.parentElement.querySelector('.mt-mixed-scan-hint');if(pendingGroups.size){if(!hint){hint=document.createElement('p');hint.className='mt-mixed-scan-hint';list.after(hint)}const missing=[...pendingGroups.values()].reduce((a,b)=>a+b,0);hint.textContent=missing?`Palete misto: faltam ${missing} QR Code(s). Leia todos os produtos antes de confirmar.`:'Todos os QR Codes dos paletes mistos adicionados foram lidos.'}else hint?.remove();const chosen=(state.batch||[]).map(id=>(state.pallets||[]).find(item=>item.id===id&&item.status==='PRONTO')).filter(Boolean);list.querySelectorAll(':scope>li').forEach((row,index)=>{const item=chosen[index];if(!item)return;const details=mtProductDetails(item),button=row.querySelector('button');row.replaceChildren();row.insertAdjacentHTML('beforeend',mtProductImage({...item,productCode:details.code})+`<span><strong>${esc(details.name)}</strong><small class="small" style="display:block">Cód: ${details.code??'—'} · OP ${esc(mtOpNumber(item.op))} · ${fmt(item.quantity)} und${item.mixedPalletId?' · Palete misto':''}</small></span>`);if(button)row.append(button)})};


// Paletes mistos mantêm cada QR e registro original; o identificador agrupa o palete físico.
let mtMerging=false,mtMergeSelection=new Set();
const mtMixedBaseTable=table;
table=function(items,cancel=false){
 if(!cancel)return mtMixedBaseTable(items,false);
 const singles=items.filter(p=>!p.mixedPalletId),groups=new Map();
 for(const p of items)if(p.mixedPalletId){const a=groups.get(p.mixedPalletId)||[];a.push(p);groups.set(p.mixedPalletId,a)}
 mtMergeSelection=new Set([...mtMergeSelection].filter(id=>singles.some(p=>p.id===id)));
 const tpl=document.createElement('template');tpl.innerHTML=mtMixedBaseTable(singles,true);
 if(mtMerging)tpl.content.querySelectorAll('tbody tr').forEach((row,i)=>{if(!singles[i])return;const cell=row.querySelector('td'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='mt-mix-check';checkbox.dataset.mixSelect=singles[i].id;checkbox.checked=mtMergeSelection.has(singles[i].id);checkbox.setAttribute('aria-label',`Selecionar ${mtProductDetails(singles[i]).name}, OP ${mtOpNumber(singles[i].op)}, ${fmt(singles[i].quantity)} unidades`);cell.prepend(checkbox)});
 const mixed=[...groups.entries()].map(([id,parts])=>{const unique=[...new Map(parts.map(p=>{const d=mtProductDetails(p);return [d.code??d.name,p]})).values()],quantity=parts.reduce((n,p)=>n+Number(p.quantity),0);let itemTable=mtMixedBaseTable(parts,false).replace('<table>','<table class="mt-pending-table mt-mixed-items">');return `<details class="mt-mixed-card"><summary><span class="mt-mixed-photos">${unique.map(p=>mtProductImage(p)).join('')}</span><span class="mt-mixed-copy"><strong>Palete misto</strong><small><b>${unique.length}</b> produto${unique.length===1?'':'s'} diferente${unique.length===1?'':'s'} · <b>${fmt(quantity)}</b> unidades</small></span><span class="badge">PRONTO</span><span class="mt-mixed-arrow" aria-hidden="true"><svg viewBox="0 0 320 512" fill="currentColor"><path d="M143 352.3c9.4 9.4 24.6 9.4 33.9 0l136-136c9.4-9.4 9.4-24.6 0-33.9s-24.6-9.4-33.9 0L160 301.4 41 182.3c-9.4-9.4-24.6-9.4-33.9 0s-9.4 24.6 0 33.9l136 136z"/></svg></span></summary><div class="mt-mixed-body">${itemTable}<div class="mt-mixed-actions"><button type="button" class="secondary mt-unmerge" data-group="${esc(id)}">Desfazer mesclagem</button></div></div></details>`}).join('');
 return `<div class="mt-pending-wrapper"><div class="mt-mix-toolbar"><button type="button" class="accent mt-mix-start" ${mtMerging?'hidden':''}>Mesclar paletes</button>${mtMerging?`<div class="mt-mix-select-info"><span><strong>Selecione os paletes que estão juntos fisicamente</strong><small>${mtMergeSelection.size} selecionado(s) · mínimo de 2</small></span><button type="button" class="secondary mt-mix-cancel">Voltar</button><button type="button" class="accent mt-mix-confirm" ${mtMergeSelection.size<2?'disabled':''}>Mesclar selecionados</button></div>`:''}</div><h3 class="mt-pending-subtitle">Paletes individuais <span>${singles.length}</span></h3>${tpl.innerHTML}<div class="mt-mixed-section"><h3 class="mt-pending-subtitle">Paletes mistos <span>${groups.size}</span></h3><p class="small">Paletes com produtos juntos. Toque para ver os itens.</p>${mixed||'<p class="small">Nenhum palete misto pendente.</p>'}</div></div>`;
};
function mtUpdatePendingView(){const wrapper=app.querySelector('.mt-pending-wrapper');if(!wrapper)return;wrapper.outerHTML=table((state.pallets||[]).filter(p=>p.status==='PRONTO'),true);bindPublic();mtResponsiveDecorate();mtEnhanceButtons()}
app.addEventListener('change',event=>{const target=event.target;if(!target.matches('[data-mix-select]'))return;target.checked?mtMergeSelection.add(target.dataset.mixSelect):mtMergeSelection.delete(target.dataset.mixSelect);const info=app.querySelector('.mt-mix-select-info small'),button=app.querySelector('.mt-mix-confirm');if(info)info.textContent=`${mtMergeSelection.size} selecionado(s) · mínimo de 2`;if(button)button.disabled=mtMergeSelection.size<2});
app.addEventListener('click',async event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.matches('.mt-mix-start')){mtMerging=true;mtMergeSelection.clear();mtUpdatePendingView();return}
 if(button.matches('.mt-mix-cancel')){mtMerging=false;mtMergeSelection.clear();mtUpdatePendingView();return}
 if(button.matches('.mt-mix-confirm')){if(mtMergeSelection.size<2)return;if(!await mtConfirmAction('Confirma que os paletes selecionados estão juntos fisicamente em um único palete?'))return;try{await api('/public/pallets/merge',{method:'POST',body:JSON.stringify({ids:[...mtMergeSelection]})});mtMerging=false;mtMergeSelection.clear();state.feedback={text:'Paletes mesclados com sucesso.'};await load()}catch(error){msg(error.message,true)}return}
 if(button.matches('.mt-unmerge')){if(!await mtConfirmAction('Desfazer a mesclagem e voltar a listar os itens como paletes individuais?'))return;try{await api('/public/pallets/unmerge',{method:'POST',body:JSON.stringify({mixedPalletId:button.dataset.group})});state.feedback={text:'Mesclagem desfeita com sucesso.'};await load()}catch(error){msg(error.message,true)}}
});

async function mtIntegration(card){
 const labels={integration:'Integração',settings:'Configurações',catalog:'Catálogo de Produtos'};
 const refresh=async()=>{await load()};
 try{const c=await api('/admin/integration');if(!card.isConnected)return;card.innerHTML=`<h2>Integração</h2><form id="integration-form" class="form"><section class="settings-section"><h3>Discord</h3><label>Webhook do Discord<input name="webhook" type="password" autocomplete="new-password" placeholder="${c.webhookConfigured?'Configurado · preencha para substituir':'Informe o webhook'}"></label><p class="small">Os dias e horários dos relatórios continuam em Configurações.</p><button type="button" id="integration-discord-test" class="secondary">Enviar teste</button></section><section class="settings-section"><h3>Endereço do sistema</h3><label>Endereço do servidor<input name="host" value="${esc(c.host||'localhost')}" required></label><p class="small">A alteração é salva para configuração: aplicar um novo endereço HTTPS exige ajuste e recriação do serviço Caddy.</p><button type="button" id="integration-cert" class="secondary">Baixar certificado público</button></section><section class="settings-section"><h3>Conexão com Sankhya</h3><label>Ambiente<select name="ambiente"><option value="sandbox" ${c.ambiente==='sandbox'?'selected':''}>Sandbox</option><option value="producao" ${c.ambiente==='producao'?'selected':''}>Produção</option></select></label><label>Client ID<input name="clientId" autocomplete="off" placeholder="${c.clientIdConfigured?'Configurado · preencha para substituir':'Informe o Client ID'}"></label><label>Client Secret<input name="clientSecret" type="password" autocomplete="new-password" placeholder="${c.secretConfigured?'Configurado · preencha para substituir':'Informe o Client Secret'}"></label><label>Token da integração<input name="token" type="password" autocomplete="new-password" placeholder="${c.tokenConfigured?'Configurado · preencha para substituir':'Informe o token'}"></label><p class="small">As credenciais são armazenadas no servidor sem criptografia.</p></section><section class="settings-section"><h3>Controle de acessos</h3><p class="small">Usuários não cadastrados podem entrar no Admin, mas não têm acesso a estas três telas.</p><div class="mt-permissions-scroll"><table class="mt-permissions"><thead><tr><th scope="col">Selecionar</th><th scope="col">Usuário</th>${Object.values(labels).map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody id="integration-access">${c.access.map(code=>{const u=c.accessUsers?.[String(code)]||{};return `<tr data-access-code="${code}"><td><input class="mt-product-select integration-select" type="checkbox" value="${code}" aria-label="Selecionar usuário ${code}"></td><th scope="row">${esc(u.name||'Nome indisponível')}<br><small>Cód. ${esc(code)} · ${esc(u.group||'Sem grupo informado')}</small></th>${Object.entries(labels).map(([key,label])=>`<td><input class="mt-product-select" type="checkbox" data-access-field="${key}" aria-label="${label} para o usuário ${code}" ${c.permissions?.[code]?.[key]?'checked':''}></td>`).join('')}</tr>`}).join('')}</tbody></table></div><div class="mt-access-actions"><span id="integration-remove-count">0 selecionados</span><button type="button" id="integration-remove-selected" class="danger" disabled>Remover selecionados</button><button type="button" id="integration-add" class="secondary">Adicionar usuários</button><button type="button" id="integration-save-permissions" disabled>Salvar permissões</button></div></section><div class="actions"><button>Salvar integração</button></div></form>`;
 card.querySelector('#integration-form').onsubmit=async e=>{e.preventDefault();try{await api('/admin/integration',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg('Configurações salvas.');mtIntegration(card)}catch(e){msg(e.message,true)}};
 card.querySelector('#integration-discord-test').onclick=async()=>{try{await api('/admin/test-discord',{method:'POST'});msg('Mensagem de teste enviada.')}catch(e){msg(e.message,true)}};
 card.querySelector('#integration-cert').onclick=async()=>{try{const r=await fetch('/api/admin/integration/certificate',{headers:{Authorization:'Bearer '+state.token}});if(!r.ok)throw Error('Certificado ainda não disponível.');let u=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=u;a.download='movetrack-ca.crt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}catch(e){msg(e.message,true)}};
 const removeBtn=card.querySelector('#integration-remove-selected'),removeCount=card.querySelector('#integration-remove-count');
 const removeSelection=()=>[...card.querySelectorAll('.integration-select:checked')].map(el=>Number(el.value));
 const permissionBtn=card.querySelector('#integration-save-permissions'),changed=new Set();
 card.querySelector('#integration-access').addEventListener('change',e=>{
   const count=removeSelection().length;
   removeCount.textContent=`${count} selecionado${count===1?'':'s'}`;removeBtn.disabled=count===0;
   if(e.target.dataset.accessField){changed.add(Number(e.target.closest('tr').dataset.accessCode));permissionBtn.disabled=false;}
 });
 permissionBtn.onclick=async()=>{
   const codes=[...changed],permissions={};
   for(const code of codes){
     const row=card.querySelector('[data-access-code="'+code+'"]');
     permissions[code]=Object.fromEntries([...row.querySelectorAll('[data-access-field]')].map(input=>[input.dataset.accessField,input.checked]));
   }
   permissionBtn.disabled=true;
   try{await api('/admin/integration/access-batch',{method:'POST',body:JSON.stringify({action:'permissions',codes,permissions})});state.feedback={text:'Permissões salvas.'};await refresh();}
   catch(e){permissionBtn.disabled=false;msg(e.message,true)}
 };
 removeBtn.onclick=async()=>{const codes=removeSelection();if(!codes.length)return;try{if(!await mtConfirmAction(`Remover as permissões de ${codes.length} usuário(s)?`))return;removeBtn.disabled=true;await api('/admin/integration/access-batch',{method:'POST',body:JSON.stringify({action:'remove',codes})});state.feedback={text:'Acessos removidos.'};await refresh()}catch(e){removeBtn.disabled=false;msg(e.message,true)}};
 card.querySelector('#integration-add').onclick=async()=>{let m=mtModal('<h2>Adicionar usuários</h2><p>Consultando usuários ativos...</p><div class="actions"><button type="button" data-close>Fechar</button></div>');try{let {users}=await api('/admin/integration/users');let p=m.querySelector('p');p.outerHTML='<label>Pesquisar por nome, código ou grupo<input id="integration-search" type="search" placeholder="Digite para pesquisar"></label><div id="integration-results" class="mt-access-list mt-access-scroll"></div><div class="mt-access-actions"><span id="integration-add-count">0 selecionados</span><button type="button" id="integration-add-selected" disabled>Adicionar selecionados</button></div>';let input=m.querySelector('#integration-search'),results=m.querySelector('#integration-results'),selected=new Set(),addBtn=m.querySelector('#integration-add-selected'),count=m.querySelector('#integration-add-count');
 function updateCount(){count.textContent=`${selected.size} selecionado${selected.size===1?'':'s'}`;addBtn.disabled=selected.size===0}
 function draw(){let q=input.value.trim().toLowerCase();results.innerHTML=users.filter(u=>`${u.code} ${u.name} ${u.group||''}`.toLowerCase().includes(q)).map(u=>{let exists=c.access.includes(u.code);return `<label class="mt-access-row ${exists?'mt-access-existing':''}"><input class="mt-product-select integration-add-select" type="checkbox" value="${u.code}" ${selected.has(u.code)?'checked':''} ${exists?'disabled':''}><span><strong>${esc(u.name)}</strong><small>Cód. ${esc(u.code)} · ${esc(u.group||'Sem grupo informado')}${exists?' · Já possui acesso':''}</small></span></label>`}).join('')||'<p>Nenhum usuário encontrado.</p>'}
 results.addEventListener('change',event=>{if(!event.target.matches('.integration-add-select'))return;const code=Number(event.target.value);event.target.checked?selected.add(code):selected.delete(code);updateCount()});input.oninput=draw;addBtn.onclick=async()=>{if(!selected.size)return;addBtn.disabled=true;try{await api('/admin/integration/access-batch',{method:'POST',body:JSON.stringify({action:'add',codes:[...selected]})});mtCloseModal(m);msg('Usuários adicionados.');mtIntegration(card)}catch(e){addBtn.disabled=false;msg(e.message,true)}};draw()}catch(e){m.querySelector('p').textContent=e.message}};
 }catch(e){card.innerHTML=`<h2>Integração</h2><p>${esc(e.message)}</p>`}
}
