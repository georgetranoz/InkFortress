const $=id=>document.getElementById(id);
async function request(path,options={}){const response=await fetch(path,{...options,headers:{'Content-Type':'application/json'},body:options.body?JSON.stringify(options.body):undefined});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error?.message||data.error||'This request could not be completed.');return data;}
function download(url){const parsed=new URL(url,location.origin);if(parsed.origin!==location.origin||!parsed.pathname.startsWith('/api/'))throw new Error('The server returned an invalid download link.');const a=document.createElement('a');a.className='download';a.href=parsed.href;a.textContent='Download your EPUB';$('download').replaceChildren(a);$('status').textContent='Your book is ready. Save a copy to your device.';}
const slug=new URLSearchParams(location.search).get('slug') || (location.pathname.startsWith('/store/')?decodeURIComponent(location.pathname.split('/').filter(Boolean)[1]||''):'');
let product;
try{
 if(!slug)throw new Error('This book address is incomplete.');
 ({product}=await request(`/api/store/${encodeURIComponent(slug)}`));
 if(!product)throw new Error('This book is not available.');
 document.title=`${product.title} · InkFortress`;$('title').textContent=product.title;$('cover').textContent=product.title;$('description').textContent=product.description;
 $('price').textContent=Number(product.price)===0?'Free':new Intl.NumberFormat('en-AU',{style:'currency',currency:product.currency||'AUD'}).format(Number(product.price));$('format').textContent='Digital edition · EPUB · Read in your preferred ebook reader';
 $('buy').hidden=false;$('buy').textContent=Number(product.price)===0?'Get free EPUB':'Buy EPUB';
 if(product.paymentMode==='test')$('status').textContent='This shop is in payment test mode. No real payment will be taken.';
 if(new URLSearchParams(location.search).get('cancelled'))$('status').textContent='Checkout cancelled. You have not completed an order.';
}catch(error){$('title').textContent='Book unavailable';$('description').textContent=error.message;$('buy').hidden=true;}
// Fulfil a paid edition even when its author subsequently pauses the listing.
const sessionId=new URLSearchParams(location.search).get('session_id');
if(sessionId){
 if(!product){$('title').textContent='Your book order';$('description').textContent='Retrieving the edition purchased at checkout.';}
 $('status').textContent='Confirming your payment…';
 try{const claim=await request(`/api/orders/claim?session_id=${encodeURIComponent(sessionId)}`);if(claim.downloadUrl)download(claim.downloadUrl);else $('status').textContent='Your payment is still being confirmed. Refresh this page shortly.';}catch(error){$('status').textContent=error.message;}
}
$('buy').onclick=async()=>{ $('buy').disabled=true;$('status').textContent='Preparing your order…';try{const result=await request(`/api/store/${encodeURIComponent(slug)}/checkout`,{method:'POST',body:{}});if(result.downloadUrl)download(result.downloadUrl);else if(result.url){const target=new URL(result.url);if(target.protocol!=='https:'||target.hostname!=='checkout.stripe.com')throw new Error('The payment provider returned an invalid checkout address.');location.assign(target.href);}else throw new Error('No checkout or download was returned. Please try again.');}catch(error){$('status').textContent=error.message;}finally{$('buy').disabled=false;}};
