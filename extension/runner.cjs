const {Worker}=require('node:worker_threads');
const path=require('node:path');
function run(data,onProgress=()=>{},cancel,seconds=120){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(path.join(__dirname,'worker.cjs'),{workerData:data,execArgv:[],resourceLimits:{maxOldGenerationSizeMb:1024}});
  let finished=false,sub;
  const timer=setTimeout(()=>stop(new Error('运行超时。请缩小模块规模或调整 rtlArena.timeoutSeconds。')),seconds*1000);
  function stop(err,val){
   if(finished)return;finished=true;clearTimeout(timer);sub?.dispose();worker.terminate().catch(()=>{});
   if(err)reject(err);else resolve(val);
  }
  worker.on('error',e=>stop(e));
  worker.on('exit',e=>stop(new Error('分析进程提前结束，退出码 '+e)));
  worker.on('message',m=>{if(m.progress)onProgress(m.progress);else if(m.error)stop(new Error(m.error));else stop(null,m.result)});
  sub=cancel?.onCancellationRequested(()=>stop(new Error('已取消对比')));
  if(cancel?.isCancellationRequested)stop(new Error('已取消对比'));
 });
}
module.exports=run;
