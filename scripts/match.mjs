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

// ---- What a story is about ------------------------------------------------

const BIZ = String.raw`(restaurants?|eater(y|ies)|caf[eé]s?|coffee( shop| house)?|bakery|bakeries|brewery|breweries|taproom|tavern|pub|bar|grill|kitchen|bistro|diner|pizzeria|pizza|taqueria|steakhouse|sushi|ramen|deli|creamery|ice cream|donuts?|bagels?|winery|distillery|stores?|shops?|boutiques?|market|grocery|grocer|supermarket|salon|spa|gym|fitness|studio|clinic|dealership|hotel|venue|entertainment|gallery|galleries|bookstore|arcade|bowling|theater|cinema|location|business|franchise|chain|outlet|mall|plaza)`;
const OPEN = String.raw`(opens?|opened|opening|to open|set to open|plans? to open|slated to open|reopen\w*|debut\w*|coming|arriv\w+|launch\w*|unveil\w*|expand\w*|closing|closes|closed|shutter\w*|relocat\w+|moving|taking over|takes over|replac\w+|sells?|sold|new owners?|under new ownership|changes? hands|retir\w+|celebrat\w+ \d+ years)`;

const OPENINGS = new RegExp(String.raw`\b(grand (re)?opening|soft opening|now open|now serving|ribbon[- ]cutting|cut(s|ting)? (the )?ribbon|closing its doors|closed for good|first (suburban |Illinois )?location|new location|new restaurant|new store|new shop)\b|\b${OPEN}\b[^.]{0,60}\b${BIZ}\b|\b${BIZ}\b[^.]{0,60}\b${OPEN}\b`, 'i');
const HOLIDAY_HOURS = /\b(store hours|hours in|open (on )?(Thanksgiving|Christmas|New Year)|that are open (on )?\w+day)\b/i;
const COMING_TO_TOWN = /\b(Coming|Headed|Opening|Expanding|Debuting|Moving) (to|in) [A-Z]/;

const DEVELOPMENT = /\b(develop\w*|redevelop\w*|construction|groundbreaking|breaks? ground|broke ground|townhomes?|townhouses?|apartments?|condos?|condominiums?|subdivision|single-family|multifamily|senior living|housing|homes planned|new homes|mixed-use|zoning|rezon\w+|plan(ning)? commission|site plan|annex\w*|TIF|tax increment|permit(s|ted)?|proposed (development|project|plan|homes|apartments|townhomes|building|subdivision|redevelopment)|development proposal|housing proposal|approv\w+ (plans?|project|development|construction)|warehouse|industrial|data center|office (building|park|campus)|vacant (site|lot|building|property)|former \w+ (site|building|property|store)|demoli\w+|tear ?down|renovat\w+|road ?work|IDOT|resurfac\w+|interchange|bridge|Metra station|downtown plan|streetscape|real estate|sells? for|sold for|brokers? (the )?sale|acquir\w+ (the )?(site|property|building))\b/i;

const TOPICS = [
  ['Openings & closings', (t) => !HOLIDAY_HOURS.test(t) && (OPENINGS.test(t) || COMING_TO_TOWN.test(t))],
  ['Development', (t) => DEVELOPMENT.test(t)],
  ['Sports', (t) => /\b(football|basketball|soccer|volleyball|baseball|softball|hockey|wrestling|playoffs?|state (title|championship|final)|semifinal|quarterfinal|coach|touchdown|IHSA|varsity|athlete of the week|beats|tops|routs|rally past|race past|scores|season opener|tournament)\b/i.test(t)],
  ['Schools', (t) => /\b(schools?|District \d+|D\d{2,3}\b|students?|teachers?|superintendent|board of education|school board|classroom|graduat\w+|college|universit\w+|library)\b/i.test(t)],
  ['Government', (t) => /\b(village board|city council|trustees?|mayor|ordinance|budget|property tax\w*|levy|referendum|election|candidates?|vote[sd]?|aldermen|alderperson|commissioners?|county board)\b/i.test(t)],
  ['Things to do', (t) => /\b(festival|fest\b|parade|holiday|tree lighting|concert|farmers market|fundraiser|park district|museum|celebrat\w+|volunteer\w*|events?|lights|show|theater|theatre|Santa|Christmas|Thanksgiving|Hanukkah|Kwanzaa|exhibit\w*)\b/i.test(t)],
  ['Business', (t) => /\b(business\w*|restaurants?|store|retail\w*|company|companies|jobs|hiring|brewery|cafe|bakery|chamber of commerce|small business)\b/i.test(t)],
  ['Public safety', (t) => /\b(police|fire department|firefighters?|sheriff|emergency|road closure|closed lanes|weather|snow|storm|tornado|flood\w*)\b/i.test(t)],
];

