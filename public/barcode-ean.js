/* EAN-13 / EAN-8 fallback for browsers without native barcode detection. */
(function(global){
  const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const right=left.map(pattern=>pattern.replace(/./g,x=>x==='0'?'1':'0'));
  const even=right.map(pattern=>[...pattern].reverse().join(''));
  const parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  function digits(bits,count){
    const middle=3+count*7,end=middle+5+count*7;
    if(bits.slice(0,3)!=='101'||bits.slice(middle,middle+5)!=='01010'||bits.slice(end)!=='101')return '';
    let prefix='',suffix='',encoding='';
    for(let n=0;n<count;n++){
      const part=bits.slice(3+n*7,10+n*7),l=left.indexOf(part),g=even.indexOf(part);
      const r=right.indexOf(bits.slice(middle+5+n*7,middle+12+n*7));
      if((l<0&&g<0)||r<0)return '';
      prefix+=l>=0?l:g;suffix+=r;encoding+=l>=0?'L':'G';
    }
    const first=count===6?parity.indexOf(encoding):encoding==='LLLL'?0:-1;
    if(first<0)return '';
    const code=(count===6?first:'')+prefix+suffix;
    return [...code].reverse().reduce((n,d,i)=>n+Number(d)*(i%2?3:1),0)%10===0?code:'';
  }
  function scan(line){
    const threshold=(Math.min(...line)+Math.max(...line))/2;
    const binary=Array.from(line,v=>v<threshold?1:0);
    const edges=[0];for(let i=1;i<binary.length;i++)if(binary[i]!==binary[i-1])edges.push(i);edges.push(binary.length);
    for(let i=1;i+42<edges.length;i++){
      if(!binary[edges[i]])continue;
      for(const [runs,count,modules] of [[59,6,95],[43,4,67]]){
        if(i+runs>=edges.length)continue;
        const size=(edges[i+runs]-edges[i])/modules;
        if(size<1||edges[i]-edges[i-1]<size*3||edges[i+runs+1]-edges[i+runs]<size*3)continue;
        let bits='';
        for(let j=0;j<runs;j++){
          const raw=(edges[i+j+1]-edges[i+j])/size, rounded=Math.round(raw);
          if(rounded<1||rounded>4||Math.abs(raw-rounded)>.6){bits='';break}
          bits+=(j%2?'0':'1').repeat(rounded);
        }
        const result=bits.length===modules&&digits(bits,count);if(result)return result;
      }
    }
    return '';
  }
  function decode({data,width,height}){
    for(const vertical of [false,true]){
      const length=vertical?height:width,cross=vertical?width:height;
      for(const fraction of [.5,.44,.56,.38,.62,.31,.69]){
        const fixed=Math.floor(cross*fraction),line=new Uint8Array(length);
        for(let i=0;i<length;i++){const pos=(vertical?i*width+fixed:fixed*width+i)*4;line[i]=(data[pos]+data[pos+1]*2+data[pos+2])/4}
        const result=scan(line)||scan(line.reverse());if(result)return result;
      }
    }
    return '';
  }
  if(typeof module!=='undefined')module.exports={decode};else global.mtEanDecode=decode;
})(globalThis);
