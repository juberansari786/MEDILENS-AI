import {useState,lazy,Suspense} from 'react'
import {useNavigate,useParams} from 'react-router-dom'
import {Camera,Check,ImagePlus,Keyboard,ScrollText,Plus} from 'lucide-react'
import {z} from 'zod'
import {Field,Head,Item,useT,failure} from './ui'
import {edit,notify,useProfile} from './store'
import {Schedules,newSchedule} from './Schedules'
import {timingTime} from './engine'
import type {Medicine,Profile} from './model'
const Scanner=lazy(()=>import('./vision').then(m=>({default:m.Scanner})))
type Mode='camera'|'upload'|'prescription'|'manual'|'choose'
const forms=['Tablet','Capsule','Softgel','Syrup','Oral solution','Suspension','Eye drops','Ear drops','Nasal drops','Inhaler','Insulin','Injection','Cream','Ointment','Gel','Powder','Sachet','Patch','Other']
const units=['tablet','capsule','ml','drops','puff','unit','sachet','application']
export function AddOptions({choose}:{choose:(mode:Mode)=>void}){
 const t=useT()
 return <div className="choices">
 <Item icon={<Camera/>} label={t('Scan medicine','दवा स्कैन करें','Dawa scan karein')} action={()=>choose('camera')}/>
 <Item icon={<ImagePlus/>} label={t('Upload a photo','फोटो अपलोड करें','Photo upload karein')} action={()=>choose('upload')}/>
 <Item icon={<ScrollText/>} label={t('Scan prescription','पर्चा स्कैन करें','Parcha scan karein')} action={()=>choose('prescription')}/>
 <Item icon={<Keyboard/>} label={t('Enter manually','खुद जानकारी भरें','Khud details bharein')} action={()=>choose('manual')}/>
 </div>
}
function empty(p:Profile,draft:Partial<Medicine>={}):Medicine{
 return {id:crypto.randomUUID(),name:'',strength:'',form:'',quantity:0,unit:'',instructions:'',photos:[],details:{},enabled:true,schedules:[newSchedule(p)],stock:null,low:5,createdAt:Date.now(),updatedAt:Date.now(),...draft}
}
const basic=z.object({name:z.string().trim().min(1).max(120),strength:z.string().trim().min(1).max(80),form:z.string().trim().min(1),quantity:z.number().positive().max(1e6),unit:z.string().trim().min(1).max(32),stock:z.number().nonnegative().nullable(),low:z.number().nonnegative()})
export default function Editor(){
 const {id,source}=useParams(),{p,can}=useProfile(),nav=useNavigate(),t=useT(),old=p.medicines.find(m=>m.id===id)
 const [mode,choose]=useState<Mode>(id?'manual':source==='prescription'||source==='upload'||source==='camera'||source==='manual'?source:'choose')
 const [list,set]=useState<Medicine[]>(()=>[old??empty(p)]),[i,index]=useState(0),[error,err]=useState(''),[ok,check]=useState(false),[busy,wait]=useState(false)
 const m=list[i]
 function patch(data:Partial<Medicine>){set(list.map((v,j)=>i===j?{...v,...data}:v));check(false);err('')}
 if(!can('medicines')||id&&!old)return <Head title={t('Unavailable','उपलब्ध नहीं')} back="/medicines"/>
 const title=old?t('Edit medicine','दवा बदलें','Dawa edit karein'):t('Add medicine','दवा जोड़ें','Dawa jodein')
 const details=Array.from(new Set([...Object.keys(m.details),'genericName','ingredients','composition','manufacturer','marketingCompany','manufacturingDate','mrp','packSize','storage','warnings','barcode']))
 async function submit(){
 if(!basic.safeParse(m).success||m.schedules.some(s=>!s.start||s.frequency==='weekdays'&&!s.weekdays?.length||s.frequency==='dates'&&(!s.dates?.length||s.dates.some(d=>d<s.start||s.end&&d>s.end))||s.frequency!=='sos'&&!timingTime(p,s)||['hours','days'].includes(s.frequency)&&!s.every))return err(t('Check the medicine details, quantity, timing and dates.','दवा की जानकारी, मात्रा, समय और तारीख जाँचें।'))
 const times=m.schedules.filter(s=>s.enabled&&s.frequency!=='sos').map(s=>timingTime(p,s))
 if(new Set(times).size!==times.length&&!window.confirm(t('Repeated time. Overlapping reminders for this medicine will count as one dose. Continue?','एक समय दो बार है। एक ही खुराक गिनी जाएगी। जारी रखें?')))return
 if(i<list.length-1){index(i+1);check(false);window.scrollTo(0,0);return}
 if(busy)return
 wait(true)
 try{
 const now=Date.now()
 const items=list.map(x=>({...x,name:x.name.trim(),strength:x.strength.trim(),unit:x.unit.trim(),updatedAt:now,createdAt:old?.createdAt??now}))
 await edit(q=>{
 const recent=q.medicines.find(x=>x.id===old?.id)
 if(old&&recent?.updatedAt!==old.updatedAt)throw Error('Conflict')
 return {...q,medicines:old?q.medicines.map(x=>x.id===id?{...items[0],stock:x.stock}:x):[...q.medicines,...items],
 stockEvents:old?q.stockEvents:[...q.stockEvents,...items.filter(x=>x.stock!=null).map(x=>({id:crypto.randomUUID(),medicineId:x.id,at:now,delta:x.stock!,kind:'initial' as const,batch:x.batch}))]}
 },true)
 notify(t('Medicine saved','दवा सेव हुई','Dawa save hui'));nav('/medicines',{replace:true})
 }catch{failure();wait(false)}
 }
 return <div className="stack compact"><Head title={title} back={id?'/medicines/'+id:'/medicines'}/><p className="muted">{p.name} · {p.tz}</p>
 {mode==='choose'?<AddOptions choose={choose}/>:mode!=='manual'?<Suspense fallback={<div className="loading"/>}><Scanner mode={mode} lang={p.lang} photos={m.photos} onClose={()=>choose(old||m.name?'manual':'choose')} onReview={drafts=>{
 if(!drafts.length)return
 if(old||m.name||m.photos.length)patch({...drafts[0],details:{...m.details,...drafts[0].details}})
 else {set(drafts.map(d=>empty(p,d)));index(0)}
 choose('manual');window.scrollTo(0,0)
 }}/></Suspense>:
 <form key={m.id} className="stack" onSubmit={e=>{e.preventDefault();void submit()}}>
 {list.length>1&&<h2>{i+1} / {list.length}</h2>}
 <section className="panel stack">
 <div className="wrap">{m.photos.map(photo=><button title={t('Remove photo','फोटो हटाएँ')} type="button" key={photo.id} onClick={()=>{if(confirm(t('Remove this photo?','फोटो हटाएँ?')))patch({photos:m.photos.filter(x=>x!==photo)})}}><img className="thumb" src={photo.src} alt={photo.kind}/> ×</button>)}
 <button type="button" className="btn ghost" onClick={()=>choose('camera')}><Camera/>{t('Add photos','फोटो जोड़ें','Photo jodein')}</button></div>
 <Field label={t('Medicine name','दवा का नाम','Dawa ka naam')}><input required maxLength={120} value={m.name} onChange={e=>patch({name:e.target.value})}/></Field>
 <Field label={t('Strength on pack','पैक पर लिखी ताकत','Pack ki strength')}><input required maxLength={80} value={m.strength} onChange={e=>patch({strength:e.target.value})}/></Field>
 <Field label={t('Medicine form','दवा का प्रकार','Dawa ka type')}><select required value={m.form} onChange={e=>patch({form:e.target.value})}><option value="">—</option>{Array.from(new Set([...forms,m.form])).filter(Boolean).map(x=><option key={x}>{x}</option>)}</select></Field>
 <div className="pair"><Field label={t('Prescribed quantity','निर्धारित मात्रा','Likhī matra')}><input required type="number" inputMode="decimal" step="any" min="0.000001" value={m.quantity||''} onChange={e=>patch({quantity:+e.target.value})}/></Field>
 <Field label={t('Unit','इकाई','Unit')}><input required maxLength={32} list="units" value={m.unit} readOnly={!!old&&old.stock!=null} onChange={e=>patch({unit:e.target.value})}/><datalist id="units">{units.map(x=><option key={x} value={x}/>)}</datalist></Field></div>
 <Field label={t('Food and other instructions','खाने और दवा के निर्देश','Khaane aur dawa ke instructions')}><textarea maxLength={600} value={m.instructions} onChange={e=>patch({instructions:e.target.value})}/></Field>
 <details open={!!Object.keys(m.details).length}><summary>{t('Label and prescription details','पैक और पर्चे की जानकारी')}</summary><div className="stack">{details.map(k=><Field key={k} label={k.replace(/([A-Z])/g,' $1')}><input value={m.details[k]??''} maxLength={1000} onChange={e=>patch({details:{...m.details,[k]:e.target.value}})}/></Field>)}</div></details>
 </section>
 <Schedules p={p} list={m.schedules} change={schedules=>patch({schedules})}/>
 <section className="panel stack"><h2>{t('Stock and expiry','स्टॉक और एक्सपायरी','Stock aur expiry')}</h2>
 {!old&&<Field label={t('Starting stock (optional)','शुरुआती स्टॉक (वैकल्पिक)')+' · '+m.unit}><input type="number" min="0" step="any" value={m.stock??''} onChange={e=>patch({stock:e.target.value===''?null:+e.target.value})}/></Field>}
 <div className="pair"><Field label={t('Low stock alert','कम स्टॉक चेतावनी')}><input type="number" min="0" required step="any" value={m.low} onChange={e=>patch({low:+e.target.value})}/></Field>
 <Field label={t('Batch number','बैच नंबर')}><input maxLength={80} value={m.batch??''} readOnly={!!old&&old.stock!=null} onChange={e=>patch({batch:e.target.value})}/></Field></div>
 {(['purchased','expiry','refill'] as const).map((key,j)=><Field key={key} label={[t('Purchase date','खरीद की तारीख'),t('Expiry date','एक्सपायरी तारीख'),t('Refill reminder','रीफिल रिमाइंडर')][j]}><input type="date" value={m[key]??''} onChange={e=>patch({[key]:e.target.value||undefined})}/></Field>)}
 </section>
 <label className="row notice"><input type="checkbox" required checked={ok} onChange={e=>check(e.target.checked)}/>{t('I checked the name, strength, form, prescribed quantity, timing and expiry against the original instructions.','मैंने नाम, ताकत, प्रकार, मात्रा, समय और एक्सपायरी मूल निर्देश से जाँच ली है।','Maine naam, strength, form, matra, samay aur expiry check kar li hai.')}</label>
 {error&&<p className="error" role="alert">{error}</p>}
 <button disabled={busy} className="btn">{i<list.length-1?<><Plus/>{t('Review next','अगली दवा जाँचें')}</>:<><Check/>{list.length>1?t('Save all medicines','सभी दवाएँ सेव करें'):t('Save medicine','दवा सेव करें','Dawa save karein')}</>}</button>
 </form>}
 </div>
}
