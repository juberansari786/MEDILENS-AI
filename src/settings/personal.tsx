import {useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Check,ImagePlus,Trash2} from 'lucide-react'
import {useProfile,edit,notify} from '../store'
import {avatar} from '../storage'
import {Field,Setting,Toggle,Avatar,Language,failure,useT} from '../ui'
import {timingTime} from '../engine'
import type {Meal,Profile} from '../model'
import {PrefSwitch,usePref} from './common'
export function Relation({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const t=useT()
 const names=['Myself','Mother','Father','Grandmother','Grandfather','Spouse','Other']
 const translations=[t('Myself','मैं','Main'),t('Mother','माँ','Maa'),t('Father','पिता','Papa'),t('Grandmother','दादी या नानी','Dadi ya Nani'),t('Grandfather','दादा या नाना','Dada ya Nana'),t('Spouse','जीवनसाथी','Jeevansathi'),t('Other','अन्य','Doosra')]
 return <Field label={t('Relationship','रिश्ता','Rishta')}><select value={value} onChange={e=>onChange(e.target.value)}>
 {names.map((x,i)=><option key={x} value={x}>{translations[i]}</option>)}
 {!names.includes(value)&&<option value={value}>{value}</option>}
 </select></Field>
}
export function Personal(){
 const {p}=useProfile(),t=useT(),nav=useNavigate()
 const [fields,update]=useState({name:p.name,age:p.age,relation:p.relation,photo:p.photo,format12:p.format12,tz:p.tz,lang:p.lang})
 const [saving,wait]=useState(false)
 const options=Array.from(new Set([p.tz,'Asia/Kolkata','UTC',Intl.DateTimeFormat().resolvedOptions().timeZone,...(Intl.supportedValuesOf?.('timeZone')??[])]))
 async function save(){
 if(!fields.name.trim()||saving)return
 if(p.tz!==fields.tz&&!confirm(t('The new time zone will change upcoming reminders. Save it?','समय क्षेत्र बदलने से आने वाले रिमाइंडर बदलेंगे। सेव करें?','Naya time zone aage ke reminders ko badlega. Save karein?')))return
 wait(true)
 try{
 await edit(q=>({...q,...fields,name:fields.name.trim()}),fields.tz!==p.tz,p.id)
 nav('/profile')
 }catch{failure();wait(false)}
 }
 return <form className="panel stack" onSubmit={e=>{e.preventDefault();void save()}}>
 <div className="row"><Avatar p={{...p,...fields}}/>
 <label className="btn secondary photo-input"><ImagePlus size={20}/>{t('Profile photo','प्रोफ़ाइल फोटो','Profile photo')}
 <input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={async e=>{
 const file=e.target.files?.[0];if(!file)return
 e.target.value='';wait(true)
 try{const photo=await avatar(file);update(x=>({...x,photo}))}catch{notify(t('Choose a JPG, PNG or WebP up to 8 MB.','8 MB तक की JPG, PNG या WebP चुनें।','8 MB tak JPG, PNG ya WebP chunein.'))}finally{wait(false)}
 }}/></label>
 {fields.photo&&<button type="button" className="icon-btn" aria-label={t('Remove photo','फोटो हटाएँ','Photo hatayein')} onClick={()=>update({...fields,photo:undefined})}><Trash2 size={19}/></button>}</div>
 <Field label={t('Full name','पूरा नाम','Poora naam')}><input required maxLength={70} value={fields.name} onChange={e=>update({...fields,name:e.target.value})}/></Field>
 <Relation value={fields.relation} onChange={relation=>update({...fields,relation})}/>
 <Field label={t('Age (optional)','उम्र (वैकल्पिक)','Umar (optional)')}><input type="number" inputMode="numeric" min={0} max={130} value={fields.age??''} onChange={e=>update({...fields,age:e.target.value===''?undefined:+e.target.value})}/></Field>
 <Setting label={t('Language','भाषा','Bhasha')}><Language value={fields.lang} onChange={lang=>update({...fields,lang})}/></Setting>
 <Setting label={t('12-hour clock','12 घंटे की घड़ी','12-hour clock')}><Toggle label={t('12-hour clock','12 घंटे की घड़ी')} on={fields.format12} change={format12=>update({...fields,format12})}/></Setting>
 <Field label={t('Time zone','समय क्षेत्र','Time zone')}><select value={fields.tz} onChange={e=>update({...fields,tz:e.target.value})}>{options.map(x=><option key={x}>{x}</option>)}</select></Field>
 <button className="btn" disabled={saving||!fields.name.trim()}><Check/>{t('Save profile','प्रोफ़ाइल सेव करें','Profile save karein')}</button>
 </form>
}
function proposals(p:Profile,routine:Profile['routine']){
 return p.medicines.filter(x=>x.enabled&&!x.archived).flatMap(m=>m.schedules.flatMap(s=>{
 if(!s.enabled||!s.meal||s.frequency==='sos'||s.frequency==='hours'||routine[s.meal]===p.routine[s.meal])return []
 return [m.name+' · '+timingTime(p,s)+' → '+timingTime({...p,routine},s)]
 }))
}
export function Routine(){
 const {p}=useProfile(),t=useT(),nav=useNavigate()
 const [routine,set]=useState(p.routine),[busy,wait]=useState(false)
 const labels:Record<Meal,string>={wake:t('Wake up','जागना','Uthna'),breakfast:t('Breakfast','नाश्ता','Nashta'),lunch:t('Lunch','दोपहर का भोजन','Lunch'),snack:t('Evening snack','शाम का नाश्ता','Shaam ka nashta'),dinner:t('Dinner','रात का भोजन','Dinner'),sleep:t('Sleep','सोना','Sona')}
 const changed=proposals(p,routine)
 async function save(){
 if(busy||changed.length&&!confirm(t('Apply these new times to future reminders?','आने वाले रिमाइंडर के लिए ये समय लागू करें?','Aage ke reminders ka samay badlein?')))return
 wait(true)
 try{await edit(q=>({...q,routine}),true,p.id);nav('/profile')}catch{failure();wait(false)}
 }
 return <form className="panel stack" onSubmit={e=>{e.preventDefault();void save()}}>
 <p className="muted">{t('Only reminders linked to these routines will move. Fixed times and recorded doses stay unchanged.','सिर्फ़ इनसे जुड़े रिमाइंडर बदलेंगे। तय समय और दर्ज खुराक नहीं बदलेंगी।','Sirf routine se jude reminders badlenge. Fixed times aur records nahi badlenge.')}</p>
 {(Object.keys(labels) as Meal[]).map(k=><Field key={k} label={labels[k]}><input required type="time" value={routine[k]} onChange={e=>set({...routine,[k]:e.target.value})}/></Field>)}
 {changed.length>0&&<div className="notice" aria-live="polite"><strong>{t('Proposed times','प्रस्तावित समय','Naye samay')}</strong>{changed.map((text,i)=><p key={i}>{text}</p>)}</div>}
 <button className="btn" disabled={busy}><Check/>{t('Save routine','दिनचर्या सेव करें','Routine save karein')}</button>
 </form>
}
export function Appearance(){
 const t=useT(),{prefs,update}=usePref()
 return <section className="panel stack">
 <Field label={t('Theme','थीम','Theme')}><select value={prefs.theme} onChange={e=>void update({theme:e.target.value as typeof prefs.theme})}>
 <option value="system">{t('Device settings','डिवाइस के अनुसार','Device setting')}</option>
 <option value="light">{t('Light','हल्की','Light')}</option>
 <option value="dark">{t('Dark','गहरी','Dark')}</option>
 </select></Field>
 <Field label={t('Text size','अक्षरों का आकार','Text size')}><select disabled={prefs.senior} value={prefs.senior?20:prefs.fontSize} onChange={e=>void update({fontSize:+e.target.value})}>
 <option value={16}>{t('Standard','सामान्य','Normal')}</option>
 <option value={18}>{t('Large','बड़ा','Bada')}</option>
 <option value={20}>{t('Extra large','बहुत बड़ा','Bahut bada')}</option>
 </select></Field>
 <PrefSwitch name="senior" label={t('Senior citizen mode','वरिष्ठ नागरिक मोड','Senior citizen mode')}/>
 <small>{t('Larger text, photos and controls with fewer details on Home.','बड़े अक्षर, फोटो और बटन। होम पर कम जानकारी।','Bade akshar, photos aur buttons. Home par kam details.')}</small>
 <PrefSwitch name="reduced" label={t('Reduce motion','कम एनिमेशन','Animation kam karein')}/>
 </section>
}
