const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
if(!process.argv[2])throw Error('Usage: node scripts/offline.cjs output.html');
const html=read('index.html').replace(/<link rel="stylesheet" href="([^"]+)">/,(_,p)=>'<style>'+read(p)+'</style>').replace(/<script defer src="([^"]+)"><\/script>/g,(_,p)=>'<script>'+read(p)+'</script>');
fs.writeFileSync(process.argv[2],html+'\n<!--'+read('blocks/ECHO-LICENSE.txt')+'-->\n');
