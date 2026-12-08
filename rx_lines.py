"""Extract medicine candidates from transient prescription text without correcting the reading."""
import re
import unicodedata

from references import index_cursor, tokens
from transliteration import latin


FORM = (r"tablets?|tabs?|capsules?|caps?|injections?|inj|syrups?|syp|solutions?|suspensions?|susp|"
        r"(?:eye |ear |nasal )?drops?|ointments?|creams?|gels?|inhalers?|sprays?|sachets?|lotions?|"
        r"गोली|गोलियाँ|टैबलेट|कैप्सूल|सिरप|इंजेक्शन|ड्रॉप्स")
FORM_START = re.compile(rf"^(?:{FORM}|g(?=\.))(?![\w\u0900-\u097f])[.\s:-]*", re.I)
STRENGTH = re.compile(r"(?:\d+(?:[.,]\d+)?|[.,]\d+|\?)\s*(?:micrograms?|milligrams?|mcg|[µμ]g|mg|g|"
                      r"m[lL]|i\.?u\.?|units?|meq|mmol|%|एमजी|एमसीजी|एमएल|मिलीग्राम|माइक्रोग्राम|मि\.?\s*ग्रा\.?)"
                      r"(?![a-z])(?:\s*(?:/|per\b)\s*(?:\d+(?:[.,]\d+)?\s*)?(?:ml|l|g|dose|actuation)(?![a-z]))?", re.I)
SUFFIX = re.compile(rf"(?:\s+|(?=\())(?:\(\s*)?(?:(?:{FORM})|(?:sustained|extended|delayed|modified|prolonged|controlled)[ -]release|"
                    r"(?:film|enteric)[ -]coated|dispersible|chewable|effervescent|ophthalmic|oral|topical|"
                    r"i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?|sr|xr|er|dr|ec|cr|mr|pr|xl|dt|odt|एसआर|ईआर|w/w|w/v|v/v)"
                    r"(?![\w\u0900-\u097f])(?:\s*\))?", re.I)
MARKER = re.compile(r"^\s*(?:(?:r\s*[x×℞]|℞|prescription|दवाइयाँ|दवाएं)\s*[:.)-]?\s+|"
                    r"[•*\-]\s*|\(?\d{1,2}\s*[).:](?!\d)\s*)", re.I)
RX_START = re.compile(r"^(?:r\s*[x×]|℞|दवाइयाँ|दवाएं)\s*(?:$|[:.)-])", re.I)
SEPARATE = re.compile(r"[\r\n;；|]+|\s+(?=\(?\d{1,2}[.)]\s+[A-Za-z\u0900-\u097f])|"
                      r"\s*,?\s+(?=(?:g|tab|cap|inj|syp)\.\s*[A-Za-z\u0900-\u097f])", re.I)
PRIVATE = re.compile(r"(?<!\w)(?:patient|name|age|sex|gender|dob|uhid|opd|ipd|address|mobile|phone|contact|"
                     r"email|aadh?aar|pin\s*code|reg(?:istration)?\.?\s*(?:no|number|id)|consultant|"
                     r"doctor|dr\.|clinic|hospital|pharmacy|pharmacist|signature|diagnosis|"
                     r"allerg(?:y|ies|ic)|complaints?|history|findings?|investigations?|symptoms?|tests?|"
                     r"follow[ -]?up|review after|advice|bp\s*[:/]|blood pressure|pulse|spo2|weight|height|"
                     r"temperature|blood (?:sugar|glucose)|hba1c|ha?emoglobin|creatinine|cholesterol|"
                     r"mrs?\.|ms\.|date|मरी[जज़]+|रोगी|नाम|आयु|उम्र|लिंग|पता|डॉक्टर|चिकित्सक|"
                     r"अस्पताल|क्लिनिक|फोन|मोबाइल|हस्ताक्षर|तारीख|जाँच|जांच|शिकायत|एलर्जी)"
                     r"(?![A-Za-z\u0900-\u097f])|(?:\+?91[- ]?)?\d{10}\b|\S+@\S+|https?://", re.I)
