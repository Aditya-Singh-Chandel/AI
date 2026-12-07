# DawaGhar owner’s handbook

**AI Kaushal Hackathon · Affordable Medicine Discovery · 6 December 2026**

**7 December update.** This handbook describes the pre-existing pilot. For the event’s new-work rule, current presentation files, additional handwriting review and verified limits, use the [event guide](../JUDGING.md) and [Indian handwriting evaluation](HANDWRITING_INDIA.md).

DawaGhar helps a citizen decide where to take a prescription. It reads medicine names, asks the citizen to confirm what was read, compares the cost of the required packs, and shows how the answer changes when a pharmacy confirms stock. The 24-hour demonstration works on one Windows laptop. One person can operate the citizen screen and the simulated pharmacy.

**If you have ten minutes:** start with chapter 1, work the example in chapter 3, then perform chapter 4. **If a judge asks for evidence:** use chapters 6–8. **To decide what to finish:** use chapter 10.

| Chapter | What you will learn |
|---|---|
| 1. Run it yourself | Where the files live, how to start, stop and restart |
| 2. Understand the product | Which screens to use and which data is real |
| 3. Work the numbers | Why ₹76, ₹48 and ₹56 are all correct |
| 4. Present and operate | A three-minute demonstration and a separate two-browser test |
| 5. Follow the evidence | Photo review, strip comparison, public options and district reporting |
| 6. Explain the architecture | Request flow, database, privacy and code ownership |
| 7. Verify and recover | Test commands, expected results and troubleshooting |
| 8. Answer the panel | Questions, defensible answers and proof to show |
| 9. Reconcile the submission | Delivered features, changed engineering choices and open promises |
| 10. Finish the project | Time-boxed event checklist, final artifacts and later field work |
| 11. Operate optional integrations | Partner onboarding, WhatsApp, cloud OCR and hosting |

**The sentence to remember:** “For a confirmed prescription, we calculate what the whole trip costs, show the stock evidence behind it, and let the citizen decide whether an extra stop is worthwhile.”

### Compare a confirmed public-counter pickup

From the homepage footer, open **Try a sample prescription** and choose the two-line sample and choose **Compare a public counter pickup** beneath the pharmacy summary. The partner finder also opens the planner with the selected PIN and quantities. A direct visit to `/counter.html` uses participating-shop observations. Enter only quantities confirmed by the counter and its total charge. The planner calculates both routes from one inventory snapshot, rounds the remaining tablets to whole packs and includes your fares. Each route has a downloadable pickup slip in the selected language.

In a fresh sample session, use ₹16 for a pharmacy return trip, ₹12 per additional pharmacy, ₹8 to add the counter and ₹0 counter charge. The pharmacy-only route costs ₹76. Collecting four of the fifteen paracetamol tablets at the counter still leaves eleven to buy in ten-tablet packs, so the combined trip costs ₹84. Collecting five leaves ten to buy and brings the trip down to ₹66. These figures describe the fictional example. The public facility directory is a place to ask about availability.

## 1. Run it yourself

**On your existing laptop.** Open Edge or Chrome and visit **http://127.0.0.1:8766/judge.html**. If the walkthrough loads and shows two totals, the server is already running. If it cannot connect, open PowerShell, enter the following two commands and leave the terminal open.

```powershell
cd "$env:USERPROFILE\Desktop\Projects\AIKaushal"
.\.pilot\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8766 --no-access-log
```

Look for **Application startup complete**. The address 127.0.0.1 means “this computer.” Typing it on a phone opens the phone’s own local address. Use the laptop and projector for the self-contained demo.

**On a fresh Windows laptop.** Copy and extract `07_DawaGhar_Working_Pilot.zip`. Open PowerShell inside the extracted **DawaGhar** directory containing `app.py` and `requirements.txt`. Install Python 3.12 first if necessary. With internet available for the initial dependency install, run:

```powershell
.\start.ps1
```

If Python is installed but the launcher cannot find it, run `py -0p` to list interpreters. On the original development laptop, the registered 3.12 interpreter can create the environment with:

```powershell
py -V:Astral/CPython3.12.12 -m venv .pilot
.\.pilot\Scripts\python.exe -m pip install -r requirements.txt
```

