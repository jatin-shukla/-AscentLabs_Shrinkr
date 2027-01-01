import {randomBytes} from 'node:crypto';
export function validateUrl(value) {
  if(typeof value!=='string'||!value.trim()||value.trim().length>2048)throw new Error('Enter a complete URL (up to 2,048 characters).');
  const text=value.trim();
  if(/[\u0000-\u001f\u007f]/.test(text))throw new Error('The URL contains invalid characters.');
  let parsed;
  try { parsed=new URL(text); } catch { throw new Error('Please use a valid URL starting with https:// or http://.'); }
  if(!/^https?:\/\//i.test(text)||!['https:','http:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password){
    throw new Error('Only standard http:// and https:// URLs without login credentials are supported.');
  }
  return parsed.href;
}
export function normalizeCode(value) {
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='string')throw new Error('Enter a short code using letters, numbers, hyphens or underscores.');
  const code=value.trim().toLowerCase();
  if(!code)return null;
  if(!/^[a-z0-9_-]{3,24}$/.test(code))throw new Error('Custom codes need 3–24 letters, numbers, hyphens or underscores.');
  return code;
}
export function randomCode(){return randomBytes(5).toString('base64url').toLowerCase();}
export function newOwner(){return randomBytes(24).toString('hex');}
export function readOwner(cookie='') {
  // An unguessable, browser-specific ID lets each visitor see only their links.
  const match=String(cookie).match(/(?:^|;\s*)shrinkr_owner=([a-f0-9]{48})(?:;|$)/);
  return match?.[1]||null;
}
