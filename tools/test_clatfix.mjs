// test_clatfix.mjs: media/clatfix_system.js against the phones'
// own NetworkManager.jsm (BLU, Iris Flip), with a fake network layer underneath.
// The module is KaiOS's code (not committed). To get it:
//   adb pull /system/b2g/omni.ja
//   unzip -p omni.ja modules/NetworkManager.jsm > vendor/<device>/gecko/NetworkManager.jsm
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsmOf = (device) => path.join(root, `vendor/${device}/gecko/NetworkManager.jsm`);
const devices = ['blu-b300v', 'iris-flip'].filter((d) => fs.existsSync(jsmOf(d)));
if (!devices.length) {
  console.log('test_clatfix: skipped (no vendor/<device>/gecko/NetworkManager.jsm)');
  process.exit(0);
}
let src; // the module under test
const ours = fs.readFileSync(path.join(root, 'media/clatfix_system.js'), 'utf8');

const deep=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'x':k in t?t[k]:t[k]=deep(),apply:()=>undefined,set:(t,k,v)=>(t[k]=v,true)});
function make(fix){
 const ifaces=new Set(['rmnet_data1']),log=[];const Ci=new Proxy({},{get:(t,k)=>t[k]??=new Proxy({},{get:(o,p)=>{if(!(p in o))o[p]=Object.keys(o).length+10;return o[p]}})});
 const svc={modifyRoute:async(a,i,ip)=>{log.push(`${ip} via ${i}`);if(!ifaces.has(i))throw 'No such interface: '+i},getNetId:async()=>106,
  startClatd(i,p,cb){ifaces.add('v4-'+i);cb(true,'192.0.0.4')},stopClatd(i,cb){ifaces.delete('v4-'+i);cb(true)},setupPrefix64Discovery(i,e,cb){cb(true)}};
 const XPCOMUtils={defineLazyGetter:(o,n,f)=>Object.defineProperty(o,n,{get:()=>n==='mRil'?null:f(),configurable:true}),defineLazyServiceGetter:(o,n)=>{o[n]=n==='gNetworkService'?svc:deep()}};
 const ctx={console,setTimeout,Cc:deep(),Ci,Cr:{},Cu:deep(),Components:{ID:x=>x,isSuccessCode:()=>true,Exception:Error},dump(){},Services:{prefs:{getBoolPref:()=>false,addObserver(){}},obs:{addObserver(){},notifyObservers(){}}}};
 ctx.ChromeUtils={generateQI:()=>()=>{},import:()=>({XPCOMUtils,Services:ctx.Services,PromiseUtils:{},BinderServices:deep(),libcutils:{property_get:()=>''}})};
 vm.createContext(ctx);vm.runInContext(src+'\n;this.__NM=NetworkManager;this.__NX=Nat464Xlat;',ctx);
 if(fix)fix(ctx.__NM);
 const nm=Object.create(ctx.__NM.prototype);Object.assign(nm,{networkInterfaces:{},networkInterfaceLinks:{},networkNat464Links:{},REGEXP_IPV4:/^\d{1,3}(?:\.\d{1,3}){3}$/,REGEXP_IPV6:/^[\da-fA-F]{4}(?::[\da-fA-F]{4}){7}$/});
 return{nm,ctx,Ci,ifaces,log};
}
const V4='192.0.0.2',GW6='fe80:0000:0000:0000:6855:94db:6dbb:84f0',A6='2607:fb90:62c8:c630:4a29:3e65:44ff:9790';
const MMS=['2607:7700:0:11:0:2:ac9:fd03','10.201.253.3'];
async function run(fix,scenario){
 const S=make(fix),{nm,Ci}=S,N=Ci.nsINetworkInfo,X=Ci.nsINat464XlatInfo;[N.NETWORK_STATE_CONNECTED,N.NETWORK_STATE_DISCONNECTED,N.NETWORK_TYPE_MOBILE,N.NETWORK_TYPE_WIFI,N.NETWORK_TYPE_MOBILE_IMS,X.XLAT_STATE_IDLE,X.XLAT_STATE_DISCOVERING,X.XLAT_STATE_STARTING,X.XLAT_STATE_RUNNING];
 const info=(state,v4)=>({name:'rmnet_data1',type:N.NETWORK_TYPE_MOBILE,state,netId:106,getAddresses(i,p){i.value=v4?[A6,V4]:[A6];p.value=v4?[64,27]:[64];return i.value.length}});
 const tick=()=>new Promise(r=>setTimeout(r,5));const up=N.NETWORK_STATE_CONNECTED,down=N.NETWORK_STATE_DISCONNECTED;let gws=[GW6,'192.0.0.1'];
 if(scenario!=='clean'){
  await nm.updateClat(info(up,false));const l=nm.networkNat464Links.rmnet_data1;l.nat64Prefix='2607:7700:0:11:0:2::/96';
  await nm.updateClat(info(up,false));                        // translator starts
  l.nat64State=X.XLAT_STATE_RUNNING;l.stackedLinkInfo.gateways=['192.0.0.4'];
  if(scenario==='stopped'){await nm.updateClat(info(down,false));} // connection drops, translator stops
  if(scenario==='only clat')gws=[GW6,'192.0.0.4'];
  await tick();
 } else await nm.updateClat(info(up,true));
 let failed=null;try{await nm._setHostRoutes(true,MMS,'rmnet_data1',gws)}catch(e){failed=e}
 return{failed,v4:S.log.find(l=>l.startsWith(MMS[1])).split(' via ')[1]};
}

const fix = (NM) => new Function('ChromeUtils', 'Components', ours)(
  { import: () => ({ NetworkManager: NM }) },
  { utils: { getGlobalForObject: () => ({ dump() {} }) } });
const REAL = 'rmnet_data1';
// scenario: [stock must fail, IPv4 interface with the fix]
const expect = { clean: [false, REAL], stopped: [true, REAL], overlap: [false, REAL], 'only clat': [false, 'v4-' + REAL] };
let bad = 0;
for (const device of devices) {
src = fs.readFileSync(jsmOf(device), 'utf8');
for (const [s, [stockFails, iface]] of Object.entries(expect)) {
  const a = await run(null, s), b = await run(fix, s);
  const ok = !!a.failed === stockFails && !b.failed && b.v4 === iface;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${device}, ${s}: stock ${a.failed || 'OK'}; fixed ${b.failed || 'OK'} via ${b.v4}`);
}
}
// It must never throw, whatever is missing.
for (const args of [[undefined, undefined], [{ import() { throw new Error('x'); } }, {}], [{ import: () => ({}) }, {}],
  [{ import: () => ({ NetworkManager: function () {} }) }, undefined]]) {
  try { new Function('ChromeUtils', 'Components', ours)(...args); } catch (e) { bad++; console.log('FAIL threw', e); }
}
if (bad) process.exit(1);
console.log('test_clatfix: passed');
