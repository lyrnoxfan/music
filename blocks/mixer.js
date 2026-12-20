/* Shared sampler for Web Audio playback and the downloadable listening example. */
const PhraseMixer=(()=>{
  const rate=22050,cache=new Map();
  function sample(bank,voice,midi){
    const row=bank[voice],key=Object.keys(row).map(Number).reduce((a,b)=>Math.abs(a-midi)<Math.abs(b-midi)?a:b);
    const id=voice+key;
    if(!cache.has(id)){
      const bytes=atob(row[key]),data=new Float32Array(bytes.length/2);
      for(let i=0;i<data.length;i++){const n=bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1);data[i]=(n>=32768?n-65536:n)/32768}
      cache.set(id,data);
    }
    return [cache.get(id),2**((midi-key)/12)];
  }
  function render(bank,notes,bpm,beats){
    const unit=60/bpm,frames=Math.ceil((beats*unit+.62)*rate);
    const L=new Float32Array(frames),R=new Float32Array(frames);
    for(const e of notes){
      const [s,step]=sample(bank,e.voice,e.midi),start=Math.round(e.beat*unit*rate);
      const release=.22*rate,hold=e.len*unit*rate;
      const end=Math.min(Math.floor((s.length-1)/step),Math.ceil(hold+release),frames-start);
      const pan=({felt:.49,wood:.66,glass:.72,pluck:.26,bass:.5,kick:.5,snare:.54,hat:.33})[e.voice];
      const gl=Math.sqrt(1-pan)*e.gain,gr=Math.sqrt(pan)*e.gain;
      for(let i=0;i<end;i++){
        const p=i*step,k=Math.floor(p),v=(s[k]+(s[k+1]-s[k])*(p-k))*Math.min(1,(hold+release-i)/release);
        L[start+i]+=v*gl;R[start+i]+=v*gr;
      }
    }
    for(let i=0;i<frames;i++){
      const a=L[i],b=R[i];L[i]=Math.tanh(1.25*(a+(i>1081?R[i-1081]*.13:0)));R[i]=Math.tanh(1.25*(b+(i>1627?L[i-1627]*.15:0)));
    }
    return [L,R];
  }
  return {rate,render};
})();
if(typeof module!=='undefined')module.exports=PhraseMixer;
