// Finds which suburbs a story is about, and what kind of story it is.

const STREET_AFTER = /^\s+(Avenue|Ave\b|Road|Rd\b|Street|Boulevard|Blvd\b|Drive|Parkway|Pkwy\b|Expressway|Lane|Borealis|River|Highway|Hwy\b|Line\b)/;
const STRICT_BEFORE = /(suburban|[Vv]illage of|[Cc]ity of|[Tt]own of|downtown)\s+$/;
const STRICT_AFTER = /^(,?\s*(Ill\.|Illinois|IL)\b|\s+(police|Police|fire|Fire|village|Village|mayor|Mayor|trustees?|Trustees?|residents?|Park District|Public Library|School District|High School|Township|officials|man|woman|teen|boy|girl|home|homeowners?|business|restaurant|board|Board|PD\b|FD\b))/;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

export function buildMatcher(regionsConfig) {
  const townRegion = new Map();
  for (const r of regionsConfig.regions) for (const t of r.towns) townRegion.set(t, r.id);
  const strict = new Set(regionsConfig.strict || []);

  const names = [];
  for (const town of townRegion.keys()) {
    names.push({ town, name: town });
    for (const alias of regionsConfig.aliases?.[town] || []) names.push({ town, name: alias });
  }
  // Longest first, so "North Aurora" is claimed before "Aurora".
  names.sort((a, b) => b.name.length - a.name.length);
  for (const n of names) {
    n.re = new RegExp(`(?<![A-Za-z])${escape(n.name)}(?![A-Za-z])`, 'g');
    n.strict = strict.has(n.town) || strict.has(n.name);
  }

  function findTowns(text) {
    let work = ` ${text} `;
    const found = new Set();
    for (const n of names) {
      n.re.lastIndex = 0;
      let m;
      const spans = [];
      while ((m = n.re.exec(work))) {
        const before = work.slice(Math.max(0, m.index - 40), m.index);
        const after = work.slice(m.index + m[0].length, m.index + m[0].length + 40);
        if (STREET_AFTER.test(after)) continue;
        if (n.strict && !STRICT_BEFORE.test(before) && !STRICT_AFTER.test(after)) continue;
        found.add(n.town);
        spans.push([m.index, m[0].length]);
      }
      // Blank out claimed text so shorter names inside it don't match again.
      for (const [i, len] of spans) work = work.slice(0, i) + '#'.repeat(len) + work.slice(i + len);
    }
    return [...found];
  }

  return { findTowns, regionOf: (town) => townRegion.get(town) };
}

// First matching topic wins, so order matters.
const TOPICS = [
  ['Sports', /\b(football|basketball|soccer|volleyball|baseball|softball|hockey|wrestling|playoffs?|state (title|championship|final)|semifinal|quarterfinal|coach|touchdown|IHSA|varsity|athlete of the week|beats|tops|routs|rally past|race past|scores|season opener|tournament)\b/i],
  ['Openings & closings', /\b(grand opening|now open|ribbon[- ]cutting|closing its doors|closed for good)\b|\b(opens?|opening|to open|reopen\w*|closing|closes|closed|relocat\w+)\b[^.]{0,60}\b(restaurants?|stores?|shops?|location|cafe|bakery|brewery|bar|business|eatery|pizzeria|taproom|market)\b|\b(restaurants?|stores?|shops?|cafe|bakery|brewery|bar|business|eatery|pizzeria|taproom)\b[^.]{0,60}\b(opens?|opening|to open|closing|closes|closed|relocat\w+)\b/i],
  ['Schools', /\b(schools?|District \d+|D\d{2,3}\b|students?|teachers?|superintendent|board of education|school board|classroom|graduat\w+|college|universit\w+|library)\b/i],
  ['Development', /\b(develop\w*|construction|townhomes?|apartments?|subdivision|zoning|rezon\w+|TIF|road ?work|IDOT|resurfac\w+|bridge|demoli\w+|housing|redevelop\w*|site plan|mixed-use)\b/i],
  ['Government', /\b(village board|city council|trustees?|mayor|ordinance|budget|property tax\w*|levy|referendum|election|candidates?|vote[sd]?|aldermen|alderperson|commissioners?|county board)\b/i],
  ['Public safety', /\b(police|crash|fire|firefighters?|arrest\w*|charged|shooting|shot|killed|dead|dies|died|death|injur\w*|hurt|hospitalized|rescued|missing|sheriff|stabb\w+|burglar\w*|robbery|carjack\w*|DUI|scams?|fraud|investigat\w+|lockdown|sentenced)\b/i],
  ['Things to do', /\b(festival|fest\b|parade|holiday|tree lighting|concert|farmers market|market|fundraiser|park district|museum|celebrat\w+|volunteer\w*|events?|lights|show|theater|theatre|Santa|Christmas|Thanksgiving|Hanukkah|Kwanzaa)\b/i],
  ['Business', /\b(business\w*|restaurants?|store|retail\w*|company|companies|jobs|layoffs?|hiring|brewery|cafe|bakery)\b/i],
];

export function topicOf(text) {
  for (const [name, re] of TOPICS) if (re.test(text)) return name;
  return 'Local news';
}
