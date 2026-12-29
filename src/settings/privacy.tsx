import {useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Cloud,Download,HandHeart,LogOut,Trash2} from 'lucide-react'
import {configured,deleteAccount,signOut} from '../cloud/auth'
import {download} from '../storage'
import {SignIn} from '../Welcome'
import {Item,useT} from '../ui'
import {edit,eraseCache,removeProfile,useApp,useProfile} from '../store'
export function Privacy(){
 const t=useT(),{p,owner}=useProfile(),nav=useNavigate()
 const {user,syncing,online,rows}=useApp()
 const [login,show]=useState(false),[busy,wait]=useState(false),[error,report]=useState('')
 const photos=p.medicines.flatMap(m=>m.photos.map(photo=>({photo,med:m})))
 const pending=rows.some(r=>r.dirty)
 const canDelete=!busy&&!syncing&&(!user||online)
 async function run(action:()=>Promise<void>){
 if(busy)return
 wait(true);report('')
 try{await action()}catch{report(t('Could not finish. Check your connection and access, then try again.','काम पूरा नहीं हुआ। इंटरनेट और अनुमति जाँचकर फिर प्रयास करें।','Internet aur access check karke phir try karein.'))}finally{wait(false)}
 }
 function confirmErase(question:string,action:()=>Promise<void>){
 if(confirm(question))void run(async()=>{await action();nav('/',{replace:true})})
 }
 if(login&&!user)return <div className="panel"><SignIn back={()=>show(false)}/></div>
 return <>
 {error&&<div role="alert" className="error">{error}</div>}
 <section className="panel stack">
 <h2>{t('Account','खाता','Account')}</h2>
 {user?<><p>{user.email??t('Signed in','साइन इन है','Signed in')}</p>
 {pending&&<small>{t('Changes are waiting to sync. Export a copy before signing out to keep them.','सिंक बाकी है। साइन आउट से पहले अपनी कॉपी निर्यात करें।','Sync baaki hai. Sign out se pehle apni copy download karein.')}</small>}
 <button className="btn secondary" disabled={busy||syncing} onClick={()=>confirmErase(pending?t('Sign out and discard all unsynced changes on this device?','साइन आउट करें और इस डिवाइस के असिंक बदलाव हटाएँ?','Sign out karke unsynced changes hatayein?'):t('Sign out and clear this account’s offline data?','साइन आउट करके इस खाते का ऑफलाइन डेटा हटाएँ?','Sign out kar ke is account ka offline data hatayein?'),signOut)}><LogOut/>{t('Sign out','साइन आउट','Sign out')}</button>
 </>:<>
 <p>{t('Records stay in this browser. Anyone with access to it can view them. Signing in opens separate cloud profiles. Local records are never uploaded automatically.','रिकॉर्ड इस ब्राउज़र में रहेंगे। इसे इस्तेमाल करने वाले देख सकते हैं। साइन इन से अलग क्लाउड प्रोफ़ाइल खुलेगी। स्थानीय रिकॉर्ड अपने आप अपलोड नहीं होंगे।','Records isi browser mein rahenge. Device use karne wale dekh sakte hain. Sign in se alag cloud profiles khulengi. Local data khud upload nahi hoga.')}</p>
 {configured?<button className="btn secondary" onClick={()=>show(true)}><Cloud/>{t('Sign in or register','साइन इन या पंजीकरण','Sign in ya register')}</button>:<small>{t('Cloud services are not configured.','क्लाउड सेवाएँ उपलब्ध नहीं हैं।','Cloud setup nahi hai.')}</small>}
 </>}
 {user&&<Item icon={<HandHeart/>} label={t('Manage caregiver access','देखभाल की अनुमति बदलें','Caregiver access badlein')} action={()=>nav('/profile/care')}/>}
 </section>
 {owner&&<>
 <section className="panel stack">
 <h2>{t('Data and photos','डेटा और फोटो','Data aur photos')}</h2>
 <small>{t('Your export includes records and photos from profiles you own. Keep this file private.','फ़ाइल में आपकी अपनी प्रोफ़ाइल के रिकॉर्ड और फोटो हैं। इसे निजी रखें।','Export mein apni profiles ke records aur photos hain. File private rakhein.')}</small>
 <button className="btn secondary" onClick={()=>download('medilens-data.json',{exportedAt:new Date().toISOString(),profiles:rows.filter(r=>r.owner).map(r=>r.profile)})}><Download size={20}/>{t('Export my data','डेटा निर्यात करें','Data export karein')}</button>
 {photos.length?<details><summary>{t('Stored medicine photos','दवा के फोटो','Dawa ki photos')} ({photos.length})</summary>
 {photos.map(({photo,med})=><div key={photo.id+med.id} className="row grant">
 <img alt={photo.kind} className="thumb" src={photo.src} loading="lazy"/><span className="grow">{med.name}</span>
 <button aria-label={t('Remove photo','फोटो हटाएँ','Photo hatayein')+' '+med.name+' '+photo.kind} className="icon-btn danger" disabled={busy} onClick={()=>{
 if(confirm(t('Delete this reference photo? It will no longer be available for comparison.','यह फोटो हटाएँ? मिलान के लिए उपलब्ध नहीं रहेगी।','Yeh photo hatayein? Comparison ke liye nahi rahegi.')))void run(()=>edit(q=>({...q,medicines:q.medicines.map(m=>m.id===med.id?{...m,updatedAt:Date.now(),photos:m.photos.filter(x=>x.id!==photo.id)}:m)}),false,p.id))
 }}><Trash2 size={19}/></button></div>)}
 </details>:<p className="muted">{t('No medicine photos saved.','कोई दवा फोटो सेव नहीं है।','Abhi koi photo save nahi hai.')}</p>}
 </section>
 <section className="panel stack">
 <h2>{t('Delete records','रिकॉर्ड हटाएँ','Records hatayein')}</h2>
 <p>{t('Deleting this profile also removes its medicines, schedules, stock, history, photos and caregiver access. This cannot be undone.','प्रोफ़ाइल के साथ दवाएँ, समय, स्टॉक, रिकॉर्ड, फोटो और देखभाल की अनुमति स्थायी रूप से हट जाएँगे।','Profile ke saath dawa, schedule, stock, history, photo aur caregiver access permanently hat jayenge.')}</p>
 <button className="btn ghost danger" disabled={!canDelete} onClick={()=>confirmErase(t('Permanently delete all records and this profile?','प्रोफ़ाइल और सारे रिकॉर्ड स्थायी रूप से हटाएँ?','Profile aur saare records hamesha ke liye hatayein?')+' '+p.name,()=>removeProfile(p.id))}><Trash2 size={19}/>{t('Delete profile and records','प्रोफ़ाइल और रिकॉर्ड हटाएँ','Profile aur records hatayein')}</button>
 </section>
 </>}
 <section className="panel stack">
 <h2>{t('Device storage','डिवाइस स्टोरेज','Device storage')}</h2>
 {user?<p>{t('Signing out clears account data on this device. Cloud profiles are kept.','साइन आउट पर इस डिवाइस से खाते का डेटा हटेगा। क्लाउड प्रोफ़ाइल रहेगी।','Sign out se account ka device data hatega. Cloud profiles rahengi.')}</p>:<>
 <p>{t('Clearing local data permanently removes every device-only profile from this browser.','स्थानीय डेटा मिटाने से इस ब्राउज़र की सभी स्थानीय प्रोफ़ाइल स्थायी रूप से हट जाएँगी।','Local data hatane se sabhi device-only profiles hamesha ke liye hat jayengi.')}</p>
 <button className="btn ghost danger" disabled={busy} onClick={()=>confirmErase(t('Delete ALL device-only profiles, medicines and records? This cannot be undone.','सभी स्थानीय प्रोफ़ाइल, दवाएँ और रिकॉर्ड स्थायी रूप से मिटाएँ?','Saari local profiles aur records hamesha ke liye hatayein?'),eraseCache)}>{t('Clear all local data','सभी स्थानीय डेटा मिटाएँ','Saara local data hatayein')}</button>
 </>}
 {user&&<button className="btn ghost danger" disabled={!canDelete} onClick={()=>{
 if(confirm(t('Permanently delete your entire cloud account and all profiles you own?','पूरा क्लाउड खाता और अपनी सभी प्रोफ़ाइल स्थायी रूप से मिटाएँ?','Poora cloud account aur apni sabhi profiles permanently hatayein?')))confirmErase(t('This cannot be undone. Delete account?','यह वापस नहीं हो सकता। खाता हटाएँ?','Yeh undo nahi hoga. Account hatayein?'),deleteAccount)
 }}>{t('Delete account','खाता हटाएँ','Account hatayein')}</button>}
 </section>
 </>
}
