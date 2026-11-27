const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {productCode,productDetails,restoreProductCodes}=require('./product-code');
const {monthlyPdf}=require('./reports');
const {synchronize,updateCatalog}=require('./sankhya-catalog');
const integration=require('./integration-store');
const {loginSankhya}=require('./sankhya-user-login');
let catalogSyncRunning=false;
const {physicalCount,mix,unmix,requireSeparate,checkReceipt}=require('./mixed-pallets');
const {digestText}=require('./discord-digest');
const {createMonthlyScheduler}=require('./monthly-report');
const damage = require('./damage-workflow');
const DAMAGE_REASONS = ['Embalagem rasgada ou furada','Embalagem aberta ou com falha de selagem','Embalagem amassada ou deformada','Produto com vazamento','Embalagem suja ou molhada','Etiqueta ou identificação danificada','Outro'];

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const SETTINGS_FILE = path.join(path.dirname(DATA_FILE), 'settings.json');
const PUBLIC = path.join(__dirname, 'public');
// Private session hashes are persisted alongside operational data, never in public assets.
const SESSIONS_FILE = path.join(path.dirname(DATA_FILE), 'sessions.json');
const sessionKey = token => crypto.createHash('sha256').update(token).digest('hex');
const credentialKey = user => sessionKey(user.password.value);
function readSessions(){
  try{return new Map(Object.entries(JSON.parse(fs.readFileSync(SESSIONS_FILE,'utf8'))).filter(([,session])=>session.remember&&session.expiresAt>Date.now()))}
  catch(error){if(error.code!=='ENOENT')throw error;return new Map()}
}
const sessions = readSessions();
function saveSessions(){
  const persistent={};
  for(const [key,session] of sessions){if(session.expiresAt<=Date.now())sessions.delete(key);else if(session.remember)persistent[key]=session}
  fs.mkdirSync(path.dirname(SESSIONS_FILE),{recursive:true});
  const temporary=SESSIONS_FILE+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify(persistent),{mode:0o600});
  fs.renameSync(temporary,SESSIONS_FILE);fs.chmodSync(SESSIONS_FILE,0o600);
}
const INITIAL_PRODUCTS = require('./catalog-seed.json').map(([code, name, brand, barcode]) => ({ code, name, brand, barcode, active: true }));

