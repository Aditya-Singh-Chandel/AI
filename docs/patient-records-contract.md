# Personal prescription records

Saving is a separate action after a citizen confirms each medicine. A personal account holds its own records across signed-in visits. Visitors can still search medicines without providing patient details. The shared judge account has no access to prescription storage. Private responses carry a no-store directive.

A record contains confirmed medicine labels and optional catalogue identities, a prescription date, an optional age range in completed months and the patient's own description of the problem. The bilingual form lets the citizen leave patient details blank, correct entries and remove a record. A separate opt-in attaches a readable prescription photo. Removing a photo or record removes the stored attachment from the active database. The records screen lists exactly which details are being saved.

Each medicine can have a unit, a measured personal stock count with its count date and an optional amount used per day entered by the citizen. Estimates use the recorded count and rate, dated in Indian Standard Time. Missing inputs leave the estimate empty. Zero stock produces zero remaining days. A future count date or prescription date, a blank medicine label, a nonpositive daily use or an unsupported unit produces a validation error. No rate is inferred from a medicine name, age, condition, shorthand or image.

Saving accepts a client-generated identifier so a repeated submission cannot add a second record. Updates, deletions and attachment changes check the revision. A stale edit asks the citizen to reopen the current version. Sign-out stops access. Another account receives the same missing-record response as for an unknown identifier.

Private recall splits each record into one confirmed medicine and its reported problem per chunk. The server selects only the signed-in citizen's current chunks, optionally filters by recorded age range, then ranks the matches with a local text embedding. Edits and deletes update the searchable material immediately. Photos, personal text and private query embeddings stay out of shared search caches and third-party inference services. A result links back to the patient's own record and carries no medical recommendation.

## Intake references

India’s ABDM prescription profile models each medication request separately and allows a scanned prescription as an attachment. Its outpatient consultation profile records the chief complaint separately from the prescribed medicine. DawaGhar follows that distinction in its citizen intake and uses the patient’s own description for private retrieval. The cabinet stores an optional age band and date. Users control whether to attach their photo. [ABDM prescription profile](https://nrces.in/ndhm/fhir/r4/StructureDefinition-PrescriptionRecord.html) · [ABDM implementation guide](https://www.nrces.in/download/files/pdf/Implementation_Guide_for_Adoption_of_FHIR_in_ABDM_and_NHCX.pdf)
