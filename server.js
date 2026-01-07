const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const cors = require('cors');
const morgan = require('morgan');
const invariant = require('tiny-invariant');

const DB_PATH = path.join(__dirname, 'db.json');
const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));
app.use(express.static(path.join(__dirname, 'public')));

// Simple in-memory write queue to avoid concurrent writes
let writeQueue = Promise.resolve();

async function readDB() {
  try {
    const content = await fs.readFile(DB_PATH, 'utf8');
    return JSON.parse(content);
  } catch (err) {
    if (err.code === 'ENOENT') return { tasks: [] };
    throw err;
  }
}

function writeDBAtomic(data) {
  // queue writes so they run sequentially
  writeQueue = writeQueue.then(async () => {
    const tmp = DB_PATH + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, DB_PATH);
  });
  return writeQueue;
}

function validateTaskPayload(payload) {
  invariant(payload && typeof payload.title === 'string', 'title is required');
}

// GET /api/tasks
app.get('/api/tasks', async (req, res) => {
  const db = await readDB();
  // tasks are returned as an array sorted by position
  res.json(db.tasks || []);
});

// POST /api/tasks
app.post('/api/tasks', async (req, res) => {
  try {
    validateTaskPayload(req.body);
    const db = await readDB();
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    const now = new Date().toISOString();
    const task = {
      id,
      title: req.body.title.trim(),
      notes: req.body.notes || '',
      completed: !!req.body.completed,
      priority: req.body.priority || 'normal', // low, normal, high
      tags: Array.isArray(req.body.tags) ? req.body.tags : [],
      due: req.body.due || null,
      createdAt: now,
      updatedAt: now
    };
    db.tasks = db.tasks || [];
    db.tasks.unshift(task); // new tasks at top
    await writeDBAtomic(db);
    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Invalid payload' });
  }
});

// PUT /api/tasks/:id updates a task
app.put('/api/tasks/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const db = await readDB();
    db.tasks = db.tasks || [];
    const idx = db.tasks.findIndex(t => t.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    const updated = { ...db.tasks[idx], ...req.body, updatedAt: new Date().toISOString() };
    db.tasks[idx] = updated;
    await writeDBAtomic(db);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', async (req, res) => {
  const id = req.params.id;
  const db = await readDB();
  db.tasks = db.tasks || [];
  const idx = db.tasks.findIndex(t => t.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  const [removed] = db.tasks.splice(idx, 1);
  await writeDBAtomic(db);
  res.json(removed);
});

// PATCH /api/tasks/reorder - body: { order: [id1, id2, ...] }
app.patch('/api/tasks/reorder', async (req, res) => {
  try {
    const { order } = req.body;
    invariant(Array.isArray(order), 'order must be an array');
    const db = await readDB();
    const map = Object.fromEntries((db.tasks || []).map(t => [t.id, t]));
    const reordered = order.map(id => map[id]).filter(Boolean);
    // Append any missing tasks at the end
    const missing = (db.tasks || []).filter(t => !map[t.id] || !order.includes(t.id));
    db.tasks = [...reordered, ...missing];
    await writeDBAtomic(db);
    res.json(db.tasks);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Fallback to send index.html for SPA routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
