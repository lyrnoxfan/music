/* Project files store the actual notes, not just a generator seed. */
const StudioProject=(()=>{
  const S=typeof PhraseScore==='undefined'?require('./score.js'):PhraseScore;
  const voices={felt:'毡音钢琴',pluck:'拨弦',bass:'贝斯',wood:'木片琴',glass:'玻璃钟',kick:'底鼓',snare:'沙鼓',hat:'踩镲'};
  const styles={room:['室内手记',88],night:['午夜切分',76],neon:['霓虹疾行',122]};
  const drums=['kick','snare','hat'], roles=['序曲','主段','副歌','尾声'];
  function generate(song,type,seed,style){
    if(style==='room')return S.phrase(song,{type,seed});
    const dark=style==='night',scale=dark?[0,2,3,5,7,8,10]:[0,2,4,7,9];
    const root=48+[0,2,5,7][song%4],deg=d=>root+12*Math.floor(d/scale.length)+scale[(d%scale.length+scale.length)%scale.length];
    let state=seed>>>0;const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
    const line=Array.from({length:6},(_,i)=>[0,2,3,2,1,0][(i+song%5)%6]+((song>>>(i+3))&1));
    const out=[],add=(beat,len,midi,voice,gain)=>out.push({beat,len:Math.min(len,16-beat),midi,voice,gain});
    for(let bar=0;bar<4;bar++){
      const a=bar*4,c=(dark?[[0,3,5,4],[0,3,1,4],[5,3,0,4],[1,4,0,0]]:[[0,2,3,1],[0,3,1,2],[3,1,0,2],[3,2,0,0]])[type][bar];
      const tail=type===3&&bar>=2;
      add(a,tail?2.8:1.1,deg(c)-12,'bass',.92);
      if(dark){
        for(const t of (tail?[0]:[.56,2.56]))for(const d of [0,2,4,6])add(a+t,1.08,deg(c+d),'felt',.34);
      }else{
        for(let i=0;i<(tail?4:8);i++)add(a+i*.5,.42,deg(c+[0,2,4,2][i%4]),'pluck',i%2?.40:.57);
      }
      const times=tail?[0]:dark?(bar%2?[.55,1.56,3]:[0,1.56,2.56,3.54]):(bar%2?[0,.75,2,3.5]:[0,.5,1.5,2.75,3.5]);
      times.forEach((t,i)=>{const n=deg(tail?0:line[(i+bar%2+(type===2?1:0))%6]+(bar===2&&rand()>.55?2:0))+12;
        add(a+t,tail?2.7:i===times.length-1?.88:.46,n,dark?'wood':'glass',dark?1.05:.70);
        if(type===2 && i===0)add(a+t,1.25,n-12,'felt',.70);
      });
      if(type===1||type===2){
        for(const t of dark?[0,2.55,3.76]:[0,1,2,3])add(a+t,.32,36,'kick',.90);
        for(const t of dark?[1.04,3.05]:[1,3])add(a+t,.32,36,'snare',.68);
        for(let i=0;i<8;i++)add(a+i*.5+(i%2&&dark?.07:0),.14,36,'hat',i%2?.46:.26);
        add(a+(dark?2.55:1.5),.48,deg(c+2)-12,'bass',.65);
      }
    }
    return out.sort((a,b)=>a.beat-b.beat);
  }
  function clip(song,type,seed,style){return {name:roles[type],type,seed,locked:false,notes:generate(song,type,seed,style)}}
  function make(style,seed){return {version:1,title:styles[style][0],style,seed,bpm:styles[style][1],clips:[0,1,2,3].map((t,i)=>clip(seed,t,(seed+i*811)>>>0,style))}}
  const between=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
  const uint=v=>Number.isInteger(v)&&between(v,0,4294967295);
  function validate(p){
    if(!p||p.version!==1||!Object.hasOwn(styles,p.style)||!uint(p.seed)||!between(p.bpm,50,180)||typeof p.title!=='string'||p.title.length>80||!Array.isArray(p.clips)||!between(p.clips.length,1,16))throw Error('工程格式不正确');
    for(const c of p.clips){
      if(!c||!uint(c.type)||c.type>3||!uint(c.seed)||typeof c.name!=='string'||c.name.length>32||typeof c.locked!=='boolean'||!Array.isArray(c.notes)||c.notes.length>2048)throw Error('段落格式不正确');
      for(const e of c.notes)if(!e||!Object.hasOwn(voices,e.voice)||!Number.isInteger(e.midi)||!between(e.midi,24,95)||!between(e.beat,0,15.99999)||!between(e.len,.001,16-e.beat+.000001)||!between(e.gain,.01,2))throw Error('音符超出范围');
    }
    return p;
  }
  return {styles,roles,voices,drums,make,clip,generate,validate};
})();
if(typeof module!=='undefined')module.exports=StudioProject;
