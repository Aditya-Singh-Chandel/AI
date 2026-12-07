# DawaGhar judging guide

**Open the walkthrough at http://127.0.0.1:8766/judge.html.** The judge can operate both sides of the stock check on one laptop. Start the local server with start.ps1 if needed. The judging path uses local data, Windows OCR and the running backend. No external account, outbound message, pharmacy recruitment or patient record is required.

## Three minutes on stage

| Time | Do this | Point to make |
|---|---|---|
| 0:00–0:35 | Show the two prescription lines and the two plans. | Fifteen tablets require two ten-tablet packs. The simulated one-stop trip costs ₹76. Splitting the purchase costs ₹48. A citizen can see what the extra stop actually saves. |
| 0:35–1:00 | Let a judge confirm the pack at Gomti Care. | A genuine API write updates this session. The one-stop plan falls to ₹56. The remaining premium for avoiding a second stop is ₹8. |
| 1:00–1:30 | Request 11 tablets of the second medicine. | The shop confirmed one ten-tablet pack. The one-stop option moves to another shop at ₹88. Comparing that total to the original ₹76 as a saving would be misleading because the quantity changed. |
| 1:30–2:00 | Select the 650 mg strip and read the image. | Windows OCR reads a synthetic label. The app detects the disagreement with the 500 mg line and requests pharmacist review. A failed read produces an uncertain result. |
| 2:00–2:35 | Show the generic reference, then the public programme drawer in the main finder if asked. | The manufacturer identifies the standard tablet's composition. The government list identifies a generic presentation. Each source has a different role. Prices and stock in this walkthrough are fictional. |
| 2:35–3:00 | Download the run evidence. Offer the judge “Start fresh” and “Report sold out.” | The exported record preserves quantities, responses, store observations and calculated totals for independent inspection. |

## Evidence for judging

- **Completeness.** Single-screen replay, editable basket in the main finder, Hindi UI, photo reading, scheme references and a working chemist desk. Use the bundled WebM if the venue or projector interrupts the session.
- **Technical execution.** The walkthrough invokes the application's normal quote, stock-request, operator reply and photo-reading endpoints. Confirming and declining lead to distinct persisted stock states in an isolated room. Opening the main finder and switching to its chemist desk also demonstrates the separate SSE flow.
- **Differentiation.** A judge can change the quantity after the pharmacy confirms and immediately see why a previously attractive trip is infeasible. Compare options for the whole prescription.
- **Outcome.** The ₹20 difference applies to the unchanged simulated one-stop basket. An independent arithmetic benchmark passed 144 of 144 synthetic cases across pack boundaries, insufficient quantities, pending, confirmed and sold-out states. Median 3.61 ms and p95 7.23 ms were measured on the development laptop with an in-process HTTP client. These results describe software correctness and local processing time. Patient savings, uptake and field latency remain unmeasured.
- **Path to production.** Show the optional partner portal, scoped invitation, stock CSV import, opt-out and PIN lookup if asked. Verified partner observations can enter the same product experience without an ERP integration. The current directory and rehearsal are separate, as are their stock services. Credentialed Meta delivery, public deployment and regional adoption are future validation steps.
- **Responsible AI.** AI transcribes the image. Product identity, pack arithmetic, availability and currency are handled in code. The app supports a manual review, an explicit uncertain state, local image processing and Hindi labels. The medicine finder has a source-backed standard CALPOL tablet lookup and leaves the fast-release and suspension variants unresolved.

## Reproduce the results

Run these commands from the project directory with the installed Windows environment:

```powershell
.\.pilot\Scripts\python -m unittest -v test_pilot
.\.pilot\Scripts\python benchmark.py
```

The benchmark uses a temporary database. It checks both optimization preferences for every case against independently calculated fixture totals. Before presenting, confirm the server opens, run one scan on this laptop, and play the backup video once with the projector. Desktop Hackathon contains the portable source ZIP and video. The source ZIP requires Python and dependencies on a fresh laptop. **PILOT_CHECKLIST.md is a post-hackathon roadmap.**