MEASURE = r"(?:mls?|millilit(?:re|er)s?|lit(?:re|er)s?|l|mg|grams?|g|drops?|puffs?|units?|एमएल|मिलीलीटर|ग्राम|बूंद(?:ें)?)"
QTY = re.compile(r"(?<!\w)(?:qty\.?|quantity(?: to dispense)?|dispense|कुल\s*(?:मात्रा|संख्या)?)"
                 rf"\s*[:=]?\s*(\d{{1,3}})(?![\d.,/\-])(?:\s*(?P<measure>{MEASURE}))?(?![\w\u0900-\u097f])", re.I)
# Local OCR can lose the tail on the Q of a printed quantity label. Accept this
# variant only as a separate trailing field after a medicine strength or form.
OCR_COUNT = re.compile(r"(?<!\w)oty\.?\s*[:=]?\s*(\d{1,3})\s*$", re.I)
PER_DOSE = re.compile(r"\s*(?:(?:tablets?|capsules?)\s+)?"
                      r"(?:daily|per|each|every|twice|once|days?|weeks?|times?|at bedtime)\b"
                      r"|\s*(?:/|प्रति|हर\s|दिन में|रोज़?)", re.I)
SCHEDULE = re.compile(r"(?<!\w)(OD|BD|TDS|HS|SOS|AC|PC)(?!\w)", re.I)
DIRECTION = re.compile(r"(?<!\w)(?:take|apply|use|instill|inhale|swallow|chew|consume|repeat|"
                       r"once|twice|thrice|daily|every|morning|evening|night|bedtime|at night|"
                       r"after|before|with (?:food|water|meals?)|for \d|x\s*\d+\s*(?:days?|weeks?)|"
                       r"दिन में|सुबह|शाम|रात|भोजन|खाने|ज़रूरत|लेना|लें|लेवें|\d\s*[-–]\s*\d\s*[-–]\s*\d)"
                       r"(?![A-Za-z\u0900-\u097f])", re.I)
NAME = re.compile(r"[\w\u0900-\u097f?]+(?:[.'’+&/() -]+[\w\u0900-\u097f?]+)*[.)]?$")


def catalogue_name(label):
    """Require the printed words in order at the start of an indexed title/ingredient."""
    terms = tokens(latin(label))
    if not terms or len(terms) > 12 or not any(t.isalpha() and len(t) > 2 for t in terms):
        return False
    phrase = '"' + ' '.join(terms) + '"'
    with index_cursor("SELECT 1 FROM names WHERE names MATCH ? LIMIT 1",
                      ("title:^" + phrase + " OR ingredients:^" + phrase,)) as rows:
        return rows.fetchone() is not None


def ends_at_form(text):
    end = 0
    while match := SUFFIX.match(text, end):
        end = match.end()
    return end


def name_visible(name, has_form, has_strength):
    if not name or len(name) > 100 or not NAME.fullmatch(name):
        return False
    if not any(ch.isalpha() for ch in name) or len(name.split()) > 10:
        return False
    if re.fullmatch(r"(?:one|two|three|half|quarter|a|an|the|each|one half|"
                    r"एक|दो|तीन|आधी|आधा|चौथाई|हर|यह|दवा|medicine|strength|dosage)", name, re.I):
        return False
    if catalogue_name(name):
        return True
    # A form or strength can identify a row even when the written brand isn't indexed.
    return ((has_form or has_strength) and len(name.split()) <= 4
            and not re.search(r"\b(?:and|the|of|on|from|to|is|by|level|result|value|normal|serum|urine)\b", name, re.I))


