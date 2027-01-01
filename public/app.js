'use strict';
const $=id=>document.getElementById(id);
const shortUrl=code=>location.origin+'/s/'+encodeURIComponent(code);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
let toastTimer,requestSerial=0;
function toast(message){$('toast').hidden=false;$('toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2600);}
async function api(path,options={}){
 let response;
 try{response=await fetch(path,{...options,headers:{Accept:'application/json',...(options.headers||{})}});}
 catch{throw new Error('Could not reach the server. Check your connection and try again.');}
 let data;
 try{data=await response.json();}catch{throw new Error('The server returned an unexpected response.');}
 if(!response.ok)throw new Error(data.error||'Something went wrong. Try again.');
 return data;
}
async function copy(value){
 try{
  if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);}
  else{const field=el('textarea');field.value=value;field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();const success=document.execCommand('copy');field.remove();if(!success)throw new Error('Copy unavailable');}
  toast('Short link copied.');
 }catch{toast('Copy unavailable. Select the link and copy it manually.');}
}
function draw(links){
 $('link-count').textContent=links.length.toLocaleString();
 $('click-count').textContent=links.reduce((sum,l)=>sum+l.clicks,0).toLocaleString();
 const winner=links.slice().sort((a,b)=>b.clicks-a.clicks)[0];
 $('top-link').textContent=winner&&winner.clicks>0?'/s/'+winner.code:'—';
 if(!links.length){
  const empty=el('div','empty');empty.append(el('span','empty-icon','s.'),el('strong','','No short links yet'),el('span','','Create your first link above and it will appear here.'));$('link-list').replaceChildren(empty);return;
 }
 const rows=links.map(link=>{
  const row=el('article','link-row'),main=el('div','link-main');
  const anchor=el('a','',shortUrl(link.code));anchor.href=shortUrl(link.code);anchor.target='_blank';anchor.rel='noopener noreferrer';
  main.append(anchor,el('small','',new Date(link.createdAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})));
  const dest=el('div','destination');const text=el('p','',link.url);text.title=link.url;dest.append(el('small','','Destination'),text);
  const clicks=el('div','clicks');clicks.append(el('strong','',link.clicks.toLocaleString()),el('span','','clicks'));
  const button=el('button','row-copy','Copy');button.type='button';button.addEventListener('click',()=>copy(shortUrl(link.code)));
  row.append(main,dest,clicks,button);return row;
 });
 $('link-list').replaceChildren(...rows);
}
async function refresh(){
 const sequence=++requestSerial;$('refresh').disabled=true;$('list-message').textContent='Loading your links…';
 try{const data=await api('/api/links');if(sequence!==requestSerial)return;draw(data.links);$('list-message').textContent='';}
 catch(error){if(sequence===requestSerial)$('list-message').textContent=error.message;}
 finally{if(sequence===requestSerial)$('refresh').disabled=false;}
}
$('link-form').addEventListener('submit',async event=>{
 event.preventDefault();$('create').disabled=true;$('create').textContent='Creating…';$('form-message').textContent='';$('result').hidden=true;
 try{
  const data=await api('/api/links',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:$('long-url').value,customCode:$('custom-code').value})});
  const url=shortUrl(data.link.code);$('new-link').value=url;$('test-link').href=url;$('result').hidden=false;$('link-form').reset();
  await refresh();toast('Your short link is ready.');
 }catch(error){$('form-message').textContent=error.message;}
 finally{$('create').disabled=false;$('create').textContent='Shorten link';}
});
$('copy-result').addEventListener('click',()=>copy($('new-link').value));
$('refresh').addEventListener('click',refresh);
window.addEventListener('focus',()=>refresh());
refresh();
