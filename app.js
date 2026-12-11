const STORE = "artha-desk-notes-v1";

const BLURBS = {
  1: "How a king is educated, staffed, tested, and kept alive.",
  2: "The offices that run villages, forts, mines, markets, stables, and the treasury.",
  3: "Marriage, inheritance, debt, labor, assault, and the courtroom.",
  4: "Policing, calamity, and the removal of people who prey on the state.",
  5: "Punishment, emergency finance, and how a minister behaves at court.",
  6: "The seven limbs of a kingdom, and the difference between peace and exertion.",
  7: "The long argument about when to ally, wait, march, or fight.",
  8: "Which disaster is worse when several strike at once.",
  9: "Power, season, troops, and the doubts before a campaign.",
  10: "Camps, marches, arrays, and the day of battle.",
  11: "Guilds and republics: a people who decide together.",
  12: "Survival when the other king is stronger.",
  13: "Sowing discord, and taking a fortified city.",
  14: "Covert prescriptions. This desk keeps the map and leaves the recipes out.",
  15: "How the treatise names its own methods.",
};

const LIMBS = [
  ["king", "King", "svamin", "The person everything else is arranged around."],
  ["minister", "Minister", "amatya", "The officers who actually do the work."],
  ["village", "Territory", "janapada", "Land, people, and the villages that feed the rest."],
  ["fort", "Fort", "durga", "The fortified capital, built and later besieged."],
  ["treasury", "Treasury", "kosa", "Revenue, stores, mines, and accounts."],
  ["army", "Army", "danda", "Force: troops in the field and punishment at home."],
  ["ally", "Ally", "mitra", "The friend beyond the enemy. A limb, not a sentiment."],
];

const MEASURES = [
  ["Peace", "sandhi", "A treaty, made from strength or from need.", "peace"],
  ["War", "vigraha", "Open conflict, after the other five have been weighed.", "war"],
  ["Staying quiet", "asana", "Waiting when neither peace nor war improves your position.", "mandala"],
  ["Marching", "yana", "Setting out because the season, the enemy, and the rear allow it.", "war"],
  ["Shelter", "samsraya", "Joining a stronger king when you cannot stand alone.", "ally"],
  ["Double policy", "dvaidhibhava", "Peace with one neighbor and war with another.", "mandala"],
];

const GROUP_COLOR = {
  sovereignty: "#8c3014",
  administration: "#1e4a43",
  law: "#7a4a28",
  diplomacy: "#1e3a5f",
  war: "#6b2d3c",
  intelligence: "#3f3a4a",
  philosophy: "#8d5b12",
};

const state = {
  data: null,
  byId: new Map(),
  order: [],
  notes: [],
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function num(n) {
  return Number(n).toLocaleString("en-US");
}

function escapeReg(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function queryTerms(q) {
  const terms = [];
  const re = /"([^"]+)"|(\S+)/g;
  let match;
  while ((match = re.exec(q || ""))) terms.push((match[1] || match[2]).toLowerCase());
  return terms.filter((term) => term.length > 1);
}

function highlight(text, query) {
  const terms = queryTerms(query);
  const safe = esc(text);
  if (!terms.length) return safe;
  const re = new RegExp("\\b(" + terms.map(escapeReg).join("|") + ")\\b", "gi");
  return safe.replace(re, "<mark>$1</mark>");
}

function matches(text, terms) {
  return terms.every((term) => new RegExp("\\b" + escapeReg(term) + "\\b", "i").test(text));
}

