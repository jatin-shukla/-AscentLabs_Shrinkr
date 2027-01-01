import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileStore} from '../store.mjs';
import {createApp} from '../index.js';
import {validateUrl,normalizeCode} from '../validation.mjs';
async function fixture(fn,codeGenerator){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shrinkr-'));const filename=path.join(dir,'links.json');
 const server=createApp({store:fileStore(filename),codeGenerator}).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const request=async(method,route,body,cookie)=>{
  const response=await fetch(base+route,{method,redirect:'manual',headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  return response;
 };
 try{await fn(request,filename);}finally{await new Promise(resolve=>server.close(resolve));await fs.rm(dir,{recursive:true,force:true});}
}
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0];
test('validates only absolute HTTP(S) URLs and custom codes',()=>{
 assert.equal(validateUrl(' https://example.com/a '),'https://example.com/a');
 for(const value of ['abc','javascript:alert(1)','ftp://example.com/a','https://user:pass@example.com','http://'])assert.throws(()=>validateUrl(value));
 assert.equal(normalizeCode('My-Project'),'my-project');assert.throws(()=>normalizeCode('too long code!'));
});
test('creates a short link, redirects and counts repeated GET requests but not HEAD',async()=>{
 await fixture(async(request)=>{
  const initial=await request('GET','/api/links');const owner=cookie(initial);
  assert.deepEqual((await initial.json()).links,[]);
  const created=await request('POST','/api/links',{url:'https://example.com/read',customCode:'study'},owner);
  assert.equal(created.status,201);assert.equal((await created.json()).link.code,'study');
  for(let i=0;i<2;i++){const response=await request('GET','/s/study');assert.equal(response.status,302);assert.equal(response.headers.get('location'),'https://example.com/read');}
  assert.equal((await request('HEAD','/s/study')).status,302);
  const listed=await request('GET','/api/links',undefined,owner);assert.equal((await listed.json()).links[0].clicks,2);
  const other=await request('GET','/api/links');assert.deepEqual((await other.json()).links,[]);
 });
});
test('rejects invalid URL, malformed alias and duplicate custom code',async()=>{
 await fixture(async(request)=>{
  assert.equal((await request('POST','/api/links',{url:'not a url'})).status,400);
  assert.equal((await request('POST','/api/links',{url:'https://example.org',customCode:'a'})).status,400);
  assert.equal((await request('POST','/api/links',{url:'https://example.org',customCode:'taken'})).status,201);
  assert.equal((await request('POST','/api/links',{url:'https://example.com',customCode:'TAKEN'})).status,409);
 });
});
test('random code collisions retry rather than overwrite existing mapping',async()=>{
 const codes=['same','same','unique'];
 await fixture(async(request)=>{
  const a=await request('POST','/api/links',{url:'https://example.com/first'});
  assert.equal((await a.json()).link.code,'same');
  const b=await request('POST','/api/links',{url:'https://example.com/second'});
  assert.equal((await b.json()).link.code,'unique');
  assert.equal((await request('GET','/s/same')).headers.get('location'),'https://example.com/first');
 },()=>codes.shift());
});
test('file-backed mappings and counts survive creating a new store',async()=>{
 await fixture(async(request,filename)=>{
  const first=await request('GET','/api/links');const owner=cookie(first);
  const saved=await request('POST','/api/links',{url:'https://example.com/persist',customCode:'persist'},owner);assert.equal(saved.status,201);
  await request('GET','/s/persist');
  const restored=fileStore(filename);
  const link=await restored.resolve('persist',false);assert.equal(link.url,'https://example.com/persist');assert.equal(link.clicks,1);
  assert.equal((await request('GET','/s/unknown')).status,404);
 });
});
