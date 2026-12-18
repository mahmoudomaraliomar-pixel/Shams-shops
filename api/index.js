import {handle} from './_lib.js';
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
getImg:id=>r(['GET','img:'+id])};
export default async(q,s)=>{try{
const ok=!!process.env.ADMIN_PASSWORD&&q.headers['x-admin']===process.env.ADMIN_PASSWORD;
const[c,j]=await handle(st,q.method,q.query.a,(q.method==='GET'?q.query:q.body)||{},ok,q.headers['x-token']);
if(j.__img){s.setHeader('Content-Type',j.type);s.setHeader('Cache-Control','public, max-age=31536000, immutable');return s.status(200).send(Buffer.from(j.data,'base64'))}
return s.status(c).json(j)}catch(e){return s.status(500).json({})}};