function parseHash() {
  const raw = (location.hash || "#/").replace(/^#/, "");
  const [path, query = ""] = raw.split("?");
  return {
    parts: path.split("/").filter(Boolean),
    params: new URLSearchParams(query),
  };
}

function bookByNumber(n) {
  return state.data.books.find((book) => book.number === Number(n));
}

function conceptById(id) {
  return state.data.concepts.find((concept) => concept.id === id);
}

function citation(passage) {
  return `Kautilya, Arthashastra ${passage.id} (tr. Shamasastry, 1915)`;
}

function noteFor(id) {
  return state.notes.find((note) => note.passage_id === id);
}

function loadNotes() {
  try {
    state.notes = JSON.parse(localStorage.getItem(STORE) || "[]");
    if (!Array.isArray(state.notes)) state.notes = [];
  } catch {
    state.notes = [];
  }
}

function persistNotes() {
  localStorage.setItem(STORE, JSON.stringify(state.notes));
  const pill = document.querySelector("#note-count");
  if (pill) pill.textContent = String(state.notes.length);
}

function upsertNote(passage, note, tags) {
  const existing = noteFor(passage.id);
  const row = {
    passage_id: passage.id,
    citation: citation(passage),
    book: passage.book,
    chapter: passage.chapter,
    paragraph: passage.n,
    note: note || "",
    tags: tags || "",
    saved_at: new Date().toISOString(),
  };
  if (existing) Object.assign(existing, row);
  else state.notes.unshift(row);
  persistNotes();
}

function sqlLiteral(value) {
  return "'" + String(value ?? "").replaceAll("'", "''") + "'";
}

function notesToSql(notes) {
  const lines = [
    "-- Chanakya niti",
    "-- Notes kept while reading Shamasastry's 1915 translation.",
    "CREATE TABLE passage_note (",
    "  passage_id TEXT PRIMARY KEY,",
    "  citation TEXT NOT NULL,",
    "  book INTEGER NOT NULL,",
    "  chapter INTEGER NOT NULL,",
    "  paragraph INTEGER NOT NULL,",
    "  note TEXT,",
    "  tags TEXT,",
    "  saved_at TEXT NOT NULL",
    ");",
    "",
  ];
  notes.forEach((note) => {
    lines.push(
      "INSERT INTO passage_note (passage_id, citation, book, chapter, paragraph, note, tags, saved_at) VALUES (" +
        [
          sqlLiteral(note.passage_id),
          sqlLiteral(note.citation),
          Number(note.book),
          Number(note.chapter),
          Number(note.paragraph),
          sqlLiteral(note.note),
          sqlLiteral(note.tags),
          sqlLiteral(note.saved_at),
        ].join(", ") +
        ");"
    );
  });
  return lines.join("\n");
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function chips(passage) {
  const concepts = (passage.concepts || [])
    .map((id) => {
      const concept = conceptById(id);
      return concept
        ? `<a class="chip" href="#/learn/${id}">${esc(concept.term)}</a>`
        : "";
    })
    .join("");
  const figures = (passage.figures || [])
    .map((name) => `<a class="chip fig" href="#/learn/find?q=${encodeURIComponent(name)}">${esc(name)}</a>`)
    .join("");
  return concepts || figures ? `<div class="chips">${concepts}${figures}</div>` : "";
}

function passageCard(passage, query) {
  const kept = noteFor(passage.id) ? " is-kept" : "";
  const open = parseHash().parts[0] === "p" && parseHash().parts[1] === passage.id ? " is-open" : "";
  return `<article class="passage${kept}${open}" id="passage-${passage.id.replaceAll(".", "-")}">
    <a class="pid" href="#/p/${passage.id}">${esc(passage.id)}</a>
    <div>
      <p>${highlight(passage.text, query)}</p>
      ${chips(passage)}
    </div>
  </article>`;
}

function readingPlace(route) {
  const head = route.parts[0];
  if (head === "read") return { book: Number(route.parts[1]), chapter: Number(route.parts[2]) };
  if ((head === "p" || head === "draw") && route.parts[1]) {
    const [book, chapter] = route.parts[1].split(".");
    return { book: Number(book), chapter: Number(chapter) };
  }
  return null;
}

function bookIndex() {
  const books = state.data.books.map((book) => `<a class="book-link" href="#/read/${book.number}/1">
      <strong>${esc(book.roman)}</strong>
      <span>
        <b>${esc(book.title)}</b>
        <small>${book.chapters.length} ${book.chapters.length === 1 ? "chapter" : "chapters"}</small>
      </span>
    </a>`).join("");
  return `<p class="side-label">The fifteen books</p>
    <p class="side-hint">Choose a book. Its chapters replace this list.</p>
    ${books}`;
}

function chapterIndex(bookNo, chapterNo) {
  const book = bookByNumber(bookNo);
  if (!book) return bookIndex();
  const chapter = book.chapters.find((item) => item.number === chapterNo) || book.chapters[0];
  const index = Math.max(0, book.chapters.indexOf(chapter));
  const pct = Math.round(((index + 1) / book.chapters.length) * 100);
  const strip = state.data.books.map((item) => {
    const on = item.number === book.number ? " is-on" : "";
    const dest = item.number === book.number ? chapter.number : 1;
    return `<a class="spine${on}" href="#/read/${item.number}/${dest}" title="Book ${esc(item.roman)}. ${esc(item.title)}">${esc(item.roman)}</a>`;
  }).join("");
  const chapters = book.chapters.map((item) => {
    const on = item.number === chapter.number ? " is-on" : "";
    const past = item.number < chapter.number ? " is-past" : "";
    return `<a class="chapter-link${on}${past}" href="#/read/${book.number}/${item.number}">
      <strong>${String(item.number).padStart(2, "0")}</strong>
      <span>${esc(item.title)}</span>
    </a>`;
  }).join("");
  return `<div class="rail-head">
      <a class="back-books" href="#/">← All books</a>
      <div class="open-book">
        <span class="open-roman">${esc(book.roman)}</span>
        <div>
          <p class="side-label">This book</p>
          <strong>${esc(book.title)}</strong>
          <p class="open-place">Chapter ${chapter.number} of ${book.chapters.length}</p>
        </div>
      </div>
      <div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
      <p class="side-label">Switch book</p>
      <div class="book-strip">${strip}</div>
      <p class="side-label">Chapters in this book</p>
    </div>
    <nav class="chapter-list" aria-label="Chapters">${chapters}</nav>`;
}

function sidebar(route) {
  const head = route.parts[0];
  if (!head || head === "learn" || head === "field" || head === "concept" || head === "search") return "";
  const place = readingPlace(route);
  if (!place) return bookIndex();
  return chapterIndex(place.book, place.chapter);
}

function learnPath(route, extra) {
  const params = new URLSearchParams(route.params);
  params.delete("p");
  Object.entries(extra || {}).forEach(([key, value]) => {
    if (value) params.set(key, value);
    else params.delete(key);
  });
  const id = route.parts[1] || "";
  const path = id ? `/learn/${id}` : "/learn";
  const query = params.toString();
  return `#${path}${query ? `?${query}` : ""}`;
}

function learnGraph(activeId, hotIds, bookNo) {
  const concepts = state.data.concepts;
  const groups = ["sovereignty", "law", "administration", "intelligence", "diplomacy", "philosophy", "war"]
    .filter((group) => concepts.some((concept) => concept.group === group));
  const pos = {};
  groups.forEach((group, groupIndex) => {
    concepts.filter((concept) => concept.group === group).forEach((concept, index) => {
      pos[concept.id] = { x: 24 + groupIndex * 146, y: 54 + index * 72 };
    });
  });
  const focus = Boolean(activeId || hotIds.size);
  const edges = state.data.edges.filter((edge) => edge.weight >= 36 && pos[edge.source] && pos[edge.target]);
  const max = Math.max(1, ...edges.map((edge) => edge.weight));
  const lines = edges.map((edge) => {
    const touching = edge.source === activeId || edge.target === activeId;
    if (activeId && !touching) return "";
    const a = pos[edge.source];
    const b = pos[edge.target];
    const opacity = activeId ? 0.35 + (edge.weight / max) * 0.55 : 0.18 + (edge.weight / max) * 0.35;
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#e7b39a" stroke-opacity="${opacity.toFixed(2)}" stroke-width="${(touching ? 2.4 : 1).toFixed(1)}"/>`;
  }).join("");
  const nodes = concepts.map((concept) => {
    const p = pos[concept.id];
    const on = concept.id === activeId;
    const hot = hotIds.has(concept.id);
    const dim = focus && !on && !hot ? " is-dim" : "";
    const radius = Math.min(12, 4 + Math.sqrt(concept.count) * 0.28) + (on ? 3 : 0);
    const fill = on ? "#b8431f" : GROUP_COLOR[concept.group];
    const href = `#/learn/${concept.id}${bookNo ? `?book=${bookNo}` : ""}`;
    return `<a class="${dim}" href="${href}">
      <circle cx="${p.x}" cy="${p.y}" r="${radius.toFixed(1)}" fill="${fill}"/>
      <text x="${p.x + 16}" y="${p.y + 4}" font-size="13" fill="${dim ? "#8a7d6e" : "#1b1612"}">${esc(concept.term)}</text>
    </a>`;
  }).join("");
  const heads = groups.map((group, index) =>
    `<text x="${24 + index * 146}" y="24" font-size="10" fill="#8a7d6e" letter-spacing="1.4">${esc(group.toUpperCase())}</text>`
  ).join("");
  return `<svg class="learn-svg" viewBox="0 0 1040 500" role="img" aria-label="Ideas in the Arthashastra">${lines}${heads}${nodes}</svg>`;
}

function lessonPanel(route, concept, entries) {
  const bookNo = Number(route.params.get("book") || 0);
  const openId = route.params.get("p") || "";
  const q = route.params.get("q") || "";
  const open = openId ? state.byId.get(openId) : null;
  if (!concept && !q) {
    const steps = LIMBS.map(([id, term, sanskrit, line], index) =>
      `<a href="#/learn/${id}"><b>${index + 1}</b><span><strong>${esc(term)}</strong><em>${esc(sanskrit)}</em>${esc(line)}</span></a>`
    ).join("");
    return `<p class="kicker">A way in</p>
      <h2>Learn the state before the chapters</h2>
      <p class="lesson-lead">A kingdom here is seven parts. Lose one and the others start to fail. Start at the king, then follow the line the map draws.</p>
      <div class="limb-path">${steps}</div>`;
  }
  const title = concept ? concept.term : q;
  const neighbors = concept
    ? state.data.edges
      .filter((edge) => edge.source === concept.id || edge.target === concept.id)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5)
      .map((edge) => {
        const other = conceptById(edge.source === concept.id ? edge.target : edge.source);
        return other ? `<a class="chip" href="#/learn/${other.id}">${esc(other.term)}</a>` : "";
      }).join("")
    : "";
  const shown = entries.slice(0, 5);
  const cards = shown.map((entry) => {
    const on = entry.passage.id === openId ? " is-on" : "";
    const params = new URLSearchParams(route.params);
    params.set("p", entry.passage.id);
    const id = route.parts[1] || "find";
    return `<a class="study-card${on}" href="#/learn/${id}?${params.toString()}">
      <em>${esc(entry.passage.id)} · Book ${esc(entry.book.roman)}</em>
      <p>${highlight(entry.passage.text.slice(0, 220), concept ? concept.term : q)}</p>
    </a>`;
  }).join("");
  const study = open ? `<article class="study-open">
      <p class="kicker">${esc(open.passage.id)} · ${esc(open.chapter.title)}</p>
      <p class="study-text">${highlight(open.passage.text, concept ? concept.term : q)}</p>
      ${chips(open.passage)}
      <div class="row-actions">
        <a class="btn" href="#/read/${open.book.number}/${open.chapter.number}">Read this chapter</a>
        <button class="btn solid" type="button" data-act="save" data-id="${esc(open.passage.id)}">${noteFor(open.passage.id) ? "Kept" : "Keep"}</button>
      </div>
    </article>` : "";
  const where = bookNo ? ` in Book ${bookByNumber(bookNo).roman}` : " across the treatise";
  return `${study}
    <p class="kicker">${concept ? esc(concept.group) : "Search"}</p>
    <h2>${esc(title)}</h2>
    ${concept ? `<p class="sanskrit">${esc(concept.sanskrit)}</p><p class="lesson-lead">${esc(concept.gloss)}</p>` : `<p class="lesson-lead">Every passage below uses this word. The map lights up the ideas that travel with it.</p>`}
    <p class="lesson-count">${num(entries.length)} passages${where}</p>
    ${neighbors ? `<p class="side-label">Study this next to</p><div class="chips">${neighbors}</div>` : ""}
    <div class="study-list">${cards || `<p class="empty">Nothing in this book uses that word. Clear the book filter.</p>`}</div>`;
}

function learnView(route) {
  const key = route.parts[0] === "learn" ? (route.parts[1] || "") : "";
  const concept = key && key !== "find" ? conceptById(key) : null;
  const q = route.params.get("q") || "";
  const bookNo = Number(route.params.get("book") || 0);
  const terms = concept ? [] : queryTerms(q);
  let entries = [];
  if (concept) {
    entries = state.order.filter((entry) => entry.passage.concepts.includes(concept.id) && (!bookNo || entry.book.number === bookNo));
  } else if (terms.length) {
    entries = state.order.filter((entry) => (!bookNo || entry.book.number === bookNo) && matches(entry.passage.text, terms));
  }
  entries.sort((a, b) => {
    const contents = (entry) => (entry.book.number === 1 && entry.chapter.number === 1 ? 1 : 0);
    return contents(a) - contents(b);
  });
  const hot = new Set();
  if (concept) {
    state.data.edges.forEach((edge) => {
      if (edge.source === concept.id) hot.add(edge.target);
      if (edge.target === concept.id) hot.add(edge.source);
    });
    hot.add(concept.id);
  } else {
    entries.slice(0, 80).forEach((entry) => entry.passage.concepts.forEach((id) => hot.add(id)));
  }
  const n = Number(route.params.get("n") || 0);
  const entry = entries.length ? entries[((n % entries.length) + entries.length) % entries.length] : null;
  const nextN = entries.length ? (n + 1) % entries.length : 0;
  const title = concept ? concept.term : q;
  const neighbors = concept
    ? state.data.edges
      .filter((edge) => edge.source === concept.id || edge.target === concept.id)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map((edge) => conceptById(edge.source === concept.id ? edge.target : edge.source))
      .filter(Boolean)
    : [];
  const card = entry ? `<article class="play-card" style="--accent:${limbHue(concept ? concept.id : "")}">
      <p class="play-kicker">${concept ? esc(concept.sanskrit) : "a word in the text"} · ${n + 1} of ${num(entries.length)}</p>
      <h2>${esc(title)}</h2>
      ${concept ? `<p class="play-gloss">${esc(concept.gloss)}</p>` : ""}
      <blockquote>${highlight(focusSentence(entry.passage.text, concept ? concept.term : q), concept ? concept.term : q)}</blockquote>
      <a class="play-cite" href="#/read/${entry.book.number}/${entry.chapter.number}">${esc(entry.passage.id)} · Book ${esc(entry.book.roman)} · ${esc(entry.chapter.title)}</a>
      <div class="play-actions">
        <a class="play-another" href="${learnPath(route, { n: String(nextN) })}">Another sentence</a>
        <button type="button" data-act="save" data-id="${esc(entry.passage.id)}">${noteFor(entry.passage.id) ? "Kept" : "Keep this"}</button>
      </div>
      ${neighbors.length ? `<p class="play-also">${neighbors.map((item) => `<a href="#/learn/${item.id}">${esc(item.term)}</a>`).join("")}</p>` : ""}
    </article>` : `<article class="play-card"><h2>${esc(title || "Touch the circle")}</h2><p class="play-gloss">Seven parts. Each one opens a sentence from the book.</p></article>`;
  const waiting = !concept && !terms.length;
  return `<section class="stage${waiting ? " is-waiting" : ""}">
      <div class="wheel-wrap">
        ${kingdomWheel(concept ? concept.id : "")}
        <p class="wheel-heart">${waiting ? "Niti" : esc(title)}</p>
      </div>
      ${waiting ? `<p class="niti-line">Chanakya’s niti, opened so anyone can learn it. Touch a part of the kingdom.</p>` : card}
    </section>`;
}

const LIMB_HUE = {
  king: "#ff6b3d",
  minister: "#ffc857",
  village: "#9ccc65",
  fort: "#ff8a5b",
  treasury: "#ffd54a",
  army: "#ff5d8f",
  ally: "#3ddecb",
};

function limbHue(id) {
  return LIMB_HUE[id] || "#ffb45a";
}

function focusSentence(text, term) {
  const repaired = text.replace(/\.\s+(?=[a-z])/g, " ");
  const pieces = repaired.split(/(?<=[.?!])\s+/).filter(Boolean);
  const needle = (term || "").toLowerCase();
  const hit = needle ? pieces.find((piece) => piece.toLowerCase().includes(needle)) : null;
  return hit || pieces[0] || repaired;
}

function kingdomWheel(activeId) {
  const cx = 260;
  const cy = 260;
  const radius = 168;
  const nodes = LIMBS.map(([id, term], index) => {
    const angle = -Math.PI / 2 + (index / LIMBS.length) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = cx + cos * radius;
    const y = cy + sin * radius;
    let anchor = "middle";
    let lx = cx + cos * (radius + 64);
    let ly = cy + sin * (radius + 64);
    if (cos > 0.45) {
      anchor = "start";
      lx = x + 50;
      ly = y;
    } else if (cos < -0.45) {
      anchor = "end";
      lx = x - 50;
      ly = y;
    }
    const on = id === activeId;
    return `<a href="#/learn/${id}" class="${on ? "is-on" : ""}">
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on ? 46 : 36}" fill="${limbHue(id)}"/>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" fill="#1b1612" font-size="20" font-family="Fraunces, Georgia, serif">${esc(term)}</text>
    </a>`;
  }).join("");
  return `<svg class="wheel" viewBox="-80 -70 680 660" role="img" aria-label="Seven parts of Chanakya’s kingdom">
      <circle cx="260" cy="260" r="168" fill="none" stroke="rgba(27,22,18,0.2)" stroke-width="1"/>
      <circle cx="260" cy="260" r="78" fill="none" stroke="rgba(27,22,18,0.12)"/>
      ${nodes}
    </svg>`;
}

function desk() {
  const meta = state.data.meta;
  const limbs = LIMBS.map(([id, term, sanskrit, line]) =>
    `<a href="#/concept/${id}"><strong>${esc(term)}</strong><em>${esc(sanskrit)}</em><span>${esc(line)}</span></a>`
  ).join("");
  const measures = MEASURES.map(([term, sanskrit, line, id]) =>
    `<a class="measure" href="#/concept/${id}"><strong>${esc(term)}</strong><em>${esc(sanskrit)}</em><span>${esc(line)}</span></a>`
  ).join("");
  const shelf = state.data.books.map((book) =>
    `<a class="book-card" href="#/read/${book.number}/1">
      <span class="roman">${esc(book.roman)}</span>
      <h3>${esc(book.title)}</h3>
      <p>${esc(BLURBS[book.number] || "")}</p>
      <span class="meta">${book.chapters.length} chapters</span>
    </a>`
  ).join("");
  return `<section class="hero">
      <p class="kicker">Chanakya · niti for everyone</p>
      <h1>Artha<em>shastra</em></h1>
      <p class="lede">Chanakya’s niti for acquiring and keeping a state, opened so anyone can learn it. Every paragraph has a code, every important word can be followed across all fifteen books, and anything you keep stays in a notebook on this computer.</p>
      <div class="hero-actions">
        <a class="btn solid" href="#/draw">Draw a passage</a>
        <a class="btn" href="#/read/1/1">Begin with Book I</a>
        <a class="btn" href="#/field">Open the field of ideas</a>
      </div>
    </section>
    <section class="stats">
      <div class="stat"><b>${num(meta.books)}</b><span>books</span></div>
      <div class="stat"><b>${num(meta.chapters)}</b><span>chapters</span></div>
      <div class="stat"><b>${num(meta.passages)}</b><span>citable passages</span></div>
      <div class="stat"><b>${num(meta.words)}</b><span>words in this translation</span></div>
    </section>
    <section class="panel">
      <h2>Seven limbs</h2>
      <p class="deck">Book VI says a kingdom is not a king alone. Kautilya names seven elements of sovereignty. Lose one, and the others start to fail. Click any limb to read every passage that touches it.</p>
      <div class="limb-wrap">
        ${limbSvg()}
        <div class="limb-list">${limbs}</div>
      </div>
    </section>
    <section class="panel">
      <h2>Six measures</h2>
      <p class="deck">Foreign policy, in this book, is a choice among six moves. The circle of kings — enemy, ally, enemy's ally, neutral — decides which move is even available.</p>
      <div class="measures">${measures}</div>
    </section>
    <section>
      <h2>The fifteen books</h2>
      <div class="shelf">${shelf}</div>
    </section>
    <section class="panel method">
      <div>
        <h2>How a passage is kept</h2>
        <p>Each paragraph is numbered book.chapter.paragraph. <span class="code">1.19.4</span> is Book I, chapter 19, the fourth paragraph. Those numbers belong to this desk. They are not Kautilya's sutra numbers, which this English edition does not print.</p>
        <p>Search for a word such as king, spy, or treasury and the desk gathers every passage where that word is doing work. Open one, write a note, and it is stored here in the browser as a row you can export as SQL or JSON.</p>
        <p>The text is R. Shamasastry's English translation, first published in Mysore in 1915 and now in the public domain. The transcription preserved by Frances W. Pritchett is the copy this desk was built from.</p>
      </div>
      <pre class="schema">CREATE TABLE passage_note (
  passage_id TEXT PRIMARY KEY,
  citation   TEXT NOT NULL,
  book       INTEGER NOT NULL,
  chapter    INTEGER NOT NULL,
  paragraph  INTEGER NOT NULL,
  note       TEXT,
  tags       TEXT,
  saved_at   TEXT NOT NULL
);</pre>
    </section>
    <p class="foot-note">${esc(meta.note)} Source: ${esc(meta.source)}</p>`;
}

function limbSvg() {
  const cx = 150;
  const cy = 150;
  const r = 112;
  const nodes = LIMBS.map(([id, term], i) => {
    const angle = -Math.PI / 2 + (i / LIMBS.length) * Math.PI * 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    return `<a href="#/concept/${id}">
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="28" fill="#fffaf3" stroke="#1b1612"/>
      <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="#1b1612">${esc(term)}</text>
    </a>`;
  }).join("");
  return `<svg class="limb-svg" viewBox="0 0 300 300" role="img" aria-label="Seven elements of sovereignty arranged in a circle">
    <circle cx="150" cy="150" r="78" fill="none" stroke="#c9b79d"/>
    <circle cx="150" cy="150" r="112" fill="none" stroke="#ddcfba"/>
    <text x="150" y="146" text-anchor="middle" font-family="Fraunces, serif" font-size="22" fill="#1b1612">artha</text>
    <text x="150" y="166" text-anchor="middle" font-size="10" fill="#8a7d6e">the state</text>
    ${nodes}
  </svg>`;
}

function readView(bookNo, chapterNo) {
  const book = bookByNumber(bookNo) || state.data.books[0];
  const chapter = book.chapters.find((item) => item.number === chapterNo) || book.chapters[0];
  const index = book.chapters.indexOf(chapter);
  const prev = book.chapters[index - 1];
  const next = book.chapters[index + 1];
  const held = book.held
    ? `<p class="held-note">${esc(book.hold_note)}</p>`
    : "";
  const numeral = String(chapter.number).padStart(2, "0");
  const turn = `<nav class="folio-turn">
      ${prev ? `<a href="#/read/${book.number}/${prev.number}"><em>Before</em>${esc(prev.title)}</a>` : `<span><em>Book ${esc(book.roman)}</em>Opens here</span>`}
      <b>${chapter.number}<small> / ${book.chapters.length}</small></b>
      ${next ? `<a class="turn-next" href="#/read/${book.number}/${next.number}"><em>After</em>${esc(next.title)}</a>` : `<span class="turn-next"><em>Book ${esc(book.roman)}</em>Closes here</span>`}
    </nav>`;
  return `<header class="folio">
      <div class="folio-num" aria-hidden="true">${numeral}</div>
      <p class="where"><a href="#/">Treatise</a> · Book ${esc(book.roman)} · ${esc(book.title)}</p>
      <h1>${esc(chapter.title)}</h1>
      <p class="blurb">${esc(BLURBS[book.number] || "")}</p>
      ${turn}
    </header>
    ${held}
    <div class="leaf">
      ${chapter.passages.map((passage) => passageCard(passage)).join("")}
      ${chapter.closing ? `<p class="colophon">${esc(chapter.closing)}</p>` : ""}
    </div>
    ${next ? `<a class="continue" href="#/read/${book.number}/${next.number}"><em>Continue</em><strong>${esc(next.title)}</strong><span>Chapter ${next.number}</span></a>` : ""}`;
}

function searchView(route) {
  const q = route.params.get("q") || "";
  const terms = queryTerms(q);
  const bookFilter = Number(route.params.get("book") || 0);
  const offset = Number(route.params.get("off") || 0);
  let hits = [];
  if (terms.length) {
    hits = state.order.filter((entry) => {
      if (bookFilter && entry.book.number !== bookFilter) return false;
      return matches(entry.passage.text, terms);
    });
  }
  const page = hits.slice(offset, offset + 24);
  const concept = state.data.concepts.find((item) => item.term.toLowerCase() === q.toLowerCase() || item.id === q.toLowerCase());
  const gloss = concept
    ? `<p class="gloss">${esc(concept.gloss)} <a href="#/concept/${concept.id}">Open the full trail →</a></p>`
    : "";
  const filters = [0, ...state.data.books.map((book) => book.number)].map((number) => {
    const params = new URLSearchParams(route.params);
    if (number) params.set("book", String(number));
    else params.delete("book");
    params.delete("off");
    const label = number ? bookByNumber(number).roman : "All";
    const on = number === bookFilter ? " is-on" : "";
    return `<a class="${on.trim()}" href="#/search?${params.toString()}">${label}</a>`;
  }).join("");
  const more = offset + 24 < hits.length
    ? `<p><a class="btn" href="#/search?${moreHref(route.params, offset + 24)}">Show the next 24</a></p>`
    : "";
  const body = !q
    ? `<p class="empty">Try king, minister, spy, treasury, elephant, or the name of a teacher such as Kautilya.</p>`
    : !terms.length
      ? `<p class="empty">Use a word of at least two letters.</p>`
      : hits.length
        ? page.map((entry) => {
            const book = entry.book;
            const chapter = entry.chapter;
            return `<a class="result" href="#/p/${entry.passage.id}">
              <span class="cite">${esc(entry.passage.id)}</span>
              <span> · Book ${esc(book.roman)}, ${esc(chapter.title)}</span>
              <p>${highlight(entry.passage.text, q)}</p>
            </a>`;
          }).join("") + more
        : `<p class="empty">Nothing in this translation matches “${esc(q)}”.</p>`;
  return `<header class="results-head">
      <p class="kicker">Search</p>
      <h1>${q ? esc(q) : "Find a word"}</h1>
      <p>${terms.length ? `${num(hits.length)} passage${hits.length === 1 ? "" : "s"}` : "The whole treatise, one word at a time."}</p>
      ${gloss}
      ${q ? `<div class="filters">${filters}</div>` : ""}
    </header>
    ${body}`;
}

function moreHref(params, offset) {
  const next = new URLSearchParams(params);
  next.set("off", String(offset));
  return next.toString();
}

function listPassages(entries, query) {
  return entries.map((entry) => {
    return `<a class="result" href="#/p/${entry.passage.id}">
      <span class="cite">${esc(entry.passage.id)}</span>
      <span> · ${esc(entry.chapter.title)}</span>
      <p>${highlight(entry.passage.text, query)}</p>
    </a>`;
  }).join("");
}

function conceptView(id, route) {
  const concept = conceptById(id);
  if (!concept) return `<p class="empty">This concept is not in the index.</p>`;
  const offset = Number(route.params.get("off") || 0);
  const entries = state.order.filter((entry) => entry.passage.concepts.includes(concept.id));
  const page = entries.slice(offset, offset + 20);
  const neighbors = state.data.edges
    .filter((edge) => edge.source === concept.id || edge.target === concept.id)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 8)
    .map((edge) => {
      const other = edge.source === concept.id ? edge.target : edge.source;
      const item = conceptById(other);
      return item ? `<a class="chip" href="#/concept/${item.id}">${esc(item.term)} · ${edge.weight}</a>` : "";
    }).join("");
  const more = offset + 20 < entries.length
    ? `<p><a class="btn" href="#/concept/${concept.id}?off=${offset + 20}">Show more</a></p>`
    : "";
  return `<header class="concept-hero">
      <p class="kicker">${esc(concept.group)}</p>
      <h1>${esc(concept.term)}</h1>
      <p class="sanskrit">${esc(concept.sanskrit)}</p>
      <p class="gloss">${esc(concept.gloss)}</p>
      <p>${num(entries.length)} passages</p>
      ${neighbors ? `<div class="related">${neighbors}</div>` : ""}
    </header>
    ${listPassages(page, concept.term)}
    ${more}`;
}

