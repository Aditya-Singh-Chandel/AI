"""Hindi medicine search input. Approximate spellings are suggestions only."""
import re
import unicodedata

ALIASES = {
    "सेटिरिज़िन":"cetirizine", "सिट्रीजीन":"cetirizine", "पैरासिटामोल":"paracetamol",
    "पैरासिटामॉल":"paracetamol", "मेटफॉर्मिन":"metformin", "अमोक्सिसिलिन":"amoxicillin",
    "एज़िथ्रोमाइसिन":"azithromycin", "अज़िथ्रोमाइसिन":"azithromycin", "मिलीग्राम":"mg",
    "एमजी":"mg", "एमसीजी":"mcg", "एमएल":"ml", "मिग्रा":"mg", "माइक्रोग्राम":"mcg", "गोली":"tablet", "टैबलेट":"tablet", "कैप्सूल":"capsule",
    "एसआर":"sr", "ईआर":"er", "एम्लोडिपिन":"amlodipine", "एटोरवास्टेटिन":"atorvastatin",
}
VOWELS = dict(zip("अआइईउऊऋएऐओऔ","a aa i ee u oo ri e ai o au".split()))
SIGNS = dict(zip("ािीुूृेैोौ","aa i ee u oo ri e ai o au".split()))
CONSONANTS = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह",
    "k kh g gh ng ch chh j jh ny t th d dh n t th d dh n p f b bh m y r l v sh sh s h".split()))


def latin(text):
    text = unicodedata.normalize("NFC",text).replace("µg","mcg").replace("μg","mcg")
    text = re.sub(r"मि[.\s]*ग्रा\.?","mg",text)
    text = re.sub(r"(?<![\w.])\.(?=\d)","0.",text)
    def convert(match):
        word = match[0]
        if word in ALIASES:
            return ALIASES[word]
        result = []
        for i, char in enumerate(word):
            if char in CONSONANTS:
                result.append(CONSONANTS[char])
                if i+1 < len(word) and word[i+1] in CONSONANTS:
                    result.append("a")
            else:
                result.append(SIGNS.get(char, VOWELS.get(char, {"ं":"n","ँ":"n","़":"","्":""}.get(char,char))))
        return "".join(result)
    text = re.sub(r"[ऀ-ॣ]+",convert,text.translate(str.maketrans("०१२३४५६७८९","0123456789")))
    # A single comma before one or two fractional digits (or after a leading zero)
    # is unambiguous next to a strength unit. Leave thousands-grouped numbers intact.
    text = re.sub(r"(?<![\d.,])(\d+),(\d+)(?=\s*(?:mcg|mg|ml|iu|g|%)(?![a-z]))",
                  lambda m: m[1]+"."+m[2] if m[1]=="0" or len(m[2])<=2 else m[0], text, flags=re.I)
    return re.sub(r"(?<=\d)(\s*(?:mcg|mg|ml|iu|g))\s+per\s+(?=(?:\d+(?:\.\d+)?\s*)?(?:ml|l|g)\b)",
                  r"\1/", text, flags=re.I)


def phonetic(word):
    word = word.replace("ph","f").replace("th","t").replace("z","s").replace("c","k")
    return re.sub(r"(.)\1+",r"\1",re.sub("[aeiouy]+","", word))
