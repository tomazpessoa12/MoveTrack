'use strict';
const fs=require('fs'),path=require('path');
const file=()=>path.join(path.dirname(process.env.DATA_FILE||path.join(__dirname,'data.json')),'integration-test.json');
function readRaw(){try{const d=JSON.parse(fs.readFileSync(file(),'utf8'));return {...d,access:Array.isArray(d.access)?d.access:[96]}}catch(e){if(e.code==='ENOENT')return {ambiente:process.env.SANKHYA_AMBIENTE||'sandbox',clientId:process.env.SANKHYA_CLIENT_ID||'',clientSecret:process.env.SANKHYA_CLIENT_SECRET||'',token:process.env.SANKHYA_TOKEN||'',host:process.env.APP_HOST||'localhost',access:[96]};throw e}}
const keys=['integration','settings','catalog'];
function read(){
  const c=readRaw();
  c.access=[...new Set(c.access.map(Number).filter(n=>Number.isSafeInteger(n)&&n>=0))];
  c.permissions=Object.fromEntries(c.access.map(code=>[code,Object.fromEntries(keys.map(key=>[key,c.permissions?c.permissions[code]?.[key]===true:key==='integration']))]));
  return c;
}
function permissionsFor(c,code){return Object.fromEntries(keys.map(key=>[key,c.permissions[code]?.[key]===true]));}
function updateAccess(c,{action,codes,permissions},users=[]){
  if(!Array.isArray(codes)||!codes.length||codes.length>1000||codes.some(code=>!Number.isSafeInteger(code)||code<0))throw Error('Seleção inválida.');
  const selected=[...new Set(codes)];
  if(action==='add'){
    const map=new Map(users.map(user=>[user.code,user]));
    if(selected.some(code=>!map.has(code)))throw Error('Um ou mais usuários não estão ativos. Atualize a lista.');
    c.accessUsers=c.accessUsers||{};
    for(const code of selected){
      if(!c.access.includes(code)){c.access.push(code);c.permissions[code]=permissionsFor(c,code);}
      const u=map.get(code);c.accessUsers[code]={name:u.name,group:u.group};
    }
  }else if(action==='remove'){
    c.access=c.access.filter(code=>!selected.includes(code));
    for(const code of selected){delete c.permissions[code];if(c.accessUsers)delete c.accessUsers[code];}
  }else if(action==='permissions'){
    for(const code of selected){
      const entry=permissions?.[code];
      if(!c.access.includes(code)||!entry||keys.some(key=>typeof entry[key]!=='boolean'))throw Error('Permissões inválidas.');
      c.permissions[code]=Object.fromEntries(keys.map(key=>[key,entry[key]]));
    }
  }else throw Error('Ação inválida.');
  if(!c.access.some(code=>c.permissions[code]?.integration))throw Error('Mantenha ao menos um usuário com acesso à Integração.');
  return c;
}
function save(data){const f=file();fs.mkdirSync(path.dirname(f),{recursive:true});let tmp=f+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(tmp,f);fs.chmodSync(f,0o600)}
function env(){const c=read();return {...process.env,SANKHYA_AMBIENTE:c.ambiente,SANKHYA_CLIENT_ID:c.clientId,SANKHYA_CLIENT_SECRET:c.clientSecret,SANKHYA_TOKEN:c.token}}
module.exports={read,save,env,permissionsFor,updateAccess};