function figureView(name) {
  const entries = state.order.filter((entry) => (entry.passage.figures || []).includes(name));
  const figure = state.data.figures.find((item) => item.name === name);
  return `<header class="concept-hero">
      <p class="kicker">Named in the text</p>
      <h1>${esc(name)}</h1>
      <p class="gloss">${figure ? `${num(figure.count)} passages name ${esc(name)}. Teachers in this book are often quoted so Kautilya can disagree with them.` : ""}</p>
    </header>
    ${entries.length ? listPassages(entries.slice(0, 40), name) : `<p class="empty">No passages under this name.</p>`}`;
}

function fieldView() {
  const concepts = state.data.concepts;
  const groups = ["sovereignty", "law", "administration", "intelligence", "diplomacy", "philosophy", "war"]
    .filter((group) => concepts.some((concept) => concept.group === group));
  const pos = {};
  groups.forEach((group, groupIndex) => {
    const members = concepts.filter((concept) => concept.group === group);
    members.forEach((concept, index) => {
      pos[concept.id] = {
        x: 28 + groupIndex * 146,
        y: 58 + index * 74,
      };
    });
  });
  const edges = state.data.edges.filter((edge) => edge.weight >= 40 && pos[edge.source] && pos[edge.target]);
  const max = Math.max(...edges.map((edge) => edge.weight));
  const lines = edges.map((edge) => {
    const a = pos[edge.source];
    const b = pos[edge.target];
    const opacity = 0.12 + (edge.weight / max) * 0.45;
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#1b1612" stroke-opacity="${opacity.toFixed(2)}" stroke-width="${(1 + edge.weight / max * 2.4).toFixed(2)}"/>`;
  }).join("");
  const nodes = concepts.map((concept) => {
    const p = pos[concept.id];
    const radius = Math.min(13, 4.5 + Math.sqrt(concept.count) * 0.32);
    const color = GROUP_COLOR[concept.group] || "#1b1612";
    return `<a href="#/concept/${concept.id}">
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${radius.toFixed(1)}" fill="${color}"/>
      <text x="${(p.x + 18).toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="start" font-size="13" fill="#1b1612">${esc(concept.term)}</text>
    </a>`;
  }).join("");
  const heads = groups.map((group, index) =>
    `<text x="${28 + index * 146}" y="28" font-size="11" fill="#8a7d6e" letter-spacing="1.2">${esc(group.toUpperCase())}</text>`
  ).join("");
  const key = groups.map((group) =>
    `<div><span class="swatch" style="background:${GROUP_COLOR[group]}"></span>${esc(group)}</div>`
  ).join("");
  const figures = state.data.figures.map((figure) =>
    `<a href="#/figure/${encodeURIComponent(figure.name)}">${esc(figure.name)} <span>${figure.count}</span></a>`
  ).join("");
  return `<header class="read-head">
      <p class="kicker">How the ideas sit together</p>
      <h1>The field</h1>
      <p class="blurb">Each dot is a concept. Its size is how often the translation names it. A line means the two words share a passage again and again. This is a map of the book’s habits, not a drawing Kautilya made.</p>
    </header>
    <div class="field-layout">
      <svg class="field-svg" viewBox="0 0 1040 520">${lines}${heads}${nodes}</svg>
      <div>
        <div class="side-label">Clusters</div>
        <div class="group-key">${key}</div>
        <div class="side-label">Teachers and names</div>
        <div class="group-key">${figures}</div>
      </div>
    </div>`;
}

