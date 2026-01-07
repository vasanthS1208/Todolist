# Elite Todo (Dark Theme)

Vanilla HTML/CSS/JS Todo app — client-only (no backend). Tasks are stored in `localStorage` so you can add, edit, delete and reorder items without a server.

Features
- Elite dark-themed, responsive UI with animations
- Add / edit / delete tasks
- Drag-and-drop reorder (persists to browser `localStorage`)
- Filters, tags, due dates, priorities
- Keyboard shortcuts (N to add, / to search)
- Accessible markup and ARIA attributes

Quick start (Windows)
1. Open `public/index.html` in your browser (double-click) OR serve the `public/` folder with any static server (e.g. `npx serve public`).


Run tests (make sure server is running in another terminal):

- `npm test` will run a small smoke test for the API end-to-end


Notes
- Tasks are stored in `db.json` in the project root.
- This is a small demo app; for production consider adding authentication and validation.

Enjoy! 🚀