function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, value: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function matches(password, stored) {
  return crypto.timingSafeEqual(Buffer.from(hash(password, stored.salt).value, 'hex'), Buffer.from(stored.value, 'hex'));
}
function now() { return new Date().toISOString(); }
function seed() {
  const password = process.env.ADMIN_PASSWORD;
  return {
    users: password ? [{ id: 'admin', name: 'Administrador', sector: 'Administrador', username: 'admin', password: hash(password), forcePasswordChange: false, active: true }] : [],
    pallets: [], partials: [], receipts: [], products: INITIAL_PRODUCTS, resetRequests: [], settings: { discordWebhook: '', discordHour: '18:00', discordDays: [1,2,3,4,5], lastDiscordDigest: '', monthlyReportEnabled:true, monthlyReportDay:1, monthlyReportHour:'07:00', monthlyReportEnabledAt:now(), defaultProductColor:'#001834', productLines: [{name:'BIOAVIS BITS',match:'BIOAVIS BITS',color:'#17341E'},{name:'BIOAVIS MIX',match:'BIOAVIS MIX',color:'#2E2B62'},{name:'M1X SEED',match:'M1X SEED',color:'#FFCD10'},{name:'HPRO',match:'HPRO',color:'#E2752A'},{name:'ZOOPRIME',match:'ZOOPRIME',color:'#2C2B26'}] }
  };
}
function defaultSettings() { return { ...seed().settings, damageReasons: DAMAGE_REASONS.slice() }; }
function normalizeSettings(settings = {}) { const defaults = defaultSettings(); return { ...defaults, ...settings, damageReasons: Array.isArray(settings.damageReasons) ? settings.damageReasons : DAMAGE_REASONS.slice(), productLines: settings.productLines || defaults.productLines, defaultProductColor: settings.defaultProductColor || defaults.defaultProductColor }; }
function readSettingsBackup() { try { return normalizeSettings(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch { return null; } }
function readData() { if (!fs.existsSync(DATA_FILE)) { const data = seed(); data.settings = readSettingsBackup() || normalizeSettings(data.settings); writeData(data); return data; } const data=JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));const missingMonthlyStart=!data.settings?.monthlyReportEnabledAt;data.settings=normalizeSettings(data.settings||readSettingsBackup()||{});if(!Array.isArray(data.products))data.products=INITIAL_PRODUCTS.map(product=>({...product}));if(restoreProductCodes(data)||missingMonthlyStart)writeData(data);return data; }
function writeData(data) { fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true }); fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(normalizeSettings(data.settings), null, 2)); }
function monthlySettings(current,input){
 if(input.monthlyReportEnabled===undefined)return{};
 if(typeof input.monthlyReportEnabled!=='boolean')throw Error('Informe Sim ou Não para o relatório mensal.');
 const day=Number(input.monthlyReportDay),hour=String(input.monthlyReportHour||'');
 if(!Number.isInteger(day)||day<1||day>31)throw Error('Informe um dia de envio entre 1 e 31.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour))throw Error('Informe o horário mensal no formato 24h (HH:MM).');
 const changed=current.monthlyReportEnabled!==input.monthlyReportEnabled||Number(current.monthlyReportDay)!==day||current.monthlyReportHour!==hour;
 return{monthlyReportEnabled:input.monthlyReportEnabled,monthlyReportDay:day,monthlyReportHour:hour,monthlyReportEnabledAt:changed?now():current.monthlyReportEnabledAt};
}
function publicUser(u) { return { id: u.id, name: u.name, sector: u.sector, username: u.username, active: u.active, forcePasswordChange: u.forcePasswordChange, code:u.code, permissions:u.permissions,integrationAllowed:u.permissions?.integration===true }; }
function tokenUser(req,data){
 const key=sessionKey((req.headers.authorization||'').replace('Bearer ','')),session=sessions.get(key);
 if(!session)return null;
 if(session.sankhyaCode!==undefined){if(session.expiresAt<=Date.now()){sessions.delete(key);saveSessions();return null}return {id:'sankhya:'+session.sankhyaCode,code:session.sankhyaCode,name:session.username,username:session.username,sector:'Administrador',active:true,permissions:integration.permissionsFor(integration.read(),session.sankhyaCode)}}
 // Local administrative sessions from versions before 1.8.0 cannot bypass Sankhya login.
 sessions.delete(key);saveSessions();return null;
}
function damageQueue(data){return (data.damages||[]).filter(d=>d.damaged||d.processing||d.available||d.awaitingWriteoff).map(({id,product,productCode,barcode,damaged,processing,available,awaitingWriteoff})=>({id,product,productCode,barcode,damaged,processing,available,awaitingWriteoff}))}
function sendLive(req,res,data,admin=false){
 const snapshot={pallets:data.pallets,partials:data.partials||[],receipts:admin?data.receipts:undefined,summary:summary(data),damageQueue:damageQueue(data),damageReasons:data.settings.damageReasons,productCatalog:data.products.filter(item=>item.active).map(({code,name})=>({code,name})),productLines:data.settings.productLines||[],defaultProductColor:data.settings.defaultProductColor||'#001834'};
 const payload=JSON.stringify(snapshot),etag='"'+crypto.createHash('sha256').update(payload).digest('hex')+'"';
 const headers={'ETag':etag,'Cache-Control':'private, no-cache','Vary':'Authorization','Content-Type':'application/json; charset=utf-8'};
 if(req.headers['if-none-match']===etag){res.writeHead(304,headers);return res.end()}
 res.writeHead(200,headers);res.end(payload);
}
function send(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); }
function body(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', d => raw += d); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('JSON inválido')); } }); }); }
function can(user, sectors) { return user && sectors.includes(user.sector); }
function pending(data) { return data.pallets.filter(p => p.status === 'PRONTO'); }
function allowReregister(data, id) {
  const prior=data.pallets.filter(p=>p.id===id);
  if(prior.some(p=>p.status!=='CANCELADO')) return false;
  for(const cancelled of prior){
    const archivedId=`${id}::cancelled::${crypto.randomUUID()}`;
    cancelled.originalQrId=id;
    cancelled.id=archivedId;
    for(const partial of data.partials||[])if(partial.sourcePalletId===id)partial.sourcePalletId=archivedId;
  }
  return true;
}
function summary(data){const items=pending(data),partials=(data.partials||[]).filter(item=>item.status==='PENDENTE'),groups=new Map();for(const item of [...items,...partials]){const details=productDetails(data,item),key=details.code?'code:'+details.code:'name:'+details.name;const row=groups.get(key)||{product:details.name,productCode:details.code,quantity:0};row.quantity+=Number(item.quantity);groups.set(key,row)}return{pallets:physicalCount(items),partials:partials.length,products:[...groups.values()].sort((a,b)=>a.product.localeCompare(b.product,'pt-BR'))}}
async function sendDiscord(data) { if (process.env.MOVETRACK_TEST_LOCAL==='1') throw Error('Envio ao Discord desativado no ambiente local de teste.'); if (!data.settings.discordWebhook) return; const result = await fetch(data.settings.discordWebhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: digestText(data) }) }); if (!result.ok) throw new Error('Webhook recusado pelo Discord'); }
function parseCode(code) {
  const value = String(code || '').trim();
  if (value.startsWith('{')) { const x = JSON.parse(value); return { id: x.id, product: x.product, productCode: x.productCode ?? x.codprod, op: String(x.op), quantity: Number(x.quantity) }; }
  const parts = value.split('|');
  if (parts.length === 4) return { id: parts[0], product: parts[1], op: parts[2], quantity: Number(parts[3]) };
  throw new Error('QR inválido. Use IDENTIFICADOR|PRODUTO|OP|QUANTIDADE.');
}
function catalogCode(data,pallet){return productCode(pallet)}

