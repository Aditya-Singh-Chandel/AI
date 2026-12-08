# Citizen journey and deployment contract

The finder opens in English or Hindi. A visitor can type, speak or scan several medicine names, inspect the exact pack and quantity, enter a six-digit UP PIN and compare shops without signing in. A visible progress indicator identifies the current step. Editing a pack, quantity, PIN or stock source invalidates the previous quote. Unresolved lines stay visible. Each result explains stock coverage, cost and the next action. Genuine partner reports and listed public centres can provide contact or map details even when stock is unknown.

The visitor can explicitly try fictional participating pharmacies at a known UP PIN. These results identify their source throughout the comparison and any downloaded summary. They cannot create a real reservation, direct a patient to a fictional address or affect district reporting. Unknown PINs get a correction or district lookup. The same basket can return to live availability.

The primary navigation identifies the active section on desktop and mobile. The illness topic search opens official patient information in a separate section. Medicine evidence has its own page. Saved names, dated prescriptions, refill supply and account settings have separate destinations. Public lookup works as a guest. Private records require a personal account and a successful sign-in returns to the intended task. Refill estimates use an explicitly entered stock count and existing daily use. A saved prescription or refill can start a pharmacy search without retyping the medicines.

On the account, prescription and refill screens, a citizen can register and sign in using an email address or an existing 3–48 character account ID. Leading and trailing spaces and differences in letter case resolve to the same login. Dots and plus tags in an email stay part of the identifier. The password is used exactly as entered. Successful registration starts a session. An unavailable identifier, an invalid entry, incorrect credentials and a connection failure each give an actionable message in English or Hindi. These failures leave the form available for another attempt.

SQLite installations keep their data and current filenames. An operator can configure PostgreSQL through a private environment setting for shared transactional storage. Moving existing records is an explicit, validated copy into an empty destination. Failed imports roll back. Live data and credentials stay outside Git.

Verification covers both languages, narrow screens, invalid inputs, guest and signed-in paths, durable data, distinct live and sample results, and both database engines.

## Verification and compatibility

The existing search, case filtering, authentication, stock, basket arithmetic and saved-record assertions remain release checks. The navigation checks now open the medicine list as a page, sign in on the records screen, expand the optional pack-cost estimate and use the pharmacy comparison action. The previous checks opened a saved-list dialog and a second browser tab for sign-in. The clean-install fixture includes the new storage module. The Windows verifier closes the server process tree so the venv launcher can release its temporary log.

The failed Linux OCR check on the previous revision read the quantity field as `Oty 12`. The local reader recognizes that OCR variant only in a trailing numeric field after a medicine strength or leading form. Unreadable counts, fractions and dosing schedules still need human review. The printed-page regression keeps its original expected names, strengths, quantities and confidence.

Run `python tests/verify.py`, `python tests/verify_citizen.py`, `python tests/verify_deployment.py` and `python tests/verify_postgres.py` from the project environment. The PostgreSQL verifier creates a disposable server and checks SQLite import, duplicate import refusal, photo bytes, session continuity, concurrent changes from two app instances, live inventory and district reporting. The [Hindi mobile screenshot](screenshots/finder-journey-hi.png) shows the first step at a 375-pixel viewport.
