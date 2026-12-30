import {handle,safeEq} from './_lib.js';
const U=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL,T=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
const r=async c=>{const j=await(await fetch(U,{method:'POST',headers:{Authorization:'Bearer '+T},body:JSON.stringify(c)})).json();if(j.error)throw new Error(j.error);return j.result};
const pairs=a=>{const o=[];for(let i=1;i<a.length;i+=2)o.push(JSON.parse(a[i]));return o};
const st={
all:async k=>{let a;try{a=await r(['HGETALL',k])}catch(e){a=null}
 if(!a){const ks=(await r(['HKEYS',k]))||[];a=[];for(let i=0;i<ks.length;i+=4){const part=await Promise.all(ks.slice(i,i+4).map(async id=>[id,await r(['HGET',k,id])]));part.forEach(p=>a.push(p[0],p[1]))}}
 return pairs(a).sort((x,y)=>y.id-x.id)},
keys:async k=>(await r(['HKEYS',k]))||[],
get:async(k,id)=>{const v=await r(['HGET',k,String(id)]);return v?JSON.parse(v):null},
set:(k,o)=>r(['HSET',k,String(o.id),JSON.stringify(o)]),
del:(k,id)=>r(['HDEL',k,String(id)]),
putImg:(id,v)=>r(['SET','img:'+id,v]),
getImg:id=>r(['GET','img:'+id]),
hit:async(k,ttl)=>{const n=await r(['INCR',k]);if(n===1)await r(['EXPIRE',k,ttl]);return n}};
export default async(q,s)=>{try{
const ip=String(q.headers['x-real-ip']||q.headers['x-forwarded-for']||'').split(',')[0].trim(),pw=q.headers['x-admin'];let ok=false;
// قفل ربع ساعة بعد 20 كلمة سر غلط من نفس الجهاز
if(pw&&process.env.ADMIN_PASSWORD){const lk='rl:adm:'+ip;if(+(await r(['GET',lk]))>=20)return s.status(429).json({error:'slow'});ok=safeEq(pw,process.env.ADMIN_PASSWORD);if(!ok)await st.hit(lk,900)}
const[c,j,h]=await handle(st,q.method,q.query.a,(q.method==='GET'?q.query:q.body)||{},ok,q.headers['x-token'],ip,q.headers.host||'');
for(const[k,v]of Object.entries(h||{'Cache-Control':'no-store'}))s.setHeader(k,v);
if(j.__html){s.setHeader('Content-Type','text/html; charset=utf-8');return s.status(c).send(j.__html)}
if(j.__img){s.setHeader('Content-Type',j.type);s.setHeader('Cache-Control','public, max-age=31536000, s-maxage=31536000, immutable');return s.status(200).send(Buffer.from(j.data,'base64'))}
return s.status(c).json(j)}catch(e){console.error(e);s.setHeader('Cache-Control','no-store');return s.status(500).json({error:'server'})}};
