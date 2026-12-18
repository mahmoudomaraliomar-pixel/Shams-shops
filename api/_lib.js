import {scryptSync,randomBytes,createHmac,timingSafeEqual,createHash} from 'node:crypto';
// منطق مشترك بين Vercel (Upstash) والسيرفر المحلي. st = { all, get, set, del }
export const GOVS=[['القاهرة','Cairo',60],['الجيزة','Giza',60],['الإسكندرية','Alexandria',70],['القليوبية','Qalyubia',65],['الشرقية','Sharqia',70],['الدقهلية','Dakahlia',70],['الغربية','Gharbia',70],['المنوفية','Monufia',70],['البحيرة','Beheira',75],['كفر الشيخ','Kafr El-Sheikh',75],['دمياط','Damietta',75],['بورسعيد','Port Said',75],['الإسماعيلية','Ismailia',75],['السويس','Suez',75],['الفيوم','Fayoum',80],['بني سويف','Beni Suef',80],['المنيا','Minya',85],['أسيوط','Assiut',90],['سوهاج','Sohag',95],['قنا','Qena',100],['الأقصر','Luxor',100],['أسوان','Aswan',110],['البحر الأحمر','Red Sea',120],['مطروح','Matrouh',120],['شمال سيناء','North Sinai',130],['جنوب سيناء','South Sinai',130],['الوادي الجديد','New Valley',130]];
const K=['cats','products','orders'],HOLD=['تم التأكيد','تم الشحن','تم التسليم'],ST=['جديد',...HOLD,'ملغي'],PAY=['cod','card','vf'];
const S=(v,n=200)=>String(v==null?'':v).slice(0,n);
const SEC=()=>process.env.SESSION_SECRET||process.env.ADMIN_PASSWORD||(process.env.VERCEL?null:'dev-secret');
const sign=s=>createHmac('sha256',SEC()).update(s).digest('base64url');
const mkTok=id=>{const p=id+'.'+(Date.now()+30*864e5);return p+'.'+sign(p)};
const vTok=t=>{if(!t||!SEC())return null;const[id,exp,sg]=String(t).split('.');if(!sg)return null;const a=Buffer.from(sign(id+'.'+exp)),b=Buffer.from(sg);return a.length===b.length&&timingSafeEqual(a,b)&&+exp>Date.now()?id:null};
const hsh=(pw,salt)=>scryptSync(pw,salt,32).toString('hex');
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const pub=c=>({id:c.id,name:c.name,phone:c.phone,email:c.email||'',city:c.city||'',address:c.address||'',date:c.date});
const cust=async(st,tok)=>{const id=vTok(tok);return id?await st.get('customers',id):null};
// الصور: بدل ما تتخزن جوه المنتج (وتكبّره لحد ما القراءة تفشل)، بتتخزن في مفاتيح لوحدها والمنتج بيحتفظ بلينك صغير
const DU=/^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=]+)$/;
const hasData=it=>[it.img,...(Array.isArray(it.imgs)?it.imgs:[])].some(v=>typeof v==='string'&&DU.test(v));
async function ext(st,it){const fix=async v=>{if(typeof v!=='string'||!DU.test(v))return v;const id=createHash('sha1').update(v).digest('hex').slice(0,24);await st.putImg(id,v);return'/api?a=img&id='+id};
 if(it.img)it.img=await fix(it.img);if(Array.isArray(it.imgs))it.imgs=await Promise.all(it.imgs.map(fix));return it}
