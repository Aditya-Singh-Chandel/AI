# DawaGhar · English voiceover

Read only the spoken lines. Start the recording at film time zero and export the full 4:40.42. The brief Hindi medicine query is already in the supplied sound bed.

## Meera’s question

**0:00.74–0:09.26**

One prescription. A thirty-six-rupee strip, or two packs for thirteen rupees twelve. How does Meera know what she's comparing?

**0:09.26–0:15.41**

Let's open her prescription. She's got sixty rupees to cover both medicines.

## Read the prescription

**0:15.41–0:23.53**

The photo gives us two lines. Fifteen paracetamol five-hundred tablets, and ten cetirizine ten-milligram tablets.

**0:23.53–0:29.30**

Meera checks both lines against the paper. If a word looks wrong, she can fix it right here.

## Brand, salt and lowest confirmed price

**0:29.30–0:37.49**

Take Calpol five hundred. That's the brand. Inside is paracetamol, five hundred milligrams, in a standard tablet.

**0:37.49–0:48.03**

Jan Aushadhi code twenty-three matches the ingredients, strength, unit, form and release. The cheaper six-fifty tablet fails that check.

**0:48.03–0:57.07**

For fifteen tablets, the confirmed local quotes are thirty-six, sixty-four and seventy-two rupees. DawaGhar puts thirty-six first.

## Speak a medicine name

**0:57.07–1:01.12**

Typing that name can be a pain. Let's say it out loud.

*Leave 1:01.17–1:04.42 open for the phone recording.*

**1:04.47–1:09.06**

Hear that? The app caught the strength but missed part of the name.

**1:09.06–1:13.33**

Meera corrects the name, then taps to hear the checked line in Hindi.

## Unclear handwriting

**1:13.33–1:20.28**

Here we can read “Solvin.” The word after it matters. It can change which ingredients are in the pack.

**1:20.28–1:25.78**

That line stays out of the basket. A pharmacist can see the original crop and ask the prescriber.

## Private text

**1:25.78–1:33.07**

Why would the shop need Meera's email? Our own trained privacy model masks her name and email before she shares the text.

**1:33.07–1:38.92**

Five hundred milligrams and fifteen tablets are still there. Meera sees exactly what she'll share.

## Care and schemes

**1:39.24–1:47.16**

Kidney problems, an allergy, pregnancy, or another medicine she's taking? Meera chooses what she wants to ask a pharmacist.

**1:47.16–1:53.89**

For a scheme question, the app also checks the care setting and existing cover, then opens the official source.

## Confirm pharmacy stock

**1:53.89–2:02.80**

Now the second medicine. Yesterday's stock report is a poor reason to send someone across town. Let's ask Gomti Care for this exact pack.

**2:02.80–2:08.59**

The shop confirms twenty rupees. Its signed reply updates the basket while Meera's looking at it.

## Total payable

**2:08.59–2:16.04**

Buying the medicines at two shops costs forty-eight. The extra fare is twelve. That's sixty rupees out of pocket.

**2:16.04–2:24.82**

One shop can fill both for fifty-six. Four rupees left. Meera requests a hold, and the shop accepts it before she sets out.

## Printable price sheet

**2:24.82–2:34.55**

And that thirteen rupees twelve? A Jan Aushadhi pack of ten lists at six rupees fifty-six. For fifteen tablets, Meera needs two packs.

**2:34.55–2:41.06**

That's a catalogue price. Stock still needs confirmation. She can print the bilingual sheet and look up brands offline.

## Compare bottle sizes

**2:41.06–2:47.63**

With syrup, she pays for whole bottles too. Two sixty-millilitre bottles cover a hundred and leave twenty over.

**2:47.63–2:55.31**

Two bottles cost twenty-six rupees eighty-two. The larger one is twenty-four. Change the concentration, and the comparison stops.

## Strip and bill checks

**2:55.31–3:03.07**

At the counter, the strip says six-fifty. The prescription says five hundred. Meera can flag that with the pharmacist on the spot.

**3:03.07–3:11.34**

On this separate sample bill, twenty-two rupees were charged. The dated order and the bill's tax give a difference of two rupees forty-seven.

## Batch quality alert

**3:11.66–3:18.07**

A quality notice is specific. Here, the manufacturer and the batch number both match the published notice.

**3:18.07–3:22.89**

Meera can save this batch. When the bulletin is loaded, the matching notice shows up.

## Current medicines

**3:22.89–3:30.22**

There's a cold tablet in the cupboard too. It also contains paracetamol. The cabinet shows the ingredient on both labels.

**3:30.22–3:35.40**

For a documented interaction, Meera gets the source and a question to take to her pharmacist.

## Refill deadline

**3:35.40–3:39.87**

Three days of one medicine are left. Delivery on the thirteenth misses that deadline.

**3:39.87–3:43.13**

Pickup on the eleventh covers both refills in one visit.

## Shelf count and district reports

**3:43.13–3:50.78**

Over at the pharmacy, the invoice says twenty-four packs came in. Four are on the shelf today. To keep twelve, order eight.

**3:50.78–3:57.29**

The pharmacist saves the order draft. The district view separates a reported stockout from a shop that hasn't replied.

## How a price is calculated

**3:57.29–4:06.11**

Under the hood, AI reads the input and a person confirms it. Code matches the composition, rounds to whole packs and ranks the price.

**4:06.11–4:11.17**

A signed shop reply goes into the database. Redis tells the screen to fetch the fresh quote.

## From pilot to production

**4:11.17–4:19.68**

We'd start in one neighbourhood. Enrol pharmacies, check pack sizes and prices with a pharmacist, then verify what families actually collect and pay.

**4:19.68–4:29.51**

Searches can use the cache. For shop replies, a durable retry queue may be enough. Kafka earns its place when several services need to replay the same updates independently.

## Meera’s purchase

**4:29.51–4:35.44**

Meera can now tell you what's in the prescription, how many tablets she needs and which shop confirmed the price.

**4:35.44–4:39.21**

Both medicines, fifty-six rupees. That's DawaGhar.
