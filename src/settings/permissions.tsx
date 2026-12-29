import {useEffect,useRef,useState} from 'react'
import {Bell,Camera,Cloud,Smartphone,Volume2} from 'lucide-react'
import {useApp} from '../store'
import {useT} from '../ui'
import {cameraPermission,notificationPermission,requestNotifications,testNotification,getPush,subscribePush} from '../engine'
import {saveSubscription,removeSubscription,testPush} from '../cloud/push'
import {webCamera} from '../vision/media'
import {installation,promptInstallation} from './install'
import {TestAudio} from './common'
function CameraTest(){
 const t=useT(),video=useRef<HTMLVideoElement>(null)
 const stream=useRef<MediaStream|null>(null),attempt=useRef(0)
 const [state,status]=useState('unknown'),[active,setActive]=useState(false),[error,report]=useState(''),[waiting,wait]=useState(false)
 function stop(){
  attempt.current++
  webCamera.release(stream.current)
  stream.current=null
  if(video.current)video.current.srcObject=null
  setActive(false);wait(false)
 }
 useEffect(()=>{
 const check=()=>void cameraPermission().then(status)
 const hide=()=>{if(document.hidden)stop()}
 check()
 window.addEventListener('focus',check);document.addEventListener('visibilitychange',hide)
 return ()=>{stop();window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',hide)}
 },[])
 async function start(){
 report('');wait(true)
 const token=++attempt.current
 try{
 const camera=await webCamera.open(false)
 if(token!==attempt.current||document.hidden||!video.current){webCamera.release(camera);if(token===attempt.current)stop();return}
 stream.current=camera;video.current.srcObject=camera
 setActive(true);wait(false);status('granted')
 await video.current.play()
 }catch(e){
 if(token!==attempt.current)return
 stop()
 if(e instanceof DOMException&&e.name==='NotAllowedError')status('denied')
 else report(t('Cannot start the camera. Close other camera apps and try again.','कैमरा शुरू नहीं हुआ। दूसरे कैमरा ऐप बंद करके फिर कोशिश करें।','Camera start nahi hua. Doosre camera apps band karke try karein.'))
 }
 }
 return <section className="panel stack">
 <h2 className="row"><Camera/>{t('Camera','कैमरा','Camera')}</h2>
 <p>{t('Use the camera to scan a pack or compare a medicine. This test only previews video.','दवा स्कैन या मिलान करने के लिए कैमरा चाहिए। यह परीक्षण सिर्फ़ वीडियो दिखाता है।','Dawa ki photo lene aur check karne ke liye camera permission chahiye. Is test mein sirf preview dikhega.')}</p>
 <small>{state==='granted'?t('Allowed','अनुमति मिली','Permission mili'):state==='unsupported'?t('Camera unavailable. Open over HTTPS or upload a photo instead.','कैमरा उपलब्ध नहीं। HTTPS पर खोलें या फोटो अपलोड करें।','Camera nahi mila. HTTPS ya upload use karein.'):state==='denied'?t('Blocked. Allow Camera in browser site settings, then try again.','ब्लॉक है। ब्राउज़र की साइट सेटिंग में कैमरा अनुमति दें और फिर प्रयास करें।','Browser ki site settings mein camera allow karein.'):t('Permission not confirmed','अनुमति की पुष्टि बाकी','Permission confirm nahi hai')}</small>
 <video ref={video} muted playsInline hidden={!active} aria-label={t('Camera preview','कैमरा पूर्वावलोकन')} />
 {error&&<p className="error" role="alert">{error}</p>}
 {state!=='unsupported'&&<button className="btn secondary" onClick={active||waiting?stop:start}>{waiting?t('Cancel','रद्द करें','Cancel'):active?t('Stop preview','कैमरा बंद करें','Preview band karein'):t('Test camera','कैमरा जाँचें','Camera check karein')}</button>}
 </section>
}
function Notices(){
 const user=useApp(s=>s.user),online=useApp(s=>s.online),t=useT()
 const [permission,set]=useState(notificationPermission),[subscription,sub]=useState<PushSubscription|null>(null)
 const [error,report]=useState(''),[busy,wait]=useState(false)
 const [ready,worker]=useState(false)
 const key=import.meta.env.VITE_VAPID_PUBLIC_KEY
 const supported=!!navigator.serviceWorker&&typeof PushManager!=='undefined'
 const denied=permission==='denied',allowed=permission==='granted'
 useEffect(()=>{
 const refresh=()=>{
 set(notificationPermission())
 void getPush().then(sub).catch(()=>sub(null))
 if(navigator.serviceWorker)void navigator.serviceWorker.getRegistration().then(x=>worker(!!x?.active)).catch(()=>worker(false))
 }
 refresh()
 window.addEventListener('focus',refresh)
 navigator.serviceWorker?.addEventListener('controllerchange',refresh)
 return()=>{window.removeEventListener('focus',refresh);navigator.serviceWorker?.removeEventListener('controllerchange',refresh)}
 },[])
 async function run(action:()=>Promise<void>,problem:string){
 if(busy)return
 wait(true);report('')
 try{await action()}catch{report(problem)}finally{wait(false)}
 }
 async function enroll(){
 const s=await subscribePush(key)
 try{await saveSubscription(s.toJSON());sub(s)}
 catch(e){if(!subscription)await s.unsubscribe();throw e}
 }
 async function disconnect(){
 if(subscription){
 await removeSubscription(subscription.endpoint)
 await subscription.unsubscribe()
 sub(await getPush())
 }
 }
 const pushError=t('Could not update push messages. Check your account, server and internet, then retry.','पुश अपडेट नहीं हुआ। खाता, सर्वर और नेटवर्क जाँचकर फिर प्रयास करें।','Push update nahi hua. Account aur internet check karein.')
 return <section className="panel stack">
 <h2 className="row"><Bell/>{t('Notifications','सूचनाएँ','Notifications')}</h2>
 <p>{t('Allow alerts for scheduled doses. Push needs an account and internet. Browsers may delay delivery.','दवा के समय के लिए सूचनाएँ चालू करें। पुश के लिए खाता और इंटरनेट चाहिए। सूचना देर से आ सकती है।','Dawa ke samay ki notification allow karein. Push ke liye account aur internet chahiye. Der ho sakti hai.')}</p>
 <small>{allowed?t('Allowed','अनुमति मिली','Permission mili'):denied?t('Blocked. Enable notifications in browser site settings.','ब्लॉक है। साइट सेटिंग में सूचनाएँ चालू करें।','Site settings mein notifications allow karein.'):permission==='unsupported'?t('Notifications unavailable in this browser.','इस ब्राउज़र में सूचनाएँ उपलब्ध नहीं हैं।','Is browser mein notifications nahi hain.'):t('Permission not requested','अनुमति नहीं माँगी गई','Permission baaki hai')}</small>
 {permission==='default'&&<button className="btn" disabled={busy} onClick={()=>void run(async()=>set(await requestNotifications()),t('Check browser notification settings.','ब्राउज़र की सूचना सेटिंग जाँचें।'))}>{t('Allow notifications','सूचनाएँ चालू करें','Notifications allow karein')}</button>}
 {allowed&&ready&&<button className="btn secondary" disabled={busy} onClick={()=>void run(testNotification,t('Notification failed. Check permissions and retry.','सूचना नहीं मिली। अनुमति जाँचें।'))}>{t('Test notification','सूचना जाँचें','Notification test karein')}</button>}
 <h3 className="row"><Cloud/>{t('Background push','बैकग्राउंड पुश','Background push')}</h3>
 <small>{subscription?t('Browser subscribed. Use Test push to check server delivery.','ब्राउज़र जुड़ा है। सर्वर जाँचने के लिए पुश टेस्ट करें।','Browser subscription hai. Test push se server check karein.'):!supported?t('Push unavailable on this browser.','पुश उपलब्ध नहीं।','Push available nahi hai.'):!ready?t('Requires an active service worker. Open the installed production build or reload.','सर्विस वर्कर चाहिए। प्रोडक्शन ऐप खोलें या रीलोड करें।','Production build kholkar reload karein.'):!key?t('Server push is not configured.','सर्वर पर पुश सेटअप नहीं है।','Push setup nahi hai.'):!user?t('Sign in for push reminders.','पुश के लिए साइन इन करें।','Push ke liye sign in karein.'):!allowed?t('Allow notifications first.','पहले सूचनाएँ चालू करें।','Pehle notifications allow karein.'):t('Not subscribed','पुश बंद है','Push band hai')}</small>
 {supported&&ready&&allowed&&user&&key&&<div className="wrap">
 <button className="btn secondary" disabled={busy||!online} onClick={()=>void run(enroll,pushError)}>{subscription?t('Reconnect','फिर जोड़ें','Dobara jodein'):t('Enable push','पुश चालू करें','Push chalu karein')}</button>
 {subscription&&<>
 <button className="btn secondary" disabled={busy||!online} onClick={()=>void run(testPush,t('Test failed. Reconnect push and retry.','परीक्षण नहीं चला। पुश फिर जोड़ें।','Test nahi hua. Push reconnect karein.'))}>{t('Test push','पुश जाँचें','Push test karein')}</button>
 <button className="btn ghost" disabled={busy||!online} onClick={()=>void run(disconnect,pushError)}>{t('Disable push','पुश बंद करें','Push band karein')}</button>
 </>}
 </div>}
 {error&&<p className="error" role="alert">{error}</p>}
 </section>
}
export function Permissions(){
 const online=useApp(s=>s.online),t=useT(),[install,set]=useState(installation)
 const [error,report]=useState('')
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
 useEffect(()=>{
 const refresh=()=>set(installation())
 window.addEventListener('medilens-install-change',refresh)
 return()=>window.removeEventListener('medilens-install-change',refresh)
 },[])
 return <>
 <div className="notice">{online?t('Online','ऑनलाइन'):t('Offline','ऑफ़लाइन')} · {install.installed?t('Installed app','इंस्टॉल किया ऐप','App installed'):t('Browser mode','ब्राउज़र मोड')}</div>
 <CameraTest/>
 <Notices/>
 <section className="panel stack"><h2 className="row"><Volume2/>{t('Sound and voice','ध्वनि और आवाज़','Sound aur voice')}</h2><TestAudio/></section>
 {!install.installed&&<section className="panel stack">
 <h2 className="row"><Smartphone/>{t('Add to home screen','होम स्क्रीन पर जोड़ें','Home screen par jodein')}</h2>
 {install.canPrompt?<button className="btn secondary" onClick={()=>void promptInstallation().catch(()=>report(t('Try the browser install menu.','ब्राउज़र मेन्यू से इंस्टॉल करें।')))}>{t('Install MediLens AI','MediLens AI इंस्टॉल करें')}</button>:<p>{ios?t('In Safari, use Share and select Add to Home Screen.','Safari में शेयर से होम स्क्रीन पर जोड़ें विकल्प चुनें।','Safari mein Share se Add to Home Screen chunein.'):t('Open the browser menu and choose Install app or Add to Home screen if available.','ब्राउज़र मेन्यू में ऐप इंस्टॉल करें या होम स्क्रीन पर जोड़ें चुनें, अगर उपलब्ध हो।','Browser menu mein Install app ya Add to Home Screen chunein, agar mile.')}</p>}
 {error&&<p className="error" role="alert">{error}</p>}
 </section>}
 </>
}
