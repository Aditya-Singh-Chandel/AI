package in.dawaghar.care;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.*;

/** A requested strength belongs to the named ingredient in the same component. */
final class PackLookup {
    private static final Pattern WORD = Pattern.compile("\\d+(?:\\.\\d+)?|[\\p{L}\\p{M}]+");
    private static final Pattern STRENGTH =
            Pattern.compile(
                    "(\\d+(?:\\.\\d+)?)\\s*(mcg|mg|ml|iu|g|%)(?![a-z])(?:\\s*(?:/|per\\s+)\\s*(\\d+(?:\\.\\d+)?)?\\s*(ml|l|g)\\b)?");
    private static final String PART = "[+,&]|\\band\\b";
    private static final Set<String> NON_NAMES =
            new HashSet<>(
                    Arrays.asList(
                            "mg",
                            "mcg",
                            "ml",
                            "g",
                            "iu",
                            "l",
                            "per",
                            "ip",
                            "bp",
                            "usp",
                            "tablet",
                            "tablets",
                            "capsule",
                            "capsules"));
    private final String query;
    private final List<String> terms;
    private final List<List<String>> components = new ArrayList<>();
    private final List<Set<String>> doses = new ArrayList<>();

    static String normalize(String text, Map<String, String> aliases) {
        String input =
                Normalizer.normalize(text, Normalizer.Form.NFC)
                        .toLowerCase(Locale.ROOT)
                        .replace("μg", "mcg")
                        .replace("µg", "mcg")
                        .replace("मिलीग्राम", "mg")
                        .replace("माइक्रोग्राम", "mcg")
                        .replace("एमसीजी", "mcg")
                        .replace("एमजी", "mg")
                        .replace("एमएल", "ml")
                        .replace("टैबलेट", "tablet")
                        .replace("गोली", "tablet")
                        .replace("कैप्सूल", "capsule")
                        .replace("एसआर", "sr")
                        .replace("ईआर", "er");
        StringBuilder out = new StringBuilder();
        for (char c : input.toCharArray())
            out.append(c >= '०' && c <= '९' ? (char) ('0' + c - '०') : c);
        input =
                out.toString()
                        .replaceAll("(?<=\\d),(?=\\d)", ".")
                        .replaceAll("(?<![\\d.])\\.(?=\\d)", "0.");
        Matcher words = Pattern.compile("[\\p{L}\\p{M}]+").matcher(input);
        StringBuffer result = new StringBuffer();
        while (words.find())
            words.appendReplacement(
                    result,
                    Matcher.quoteReplacement(aliases.getOrDefault(words.group(), words.group())));
        return words.appendTail(result).toString().trim();
    }

    PackLookup(String text, Map<String, String> aliases) {
        query = normalize(text, aliases);
        terms = words(query);
        for (String part : query.split(PART)) {
            List<String> names = words(part);
            names.removeIf(w -> Character.isDigit(w.charAt(0)) || NON_NAMES.contains(w));
            components.add(names);
            doses.add(strengths(part));
        }
    }

    private static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        Matcher m = WORD.matcher(text);
        while (m.find()) out.add(m.group());
        return out;
    }

    private static Set<String> strengths(String text) {
        Set<String> out = new HashSet<>();
        Matcher m = STRENGTH.matcher(text);
        while (m.find()) {
            String denominator =
                    m.group(4) == null
                            ? ""
                            : "/"
                                    + (m.group(3) == null
                                            ? "1"
                                            : new BigDecimal(m.group(3))
                                                    .stripTrailingZeros()
                                                    .toPlainString())
                                    + m.group(4);
            out.add(
                    new BigDecimal(m.group(1)).stripTrailingZeros().toPlainString()
                            + m.group(2)
                            + denominator);
        }
        return out;
    }

    private static boolean includes(List<String> fields, List<String> requested) {
        for (String term : requested) {
            boolean matched = false;
            for (String f : fields) {
                if (Character.isDigit(term.charAt(0)) ? f.equals(term) : f.startsWith(term)) {
                    matched = true;
                    break;
                }
            }
            if (!matched) return false;
        }
        return true;
    }

    boolean matches(String code, String name) {
        if (code.equals(query)) return true;
        if (terms.isEmpty() || terms.stream().noneMatch(t -> Character.isLetter(t.charAt(0))))
            return false;
        String label = name.toLowerCase(Locale.ROOT).replace("μg", "mcg").replace("µg", "mcg");
        if (!includes(words(label), terms)) return false;
        String[] parts = label.split(PART);
        for (int i = 0; i < components.size(); i++) {
            if (doses.get(i).isEmpty()) continue;
            boolean same = false;
            for (String part : parts)
                if (strengths(part).containsAll(doses.get(i))
                        && includes(words(part), components.get(i))) {
                    same = true;
                    break;
                }
            if (!same) return false;
        }
        return true;
    }
}
