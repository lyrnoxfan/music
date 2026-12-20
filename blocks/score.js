/* Four-bar phrases. Melodic shapes are shared by a song; cadences follow the harmony. */
const PhraseScore=(()=>{
  const types=[['序曲','毡琴独白','#f4cba3'],['入拍','拨弦与刷鼓','#b9dcca'],['副歌','八度呼应','#efafa1'],['尾声','渐疏的终止式','#cfc4e9']];
  const hooks=[[2,4,5,4,2],[4,2,1,2,0],[0,2,4,5,4],[4,5,7,6,4],[2,1,0,2,4]];
  const scales=[0,2,4,5,7,9,11];
  function rng(s){return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)}
  function settings(seed){const r=rng(seed^0x3f2024);return {root:[48,50,53,55][Math.floor(r()*4)],bpm:84+Math.floor(r()*18),motif:hooks[Math.floor(r()*hooks.length)]}}
  function phrase(song,{type,seed}){
    const {root,motif}=settings(song),r=rng(seed), events=[];
    const pitch=d=>root+12*Math.floor(d/7)+scales[(d%7+7)%7];
    const tag=r()>.5, grace=r()>.48;
    const progression=[[0,5,3,4],[5,3,0,4],[0,4,5,3],[1,4,0,0]][type];
    function add(beat,len,midi,voice,gain){events.push({beat,len:Math.min(len,16-beat),midi,voice,gain})}
    for(let bar=0;bar<4;bar++){
      const a=bar*4,c=progression[bar],ending=type===3&&bar>=2;
      // Spread the upper chord across the middle register, keeping a separate bass line.
      add(a,ending?2.8:1.6,pitch(c)-12,'bass',type===0?.50:.86);
      for(const [j,d] of [c,c+2,c+4,c+(c===4?6:7)].entries()){
        let n=pitch(d);while(n>66)n-=12;while(n<52)n+=12;
        add(a+j*(type===0||ending?.19:.035),ending?2.3:1.2,n,'felt',.36-j*.027);
      }
      if(type===1||type===2){
        add(a+2.51,.85,pitch(c+4)-12,'bass',.61);
        for(const [j,d] of [[.54,2],[1.53,4],[2.04,2],[3.54,4]])
          add(a+j,.42,pitch(c+d),'pluck',.5+(r()-.5)*.1);
        for(const j of (type===2?[0,1.55,2.51]:[0,2.52]))add(a+j,.5,36,'kick',.92);
        for(const j of [1.022,3.03])add(a+j,.45,36,'snare',j<2?.59:.71);
        for(let j=0;j<8;j++)add(a+j*.5+(j%2?.046:0),.24,36,'hat',j%2?.28:.48);
      }
      if(ending){
        if(bar===2){add(a,1.4,pitch(2)+12,'felt',.91);add(a+2,1.2,pitch(1)+12,'felt',.78)}
        else add(a,3,pitch(0)+12,'felt',.96);
        continue;
      }
      const rhythm=bar%2?[[0,1.35],[1.55,.42],[2,1.55]]:[[0,.83],[1,.42],[1.54,.72],[2.52,1.16]];
      rhythm.forEach(([at,len],j)=>{
        let d=motif[(j+(bar%2?2:0))%motif.length];
        if(bar===2 && tag)d+=2;
        if(j===rhythm.length-1){const tones=[c-3,c,c+2,c+4,c+7];d=tones.reduce((x,y)=>Math.abs(y-d)<Math.abs(x-d)?y:x)}
        const n=pitch(d)+12;
        add(a+at,len,n,'felt',j===0?1.22:1.02);
        if(type===2 && (j===0||j===rhythm.length-1))add(a+at+.012,len,n+12,'glass',.30);
      });
      if(bar%2 && grace && type!==0)add(a+3.53,.38,pitch(motif[0]-1)+12,'wood',.65);
    }
    return events.sort((a,b)=>a.beat-b.beat);
  }
  return {types,settings,phrase,beats:16};
})();
if(typeof module!=='undefined')module.exports=PhraseScore;
