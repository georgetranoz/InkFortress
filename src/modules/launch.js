import { store } from '../state/store.js';
const styleUrl = new URL('./experts.css', import.meta.url).href;
if (!document.querySelector('link[data-expert-styles]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = styleUrl; link.dataset.expertStyles = ''; document.head.append(link); }

const TEMPLATE = [
  [-84,'Define reader promise and publicity angles'],[-70,'Prepare author bio, book synopsis and press kit'],[-56,'Complete developmental revisions and continuity review'],[-42,'Arrange copy edit and proofread'],[-35,'Confirm cover, rights and publication metadata'],[-28,'Compile and inspect EPUB, DOCX and PDF editions'],[-21,'Prepare review copies and an author-owned contact list'],[-14,'Prepare sales page, pricing and checkout test'],[-7,'Check delivery files and rehearse the reader purchase journey'],[0,'Review launch readiness and release the book'],[7,'Review reader feedback, delivery issues and campaign results'],[30,'Evaluate sales and plan the next reader campaign'],
];
export function launchTemplate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choose a valid launch date.');
  const start = new Date(`${date}T12:00:00Z`); if(!Number.isFinite(start.getTime()) || start.toISOString().slice(0,10)!==date) throw new Error('Choose a valid launch date.');
  return TEMPLATE.map(([offset,title])=>{const day=new Date(start);day.setUTCDate(day.getUTCDate()+offset);return {title,dueDate:day.toISOString().slice(0,10),status:'todo'};});
}
const csvCell = value => `"${String(value).replace(/^[=+@-]/,'\t$&').replace(/"/g,'""')}"`;
export const launchCSV = tasks => '\uFEFF'+[['Task','Due date','Status'],...tasks.map(t=>[t.title,t.dueDate,t.status])].map(row=>row.map(csvCell).join(',')).join('\r\n');
export function initLaunchModule(rootEl) {
  rootEl.innerHTML=`<section class="launch-workspace"><header><p class="launch-eyebrow">From finished manuscript to readers</p><h2>Launch workbench</h2><p>Plan the work, set dates and track completion alongside your manuscript.</p></header><div class="launch-summary" data-summary role="status"></div><div class="launch-template"><h3>Start with a planning template</h3><p>Twelve dated preparation tasks, from twelve weeks before launch to thirty days after. Adapt this planning template to your book and resources.</p><div class="expert-actions"><label>Target launch date<input type="date" data-date /></label><button class="primary-btn" data-template>Add planning template</button><button class="ghost-btn" data-expert>Ask the launch strategist</button><button class="ghost-btn" data-csv>Export tasks as CSV</button></div></div><form class="launch-add"><label>New task<input data-title required maxlength="300" placeholder="What needs to happen next?" /></label><label>Due date<input type="date" data-due /></label><button class="primary-btn" type="submit">Add task</button></form><div class="expert-actions"><label>Show tasks<select data-filter><option value="all">All tasks</option><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Complete</option></select></label></div><p data-message role="status" aria-live="polite"></p><div class="launch-task-list" data-list></div></section>`;
  const q=s=>rootEl.querySelector(s); let filter='all';
  const message=text=>{q('[data-message]').textContent=text;};
  function render(){
    const tasks=store.state.launchTasks, done=tasks.filter(t=>t.status==='done').length;
    q('[data-summary]').textContent=`${done} of ${tasks.length} tasks complete${tasks.length ? ` · ${Math.round(done/tasks.length*100)}%` : ' · Add your first task or use the planning template'}`;
    q('[data-date]').value=store.state.publication.launchDate || '';
    const list=q('[data-list]');list.replaceChildren();
    const visible=tasks.filter(t=>filter==='all'||t.status===filter).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
    if(!visible.length){const p=document.createElement('p');p.className='launch-empty';p.textContent=tasks.length?'No tasks match this filter.':'Your launch plan starts here. Add an action you can complete.';list.append(p);}
    visible.forEach(task=>{
      const row=document.createElement('div');row.className=`launch-task ${task.status==='done'?'is-done':''}`;
      const title=document.createElement('input');title.value=task.title;title.maxLength=300;title.setAttribute('aria-label','Task title');title.onchange=()=>{if(!title.value.trim()){title.value=task.title;message('Task titles cannot be blank.');return;}store.updateLaunchTask(task.id,{title:title.value.trim()});};
      const due=document.createElement('input');due.type='date';due.value=task.dueDate;due.setAttribute('aria-label',`Due date for ${task.title}`);due.onchange=()=>store.updateLaunchTask(task.id,{dueDate:due.value});
      const status=document.createElement('select');[['todo','To do'],['doing','In progress'],['done','Complete']].forEach(([id,name])=>status.append(new Option(name,id)));status.value=task.status;status.setAttribute('aria-label',`Status for ${task.title}`);status.onchange=()=>store.updateLaunchTask(task.id,{status:status.value});
      const remove=document.createElement('button');remove.className='ghost-btn';remove.textContent='Delete';remove.setAttribute('aria-label',`Delete ${task.title}`);remove.onclick=()=>{if(window.confirm(`Delete “${task.title}”?`))store.deleteLaunchTask(task.id);};
      row.append(title,due,status,remove);list.append(row);
    });
  }
  q('[data-date]').onchange=()=>{store.commit('publication',s=>{s.publication.launchDate=q('[data-date]').value;});};
  q('[data-template]').onclick=()=>{try{const tasks=launchTemplate(q('[data-date]').value);const existing=new Set(store.state.launchTasks.map(t=>`${t.title}|${t.dueDate}`));const added=tasks.filter(t=>!existing.has(`${t.title}|${t.dueDate}`));added.forEach(t=>store.createLaunchTask(t));message(added.length?`Added ${added.length} planning tasks. Adapt them to your book and resources.`:'This template is already present for the chosen date.');}catch(error){message(error.message);}};
  q('.launch-add').onsubmit=event=>{event.preventDefault();const title=q('[data-title]').value.trim();if(!title)return;store.createLaunchTask({title,dueDate:q('[data-due]').value,status:'todo'});q('[data-title]').value='';q('[data-due]').value='';message('Task added.');q('[data-title]').focus();};
  q('[data-filter]').onchange=()=>{filter=q('[data-filter]').value;render();};
  q('[data-expert]').onclick=()=>window.dispatchEvent(new CustomEvent('inkfortress:expert',{detail:{role:'launch',prompt:`Build a practical launch brief for this book. Target launch date: ${store.state.publication.launchDate || 'not set'}. Existing tasks:\n${store.state.launchTasks.slice(0,60).map(t=>`${t.dueDate||'Undated'} | ${t.status} | ${t.title}`).join('\n')}\nExplain dependencies and the next bottleneck. Treat task statuses as author-reported, not externally verified. Do not claim that messages, publication or sales have occurred.`}}));
  q('[data-csv]').onclick=()=>{const blob=new Blob([launchCSV(store.state.launchTasks)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='inkfortress-launch-tasks.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Launch task CSV exported.');};
  store.on('launch',render);store.on('publication',()=>{q('[data-date]').value=store.state.publication.launchDate||'';});store.on('project',()=>{filter='all';q('[data-filter]').value='all';q('[data-title]').value='';q('[data-due]').value='';message('');render();});render();
}