function drawView(id) {
  if (!id || !state.byId.has(id)) {
    const entry = state.order[Math.floor(Math.random() * state.order.length)];
    location.replace("#/draw/" + entry.passage.id);
    return `<p class="loading">Drawing…</p>`;
  }
  const entry = state.byId.get(id);
  const passage = entry.passage;
  const kept = noteFor(passage.id);
  return `<section class="draw">
      <p class="cite-line">A passage at random · ${esc(passage.id)}</p>
      <p class="giant">${esc(passage.text)}</p>
      <p>Book ${esc(entry.book.roman)} · ${esc(entry.chapter.title)}</p>
      ${chips(passage)}
      <div class="hero-actions">
        <a class="btn solid" href="#/draw">Another</a>
        <a class="btn" href="#/p/${passage.id}">Open in the book</a>
        <button class="btn" type="button" data-act="save" data-id="${esc(passage.id)}">${kept ? "Kept" : "Keep this"}</button>
      </div>
    </section>`;
}

function notesView() {
  const rows = state.notes.length
    ? state.notes.map((note) => {
        const entry = state.byId.get(note.passage_id);
        const excerpt = entry ? entry.passage.text.slice(0, 220) : "";
        return `<article>
          <a class="pid" href="#/p/${esc(note.passage_id)}">${esc(note.passage_id)}</a>
          <p>${esc(excerpt)}</p>
          ${note.note ? `<p>${esc(note.note)}</p>` : ""}
          ${note.tags ? `<p class="sanskrit">${esc(note.tags)}</p>` : ""}
          <button class="btn quiet" type="button" data-act="delete" data-id="${esc(note.passage_id)}">Release</button>
        </article>`;
      }).join("")
    : `<p class="empty">Nothing kept yet. Draw a passage, or open a chapter and pin a paragraph. It will be stored in this browser, and you can take it with you as SQL.</p>`;
  return `<header class="read-head">
      <p class="kicker">Notebook</p>
      <h1>${state.notes.length} kept</h1>
      <p class="blurb">Each kept passage is one row, stored in this browser. Export it as SQL or JSON when you want the file itself.</p>
      <div class="hero-actions">
        <button class="btn solid" type="button" data-act="export-sql">Export SQL</button>
        <button class="btn" type="button" data-act="export-json">Export JSON</button>
        <label class="btn quiet">Import JSON<input id="import-json" type="file" accept="application/json" class="sr"></label>
      </div>
    </header>
    <section class="notes">${rows}</section>`;
}

