# Username variants

Build candidates by reasoning about how this person would pick a handle. Don't brute-force.

## Sources of candidates

| Source | How to vary it |
|---|---|
| Known username | as-is, then: separators `_` `.` `-` or none between word parts; common affixes (`real`, `the`, `official`, `its`, `iam`, `thisis`, a `_` prefix or suffix, `1`); a year only if one is known (birth, graduation) |
| Full name | first+last, last+first, initial+last, first+initial, first+father's name (common in Arabic and Kurdish naming), each with `_` `.` `-` or none; nicknames and formal forms (William → bill, will, billy; Muhammad → mo, moh; Abdullah → abdul) |
| Non-Latin names | every plausible transliteration (tables below); people often romanise their own name differently on each site |

Rank by likelihood with known handles first. Present the top ~12 for approval. Each variant costs about 1,100 requests, so prune hard: drop spellings nobody would type, and drop separator variants on names that are rarely written with separators.

## Arabic names

| Arabic | Latin options |
|---|---|
| ث | th, s, t |
| ج | j, g (Egyptian) |
| ح | h, 7 (Arabizi) |
| خ | kh, x, 5 |
| ذ | dh, th, z, d |
| ش | sh, ch |
| ص / ض / ط / ظ | s / d, dh / t, 6 / z, dh |
| ع | a, e, 3, or dropped |
| غ | gh, g |
| ق | q, k, g, 8 |
| و | w, o, u, ou, oo |
| ي | y, i, ee, ie |
| ة (final) | a, ah, eh; `at` before another word |
| ء / أ / إ | dropped, `a`, `e`, `2` |
| ال (article) | al, el, a, or dropped; assimilated before sun letters (ash-, ar-, ad-, an-) |

Common names and their usual spellings:

- محمد: mohammed, muhammad, mohamed, mohammad, mohamad, muhammed, mhmd, mo
- أحمد: ahmed, ahmad
- عبدالله: abdullah, abdallah, abdulla; `abdul`/`abdel`/`abd` plus the rest for other "Abd" names
- حسين: hussein, hussain, husain, hossein
- يوسف: yousef, yusuf, youssef, yousif
- فاطمة: fatima, fatma, fatemah
- نور: noor, nour, nur

Arabizi, the chat alphabet, uses digits for letters with no Latin equivalent: 2 ء, 3 ع, 5 خ, 6 ط, 7 ح, 8 ق, 9 ص (`3li`, `7assan`). Use these only when the person is young or the brief suggests chat-style handles.

## Kurdish names

Sorani is written in Arabic script; Kurmanji often uses the Latin Hawar alphabet. Handles drop the diacritics:

| Kurdish (Sorani / Hawar) | Latin options in handles |
|---|---|
| چ / ç | ch, c |
| ش / ş | sh, s |
| ژ / j | zh, j |
| ج / c | j, c |
| خ / x | kh, x |
| ێ / ê | e, ee, ey |
| ی (vowel) / î | i, ee, y |
| وو / û | u, oo |
| ۆ / o | o |
| ە / e | a, e |
| ڕ / ř | r, rr |
| ڵ / ł | l, ll |
| ڤ / v | v, f, w |
| ح / ḧ | h |
| غ / ẍ | gh, g |

Sorani does not write the short vowel *i* between consonants, so both forms appear: `dlshad`/`dilshad`, `shwan`/`shiwan`. Examples:

- کاروان: karwan, karwaan
- ڕێبوار: rebwar, rebuar, reebwar
- هەڤاڵ: haval, heval, hawal
- ژیار: zhyar, zhiar, jiyar
- هێمن: hemin, hemn
- ئاسۆ: aso, asso

Kurdish names of Arabic origin also have Kurdish spellings, for example Muhammad as mihemed, muhamad or mhamad.

## Greek and other scripts

| Greek | Latin options |
|---|---|
| β | v, b |
| η | i, h, e |
| ω | o, w |
| υ | y, i |
| ου | ou, u |
| χ | ch, h, x |
| θ | th |
| φ | f, ph |
| ψ | ps |
| ξ | x, ks |
| γγ | ng, gg |
| μπ | b, mp |
| ντ | d, nt |

Example: Γεώργιος/Γιώργος → georgios, giorgos, george. For Cyrillic, Persian, Turkish, Hebrew and other scripts, apply the same idea: list every romanisation a native speaker would plausibly type, plus the English form of the name.

## Saving the list

Save the approved list to `<OUT>/usernames.txt` with your file tool, one per line, without a leading `@`:

    thisisbillgates
    billgates
    bill.gates
    bill_gates
    williamgates
    bgates
