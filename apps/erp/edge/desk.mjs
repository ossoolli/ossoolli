const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Called only after Access and identity verification. Authorization is rechecked by SQL.
export async function desk(request,remote,json,serve){
 const {pathname,origin,search}=new URL(request.url)
 const reveal=pathname==='/api/desk/contact'
 if(search || (reveal ? request.method!=='POST':request.method!=='GET'))return json(null,400)
 let reference=null
 if(reveal){
  if(request.headers.get('origin')!==origin)return json(null,403)
  if(request.headers.get('content-type')!=='text/plain' || !request.body)return json(null,400)
  const reader=request.body.getReader()
  const bytes=new Uint8Array(36)
  let size=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(size+value.length>36){await reader.cancel();return json(null,413)}
    bytes.set(value,size)
    size+=value.length
  }
  if(size!==36)return json(null,400)
  reference=new TextDecoder().decode(bytes)
  if(!uuid.test(reference))return json(null,400)
 }
 const res=await remote('/rest/v1/rpc/desk_requests',{method:'POST',body:JSON.stringify({p_reference:reference})})
 if(!res.ok)return json(null,[401,403,429].includes(res.status)?res.status:503)
 const data=await res.json()
 if(reveal){
  if(typeof data?.name!=='string'||typeof data?.phone!=='string')return json(null,503)
  return json({name:data.name,phone:data.phone})
 }
 if(!Array.isArray(data)||data.length>10||data.some(x=>!uuid.test(x.reference)||typeof x.accepted_at!=='string'))return json(null,503)
 if(pathname==='/api/desk')return json(data.map(({reference,accepted_at})=>({reference,accepted_at})))
 return serve(pathname==='/desk'?'/desk.html':'/desk.js')
}