function tray(passageId) {
  const entry = state.byId.get(passageId);
  if (!entry) return "";
  const passage = entry.passage;
  const note = noteFor(passage.id);
  const index = state.order.findIndex((item) => item.passage.id === passage.id);
  const prev = state.order[index - 1];
  const next = state.order[index + 1];
  const conceptNotes = (passage.concepts || []).map((id) => {
    const concept = conceptById(id);
    return concept ? `<p><a href="#/concept/${concept.id}"><strong>${esc(concept.term)}</strong></a> — ${esc(concept.gloss)}</p>` : "";
  }).join("");
  return `<p class="kicker">Passage ${esc(passage.id)}</p>
    <h2>${esc(entry.chapter.title)}</h2>
    <p>Book ${esc(entry.book.roman)} · ${esc(entry.book.title)}</p>
    <p class="passage-text">${esc(passage.text)}</p>
    ${conceptNotes}
    <label for="note-body">Your note</label>
    <textarea id="note-body" placeholder="Why this passage matters…">${esc(note?.note || "")}</textarea>
    <label for="note-tags">Tags</label>
    <input id="note-tags" type="text" value="${esc(note?.tags || "")}" placeholder="succession, spies">
    <div class="row-actions">
      <button class="btn solid" type="button" data-act="commit" data-id="${esc(passage.id)}">Save note</button>
      <button class="btn" type="button" data-act="copy" data-id="${esc(passage.id)}">Copy citation</button>
      ${note ? `<button class="btn quiet" type="button" data-act="delete" data-id="${esc(passage.id)}">Release</button>` : ""}
    </div>
    <div class="pager">
      ${prev ? `<a href="#/p/${prev.passage.id}">← ${prev.passage.id}</a>` : "<span></span>"}
      ${next ? `<a href="#/p/${next.passage.id}">${next.passage.id} →</a>` : "<span></span>"}
    </div>
    <p class="foot-note">${esc(citation(passage))}</p>`;
}

