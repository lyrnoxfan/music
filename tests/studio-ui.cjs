// Optional DOM integration test: npm install --no-save jsdom@26
const {JSDOM}=require('jsdom'),fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
(async()=>{
 const d=new JSDOM(fs.readFileSync('index.html','utf8'),{url:'https://studio.test/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=d.window,el=id=>w.document.getElementById(id),click=id=>el(id).click(),saved=()=>JSON.parse(w.localStorage.getItem('phrase-studio.v1'));
 w.TextEncoder=TextEncoder;let blob;w.URL.createObjectURL=b=>(blob=b,'blob:mock');w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=()=>{};
 for(const f of ['score','bank','mixer','project','app'])vm.runInContext(fs.readFileSync('blocks/'+f+'.js','utf8'),d.getInternalVMContext());
 click('new');assert.equal(saved().clips.length,1);const first=()=>el('grid').querySelector('button');
 first().click();assert.equal(saved().clips[0].notes.length,1);first().click();assert.equal(saved().clips[0].notes.length,0);
 click('undo');assert.equal(saved().clips[0].notes.length,1);click('redo');assert.equal(saved().clips[0].notes.length,0);
 el('voice').value='kit';el('voice').onchange({target:el('voice')});first().click();assert.equal(saved().clips[0].notes[0].voice,'kick');
 click('copy');assert.equal(saved().clips.length,2);click('left');click('remove');assert.equal(saved().clips.length,1);
 click('save');assert.equal(blob.type,'application/json');await el('wav').onclick();assert.equal(blob.type,'audio/wav');assert.ok(blob.size>100000);
 const hand=saved();click('shuffle');assert.equal(saved().clips.length,4);
 await el('file').onchange({target:{files:[{size:400,text:async()=>JSON.stringify(hand)}]}});assert.deepEqual(saved(),hand);
 await el('file').onchange({target:{files:[{size:10,text:async()=>'{}'}]}});assert.deepEqual(saved(),hand);
 d.window.close();console.log('通过：手写/删除/撤销/重做/鼓组/编排/工程读写/WAV');
})().catch(e=>{console.error(e);process.exitCode=1});