On another machine use the 3.12 interpreter path printed by `py -0p` with `-m venv .pilot`. If PowerShell restricts local launcher scripts, run the environment creation, pip install and uvicorn commands directly. Once dependencies are installed, the direct uvicorn command works without downloading packages. Local image reading also requires a working Windows OCR language installation.

**Stop** a server you started with Ctrl+C in its terminal. **Restart** with the same uvicorn command. **Reset only the demonstration** with **Start fresh** on the judge page. That creates another isolated room. New private browser sessions are useful for rehearsing the citizen flow. Keep `pilot.sqlite3` to preserve partner and rehearsal records.

## 2. Understand the product

| Open this | Use it for |
|---|---|
| `/` | Citizen finder. Search by name, edit quantities, scan an image, compare quotes, switch Hindi/English, open public programmes. |
| `/judge.html` | Guided, single-laptop rehearsal. Starts an isolated session. Change quantities, budget, travel cost and pharmacy reply. Download the run evidence. |
| Chemist desk link in the finder | Opens the operator view for that citizen’s rehearsal. Keep both tabs open for real-time updates. |
| District report link from the active finder or walkthrough | Reads that session’s replies. Filter by facility and period, then export visible rows to CSV. |
| `/partners.html` | Separate shared inventory for pharmacies that explicitly opt in. A PIN with no participating shop returns an empty result. |
| `/docs` | FastAPI’s locally generated API reference. Useful for inspecting request and response schemas. |

**Three kinds of evidence appear in the app.** The fictional Gomti Care, Neighbourhood Kendra and Vikas Pharmacy provide controlled prices and stock for the hackathon. Public records provide reference information about products and facility-level guidance. An invited partner can separately supply a real, dated quantity and pack price. A reference catalogue row cannot confirm what a shop has today.

**Why only six pilot presentations?** Each stock observation needs a specific medicine, strength and form. The controlled inventory includes paracetamol 500 and 650 mg, cetirizine 10 mg, standard and SR metformin 500 mg, and amlodipine 5 mg tablets. SR denotes sustained release. The official product snapshot is separately searchable and much broader. Its thousands of entries do not represent thousands of stocked items.

**Scope of independence.** With the environment installed, the local finder, judge flow, sample labels, inventory, reports and dated reference records operate without contacting anyone. External source links, cloud handwriting transcription, map directions and Meta messaging need network access. Voice support varies by browser, operating system and installed voices. The PWA shows an offline notice when the backend is unreachable. A working local server is still required to calculate a fresh quote.

## 3. Work the numbers

The synthetic prescription requests **15 paracetamol tablets and 10 cetirizine tablets**. Every saleable pack in this example contains 10 tablets. Round the required packs upward. Fifteen tablets cost two full packs. A price per tablet multiplied by 15 would understate what the person pays.

| Shop | Paracetamol pack | Cetirizine pack | What the first quote can use |
|---|---:|---:|---|
| Gomti Care | ₹18 | ₹20 | Paracetamol confirmed. Cetirizine report expired. |
| Neighbourhood Kendra | ₹32 | ₹12 | Both confirmed. Whole basket = 2 × ₹32 + ₹12 = ₹76. |
| Vikas Pharmacy | ₹36 | ₹26 | Both confirmed. Whole basket = 2 × ₹36 + ₹26 = ₹98. |

**Cheapest medicine total:** two paracetamol packs from Gomti Care plus one cetirizine pack from the Kendra cost ₹36 + ₹12 = **₹48**. This uses two shops. The cheapest complete one-stop total is initially **₹76**.

**Include the citizen’s travel assumption:** with ₹12 per additional stop, the split plan costs ₹48 + ₹12 = **₹60**. A ₹60 budget covers it exactly. This example uses ₹0 for the first return fare. Entering a return fare adds it to both trips and to the cash needed. Distance values in the rehearsal are illustrative. The model does not estimate actual bus fares, walking routes or travel time.

**Confirm at Gomti Care:** the complete one-stop basket becomes ₹36 + ₹20 = **₹56**. It leaves ₹4 of the budget. The split basket still costs ₹60 including travel. Before confirmation the break-even extra fare was ₹76 − ₹48 = **₹28**. After confirmation it is ₹56 − ₹48 = **₹8**. At exactly the break-even fare the app chooses fewer stops.

