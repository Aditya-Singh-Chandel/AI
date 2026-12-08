# Medicine reference contract

A citizen can open a medicine section, choose a named ingredient or supported composition, choose an age band, and optionally enter a short question in Hindi or English. Each result displays a bilingual, source-linked summary. The directory and its public source passages ship with the app for offline use. Looking up a public reference creates no patient record.

The medicine and explicit age interval restrict the candidate passages before local vector ranking. Age-specific passages require the whole selected band to fall inside the source interval. An unspecified age yields general information. A question without a supported passage yields an explicit empty result. Symptoms alone cannot select a treatment. A medicine or combination outside coverage yields an explicit empty result. An invalid band or oversized field is rejected. Ingredient comparisons identify documented differences and give no substitution or dose instructions.

The public directory identifies the publishing country and links each passage to its government source. Children’s age or weight qualifications stay attached to the relevant passage. Age bands organize retrieval, they do not establish suitability. Public catalogue identity and availability are separate from clinical reference coverage.

## Reference coverage

The first edition has ten named medicine guides across pain and fever, antibiotics, allergies, diabetes, and cardiovascular health. Each passage is a short bilingual editorial summary with its source identifier. Indian references supply essential medicine status, named compositions, published packs and antibiotic stewardship. UK NHS and U.S. National Library of Medicine references supply additional patient information and labelled formulation differences. The interface identifies each publisher and jurisdiction. [CDSCO essential medicines](https://cdsco.gov.in/opencms/opencms/en/consumer/Essential-Medicines/index.html) · [NCDC antibiotic use](https://ncdc.mohfw.gov.in/wp-content/uploads/2024/04/Message-on-Rationale-use-of-antibiotics-1.pdf) · [PMBI product MRP list](https://janaushadhi.gov.in/product-portfolio/product-mrp-list)

The directory accepts its named ingredients, reviewed oral PMBI codes and Indian catalogue references with an unambiguous supported solid oral composition. In the age data, the lower bound is inclusive and the upper bound is exclusive, in completed months. Both bounds are null for unspecified age. An omitted upper limit on a passage means the source covers older ages as well.

## Updating the local model

Edit the sourced passages, age intervals, editorial search terms and reviewed pack codes in `data/medicine-knowledge.json`. Confirm the current sources and any age, weight or formulation qualifications. Regenerate the versioned artifact with `python tools/build_knowledge_embeddings.py` using a development interpreter with NumPy installed. Runtime inference uses the Python standard library on the server and JavaScript offline in the web app.

The build fits a 12-dimensional truncated singular value decomposition to the bilingual TF-IDF matrix of 29 distinct source passages. Source translations and related language occur in the same document. Each word’s IDF weight and projection coefficients ship in `data/knowledge-embeddings.json`. A source digest detects a stale model during verification. Queries combine latent cosine similarity with exact term-vector cosine. Public guide searches require a matching topic term before returning an age-eligible passage. Personal record searches can reuse the local scorer without retaining patient text in a shared index.

Run `.\.pilot\Scripts\python.exe -m unittest tests.test_medicine_knowledge` for HTTP and model checks. With a disposable server running, set `DAWAGHAR_URL` and optionally `BROWSER_EXE`, then run `node tests/browser/check-knowledge.mjs` for the online and offline citizen flows. [Hindi mobile view](screenshots/medicine-guide-hi.png)