// The headline decides first; the preview text only breaks a tie when the
// headline says nothing, so a passing mention doesn't relabel a story.
export function topicOf(title, summary = '') {
  for (const [name, test] of TOPICS) if (test(title)) return name;
  for (const [name, test] of TOPICS) if (test(`${title}. ${summary}`)) return name;
  return 'Local news';
}

// Topics shown higher on the page, in hours of head start over newer stories.
export const DEFAULT_BOOST = { 'Openings & closings': 168, 'Development': 120, 'Business': 48, 'Things to do': 24 };

// ---- What gets left out -----------------------------------------------------

const CRIME = /\b(arrest\w*|charged (with|in)|charges (filed|against)|faces? charges|accused|alleged(ly)?|suspects?|police (say|said|seek|sought|investigat\w*|respond\w*|called)|police reports?|police blotter|blotter|crimes?|criminal|shootings?|shooters?|opened fire|fire[sd]? (multiple |several )?(rounds|shots)|shots fired|shot (and|dead|killed|at|multiple)|gunfire|gunman|gunpoint|guns?|firearms?|weapons?|stabb\w+|murder\w*|homicides?|manslaughter|killing|robber(y|ies)|robbed|burglar\w*|break-?ins?|broken into|carjack\w*|thefts?|stole|stolen|steal\w*|shoplift\w*|sentenced|prison|jail\w*|convicted|conviction|guilty|plea deal|pleads?|indicted|indictment|felon\w*|misdemeanor|DUI|drunken? driv\w+|assault\w*|aggravated battery|domestic battery|domestic violence|sex(ual)? (abuse|assault|offender|misconduct)|abuse[ds]?|grooming|kidnap\w*|abduct\w*|traffick\w*|fraud\w*|scams?|scammers?|extort\w*|brib\w+|embezzl\w*|vandal\w*|warrant|swatting|lockdown|charged|ticketed|punch(ed|ing)|attack\w*|detain\w*|ICE (agents|detains?|arrests?|raids?)|immigration agents|deport\w*|hate crime|meth|cocaine|fentanyl|heroin|drug deal\w*|narcotics|feds charge|Brink)\b/i;
const TRAGEDY = /\b(fatal\w*|killed|dies|died|dead|deaths?|drown\w*|body (found|pulled|recovered|identified)|bodies|remains (found|identified)|skull|overdos\w+|suicide|crash(es|ed)?|rollover|wreck(ed)?|collision|hit-and-run|struck by|missing|didn't return home|last seen|injur\w*|rescued|submerged|house fire|apartment fire|blaze|uninhabitable|critically (injured|hurt)|seriously (injured|hurt)|hospitalized)\b/i;

export const isCrime = (text) => CRIME.test(text);
export const isTragedy = (text) => TRAGEDY.test(text);

// Digests and housekeeping posts that aren't stories of their own.
const NOT_A_STORY = /^\W*Patch (AM|PM)\b|^Print Edition\b|\|[^|]*\|/i;
export const isNotAStory = (title) => NOT_A_STORY.test(title);