**Change the quantity to 11 cetirizine tablets after confirming 10.** Now two packs are required. The earlier reply only covers one. The cheapest complete one-stop quote moves to the Kendra, ₹64 + ₹24 = **₹88**. A comparison of ₹88 with the previous ₹56 would compare different prescriptions. Use **Start fresh** before testing another branch.

## 4. Present and operate

**First 30 seconds.** Open the walkthrough, select **Start fresh**, and say: “Someone leaving an OPD needs to know whether one shop can fill the prescription and whether a second trip is worth the fare.” Point to the sample label identifying the inventory as simulated.

**Next 45 seconds.** Enter **₹12** per additional stop and **₹60** for the budget. Ask a judge which option they would choose. Expand **Inspect pharmacy evidence** to show why Gomti Care initially lacks a confirmed line. Let the judge press **Confirm the requested pack**. Point out that the best trip now costs ₹56.

**Next 45 seconds.** Request 11 tablets and explain the pack boundary. Select the **650 mg** sample strip against the **500 mg** prescription line, then click **Read selected label**. The image actually goes through OCR. Read the displayed strength difference. If the host cannot read the image, use the printed preview and explain the fallback.

**Last minute.** Open **Public facility medicine lookup**, choose **CHC**, and inspect the dated evidence and local directory link. Show the Hindi toggle. Download the evidence JSON if asked how the calculation can be checked. Close with the synthetic benchmark result and the next field-validation question: do people reach a facility that can actually fill the requested quantity at the quoted cost?

**To prove the live two-browser architecture:** use the main finder, select **Try this prescription**, open **Open demo chemist desk**, then **Ask pharmacy** next to the stale line. Accept the request in the desk and observe the citizen tab. This exercises server-sent events (SSE). The one-screen walkthrough instead calls the same write path and explicitly requests a new quote.

**To demonstrate a shortage:** open a fresh judge session and its **District stock reports** link. Record **Report sold out** in the first tab. Reporting coverage changes from 0/3 to 1/3, and the relevant medicine/facility row records the response. A dash means there is no response supporting a count. The PDF submission described a state dashboard; this build demonstrates one simulated tehsil.

## 5. Follow the evidence

**Read a whole prescription.** Open `/?scan=1`, choose **Use a sample prescription**, then **Read image**. Local Windows OCR returns the visible text. Only recognized complete lines can prefill exact catalogue selections and quantities. Compare the preview, change any field that was misread, then select **Add reviewed lines** and compare pharmacies. The bundled example is printed and synthetic. Handwritten accuracy requires its own evaluation.

**Compare a strip.** Select the prescription line before scanning a label. The local comparison recognizes a narrow set of complete presentation strings. It can report agreement of visible fields, a difference, or inability to verify. OCR cannot establish authenticity, therapeutic interchangeability or how a person should take a medicine. A pharmacist reviews substitution and dosing.

**Trace a public option.** In **Public programmes**, search the PMBJP snapshot for code **23** to inspect the paracetamol 500 mg tablet entry and pack. The standard CALPOL tablet lookup points to manufacturer composition information. A fast-release or suspension label needs its own matching evidence. Programme links provide an access route. The app does not adjudicate personal scheme eligibility.

**Read facility evidence in context.** UPMSCL’s 2026 procurement annexure identifies paracetamol 500 mg tablet as D010008. The public-facility component separately points to dated national facility-level guidance and selected UP records. Cetirizine appears in a non-EDL annexure of that particular tender. The interface preserves that classification. Five pilot presentations have dated references. Standard metformin guidance cannot be inherited by metformin SR. Actual facility stock and prices require confirmation.

**Source trail.** The app links to the relevant page or row from the result. Use the sources below if asked who issued the records.

