"""Parse Shamasastry Arthashastra HTML into structured JSON."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "source"
OUT = ROOT / "data" / "arthashastra.json"

BOOKS = [
    (1, "Concerning Discipline"),
    (2, "The Duties of Government Superintendents"),
    (3, "Concerning Law"),
    (4, "The Removal of Thorns"),
    (5, "The Conduct of Courtiers"),
    (6, "The Source of Sovereign States"),
    (7, "The End of the Six-Fold Policy"),
    (8, "Concerning Vices and Calamities"),
    (9, "The Work of an Invader"),
    (10, "Relating to War"),
    (11, "The Conduct of Corporations"),
    (12, "Concerning a Powerful Enemy"),
    (13, "Strategic Means to Capture a Fortress"),
    (14, "Secret Means"),
    (15, "The Plan of a Treatise"),
]

# windows-1252 bytes that are really Shamasastry's ascii-ish diacritics,
# plus a few mojibake fixes seen in this transcription.
CHAR_MAP = {
    "\u00d3": "O",  # Óm -> Om
    "\u2014": "—",
    "\u2013": "–",
    "\u2018": "‘",
    "\u2019": "’",
    "\u201c": "“",
    "\u201d": "”",
    "\ufffd": "",
}

# Teachers and stock figures. Needles are matched after accents are folded,
# because this transcription writes Bháradvája rather than Bharadvaja.
FIGURES = [
    ("Kautilya", "kautilya"),
    ("Vishnugupta", "vishnugupta"),
    ("Chanakya", "chanakya"),
    ("Sukra", "sukra"),
    ("Brihaspati", "brihaspati"),
    ("Manu", "manu"),
    ("Parasara", "parasara"),
    ("Pisuna", "pisuna"),
    ("Bharadvaja", "bharadvaja"),
    ("Visalaksha", "visalaksha"),
    ("Vatavyadhi", "vatavyadhi"),
    ("Bahudantiputra", "bahudant"),
    ("Kaunapadanta", "kaunapadanta"),
    ("Ushanas", "ushanas"),
    ("Narada", "narada"),
    ("Indra", "indra"),
    ("Yama", "yama"),
    ("Varuna", "varuna"),
    ("Kubera", "kubera"),
]

CONCEPTS = [
    {
        "id": "king",
        "term": "King",
        "sanskrit": "rajan / svamin",
        "group": "sovereignty",
        "gloss": "The sovereign at the center of the state. Almost every chapter is written as instruction to him: how he studies, appoints, watches, punishes, marches, and survives.",
        "patterns": [r"\bkings?\b", r"\bsovereigns?\b", r"\bmonarchs?\b"],
    },
    {
        "id": "prince",
        "term": "Prince",
        "sanskrit": "yuvaraja",
        "group": "sovereignty",
        "gloss": "The heir and the king's sons. Book I treats them as both the future of the dynasty and its most dangerous internal threat.",
        "patterns": [r"\bprinces?\b", r"\bheir\b", r"\bheirs\b"],
    },
    {
        "id": "minister",
        "term": "Minister",
        "sanskrit": "amatya / mantrin",
        "group": "sovereignty",
        "gloss": "The official who carries the king's work. Kautilya separates the minister who executes from the councillor who deliberates, then tests both by temptation.",
        "patterns": [r"\bministers?\b", r"\bcouncillors?\b", r"\bcouncilors?\b", r"\bamantri\b"],
    },
    {
        "id": "priest",
        "term": "Purohita",
        "sanskrit": "purohita",
        "group": "sovereignty",
        "gloss": "The royal chaplain. He is a political officer as much as a ritual one: counsel, rites before action, and a check on the king's isolation.",
        "patterns": [r"\bpriests?\b", r"\bpurohita\b", r"\bchaplain\b"],
    },
    {
        "id": "envoy",
        "term": "Envoy",
        "sanskrit": "duta",
        "group": "diplomacy",
        "gloss": "The king's voice abroad. Envoys carry messages, read the foreign court, and are themselves instruments of the six-fold policy.",
        "patterns": [r"\benvoys?\b", r"\bambassadors?\b", r"\bmessengers?\b"],
    },
    {
        "id": "spy",
        "term": "Spy",
        "sanskrit": "cara / gudhapurusha",
        "group": "intelligence",
        "gloss": "The hidden servant. Spies appear as householders, merchants, ascetics, poisoners, and wandering nuns. Intelligence is treated as a department of state, not a side plot.",
        "patterns": [r"\bspies\b", r"\bspy\b", r"\bspying\b", r"\bsecret agents?\b"],
    },
    {
        "id": "treasury",
        "term": "Treasury",
        "sanskrit": "kosa",
        "group": "administration",
        "gloss": "One of the seven limbs of the state. Revenue, stores, gems, mines, and accounts are how a kingdom stays able to fight and to feed itself.",
        "patterns": [r"\btreasur(?:y|ies)\b", r"\brevenue\b", r"\bexchequer\b"],
    },
    {
        "id": "army",
        "term": "Army",
        "sanskrit": "danda / bala",
        "group": "war",
        "gloss": "Force, in both senses: the army as an institution and danda as the rod of punishment. Elephants, horses, chariots, and infantry each have a superintendent.",
        "patterns": [r"\barmies\b", r"\barmy\b", r"\btroops\b", r"\bsoldiers?\b", r"\binfantry\b"],
    },
    {
        "id": "fort",
        "term": "Fort",
        "sanskrit": "durga",
        "group": "administration",
        "gloss": "The fortified capital. Book II designs it room by room; Book XIII plans how to take someone else's.",
        "patterns": [r"\bforts?\b", r"\bfortress(?:es)?\b", r"\bcitadel\b", r"\bstronghold\b"],
    },
    {
        "id": "punishment",
        "term": "Punishment",
        "sanskrit": "danda",
        "group": "law",
        "gloss": "The rod. Kautilya argues that justice is neither cruelty nor softness: a king who punishes badly destroys the very people who hold him up.",
        "patterns": [r"\bpunishments?\b", r"\bfines?\b", r"\btorture\b", r"\bamercement\b"],
    },
    {
        "id": "law",
        "term": "Law",
        "sanskrit": "vyavahara / dharma",
        "group": "law",
        "gloss": "Book III is a legal code: marriage, inheritance, debt, slaves, assault, contracts. Dharma here is procedure as much as virtue.",
        "patterns": [r"\blaws?\b", r"\bjustice\b", r"\bdharma\b", r"\blawful\b"],
    },
    {
        "id": "dharma",
        "term": "Dharma",
        "sanskrit": "dharma",
        "group": "philosophy",
        "gloss": "Duty, right order, and the standard a king is measured against. It sits beside artha (gain) and kama (desire) as one of the three aims of life.",
        "patterns": [r"\bdharma\b", r"\brighteous(?:ness)?\b"],
    },
    {
        "id": "artha",
        "term": "Artha",
        "sanskrit": "artha",
        "group": "philosophy",
        "gloss": "Livelihood, wealth, and the material success of a kingdom. The title of the book is the science of this: how a state is acquired and kept.",
        "patterns": [r"\bartha\b", r"\bwealth\b", r"\bacquisition\b"],
    },
    {
        "id": "enemy",
        "term": "Enemy",
        "sanskrit": "ari",
        "group": "diplomacy",
        "gloss": "The neighbor whose territory touches yours. In the circle of kings he is the first ring, and most foreign policy is written against him.",
        "patterns": [r"\benemies\b", r"\benemy\b", r"\bfoes?\b"],
    },
    {
        "id": "ally",
        "term": "Ally",
        "sanskrit": "mitra",
        "group": "diplomacy",
        "gloss": "The friend beyond the enemy. Alliances are contracts with a shelf life: Kautilya ranks them by whether they grow the kingdom or only postpone a loss.",
        "patterns": [r"\ballies\b", r"\bally\b", r"\bfriends?\b", r"\balliance\b"],
    },
    {
        "id": "peace",
        "term": "Peace",
        "sanskrit": "sandhi",
        "group": "diplomacy",
        "gloss": "One of the six measures. Peace is a treaty made from strength or from weakness, and the text is suspicious of both.",
        "patterns": [r"\bpeace\b", r"\btreat(?:y|ies)\b", r"\bagreement of peace\b"],
    },
    {
        "id": "war",
        "term": "War",
        "sanskrit": "vigraha",
        "group": "war",
        "gloss": "Open conflict, and also the preparation for it: marches, camps, battle arrays, sieges. Book X is the field manual; Books VII and XIII are the politics around it.",
        "patterns": [r"\bwars?\b", r"\bbattle\b", r"\bfight(?:ing)?\b", r"\binvasion\b", r"\bsiege\b"],
    },
    {
        "id": "mandala",
        "term": "Circle of kings",
        "sanskrit": "rajamandala",
        "group": "diplomacy",
        "gloss": "The geometric foreign policy of the book. Around the conqueror stand the enemy, the ally, the enemy's ally, and the neutral — a ring of interests, not a map of friends.",
        "patterns": [r"\bcircle of kings\b", r"\bmandala\b", r"\bconqueror\b", r"\bmiddle king\b", r"\bneutral king\b"],
    },
    {
        "id": "village",
        "term": "Village",
        "sanskrit": "grama",
        "group": "administration",
        "gloss": "The unit of settlement and tax. Superintendents count people, fields, pastures, and what each village owes.",
        "patterns": [r"\bvillages?\b"],
    },
    {
        "id": "agriculture",
        "term": "Agriculture",
        "sanskrit": "sita",
        "group": "administration",
        "gloss": "Crown land, irrigation, crops, and the superintendent who makes the countryside produce. Food is strategy.",
        "patterns": [r"\bagricultur(?:e|al)\b", r"\bcrops?\b", r"\birrigation\b", r"\bfarmers?\b", r"\bhusbandmen\b"],
    },
    {
        "id": "trade",
        "term": "Trade",
        "sanskrit": "vanikpatha",
        "group": "administration",
        "gloss": "Commerce, tolls, weights, and the superintendent of markets. The state prices goods, watches merchants, and takes a cut at the gate.",
        "patterns": [r"\bmerchants?\b", r"\bcommerce\b", r"\btrade\b", r"\btolls?\b", r"\bmarkets?\b"],
    },
    {
        "id": "mine",
        "term": "Mines",
        "sanskrit": "khani",
        "group": "administration",
        "gloss": "Mines and metals sit under the treasury. Gold, silver, and gems are inventoried like weapons.",
        "patterns": [r"\bmines?\b", r"\bmining\b", r"\bgoldsmith\b", r"\bgems?\b"],
    },
    {
        "id": "elephant",
        "term": "Elephant",
        "sanskrit": "hasti",
        "group": "war",
        "gloss": "The prestige arm of the fourfold army, with its own forests, trainers, and superintendent. Losing elephants is a strategic event.",
        "patterns": [r"\belephants?\b"],
    },
    {
        "id": "horse",
        "term": "Horse",
        "sanskrit": "asva",
        "group": "war",
        "gloss": "Cavalry and chariot teams. Breed, training, and the stable are offices of state.",
        "patterns": [r"\bhorses?\b", r"\bcavalry\b", r"\bchariots?\b"],
    },
    {
        "id": "calamity",
        "term": "Calamity",
        "sanskrit": "vyasana",
        "group": "philosophy",
        "gloss": "A vice or a disaster that attacks one of the seven elements of the state. Book VIII ranks which calamity is worse — a corrupt minister, an empty treasury, a disloyal army.",
        "patterns": [r"\bcalamit(?:y|ies)\b", r"\bvices?\b", r"\bmisfortunes?\b"],
    },
    {
        "id": "harem",
        "term": "Harem",
        "sanskrit": "antahpura",
        "group": "sovereignty",
        "gloss": "The inner chambers. Queens, princes, and attendants are a security problem: poison, succession, and the king's own body.",
        "patterns": [r"\bharem\b", r"\bqueens?\b", r"\bwomen of the palace\b"],
    },
    {
        "id": "corporation",
        "term": "Corporation",
        "sanskrit": "sangha",
        "group": "diplomacy",
        "gloss": "Guilds and tribal republics that act as political bodies. Book XI asks how a king deals with a people who deliberate as a group rather than obey a single court.",
        "patterns": [r"\bcorporations?\b", r"\bguilds?\b", r"\bsamgha\b", r"\bsangha\b"],
    },
    {
        "id": "secret",
        "term": "Secret means",
        "sanskrit": "aupanishadika",
        "group": "intelligence",
        "gloss": "Book XIV: occult and covert recipes the tradition records — fire, poison, and deception. Read them as part of the text's theory of hidden power, and as a historical document, not a manual.",
        "patterns": [r"\bsecret means\b", r"\boccult\b", r"\bincantations?\b", r"\bcharms?\b"],
    },
    {
        "id": "science",
        "term": "Sciences",
        "sanskrit": "vidya",
        "group": "philosophy",
        "gloss": "Anvikshiki (critical inquiry), the three Vedas, varta (economy), and dandaniti (the science of government). The king is told to study all four.",
        "patterns": [r"\bsciences?\b", r"\bphilosophy\b", r"\banvikshiki\b", r"\bveda(?:s)?\b"],
    },
]


def clean_text(text: str) -> str:
    text = text.replace("\xa0", " ")
    text = text.replace("\u00ad", "")
    for src, dst in CHAR_MAP.items():
        text = text.replace(src, dst)
    text = text.replace("\u00d3", "O")
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"(\w)-\s+(\w)", r"\1-\2", text)
    text = re.sub(r"\s+([,.;:?!)\]])", r"\1", text)
    text = re.sub(r"([(\[])\s+", r"\1", text)
    text = re.sub(r"\s+-\s+", " — ", text)
    return text.strip()


SMALL_WORDS = {"of", "the", "and", "a", "an", "in", "on", "or", "to", "for", "by", "with", "from"}


def soften_smallcaps(text: str) -> str:
    """The HTML edition sets the first word in capitals, standing in for printed small caps."""
    return re.sub(
        r"^([\"'\u201c\u2018]*)([A-Z]{2,})\b",
        lambda m: m.group(1) + m.group(2).capitalize(),
        text,
    )


def polish_title(text: str) -> str:
    text = re.split(r"\s+in the Section\b", text, maxsplit=1, flags=re.IGNORECASE)[0]
    for mark in ('"', "\u201c", "\u201d"):
        text = text.replace(mark, " ")
    text = re.sub(r"\s+", " ", text).strip(" .,;:'\u2018\u2019")
    text = title_case(text)
    text = re.sub(r"\.\s+", "; ", text)
    return text


def title_case(text: str) -> str:
    words = clean_text(text).strip(" .;").split()
    out = []
    for i, word in enumerate(words):
        core = word.strip(",.;:")
        letters = [c for c in core if c.isalpha()]
        upperish = bool(letters) and sum(c.isupper() for c in letters) / len(letters) > 0.7
        if upperish or core.islower():
            base = core.lower()
            if i and base in SMALL_WORDS:
                shown = base
            else:
                shown = base[:1].upper() + base[1:]
            word = word.replace(core, shown) if core else word
        out.append(word)
    return " ".join(out).strip(" .,;:")


COLOPHON_TITLE_RE = re.compile(
    r"Thus ends(?: the)? Chapter\s+[IVXLCDM]+\s*[,.]?\s*(.+?)\s+in Book\b",
    re.IGNORECASE,
)


def render_inline(node) -> str:
    """Turn a tag's children into plain text, marking italics with asterisks later stripped to a side channel."""
    parts: list[str] = []

    def walk(n):
        if isinstance(n, NavigableString):
            parts.append(str(n))
            return
        if not isinstance(n, Tag):
            return
        name = n.name.lower()
        if name in {"script", "style"}:
            return
        if name == "br":
            parts.append(" ")
            return
        if name in {"i", "em"}:
            parts.append("«")
            for c in n.children:
                walk(c)
            parts.append("»")
            return
        for c in n.children:
            walk(c)

    walk(node)
    raw = "".join(parts)
    raw = clean_text(raw)
    italics = re.findall(r"«([^»]+)»", raw)
    plain = re.sub(r"«([^»]*)»", r"\1", raw)
    plain = clean_text(plain)
    return plain, [clean_text(i) for i in italics if clean_text(i)]


