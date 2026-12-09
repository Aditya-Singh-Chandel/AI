# DawaGhar at AI Kaushal 2026

**Submission for judging.** Open the [final English film](hackathon/final/DawaGhar-English.mp4) and [editable seven-slide presentation](hackathon/final/DawaGhar.pptx). The film includes a Hindi voice query, a public-facility lookup and a pharmacist publishing a reviewed shelf count to an independent buyer. The [Hinglish film](hackathon/submit/DawaGhar-Hinglish.mp4) is available as an alternate cut. The [case and evidence guide](hackathon/submission/Production.md) includes the source records, chapter times and field-pilot measures.

The participant guide sets the build window at **11:00 AM IST on 8 December to 11:00 AM IST on 9 December 2026**. Page 2 allows an existing project and limits the demo and submission to features newly developed during the event. The 7 December repository, handwriting changes and recordings are preparation. The organizer will announce the slides/docs submission format on the day. Registration is at 8:00 AM IST on 8 December at IIIT Lucknow. Bring the Luma QR, eligibility proof, laptop, charger and adapters.

The December 8 implementation and measured results are recorded in the [citizen and partner workflow evidence](FINDER_CONTRACT.md). It includes the reviewed shelf-card importer, live Gemini upload check, multi-pharmacy comparison and the observed handwriting limits.

## Files for the team

| File | Use |
|---|---|
| [Working prototype presentation](hackathon/DawaGhar-working-demo.pptx) | Rehearse the implemented citizen and demo-pharmacist flow, the India-only handwriting findings and the quote arithmetic. |
| [Narrated practice video](hackathon/DawaGhar-pre-event-rehearsal.mp4) and [English captions](hackathon/DawaGhar-pre-event-rehearsal.srt) | Play locally with both files in the same folder. The recording shows the 7 December build. |
| [Earlier event deck](hackathon/DawaGhar-event-deck.pptx) | The earlier seven-slide version documents the Android application, source-grounded retrieval and measured OCR performance. |
| [Indian handwriting evidence](HANDWRITING_INDIA.md) | Source pages, image-selection rules, scored fields, limits and reproduction commands. |
| [Owner’s guide](OWNER_GUIDE.md) | Existing backend, frontend, partner directory, OCR, health-programme references and worked basket arithmetic. |

## What already exists on 7 December

The original source snapshot is Git commit `80decf8e682733e622160773ea020ef71c07060f`. It includes the finder, printed-label reader, React comparison, programme lookup, district reports, chemist stock replies and partner inventory. The pre-event working tree adds handwriting region selection, opt-in per image, partial-basket disclosure and a temporary pharmacist line review. Record the exact starting revision **and working-tree changes** at the venue. A diff from the original commit alone includes pre-event work.

| Path | What the code actually does |
|---|---|
| `app.py`, `frontend/trip.tsx` | FastAPI checks fresh whole-pack availability in SQLite and computes feasible allocations. React prices additional stops and budget in the browser. Each prescription line is allocated to one shop. |
| `reviews.py`, `web/line-review.js`, `web/app.js` | The citizen submits the chosen image region to the isolated room. The operator can return a supported tablet and quantity or request clarification. The citizen accepts a correction before a quote changes. |
| `partners.py`, `web/partners.js` | The invited shop owns its shared listing and revisioned stock rows. Public PIN search uses these observations. The six-line partner optimizer uses subsets of covered items. |
| `messaging.py`, `windows_ocr.ps1` | Optional single-handset WhatsApp adapter and local Windows text reader. Gemini requires per-image opt-in and a working network connection. |
| `web/edl.js`, `web/pmbjp.json`, `import_catalog.py` | Dated programme references and public catalogue. Entries do not establish local availability or a current retail price. |
| `web/shortages.js`, `web/sw.js` | District counts represent explicit rehearsal replies. The service worker caches public assets and an offline notice. |

## Recommended feature to build at the venue

