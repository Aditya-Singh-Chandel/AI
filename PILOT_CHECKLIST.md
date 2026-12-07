# DawaGhar field pilot checklist

**After the hackathon.** For the 24-hour event, use [JUDGING.md](JUDGING.md). Partner recruitment, live Meta access and a field study are future pilot tasks.

The partner workflow is ready for a supervised trial. Complete the first three items to demonstrate one genuine lookup. The public partner view starts empty. Its rows appear only after a pharmacy agrees to publish its details and confirms an observation.

| Priority | What you do | Evidence to bring to judging |
|---|---|---|
| 1 | Recruit one pharmacist in the target Lucknow PIN. Ask them to verify the public name, address, coordinates, phone, and which of the six pilot tablet presentations they can report. Get their permission to show those details during the demonstration. | One opted-in shop and a timestamped pack count and pack price confirmed by that pharmacist. A second shop in the same PIN makes route comparison meaningful. |
| 2 | Choose a persistent HTTPS host you control. Supply the hosting account through its own sign-in. Attach durable storage for the database, enable backups and test restoring a copy. A laptop works for a supervised in-person trial. | A URL reachable on two phones over mobile data, with the same inventory after a restart. |
| 3 | On the server run the invitation command in the README once per shop. Give that private link only to the intended pharmacist. Have them fill the profile, tick the opt-in box and enter counts and pack prices. Reload the citizen page on another device and search their PIN. | One real product and quantity reproduced independently. Verify calling and directions with the pharmacist. Keep the private link out of screenshots. |
| 4 | For the submitted WhatsApp demonstration, connect a Meta developer/business account, test number, consenting recipient, approved template and public callback. Put credentials in the host secret store. Use the README's template and environment-variable list. | Capture a real signed reply and time the change on the citizen screen. The existing WhatsApp adapter targets the rehearsal handset. Extending it to live partner listings requires explicit recipient mapping and opt-in. |
| 5 | Ask a licensed pharmacist to review a small brand-to-presentation table with product labels and manufacturer/source references, covering strength, combination ingredients, route, form and release type. Confirm local public-facility programme access with its operator. | Reviewed source rows with dates, plus an ambiguous example that the app should leave unresolved. Bring a de-identified handwritten sample and a physical strip for the camera demo. |
| 6 | Have Hindi-speaking participants complete two comparable prescription lookup tasks. Alternate the order of usual methods and DawaGhar. Use an independently checked store/price answer key and seek consent before recording. | Participant count, correct complete baskets, median time, calls made, errors, and actual observations. Only report cash savings when supported by comparable paid or quoted packs and clearly identify which was measured. |
| 7 | Rehearse on the judging phone, on mobile data and with slow connectivity. Test denied GPS, microphone permissions, a blurred photo, stale stock, zero packs, a shop opting out, and the Hindi flow. | A short backup recording, timing measurements and a candid list of unresolved limitations. |

## Implementation work still open

The partner citizen interface supports PIN search, optional straight-line distance on single-item searches, stock freshness, shared pack-level quotes, complete multi-shop baskets, contact links and directions. Each pharmacy can publish or withdraw its listing. Re-run the query after an inventory change. The streamed two-device WhatsApp/desk demonstration remains in the separate rehearsal workspace.

Public launch still requires operational monitoring, protection against message and paid OCR abuse, partner credential revocation/recovery, and a retention policy. Review host and AI-provider data handling before using patient material. The proposed Bhashini speech integration, facility-level UP availability feed, reviewed brand mappings, and assessed multi-scheme retrieval still need verified inputs or implementation. Browser speech currently depends on the device. Local Windows OCR runs on Windows hosts. A Linux host can use the optional Gemini path with explicit image consent or manual text entry.

## Outcome worksheet

For each anonymous trial record the task, method, requested presentations and quantities, eligible shops, benchmark total, selected total, correct completion, elapsed seconds, calls made, input corrections, and failure reason. Keep mock fixture results in a separate table. Compare the same number of tablets and report whole packs, travel stops and stock age alongside any price difference.
