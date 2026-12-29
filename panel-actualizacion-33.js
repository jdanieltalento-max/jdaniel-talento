(function(){
const update={salt:"5zv9a/InNDbORMtwbSTNeA==",iv:"qGCI4h9n4xroFZjg"};
const previous=loadPublished;
loadPublished=async function(password){
 const published=await previous(password);
 try{
  const key=await derive(password,from64(update.salt));
  const pieces=await Promise.all(Array.from({length:8},(_,i)=>fetch("panel-33-"+i+".txt",{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error("Archivo no disponible");return r.text();})));
  const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(update.iv)},key,from64(pieces.join("").replace(/\s/g,"")));
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"));
  const updates=JSON.parse(await new Response(stream).text()).updates;
  const byId=new Map(published.data.map(r=>[r.id,r]));
  for(const u of updates){const r=byId.get(u.id);if(!r)continue;if(u.unverified){r.cvUnverified=true;r.cvNotice=u.cvNotice;if(r.photo){r.associatedPhoto=r.photo;r.photo="";}r.photoNotice=u.cvNotice;}if(!r.cv&&u.cv){r.cv=u.cv;r.cvNotice=u.cvNotice;r.cvUnverified=!!u.unverified;}if(u.photo)r.photo=u.photo;else if(u.photoNotice)r.photoNotice=u.photoNotice;}
 }catch{syncWarning="No se pudieron cargar los adjuntos recientes.";}
 return published;
};
})();
