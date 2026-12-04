/*
 * The sheet's Notes, shown one at a time: where its alphabets come from, each a claim of its source's, at most 90
 * characters. The research behind them, with every link, is in .scratch/staves/research-runes.md and
 * research-staves.md (2026-12-02); Huld's pages were read again on 2026-12-03. Translations are ours.
 */

export const NOTES: readonly string[] = [
  // The handrit.is TEI record's title, ÍB 383 4to: "Huld það er letur og rúnar"; scribe Geir Vigfússon, Akureyri.
  // https://github.com/Handrit/Manuscripts/blob/master/Manuscripts/Landsb%C3%B3kasafn%20%C3%8Dslands%20-%20H%C3%A1sk%C3%B3lab%C3%B3kasafn/IB/IB04/is/IB04-0383-is.xml
  "Huld, “það er letur og rúnar”: that is, scripts and runes. Geir Vigfússon, Akureyri.",
  // Huld pp. 1–40 (images 4–43 of https://myndir.handrit.is/file/Handrit.is/%C3%8DB%20383%204to/4/SECONDARY_DISPLAY);
  // "around 300 alphabets": https://galdrasyning.is/en/galdraskraedur/
  "Some 300 alphabets, numbered to 329, each on a ruled row under its key letters.",
  // Villuletur, from villa, 'error, going astray': research-runes.md §4.3.
  "Most are villuletur, cipher scripts, from villa: “going astray”.",
  // Magnús Ólafsson to Ole Worm, 1630: "villuletur, i.e. erratica seu deceptoria literatura". Page 1998, p. 10 n. 16,
  // after Jakob Benediktsson 1948. http://www.vsnrweb-publications.org.uk/The%20Icelandic%20Rune-Poem.pdf
  "1630: Magnús Ólafsson calls villuletur “wandering or deceptive letters”.",
  // Huld p. 11: "ýmislegar Málrúnir eptir gömlum ritum", Nos. 41–52.
  "Málrúnir, speech runes “after old writings”: a dozen rune rows to a page. Huld p. 11.",
  // Huld p. 10, the scribe's note on his sources: Nos. 41–52 from a manuscript written at Seltjarnarnes in 1810, in an
  // unpractised hand and worn; from No. 53 on, from a small duodecimo booklet lacking many letters. Read from the
  // facsimile, 2026-12-03 (image 13 of https://myndir.handrit.is/file/Handrit.is/%C3%8DB%20383%204to/13/SECONDARY_DISPLAY).
  "Huld's own note: Nos. 41–52 were copied from a book written at Seltjarnarnes in 1810.",
  // The Younger Futhark's 16 runes; "Þar næst ær tyr stvnginn ok stendr fyrir d latinvstaf": Ólsen 1884, p. 50, §17.
  // https://archive.org/details/islandsgrammati00lsgoog
  "The rune row had 16 runes; dots made more: “dotted týr stands for d”, Iceland, c. 1250.",
  // https://ordsifjabok.arnastofnun.is/faersla/15576 (rún: "Upphafl. merk. orðsins er líkl. 'leyndarmál'").
  "Rún likely first meant “secret”. Íslensk orðsifjabók.",
  // AM 687 d 4to, c. 1500: Marian prayers, rune verses, a villuletursstafróf, the runes' names, conjurations.
  // https://github.com/Handrit/Manuscripts/blob/master/Manuscripts/Stofnun%20%C3%81rna%20Magn%C3%BAssonar/AM/AM04/is/AM04-0687d-is.xml
  "A cipher alphabet beside rune verses and prayers: AM 687 d 4to, about 1500.",
  // How this sheet's bank was made: home/.scratch/huld-alphabets/FORMAT.md.
  "Each glyph is redrawn from photographs of Huld: our pen, the scribe's letters."
];
