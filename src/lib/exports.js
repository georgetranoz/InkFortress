/** Portable publication exports. Never embeds author-provided HTML as executable markup. */
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, key) => {
  const named = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  if (key[0] !== '#') return named[key.toLowerCase()] ?? all;
  const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
export function manuscriptText(html, entities = {}) {
  return decode(String(html || '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<span\b([^>]*\bdata-eid\s*=\s*["']([^"']+)["'][^>]*)>([\s\S]*?)<\/span>/gi, (all, attrs, id, label) => entities[decode(id)] ? escapeHTML(entities[decode(id)].name) : label)
    .replace(/<br\s*\/?\s*>/gi,'\n').replace(/<\/?(?:p|div|h[1-6]|li|blockquote)\b[^>]*>/gi,'\n\n').replace(/<[^>]*>/g,''))
    .replace(/\r/g,'').replace(/\u200b/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
/** Whitelisted paragraph/emphasis export: attributes, links and embedded content never survive. */
export function manuscriptRichHTML(html, entities={}) {
  const source=String(html||'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<span\b([^>]*\bdata-eid\s*=\s*["']([^"']+)["'][^>]*)>([\s\S]*?)<\/span>/gi,(all,attrs,id,label)=>entities[decode(id)]?escapeHTML(entities[decode(id)].name):label);
  const paragraphs=[];let line='', active=[], opened=false;
  const close=()=>{if(opened){line+=active.slice().reverse().map(t=>`</${t}>`).join('');opened=false;}};
  const start=()=>{if(!opened){line+=active.map(t=>`<${t}>`).join('');opened=true;}};
  const flush=()=>{close();if(line.replace(/<[^>]+>/g,'').trim())paragraphs.push(`<p>${line}</p>`);line='';};
  for(const token of source.match(/<[^>]*>|[^<]+|</g)||[]){
    if(token.startsWith('<')&&token.endsWith('>')){
      const match=token.match(/^<\s*(\/?)\s*([a-z0-9]+)/i);if(!match)continue;
      const closing=!!match[1],name=match[2].toLowerCase(),style=({b:'strong',strong:'strong',i:'em',em:'em'})[name];
      if(style){close();if(closing){const at=active.lastIndexOf(style);if(at>=0)active.splice(at,1);}else active.push(style);}
      else if(name==='br'){start();line+='<br />';}
      else if(['p','div','h1','h2','h3','h4','h5','h6','li','blockquote'].includes(name))flush();
    }else{start();line+=escapeHTML(decode(token).replace(/\u200b/g,''));}
  }
  flush();return paragraphs.join('\n');
}
export function compileManuscript(state) {
  const scenes = state.scenes || [], chapters = state.chapters || [];
  const groups = chapters.map(ch => ({id:ch.id,title:ch.title || 'Untitled chapter',scenes:scenes.filter(s=>s.chapterId===ch.id)}));
  const ids = new Set(chapters.map(c=>c.id));
  const unassigned = scenes.filter(s=>!ids.has(s.chapterId));
  if(unassigned.length) groups.push({id:'unassigned',title:chapters.length ? 'Unassigned scenes' : 'Manuscript',scenes:unassigned});
  return groups.map(g=>({...g,scenes:g.scenes.map(s=>({...s,text:manuscriptText(s.contentHTML,state.entities),richHTML:manuscriptRichHTML(s.contentHTML,state.entities)}))}));
}
const metadata = state => ({...state.publication,title:state.meta?.title || 'Untitled book',author:state.meta?.author || state.publication?.author || ''});
export function exportTXT(state) {
  const m=metadata(state);
  return [m.title,m.subtitle,m.author,...compileManuscript(state).flatMap(g=>[g.title,...g.scenes.map(s=>s.text)])].filter(Boolean).join('\n\n');
}
export function exportMarkdown(state) {
  const m=metadata(state), literal=s=>String(s||'').replace(/([\\`*_{}\[\]()#+.!<>|~-])/g,'\\$1');
  return [`# ${literal(m.title)}`,m.subtitle && literal(m.subtitle),m.author && `By ${literal(m.author)}`,...compileManuscript(state).flatMap(g=>[`## ${literal(g.title)}`,...g.scenes.map(s=>literal(s.text))])].filter(Boolean).join('\n\n');
}
const sceneHTML = s => s.richHTML ?? s.text.split(/\n\n+/).filter(Boolean).map(p=>`<p>${escapeHTML(p).replace(/\n/g,'<br />')}</p>`).join('\n');
export function exportHTML(state) {
  const m=metadata(state);
  return `<!doctype html><html lang="${escapeHTML(m.language||'en-AU')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHTML(m.title)}</title><style>body{max-width:42rem;margin:4rem auto;padding:0 2rem;font:18px/1.75 Georgia,serif;color:#171717}h1,h2{text-align:center}section{break-before:page;margin-top:4rem}p{white-space:normal}hr{border:0;text-align:center}hr:after{content:'* * *'}@media print{body{margin:0;max-width:none;font-size:12pt}@page{margin:25mm}}</style></head><body><header><h1>${escapeHTML(m.title)}</h1>${m.subtitle?`<h2>${escapeHTML(m.subtitle)}</h2>`:''}<p>${escapeHTML(m.author)}</p><p>${escapeHTML(m.rights||'')}</p></header>${compileManuscript(state).map(g=>`<section><h2>${escapeHTML(g.title)}</h2>${g.scenes.map(sceneHTML).join('<hr />')}</section>`).join('')}</body></html>`;
}
const utf8 = text => new TextEncoder().encode(text);
function crc32(bytes) { let crc=0xffffffff; for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0; }
function zip(entries) {
  const pieces=[], central=[]; let offset=0;
  const header = size => {const data=new Uint8Array(size);return [data,new DataView(data.buffer)];};
  for(const [name,content] of entries) {
    const n=utf8(name), data=typeof content==='string'?utf8(content):content, crc=crc32(data);
    const [h,v]=header(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);
    pieces.push(h,n,data);
    const [c,cv]=header(46);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);central.push(c,n);offset+=h.length+n.length+data.length;
  }
  const centralSize=central.reduce((s,b)=>s+b.length,0),[end,ev]=header(22);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
  const output=new Uint8Array(offset+centralSize+22);let cursor=0;for(const p of [...pieces,...central,end]){output.set(p,cursor);cursor+=p.length;}return output;
}
export function exportEPUB(state) {
  const m=metadata(state), groups=compileManuscript(state),lang=escapeHTML(m.language||'en-AU');
  const xhtml=(title,body)=>`<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"><head><title>${escapeHTML(title)}</title></head><body>${body}</body></html>`;
  const entries=[['mimetype','application/epub+zip'],['META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>']];
  entries.push(['EPUB/title.xhtml',xhtml(m.title,`<h1>${escapeHTML(m.title)}</h1><p>${escapeHTML(m.subtitle||'')}</p><p>${escapeHTML(m.author)}</p><p>${escapeHTML(m.rights||'')}</p>`)]);
  groups.forEach((g,i)=>entries.push([`EPUB/chapter${i}.xhtml`,xhtml(g.title,`<h1>${escapeHTML(g.title)}</h1>${g.scenes.map(sceneHTML).join('<hr />')}`)]));
  entries.push(['EPUB/nav.xhtml',xhtml('Contents',`<nav epub:type="toc" id="toc"><h1>Contents</h1><ol><li><a href="title.xhtml">${escapeHTML(m.title)}</a></li>${groups.map((g,i)=>`<li><a href="chapter${i}.xhtml">${escapeHTML(g.title)}</a></li>`).join('')}</ol></nav>`)]);
  entries.push(['EPUB/package.opf',`<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">${escapeHTML(m.isbn||state.meta?.id||`urn:inkfortress:${m.title}`)}</dc:identifier><dc:title>${escapeHTML(m.title)}</dc:title><dc:language>${lang}</dc:language><dc:creator>${escapeHTML(m.author)}</dc:creator><dc:description>${escapeHTML(m.description||'')}</dc:description><dc:rights>${escapeHTML(m.rights||'')}</dc:rights><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/,'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>${groups.map((g,i)=>`<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine><itemref idref="title"/>${groups.map((g,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`]);
  return zip(entries);
}
export const exportBackup = state => JSON.stringify(state,null,2);
export const publicationReadiness = state => {
  const scenes=compileManuscript(state).flatMap(g=>g.scenes);
  return {scenes:scenes.length,blank:scenes.filter(s=>!s.text).length,unfinished:scenes.filter(s=>s.status!=='final').length,openNotes:scenes.reduce((n,s)=>n+(s.notes||[]).filter(x=>!x.resolved).length,0),words:scenes.reduce((n,s)=>n+(s.text.match(/\S+/g)||[]).length,0),unassigned:(state.scenes||[]).filter(s=>!(state.chapters||[]).some(c=>c.id===s.chapterId)).length};
};
export function downloadFile(content,name,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export const bookFilename = state => (state.meta?.title||'manuscript').replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,100)||'manuscript';

/** Native WordprocessingML package for editor handoff; no HTML masquerading as DOCX. */
export function exportDOCX(state) {
  const m=metadata(state),ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const xml=value=>escapeHTML(String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,''));
  const run=(text,bold=false,italic=false)=>`<w:r>${bold||italic?`<w:rPr>${bold?'<w:b/>':''}${italic?'<w:i/>':''}</w:rPr>`:''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const paragraph=(text,style='Normal')=>`<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${run(text)}</w:p>`;
  function richParagraphs(html){
    let bold=0,italic=0,body='',runs='';
    const flush=()=>{if(runs)body+=`<w:p>${runs}</w:p>`;runs='';};
    for(const token of html.match(/<[^>]*>|[^<]+/g)||[]){
      if(token==='<strong>')bold++;else if(token==='</strong>')bold=Math.max(0,bold-1);
      else if(token==='<em>')italic++;else if(token==='</em>')italic=Math.max(0,italic-1);
      else if(token==='<br />')runs+='<w:r><w:br/></w:r>';
      else if(token==='<p>'||token==='</p>')flush();
      else if(!token.startsWith('<')&&token.trim())runs+=run(decode(token),bold>0,italic>0);
      else if(!token.startsWith('<')&&runs)runs+=run(decode(token),bold>0,italic>0);
    }
    flush();return body;
  }
  let body=paragraph(m.title,'Title');
  if(m.subtitle)body+=paragraph(m.subtitle,'Subtitle');
  if(m.author)body+=paragraph(m.author,'Subtitle');
  if(m.rights)body+=paragraph(m.rights);
  for(const group of compileManuscript(state)){
    body+=paragraph(group.title,'Heading1');
    group.scenes.forEach((scene,index)=>{if(index)body+=paragraph('* * *','SceneBreak');body+=richParagraphs(sceneHTML(scene));});
  }
  const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ['[Content_Types].xml',`${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels',`${declaration}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml',`${declaration}<w:document xmlns:w="${ns}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ['word/_rels/document.xml.rels',`${declaration}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml',`${declaration}<w:styles xmlns:w="${ns}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="24"/><w:lang w:val="${xml(m.language||'en-AU')}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="48"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="28"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="SceneBreak"><w:name w:val="Scene break"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style></w:styles>`],
  ]);
}
