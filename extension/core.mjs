import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {runYosys} from './engine/gen/bundle.js';
const sha=v=>createHash('sha256').update(v).digest('hex');
export const LIB='8d540a4d4cf6d09d27c87ad067857a9c0c2eeb023ab7a56e058cd3113db4e9b1';
const decode=v=>typeof v==='string'?v:new TextDecoder().decode(v);
const success='SAT proof finished - no model found: SUCCESS!';
const failure='SAT proof finished - model found: FAIL!';
async function yosys(script,files){
 let log='';
 const write=v=>{if(v)log+=decode(v)};
 let result;
 try{
  result=await runYosys(['-s','run.ys'],{...files,'run.ys':script+'\n'},{stdout:write,stderr:write,fetchProgress(){}});
 }catch(e){throw Error((log||e.message).replace(/\x1b\[[0-9;]*m/g,'').slice(-1550))}
 return {out:result,log:log.replace(/\x1b\[[0-9;]*m/g,'')};
}
export function validate(text){
 if(typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>1024*1024)throw Error('请选择非空、至多 1 MiB 的单文件模块。');
 const src=text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,' ');
 if(/\x60include\b/.test(src))throw Error('此版只接收自包含设计。请先将 include 文件合并到当前文件。');
 if(/\$(?:readmem[hb]|write|fopen|system|display|finish|fatal|stop|dump\w*)\b|\b(?:assume|restrict|cover|assert|blackbox|whitebox)\b/i.test(src))throw Error('请移除测试平台、黑盒、外部文件依赖和形式验证语句。');
 if((src.match(/\bmodule\b/g)||[]).length!==1)throw Error('每个文件应只定义一个可综合模块。两版的模块名可不同。');
}
const miter=['proc; memory; opt; check -assert','miter -equiv -flatten -make_outputs gold gate proof','hierarchy -check -top proof','flatten; opt_clean; check -assert','sat -prove trigger 0 -show-inputs -show-outputs proof'].join('\n');
function proof(log){
 if(log.includes(success))return {state:'pass'};
 if(log.includes(failure))return {state:'fail',example:log.slice(log.indexOf(failure)).split('\n').filter(x=>/\\(in_|gold_|gate_|trigger)/.test(x)).map(x=>x.trim().replace(/\s+/g,' ')).join('\n').slice(0,1900)};
 return {state:'unknown'};
}
const unit=(t,x)=>Number(t.match(x)?.[1]??NaN);
async function synth(file,lib,load,drive){
 validate(file.text);
 const script=['read_verilog -sv design.sv','hierarchy -check -auto-top','proc; flatten; opt; check -assert','write_json ports.json','rename -top core','write_rtlil original.il',
 'synth -top core -flatten -noabc','check -assert','write_json generic.json','dfflibmap -liberty cells.lib','abc -liberty cells.lib -constr io.constr','clean','stat -liberty cells.lib','write_json mapped.json','write_verilog -noattr -noexpr mapped.v'].join('\n');
 const constr='set_driving_cell '+drive+'\nset_load '+load+'\n';
 const {out,log}=await yosys(script,{'design.sv':file.text,'cells.lib':lib,'io.constr':constr});
 const modules=JSON.parse(decode(out['ports.json'])).modules;
 const keys=Object.keys(modules);
 if(keys.length!==1||!modules[keys[0]].ports)throw Error('未识别到唯一可综合顶层。');
 const top=keys[0],ports=Object.entries(modules[top].ports).map(([name,p])=>[name,p.direction,p.bits.length,p.offset||0,p.upto||0]).sort((a,b)=>a[0].localeCompare(b[0]));
 if(ports.some(p=>p[1]==='inout')||!ports.some(p=>p[1]==='output'))throw Error('模块需要输出端口，暂不支持 inout。');
 const generic=Object.values(JSON.parse(decode(out['generic.json'])).modules.core.cells);
 const seq=generic.some(c=>/DFF|LATCH|MEM|_SR_/.test(c.type));
 const mapped=JSON.parse(decode(out['mapped.json'])).modules.core;
 const cells=Object.values(mapped.cells),hist={};
 for(const c of cells){
  const t=c.type;
  if(!/^[A-Za-z0-9]+_X\d+$/.test(t))throw Error('存在未映射单元 '+t+'。请检查锁存器、三态、存储器或不可映射的触发器。');
  hist[t]=(hist[t]||0)+1;
 }
 const count=cells.length,area=count?unit(log,/Chip area for module [^:]+:\s+([\d.]+)/):0;
 if(!Number.isFinite(area)||/Area for cell type .* is unknown/i.test(log))throw Error('存在缺少面积的单元，无法可靠求和。');
 const summaries=log.split('\n').filter(line=>/^ABC:.*Gates\s*=.*Delay\s*=/.test(line));
 const timing=summaries.length===1?summaries[0]:'';
 const gates=unit(timing,/Gates\s*=\s*(\d+)/),delay=unit(timing,/Delay\s*=\s*([\d.]+)\s*ps/);
 const path=log.split('\n').filter(x=>/^ABC: (Path\s+\d+|Start-point)/.test(x)).map(x=>x.slice(5).trim());
 const ends=log.match(/ABC: Start-point = (.+?)\.\s+End-point = (.+?)\.\s*$/m);
 const validDelay=Number.isFinite(delay)&&delay>=0&&count>0&&(seq||gates===count)&&log.includes('Setting driving cell to be "'+drive+'"')&&log.includes('Setting output load to be '+load.toFixed(6));
 const rtlil=out['original.il'],net=decode(out['mapped.v']);
 const input={name:file.name,top,ports,dirty:!!file.dirty,hash:sha(file.text),mappedHash:sha(net),count,hist,area,seq,
  delay:validDelay?delay:null,delayReason:validDelay?'':(!count?'无映射逻辑，无法估算门延迟':'未获得完整且可核对的 ABC 路径'),
  path:validDelay?path:[],ends:validDelay&&ends?ends.slice(1):[],net,log,script,constr};
 return {input,rtlil};
}
async function verifyNet(run,lib){
 const script=['read_rtlil a.il','rename core gold','read_liberty -ignore_miss_func -ignore_miss_dir cells.lib','read_verilog -sv mapped.v','rename core gate',miter].join('\n');
 const {log}=await yosys(script,{'a.il':run.rtlil,'cells.lib':lib,'mapped.v':run.input.net});
 return {...proof(log),tail:log.slice(-2400),script};
}
export async function compare({files,library,load=5,drive='INV_X1'},progress=()=>{}){
 if(files?.length!==2)throw Error('需要两个 RTL 版本。');
 if(!Number.isFinite(load)||load<0.01||load>1000||Math.round(load*1000)/1000!==load||!['INV_X1','INV_X2','BUF_X1','BUF_X2','BUF_X4'].includes(drive))throw Error('负载范围为 0.01–1000 fF，最多三位小数，请使用支持的驱动单元。');
 const lib=fs.readFileSync(library);const libraryHash=sha(lib);if(![LIB,"2efd0b32eb580e4e60e72fc0575bb3bc69aac907c91d908442e4ae6d7fe55895"].includes(libraryHash))throw Error('Liberty 不匹配，请指定原实验使用的 Nangate45 Typical 库。');
 const runs=[];
 for(const [i,file] of files.entries()){
  progress((i?'B':'A')+' · 映射标准单元并估算延迟');
  try{runs.push(await synth(file,lib,load,drive))}catch(e){throw Error((i?'B':'A')+' · '+file.name+'\n'+e.message)}
 }
 const [a,b]=runs.map(r=>r.input);
 const compatible=JSON.stringify(a.ports)===JSON.stringify(b.ports);
 const sequential=a.seq||b.seq;
 let equivalence={state:'skipped',reason:!compatible?'两版端口名、方向、位宽或索引范围不一致。':'含时序单元，需另外进行时序等价验证。'};
 if(compatible&&!sequential){
  progress('SAT · 比较 A 和 B 的组合逻辑');
  const script=['read_rtlil a.il','rename core gold','read_rtlil b.il','rename core gate',miter].join('\n');
  try{
   const {log}=await yosys(script,{'a.il':runs[0].rtlil,'b.il':runs[1].rtlil});
   equivalence={...proof(log),tail:log.slice(-3000),script};
  }catch(err){equivalence={state:'unknown',reason:err.message}}
 }
 for(const [i,run] of runs.entries()){
  const r=run.input;r.mappedCheck={state:'skipped'};
  if(r.seq)continue;
  progress((i?'B':'A')+' · 复核映射网表');
  try{r.mappedCheck=await verifyNet(run,lib)}catch(e){r.mappedCheck={state:'unknown',reason:e.message}}
 }
 return {version:'1.1.0',date:new Date().toISOString(),engine:'Yosys 0.58 · YoWASP 0.58.1010 · ABC stime',lib:'Nangate45 TT · 1.10 V · 25 °C',libraryHash,load,drive,a,b,compatible,sequential,equivalence,
  verified:equivalence.state==='pass'&&[a,b].every(r=>r.mappedCheck.state==='pass')};
}