def candidate(raw, confidence, local_ocr=False):
    text = MARKER.sub("", raw.strip()).strip(" \t:;,•")
    # Apply the marker again for combinations such as "Rx: 1. Tab ...".
    text = MARKER.sub("", text).strip()
    if not text:
        return None
    # A structured transcription can mark an entire medicine line as illegible.
    if text == "?" and confidence != "unrated":
        return {"text": "?", "confidence": "low"}
    private = PRIVATE.search(text)
    if private:
        preceding = text[:private.start()].rstrip(" ,:-")
        if not STRENGTH.search(preceding) and not FORM_START.match(preceding):
            return None
        text = preceding
    if not text or re.search(r"\b(?:mg|g)\s*/\s*d[lL]\b", text, re.I):
        return None
    text = re.sub(r"^(?:take|apply|instill|inhale)\s+(?=[^\W\d_])", "", text, flags=re.I)
    quantity = QTY.search(text)
    if local_ocr and quantity is None:
        field = OCR_COUNT.search(text)
        if field and (STRENGTH.search(text[:field.start()]) or FORM_START.match(text)):
            quantity = field
    instruction = DIRECTION.search(text)
    # A suffix like "AC" before a strength may be part of the printed product name.
    first_strength = STRENGTH.search(text)
    abbrev = SCHEDULE.search(text, first_strength.end() if first_strength else 0)
    stops = [m.start() for m in (quantity, instruction, abbrev) if m]
    boundary = min(stops, default=len(text))
    schedules = list(dict.fromkeys(m[0].upper() for m in SCHEDULE.finditer(text, boundary)))
    label = text[:boundary].strip(" \t|;,:–-")
    form = FORM_START.match(label)
    body = label[form.end():] if form else label
    strengths = list(STRENGTH.finditer(body))
    if strengths:
        name = body[:strengths[0].start()].strip(" (:-")
        if not name_visible(name, bool(form), True):
            return None
        end = strengths[0].end()
        for next_strength in strengths[1:]:
            separator = body[end:next_strength.start()]
            gap = separator.strip(" /+,&()")
            conjunction = re.match(r"(?:and|और)\s+", gap, re.I)
            if conjunction:
                gap = gap[conjunction.end():]
            if gap and not name_visible(gap, False, bool(conjunction or re.search(r"[+/,&]", separator))):
                return None
            end = next_strength.end()
        if body[end:end+1] == ")" and "(" in body[:end]:
            end += 1
        end += ends_at_form(body[end:])
        rest = body[end:].strip()
        # Keep a printed combination intact even if one component lacks a strength.
        connector = re.match(r"(?:[+/&,]\s*|(?:and|और)\s+)", rest, re.I)
        if connector:
            other = rest[connector.end():].strip()
            if not name_visible(other, False, True):
                return None
            end = len(body)
        elif rest.startswith("?"):
            end += len(body[end:]) - len(body[end:].lstrip()) + 1
        elif rest and rest.strip(" .;:-"):
            confidence = "low"
        label = label[:(form.end() if form else 0) + end]
    else:
        # A brand can be printed without its strength, e.g. "Metformin SR".
        trailing = re.search(rf"\s+(?:{FORM}|SR|ER|XR|DR|CR|MR|XL|PR)\.?$", body, re.I)
        name = body[:trailing.start()] if trailing else body
        if not name_visible(name, bool(form or trailing), False):
            return None
    if quantity and not PER_DOSE.match(text[quantity.end():]):
        label += " Qty " + quantity[1]
        if measure := quantity.groupdict().get("measure"):
            label += " " + measure
    item = {"text": label, "confidence": "low" if "?" in label else confidence}
    if schedules:
        item["schedule"] = schedules
    return item


def medicine_lines(entries, *, local_ocr=False):
    parts = []
    for entry in entries:
        text = unicodedata.normalize("NFC", entry["text"])
        for part in SEPARATE.split(text):
            if part.strip():
                parts.append((" ".join(part.split()), entry["confidence"]))
    start = next((i for i, (part, _) in enumerate(parts) if RX_START.match(part)), 0)
    lines = []
    after_identifier = False
    for part, confidence in parts[start:]:
        # Some layouts put the patient's name or ID by itself below its field heading.
        # Even a literal catalogue word in that position must stay out of search URLs.
        if after_identifier and not FORM_START.match(part) and not STRENGTH.search(part):
            after_identifier = False
            continue
        after_identifier = bool(PRIVATE.search(part) and part.endswith(":"))
        item = candidate(part, confidence, local_ocr)
        if item:
            lines.append(item)
    return lines
