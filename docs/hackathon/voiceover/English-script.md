# DawaGhar · English voiceover

Read the spoken lines and export a full 4:55.625 WAV, starting at time zero. The short Hindi query is already in the sound bed.

## Meera’s question

**0:00.74–0:08.65**

Meera has sixty rupees for two medicines. A strip costs thirty-six. The catalogue has enough tablets for thirteen rupees twelve.

**0:08.65–0:13.88**

But is it the same medicine? And which shop has it? Let's check her prescription.

## Read the prescription

**0:13.88–0:22.00**

The photo gives us two lines. Fifteen paracetamol five-hundred tablets, and ten cetirizine ten-milligram tablets.

**0:22.00–0:27.77**

Meera checks both lines against the paper. If a word looks wrong, she can fix it right here.

## Brand, salt and lowest confirmed price

**0:27.77–0:35.96**

Take Calpol five hundred. That's the brand. Inside is paracetamol, five hundred milligrams, in a standard tablet.

**0:35.96–0:44.55**

Code twenty-three matches the ingredients, strength, unit, form and release. The six-fifty tablet is a different strength. It drops out.

**0:44.55–0:53.59**

For fifteen tablets, the confirmed local quotes are thirty-six, sixty-four and seventy-two rupees. DawaGhar puts thirty-six first.

## Speak a medicine name

**0:53.59–0:57.64**

Typing that name can be a pain. Let's say it out loud.

*Leave 0:57.69–1:00.95 open for the phone recording.*

**1:01.00–1:05.59**

Hear that? The app caught the strength but missed part of the name.

**1:05.59–1:09.85**

Meera corrects the name, then taps to hear the checked line in Hindi.

## Unclear handwriting

**1:09.85–1:16.81**

Here we can read “Solvin.” The word after it matters. It can change which ingredients are in the pack.

**1:16.81–1:22.30**

That line stays out of the basket. A pharmacist can see the original crop and ask the prescriber.

## Private text

**1:22.30–1:29.59**

Why would the shop need Meera's email? Our own trained privacy model masks her name and email before she shares the text.

**1:29.59–1:35.45**

Five hundred milligrams and fifteen tablets are still there. Meera sees exactly what she'll share.

## Care and schemes

**1:35.77–1:43.68**

Kidney problems, an allergy, pregnancy, or another medicine she's taking? Meera chooses what she wants to ask a pharmacist.

**1:43.68–1:50.41**

For a scheme question, the app also checks the care setting and existing cover, then opens the official source.

## Check the primary health centre list

**1:50.41–1:56.11**

The primary health centre list includes this tablet. Meera can call to check today's stock.

## Confirm pharmacy stock

**1:56.11–2:05.02**

Now the second medicine. Yesterday's stock report is a poor reason to send someone across town. Let's ask Gomti Care for this exact pack.

**2:05.02–2:10.82**

The shop confirms twenty rupees. Its signed reply updates the basket while Meera's looking at it.

## Total payable

**2:10.82–2:18.27**

Buying the medicines at two shops costs forty-eight. The extra fare is twelve. That's sixty rupees out of pocket.

**2:18.27–2:27.40**

That shop reply brings the one-shop quote from seventy-six to fifty-six. Four rupees left. Meera puts both medicines on hold before she goes.

## Printable price sheet

**2:27.40–2:37.13**

And that thirteen rupees twelve? A Jan Aushadhi pack of ten lists at six rupees fifty-six. For fifteen tablets, Meera needs two packs.

**2:37.13–2:43.64**

That's a catalogue price. Stock still needs confirmation. She can print the bilingual sheet and look up brands offline.

## Compare bottle sizes

**2:43.64–2:50.21**

With syrup, she pays for whole bottles too. Two sixty-millilitre bottles cover a hundred and leave twenty over.

**2:50.21–2:57.89**

Two bottles cost twenty-six rupees eighty-two. The larger one is twenty-four. Change the concentration, and the comparison stops.

## Strip and bill checks

**2:57.89–3:05.65**

At the counter, the strip says six-fifty. The prescription says five hundred. Meera can flag that with the pharmacist on the spot.

**3:05.65–3:13.92**

On this separate sample bill, twenty-two rupees were charged. The dated order and the bill's tax give a difference of two rupees forty-seven.

## Batch quality alert

**3:14.24–3:20.65**

A quality notice is specific. Here, the manufacturer and the batch number both match the published notice.

**3:20.65–3:25.46**

Meera can save this batch. When the bulletin is loaded, the matching notice shows up.

## Current medicines

**3:25.46–3:32.80**

There's a cold tablet in the cupboard too. It also contains paracetamol. The cabinet shows the ingredient on both labels.

**3:32.80–3:37.97**

For a documented interaction, Meera gets the source and a question to take to her pharmacist.

## Refill deadline

**3:37.97–3:42.45**

Three days of one medicine are left. Delivery on the thirteenth misses that deadline.

**3:42.45–3:45.71**

Pickup on the eleventh covers both refills in one visit.

## Shelf count and district reports

**3:45.71–3:53.36**

Over at the pharmacy, the invoice says twenty-four packs came in. Four are on the shelf today. To keep twelve, order eight.

**3:53.36–3:59.87**

The pharmacist saves the order draft. The district view separates a reported stockout from a shop that hasn't replied.

## From a shelf photo to a buyer’s phone

**3:59.87–4:07.17**

Here the pharmacist scans a shelf card. Four strips, thirty-six rupees each. She checks the row and publishes it.

**4:07.17–4:11.84**

On a separate phone, the same Calpol strip now shows up at thirty-six rupees.

## How a price is calculated

**4:11.84–4:20.66**

Under the hood, AI reads the input and a person confirms it. Code matches the composition, rounds to whole packs and ranks the price.

**4:20.66–4:25.72**

A signed shop reply goes into the database. Redis tells the screen to fetch the fresh quote.

## From pilot to production

**4:25.72–4:34.23**

We'd start in one neighbourhood. Enrol pharmacies, check pack sizes and prices with a pharmacist, then verify what families actually collect and pay.

**4:34.23–4:44.06**

Searches can use the cache. For shop replies, a durable retry queue may be enough. Kafka earns its place when several services need to replay the same updates independently.

## Meera’s purchase

**4:44.06–4:50.62**

The same two medicines, twenty rupees below the first complete quote. Meera knows which counter confirmed the price.

**4:50.62–4:54.40**

Both medicines, fifty-six rupees. That's DawaGhar.
