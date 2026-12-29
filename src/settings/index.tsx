import {useLocation,useNavigate} from 'react-router-dom'
import {AlarmClock,CalendarClock,HandHeart,Palette,ShieldCheck,SlidersHorizontal,UserRoundPen,UsersRound} from 'lucide-react'
import {useApp,useProfile,edit} from '../store'
import {Avatar,Head,Item,Language,Setting,failure,useT} from '../ui'
import {Permissions} from './permissions'
import {PrefSwitch} from './common'
import {Appearance,Personal,Routine} from './personal'
import {Reminders} from './reminders'
import {Care,Family} from './family'
import {Privacy} from './privacy'
import './settings.css'
export default function Settings(){
 const t=useT(),nav=useNavigate(),loc=useLocation(),user=useApp(s=>s.user)
 const {p,owner,can}=useProfile()
 const pages=[
 ['personal',t('Edit profile','प्रोफ़ाइल बदलें','Profile badlein'),UserRoundPen,Personal,owner],
 ['family',t('Family members','परिवार के सदस्य','Parivaar'),UsersRound,Family,true],
 ['care',t('Caregiver access','देखभाल की अनुमति','Caregiver access'),HandHeart,Care,true],
 ['routine',t('Daily routine','दिनचर्या','Daily routine'),CalendarClock,Routine,owner],
 ['reminders',t('Reminders','रिमाइंडर','Reminders'),AlarmClock,Reminders,can('reminders')],
 ['appearance',t('Appearance','दिखावट','Appearance'),Palette,Appearance,owner],
 ['permissions',t('Permissions and setup','अनुमति और सेटअप','Permission aur setup'),SlidersHorizontal,Permissions,true],
 ['privacy',t('Account and privacy','खाता और गोपनीयता','Account aur privacy'),ShieldCheck,Privacy,true],
 ] as const
 const page=pages.find(([id])=>loc.pathname.split('/')[2]===id)
 const Screen=page?.[3]
 return <div className="settings compact stack" key={p.id}>
 <Head title={page?.[1]??t('Profile','प्रोफ़ाइल','Profile')} back={page?'/profile':undefined}/>
 <section className="settings-profile row">
 <Avatar p={p}/><div className="grow"><strong>{p.name}</strong><small>{!owner?t('Shared with you','आपसे साझा','Shared profile'):user?t('Cloud account','क्लाउड खाता','Cloud account'):t('On this device','इस डिवाइस पर','Is device par')} · {p.tz}</small></div>
 </section>
 {Screen?page?.[4]?<Screen/>:<p className="notice">{t('You do not have permission to edit this setting.','यह सेटिंग बदलने की अनुमति नहीं है।','Is setting ki permission nahi hai.')}</p>:<>
 {owner&&<section className="panel stack">
 <Setting label={t('Language','भाषा','Bhasha')}><Language value={p.lang} onChange={lang=>void edit(q=>({...q,lang}),false,p.id).catch(failure)}/></Setting>
 <PrefSwitch name="senior" label={t('Senior citizen mode','वरिष्ठ नागरिक मोड','Senior citizen mode')}/>
 </section>}
 <section className="choices">{pages.map(([id,title,Icon,,visible])=>visible&&<Item key={id} icon={<Icon/>} label={title} action={()=>nav('/profile/'+id)}/>)}</section>
 </>}
 </div>
}
