// Local client-only storage implementation (no backend needed)
const STORAGE_KEY = 'elite-todo:tasks';

function loadFromStorage(){ try{ return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch(e){ return []; } }
function saveToStorage(tasks){ localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); }
function makeId(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
function validatePayload(payload){ if(!payload || typeof payload.title !== 'string' || !payload.title.trim()) throw new Error('title is required'); }

const API = {
  async getTasks(){ // keep async for parity with previous API
    return loadFromStorage();
  },
  async createTask(payload){ validatePayload(payload); const id = makeId(); const now = new Date().toISOString(); const task = {
    id,
    title: payload.title.trim(),
    notes: payload.notes || '',
    completed: !!payload.completed,
    priority: payload.priority || 'normal',
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    due: payload.due || null,
    createdAt: now,
    updatedAt: now
  };
  const tasks = loadFromStorage(); tasks.unshift(task); saveToStorage(tasks); return task; },
  async updateTask(id, payload){ if(!id) throw new Error('id required'); const tasks = loadFromStorage(); const idx = tasks.findIndex(t=>t.id===id); if(idx===-1) throw new Error('Not found'); const updated = { ...tasks[idx], ...payload, updatedAt: new Date().toISOString() }; tasks[idx] = updated; saveToStorage(tasks); return updated; },
  async deleteTask(id){ if(!id) throw new Error('id required'); const tasks = loadFromStorage(); const idx = tasks.findIndex(t=>t.id===id); if(idx===-1) throw new Error('Not found'); const [removed] = tasks.splice(idx,1); saveToStorage(tasks); return removed; },
  async reorder(order){ if(!Array.isArray(order)) throw new Error('order must be array'); const map = Object.fromEntries(loadFromStorage().map(t=>[t.id,t])); const reordered = order.map(id=>map[id]).filter(Boolean); const missing = loadFromStorage().filter(t=>!order.includes(t.id)); const tasks = [...reordered, ...missing]; saveToStorage(tasks); return tasks; }
};

// State
let tasks = [];
let filteredTasks = [];
let lastDeleted = null;

// Elements
const tasksEl = document.getElementById('tasks');
const taskTpl = document.getElementById('taskTpl');
const addBtn = document.getElementById('addBtn');
const addForm = document.getElementById('addForm');
const taskTitle = document.getElementById('taskTitle');
const taskDue = document.getElementById('taskDue');
const taskPriority = document.getElementById('taskPriority');
const searchEl = document.getElementById('search');
const filterIncomplete = document.getElementById('filterIncomplete');
const filterComplete = document.getElementById('filterComplete');
const filterPriority = document.getElementById('filterPriority');
const sortBy = document.getElementById('sortBy');
const tagsEl = document.getElementById('tags');
const newTaskBtn = document.getElementById('newTaskBtn');
const toastEl = document.getElementById('toast');
const resetBtn = document.getElementById('resetBtn');
const emptyState = document.getElementById('emptyState');

// Init
async function init(){
  attachShortcuts();
  await loadTasks();
  attachControls();
}

function showToast(message, options={undo:null, duration:5000}){
  toastEl.hidden = false;
  toastEl.innerHTML = message + (options.undo ? ` <button id="undoBtn" class="btn">Undo</button>` : '');
  if(options.undo){
    document.getElementById('undoBtn').addEventListener('click', ()=>{ options.undo(); hideToast(); });
  }
  if(window._toastTimer) clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(()=>hideToast(), options.duration);
}
function hideToast(){ toastEl.hidden = true; toastEl.innerHTML=''; if(window._toastTimer) clearTimeout(window._toastTimer); }

async function loadTasks(){
  tasks = await API.getTasks();
  render();
}

function filterAndSort(){
  const q = searchEl.value.trim().toLowerCase();
  filteredTasks = tasks.filter(t => {
    if(!filterComplete.checked && t.completed) return false;
    if(!filterIncomplete.checked && !t.completed) return false;
    if(filterPriority.value !== 'any' && t.priority !== filterPriority.value) return false;
    if(q){
      return t.title.toLowerCase().includes(q) || (t.notes||'').toLowerCase().includes(q) || (t.tags||[]).some(tag=>tag.includes(q));
    }
    return true;
  });
  switch(sortBy.value){
    case 'newest': filteredTasks.sort((a,b)=> new Date(b.createdAt)-new Date(a.createdAt)); break;
    case 'oldest': filteredTasks.sort((a,b)=> new Date(a.createdAt)-new Date(b.createdAt)); break;
    case 'priority': filteredTasks.sort((a,b)=> priorityVal(b.priority)-priorityVal(a.priority)); break;
    case 'due': filteredTasks.sort((a,b)=> (a.due||'9999') > (b.due||'9999') ? 1:-1); break;
  }
}
function priorityVal(p){ return p==='high'?3:p==='normal'?2:1 }

function render(){
  filterAndSort();
  tasksEl.innerHTML='';
  if(filteredTasks.length===0){ emptyState.style.display='block'; } else { emptyState.style.display='none'; }
  const fragment = document.createDocumentFragment();
  filteredTasks.forEach(task=>{
    const node = taskTpl.content.cloneNode(true);
    const li = node.querySelector('li');
    li.dataset.id = task.id;
    const title = li.querySelector('.title');
    const toggle = li.querySelector('.toggle');
    const del = li.querySelector('.delete');
    const edit = li.querySelector('.edit');
    const taglist = li.querySelector('.taglist');
    const dueEl = li.querySelector('.due');

    title.textContent = task.title;
    // show saving/error small note
    if(task._saving){ li.classList.add('saving'); const s = document.createElement('span'); s.className='meta-note saving'; s.textContent = ' Saving…'; title.appendChild(s); }
    else if(task._error){ li.classList.add('error'); const s = document.createElement('span'); s.className='meta-note error'; s.textContent = ' Error: ' + task._error; title.appendChild(s); } else { li.classList.remove('saving'); li.classList.remove('error'); }
    toggle.checked = !!task.completed;
    // completed state
    if(task.completed) li.classList.add('completed'); else li.classList.remove('completed');

    // priority badge
    const priorityCap = (p)=> p ? p.charAt(0).toUpperCase() + p.slice(1) : '';
    const priorityHtml = `<span class="priority-badge ${task.priority}">${priorityCap(task.priority)}</span>`;
    taglist.innerHTML = priorityHtml + (task.tags||[]).map(t=>`<span class="chip">${t}</span>`).join('');

    // due date with overdue indicator
    dueEl.textContent = task.due ? `Due ${task.due}` : '';
    dueEl.classList.toggle('overdue', task.due && (new Date(task.due) < new Date()));

    // Events
    toggle.addEventListener('change', async () => {
      const prev = {...task};
      task.completed = toggle.checked;
      render();
      try{ await API.updateTask(task.id, { completed: task.completed }); }
      catch(e){ Object.assign(task, prev); render(); showToast('Failed to update'); }
    });

    del.addEventListener('click', async ()=>{
      // optimistic delete
      const index = tasks.findIndex(t=>t.id===task.id);
      if(index===-1) return;
      lastDeleted = tasks.splice(index,1)[0];
      render();
      showToast('Task deleted', { undo: async ()=>{ await API.createTask(lastDeleted); await loadTasks(); lastDeleted=null; } });
      try{ await API.deleteTask(task.id); }
      catch(e){ // rollback if failed
        tasks.splice(index,0,lastDeleted); render(); showToast('Delete failed'); lastDeleted=null;
      }
    });

    edit.addEventListener('click', ()=>{
      title.contentEditable = 'true'; title.focus(); placeCaretAtEnd(title);
    });
    title.addEventListener('keydown', async (ev)=>{
      if(ev.key==='Enter'){ ev.preventDefault(); title.blur(); }
      if(ev.key==='Escape'){ ev.preventDefault(); title.textContent = task.title; title.blur(); }
    });
    title.addEventListener('blur', async ()=>{
      if(title.textContent.trim() && title.textContent.trim() !== task.title){
        const old = task.title;
        task.title = title.textContent.trim(); render();
        try{ await API.updateTask(task.id, { title: task.title }); }
        catch(e){ task.title = old; render(); showToast('Update failed'); }
      } else { title.textContent = task.title }
      title.contentEditable = 'false';
    });

    // Drag events
    li.addEventListener('dragstart', (e)=>{ li.classList.add('dragging'); e.dataTransfer.setData('text/plain', task.id); });
    li.addEventListener('dragend', ()=>{ li.classList.remove('dragging'); });
    li.addEventListener('dragover', (e)=>{ e.preventDefault(); const after = getDragAfterElement(tasksEl, e.clientY); const draggedId = document.querySelector('.dragging')?.dataset?.id; if(after==null){ tasksEl.appendChild(document.querySelector('.dragging')); } else { tasksEl.insertBefore(document.querySelector('.dragging'), after); } });

    fragment.appendChild(node);
  });
  tasksEl.appendChild(fragment);
  updateTags();
}

function placeCaretAtEnd(el){ const range = document.createRange(); const sel = window.getSelection(); range.selectNodeContents(el); range.collapse(false); sel.removeAllRanges(); sel.addRange(range); }

function getDragAfterElement(container, y){ const draggableElements = [...container.querySelectorAll('.task:not(.dragging)')]; return draggableElements.reduce((closest, child)=>{
  const box = child.getBoundingClientRect(); const offset = y - box.top - box.height/2; if(offset < 0 && offset > closest.offset) return { offset, element: child }; return closest;
},{ offset: Number.NEGATIVE_INFINITY }).element;
}

function attachControls(){
  addForm.addEventListener('submit', (e)=>{ e.preventDefault(); handleAdd(); });
  searchEl.addEventListener('input', render);
  [filterComplete, filterIncomplete, filterPriority, sortBy].forEach(el=>el.addEventListener('change', render));
  newTaskBtn.addEventListener('click', ()=>{ taskTitle.focus(); });
  resetBtn.addEventListener('click', ()=>{
    if(confirm('Reset all tasks? This will clear your saved tasks in this browser.')){
      localStorage.removeItem(STORAGE_KEY); tasks = []; render(); showToast('All tasks cleared');
    }
  });

  // drop handling to persist order
  tasksEl.addEventListener('drop', async ()=>{
    const order = [...tasksEl.querySelectorAll('.task')].map(li=>li.dataset.id);
    // update local tasks order
    const map = Object.fromEntries(tasks.map(t=>[t.id,t]));
    tasks = order.map(id=>map[id]).filter(Boolean);
    render();
    try{ await API.reorder(order); } catch(e){ showToast('Reorder failed'); await loadTasks(); }
  });
}

async function handleAdd(){
  const title = taskTitle.value.trim();
  if(!title){ showToast('Please enter a title', { duration: 3000 }); taskTitle.focus(); return; }
  const payload = { title, due: taskDue.value || null, priority: taskPriority.value };
  // disable controls while creating
  addBtn.disabled = true; newTaskBtn.disabled = true; taskTitle.disabled = true; addBtn.classList.add('loading');
  // optimistic create with saving flag
  const temp = { id: 'tmp_'+Date.now(), title: payload.title, due: payload.due, priority: payload.priority, createdAt: new Date().toISOString(), completed:false, tags:[], _saving:true };
  tasks.unshift(temp); render();
  try{
    const created = await API.createTask(payload);
    // replace temp with created
    const idx = tasks.findIndex(t=>t.id===temp.id);
    if(idx!==-1) tasks[idx] = created; else tasks.unshift(created);
    render();
    showToast('Task added ✅');
  } catch(e){ // mark error on temp item (do not immediately remove)
    const idx = tasks.findIndex(t=>t.id===temp.id);
    if(idx!==-1){ tasks[idx]._error = e.message || 'Add failed'; delete tasks[idx]._saving; }
    render();
    showToast('Failed to add task: ' + (e.message || ''), { duration: 6000 });
  } finally {
    addBtn.disabled = false; newTaskBtn.disabled = false; taskTitle.disabled = false; addBtn.classList.remove('loading');
    taskTitle.value=''; taskDue.value=''; taskTitle.focus();
  }
} 

function updateTags(){
  const allTags = new Set(); tasks.forEach(t=> (t.tags||[]).forEach(tag=>allTags.add(tag)));
  tagsEl.innerHTML = [...allTags].map(tag=>`<div class="tag">${tag}</div>`).join('');
}

function attachShortcuts(){
  document.addEventListener('keydown', (e)=>{
    if(e.key==='/' && document.activeElement !== searchEl){ e.preventDefault(); searchEl.focus(); }
    if(e.key.toLowerCase()==='n' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA'){ e.preventDefault(); taskTitle.focus(); }
    if(e.key==='?'){ showHelp(); }
  });
}

function showHelp(){ showToast('Shortcuts: N = new task, / = search, Enter = add, Esc = cancel edit', { duration:4000 }); }

// Initial load
init();

// Expose for debugging
window._app = { reload: loadTasks };
