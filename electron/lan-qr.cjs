// QR Model 2, version 4-L (80 data + 20 ECC codewords), byte mode.
// The pairing URL is short enough for this fixed version; no remote service is used.
const SIZE=33,DATA=80,ECC=20;
function multiply(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);z^=((y>>>i)&1)*x;}return z;}
function divisor(){const d=Array(ECC).fill(0);d[ECC-1]=1;let root=1;for(let i=0;i<ECC;i++){for(let j=0;j<ECC;j++){d[j]=multiply(d[j],root);if(j+1<ECC)d[j]^=d[j+1];}root=multiply(root,2);}return d;}
function codewords(input){const bytes=Buffer.from(input,'utf8');if(bytes.length>78)throw Error('Endereco de pareamento longo demais para o QR.');const bits=[];const add=(n,len)=>{for(let i=len-1;i>=0;i--)bits.push((n>>>i)&1);};add(4,4);add(bytes.length,8);for(const b of bytes)add(b,8);add(0,Math.min(4,DATA*8-bits.length));while(bits.length%8)bits.push(0);const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));for(let pad=0;data.length<DATA;pad++)data.push(pad%2?0x11:0xec);const d=divisor(),r=Array(ECC).fill(0);for(const b of data){const factor=b^r.shift();r.push(0);for(let i=0;i<ECC;i++)r[i]^=multiply(d[i],factor);}return [...data,...r];}
function qrMatrix(input){const m=Array.from({length:SIZE},()=>Array(SIZE).fill(false)),f=Array.from({length:SIZE},()=>Array(SIZE).fill(false));const put=(x,y,v)=>{if(x>=0&&x<SIZE&&y>=0&&y<SIZE){m[y][x]=!!v;f[y][x]=true;}};
 for(let i=0;i<SIZE;i++){put(6,i,i%2===0);put(i,6,i%2===0);}
 function finder(cx,cy){for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));put(cx+x,cy+y,d!==2&&d!==4);}}
 finder(3,3);finder(SIZE-4,3);finder(3,SIZE-4);for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)put(26+x,26+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 // Error correction level L (01), mask 0; BCH format word XOR 0x5412.
 const format=0x77c4,bit=i=>((format>>>i)&1)!==0;
 for(let i=0;i<=5;i++)put(8,i,bit(i));put(8,7,bit(6));put(8,8,bit(7));put(7,8,bit(8));for(let i=9;i<15;i++)put(14-i,8,bit(i));
 for(let i=0;i<8;i++)put(SIZE-1-i,8,bit(i));for(let i=8;i<15;i++)put(8,SIZE-15+i,bit(i));put(8,SIZE-8,true);
 const data=codewords(input);let k=0;for(let right=SIZE-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<SIZE;vert++){const y=((right+1)&2)===0?SIZE-1-vert:vert;for(let j=0;j<2;j++){const x=right-j;if(f[y][x])continue;const b=k<data.length*8?((data[k>>>3]>>>(7-(k&7)))&1):0;k++;m[y][x]=Boolean(b^((x+y)%2===0?1:0));}}}return m;}
function qrSvg(input){const matrix=qrMatrix(input),path=[];for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(matrix[y][x])path.push(`M${x+4} ${y+4}h1v1h-1z`);return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE+8} ${SIZE+8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h41v41H0z"/><path fill="#000" d="${path.join('')}"/></svg>`;}
module.exports={qrMatrix,qrSvg};
