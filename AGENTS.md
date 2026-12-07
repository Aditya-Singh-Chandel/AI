# Repository guidelines

Use this Git repository as the source of truth. Start at `README.md` for setup, deployment, and links to the relevant guides. Share through Git. Private settings, live SQLite records, downloaded papers and installed dependencies stay local.

## Project structure

DawaGhar is a bilingual medicine finder. `app.py` serves the FastAPI routes, SQLite-backed demo sessions, basket quotes, and static site. Partner inventory lives in `partners.py`, and WhatsApp integration lives in `messaging.py`.

Edit the shared React trip comparison in `frontend/trip.tsx`. Its compiled bundle is `web/trip.js`. The surrounding pages, browser scripts, shared CSS, and public catalogue live in `web/`. Use the synthetic labels in `samples/` for OCR demonstrations. See `docs/OWNER_GUIDE.md` for the worked basket example and demo walkthrough.

## Local development

Run these commands in PowerShell from the repository root.

- `.\start.ps1` creates the Python 3.12 environment in `.pilot\`, installs dependencies, and serves the app at `http://127.0.0.1:8766`. Open `/judge.html` for the interactive walkthrough.
- `npm.cmd ci` installs the locked frontend dependencies. After editing the React component, run `npm.cmd run build` to type-check it and regenerate the bundle with esbuild. Include the rebuilt bundle with the source change.

## Style and domain conventions

Use four-space indentation and `snake_case` in Python. Use two spaces in frontend code, `camelCase` for functions, and `PascalCase` for React components and types. Keep user-facing text available in English and Hindi. Keep quote arithmetic in integer paise and format rupees at the display boundary.

## Feature development and independent verification

- Before implementation, record the user-visible contract, including invalid input, failure, state changes and language or device behavior where relevant. Develop through the same UI and API paths a user takes.
- During feature implementation keep the existing tests, benchmarks, expected outputs and CI logs closed. Make and exercise the feature first.
- Once implementation is frozen, add developer regression tests for every new or changed feature. Cover a successful workflow, a boundary or failure, and any persisted side effects. Use synthetic inputs, independent expected results and repeatable public interfaces. Place new tests in the tests directory. Supply the feature patch and new tests to the verifier.
- A verifier runs the baseline suite from its trusted revision against the candidate and then runs the new tests. Review any changed baseline expectation separately against an approved requirement. Keep failing cases, explain real defects in user terms and repeat verification after fixes. Production code must never branch on test identities, fixtures, or whether tests are running.
- Report commands, passes, failures, skipped services, OCR field scores and anything requiring hardware or a field partner. For the maintainer workflow see tests/README.md in this repository.

## Commits and pull requests

Use an imperative subject such as `Fix Hindi basket controls on narrow screens`. In a pull request, describe the user-visible change, link any relevant issue, and list the checks run. For layout changes, include a narrow-screen screenshot in the affected language.
