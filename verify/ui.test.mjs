import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {api,saveProject,selectProject,getRevision} from '../src/lib/api.js';

const originalFetch=globalThis.fetch;
test('save acknowledgements require the correct book and next revision',async t=>{
  t.after(()=>{globalThis.fetch=originalFetch;});
  selectProject('book-1',4);
  for(const result of [{},{id:'other',revision:5},{id:'book-1',revision:4}]){
    globalThis.fetch=async()=>new Response(JSON.stringify(result));
    await assert.rejects(saveProject({meta:{title:'Preserved draft'}}),/did not confirm/);
    assert.equal(getRevision(),4);
  }
  globalThis.fetch=async()=>new Response(JSON.stringify({id:'book-1',revision:5}));
  await saveProject({});assert.equal(getRevision(),5);
});
test('unreadable successful responses and provider failures cannot become UI success',async t=>{
  t.after(()=>{globalThis.fetch=originalFetch;});
  for(const value of ['<html>Proxy error</html>','null','[]']){
    globalThis.fetch=async()=>new Response(value);await assert.rejects(api('/api/projects'),/response/);
  }
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Session expired'}),{status:401});
  await assert.rejects(api('/api/projects'),error=>error.status===401 && error.message==='Session expired');
  globalThis.fetch=async()=>{throw new TypeError('Offline');};
  await assert.rejects(api('/api/projects'),/connection was interrupted/);
});

async function readerHarness({search='?slug=book',checkout,claims=[]}={}){
  const nodes=new Map();const calls=[];const extras=[];
  const make=()=>({hidden:false,disabled:false,textContent:'',replaceChildren(...children){this.children=children;},after(element){extras.push(element);},remove(){this.removed=true;}});
  const node=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
  const context={URL,URLSearchParams,Intl,console,location:{search,pathname:'/store/book',origin:'https://example.test',assign(url){context.redirect=url;}},document:{getElementById:node,createElement:make},fetch:async(path,options)=>{
    calls.push(path);let value;
    if(path.includes('/claim?'))value=claims.shift()||{};
    else if(path.endsWith('/checkout'))value=checkout;
    else value={product:{title:'Book',description:'A book',price:0,currency:'AUD'}};
    return {ok:!value.error,json:async()=>value};
  }};
  vm.createContext(context);
  await vm.runInContext(`(async()=>{${fs.readFileSync(new URL('../src/storefront.js',import.meta.url),'utf8')}\n})()`,context);
  return {nodes,calls,extras,context};
}
test('paid return preserves pending order and retries fulfilment without another checkout',async()=>{
  const h=await readerHarness({search:'?slug=book&session_id=paid-session',claims:[{}, {downloadUrl:'/api/downloads/grant'}]});
  assert.equal(h.nodes.get('buy').hidden,true);
  assert.match(h.nodes.get('status').textContent,/do not need to buy another copy/);
  await h.extras[0].onclick();
  assert.match(h.nodes.get('status').textContent,/Your book is ready/);
  assert.equal(h.nodes.get('download').children[0].href,'https://example.test/api/downloads/grant');
  assert.equal(h.calls.filter(path=>path.endsWith('/checkout')).length,0);
});
test('failed payment verification offers an explicit retry and preserves the order address',async()=>{
  const h=await readerHarness({search:'?slug=book&session_id=paid-session',claims:[{error:'Payment provider unavailable'}, {downloadUrl:'/api/downloads/retry-grant'}]});
  assert.match(h.nodes.get('status').textContent,/Payment provider unavailable/);
  assert.equal(h.extras[0].hidden,false);
  await h.extras[0].onclick();assert.match(h.nodes.get('status').textContent,/Your book is ready/);
});
test('free delivery succeeds while invalid checkout destinations remain on the shop',async()=>{
  const free=await readerHarness({checkout:{downloadUrl:'/api/downloads/free-grant'}});
  await free.nodes.get('buy').onclick();assert.match(free.nodes.get('status').textContent,/Your book is ready/);
  const bad=await readerHarness({checkout:{url:'https://untrusted.example/checkout'}});
  await bad.nodes.get('buy').onclick();assert.match(bad.nodes.get('status').textContent,/invalid checkout address/);
  assert.equal(bad.context.redirect,undefined);assert.equal(bad.nodes.get('buy').disabled,false);
});
