import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/lib/exports.js',import.meta.url),'utf8');
const {compileManuscript,exportTXT,exportHTML,exportEPUB,exportDOCX,exportBackup,manuscriptRichHTML,manuscriptText,publicationReadiness}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const state={meta:{title:'<Book & "Title">'},publication:{author:'Author & Co',language:'en-AU'},entities:{one:{name:'Renamed & safe'}},chapters:[{id:'b',title:'Second <chapter>'},{id:'a',title:'First'}],scenes:[{id:'one',chapterId:'a',contentHTML:'<p>Hello <span class="iref" data-eid="one">Old</span>.</p>',status:'final',notes:[]},{id:'two',chapterId:'b',contentHTML:'<p>Earlier text.</p><script>alert(1)</script>',status:'draft',notes:[{resolved:false}]},{id:'three',chapterId:'gone',contentHTML:'<p>Keep orphaned scene.</p>',status:'revised',notes:[]}]};
assert.deepEqual(compileManuscript(state).map(g=>g.id),['b','a','unassigned']);
assert.match(exportTXT(state),/Hello Renamed & safe\./);assert.match(exportTXT(state),/Keep orphaned scene/);assert.doesNotMatch(exportTXT(state),/alert\(1\)/);
assert.deepEqual(JSON.parse(exportBackup(state)),state);
const html=exportHTML(state);assert.match(html,/&lt;Book &amp; &quot;Title&quot;&gt;/);assert.doesNotMatch(html,/<script/i);assert.match(html,/Renamed &amp; safe/);
assert.deepEqual(publicationReadiness(state),{scenes:3,blank:0,unfinished:2,openNotes:1,words:9,unassigned:1});
const rich=manuscriptRichHTML('<p>Hello <b onclick="evil()">bold <i>and italic</i></b> <img src=x onerror=evil()> &lt;safe&gt;</p><div><em>Second</em> line</div>');
assert.match(rich,/<strong>bold <\/strong><strong><em>and italic<\/em><\/strong>/);
assert.match(rich,/<em>Second<\/em> line/);assert.match(rich,/&lt;safe&gt;/);assert.doesNotMatch(rich,/onclick|onerror|<img/);
assert.equal(manuscriptRichHTML('<p><b>One</p><p>Two</b></p>'),'<p><strong>One</strong></p>\n<p><strong>Two</strong></p>');
const zip=exportEPUB(state),view=new DataView(zip.buffer),entries=new Map();let offset=0;
while(view.getUint32(offset,true)===0x04034b50){const size=view.getUint32(offset+18,true),len=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);assert.equal(view.getUint16(offset+8,true),0);const name=new TextDecoder().decode(zip.slice(offset+30,offset+30+len));const start=offset+30+len+extra;entries.set(name,new TextDecoder().decode(zip.slice(start,start+size)));offset=start+size;}
assert.equal([...entries.keys()][0],'mimetype');assert.equal(entries.get('mimetype'),'application/epub+zip');assert.match(entries.get('META-INF/container.xml'),/EPUB\/package.opf/);assert.match(entries.get('EPUB/package.opf'),/version="3.0"/);assert.match(entries.get('EPUB/package.opf'),/properties="nav"/);assert.match(entries.get('EPUB/chapter1.xhtml'),/Renamed &amp; safe/);assert.match(entries.get('EPUB/chapter2.xhtml'),/Keep orphaned scene/);assert.equal(view.getUint32(zip.length-22,true),0x06054b50);assert.equal(view.getUint16(zip.length-12,true),entries.size);
console.log('Publication export assertions passed: ordering, retained scenes, entity names, escaping and EPUB structure.');
const docxState=structuredClone(state);docxState.scenes[0].contentHTML='<p>Hello <b>bold <i>italic</i></b> <span data-eid="one">Old</span>.</p>';
const docx=exportDOCX(docxState),docView=new DataView(docx.buffer),parts=new Map();let pos=0;
while(docView.getUint32(pos,true)===0x04034b50){const size=docView.getUint32(pos+18,true),len=docView.getUint16(pos+26,true),extra=docView.getUint16(pos+28,true),start=pos+30+len+extra;parts.set(new TextDecoder().decode(docx.slice(pos+30,pos+30+len)),new TextDecoder().decode(docx.slice(start,start+size)));pos=start+size;}
assert.ok(parts.has('[Content_Types].xml'));assert.match(parts.get('_rels/.rels'),/Target="word\/document.xml"/);assert.match(parts.get('word/_rels/document.xml.rels'),/Target="styles.xml"/);
const documentXML=parts.get('word/document.xml');assert.match(documentXML,/&lt;Book &amp; &quot;Title&quot;&gt;/);assert.match(documentXML,/Author &amp; Co/);assert.match(documentXML,/Renamed &amp; safe/);assert.match(documentXML,/<w:b\/><w:i\/>/);assert.match(documentXML,/Keep orphaned scene/);assert.ok(documentXML.indexOf('Second &lt;chapter&gt;')<documentXML.indexOf('Hello'));assert.ok(documentXML.indexOf('Hello')<documentXML.indexOf('Keep orphaned scene'));assert.match(parts.get('word/styles.xml'),/<w:pageBreakBefore\/>/);
console.log('DOCX assertions passed: native OPC parts, relationships, escaped metadata, emphasis and chapter/scene order.');

assert.equal(manuscriptText('They were seen.<p>Beyond the gate.</p>'),'They were seen.\n\nBeyond the gate.');
assert.match(exportTXT({...state,meta:{...state.meta,author:'Alex Vale'},publication:{...state.publication,author:''}}),/Alex Vale/);
