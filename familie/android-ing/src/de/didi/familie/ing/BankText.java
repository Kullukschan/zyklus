package de.didi.familie.ing;

import java.util.regex.Pattern;

/** Was von einer Meldung der Bank gespeichert werden darf. Ohne Android-Teile, damit es sich einzeln prüfen lässt. */
final class BankText {
    static final int MAX = 400;
    private static final int F = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final String NUM = "\\d[\\d.]*(?:,\\d{1,2})?";
    private static final Pattern MONEY = Pattern.compile("\\d,\\d{2}(?!\\d)|\\d\\.\\d{2}(?![\\d.])|\\d\\s*(?:€|EUR\\b|Euro\\b)|(?:€|\\bEUR)\\s*\\d", F);
    /** Freigaben, Codes und abgelehnte Zahlungen sind keine Buchungen und werden nie gespeichert. Anmeldungen enthalten keinen Betrag und fallen deshalb weg. */
    private static final Pattern SECRET = Pattern.compile("\\b(?:photo|push|mobile|sms)?-?TANs?\\b|freigeben|freizugeben|freigabe|best(?:ä|ae)tigen|\\bPIN\\b|passwor|kennwor|einmalcode|sicherheitscode|best(?:ä|ae)tigungscode|abgelehnt", F);
    private static final Pattern BALANCE = Pattern.compile("(?:neuer |aktueller |dein |ihr )?(?:konto(?:stand|saldo)|saldo|verf(?:ü|ue)gbar(?:er betrag|es guthaben)?|guthaben)\\b[^\\n\\d]{0,40}?[-+−]?\\s*(?:€|EUR)?\\s*" + NUM + "\\s*(?:€|EUR\\b|Euro\\b)?", F);
    private static final Pattern IBAN = Pattern.compile("\\b[A-Z]{2}\\d{2}(?:[ ]?[\\dA-Z]{4}){3,7}(?:[ ]?[\\dA-Z]{1,3})?\\b");
    private static final Pattern CARD = Pattern.compile("(?:[*xX•.·…]{2,}\\s?\\d{2,6})|\\b\\d{4,6}[*xX•]{2,}\\d{0,6}|(?<![\\d.,])\\d{8,}(?![\\d,])");

    /** Text ohne Kontostand, Konto- und Kartennummern; null, wenn kein Betrag übrig bleibt oder es keine Buchung ist */
    static String clean(String title, String text) {
        String s = (one(title) + "\n" + one(text)).trim(); if (s.isEmpty() || SECRET.matcher(s).find()) return null;
        s = BALANCE.matcher(s).replaceAll("[Kontostand]"); s = IBAN.matcher(s).replaceAll("[Konto]"); s = CARD.matcher(s).replaceAll("[Nummer]");
        if (!MONEY.matcher(s).find()) return null; return s.length() > MAX ? s.substring(0, MAX) : s;
    }
    private static String one(String s) { return s == null ? "" : s.replaceAll("[\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2069]", "").replaceAll("[\\s\\u00a0\\u202f]+", " ").trim(); }
}