**Photograph a shelf-count card and publish its reviewed rows to shared partner inventory.** The current partner desk already supports manual and CSV updates. A clearly labelled synthetic pharmacy and two cards give the team an honest test. The new feature belongs on the partner side, where a single reviewed stock update can change what citizens find.

Prepare two unfamiliar paper count cards of comparable difficulty at the venue. Include presentation, tablets per pack, packs physically observed and rupees per pack. Keep a separate answer key. A purchase invoice alone cannot establish how many packs remain on the shelf.

1. Build the partner upload and row review. Keep the observed image text visible beside each candidate. Leave an uncertain release marker, decimal or pack count unresolved.
2. Publish through the existing invited shop inventory endpoint with its revision check. Test edits, zero stock, duplicate rows, replay, withdrawal and a conflicting update from another tab. Refresh from a separate citizen browser and compare the published rows with the answer key.
3. Time manual entry and photo review on matched cards. Alternate which method goes first. Record operator role, rows, corrections, correct completions, elapsed seconds and failures. Report paired times for correct completions and show the success denominator for both methods.
4. Freeze scope once both a clean import and a blocked uncertain row work from the real UI. Capture the newly built screens and the exact build revision. Remove unused template pages and prompts.

## Evidence for each weighted criterion

| Official criterion | Weight | Evidence to capture during the event |
|---|---:|---|
| Outcome Against the Use Case | 20% | Time to a correct published update, paired with manual entry. Show the sample size, correct/attempted and any failures. |
| Technical Execution & Architecture | 20% | Trace one photographed row through OCR, exact field review, validation, authenticated write, revision check and citizen readback. Identify reused and new components. |
| Working Solution & Completeness | 20% | Show a fresh browser session, an actual save, independent readback and recovery from one failed read. |
| Innovation & Differentiation | 15% | Demonstrate a concrete difference from today’s typed or CSV entry. Let a reviewer change a misread field and inspect the resulting stock. |
| Scalability & Path to Production | 15% | Measure work per card, operator time, actual provider calls and update frequency. Explain how one consenting shop could verify stock quality before expansion. |
| Responsible AI Implementation | 10% | Demonstrate an unresolved field, no write before review, Hindi controls and the effect of a concurrent edit. Use cropped, permissioned material. |

## Four-minute event recording

| Time | What to put on camera |
|---|---|
| 0:00–0:30 | Identify who does the task, show the new feature and define the measured outcome. |
| 0:30–1:05 | Explain the implemented architecture using one row. Name the new components and their inputs. |
| 1:05–2:20 | Film the working new flow from a photo through reviewed publish and independent readback. |
| 2:20–3:05 | Show an unclear value or concurrent write. Let the audience see the application decline to publish until review. |
| 3:05–3:40 | Show actual paired results, errors, sample size, what the team measured, and the sample’s limits. |
| 3:40–4:00 | State the cost or operational constraint and the first pilot action. |

Suggested time allocation in IST: 8 December 11:00–13:00 choose the venue scope and baseline, 13:00–19:00 build the vertical slice, 19:00–23:00 close the failure paths, then use the overnight window for trials and fixes. On 9 December aim to freeze by 07:00, record and edit by 09:30, and use the remaining time for playback, format, access and upload checks. Follow the organizer’s on-day instructions and retain the receipt.

## Verified pre-event capabilities and limits

The synthetic one-stop example changes from ₹76 to ₹56 after the pharmacy confirms the same basket. The two-stop medicine cost is ₹48. At ₹12 extra travel, the split trip costs ₹60. These are arithmetic results for fictional stock. Site adoption, fulfilled pickups, patient savings and pharmacy labour savings require separate measurements.

The baseline check covered the backend tests, 144 synthetic pricing cases, five cases at each of 5, 25 and 100 synthetic pharmacies, bilingual browser checks, a two-context pharmacist review, printed and handwritten OCR and a comparison with the official public catalogue. The dated catalogue contains 2,111 distinct codes. The local pilot database had zero listed real partner shops and zero partner observations on 7 December. Actual WhatsApp delivery, a live pharmacist’s clinical interpretation and real patient outcomes remain unverified.