function viewFor(route) {
  const [head, a, b] = route.parts;
  if (!head || head === "learn" || head === "field") return learnView(route);
  if (head === "read") return readView(Number(a) || 1, Number(b) || 1);
  if (head === "p") return readView(Number((a || "1.1.1").split(".")[0]), Number((a || "1.1.1").split(".")[1]));
  if (head === "search") return learnView({ parts: ["learn", "find"], params: route.params });
  if (head === "concept") return learnView({ parts: ["learn", a], params: route.params });
  if (head === "figure") return learnView({ parts: ["learn", "find"], params: new URLSearchParams({ q: decodeURIComponent(a || "") }) });
  if (head === "draw") return drawView(a);
  if (head === "notes") return notesView();
  return desk();
}

function render() {
  const route = parseHash();
  const learning = !route.parts[0] || ["learn", "field", "concept", "search", "figure"].includes(route.parts[0]);
  document.body.classList.toggle("is-learning", learning);
  document.body.classList.toggle("is-reading", ["read", "p", "draw"].includes(route.parts[0]));
  const side = document.querySelector("#sidebar");
  side.innerHTML = sidebar(route);
  document.querySelector("#view").innerHTML = viewFor(route);
  const chapterList = side.querySelector(".chapter-list");
  const currentChapter = side.querySelector(".chapter-link.is-on");
  if (chapterList && currentChapter) {
    chapterList.scrollTop = currentChapter.offsetTop - chapterList.clientHeight / 3;
  }
  const trayEl = document.querySelector("#tray");
  const pinned = route.parts[0] === "p" ? route.parts[1] : "";
  if (pinned && state.byId.has(pinned)) {
    trayEl.hidden = false;
    trayEl.innerHTML = tray(pinned);
    document.body.classList.add("has-tray");
    const card = document.getElementById("passage-" + pinned.replaceAll(".", "-"));
    if (card) card.scrollIntoView({ block: "center" });
  } else {
    trayEl.hidden = true;
    trayEl.innerHTML = "";
    document.body.classList.remove("has-tray");
  }
  document.querySelectorAll(".nav a").forEach((link) => {
    const key = link.dataset.nav;
    const on = (key === "learn" && (!route.parts[0] || ["learn", "field", "concept", "search", "figure"].includes(route.parts[0])))
      || (key === "read" && (route.parts[0] === "read" || route.parts[0] === "p"))
      || (key === "notes" && route.parts[0] === "notes");
    link.classList.toggle("is-on", on);
  });
  const input = document.querySelector("#q");
  if (document.activeElement !== input && ["search", "learn", "figure"].includes(route.parts[0])) {
    input.value = route.params.get("q") || "";
  }
  const titles = {
    desk: "Chanakya Niti",
    learn: "Learn",
    read: "Reading",
    p: pinned ? `Passage ${pinned}` : "Reading",
    search: "Search",
    concept: "Concept",
    figure: "Name",
    field: "The field",
    draw: "A passage",
    notes: "Notebook",
  };
  document.title = titles[route.parts[0] || "desk"] || "Arthashastra";
}

