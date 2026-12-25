const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module');
const base=path.resolve(__dirname,'..');
const log=console.log;
const cmds=new Map(),lib=process.argv[2]?path.resolve(process.argv[2]):'';
const uri=f=>({fsPath:path.join(base,'samples',f),scheme:'file'});
const list=[uri('01-slice.sv'),uri('02-case.sv')];
let opened,err;
const mock={
 window:{activeTextEditor:{document:{uri:list[0]}},visibleTextEditors:list.map(uri=>({document:{uri}})),
  createOutputChannel:()=>({appendLine:log,show:()=>{}}),
  withProgress:(_,fn)=>fn({report:p=>log(p.message)},null),
  showErrorMessage:e=>{err=e;console.error(e)},showWarningMessage:log},
 env:{openExternal:url=>{opened=url;return true}},
 workspace:{getConfiguration:()=>({get:(k,d)=>k==='libraryPath'?lib:d}),openTextDocument:async u=>({fileName:u.fsPath,getText:()=>fs.readFileSync(u.fsPath,'utf8'),version:1,isDirty:u===list[1]})},
 commands:{registerCommand:(id,fn)=>cmds.set(id,fn)},Uri:{parse:url=>url},ProgressLocation:{Notification:15}
};
const original=Module._load;
Module._load=function(request,...args){return request==='vscode'?mock:original.call(this,request,...args)};
const ext=require('../extension.cjs');Module._load=original;
ext.activate({globalStorageUri:{fsPath:__dirname},globalState:{get:()=>null},subscriptions:[]});
(async()=>{
 assert.equal(cmds.size,5);
 await cmds.get('rtlArena.compare')();
 if(err)throw Error(err);
 const html=await (await fetch(opened)).text();
 const data=JSON.parse(html.split('<script id="result" type="application/json">')[1].split('</script>')[0]);
 assert(data.verified&&data.a.delay===241.27&&data.b.delay===236.27&&data.b.dirty);
 assert.equal((await fetch(new URL('/other',opened))).status,404);
 console.log('PASS',process.versions.node,data.a.area,data.a.delay,data.b.area,data.b.delay);
 if(process.argv[3]==='preview')console.log(opened);else ext.deactivate();
})().catch(e=>{console.error(e);ext.deactivate();process.exitCode=1});
