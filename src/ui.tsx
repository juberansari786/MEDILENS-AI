import {useEffect,useRef,useState,type ReactNode} from 'react'
import {useNavigate} from 'react-router-dom'
import {ArrowLeft,ChevronDown,Globe2,Pill, X,ChevronRight,UserRound} from 'lucide-react'
import type {Lang,Medicine,Profile} from './model'
import {useApp,notify} from './store'

export const translate=(lang:Lang)=>(...[en,hi,hinglish]:[string,string,string?])=>lang==='hi'?hi:lang==='hinglish'?hinglish??en:en
export function useT(){return translate(useApp(s=>s.lang))}
export function Language({value,onChange}:{value:Lang;onChange:(l:Lang)=>void}){
 return <label className="language"><Globe2 size={19}/><span>{{en:'English',hi:'हिंदी',hinglish:'Hinglish'}[value]}</span><ChevronDown size={16}/><select aria-label="Language" value={value} onChange={e=>onChange(e.target.value as Lang)}><option value="en">English</option><option value="hi">हिंदी</option><option value="hinglish">Hinglish</option></select></label>
}
export function Brand(){return <div className="brand"><img width="44" height="44" alt="" src="/icons/logo.svg"/>MediLens <span>AI</span></div>}
export function useTime(ms=15000){
 const [n,set]=useState(Date.now)
 useEffect(()=>{const id=setInterval(()=>set(Date.now()),ms);return()=>clearInterval(id)},[ms])
 return n
}
export function Head({title,back,children}:{title:string;back?:string;children?:ReactNode}){
 const nav=useNavigate(),t=useT()
 return <div className="row head">{back&&<button className="icon-btn" aria-label={t('Back','वापस')} onClick={()=>nav(back)}><ArrowLeft/></button>}<h1 className="grow">{title}</h1>{children}</div>
}
export function Avatar({p}:{p:Profile}){
 return p.photo?<img className="avatar" alt="" src={p.photo}/>:<span className="avatar">{p.name.trim().charAt(0)||<UserRound/>}</span>
}
export function Thumb({med}:{med?:Medicine}){
 return med?.photos[0]?.src?<img className="thumb" loading="lazy" src={med.photos[0].src} alt={med.name}/>:<span className="thumb"><Pill size={26}/></span>
}
export function Toggle({label,on,change,disabled}:{label:string;on:boolean;change:(on:boolean)=>void;disabled?:boolean}){
 return <button type="button" role="switch" aria-label={label} aria-checked={on} className="switch" disabled={disabled} onClick={()=>change(!on)}><span/></button>
}
export function Setting({label,children}:{label:string;children:ReactNode}){return <div className="row setting"><span className="grow">{label}</span>{children}</div>}
export function Field({label,children}:{label:string;children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
export function Item({label,icon,action,detail}:{label:string;icon:ReactNode;action:()=>void;detail?:string}){
 return <button type="button" className="item row" onClick={action}>{icon}<span className="grow">{label}{detail&&<small>{detail}</small>}</span><ChevronRight size={19}/></button>
}
export function Sheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),t=useT()
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
 return <dialog aria-label={title} className="sheet" ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="sheet-body stack"><div className="row"><h2 className="grow">{title}</h2><button aria-label={t('Close','बंद करें')} className="icon-btn" onClick={close}><X/></button></div>{children}</div></dialog>
}
export function failure(){notify(translate(useApp.getState().lang)('Could not save. Check the details and try again.','सेव नहीं हुआ। जानकारी जाँचकर फिर प्रयास करें।','Save nahi hua. Dobara koshish karein.'))}
export function displayDate(date:number,tz:string,lang:Lang,short=false){
 return new Intl.DateTimeFormat(lang==='hi'?'hi-IN':'en-IN',{timeZone:tz,day:'numeric',month:short?'short':'long',weekday:short?undefined:'long'}).format(date)
}
export const statuses:Record<string,[string,string,string]>={upcoming:['Upcoming','आने वाली','Aane wali'],due:['Due now','अभी का समय','Abhi'],confirmed:['Taken','ले ली','Le li'],overdue:['Overdue','समय बीता','Samay beet gaya'],unconfirmed:['Unconfirmed','पुष्टि बाकी','Pushti baaki'],missed:['Missed','छूट गई','Chhoot gayi'],disabled:['Disabled','बंद','Band']}