const key=i=>i.pid+'|'+(i.cid||'');
const need=o=>{const m={};for(const i of o.items)m[key(i)]=(m[key(i)]||0)+i.q;return m};
const avail=(p,cid)=>{if(p.colors&&p.colors.length){const c=p.colors.find(c=>c.id==cid);return c?c.stock:0}return p.stock==null?Infinity:p.stock};
async function lack(st,m){for(const[k,q]of Object.entries(m)){const[pid,cid]=k.split('|'),p=await st.get('products',pid);if(p&&avail(p,cid)<q)return{error:'stock',name:p.name,left:avail(p,cid)}}return null}
async function adj(st,o,sg){for(const[k,q]of Object.entries(need(o))){const[pid,cid]=k.split('|'),p=await st.get('products',pid);if(!p)continue;
if(p.colors&&p.colors.length){const c=p.colors.find(c=>c.id==cid);if(!c)continue;c.stock=Math.max(0,c.stock+sg*q)}else if(p.stock!=null)p.stock=Math.max(0,p.stock+sg*q);else continue;
await st.set('products',p)}}
const fees=async st=>{const s=(await st.get('settings',1))||{},f=s.fees||{};return GOVS.map(([ar,en,d])=>({ar,en,fee:f[ar]!=null&&f[ar]!==''?Math.max(0,+f[ar]||0):d}))};
export async function handle(st,method,a,b,ok,tok){
if(method==='GET'){
 if(a==='img'){const id=String(b.id||'');if(!/^[a-f0-9]{24}$/.test(id))return[400,{}];const v=await st.getImg(id),m=v&&DU.exec(v);return m?[200,{__img:1,type:m[1],data:m[2]}]:[404,{}]}
 if(a==='me'||a==='myorders'){if(!SEC())return[503,{}];const u=await cust(st,tok);if(!u)return[401,{}];
  if(a==='me')return[200,pub(u)];
  return[200,(await st.all('orders')).filter(o=>o.uid==u.id).map(({items,...o})=>({...o,items:items.map(({cost,...i})=>i)}))]}
 if(a==='customers'){if(!ok)return[401,{}];return[200,(await st.all('customers')).map(({salt,hash,...c})=>c)]}
 if(a==='settings')return[200,{govs:await fees(st)}];
 if(!K.includes(a))return[400,{}];if(a==='orders'&&!ok)return[401,{}];
 const l=await st.all(a);return[200,a==='products'&&!ok?l.map(({cost,...p})=>p):l]}
if(a==='register'||a==='login'){if(!SEC())return[503,{}];
 if(a==='register'){const name=S(b.name,100).trim(),phone=S(b.phone,20).replace(/[\s-]/g,''),email=S(b.email,100).trim().toLowerCase(),pw=S(b.password,100);
  if(!name||!/^\+?\d{8,15}$/.test(phone)||pw.length<6||(email&&!/^\S+@\S+\.\S+$/.test(email)))return[400,{error:'invalid'}];
  if((await st.all('customers')).some(c=>c.phone===phone||(email&&c.email===email)))return[409,{error:'exists'}];
  const salt=randomBytes(16).toString('hex'),c={id:Date.now(),name,phone,email,salt,hash:hsh(pw,salt),date:new Date().toISOString(),city:'',address:''};
  await st.set('customers',c);return[200,{token:mkTok(c.id),user:pub(c)}]}
 const id=S(b.id,100).trim().toLowerCase().replace(/[\s-]/g,''),c=(await st.all('customers')).find(c=>c.phone===id||c.email===id);
 if(!c||!same(hsh(S(b.password,100),c.salt),c.hash))return[401,{error:'bad'}];return[200,{token:mkTok(c.id),user:pub(c)}]}
if(a==='neworder'){const ps=await st.all('products'),items=[];
 for(const i of b.items||[]){const p=ps.find(x=>x.id==i.id);if(!p)continue;let c=null;
  if(p.colors&&p.colors.length){c=p.colors.find(x=>x.id==i.cid);if(!c)return[400,{}]}
  items.push({pid:p.id,name:p.name,en:p.en||'',size:S(i.size,30),cid:c?c.id:'',cname:c?c.name:'',cen:c?c.en||'':'',hex:c?c.hex:'',q:Math.min(99,Math.max(1,+i.q|0)),price:Math.round(p.price*(1-(p.disc||0)/100)),cost:+p.cost||0})}
 const gov=(await fees(st)).find(g=>g.ar===b.city);
 if(!items.length||!b.name||!b.phone||!b.address||!gov||!PAY.includes(b.pay))return[400,{}];
 for(const i of items){const p=ps.find(x=>x.id==i.pid);if(p&&p.pay&&p.pay.length&&!p.pay.includes(b.pay))return[400,{error:'pay',name:p.name}]}
 const lk=await lack(st,need({items}));if(lk)return[409,lk];
 const u=await cust(st,tok),sub=items.reduce((t,i)=>t+i.price*i.q,0),o={id:Date.now(),date:new Date().toISOString(),status:'جديد',name:S(b.name,100),phone:S(b.phone,30),city:gov.ar,address:S(b.address,300),note:S(b.note,500),pay:b.pay,payref:S(b.payref,30),paid:false,uid:u?u.id:null,items,sub,ship:gov.fee,total:sub+gov.fee};
 await st.set('orders',o);if(u){u.city=gov.ar;u.address=o.address;await st.set('customers',u)}return[200,{id:o.id,total:o.total}]}
if(!ok)return[401,{}];
if(a==='migrate'){const t0=Date.now(),keys=await st.keys('products');let n=0,more=0;
 for(let i=0;i<keys.length&&!more;i+=4){if(Date.now()-t0>8000){more=1;break}
  await Promise.all(keys.slice(i,i+4).map(async id=>{const it=await st.get('products',id);if(it&&hasData(it)){await ext(st,it);await st.set('products',it);n++}}))}
 return[200,{migrated:n,more}]}
if(a==='delcustomer'){await st.del('customers',b.id);return[200,{ok:1}]}
if(a==='setpw'){const c=await st.get('customers',b.id),pw=S(b.password,100);if(!c||pw.length<6)return[400,{error:'invalid'}];c.salt=randomBytes(16).toString('hex');c.hash=hsh(pw,c.salt);await st.set('customers',c);return[200,{ok:1}]}
if(a==='status'){const o=await st.get('orders',b.id);if(!o||!ST.includes(b.status))return[404,{}];const want=HOLD.includes(b.status);
 if(want&&!o.held){const lk=await lack(st,need(o));if(lk)return[409,lk];await adj(st,o,-1);o.held=true}
 else if(!want&&o.held){await adj(st,o,1);o.held=false}
 o.status=b.status;await st.set('orders',o);return[200,{ok:1}]}
if(a==='paid'){const o=await st.get('orders',b.id);if(!o)return[404,{}];o.paid=!!b.paid;await st.set('orders',o);return[200,{ok:1}]}
if(a==='settings'){await st.set('settings',{id:1,fees:b.fees||{}});return[200,{ok:1}]}
if(!K.includes(a))return[400,{}];
if(a==='orders'&&b.op==='del'){const o=await st.get('orders',b.id);if(o&&o.held)await adj(st,o,1)}
if(b.op==='del')await st.del(a,b.id);else await st.set(a,a==='products'?await ext(st,b.item):b.item);
return[200,{ok:1}]}