CHAPTER_RE = re.compile(
    r"^CHAPTER\s+([IVXLCDM]+)\.?\s*(.*)$",
    re.IGNORECASE,
)
END_RE = re.compile(r"^\[?\s*Thus ends(?: the)? Chapter\b", re.IGNORECASE)
BOOK_HEADER_RE = re.compile(r"^BOOK\s+[IVXLCDM]+\.?\s", re.IGNORECASE)


def is_chapter_heading(plain: str) -> re.Match | None:
    compact = re.sub(r"\s+", " ", plain).strip()
    # Headings are short and shouty.
    if len(compact) > 320:
        return None
    return CHAPTER_RE.match(compact)


ROMAN = {
    "I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9,
    "X": 10, "XI": 11, "XII": 12, "XIII": 13, "XIV": 14, "XV": 15, "XVI": 16, "XVII": 17,
    "XVIII": 18, "XIX": 19, "XX": 20, "XXI": 21, "XXII": 22, "XXIII": 23, "XXIV": 24,
    "XXV": 25, "XXVI": 26, "XXVII": 27, "XXVIII": 28, "XXIX": 29, "XXX": 30, "XXXI": 31,
    "XXXII": 32, "XXXIII": 33, "XXXIV": 34, "XXXV": 35, "XXXVI": 36,
}


