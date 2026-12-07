# Repository Guidelines

## Project structure

DawaGhar is a bilingual medicine finder. `app.py` serves the FastAPI routes, SQLite-backed demo sessions, basket quotes, and static site. Partner inventory lives in `partners.py`, and WhatsApp integration lives in `messaging.py`.

Edit the shared React trip comparison in `frontend/trip.tsx`. Its compiled bundle is `web/trip.js`. The surrounding pages, browser scripts, shared CSS, and public catalogue live in `web/`. Use the synthetic labels in `samples/` for OCR demonstrations. See `docs/OWNER_GUIDE.md` for the worked basket example and demo walkthrough.

## Local development

Run these commands in PowerShell from the repository root.

- `.\start.ps1` creates the Python 3.12 environment in `.pilot\`, installs dependencies, and serves the app at `http://127.0.0.1:8766`. Open `/judge.html` for the interactive walkthrough.
- `npm.cmd ci` installs the locked frontend dependencies. After editing the React component, run `npm.cmd run build` to type-check it and regenerate the bundle with esbuild. Include the rebuilt bundle with the source change.

## Style and domain conventions

Use four-space indentation and `snake_case` in Python. Use two spaces in frontend code, `camelCase` for functions, and `PascalCase` for React components and types. Keep user-facing text available in English and Hindi. Keep quote arithmetic in integer paise and format rupees at the display boundary.

## Testing

- Run `.\.pilot\Scripts\python.exe -m unittest discover -v` for the backend suite. Add `test_*` methods in `test_pilot.py` for changed API behavior. The suite uses FastAPI’s test client and a temporary database.
- With the app running, install Chromium once using `npx.cmd playwright-core install chromium`, then run `npm.cmd run test:layout`. It checks control overlap, viewport overflow, and trip interactions in both languages.
- For optimizer changes, run `benchmark.py` and `scale_check.py` with the pilot Python interpreter.

## Commits and pull requests

This workspace has no Git history to establish a commit convention. Use an imperative subject such as `Fix Hindi basket controls on narrow screens`. In a pull request, describe the user-visible change, link any relevant issue, and list the checks run. For layout changes, include a narrow-screen screenshot in the affected language.
