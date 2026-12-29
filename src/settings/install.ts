interface InstallPrompt extends Event {
  prompt:()=>Promise<void>
  userChoice:Promise<{outcome:'accepted'|'dismissed'}>
}
let promptEvent:InstallPrompt|undefined
let installed=false
const standalone=window.matchMedia?.('(display-mode: standalone)')
function changed(){window.dispatchEvent(new Event('medilens-install-change'))}
window.addEventListener('beforeinstallprompt',e=>{
  promptEvent=e as InstallPrompt
  changed()
})
window.addEventListener('appinstalled',()=>{
  installed=true
  promptEvent=undefined
  changed()
})
standalone?.addEventListener?.('change',changed)
export const installation=()=>({
 installed:installed||!!standalone?.matches||!!(navigator as Navigator & {standalone?:boolean}).standalone,
 canPrompt:!!promptEvent,
})
export async function promptInstallation(){
 const event=promptEvent
 if(!event)return
 promptEvent=undefined
 changed()
 await event.prompt()
 return (await event.userChoice).outcome
}