function boot() {
  if (!window.ARTHA) {
    document.querySelector("#view").innerHTML = `<p class="empty">The text did not load. Open this folder through a local page and keep data/corpus.js beside index.html.</p>`;
    return;
  }
  state.data = window.ARTHA;
  state.data.books.forEach((book) => {
    book.chapters.forEach((chapter) => {
      chapter.passages.forEach((passage) => {
        passage.book = book.number;
        passage.chapter = chapter.number;
        const entry = { passage, book, chapter };
        state.byId.set(passage.id, entry);
        state.order.push(entry);
      });
    });
  });
  loadNotes();
  persistNotes();
  window.addEventListener("hashchange", render);
  if (!location.hash) location.hash = "#/";
  else render();
}

document.querySelector("#find-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const q = document.querySelector("#q").value.trim();
  location.hash = hashForQuery(q);
});

function hashForQuery(q) {
  if (!q) return "#/";
  const concept = state.data.concepts.find((item) => item.id === q.toLowerCase() || item.term.toLowerCase() === q.toLowerCase());
  if (concept) return `#/learn/${concept.id}`;
  return `#/learn/find?q=${encodeURIComponent(q)}`;
}

let searchTimer = 0;
document.querySelector("#q").addEventListener("input", (event) => {
  clearTimeout(searchTimer);
  const q = event.target.value.trim();
  searchTimer = setTimeout(() => {
    location.hash = hashForQuery(q);
  }, 220);
});

