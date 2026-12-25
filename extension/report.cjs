const fs=require('node:fs'),path=require('node:path');
function render(result){
 return fs.readFileSync(path.join(__dirname,'assets','page.html'),'utf8')
  .replace('/*RESULT*/',()=>JSON.stringify(result).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029'));
}
module.exports=render;