- PMBJP product snapshot as of 31 December 2025, current product list and outlet locator. [PIB annexure](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371) · [PMBI catalogue](https://janaushadhi.gov.in/product-portfolio/product-view-list) · [Kendra locator](https://janaushadhi.gov.in/locate-kendra)
- Manufacturer details for the standard and fast-release formulations. [GSK prescribing information, section 2](https://india-pharma.gsk.com/media/3g4mchgd/calpol-tablets-oral-suspension-and-paediatric-drops.pdf#page=1)
- State procurement classification, national facility-level references and official local directory. [UPMSCL annexure](https://www.upmsc.in/TenderFiles/b86ea0f7-a351-4bff-8e50-63756103913d_QCTender.pdf#page=68) · [Facility-wise list](https://nhsrcindia.org/sites/default/files/2021-03/Facility%20wise%20essential%20Medicine%2006%20July-16.pdf) · [Lucknow directory](https://lucknow.nic.in/state-government-department/)

## 6. Explain the architecture

**Follow one confirmation.** A browser creates a room. FastAPI seeds its SQLite inventory. A basket POST supplies presentation IDs and requested units. The backend computes packs, filters expired or insufficient rows and returns feasible allocations. The browser asks for a stock check. A scoped operator reply updates stock, report history and the room revision in one transaction. SSE observes the changed revision and prompts the citizen browser to fetch the authoritative quote. The reply endpoint ignores a repeat of an already answered request.

| Code or storage | Responsibility |
|---|---|
| `app.py` | API entry point, six pilot presentations, SQLite schema, rehearsal quotes, stock checks, regional report, SSE and image reader. |
| `rooms`, `stock`, `checks`, `stock_reports` | Session identity/revision, pack observations, pending and answered requests, and timestamped explicit replies. District reporting uses the latest reply per shop and product in the selected window. |
| `partners.py`, `invite_partner.py` | Separate partner accounts and stock tables, invitation checks, opt-in, validation, revision-checked writes, PIN searches and partner basket planning. |
| `web/app.js`, `web/judge.js`, `web/trip.js` | Citizen interface, interactive judging scenario, travel/budget comparison and evidence display. |
| `web/edl.js`, `web/pmbjp.json`, `import_catalog.py` | Versioned pilot facility references, searchable product snapshot, and repeatable import of the published annexure. |
| `windows_ocr.ps1`, `messaging.py` | Windows image transcription and optional outbound Meta template/signature handling. |
| `web/partners.js`, `web/shortages.js`, `web/sw.js` | Partner desk/finder, district view/CSV, public asset caching and offline notice. |

**How the solver works.** The rehearsal considers up to six distinct items and three shops. Each item goes to one shop, so there are at most 3⁶ = 729 allocations. It keeps the cheapest option offering a meaningful improvement at each stop count. The browser adds a citizen-selected amount for each extra stop and breaks cost ties in favor of fewer stops. The partner solver uses dynamic programming: a six-bit mask describes which prescription lines are covered. It updates the best known partial solutions one shop at a time. It does not split a single medicine line across several shops.

**Freshness and privacy.** Positive reports have a 12-hour window, zero-stock reports six hours, repeat shop/product pings a two-hour cooldown. Photos are resized and re-encoded in memory. Cloud mode explicitly sends the processed image to Gemini. The browser may use its own provider for speech. Hosted operations would still need access controls, rate limiting, retention decisions and verification of provider policies.

## 7. Verify and recover

Run the following from the project folder in a second PowerShell terminal. The test and benchmark scripts use temporary databases. Keep the presentation server running.

```powershell
.\.pilot\Scripts\python.exe -m unittest -v test_pilot
.\.pilot\Scripts\python.exe benchmark.py
.\.pilot\Scripts\python.exe scale_check.py
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8766/judge.html).StatusCode
```

**Handbook verification run.** Eight regression tests passed. The two-item benchmark passed **144/144** combinations of quantities and reply states. Median 3.13 ms and p95 6.66 ms describe sequential, in-process requests on the development laptop. The partner benchmark passed five six-line cases at each of 5, 25 and 100 synthetic shops. At 100 shops the median was 33.2 ms. Expect timing variation. A separate browser check exercises the screens. These benchmarks do not measure clinical accuracy, real-user completion, nationwide concurrency or phone-network latency.

| Symptom | What to check and recover |
|---|---|
| Connection refused or port occupied | Try the judge URL first. A 200 response plus the DawaGhar page means an instance is running. Otherwise use the startup command. Inspect a port owner with `Get-NetTCPConnection -LocalPort 8766 -State Listen`. Stop only a DawaGhar process you recognize. |
| Python import or Pydantic error | Use the explicit `.pilot\Scripts\python.exe` path. The global Python environment on this machine differs from the project’s pinned 3.12 environment. |
| Assets look old | Hard-refresh the tab. If needed, open a private browser window. Start a fresh rehearsal after code changes. |
| OCR unavailable or unclear | Use a bundled printed label first. Keep images under 5 MB and 20 megapixels. Verify Windows OCR language support. Use typed entry if OCR still fails. Keep cloud upload optional. |
| Hindi speech unavailable | Check microphone permission, device voices and supported browser. Use Hindi typed search, text results and the language switch. |
| A stale shop never replies | Open the chemist desk from the same citizen session. Answer the pending item. Use Start fresh for an independent branch or a new private finder session for a reset. |
| No real shops or no complete basket | Check the PIN, opt-in and observation age. Check whole-pack quantity. The genuine partner directory begins empty. Use the clearly labeled judge room for the event. |
| No PHC reports or district-wide conclusions | PHC participation in the rehearsal is zero. Open the district view from the active session and choose a period that contains a reply. |
| No venue internet | Use the prepared laptop and already installed dependencies. Use the local catalogue, typed input, local OCR and the bundled WebM as a playback fallback. |

## 8. Answer the panel

| Likely question | Answer in your own words |
|---|---|
| Who is the user? | A citizen or caregiver with a prescription who needs a practical pickup plan, approximate out-of-pocket spend and understandable local-language evidence. |
| Why would someone use this alongside Jan Aushadhi Sugam? | Sugam already offers Kendra discovery and price comparison. Demonstrate DawaGhar’s whole-prescription quantities, dated reports, citizen-selected travel budget and changed decision after a chemist reply. |
| Is the impressive part just a scripted animation? | Ask the judge to enter 11 or 81 tablets, change the fare, or report sold out. Each quote uses the real calculation service. The input inventory is synthetic. Download the evidence and inspect the store lines. |
| Why use AI at all? | Image and speech input help with transcription. The user reviews what was read. Availability, pack counts, exact pilot identities and totals use structured data and code. |
| What if the model reads 650 as 500? | The review screen shows the source image and editable fields. The strip tool can surface discrepancies. A confidently wrong transcription remains possible, which is why the app asks for human review and avoids giving a clinical clearance. |
| Is ₹20 a proven patient saving? | It is the change from ₹76 to ₹56 for the same synthetic one-stop basket after confirmation. Travel assumptions, paid prices and real-world outcomes are separate. No patient savings study has been run. |
| Does a catalogue listing mean free medicine today? | A listing provides a place to ask and a source to inspect. Local stock, dispensing conditions and price remain unconfirmed. Public reference rows never create a ₹0 confirmed basket. |
| What exactly does live mean? | A locally submitted shop reply is persisted and can update an independent citizen tab through SSE. Signed Meta handling is implemented and tested with fixtures. Real handset delivery still needs provider credentials and an actual exchange. |
| How do you avoid spamming chemists? | Rehearsal checks are user-triggered and enforce a per-room shop/product cooldown. A production rollout needs cross-user deduplication, per-shop message caps and explicit consent. |
| How do you prevent invalid or conflicting shop updates? | Partner profile access requires a private capability. CSV validation rejects the entire invalid upload. Inventory revisions detect a stale editor. An answered rehearsal reply is idempotent. |
| Does the heatmap prove a district shortage? | The implemented view is a table of observed replies, with time window, responding-shop numerator and participation denominator. A silent or unrepresented facility remains unknown. |
| How secure and private is it? | The demo uses isolated rooms, transient images, optional cloud upload and signed Meta callbacks. The intentionally accessible rehearsal operator and aggregate views serve a demo. A public deployment needs stronger role management and abuse protection. |
| What is the cost to scale? | The six-line, 100-shop experiment gives a reproducible compute baseline. Production cost also includes storage, cloud OCR, delivered messages, hosting and catalogue review. A per-search rupee figure needs measured usage and actual provider rates. |
| Why did the stack change? | The local implementation prioritizes repeatability in 24 hours: one FastAPI service, SQLite and a browser client. The proposal named additional infrastructure. Explain the trade-off and show the implemented code paths. |
| What is the main risk after the hackathon? | Obtaining trustworthy, fresh shop observations and reviewed medicine mappings. A faster optimizer cannot repair missing or stale source data. |

## 9. Reconcile the submission

The original submission comprises **01 Technical Brief**, **02 UI and Specs**, **03 System Architecture**, **04 Operational Workflow** and **05 Agentic Flow** in the Desktop Hackathon folder. Use them to explain the original design; use the running code for implementation claims. **11 DawaGhar Submission Map** identifies page-level commitments.

| Submitted theme | Demonstrable today | Remaining gap |
|---|---|---|
| Hindi, photo and speech input | Bilingual UI, Windows OCR, optional Gemini, editable review, device-supported speech | Bhashini and validated handwriting confidence thresholds |
| Affordable whole prescription | Exact pilot presentations, pack math, freshness, fewest stops, cheapest total, travel/budget and limited brand/source lookup | Broad reviewed brand mapping, current official MRP ingestion and live facility inventory |
| Schemes and public facilities | PMBJP and PM-JAY references, limited dated UP evidence, facility-level lookup and district directory links | Four-scheme retrieval and complete verified UP medicine-by-facility eligibility matrix |
| Nearby pharmacy integration | Local simulated replies, independently operating chemist desk, signed Meta adapter and partner portal | Public partner network, multi-shop WhatsApp fan-out, verified handset exchange, accepted reservations and integrated PHC map |
| Clinical safeguards | Editable OCR and strict narrow strip comparison with an uncertain state | Physical-device evaluation, more presentations and strip-specific Hindi audio |
| District reporting | Latest replies per shop/product, facility type, window, participation and CSV in an isolated Lucknow rehearsal | Authenticated official access, broader tehsil coverage and actual field observations |
| Proposed stack | PWA, FastAPI, optional Gemini, SQLite, deterministic control flow, SSE and local fixtures | Next.js, PostgreSQL/PostGIS/pgvector, Redis, S3, LangGraph and Bhashini were proposed. Describe these as design directions where relevant. |

**Finding the files.** Desktop Hackathon contains **06 Execution Plan**, **07 Working Pilot ZIP**, **08 Field Checklist**, **09 Judging Guide**, **10 Offline Demo WebM** and **11 Submission Map**. File 08 is for a later pilot. File 10 is a backup walkthrough and predates some features. This handbook is file **12**. Within the source ZIP, see README.md, JUDGING.md, SUBMISSION_MAP.md, PILOT_CHECKLIST.md and docs/OWNER_GUIDE.md.

## 10. Finish the project

**For the 24-hour event, finish when a fresh operator can start the app, reproduce the example, explain one failure honestly and deliver the required submission artifacts.** The following is a suggested final three-hour allocation. It assumes the current build and zero outreach.

| Remaining time | Owner and task | Observable exit condition |
|---|---|---|
| 3h to 2h | Builder: freeze scope. Extract the latest source ZIP into a separate folder, prepare Python 3.12, start the service, and run chapter 7. Use another port if the main server must stay up. | A second checkout starts and all correctness counts match. Secrets and the runtime database are absent from the distributable ZIP. |
| 2h to 90m | Presenter: test the actual laptop, browser and projector. Perform chapter 4 in English and Hindi. Open the scanner and district report. | The script fits three minutes, UI is readable, and the backup recording plays. |
| 90m to 35m | Team: prepare the **3–5 minute recording** required by the event. Include solution overview, actual technical architecture and working prototype. Prepare slides/docs in the organizer’s final format when released. | Watch the entire final video, check duration and audio, verify prices and labels, and open the presentation from the submission copy. |
| Last 35m | Submitter: verify the organizer’s instructions, link permissions, required filenames, deadline and upload status. Keep the source archive and offline copy available. | Another browser can open every intended submission artifact. Save the organizer’s receipt or confirmation. |

**Remaining engineering priorities after the event.** First validate actual shop update cadence and medicine mapping with licensed partners. Then connect live messages to real partner identities, implement credential recovery/revocation and cross-user rate limits, and test a persistent HTTPS deployment including backup restore. Expand facility evidence, geographic routing and official access only after data sources and owners are established. Benchmark concurrent traffic on deployment hardware. The 24-hour presentation can proceed independently of this work.

**How to use the six rubric criteria during Q&A.** For completeness, show the whole transaction. For technical execution, show the write and recomputed quote. For differentiation, change quantity or travel fare. For outcome, show same-basket arithmetic and its limits. For scalability, show the measured partner workload and integration costs. For responsible AI, demonstrate a mismatching label, an unknown result and the dated source. Each answer should point to something a judge can inspect.

## 11. Operate optional integrations

**Partner onboarding.** Run the command below on the server. It creates a single private editing capability and prints a link. In a real pilot, give it only to the intended consenting pharmacist. For a solo experiment, use a separate temporary database and fictional details; use the rehearsal room for normal judging.

```powershell
.\.pilot\Scripts\python.exe invite_partner.py
```

The operator enters shop details, phone, PIN and coordinates, opts in and records an observed pack count and price. The bulk upload uses the exact header below. This example means two ten-tablet packs of product 0 at ₹18 per pack and one ten-tablet pack of product 1 at ₹20. Omitted rows retain prior observations. Subsequent public queries reflect withdrawal of the listing.

```csv
product_id,tablets_per_pack,packs_available,pack_price_inr
0,10,2,18.00
1,10,1,20.00
```

**Cloud OCR.** Put GEMINI_API_KEY in the server environment before starting the process. GEMINI_MODEL optionally overrides the model. The user must explicitly select cloud reading before sending an image. Rehearse with synthetic input. The default Windows path remains local to the server machine.

**WhatsApp.** The currently implemented adapter targets a single configured rehearsal handset. README.md lists all environment variables, the three template parameters, quick-reply order and callback path. Configure WA_TEST_RECIPIENT, WA_NUMBER_ID, WA_ACCESS_TOKEN, WA_APP_SECRET, WA_VERIFY_TOKEN, WA_TEMPLATE, WA_GRAPH_VERSION and WA_REHEARSAL_KEY in the host secret store. Confirm current template approval and provider setup in the account. Keep values out of the ZIP, slides, recordings and chat. A new room detects the configuration at startup. The local desk remains the default demonstration.

**Hosting.** The Dockerfile packages the web client and FastAPI service with Python 3.12. Inside the container the default port is 8000 and the database path is /data/pilot.sqlite3. Persistent writable storage and HTTPS at the host are deployment requirements for a durable public pilot. Local Windows OCR requires Windows; on Linux use typed input or an explicitly selected available cloud adapter. No public deployment or cloud cost was verified for this handbook.

**One-minute self-test before you present.** Can you explain (1) why fifteen tablets require two packs, (2) why ₹12 travel changes the recommendation, (3) why stock expires, (4) why a catalogue listing does not guarantee a free pickup, and (5) which part of a phone-to-cloud demo is still unverified? If you can answer those while operating the live UI, you understand the central product and its limits.

## Frontend architecture and layout verification

FastAPI serves a prebuilt React 19 and TypeScript trip comparison on the citizen and judge screens. The server chooses feasible whole-pack baskets from fresh stock. React recalculates travel and budget scenarios from those quotes without a network round trip. Both screens use the same typed calculation, evidence rendering and tie-break rule. The surrounding search, desk and reporting pages use browser-native controls and JavaScript. The presentation laptop can run the packaged interface using Python alone.

To change the comparison, edit `frontend/trip.tsx`. Install Node 22 and run `npm.cmd ci` and `npm.cmd run build` from the project root. The build type-checks the component and uses esbuild to write the production bundle to `web/trip.js`. Include that bundle when packaging. The dependency lockfile pins the build inputs.

To test layout, start DawaGhar, then run `npx.cmd playwright-core install chromium` and `npm.cmd run test:layout` in another terminal. For an existing Chromium installation, set `BROWSER_EXE` to its executable. The checks cover English and Hindi at 320, 390, 768 and 1440 CSS pixels, detect intersecting controls, and exercise the cost tie, stock confirmation and reset. Real devices, other browser engines and screen-reader behavior need separate testing.
