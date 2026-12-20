(()=>{
  const P=StudioProject,M=PhraseMixer,$=id=>document.getElementById(id),key='phrase-studio.v1';
  const random=()=>crypto.getRandomValues(new Uint32Array(1))[0],names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  let p=P.make('room',19731),sel=0,bar=0,voice='felt',oct=4,ctx,bus,frame,epoch=0;
  let past=[],future=[];
  try{const s=localStorage.getItem(key);if(s)p=P.validate(JSON.parse(s))}catch{$('saved').textContent='上次草稿未能读取，已打开示范工程。'}
  const clip=()=>p.clips[sel],status=s=>$('status').textContent=s;
  function stop(){epoch++;cancelAnimationFrame(frame);if(bus){bus.disconnect();bus=null}document.querySelectorAll('.playing').forEach(e=>e.classList.remove('playing'));$('progress').value=0;status('就绪')}
  function snapshot(){return JSON.stringify([p,sel,bar])}
  function persist(){try{localStorage.setItem(key,JSON.stringify(p));$('saved').textContent='已保存本机草稿。跨设备或长期留存请下载工程。'}catch{$('saved').textContent='浏览器未允许保存，请下载工程备份。'}}
  function change(fn){stop();past.push(snapshot());if(past.length>30)past.shift();future=[];fn();persist();draw()}
  function history(src,dst){if(!src.length)return;stop();dst.push(snapshot());[p,sel,bar]=JSON.parse(src.pop());persist();draw()}
  const btn=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;return b};
  function options(id,entries){for(const [k,v] of entries)$(id).add(new Option(v,k))}
  options('role',P.roles.map((v,i)=>[i,v]));options('voice',Object.entries(P.voices).filter(([v])=>!P.drums.includes(v)).concat([['kit','鼓组']]));options('oct',Array.from({length:6},(_,i)=>[i+1,'C'+(i+1)+' – B'+(i+1)]));
  function noteName(n){return names[n%12]+(Math.floor(n/12)-1)}
  function grid(){
    const g=$('grid'),kit=voice==='kit';g.replaceChildren();$('oct').disabled=kit;
    const rows=kit?P.drums:Array.from({length:12},(_,i)=>12*(oct+1)+11-i);
    const label=t=>{const e=document.createElement('span');e.textContent=t;return e};
    g.append(label('拍'));for(let i=0;i<16;i++)g.append(label(i%4===0?String(1+i/4):'·'));
    const ns=clip().notes;
    for(const row of rows){
      const v=kit?row:voice,n=kit?36:row,title=kit?P.voices[v]:noteName(n);g.append(label(title));
      const line=ns.filter(e=>e.voice===v&&e.midi===n);
      for(let i=0;i<16;i++){
        const step=bar*16+i, beat=step/4;
        const hit=line.filter(e=>Math.min(63,Math.round(e.beat*4))===step);
        const b=btn('',()=>{if(!hit.length&&ns.length>=2048){status('段落已满');return}
          const event={beat,len:Math.min(Number($('length').value),16-beat),midi:n,voice:v,gain:Number($('gain').value)};
          change(()=>{if(hit.length)clip().notes=ns.filter(e=>!hit.includes(e));else ns.push(event);clip().locked=true});
          if(!hit.length)audition(event);
        });
        b.className=(hit.length?'on':line.some(e=>e.beat<beat&&beat<e.beat+e.len)?'sustain':'')+(i%4===0?' down':'');
        b.setAttribute('aria-pressed',String(!!hit.length));b.setAttribute('aria-label',title+' 第'+(bar+1)+'小节 第'+(i+1)+'格');g.append(b);
      }
    }
    $('bars').replaceChildren(...Array.from({length:4},(_,i)=>{const b=btn('小节 '+(i+1),()=>{bar=i;grid()});b.setAttribute('aria-pressed',String(i===bar));return b}));
    $('count').textContent=clip().notes.length+' 个音符 · '+(sel+1)+' / '+p.clips.length+' 段';
  }
  function draw(){
    $('title').value=p.title;$('bpm').value=p.bpm;$('style').value=p.style;$('voice').value=voice;$('oct').value=oct;
    $('sequence').replaceChildren(...p.clips.map((c,i)=>{const b=btn(String(i+1).padStart(2,'0')+'　'+c.name+(c.locked?' ✎':''),()=>{sel=i;bar=0;draw()});b.setAttribute('aria-pressed',String(i===sel));return b}));
    $('clipname').textContent=clip().name+' / '+String(sel+1).padStart(2,'0');
    $('lock').textContent=clip().locked?'解锁变奏':'锁定本段';$('lock').setAttribute('aria-pressed',String(clip().locked));
    Array.from($('sequence').children).forEach((b,i)=>{b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/phrase',String(i));b.ondragover=e=>e.preventDefault();b.ondrop=e=>{e.preventDefault();const raw=e.dataTransfer.getData('text/phrase'),n=Number(raw);if(!raw||!Number.isInteger(n)||n<0||n>=p.clips.length||n===i)return;change(()=>{p.clips.splice(i,0,p.clips.splice(n,1)[0]);sel=i;bar=0})}});
    $('left').disabled=!sel;$('right').disabled=sel===p.clips.length-1;$('remove').disabled=p.clips.length===1;
    for(const id of ['blank','add','copy'])$(id).disabled=p.clips.length>=16;
    $('vary').disabled=clip().locked;$('undo').disabled=!past.length;$('redo').disabled=!future.length;grid();
  }
  $('voice').onchange=e=>{voice=e.target.value;if(voice!=='kit'){const matching=clip().notes.find(n=>n.voice===voice&&Math.floor(n.beat/4)===bar);if(matching)oct=Math.floor(matching.midi/12)-1;$('oct').value=oct}grid()};
  $('oct').onchange=e=>{oct=Number(e.target.value);grid()};
  $('title').onchange=e=>change(()=>p.title=e.target.value.trim()||'未命名');
  $('bpm').onchange=e=>{const v=Number(e.target.value);change(()=>p.bpm=Math.round(Math.max(50,Math.min(180,v||88))))};
  $('style').onchange=e=>{const v=e.target.value;change(()=>p.style=v)};
  $('shuffle').onclick=()=>change(()=>{p=P.make(p.style,random());sel=bar=0});
  function insert(c){p.clips.splice(++sel,0,c);bar=0}
  $('blank').onclick=()=>change(()=>insert({name:'手写段落',type:1,seed:0,notes:[],locked:true}));
  $('new').onclick=()=>change(()=>{p={...p,title:'未命名作品',seed:random(),clips:[{name:'手写段落',type:1,seed:0,notes:[],locked:true}]};sel=bar=0});
  $('lock').onclick=()=>change(()=>clip().locked=!clip().locked);
  $('add').onclick=()=>change(()=>insert(P.clip(p.seed,Number($('role').value),random(),p.style)));
  $('copy').onclick=()=>change(()=>insert(JSON.parse(JSON.stringify(clip()))));
  $('vary').onclick=()=>change(()=>{const c=clip();c.seed=random();c.notes=P.generate(p.seed,c.type,c.seed,p.style)});
  $('remove').onclick=()=>change(()=>{p.clips.splice(sel,1);sel=Math.min(sel,p.clips.length-1);bar=0});
  for(const [id,d] of [['left',-1],['right',1]])$(id).onclick=()=>change(()=>{const c=p.clips.splice(sel,1)[0];sel+=d;p.clips.splice(sel,0,c)});
  $('undo').onclick=()=>history(past,future);$('redo').onclick=()=>history(future,past);
  async function context(){ctx??=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();return ctx}
  function source(ch,target){const buf=ctx.createBuffer(2,ch[0].length,M.rate);ch.forEach((c,i)=>buf.copyToChannel(c,i));const s=ctx.createBufferSource();s.buffer=buf;s.connect(target);s.onended=()=>s.disconnect();return s}
  async function audition(e){const id=epoch;try{await context();if(id!==epoch)return;bus=ctx.createGain();bus.gain.value=.75;bus.connect(ctx.destination);source(M.render(PhraseBank,[{...e,beat:0}],p.bpm,e.len),bus).start()}catch{status('音符已写入；当前浏览器未能试听')}}
  async function play(one){
    stop();const id=epoch,first=one?sel:0,count=one?1:p.clips.length;
    try{await context();if(epoch!==id)return;bus=ctx.createGain();bus.gain.value=.75;bus.connect(ctx.destination);
      const span=960/p.bpm;let start,next=0,marked=-1;
      function queue(){const src=source(M.render(PhraseBank,p.clips[first+next].notes,p.bpm,16),bus);if(!next)start=ctx.currentTime+.06;src.start(start+next*span);next++}
      queue();function tick(){if(epoch!==id)return;const elapsed=Math.max(0,ctx.currentTime-start);
        if(elapsed>=count*span+.62){stop();status('播放完毕');return}
        if(next<count&&next*span-elapsed<1.5)queue();
        const i=first+Math.min(count-1,Math.floor(elapsed/span));if(i!==marked){document.querySelector('.playing')?.classList.remove('playing');$('sequence').children[i]?.classList.add('playing');status('正在播放：'+p.clips[i].name);marked=i}
        $('progress').value=elapsed/(count*span);frame=requestAnimationFrame(tick)
      }tick()
    }catch{stop();status('未能启动音频，请检查浏览器声音设置')}
  }
  $('play').onclick=()=>play(false);$('listen').onclick=()=>play(true);$('stop').onclick=stop;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
  $('save').onclick=()=>download(new Blob([JSON.stringify(p)],{type:'application/json'}),p.title+'.phrase.json');
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>4000000)throw Error('工程超过 4 MB');const v=P.validate(JSON.parse(await f.text()));change(()=>{p=v;sel=bar=0});status('已打开工程')}catch(err){status('打开失败：'+err.message)}finally{e.target.value=''}};
  $('wav').onclick=async()=>{
    const data=JSON.parse(JSON.stringify(p));$('wav').disabled=true;stop();
    try{const span=M.rate*960/data.bpm,total=Math.ceil(span*data.clips.length+.62*M.rate),bytes=new Uint8Array(44+total*4),v=new DataView(bytes.buffer);
      const word=(i,s)=>bytes.set(new TextEncoder().encode(s),i),u16=(i,n)=>v.setUint16(i,n,true),u32=(i,n)=>v.setUint32(i,n,true);
      word(0,'RIFF');u32(4,bytes.length-8);word(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,2);u32(24,M.rate);u32(28,M.rate*4);u16(32,4);u16(34,16);word(36,'data');u32(40,total*4);
      for(const [i,c] of data.clips.entries()){status('正在导出 '+(i+1)+' / '+data.clips.length);await new Promise(r=>setTimeout(r,0));
        const ch=M.render(PhraseBank,c.notes,data.bpm,16),off=Math.round(span*i);
        for(let j=0;j<ch[0].length&&off+j<total;j++)for(let k=0;k<2;k++){const ix=44+(off+j)*4+k*2;v.setInt16(ix,Math.max(-32768,Math.min(32767,v.getInt16(ix,true)+Math.round(ch[k][j]*24575))),true)}
      }
      download(new Blob([bytes],{type:'audio/wav'}),data.title+'.wav');status('WAV 已导出')
    }catch{status('导出失败；请尝试减少段落后再导出')}finally{$('wav').disabled=false}
  };
  draw();
})();
