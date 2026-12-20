const fs=require('node:fs');
const S=require('../blocks/score.js'), M=require('../blocks/mixer.js'), bank=require('../blocks/bank.js');
const song=19731,bpm=S.settings(song).bpm,span=16*60/bpm*M.rate;
const size=Math.ceil(4*span+.63*M.rate),out=[new Float32Array(size),new Float32Array(size)];
for(let i=0;i<4;i++){
  const part=M.render(bank,S.phrase(song,{type:i,seed:120+i*811}),bpm,16),start=Math.round(i*span);
  part.forEach((ch,c)=>ch.forEach((v,n)=>out[c][start+n]+=v));
}
const b=Buffer.alloc(44+size*4);
b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(M.rate,24);b.writeUInt32LE(M.rate*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(size*4,40);
for(let i=0;i<size;i++)for(let c=0;c<2;c++)b.writeInt16LE(Math.round(32767*.75*Math.max(-1,Math.min(1,out[c][i]))),44+i*4+c*2);
fs.writeFileSync(process.argv[2]||'demo.wav',b);
