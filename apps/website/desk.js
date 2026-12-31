'use strict';
const el=id=>document.getElementById(id);
let generation=0, timer;
function hide(){
  generation++;
  clearTimeout(timer);
  el('contact').replaceChildren();
  el('status').textContent='';
}
function clearDesk(){
  hide();
  el('queue').replaceChildren();
}
function line(text){
  const p=document.createElement('p');
  p.textContent=text;
  return p;
}
async function load(reference){
  hide();
  const version=generation;
  if(!reference) el('queue').replaceChildren();
  el('status').textContent='جارٍ التحقق من التكليف…';
  try {
    const response=await fetch(reference?'/api/desk/contact':'/api/desk',{
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
      ...(reference?{method:'POST',headers:{'Content-Type':'text/plain'},body:reference}:{})
    });
    if(!response.ok) throw Error();
    const data=await response.json();
    if(version!==generation || document.hidden)return;
    if(reference){
      const phone=line(data.phone);
      phone.dir='ltr';
      el('contact').replaceChildren(line(data.name),phone);
      timer=setTimeout(hide,30000);
      el('status').textContent='سُجّل الكشف للطلب '+reference.slice(-8);
    }else{
      el('status').textContent=data.length?'الطلبات السارية · '+data.length:'لا توجد طلبات مسندة.';
      for(const row of data){
        const item=document.createElement('article');
        const button=document.createElement('button');
        button.textContent='كشف الاتصال للطلب '+row.reference.slice(-8);
        button.addEventListener('click',()=>load(row.reference));
        const date=new Date(row.accepted_at).toLocaleDateString('ar-JO',{timeZone:'Asia/Amman'});
        item.append(line('تاريخ الاستقبال · '+date),button);
        el('queue').append(item);
        item.dataset.suffix=row.reference.slice(-8);
        applyFilter();
      }
    }
  }catch{
    if(version!==generation)return;
    clearDesk();
    el('status').textContent='تعذّر تأكيد الصلاحية أو تجاوزت حد الكشف. أعد التحقق.';
  }
}
el('reload').onclick=()=>load();
el('close').onclick=hide;
el('exit').onclick=async()=>{
  clearDesk();
  try{
    const result=await fetch('/logout',{method:'POST',redirect:'error'});
    if(!result.ok)throw Error();
    location.replace('/login');
  }catch{el('status').textContent='لم يتأكد إبطال الجلسة. أغلق النافذة.';}
};
addEventListener('pagehide',clearDesk);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearDesk();else load();});
load();

function applyFilter(){
  const term=el('find').value.trim().toLowerCase();
  for(const item of el('queue').children)item.hidden=!item.dataset.suffix.includes(term);
}
el('find').oninput=()=>{hide();applyFilter()};