document.body.addEventListener("click", async (event) => {
  const el = event.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  const entry = id ? state.byId.get(id) : null;
  if (act === "save" && entry) {
    upsertNote(entry.passage, noteFor(id)?.note || "", noteFor(id)?.tags || "");
    render();
  }
  if (act === "commit" && entry) {
    upsertNote(
      entry.passage,
      document.querySelector("#note-body").value.trim(),
      document.querySelector("#note-tags").value.trim()
    );
    render();
  }
  if (act === "delete" && id) {
    state.notes = state.notes.filter((note) => note.passage_id !== id);
    persistNotes();
    render();
  }
  if (act === "copy" && entry) {
    try {
      await navigator.clipboard.writeText(citation(entry.passage));
      el.textContent = "Copied";
    } catch {
      el.textContent = "Select the citation below";
    }
  }
  if (act === "export-sql") download("arthashastra-notes.sql", notesToSql(state.notes), "application/sql");
  if (act === "export-json") download("arthashastra-notes.json", JSON.stringify(state.notes, null, 2), "application/json");
});

document.body.addEventListener("change", async (event) => {
  if (event.target.id === "book-limit") {
    const route = parseHash();
    const id = route.parts[1] || "";
    const params = new URLSearchParams(route.params);
    params.delete("p");
    params.delete("off");
    if (event.target.value) params.set("book", event.target.value);
    else params.delete("book");
    const query = params.toString();
    location.hash = `#/learn/${id}${query ? `?${query}` : ""}`;
    return;
  }
  if (event.target.id !== "import-json" || !event.target.files[0]) return;
  const text = await event.target.files[0].text();
  const incoming = JSON.parse(text);
  if (!Array.isArray(incoming)) return;
  const known = new Set(state.notes.map((note) => note.passage_id));
  incoming.forEach((note) => {
    if (!note.passage_id || !state.byId.has(note.passage_id)) return;
    if (known.has(note.passage_id)) {
      Object.assign(noteFor(note.passage_id), note);
    } else {
      state.notes.push(note);
    }
  });
  persistNotes();
  render();
});

boot();
