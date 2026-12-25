const {parentPort,workerData}=require('node:worker_threads');
(async()=>{
 const {compare}=await import('./core.mjs');
 const result=await compare(workerData,progress=>parentPort.postMessage({progress}));
 parentPort.postMessage({result});
})().catch(e=>parentPort.postMessage({error:String(e.message||e)}));
