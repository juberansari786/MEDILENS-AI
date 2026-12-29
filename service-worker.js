const key='medilens-shell-__REV__'
const shell=/*SHELL*/[]
self.addEventListener('install',event=>event.waitUntil(caches.open(key).then(c=>c.addAll(shell))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('medilens-shell-')&&k!==key)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const {request}=event, u=new URL(request.url)
 if(request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return
 const file=request.mode==='navigate'?'/index.html':u.pathname
 if(shell.includes(file))event.respondWith(caches.open(key).then(async c=>(await c.match(file))||fetch(request)))
})
function safeURL(value){
 try{const u=new URL(value||'/',self.location.origin);if(u.origin===self.location.origin&&/^\/(dose\/[\w-]+|history|medicines|profile)?$/.test(u.pathname))return u.href}catch{}
 return self.location.origin+'/'
}
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let data
 try{data=event.data.json()}catch{return}
 if(!data||!data.title||data.expiresAt&&Date.now()>=Number(data.expiresAt))return
 await self.registration.showNotification(data.title,{body:data.body,tag:data.tag,icon:'/icons/app-192.png',badge:'/icons/badge.png',data:{url:safeURL(data.url)}})
})()))
self.addEventListener('notificationclick',event=>event.waitUntil((async()=>{
 event.notification.close()
 const url=safeURL(event.notification.data?.url)
 for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true})){
 if(new URL(c.url).origin===self.location.origin){await c.focus();c.postMessage({type:'navigate',url});return}
 }
 await self.clients.openWindow(url)
})()))
