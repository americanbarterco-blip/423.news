import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ALLOWED = new Set(["https://423.news","https://www.423.news"]);
const TYPES = new Set(["page_view","page_engagement","article_view","video_play","download","search","signup","login","app_install","share","outbound_click","report_submit"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = (origin:string) => ({
  "Access-Control-Allow-Origin": ALLOWED.has(origin) ? origin : "https://423.news",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json"
});
const out=(data:unknown,status=200,h:Record<string,string>)=>new Response(JSON.stringify(data),{status,headers:h});
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")||"";
  const H=headers(origin);
  if(req.method==="OPTIONS") return new Response("ok",{headers:H});
  if(req.method!=="POST") return out({error:"method_not_allowed"},405,H);
  if(!ALLOWED.has(origin)) return out({error:"origin_not_allowed"},403,H);
  let body:any;
  try { body=await req.json(); } catch { return out({error:"invalid_json"},400,H); }
  const type=String(body.event_type||"");
  const visitor=String(body.visitor_id||"");
  const session=String(body.session_id||"");
  if(!TYPES.has(type)||!UUID.test(visitor)||!UUID.test(session)) return out({error:"invalid_event"},400,H);
  const clean=(v:unknown,max:number)=>String(v??"").slice(0,max);
  const device=["mobile","tablet","desktop"].includes(body.device_type)?body.device_type:"unknown";
  const duration=Math.max(0,Math.min(3600000,Math.floor(Number(body.duration_ms)||0)));
  let metadata={};
  try { const raw=JSON.stringify(body.metadata||{}); if(raw.length<=2000) metadata=JSON.parse(raw); } catch {}
  if(!metadata||typeof metadata!=="object"||Array.isArray(metadata)) metadata={};
  const row={
    event_type:type,visitor_id:visitor,session_id:session,
    path:clean(body.path,500),page_title:clean(body.page_title,300),
    referrer:clean(body.referrer,500),device_type:device,
    item_id:clean(body.item_id,160),item_name:clean(body.item_name,300),
    duration_ms:duration,metadata
  };
  const r=await fetch(URL_+"/rest/v1/site_analytics_events",{
    method:"POST",
    headers:{apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json",Prefer:"return=minimal"},
    body:JSON.stringify(row)
  });
  if(!r.ok) return out({error:"store_failed"},502,H);
  return out({ok:true},200,H);
});