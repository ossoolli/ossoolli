// No free text or customer data is accepted by the staging endpoint.
export async function intake(request,remote,json){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json(null,415)
 const reader=request.body?.getReader()
 if(!reader)return json(null,400)
 let bytes=0,text=''
 const decoder=new TextDecoder()
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  bytes+=value.length
  if(bytes>1024){await reader.cancel();return json(null,413)}
  text+=decoder.decode(value,{stream:true})
 }
 let body
 try{body=JSON.parse(text+decoder.decode())}catch{return json(null,400)}
 if(!body||body.website!==''||body.consent!==true||body.notice!=='preview-v2'||
    Object.keys(body).some(k=>!['key','name','phone','need','consent','notice','website'].includes(k))||
    typeof body.name!=='string'||!/^TEST-[A-Z]{1,12}$/.test(body.name)||
    typeof body.phone!=='string'||!/^0000[0-9]{6}$/.test(body.phone)||
    !['','building','commercial','apartment'].includes(body.need)||
    typeof body.key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(body.key))
  return json(null,422)
 try{
  const result=await remote('/rest/v1/rpc/preview_request',{method:'POST',body:JSON.stringify({
   p_key:body.key,p_name:body.name,p_phone:body.phone,p_need:body.need||null,p_consent:true,p_notice:body.notice
  })})
  const data=await result.json()
  if(!result.ok){
   if(data?.message==='SLOW_DOWN')return json(null,429)
   if(['KEY_CONFLICT','DUPLICATE_REQUEST'].includes(data?.message))return json(null,409)
   return json(null,503)
  }
  if(typeof data==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(data))return json({reference:data},201)
 }catch{}
 return json(null,503)
}
