const test=require('node:test'), assert=require('node:assert/strict');
const {settings,phrase}=require('../blocks/score.js');
test('重播、换位均保留同一段音乐',()=>{
  const b={type:1,seed:999};
  const first=phrase(42,b);
  phrase(42,{type:2,seed:0});
  assert.deepEqual(first,phrase(42,b));
  assert.notDeepEqual(first,phrase(42,{...b,seed:123456}));
});
test('各段均有界且按拍排序；收尾回主音',()=>{
  for(let seed=0;seed<128;seed++)for(let type=0;type<4;type++){
    const events=phrase(seed,{type,seed:seed*271});
    assert.ok(events.length);
    events.forEach((e,i)=>{
      assert.ok(e.beat>=0 && e.len>0 && e.beat+e.len<=16 && e.midi>=0 && e.midi<=127);
      assert.ok(!i || events[i-1].beat<=e.beat);
    });
    assert.equal(events.some(e=>e.voice==='kick'),type===1 || type===2);
    if(type===3)assert.equal(events.filter(e=>e.voice==='felt' && e.gain>.7).at(-1).midi,settings(seed).root+12);
  }
});
