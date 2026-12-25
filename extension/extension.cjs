const vscode=require('vscode');
const path=require('node:path');
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const {serve,stop}=require('./serve.cjs');
const run=require('./runner.cjs'),render=require('./report.cjs');
const bundled=path.join(__dirname,'library','NangateOpenCellLibrary_typical.lib');
const checksums=new Set(['8d540a4d4cf6d09d27c87ad067857a9c0c2eeb023ab7a56e058cd3113db4e9b1','2efd0b32eb580e4e60e72fc0575bb3bc69aac907c91d908442e4ae6d7fe55895']);
const ok=body=>checksums.has(crypto.createHash('sha256').update(body).digest('hex'));
const isRTL=u=>u?.scheme==='file'&&/\.(v|sv)$/i.test(u.fsPath);
const key=u=>process.platform==='win32'?u.fsPath.toLowerCase():u.fsPath;
const config=()=>vscode.workspace.getConfiguration('rtlArena');
const {window:win,workspace:ws,Uri}=vscode;
let busy=false,last,channel;
async function selectLibrary(ctx){
 const [u]=await win.showOpenDialog({canSelectMany:false,title:'选择支持的 Nangate45 Typical 库',filters:{Liberty:['lib']} })||[];
 if(!u)return;
 if(!ok(await fs.readFile(u.fsPath)))throw Error('所选文件不在支持列表中，内置库仍可使用。');
 await ctx.globalState.update('userLibrary',u.fsPath);
 return u.fsPath;
}
async function library(ctx){
 for(const p of [config().get('libraryPath'),ctx.globalState.get('userLibrary'),bundled]){
  if(!p||!path.isAbsolute(p))continue;
  try{if(ok(await fs.readFile(p)))return p}catch{}
  if(p!==bundled)channel.appendLine('已忽略不可用的外部库，继续检查内置版本。');
 }
 throw Error('内置库缺失或校验失败，请从完整的 1.1.0 VSIX 重新安装。');
}
async function openExample(ctx){
 const home=path.join(ctx.globalStorageUri.fsPath,'demo');
 await fs.mkdir(home,{recursive:true});
 for(const [i,name] of ['01-slice.sv','02-case.sv'].entries()){
  const file=path.join(home,name);
  try{await fs.copyFile(path.join(__dirname,'samples',name),file,require('node:fs').constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
  const doc=await ws.openTextDocument(Uri.file(file));
  await win.showTextDocument(doc,{preview:false,viewColumn:i?vscode.ViewColumn.Two:vscode.ViewColumn.One,preserveFocus:!!i});
 }
}
async function choose(first,selection){
 const selected=Array.isArray(selection)?selection.filter(isRTL):[];
 if(selection?.length>1){
  if(selection.length!==2||selected.length!==2)throw Error('请只选择两个 .sv 或 .v 文件。');
  return selected;
 }
 let a=isRTL(first)?first:win.activeTextEditor?.document.uri;
 if(!isRTL(a)){
  const chosen=await win.showOpenDialog({title:'选择两个 RTL 文件',canSelectMany:true,filters:{RTL:['v','sv']}});
  if(!chosen)return;
  if(chosen.length!==2)throw Error('请选择两个 RTL 文件。');return chosen;
 }
 const others=[...new Map(win.visibleTextEditors.map(e=>e.document.uri).filter(u=>isRTL(u)&&key(u)!==key(a)).map(u=>[key(u),u])).values()];
 if(others.length===1)return [a,others[0]];
 const open=win.tabGroups.all.flatMap(g=>g.tabs.map(t=>t.input?.uri));
 const items=[...new Map([...others,...open].filter(u=>isRTL(u)&&key(u)!==key(a)).map(u=>[key(u),{label:path.basename(u.fsPath),description:ws.asRelativePath(u),uri:u}])).values()];
 items.push({label:'$(folder-opened) 选择其他 .v 或 .sv 文件…'});
 const choice=await win.showQuickPick(items,{title:'A = '+path.basename(a.fsPath)+'　选择另一版 B',matchOnDescription:true});
 if(!choice)return;
 const b=choice.uri||(await win.showOpenDialog({defaultUri:Uri.file(path.dirname(a.fsPath)),title:'选择 B 版 RTL',canSelectMany:false,filters:{RTL:['sv','v']}}))?.[0];
 if(b)return [a,b];
}
async function analyze(ctx,uris){
 if(!uris)return;
 if(uris.length!==2||!uris.every(isRTL)||key(uris[0])===key(uris[1]))throw Error('请选择两个不同的本地 .v / .sv 文件。');
 if(busy)throw Error('当前对比仍在进行，可在进度通知中取消。');
 busy=true;
 try{
  const lib=await library(ctx);if(!lib)return;
  const docs=await Promise.all(uris.map(u=>ws.openTextDocument(u)));
  const base=docs.map(d=>path.basename(d.fileName));
  const files=docs.map((doc,i)=>({name:base[0]===base[1]?path.basename(path.dirname(doc.fileName))+'/'+base[i]:base[i],text:doc.getText(),dirty:doc.isDirty}));
  const versions=docs.map(d=>d.version);
  const load=config().get('loadFf',5),drive=config().get('drive','INV_X1');
  last=uris;
  const result=await win.withProgress({location:vscode.ProgressLocation.Notification,title:'RTL Arena · '+files[0].name+' → '+files[1].name,cancellable:true},
   (p,token)=>run({files,library:lib,load,drive},msg=>p.report({message:msg}),token,config().get('timeoutSeconds',120)));
  const html=render(result);
  let report;
  try{report=await serve(html)}catch(e){channel.appendLine('本机服务不可用。'+e.message)}
  if(report){
   channel.appendLine('本机对比报告　'+report.url);
   let opened=false;
   if(config().get('openBrowser',true)){
    try{opened=await vscode.env.openExternal(Uri.parse(report.url))}catch(e){channel.appendLine(e.message)}
   }
   if(!opened)channel.show(true);
  }else{
   const dest=await win.showSaveDialog({title:'保存离线报告',filters:{HTML:['html']},defaultUri:Uri.file(path.join(path.dirname(uris[0].fsPath),'RTL-Arena-AB.html'))});
   if(dest){await ws.fs.writeFile(dest,Buffer.from(html));await vscode.env.openExternal(dest)}
  }
  if(docs.some((d,i)=>d.version!==versions[i]))win.showWarningMessage('分析过程中编辑器内容已变化，报告对应启动时的快照。');
  return report?.url;
 }finally{busy=false}
}
function activate(ctx){
 channel=win.createOutputChannel('RTL Arena');ctx.subscriptions.push(channel);
 function register(id,fn){
  ctx.subscriptions.push(vscode.commands.registerCommand('rtlArena.'+id,async(...args)=>{
   try{return await fn(...args)}catch(e){
    if(e.message==='已取消对比')return;
    channel.appendLine(e.message);
    const action=await win.showErrorMessage('RTL Arena　'+e.message.split('\n')[0].slice(0,210),'查看详细日志');
    if(action)channel.show(true);
   }
  }));
 }
 register('compare',async(first,selection)=>analyze(ctx,await choose(first,selection)));
 register('again',async()=>analyze(ctx,last||await choose()));
 register('sample',()=>analyze(ctx,['01-slice.sv','02-case.sv'].map(f=>Uri.file(path.join(__dirname,'samples',f)))));
 register('openExample',()=>openExample(ctx));
 register('library',async()=>{if(await selectLibrary(ctx))win.showInformationMessage('Nangate45 库校验通过，路径已保存在插件本地。')});
}
module.exports={activate,deactivate:stop};