def roman_to_int(s: str) -> int:
    return ROMAN[s.upper()]


def parse_book(path: Path, number: int, title: str) -> dict:
    raw = path.read_bytes().decode("windows-1252")
    # Broken tags like `<P>CHAPTER I.</B> <B>TITLE</B></P>` hide the title from the parser.
    raw = re.sub(r"(CHAPTER\s+[IVXLCDM]+\.?)\s*</[Bb]>", r"\1", raw, flags=re.IGNORECASE)
    soup = BeautifulSoup(raw, "html.parser")
    body = soup.body or soup

    blocks = []
    for p in body.find_all("p"):
        plain, italics = render_inline(p)
        if not plain:
            continue
        if plain in {"*", "~~~~~"}:
            continue
        blocks.append({"text": plain, "italics": italics})

    chapters = []
    current = None
    preamble = []

    for block in blocks:
        m = is_chapter_heading(block["text"])
        if m and not BOOK_HEADER_RE.match(block["text"]):
            if current:
                chapters.append(current)
            label = m.group(1).upper()
            name = clean_text(m.group(2) or "")
            name = name.strip(" .")
            current = {
                "roman": label,
                "number": roman_to_int(label) if label in ROMAN else len(chapters) + 1,
                "title": name or "Untitled",
                "passages": [],
            }
            continue
        if current is None:
            preamble.append(block)
            continue
        if END_RE.match(block["text"]):
            current["closing"] = block["text"]
            found = COLOPHON_TITLE_RE.search(block["text"])
            if found:
                current["colophon"] = clean_text(found.group(1).strip(" \"'\u201c\u201d\u2018\u2019"))
            chapters.append(current)
            current = None
            continue
        # Skip pure book-banner lines that sit inside a chapter (contents lists).
        current["passages"].append(block)

    if current:
        chapters.append(current)

    # If the first "chapter" is actually the work's table of contents (Book I only),
    # keep it — it is the traditional opening, "The Life of a King".
    passages_out = []
    chapters_out = []
    for ch in chapters:
        ch_passages = []
        seq = 0
        for block in ch["passages"]:
            text = block["text"]
            if len(text) < 2:
                continue
            # Drop running headers that repeat the book title.
            if BOOK_HEADER_RE.match(text) and len(text) < 80:
                continue
            seq += 1
            pid = f"{number}.{ch['number']}.{seq}"
            ch_passages.append(
                {
                    "id": pid,
                    "n": seq,
                    "text": soften_smallcaps(text),
                    "italics": block["italics"],
                }
            )
            passages_out.append(pid)
        heading = ch["title"] if ch["title"] != "Untitled" else ""
        colophon = ch.get("colophon") or ""
        # Colophons are usually the best title, unless a broken quotation mark cut them short.
        if heading and colophon:
            chosen = colophon if len(colophon) >= len(heading) - 8 else heading
        else:
            chosen = colophon or heading or "Untitled"
        chapters_out.append(
            {
                "number": ch["number"],
                "roman": ch["roman"],
                "title": polish_title(chosen),
                "closing": ch.get("closing", ""),
                "passages": ch_passages,
            }
        )

    return {
        "number": number,
        "roman": ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"][number],
        "title": title,
        "preamble": [b["text"] for b in preamble][:8],
        "chapters": chapters_out,
    }


