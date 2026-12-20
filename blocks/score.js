/* A block owns its variation seed; moving it never rerolls its notes. */
const PhraseScore = (() => {
  const types = [
    ['铺开','稀疏琴音','#f4cba3'], ['律动','低音入场','#b9dcca'],
    ['高潮','高音与鼓组','#efafa1'], ['收尾','回到主音','#cfc4e9']
  ];
  function rng(seed) {
    return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }
  function settings(seed) {
    const r=rng(seed), pick=n=>Math.floor(r()*n);
    return {root:[48,50,53,55][pick(4)], bpm:84+pick(27), motif:Array.from({length:4},()=>pick(5))};
  }
  function phrase(song, block) {
    const {root,motif}=settings(song), {type,seed}=block, r=rng(seed);
    const scale=[0,2,4,5,7,9,11], note=d=>root+scale[d%7]+12*Math.floor(d/7);
    const shift=Math.floor(r()*3), events=[];
    const add=(beat,len,midi,voice,gain)=>events.push({beat,len:Math.min(len,8-beat),midi,voice,gain});
    for(let bar=0;bar<2;bar++){
      const chord=[[0,3],[0,4],[3,4],[4,0]][type][bar], at=bar*4;
      for(const d of [0,2,4]) add(at,3.4,note(chord+d),'pad',.035);
      for(let j=0;j<4;j++) {
        if((type===0 && j%2) || (type===3 && bar && j)) continue;
        const d=type===3 && bar ? 0 : motif[(j+shift)%4]+(bar && j===3?1:0);
        add(at+j+(j%2 && r()>.5?.5:0),type===3?1.6:.72,note(d)+12+(type===2?12:0),'keys',.12);
      }
      if(type===1 || type===2){
        for(const j of [0,2]){add(at+j,.85,note(chord)-12,'bass',.14);add(at+j,.38,32,'kick',.16)}
        for(let j=0;j<8;j+=type===2?1:2)add(at+j/2,.12,94,'hat',.026);
      }
    }
    return events.sort((a,b)=>a.beat-b.beat);
  }
  return {types,settings,phrase};
})();
if(typeof module!=='undefined')module.exports=PhraseScore;
