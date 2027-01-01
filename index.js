import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {fileStore,postgresStore} from './store.mjs';
import {validateUrl,normalizeCode,randomCode,newOwner,readOwner} from './validation.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
function publicLink(link){return {code:link.code,url:link.url,clicks:link.clicks,createdAt:link.createdAt};}
const wrap=handler=>(req,res,next)=>Promise.resolve(handler(req,res,next)).catch(next);

export function createApp({store,codeGenerator=randomCode}={}) {
  const app=express();
  app.disable('x-powered-by');
  app.set('trust proxy',1);
  app.use(express.json({limit:'12kb'}));
  app.use((req,res,next)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    next();
  });
  let storePromise;
  function getStore(){
    if(store)return Promise.resolve(store);
    if(!storePromise){
      storePromise=(async()=>{
        if(process.env.DATABASE_URL)return postgresStore(process.env.DATABASE_URL);
        if(process.env.VERCEL==='1')throw new Error('DATABASE_URL is required for durable hosted storage');
        return fileStore(process.env.DATA_FILE||path.join(root,'data','links.json'));
      })().catch(error=>{storePromise=null;throw error;});
    }
    return storePromise;
  }
  function owner(req,res){
    let id=readOwner(req.headers.cookie);
    if(!id){
      id=newOwner();
      res.cookie('shrinkr_owner',id,{httpOnly:true,sameSite:'lax',secure:req.secure||process.env.VERCEL==='1',maxAge:365*24*60*60*1000,path:'/'});
    }
    return id;
  }
  app.get('/healthz',wrap(async(req,res)=>{
    await getStore();res.json({status:'ok'});
  }));
  app.get('/api/links',wrap(async(req,res)=>{
    const db=await getStore(), ownerId=owner(req,res);
    res.setHeader('Cache-Control','no-store');
    const links=await db.list(ownerId);
    res.json({links:links.map(publicLink)});
  }));
  app.post('/api/links',wrap(async(req,res)=>{
    let url, custom;
    try{url=validateUrl(req.body?.url);custom=normalizeCode(req.body?.customCode);}
    catch(error){return res.status(400).json({error:error.message});}
    const expectedOrigin=req.get('host');
    if(req.headers.origin){
      try{if(new URL(req.headers.origin).host!==expectedOrigin)return res.status(403).json({error:'Please create links from this website.'});}
      catch{return res.status(403).json({error:'Invalid request origin.'});}
    }
    const db=await getStore(), ownerId=owner(req,res);
    for(let attempt=0;attempt<12;attempt++){
      const code=custom||codeGenerator();
      const link={code,url,owner:ownerId,clicks:0,createdAt:new Date().toISOString()};
      const inserted=await db.insert(link);
      if(inserted==='limit')return res.status(429).json({error:'This browser has reached its 100-link limit.'});
      if(inserted)return res.status(201).json({link:publicLink(link)});
      if(custom)return res.status(409).json({error:'That custom code is taken. Try a different one.'});
    }
    return res.status(503).json({error:'Could not generate a unique short code. Please try again.'});
  }));
  // HEAD checks do not increment clicks. A GET counts once, before redirecting.
  app.get('/s/:code',wrap(async(req,res)=>{
    const code=req.params.code.toLowerCase();
    if(!/^[a-z0-9_-]{3,24}$/.test(code))return res.status(404).send('Short link not found. <a href="/">Return to Shrinkr</a>.');
    const db=await getStore(), link=await db.resolve(code,req.method!=='HEAD');
    res.setHeader('Cache-Control','no-store');
    if(!link)return res.status(404).send('Short link not found. <a href="/">Return to Shrinkr</a>.');
    return res.redirect(302,link.url);
  }));
  app.use('/api',(req,res)=>res.status(404).json({error:'API route not found.'}));
  app.use(express.static(path.join(root,'public'),{index:'index.html'}));
  app.get('/',(req,res)=>res.sendFile(path.join(root,'public','index.html')));
  app.use((error,req,res,next)=>{
    if(error?.type==='entity.parse.failed')return res.status(400).json({error:'The request body must be valid JSON.'});
    if(error?.type==='entity.too.large')return res.status(413).json({error:'Request is too large.'});
    console.error('Request failed:',error?.message);
    if(res.headersSent)return next(error);
    return res.status(500).json({error:'The link service is unavailable. Please try again shortly.'});
  });
  return app;
}
const app=createApp();
export default app;
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const port=Number(process.env.PORT||5700);
  app.listen(port,'0.0.0.0',()=>console.log('Shrinkr is running at http://localhost:'+port));
}
