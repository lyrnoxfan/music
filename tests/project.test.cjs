const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../blocks/project.js'),M=require('../blocks/mixer.js'),bank=require('../blocks/bank.js');
test('三种风格 192 个种子可保存并完整还原',()=>{
 for(const style of Object.keys(P.styles))for(let i=0;i<192;i++){
  const p=P.make(style,(Math.imul(i,123457789)>>>0)),copy=JSON.parse(JSON.stringify(p));
  assert.deepEqual(P.validate(copy),p);
 }
});
test('相同种子下三种风格具有不同旋律节奏及音轨',()=>{
 const signatures=Object.keys(P.styles).map(s=>P.make(s,77).clips[1].notes);
 assert.equal(new Set(signatures.map(x=>JSON.stringify(x.filter(e=>e.voice==='kick').map(e=>e.beat)))).size,3);
 for(const events of signatures){const a=M.render(bank,events,100,16);assert.ok(a[0].some(x=>Math.abs(x)>.05));assert.ok(a[1].every(Number.isFinite))}
});
test('手写、复音、空段与输入校验',()=>{
 const p=P.make('room',100),c=p.clips[0];c.notes=[60,64,67].map(midi=>({voice:'felt',midi,beat:0,len:2,gain:.8}));
 assert.deepEqual(P.validate(JSON.parse(JSON.stringify(p))).clips[0].notes,c.notes);
 c.notes[0].midi=200;assert.throws(()=>P.validate(p));c.notes=[];assert.equal(P.validate(p),p);
 p.bpm=0;assert.throws(()=>P.validate(p));
});
