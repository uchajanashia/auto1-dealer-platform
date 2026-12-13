// No fetch handler. This worker only displays opt-in saved-search notifications.
self.addEventListener("push",event=>{
 let data={};
 try{data=event.data.json();}catch{}
 const locale=["en","ru"].includes(data.locale)?data.locale:"ka";
 const index=Number.isInteger(data.index)&&data.index>=0&&data.index<10?data.index:0;
 const url=(locale==="ka"?"":"/"+locale)+"/saved?match="+index;
 const body={ka:"შენი შენახული ძიების შესაბამისი მანქანები დაემატა. ნახე ახალი შეთავაზებები.",en:"New cars match your saved searches. View the latest listings.",ru:"По сохранённым поискам появились новые автомобили."}[locale];
 event.waitUntil(self.registration.showNotification("AUTO1",{body,icon:"/icon-192.png",data:{url},tag:"auto1-matches"}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const path=event.notification.data?.url;
 const dest=new URL(/^\/(?:(?:en|ru)\/)?saved(?:\?match=[0-9])?$/.test(path)?path:"/saved",self.location.origin);
 event.waitUntil(self.clients.openWindow(dest.href));
});