function productInput(input) {
  const code = Number(input.code ?? input.CODPROD);
  const name = String(input.name ?? input.DESCRICAO ?? '').trim();
  const brand = String(input.brand ?? input.MARCA ?? '').trim();
  const barcode = String(input.barcode ?? input.CODBARRA ?? '').trim();
  if (!Number.isSafeInteger(code) || code <= 0 || !name || !brand || name.length > 180 || brand.length > 80) throw new Error('Informe código, descrição e marca válidos.');
  if (!/^\d{13}$/.test(barcode)) throw new Error(`Código de barras inválido para o produto ${code}: informe 13 dígitos.`);
  let sum = 0;
  for (let index = 0; index < 12; index++) sum += Number(barcode[index]) * (index % 2 ? 3 : 1);
  if ((10 - sum % 10) % 10 !== Number(barcode[12])) throw new Error(`Dígito verificador inválido para o produto ${code}.`);
  return { code, name, brand, barcode, active: input.active !== false };
}
function mergeProducts(existing, incoming) {
  const byCode = new Map(existing.map(product => [product.code, {...product}]));
  const seen = new Set();
  let created = 0, updated = 0;
  for (const product of incoming) {
    if (seen.has(product.code)) throw new Error(`Produto ${product.code} repetido na importação.`);
    seen.add(product.code);
    if (byCode.has(product.code)) updated++; else created++;
    byCode.set(product.code, product);
  }
  const barcodes = new Map();
  for (const product of byCode.values()) {
    if (barcodes.has(product.barcode)) throw new Error(`Código de barras ${product.barcode} repetido nos produtos ${barcodes.get(product.barcode)} e ${product.code}.`);
    barcodes.set(product.barcode, product.code);
  }
  return { products: [...byCode.values()], created, updated };
}

