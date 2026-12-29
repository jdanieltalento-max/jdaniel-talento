(function(){
const update={"salt":"5zv9a/InNDbORMtwbSTNeA==","iv":"XyIZ0k/mORkUN+GC","data":"32KwCkgdtsRKe16pAHUgE7Z+4J5dt1eOjc5ojdt9/qZoqvLu8lJ8gyaCN7VuSJjQt1zR0n4SichMDRUoU7Mp2rfAapsGfz8ZB6JY5UpqYtS7CeWqVJKBjNZCYmgoek3w+ALoLk+QHpf8WcoL7M6xcjgYMet93Lz6DKQ9DHeW+MktTyPSVcx4vDV2KQ8RPS1QCXuOGzjcV/ay8QBbWOVKMXCYPrSfGVfVpCOjufxyJR51/hk4gtU6B+r0+GeO/0xAKJ/pIcfaxi+jWj8XFmpodAItkxNeNfCqZFZU7HIHtLUnkH6wlymgonyxi4w4xDwgCruoFN1lXLmy85XTzkdWQ7pz0p4B6Pn+Zhzhe5tetHPmMgJ/pmVctCukhFempcS936pr6wztEztJFD0u7FXkmOnYL7F+PzvaD8bq0hZ3Fvt1iRCWBJ0sv+pBLWjAuut6ynbJXQNRInguWtHUdBfGuG2bQ0g7/x/Ts2bJFqq3IlFCMZLcX487XzBtiiwrO3FqkeNsZBDpZYcvBcX0yyUfn7tqJUsGZyV9o+vwsKNxV/Q9XRty8g8YJo/4zEhmW2K0CKgTIOqErjiygsM4lEgFe4XJZBRRYSUrfjIUnI9fkWgZpjCT1ek61VN6uQryJFX8goRfp9ypizdZtpQdE8ynoF30qL3MPCI1jXBYkLuGR45YzO/4OlaxWtr3Fs01TubdseGn//bo4KtdFdDCWwjBBrFO5scmRs28YfalLquvb188dO0firCoKgJ9dJFT2grFp0JJ/pEqeudTCQ8t2boqzeXWI6J0D8GAmZv3ZNPCvmuA6zwZICmt6LqjzcbZu7lqjDdGMImZOJUs01lJLBL/8U+mX/ljVi0d57RzLvW+a/7kpz8dyiBWAQSM9fBVw+vbSErBBPyFN7fuJE+enIM+FCQH79l43v6xFOVM4xV6v32XSyM+6WJTX7VsYlAqAM+BEwQFhK5ISZpaEBPfLWD2u0Nc9CdAE/FQLEsKX631apzdwmur4ISiegVboRXP1dsCl9IYoFWxUQ4AlEK+2ZIXuH+QoVhc08MWm+7EqcAowfwwNlFroc6EvSC/2HNUYUI+89c0y+ZoZ5lj7vXKZ7X3OOGCStB2JoyJQtojtKhzN+YvucQihImn68fnQHetIo1tf+Ya39KcrbrCrbbg9zjdai7RE0ribYfBR93LRw=="};
const previous=loadPublished;
loadPublished=async function(password){
 const published=await previous(password);
 try{
  const key=await derive(password,from64(update.salt));
  const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(update.iv)},key,from64(update.data));
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"));
  const incoming=JSON.parse(await new Response(stream).text()).records.map(normalize);
  const ids=new Set(published.data.map(r=>r.id));
  for(const r of incoming)if(!ids.has(r.id)){published.data.push(r);ids.add(r.id);}
 }catch{syncWarning="No se pudo cargar la actualización reciente.";}
 return published;
};
})();
