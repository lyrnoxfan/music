(() => {
  const $ = id => document.getElementById(id);
  const {types, settings, phrase} = PhraseScore;
  const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const block = type => ({type, seed:seed(), locked:false});
  let song = 19731, blocks = [0,1,2,3].map((type,i)=>({...block(type),seed:120+i*811}));
  let ctx, bus, timer, generation=0, playing=false;
  function button(label, action, title=label) {
    const b=document.createElement('button');
    b.textContent=label; b.setAttribute('aria-label',title); b.title=title;
    b.onclick=action; return b;
  }
  function stop(message='就绪') {
    generation++; playing=false; cancelAnimationFrame(timer);
    if(bus){bus.disconnect();bus=null}
    $('play').textContent='▶ 播放'; $('progress').value=0;
    $('status').textContent=message;
    document.querySelector('.active')?.classList.remove('active');
  }
  function move(from,to){
    if(to<0 || to>=blocks.length || from===to)return;
    stop(); blocks.splice(to,0,blocks.splice(from,1)[0]); render();
  }
  function render(){
    const seq=$('sequence'); seq.replaceChildren();
    blocks.forEach((b,i)=>{
      const el=document.createElement('article'), title=document.createElement('b');
      el.className='block'; el.style.setProperty('--tone',types[b.type][2]);
      title.textContent=(i+1)+' · '+types[b.type][0]; el.append(title);
      const roll=document.createElementNS('http://www.w3.org/2000/svg','svg');
      roll.setAttribute('viewBox','0 0 160 38');roll.setAttribute('class','roll');roll.setAttribute('aria-hidden','true');
      for(const n of phrase(song,b).filter(n=>n.voice==='felt'&&n.gain>.7)){
        const mark=document.createElementNS(roll.namespaceURI,'rect');
        for(const [k,v] of Object.entries({x:n.beat*10,y:32-(n.midi-settings(song).root-6)*1.45,width:n.len*9,height:3,rx:1}))mark.setAttribute(k,v);
        roll.append(mark);
      }
      el.append(roll);
      el.draggable=true; el.ondragstart=e=>e.dataTransfer.setData('text/phrase',String(i));
      el.ondragover=e=>e.preventDefault(); el.ondrop=e=>{
        e.preventDefault();const src=e.dataTransfer.getData('text/phrase');
        if(/^\d+$/.test(src)&&Number(src)<blocks.length)move(Number(src),i);
      };
      const left=button('←',()=>move(i,i-1),'前移第 '+(i+1)+' 段');
      const right=button('→',()=>move(i,i+1),'后移第 '+(i+1)+' 段');
      left.disabled=i===0; right.disabled=i===blocks.length-1;
      const lock=button(b.locked?'已锁':'锁定',()=>{b.locked=!b.locked;lock.textContent=b.locked?'已锁':'锁定';lock.setAttribute('aria-pressed',String(b.locked));$('vary').disabled=blocks.every(x=>x.locked)});
      lock.setAttribute('aria-pressed',String(b.locked));
      el.append(left,right,lock,button('×',()=>{stop();blocks.splice(i,1);render()},'移除第 '+(i+1)+' 段'));
      seq.append(el);
    });
    if(!blocks.length)seq.textContent='点上方任意积木，从第一段开始。';
    $('play').disabled=!blocks.length; $('vary').disabled=blocks.every(b=>b.locked);
    $('info').textContent=settings(song).bpm+' BPM　·　'+blocks.length+' 段　·　约 '+Math.round(960*blocks.length/settings(song).bpm)+' 秒';
  }
  types.forEach(([label,sub,tone],type)=>{
    const b=button('',()=>{
      if(blocks.length>=24){$('status').textContent='编排带最多容纳 24 段';return}
      stop();blocks.push(block(type));render();
    },'添加'+label);
    b.className='tile';b.style.setProperty('--tone',tone);
    for(const [tag,text] of [['strong',label+' +'],['small',sub]]){const s=document.createElement(tag);s.textContent=text;b.append(s)}
    $('palette').append(b);
  });
  $('shuffle').onclick=()=>{stop();song=seed();blocks=[0,...Array.from({length:2+seed()%4},()=>seed()%3),3].map(block);render()};
  $('vary').onclick=()=>{stop('已生成新变奏');blocks.forEach(b=>{if(!b.locked)b.seed=seed()});render()};
  $('play').onclick=async()=>{
    if(playing){stop('已停止');return}
    const id=++generation;playing=true;$('play').textContent='■ 停止';
    try{
      ctx??=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();
      if(id!==generation)return;
      bus=ctx.createGain();bus.gain.value=.75;bus.connect(ctx.destination);
      const bpm=settings(song).bpm,unit=60/bpm;
      function prepare(i){
        const channels=PhraseMixer.render(PhraseBank,phrase(song,blocks[i]),bpm,16);
        const buffer=ctx.createBuffer(2,channels[0].length,PhraseMixer.rate);
        channels.forEach((ch,n)=>buffer.copyToChannel(ch,n));
        const src=ctx.createBufferSource();src.buffer=buffer;src.connect(bus);
        return src;
      }
      const first=prepare(0),start=ctx.currentTime+.06;first.start(start);
      let next=1,last=-1;
      function tick(){
        if(id!==generation)return;
        const pos=(ctx.currentTime-start)/unit;
        if(pos>=16*blocks.length+.60/unit){stop('播放完毕');return}
        if(next<blocks.length && next*16-pos<3){prepare(next).start(start+next*16*unit);next++}
        const i=Math.min(blocks.length-1,Math.max(0,Math.floor(pos/16)));
        if(last!==i){$('sequence').children[last]?.classList.remove('active');$('sequence').children[i].classList.add('active');last=i;$('status').textContent='正在播放：'+(i+1)+' · '+types[blocks[i].type][0]}
        $('progress').value=Math.max(0,pos/(blocks.length*16));timer=requestAnimationFrame(tick);
      }
      tick();
    }catch{if(id===generation)stop('未能启动声音，请检查浏览器音频设置后重试')}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden && playing)stop('已暂停播放，再次点击可从头播放')});
  render();
})();
