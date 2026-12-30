import {scryptSync,randomBytes,createHmac,timingSafeEqual,createHash} from 'node:crypto';
// منطق مشترك بين Vercel (Upstash) والسيرفر المحلي. st = { all, get, set, del }
export const GOVS=[['القاهرة','Cairo',60],['الجيزة','Giza',60],['الإسكندرية','Alexandria',70],['القليوبية','Qalyubia',65],['الشرقية','Sharqia',70],['الدقهلية','Dakahlia',70],['الغربية','Gharbia',70],['المنوفية','Monufia',70],['البحيرة','Beheira',75],['كفر الشيخ','Kafr El-Sheikh',75],['دمياط','Damietta',75],['بورسعيد','Port Said',75],['الإسماعيلية','Ismailia',75],['السويس','Suez',75],['الفيوم','Fayoum',80],['بني سويف','Beni Suef',80],['المنيا','Minya',85],['أسيوط','Assiut',90],['سوهاج','Sohag',95],['قنا','Qena',100],['الأقصر','Luxor',100],['أسوان','Aswan',110],['البحر الأحمر','Red Sea',120],['مطروح','Matrouh',120],['شمال سيناء','North Sinai',130],['جنوب سيناء','South Sinai',130],['الوادي الجديد','New Valley',130]];
const K=['cats','products','orders','coupons'],HOLD=['تم التأكيد','تم الشحن','تم التسليم'],ST=['جديد',...HOLD,'ملغي'],PAY=['cod','card','vf'];
const S=(v,n=200)=>String(v==null?'':v).slice(0,n);
// التوكن مايتوقّعش بكلمة سر الأدمن مباشرة (كان ممكن حد يخمّنها أوفلاين من توكن عميل)، بنشتق منها مفتاح تاني
let _sec;const SEC=()=>process.env.SESSION_SECRET||(_sec??=process.env.ADMIN_PASSWORD?scryptSync(process.env.ADMIN_PASSWORD,'shams-session-v1',32).toString('hex'):process.env.VERCEL?null:'dev-secret');
const dig=s=>s.replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776);
const tel=v=>dig(S(v,30)).replace(/[\s\-()]/g,''),TEL=/^\+?\d{8,15}$/;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const sizes=p=>String(p.sizes||'').split(/[,،]/).map(x=>x.trim()).filter(Boolean);
export const safeEq=(a,b)=>timingSafeEqual(createHash('sha256').update(String(a)).digest(),createHash('sha256').update(String(b)).digest());
// حد لعدد المحاولات (لو العدّاد نفسه وقع، منوقفش البيع)
const over=async(st,k,max,ttl)=>{try{return await st.hit('rl:'+k,ttl)>max}catch(e){return false}};
const today=()=>new Date(Date.now()+2*36e5).toISOString().slice(0,10);
const coupon=async(st,code)=>{const k=dig(S(code,30)).trim().toUpperCase();if(!k)return null;const c=(await st.all('coupons')).find(c=>c.code===k);return c&&c.on!==false&&(!c.exp||c.exp>=today())?c:null};
const cleanCoupon=i=>({id:+i.id||Date.now(),code:dig(S(i.code,30)).trim().toUpperCase().replace(/\s+/g,''),pct:Math.min(90,Math.max(1,Math.round(+i.pct)||0)),min:Math.max(0,+i.min||0),exp:/^\d{4}-\d\d-\d\d$/.test(i.exp||'')?i.exp:'',on:i.on!==false});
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
// الديبوزيت المطلوب للقطعة (مايزيدش عن سعرها بعد الخصم)
const depOf=(p,price)=>Math.min(price,Math.max(0,Math.round(+p.dep)||0));
const need=o=>{const m={};for(const i of o.items)m[key(i)]=(m[key(i)]||0)+i.q;return m};
const avail=(p,cid)=>{if(p.colors&&p.colors.length){const c=p.colors.find(c=>c.id==cid);return c?c.stock:0}return p.stock==null?Infinity:p.stock};
async function lack(st,m){for(const[k,q]of Object.entries(m)){const[pid,cid]=k.split('|'),p=await st.get('products',pid);if(p&&avail(p,cid)<q)return{error:'stock',name:p.name,left:avail(p,cid)}}return null}
async function adj(st,o,sg){for(const[k,q]of Object.entries(need(o))){const[pid,cid]=k.split('|'),p=await st.get('products',pid);if(!p)continue;
if(p.colors&&p.colors.length){const c=p.colors.find(c=>c.id==cid);if(!c)continue;c.stock=Math.max(0,c.stock+sg*q)}else if(p.stock!=null)p.stock=Math.max(0,p.stock+sg*q);else continue;
await st.set('products',p)}}
const conf=async st=>{const s=(await st.get('settings',1))||{},f=s.fees||{};return{govs:GOVS.map(([ar,en,d])=>({ar,en,fee:f[ar]!=null&&f[ar]!==''?Math.max(0,+f[ar]||0):d})),free:Math.max(0,+s.free||0)}};
export async function handle(st,method,a,b,ok,tok,ip='',host=''){
if(method==='GET'){
 if(a==='img'){const id=String(b.id||'');if(!/^[a-f0-9]{24}$/.test(id))return[400,{}];const v=await st.getImg(id),m=v&&DU.exec(v);return m?[200,{__img:1,type:m[1],data:m[2]}]:[404,{}]}
 // كل بيانات المتجر في طلب واحد، وبيتخزن على شبكة Vercel ثواني قليلة (من غير التكلفة)
 if(a==='shop'){const[cats,ps,c]=await Promise.all([st.all('cats'),st.all('products'),conf(st)]);return[200,{cats,products:ps.map(({cost,...p})=>p),...c},{'Cache-Control':'public, max-age=0, s-maxage=20, stale-while-revalidate=120'}]}
 // صفحة صغيرة عشان لينك المنتج يظهر بصورته واسمه وسعره على واتساب وفيسبوك
 if(a==='share'){const id=String(b.id||''),p=/^\d{1,16}$/.test(id)?await st.get('products',id):null,to=p?'/#/p/'+id:'/',im=p&&typeof p.img==='string'?(p.img[0]==='/'?'https://'+host+p.img:/^https?:/.test(p.img)?p.img:''):'',ti=p?p.name+' | Shams':'Shams | شمس',ds=p?Math.round(p.price*(1-(p.disc||0)/100))+' ج.م':'';
  return[200,{__html:`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${esc(ti)}</title><meta property="og:type" content="product"><meta property="og:site_name" content="Shams"><meta property="og:title" content="${esc(ti)}"><meta property="og:description" content="${esc(ds)}">${im?`<meta property="og:image" content="${esc(im)}">`:''}<meta name="twitter:card" content="summary_large_image"><script>location.replace(${JSON.stringify(to)})</script><a href="${to}">${esc(ti)}</a></html>`},{'Cache-Control':'public, max-age=0, s-maxage=60'}]}
 if(a==='me'||a==='myorders'){if(!SEC())return[503,{}];const u=await cust(st,tok);if(!u)return[401,{}];
  if(a==='me')return[200,pub(u)];
  return[200,(await st.all('orders')).filter(o=>o.uid==u.id).map(({items,...o})=>({...o,items:items.map(({cost,...i})=>i)}))]}
 if(a==='customers'){if(!ok)return[401,{}];return[200,(await st.all('customers')).map(({salt,hash,...c})=>c)]}
 if(a==='settings')return[200,await conf(st)];
 if(!K.includes(a))return[400,{}];if((a==='orders'||a==='coupons')&&!ok)return[401,{}];
 const l=await st.all(a);return[200,a==='products'&&!ok?l.map(({cost,...p})=>p):l]}
if(a==='register'||a==='login'){if(!SEC())return[503,{}];
 if(a==='register'){const name=S(b.name,100).trim(),phone=tel(b.phone),email=S(b.email,100).trim().toLowerCase(),pw=S(b.password,100);
  if(await over(st,'reg:'+ip,30,3600))return[429,{error:'slow'}];
  if(!name||!TEL.test(phone)||pw.length<6||(email&&!/^\S+@\S+\.\S+$/.test(email)))return[400,{error:'invalid'}];
  if((await st.all('customers')).some(c=>c.phone===phone||(email&&c.email===email)))return[409,{error:'exists'}];
  const salt=randomBytes(16).toString('hex'),c={id:Date.now(),name,phone,email,salt,hash:hsh(pw,salt),date:new Date().toISOString(),city:'',address:''};
  await st.set('customers',c);return[200,{token:mkTok(c.id),user:pub(c)}]}
 const em=S(b.id,100).trim().toLowerCase(),id=tel(em);if(await over(st,'log:'+ip+':'+em,10,600))return[429,{error:'slow'}];
 const c=(await st.all('customers')).find(c=>c.phone===id||(c.email&&c.email===em));
 if(!c||!same(hsh(S(b.password,100),c.salt),c.hash))return[401,{error:'bad'}];return[200,{token:mkTok(c.id),user:pub(c)}]}
// متابعة الطلب للضيفة: لازم رقم الطلب ونفس الموبايل
if(a==='track'){if(await over(st,'trk:'+ip,40,600))return[429,{error:'slow'}];
 const id=dig(S(b.id,20)).replace(/\D/g,''),ph=tel(b.phone).slice(-10),o=id&&ph.length===10?await st.get('orders',id):null;
 if(!o||tel(o.phone).slice(-10)!==ph)return[404,{}];
 return[200,{id:o.id,date:o.date,status:o.status,total:o.total,paid:!!o.paid,dep:o.dep||0,depGot:o.depGot||0,items:o.items.map(({name,en,size,cname,cen,q})=>({name,en,size,cname,cen,q}))}]}
if(a==='coupon'){if(await over(st,'cpn:'+ip,40,600))return[429,{error:'slow'}];const c=await coupon(st,b.code);return c?[200,{code:c.code,pct:c.pct,min:c.min}]:[404,{error:'coupon'}]}
if(a==='neworder'){if(await over(st,'ord:'+ip,30,600))return[429,{error:'slow'}];const ps=await st.all('products'),items=[];
 for(const i of b.items||[]){const p=ps.find(x=>x.id==i.id);if(!p)continue;let c=null;
  if(p.colors&&p.colors.length){c=p.colors.find(x=>x.id==i.cid);if(!c)return[400,{}]}
  const z=sizes(p);if(z.length&&!z.includes(String(i.size)))return[400,{error:'size',name:p.name}];
  items.push({pid:p.id,name:p.name,en:p.en||'',size:S(i.size,30),cid:c?c.id:'',cname:c?c.name:'',cen:c?c.en||'':'',hex:c?c.hex:'',q:Math.min(99,Math.max(1,+i.q|0)),price:Math.round(p.price*(1-(p.disc||0)/100)),cost:+p.cost||0});const it=items[items.length-1];it.dep=depOf(p,it.price)}
 const cf=await conf(st),gov=cf.govs.find(g=>g.ar===b.city),phone=tel(b.phone);
 if(!items.length||!b.name||!b.phone||!b.address||!gov||!PAY.includes(b.pay))return[400,{}];if(!TEL.test(phone))return[400,{error:'phone'}];
 for(const i of items){const p=ps.find(x=>x.id==i.pid);if(p&&p.pay&&p.pay.length&&!p.pay.includes(b.pay))return[400,{error:'pay',name:p.name}]}
 const lk=await lack(st,need({items}));if(lk)return[409,lk];
 const u=await cust(st,tok),sub=items.reduce((t,i)=>t+i.price*i.q,0),cp=b.coupon?await coupon(st,b.coupon):null;
 if(b.coupon&&(!cp||sub<cp.min))return[400,{error:'coupon'}];
 const dc=cp?Math.round(sub*cp.pct/100):0,ship=cf.free&&sub-dc>=cf.free?0:gov.fee,total=sub-dc+ship;
 // لو السعر أو الشحن اتغير والعميلة فاتحة الصفحة، منسجلش طلب بإجمالي غير اللي شافته
 const dep=Math.min(total,items.reduce((t,i)=>t+i.dep*i.q,0));
 if((b.exp!=null&&+b.exp!==total)||(b.expdep!=null&&+b.expdep!==dep))return[409,{error:'price'}];
 const o={id:Date.now(),date:new Date().toISOString(),status:'جديد',name:S(b.name,100),phone,city:gov.ar,address:S(b.address,300),note:S(b.note,500),pay:b.pay,payref:S(b.payref,30),paid:false,uid:u?u.id:null,items,sub,coupon:cp?cp.code:'',dc,ship,total,dep,depGot:0};
 await st.set('orders',o);if(u){u.city=gov.ar;u.address=o.address;await st.set('customers',u)}return[200,{id:o.id,total:o.total,dep}]}
if(!ok)return[401,{}];
if(a==='migrate'){const t0=Date.now(),keys=await st.keys('products');let n=0,more=0;
 for(let i=0;i<keys.length&&!more;i+=4){if(Date.now()-t0>8000){more=1;break}
  await Promise.all(keys.slice(i,i+4).map(async id=>{const it=await st.get('products',id);if(it&&hasData(it)){await ext(st,it);await st.set('products',it);n++}}))}
 return[200,{migrated:n,more}]}
if(a==='delcustomer'){await st.del('customers',b.id);return[200,{ok:1}]}
if(a==='setpw'){const c=await st.get('customers',b.id),pw=S(b.password,100);if(!c||pw.length<6)return[400,{error:'invalid'}];c.salt=randomBytes(16).toString('hex');c.hash=hsh(pw,c.salt);await st.set('customers',c);return[200,{ok:1}]}
if(a==='status'){const o=await st.get('orders',b.id);if(!o||!ST.includes(b.status))return[404,{}];const want=HOLD.includes(b.status);
 // المنتج اللي محتاج ديبوزيت مايتشحنش قبل ما الديبوزيت يوصل
 if(HOLD.indexOf(b.status)>0&&o.dep&&!o.paid&&(o.depGot||0)<o.dep)return[409,{error:'deposit',dep:o.dep,got:o.depGot||0}];
 if(want&&!o.held){const lk=await lack(st,need(o));if(lk)return[409,lk];await adj(st,o,-1);o.held=true}
 else if(!want&&o.held){await adj(st,o,1);o.held=false}
 o.status=b.status;await st.set('orders',o);return[200,{ok:1}]}
if(a==='paid'){const o=await st.get('orders',b.id);if(!o)return[404,{}];o.paid=!!b.paid;await st.set('orders',o);return[200,{ok:1}]}
if(a==='deposit'){const o=await st.get('orders',b.id);if(!o)return[404,{}];o.depGot=Math.min(o.total,Math.max(0,Math.round(+b.got)||0));await st.set('orders',o);return[200,{ok:1}]}
if(a==='settings'){await st.set('settings',{id:1,fees:b.fees||{},free:Math.max(0,+b.free||0)});return[200,{ok:1}]}
if(!K.includes(a))return[400,{}];
if(a==='orders'&&b.op==='del'){const o=await st.get('orders',b.id);if(o&&o.held)await adj(st,o,1)}
if(b.op==='del')await st.del(a,b.id);else if(a==='coupons'){const c=cleanCoupon(b.item||{});if(!c.code||(await st.all('coupons')).some(x=>x.code===c.code&&x.id!=c.id))return[400,{error:'invalid'}];await st.set(a,c)}
else await st.set(a,a==='products'?await ext(st,b.item):b.item);
return[200,{ok:1}]}
