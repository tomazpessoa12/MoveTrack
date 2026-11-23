const test=require('node:test'),assert=require('node:assert/strict'),{decode}=require('../public/barcode-ean');
test('lê EAN-13 com dígito de verificação, nos dois sentidos',()=>{
 const bits='0000000'+'101'+'0001101'.repeat(6)+'01010'+'1110010'.repeat(6)+'101'+'0000000';
 for(const modules of [bits,[...bits].reverse().join('')]){
  const width=modules.length*4,height=24,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const offset=(y*width+x)*4,v=modules[Math.floor(x/4)]==='1'?15:236;
   data.set([v,v,v,255],offset);
  }
  assert.equal(decode({data,width,height}),'0000000000000');
 }
});