def fold(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return text.lower()


def compile_patterns():
    compiled = []
    for concept in CONCEPTS:
        regs = [re.compile(p, re.IGNORECASE) for p in concept["patterns"]]
        compiled.append((concept, regs))
    figure_regs = [
        (name, re.compile(rf"\b{needle}" if needle.endswith("dant") else rf"\b{needle}\b"))
        for name, needle in FIGURES
    ]
    return compiled, figure_regs


def annotate(books, compiled, figure_regs):
    """Attach concept and figure hits to each passage. Mutates in place."""
    concept_counts = {c["id"]: 0 for c in CONCEPTS}
    figure_counts = {name: 0 for name, _needle in FIGURES}
    pair_counts: dict[tuple[str, str], int] = {}

    for book in books:
        for ch in book["chapters"]:
            for passage in ch["passages"]:
                text = passage["text"]
                hits = []
                for concept, regs in compiled:
                    if any(r.search(text) for r in regs):
                        hits.append(concept["id"])
                        concept_counts[concept["id"]] += 1
                passage["concepts"] = hits
                folded = fold(text)
                figs = [name for name, reg in figure_regs if reg.search(folded)]
                passage["figures"] = figs
                for name in figs:
                    figure_counts[name] += 1
                for i, a in enumerate(hits):
                    for b in hits[i + 1 :]:
                        key = tuple(sorted((a, b)))
                        pair_counts[key] = pair_counts.get(key, 0) + 1

    edges = [
        {"source": a, "target": b, "weight": w}
        for (a, b), w in pair_counts.items()
        if w >= 8
    ]
    edges.sort(key=lambda e: -e["weight"])
    return concept_counts, figure_counts, edges[:80]


BOOK_XIV_NOTE = (
    "Book XIV, Secret Means, is a catalogue of covert prescriptions: toxic preparations, "
    "staged wonders, and countermeasures. This research desk keeps the chapter map and "
    "does not reproduce those recipes."
)

BOOK_XIV_CHAPTERS = {
    1: "The chapter inventories covert ways to harm an enemy, framed as a last resort of secret statecraft. The prescriptions themselves are not included here.",
    2: "The chapter describes staged wonders and tricks meant to impress or mislead a court. The procedures are not included here.",
    3: "The chapter mixes ritual claims with medicinal applications. Those instructions are not included here.",
    4: "The chapter turns to remedies said to answer an enemy's poisons. The formulas are not included here.",
}


def hold_back_secret_means(books):
    """Keep Book XIV's place in the treatise without republishing its recipes."""
    for book in books:
        if book["number"] != 14:
            continue
        book["held"] = True
        book["hold_note"] = BOOK_XIV_NOTE
        for ch in book["chapters"]:
            note = BOOK_XIV_CHAPTERS.get(ch["number"], BOOK_XIV_NOTE)
            ch["passages"] = [
                {
                    "id": f"14.{ch['number']}.1",
                    "n": 1,
                    "text": note,
                    "italics": [],
                    "held": True,
                }
            ]


def main():
    books = []
    for number, title in BOOKS:
        path = SOURCE / f"book{number:02d}.htm"
        print(f"parsing {path.name}")
        books.append(parse_book(path, number, title))

    hold_back_secret_means(books)
    compiled, figure_regs = compile_patterns()
    concept_counts, figure_counts, edges = annotate(books, compiled, figure_regs)

    passage_count = sum(len(ch["passages"]) for b in books for ch in b["chapters"])
    chapter_count = sum(len(b["chapters"]) for b in books)
    word_count = sum(
        len(p["text"].split())
        for b in books
        for ch in b["chapters"]
        for p in ch["passages"]
    )

    concepts_out = []
    for c in CONCEPTS:
        concepts_out.append(
            {
                "id": c["id"],
                "term": c["term"],
                "sanskrit": c["sanskrit"],
                "group": c["group"],
                "gloss": c["gloss"],
                "count": concept_counts[c["id"]],
            }
        )

    data = {
        "meta": {
            "title": "Kautilya's Arthashastra",
            "translation": "R. Shamasastry, 1915",
            "source": "https://www.franpritchett.com/00litlinks/kautilya/",
            "note": "English translation by R. Shamasastry (Mysore, 1915), a public-domain text. Transcribed from the Project South Asia HTML edition preserved by Frances W. Pritchett. Passage numbers (book.chapter.paragraph) are an index added for this research desk; they are not Kautilya's sutra numbers. Book XIV is summarized rather than reproduced.",
            "books": len(books),
            "chapters": chapter_count,
            "passages": passage_count,
            "words": word_count,
        },
        "concepts": concepts_out,
        "edges": edges,
        "figures": [{"name": name, "count": figure_counts[name]} for name, _needle in FIGURES if figure_counts[name]],
        "books": books,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False)
    OUT.write_text(payload, encoding="utf-8")
    (ROOT / "data" / "corpus.js").write_text("window.ARTHA = " + payload + ";\n", encoding="utf-8")
    print(f"books={len(books)} chapters={chapter_count} passages={passage_count} words={word_count}")
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
    # sanity: print chapter titles of book 1
    for ch in books[0]["chapters"]:
        print(f"  I.{ch['number']} {ch['title']} ({len(ch['passages'])} passages)")


if __name__ == "__main__":
    main()
