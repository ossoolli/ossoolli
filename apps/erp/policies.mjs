import {readFileSync,writeFileSync} from 'node:fs'
const titles=[]
for(let i=1;i<=6;i++){
 const file=readFileSync('../../docs/hq/pages/legal/policies-0'+i+'.md','utf8')
 for(const match of file.matchAll(/^## سياسة (\d+) \| (.+)$/gm)){
    if(+match[1]!==titles.length+1) throw Error('Policy sequence')
    titles.push(match[2])
 }
}
if(titles.length!==48) throw Error('Missing policies')
writeFileSync('src/policies.json',JSON.stringify(titles))
