import {copyFileSync} from 'node:fs'
for(const name of ['desk.html','desk.js','home.html','login.html','site.css'])copyFileSync('../website/'+name,'dist/'+name)
copyFileSync('../../logo-nav.png','dist/brand.png')
for(const [face,weight] of [['cairo',700],['tajawal',400]]){
 copyFileSync('../../assets/fonts/'+face+'-arabic-'+weight+'.woff2','dist/'+face+'.woff2')
}