async function listActiveUsers(c){
 const bases={sandbox:'https://api.sandbox.sankhya.com.br',producao:'https://api.sankhya.com.br'},base=bases[c.ambiente];if(!base||!c.clientId||!c.clientSecret||!c.token)throw Error('Credenciais de integração ausentes.');
 const opt={redirect:'error',signal:AbortSignal.timeout(30000)};let a,r;try{a=await fetch(base+'/authenticate',{...opt,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Token':c.token},body:new URLSearchParams({grant_type:'client_credentials',client_id:c.clientId,client_secret:c.clientSecret})});if(!a.ok)throw Error();a=await a.json();if(!a.access_token)throw Error();r=await fetch(base+'/gateway/v1/mge/service.sbr?serviceName=DbExplorerSP.executeQuery&outputType=json',{...opt,method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+a.access_token},body:JSON.stringify({serviceName:'DbExplorerSP.executeQuery',requestBody:{sql:"SELECT USU.CODUSU, USU.NOMEUSU, GRU.NOMEGRUPO, COUNT(*) OVER () AS TOTAL_REGISTROS FROM TSIUSU USU LEFT JOIN TSIGRU GRU ON USU.CODGRUPO = GRU.CODGRUPO WHERE USU.DTLIMACESSO >= SYSDATE ORDER BY USU.NOMEUSU"}})});if(!r.ok)throw Error();r=await r.json()}catch{throw Error('Não foi possível consultar usuários ativos no Sankhya.');}
 if(String(r.status)!=='1'||!Array.isArray(r.responseBody?.rows))throw Error('Não foi possível consultar usuários ativos no Sankhya.');
 const fields=(r.responseBody.fieldsMetadata?.field||r.responseBody.fieldsMetadata||[]).map(x=>String(x.name||x.fieldName||x).toUpperCase()),rows=r.responseBody.rows,unwrap=v=>v&&typeof v==='object'&&'$' in v?v.$:v;
 if(!rows.length)return [];let users=rows.map(row=>{let obj={};if(Array.isArray(row)){if(row.length!==fields.length)throw Error('Resposta incompleta de usuários.');fields.forEach((f,i)=>obj[f]=unwrap(row[i]));}else for(const [k,v] of Object.entries(row))obj[k.toUpperCase()]=unwrap(v);if(Number(obj.TOTAL_REGISTROS)!==rows.length)throw Error('Lista incompleta de usuários.');let code=Number(obj.CODUSU),name=String(obj.NOMEUSU||''),group=String(obj.NOMEGRUPO||'');if(!Number.isSafeInteger(code)||code<0||!name)throw Error('Resposta inválida de usuários.');return {code,name,group}});return users;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
    const pages = { '/': 'index.html', '/producao': 'producao.html', '/logistica': 'logistica.html', '/admin': 'admin.html' };
    const file = pages[url.pathname] || url.pathname.slice(1);
    const target = path.resolve(PUBLIC, file);
    if (!target.startsWith(PUBLIC) || !fs.existsSync(target)) { res.writeHead(404); return res.end('Não encontrado'); }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
    res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' }); return fs.createReadStream(target).pipe(res);
  }
  let data = readData();
  try {
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const b=await body(req); const c=integration.read();let identity;
      try{identity=await loginSankhya({ambiente:c.ambiente,clientId:c.clientId,clientSecret:c.clientSecret,token:c.token,username:String(b.username||''),password:String(b.password||'')})}catch(e){return send(res,401,{error:e.message})}
      const token=crypto.randomBytes(24).toString('hex'),remember=b.remember===true,username=String(b.username||'');
      sessions.set(sessionKey(token),{sankhyaCode:identity.code,username,remember,expiresAt:Date.now()+(remember?30*24:12)*60*60*1000});saveSessions();
      return send(res,200,{token,user:publicUser({id:'sankhya:'+identity.code,code:identity.code,name:username,username,sector:'Administrador',active:true,permissions:integration.permissionsFor(c,identity.code)})});
    }
    if(req.method==='POST'&&url.pathname==='/api/logout'){sessions.delete(sessionKey((req.headers.authorization||'').replace('Bearer ','')));saveSessions();return send(res,200,{ok:true})}
    if (req.method === 'POST' && url.pathname === '/api/reset-request') { const b = await body(req); const u = data.users.find(x => x.username.toLowerCase() === String(b.username || '').toLowerCase()); if (u) { data.resetRequests = data.resetRequests.filter(x => x.userId !== u.id); data.resetRequests.push({ id: crypto.randomUUID(), userId: u.id, requestedAt: now() }); writeData(data); } return send(res, 200, { ok: true }); }
    if(req.method==='GET'&&url.pathname==='/api/public/live')return sendLive(req,res,data);
    if (req.method === 'GET' && url.pathname === '/api/public/bootstrap') return send(res, 200, { pallets: data.pallets, partials:data.partials||[], damageQueue:damageQueue(data), damageReasons:data.settings.damageReasons, summary: summary(data), productCatalog: data.products.filter(item=>item.active).map(({code,name,barcode,brand})=>({code,name,barcode,brand})), productLines: data.settings.productLines || [], defaultProductColor: data.settings.defaultProductColor || '#001834' });
    if(req.method==='POST' && url.pathname==='/api/public/damages/lookup'){
      const b=await body(req);data=readData();const barcode=String(b.barcode||'').trim();
      const p=barcode&&data.products.find(p=>p.active&&String(p.barcode||'')===barcode);
      if(!p)throw Error('Produto ativo não encontrado no catálogo.');
      return send(res,200,{product:{code:p.code,name:p.name,brand:p.brand,barcode}});
    }
    if(req.method==='POST' && url.pathname==='/api/public/damages') {
      const b=await body(req);data=readData();data.damages=data.damages||[];
      const barcode=String(b.barcode||'').trim();
      const matches=data.products.filter(p=>barcode && p.active && String(p.barcode||'')===barcode);
      if(matches.length!==1)throw Error(matches.length?'Código de barras associado a mais de um produto.':'Produto não encontrado no catálogo.');
      const item=damage.register(data.damages,{product:matches[0],quantity:b.quantity,reason:b.reason,observation:b.observation},data.settings.damageReasons);
      writeData(data);return send(res,201,{damage:item});
    }
    if(req.method==='POST'&&['/api/public/damages/writeoff/flag','/api/public/damages/writeoff/confirm'].includes(url.pathname)){
      const b=await body(req);data=readData();const records=data.damages||[];
      if(url.pathname.endsWith('/flag'))damage.flagWriteoff(records,b.productCode,b.quantity);
      else damage.confirmWriteoff(records,b.items);
      writeData(data);return send(res,200,{ok:true});
    }
    if(req.method==='POST' && ['/api/public/damages/collect','/api/public/damages/reprocess'].includes(url.pathname)) {
      const b=await body(req);data=readData();data.damages=data.damages||[];
      const code=damage.resolvePendingCode(data.damages,b.barcode,url.pathname.endsWith('/collect')?'damaged':'processing');
      if(url.pathname.endsWith('/collect'))damage.collect(data.damages,code,b.quantity);
      else damage.reprocess(data.damages,code,b.quantity);
      writeData(data);return send(res,200,{ok:true});
    }
    if(req.method==='POST'&&url.pathname==='/api/public/pallets/merge'){const b=await body(req),fresh=readData();const mixedPalletId=mix(fresh,b.ids);writeData(fresh);return send(res,200,{mixedPalletId})}
    if(req.method==='POST'&&url.pathname==='/api/public/pallets/unmerge'){const b=await body(req),fresh=readData();if(typeof b.mixedPalletId!=='string')throw Error('Palete misto inválido.');unmix(fresh,b.mixedPalletId);writeData(fresh);return send(res,200,{ok:true})}
    if (req.method === 'POST' && url.pathname === '/api/public/register') {
      const b = await body(req); data=readData(); const p = parseCode(b.code); if (!p.id || !p.product || !p.op || !Number.isFinite(p.quantity) || p.quantity <= 0) throw new Error('Dados incompletos no QR.');
      if (!allowReregister(data,p.id)) return send(res, 409, { error: 'Palete já registrado.', pallet: data.pallets.find(x => x.id === p.id && x.status !== 'CANCELADO') });
      const pallet = { ...p, productCode: catalogCode(data,p), initialQuantity:p.quantity, status: 'PRONTO', readyAt: now(), readyBy: 'Produção' }; data.pallets.unshift(pallet); writeData(data); return send(res, 201, { pallet });
    }
    if(req.method==='POST'&&url.pathname==='/api/public/partials'){const b=await body(req);data=readData();const p=data.pallets.find(x=>x.id===b.id&&x.status==='PRONTO'),q=Number(b.quantity);if(!p||!Number.isFinite(q)||q<=0||q>Number(p.quantity))throw new Error('Quantidade inválida para retirada parcial.');requireSeparate(p);p.quantity-=q;if(p.quantity===0)p.status='ESGOTADO';const item={id:'AV-'+crypto.randomUUID().slice(0,8).toUpperCase(),sourcePalletId:p.id,product:p.product,productCode:p.productCode,op:p.op,quantity:q,reason:'Adiantamento',createdAt:now(),status:'PENDENTE'};data.partials.unshift(item);writeData(data);return send(res,201,{partial:item,pallet:p});}
    if(req.method==='POST'&&/^\/api\/public\/partials\/[^/]+\/return$/.test(url.pathname)){const b=await body(req);data=readData();const id=decodeURIComponent(url.pathname.split('/')[4]),item=(data.partials||[]).find(x=>x.id===id&&x.status==='PENDENTE'),q=Number(b.quantity);if(!item||!Number.isFinite(q)||q<=0||q>Number(item.quantity))throw new Error('Quantidade inválida para devolução.');const pallet=data.pallets.find(x=>x.id===item.sourcePalletId);if(!pallet)throw new Error('Palete de origem não encontrado.');requireSeparate(pallet);item.quantity-=q;if(item.quantity===0){item.status='DEVOLVIDO';item.returnedAt=now()}pallet.quantity=Number(pallet.quantity)+q;if(pallet.status!=='CANCELADO')pallet.status='PRONTO';writeData(data);return send(res,200,{partial:item,pallet,returned:q});}
    if (req.method === 'POST' && url.pathname === '/api/public/cancel') { const b = await body(req); data=readData(); const p = data.pallets.find(x => x.id === b.id && x.status === 'PRONTO'); if (!p) return send(res, 404, { error: 'Palete pendente não encontrado.' }); requireSeparate(p);p.status='CANCELADO';p.cancelledAt=now();p.cancelledBy='Produção';p.cancelReason=String(b.reason||'').trim();writeData(data);return send(res,200,{pallet:p}); }
    if (req.method === 'POST' && url.pathname === '/api/public/receipts') {
      const b=await body(req);data=readData();const ids=[...new Set(b.ids||[])], partialIds=[...new Set(b.partialIds||[])];
      const damageItems=Array.isArray(b.damageItems)?b.damageItems:[];
      if(damageItems.length&&!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(b.signature||'')))throw Error('Inclua uma assinatura válida.');
      if((!ids.length&&!partialIds.length&&!damageItems.length)||!b.signature)throw new Error('Inclua itens e assinatura.');
      const pallets=ids.map(id=>data.pallets.find(p=>p.id===id)),partials=partialIds.map(id=>(data.partials||[]).find(p=>p.id===id));
      if(pallets.some(p=>!p||p.status!=='PRONTO')||partials.some(p=>!p||p.status!=='PENDENTE'))throw new Error('Há item inexistente ou já recebido.');
      checkReceipt(data,ids);
      const seen=new Set(), receiptId=crypto.randomUUID(); data.damages=data.damages||[];
      for(const item of damageItems){
        const barcode=String(item.barcode||'').trim();if(!barcode||seen.has(barcode))throw Error('Código de barras repetido ou inválido.');seen.add(barcode);
        const code=damage.resolvePendingCode(data.damages,barcode,'available');
        const entry=data.damages.find(d=>String(d.productCode)===String(code)&&d.available>0);
        damage.receive(data.damages,code,item.quantity,receiptId);
        item.product=entry.product;item.productCode=entry.productCode;
      }
      const receipt={id:receiptId,palletIds:ids,partialIds,damageItems:damageItems.map(item=>({barcode:String(item.barcode).trim(),quantity:Number(item.quantity),product:item.product,productCode:item.productCode})),receivedAt:now(),receivedBy:'Assinatura digital',observation:String(b.observation||'').trim(),signature:b.signature};
      pallets.forEach(p=>{p.status='RECEBIDO';p.receiptId=receipt.id});partials.forEach(p=>{p.status='RECEBIDO';p.receiptId=receipt.id});data.receipts.unshift(receipt);writeData(data);return send(res,201,{receipt});
    }

    const user = tokenUser(req, data); if (!user) return send(res, 401, { error: 'Sessão expirada. Entre novamente.' });
    if(req.method==='GET'&&url.pathname==='/api/live')return sendLive(req,res,data,true);
    if (req.method === 'GET' && url.pathname === '/api/bootstrap') return send(res, 200, { user: publicUser(user), pallets: data.pallets, partials:data.partials||[], damageQueue:damageQueue(data), damageReasons:data.settings.damageReasons, receipts: data.receipts, summary: summary(data), productCatalog:data.products.filter(item=>item.active).map(({code,name})=>({code,name})), products: user.permissions?.catalog ? data.products : undefined, settings: user.permissions?.settings ? {...data.settings,discordWebhook:undefined} : undefined, users: can(user, ['Administrador']) ? data.users.map(publicUser) : undefined, resetRequests: can(user, ['Administrador']) ? data.resetRequests : undefined });
    const protectedScreen=/^\/api\/admin\/products(?:\/|$)/.test(url.pathname)?'catalog':
      ['/api/admin/settings','/api/admin/damage-reasons'].includes(url.pathname)?'settings':null;
    if(protectedScreen&&!user.permissions?.[protectedScreen])return send(res,403,{error:'Seu usuário não tem acesso a esta tela.'});
    if(['DELETE','POST'].includes(req.method)&&url.pathname.startsWith('/api/admin/damages/')){
      if((req.method==='DELETE'&&url.pathname==='/api/admin/damages/occurrence')||(req.method==='POST'&&url.pathname==='/api/admin/damages/writeoff/undo')){
        if(!can(user,['Administrador']))return send(res,403,{error:'Acesso restrito ao Admin.'});
        const {id}=await body(req);if(typeof id!=='string'||!id)throw Error('Ocorrência inválida.');data=readData();
        if(req.method==='DELETE')damage.removeDamage(data,id);else damage.undoWriteoff(data.damages||[],id);
        writeData(data);return send(res,200,{ok:true});
      }
    }
    if(req.method==='POST' && url.pathname==='/api/admin/damage-reasons') {
      const b=await body(req);
      if(!Array.isArray(b.reasons)||!b.reasons.length||b.reasons.length>100)throw Error('Informe entre 1 e 100 motivos.');
      const reasons=b.reasons.map(s=>String(s).trim());
      if(reasons.some(s=>!s||s.length>120)||new Set(reasons.map(s=>s.toLocaleLowerCase('pt-BR'))).size!==reasons.length)throw Error('Existem motivos vazios, repetidos ou muito longos.');
      data=readData();data.settings.damageReasons=reasons;writeData(data);return send(res,200,{reasons});
    }
    if(req.method==='GET' && url.pathname==='/api/admin/damages/monitor') {
      if(!can(user,['Administrador']))return send(res,403,{error:'Acesso restrito ao Admin.'});
      res.setHeader('Cache-Control','no-store');
      return send(res,200,damage.monitor(data.damages||[]));
    }
    if(req.method==='POST' && url.pathname==='/api/admin/damages/report') {
      const filters=await body(req);data=readData();const report=damage.report(data.damages||[],filters);return send(res,200,{...report,options:damage.reportOptions(data.damages||[])});
    }
    if(url.pathname.startsWith('/api/admin/integration')){
      if(!user.permissions?.integration)return send(res,403,{error:'Acesso restrito à integração.'});
      const c=integration.read();
      if(req.method==='GET'&&url.pathname==='/api/admin/integration'){let cache=c.accessUsers||{};if(c.access.some(code=>!cache[String(code)])){try{const users=await listActiveUsers(c);const fresh=integration.read();fresh.accessUsers=fresh.accessUsers||{};for(const u of users)if(fresh.access.includes(u.code))fresh.accessUsers[String(u.code)]={name:u.name,group:u.group};integration.save(fresh);cache=fresh.accessUsers}catch{}}return send(res,200,{ambiente:c.ambiente,clientIdConfigured:!!c.clientId,secretConfigured:!!c.clientSecret,tokenConfigured:!!c.token,host:c.host,access:c.access,permissions:c.permissions,accessUsers:cache,webhookConfigured:!!data.settings.discordWebhook})}
      if(req.method==='POST'&&url.pathname==='/api/admin/integration'){const b=await body(req);if(!['sandbox','producao'].includes(b.ambiente))throw Error('Ambiente inválido.');for(const k of ['clientId','clientSecret','token'])if(typeof b[k]==='string'&&b[k].trim())c[k]=b[k].trim();c.ambiente=b.ambiente;const host=String(b.host||'').trim();if(!/^[a-zA-Z0-9.:-]+$/.test(host))throw Error('Endereço inválido.');c.host=host;integration.save(c);if(typeof b.webhook==='string'&&b.webhook.trim()){data.settings.discordWebhook=b.webhook.trim();writeData(data)}return send(res,200,{ok:true})}
      if(req.method==='POST'&&url.pathname==='/api/admin/integration/access-batch'){
        const b=await body(req);
        const users=b.action==='add'?await listActiveUsers(c):[];
        const fresh=integration.read();
        if(!integration.permissionsFor(fresh,user.code).integration)return send(res,403,{error:'Acesso restrito à integração.'});
        integration.save(integration.updateAccess(fresh,b,users));
        return send(res,200,{ok:true});
      }
      if(req.method==='GET'&&url.pathname==='/api/admin/integration/users'){const users=await listActiveUsers(c),fresh=integration.read();fresh.accessUsers=fresh.accessUsers||{};for(const u of users)if(fresh.access.includes(u.code))fresh.accessUsers[String(u.code)]={name:u.name,group:u.group};integration.save(fresh);return send(res,200,{users})}
      if(req.method==='GET'&&url.pathname==='/api/admin/integration/certificate'){const f='/certs/caddy/pki/authorities/local/root.crt';if(!fs.existsSync(f))return send(res,404,{error:'Certificado ainda não disponível.'});res.writeHead(200,{'Content-Type':'application/x-x509-ca-cert','Content-Disposition':'attachment; filename="movetrack-ca.crt"','Cache-Control':'no-store'});return fs.createReadStream(f).pipe(res)}
      return send(res,404,{error:'Rota não encontrada.'});
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/products') {
      if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' });
      const input=await body(req),product = productInput(input);data=readData();
      const previous=Number(input.originalCode);
      if (previous && !data.products.some(item=>item.code===previous)) throw new Error('Produto original não encontrado.');
      if (previous && previous!==product.code && data.products.some(item=>item.code===product.code)) throw new Error('Já existe um produto com o novo código.');
      const existing=previous && previous!==product.code?data.products.filter(item=>item.code!==previous):data.products;
      const result = mergeProducts(existing, [product]);
      data.products = result.products;
      if(previous && previous!==product.code){for(const item of [...data.pallets,...(data.partials||[]),...(data.damages||[])])if(item.productCode===previous)item.productCode=product.code}
      writeData(data);
      return send(res, 200, { product, created: result.created, updated: result.updated });
    }
    if(req.method==='POST'&&url.pathname==='/api/admin/products/synchronize'){
      if(!can(user,['Administrador']))return send(res,403,{error:'Sem permissão.'});
      if(catalogSyncRunning)return send(res,409,{error:'Já existe uma atualização de catálogo em andamento.'});
      catalogSyncRunning=true;
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});
      const emit=(stage,extra={})=>{if(!res.destroyed)res.write(JSON.stringify({stage,...extra})+'\n')};
      try{
        const incoming=await synchronize({env:integration.env(),onStage:emit});
        // Re-read after network calls so pallet movements during synchronization are preserved.
        const fresh=readData(),result=updateCatalog(fresh.products,incoming,productInput);
        if(res.destroyed)return;
        emit('salvando');fresh.products=result.products;const temp=DATA_FILE+'.catalog-'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(temp,JSON.stringify(fresh,null,2),{mode:0o600});fs.renameSync(temp,DATA_FILE)}finally{try{fs.unlinkSync(temp)}catch(error){if(error.code!=='ENOENT')console.error('Falha ao limpar arquivo temporário do catálogo.')}}
        const {products,...counts}=result;emit('concluido',{result:counts});
      }catch(error){emit('erro',{error:error.message||'Não foi possível atualizar o catálogo.'})}
      finally{catalogSyncRunning=false;res.end()}
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/products/import') {
      if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' });
      const input = await body(req);data=readData();
      if (!Array.isArray(input.rows) || !input.rows.length || input.rows.length > 5000) throw new Error('Selecione uma planilha CSV com até 5.000 produtos.');
      const result = mergeProducts(data.products, input.rows.map(productInput));
      data.products = result.products; writeData(data);
      return send(res, 200, { created: result.created, updated: result.updated, total: data.products.length });
    }
    if (req.method === 'DELETE' && url.pathname === '/api/admin/products') {
      if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' });
      const input=await body(req);data=readData();
      const codes=[...new Set(input.codes||[])].map(Number);
      if (!codes.length || codes.length>5000 || codes.some(code=>!Number.isSafeInteger(code)||code<=0)) throw new Error('Selecione produtos válidos para excluir.');
      if (codes.some(code=>!data.products.some(product=>product.code===code))) throw new Error('Há um produto inexistente na seleção.');
      const selected=new Set(codes);
      data.products=data.products.filter(product=>!selected.has(product.code));
      writeData(data);
      return send(res,200,{deleted:codes.length,total:data.products.length});
    }
    if (req.method === 'POST' && url.pathname === '/api/pallets/register') {
      if (!can(user, ['Produção', 'Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); const p = parseCode(b.code);
      if (!p.id || !p.product || !p.op || !Number.isFinite(p.quantity) || p.quantity <= 0) throw new Error('Dados incompletos no QR.');
      if (!allowReregister(data,p.id)) return send(res, 409, { error: 'Palete já registrado.', pallet: data.pallets.find(x => x.id === p.id && x.status !== 'CANCELADO') });
      const pallet = { ...p, productCode:catalogCode(data,p), status: 'PRONTO', readyAt: now(), readyBy: user.name }; data.pallets.unshift(pallet); writeData(data); return send(res, 201, { pallet });
    }
    if (req.method === 'POST' && url.pathname === '/api/pallets/cancel') {
      if (!can(user, ['Produção', 'Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); data=readData(); const p = data.pallets.find(x => x.id === b.id && x.status === 'PRONTO'); if (!p) return send(res, 404, { error: 'Palete pendente não encontrado.' }); requireSeparate(p); p.status = 'CANCELADO'; p.cancelledAt = now(); p.cancelledBy = user.name; p.cancelReason = String(b.reason||'').trim(); writeData(data); return send(res, 200, { pallet: p });
    }
    if (req.method === 'POST' && url.pathname === '/api/receipts') {
      if (!can(user, ['Logística', 'Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); data=readData(); const ids = [...new Set(b.ids || [])]; if (!ids.length || !b.signature) throw new Error('Inclua ao menos um palete e a assinatura.'); const pallets = ids.map(id => data.pallets.find(p => p.id === id)); if (pallets.some(p => !p || p.status !== 'PRONTO')) throw new Error('Há palete inexistente ou que não está pendente.'); checkReceipt(data,ids); const receipt = { id: crypto.randomUUID(), palletIds: ids, receivedAt: now(), receivedBy: user.name, signature: b.signature }; pallets.forEach(p => { p.status = 'RECEBIDO'; p.receiptId = receipt.id; }); data.receipts.unshift(receipt); writeData(data); return send(res, 201, { receipt });
    }
    if (req.method === 'POST' && url.pathname === '/api/password') { const b = await body(req); if (!b.password || b.password.length < 10) throw new Error('A senha deve ter ao menos 10 caracteres.'); user.password = hash(b.password); user.forcePasswordChange = false; writeData(data); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/admin/users') { if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); if (!b.name || !b.username || !b.password || !['Produção','Logística','Administrador'].includes(b.sector)) throw new Error('Preencha nome, usuário, setor e senha.'); if (data.users.some(x => x.username.toLowerCase() === b.username.toLowerCase())) throw new Error('Este usuário já existe.'); data.users.push({ id: crypto.randomUUID(), name: b.name, sector: b.sector, username: b.username, password: hash(b.password), forcePasswordChange: true, active: true }); writeData(data); return send(res, 201, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/admin/reset') { if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); const target = data.users.find(x => x.id === b.userId); if (!target || !b.password || b.password.length < 10) throw new Error('Informe uma senha temporária de ao menos 10 caracteres.'); target.password = hash(b.password); target.forcePasswordChange = true; data.resetRequests = data.resetRequests.filter(x => x.userId !== target.id); writeData(data); return send(res, 200, { ok: true }); }
    if(req.method==='POST'&&url.pathname==='/api/admin/damages/report.pdf'){
      const filters=await body(req);const buffer=await require('./damage-pdf')(readData(),filters);
      res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="MoveTrack-Avarias.pdf"'});return res.end(buffer);
    }
    if(req.method==='POST'&&url.pathname==='/api/admin/report.pdf'){
      if(!can(user,['Administrador']))return send(res,403,{error:'Sem permissão.'});
      const options=await body(req),buffer=await monthlyPdf(data,{month:options.month,types:options.types,order:options.order});
      res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`inline; filename="MoveTrack-Relatorio-${options.month}.pdf"`,'Cache-Control':'no-store'});return res.end(buffer);
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/settings') { if (!can(user, ['Administrador'])) return send(res, 403, { error: 'Sem permissão.' }); const b = await body(req); data=readData(); const monthly=monthlySettings(data.settings,b); if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.discordHour||''))) throw new Error('Informe o horário no formato 24h (HH:MM).'); Object.assign(data.settings,monthly);if(b.discordWebhook!==undefined&&user.permissions?.integration)data.settings.discordWebhook = String(b.discordWebhook || '').trim(); data.settings.discordHour = b.discordHour; data.settings.discordDays = (b.discordDays||[]).map(Number).filter(x=>Number.isInteger(x)&&x>=0&&x<=6);data.settings.defaultProductColor=/^#[0-9a-f]{6}$/i.test(String(b.defaultProductColor||''))?String(b.defaultProductColor):'#001834';data.settings.productLines=(b.productLines||[]).map(x=>({name:String(x.name||'').trim(),match:String(x.match||'').trim(),color:/^#[0-9a-f]{6}$/i.test(String(x.color||''))?String(x.color):data.settings.defaultProductColor})).filter(x=>x.name&&x.match); writeData(data); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/admin/test-discord') { if (!user.permissions?.integration&&!user.permissions?.settings) return send(res, 403, { error: 'Sem permissão.' }); await sendDiscord(data); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: 'Rota não encontrada.' });
  } catch (error) { return send(res, 400, { error: error.message || 'Não foi possível concluir a operação.' }); }
});

let dailyRunning=false;
const monthlyScheduler=createMonthlyScheduler({readData,stateFile:path.join(path.dirname(DATA_FILE),'monthly-reports.json')});
async function runMonthly(){if(process.env.MOVETRACK_TEST_LOCAL==='1')return;try{await monthlyScheduler.tick()}catch{console.error('Discord: falha no envio do relatório mensal; nova tentativa em cinco minutos.')}}
setInterval(runMonthly,30000);runMonthly();
setInterval(async () => {
  if(dailyRunning)return;dailyRunning=true;try{
  const data = readData(); const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', weekday: 'short', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit', hour12: false }).formatToParts(new Date()); const get = type => parts.find(p => p.type === type)?.value; const day = `${get('year')}-${get('month')}-${get('day')}`, index={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[get('weekday')];
  if ((data.settings.discordDays||[]).includes(index) && `${get('hour')}:${get('minute')}` === data.settings.discordHour && data.settings.lastDiscordDigest !== day) { try { await sendDiscord(data); const fresh=readData();fresh.settings.lastDiscordDigest=day;writeData(fresh); } catch (e) { console.error('Discord:', e.message); } }
  }finally{dailyRunning=false}
}, 30000);
server.listen(PORT, () => console.log(`MoveTrack em http://localhost:${PORT}`));



