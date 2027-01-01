"""Which Greek or Hebrew word stands behind each English one, in the KJV, WEB and ASV.

The BSB's own tables say so for the BSB. The KJV has eBible.org's tags. For the other two it's worked
out from four things, strongest first:
  the BSB and KJV    the same English word in the same verse, where they already say
  the word's meaning in this verse (STEPBible's gloss)
  how that word is put into English everywhere else
  where it stands    among the words around it, when a verse has the same one twice
A word that could go two ways isn't given either: a wrong answer is worse than none.
score() says how often this is right, by working out the BSB as if its tables weren't there.
"""
import re, unicodedata
from collections import Counter, defaultdict
import snowballstemmer

IRREGULAR = """be am is are was were been being art wast wert|have has had having hath hast|do does did done doing doth didst doeth|go goes went gone going goeth wentest
say says said saying saith sayest saidst|speak spoke spoken spake speaketh speaking|see saw seen seeing seeth sawest|give gave given giving giveth gavest|take took taken taking taketh
make made making maketh madest|come came coming cometh camest|know knew known knowing knoweth knowest|eat ate eaten eating eateth|drink drank drunk drinking drinketh|fall fell fallen falling falleth
sow sowed sown|weep wept weeping|sleep slept|keep kept keepeth|build built|buy bought|bring brought|think thought|teach taught|catch caught|fight fought|seek sought seeketh|find found findeth|hide hid hidden|throw threw thrown
break broke broken brake|choose chose chosen|forget forgot forgotten|forgive forgave forgiven|grow grew grown|hear heard heareth|hold held|lead led|leave left|lie lay lain|lose lost|love loved loveth
meet met|pay paid|rise rose risen riseth arise arose arisen|run ran|sell sold|send sent sendeth|shake shook shaken|shine shone|sing sang sung|sink sank sunk|sit sat sitteth|slay slew slain|smite smote smitten|stand stood standeth|steal stole stolen|strike struck stricken
swear swore sworn sware|sweep swept|tear tore torn|tell told|tread trod trodden|wake woke waken|wear wore worn|win won|write wrote written|beget begat begotten|bear bore borne bare born beareth|bind bound|bite bit bitten|blow blew blown
burn burned burnt|dig dug digged|draw drew drawn|drive drove driven drave|feed fed|feel felt|flee fled|fly flew flown|light lit|mean meant|spend spent|spread|shoot shot|cast|cut|put|set
man men|woman women|child children|foot feet|tooth teeth|ox oxen|brother brothers brethren|wife wives|life lives|leaf leaves|loaf loaves|thief thieves|calf calves|half halves
i me my mine myself|you ye thou thee your thy thine yours yourself yourselves thyself|he him his himself|she her hers herself|it its itself|we us our ours ourselves|they them their theirs themselves|who whom whose
this these|that those|toward towards|unto to|upon on|yahweh jehovah lord|cry cried crieth|die died dead death|spirit ghost|heaven heavens|among amongst|no not nor neither none
abide abode|dwell dwelt|begin began begun|bid bade bidden|spring sprang sprung|strive strove striven|weave wove woven|cleave clave cloven|lend lent|rend rent|gird girt|work wrought|forsake forsook forsaken|overcome overcame|become became
understand understood|withstand withstood|behold beheld|uphold upheld|partake partook|overtake overtook overtaken|undo undid undone|beseech besought|creep crept|deal dealt|awake awoke|cling clung|hang hung hanged"""
SAME = {}
for line in re.split(r'[|\n]', IRREGULAR):
    first, *rest = line.split()
    for w in (first, *rest): SAME.setdefault(w, first)
stemmer = snowballstemmer.stemmer('english')
STEM = {}
def stem(w):
    if w not in STEM:
        b = SAME.get(w)
        if b is None and len(w) > 5 and re.search(r'[^aeiou]eth$|[^aeiou]est$', w) and w not in ('forest', 'harvest', 'honest', 'priest', 'nazareth', 'elizabeth', 'japheth'):
            b = SAME.get(w[:-3], w[:-3])
        STEM[w] = stemmer.stemWord(SAME.get(b or w, b or w))
    return STEM[w]
def tokens(t):
    """[(start, end, stem)]"""
    out = []
    for m in re.finditer(r"[^\W\d_]+(?:[’'][^\W\d_]+)*", t):
        w = unicodedata.normalize('NFD', re.sub(r"[’']s?$", '', m.group().lower())).encode('ascii', 'ignore').decode()
        out.append((m.start(), m.end(), stem(w)))
    return out

# "How it's put into English" leaves out the words around the word: "city" for "into the city", "was" for "he was".
# These are the kinds of small word there are, each saying less than an ordinary word (5) and than the kinds above it.
SAYS = {w: k for k, ws in {
    4: 'be am is are was were been being art wast wert have has had having hath hast shall will shalt wilt should would may might let do does did done doing doth didst dost not belong belongs belonging',
    3: "i me my mine myself we us our ours ourselves ye you your yours yourself yourselves thee thou thy thine thyself he him his himself she her hers herself she's it its itself they them their theirs themselves who whom whose which",
    2: 'and also but or if so as at by for from in into on upon unto with within without through throughout over under among amongst against before after about above around toward towards between because like then than when while even all any own there here therefore since how surely yet though although thus indeed still',
    1: 'the a an of to that this o oh',
}.items() for w in ws.split()}
SMALL = {stem(w) for w in 'the a an of and to in for with by from that is be will shall may let so but as at on it he his him they them their i my you your we our who which have do not or if also then there when this all'.split()}
ARTICLE = {'the', 'a', 'an'}
PERSON = {stem(w) for w in 'i he she we they ye thou it you'.split()}
# they go with the word after them when they've no word of their own: "of the", "he will", "I have"
LEADS = ARTICLE | {stem(w) for w in 'of to in for with by from at unto on into and i he she we they ye thou it shall will may should would is was were are be been have has had did do let'.split()}

# "did … love": these can stand a little way off from the verb they help
HELPS = {stem(w) for w in 'do shall will have be may let should would'.split()}
OWNS = {'my', 'mine', 'thy', 'thine', 'your', 'his', 'its', 'our', 'their'}
STOP = re.compile(r'[.,;:!?]')
DONE_TO = {'me': 'me', 'him': 'him', 'them': 'them', 'us': 'us', 'thee': 'you'}
PEOPLE = {stem(w) for w in 'i you he she it we they this who'.split()}
DOING = {'i', 'thou', 'ye', 'he', 'she', 'we', 'they'}
BEFORE = {stem(w) for w in 'to from with on in for by of at against over under after before upon'.split()}
VAGUE = PEOPLE | HELPS | ARTICLE | {stem(w) for w in 'and be to of in for then'.split()}
PASS = re.compile(r'(?:\b(?:and|but|so|then|now|for) )?\bit (?:came|come|cometh|shall come|will come) to pass\b', re.I)

FLOOR, SMALL_FLOOR, WINDOW, PULL, MARGIN, NEAR = 1.3, 2.6, 1.2, 0.2, 0.5, 4

class Links:
    def __init__(self, words, bsb, kjv):
        """words: {verse: [(num, strongs, gloss)]}. bsb, kjv: {verse: (text, [(start, end, num)])}"""
        self.words, self.known = words, [bsb, kjv]
        self.says, self.total = [], []
        for known in self.known:
            says, total = defaultdict(Counter), Counter()
            for v, (text, spans) in known.items():
                which = {n: s for n, s, _ in words.get(v, [])}
                for a, b, n in spans:
                    if n not in which: continue
                    for _, _, st in tokens(text[a:b]): says[which[n]][st] += 1
                    total[which[n]] += 1
            self.says.append(says); self.total.append(total)

    def verse(self, v, text, trust=(0, 1), tags=()):
        """[(start, end, word number)] for one verse of a translation nobody has marked.
        tags: eBible's guesses, [(start, end, [strongs])]. One is taken for a word with no answer of its own,
        when it names a word of the verse that nothing else has claimed."""
        here = self.words.get(v)
        if not here: return []
        toks = tokens(text)
        near = []
        for k in trust:
            if v not in self.known[k]: near.append({}); continue
            t, spans = self.known[k][v]
            d = defaultdict(set)
            for a, b, n in spans:
                for _, _, st in tokens(t[a:b]): d[n].add(st)
            near.append(d)
        gloss = {n: {st for _, _, st in tokens(g)} for n, _, g in here}
        order = {n: i for i, (n, _, _) in enumerate(here)}
        which = {n: s for n, s, _ in here}
        cand = []
        for _, _, st in toks:
            c = {}
            for n, s, _ in here:
                p = max((self.says[k][s][st] / (self.total[k][s] + 3) for k in trust), default=0)
                x = 2.2 * sum(st in d.get(n, ()) for d in near) + 1.4 * (st in gloss[n]) + 3 * p
                if x > 0: c[n] = x
            cand.append(c)
        # the sure ones first, then the rest by where the sure ones stand
        pick = [None] * len(toks)
        for i, c in enumerate(cand):
            top = sorted(c.items(), key=lambda x: -x[1])[:2]
            if top and top[0][1] >= 1.6 and (len(top) == 1 or top[0][1] - top[1][1] >= 1.0) and toks[i][2] not in SMALL: pick[i] = top[0][0]
        for i, c in enumerate(cand):
            if pick[i] is not None or not c: continue
            sure = [(abs(j - i), order[pick[j]]) for j in range(len(toks)) if pick[j] is not None and j != i]
            sure.sort()
            # a word already spoken for, somewhere else in the verse, is less likely to be this one too
            c = {n: x - (0.6 if any(pick[j] == n for j in range(len(toks)) if abs(j - i) > 2) else 0) for n, x in c.items()}
            best = max(c.values())
            small = toks[i][2] in SMALL
            if best < (SMALL_FLOOR if small else FLOOR): continue
            if toks[i][2] in PERSON and sure:
                # "he" is often only the verb's ending, and the verse's "he" is somebody else's: it has to stand about here
                mid = sum(o / d for d, o in sure[:4]) / sum(1 / d for d, _ in sure[:4])
                c = {n: x for n, x in c.items() if abs(order[n] - mid) <= NEAR}
                if not c or max(c.values()) < SMALL_FLOOR: continue
                best = max(c.values())
            close = [n for n, x in c.items() if best - x < WINDOW]
            if len(close) > 1:
                if not sure: continue
                at = sum(o / d for d, o in sure[:4]) / sum(1 / d for d, _ in sure[:4])
                far = {n: PULL * abs(order[n] - at) - c[n] for n in close}
                close.sort(key=far.get)
                # two different words that fit as well as each other: neither
                other = next((n for n in close[1:] if which[n] != which[close[0]]), None)
                if other is not None and far[other] - far[close[0]] < MARGIN: continue
            pick[i] = close[0]
        # "loving kindness": the second half of a phrase, when it's likeliest to be the same word as its neighbour
        for i, c in enumerate(cand):
            if pick[i] is None and c and toks[i][2] not in SMALL:
                top = max(c, key=c.get)
                for j in (i - 1, i + 1):
                    if 0 <= j < len(toks) and pick[j] == top and c[top] >= 0.25 and not re.search(r'[.,;:!?]', text[min(toks[i][1], toks[j][1]):max(toks[i][0], toks[j][0])]): pick[i] = top
        taken = {which[n] for n in pick if n is not None}
        free = defaultdict(list)
        for n, s, _ in here:
            if s and s not in taken: free[s].append(n)
        for a, b, ss in tags:
            s = next((s for s in ss if len(free.get(s, ())) == 1), None)
            for i, (x, y, st) in enumerate(toks):
                if s and pick[i] is None and a <= x and y <= b and st not in SMALL: pick[i] = free[s][0]
        in_turn(text, toks, pick, cand, which, order)
        tidy(text, toks, pick, order)
        came_to_pass(text, toks, pick, which)
        lead(text, toks, pick, endings(here))
        return joined(text, toks, pick)

    def gaps(self, v, text, placed, skipped):
        """The words the KJV's numbers never mark: "not", "all", "upon", "there" in the Old Testament. [(start, end, word number)]
        placed: what its numbers do say, [(start, end, num or None, strongs)], which is left alone. skipped: the Strong's numbers
        it hardly uses. Stricter than verse(), since these are small words: it has to be what the word means here, or a way
        it's often put."""
        here = {n: (s, {st for _, _, st in tokens(g)}) for n, s, g in self.words.get(v, ())}
        done = {n for _, _, n, _ in placed}
        toks = tokens(text)
        free = [not any(a < y and x < b for a, b, _, _ in placed) for x, y, _ in toks]
        pick = [None] * len(toks)
        for a, b, n in self.verse(v, text):
            s, means = here[n]
            if n in done or s not in skipped: continue
            for i, (x, y, st) in enumerate(toks):
                if not (a <= x and y <= b and free[i]): continue
                if st not in means and (st in VAGUE or self.says[0][s][st] < self.total[0][s] * 0.04): continue
                # "then said he unto him": the first isn't the "him" of "to him". And "his hands" is all one word in Hebrew
                if text[x:y].lower() in DOING and means & BEFORE or text[x:y].lower() in OWNS: continue
                pick[i] = n
        # "to him" is one word: a "to" or a "with" on its own is some other word's
        for i, n in enumerate(pick):
            if n is not None and here[n][0].startswith('H90') and toks[i][2] not in PEOPLE and not any(pick[j] == n and toks[j][2] in PEOPLE for j in (i - 1, i + 1) if 0 <= j < len(toks)): pick[i] = None
        came_to_pass(text, toks, pick, {n: s for n, (s, _) in here.items()}, free, [(j, o) for a, b, o, _ in placed if o is not None for j, t in enumerate(toks) if a <= t[0] < b])
        return joined(text, toks, pick)

def joined(text, toks, pick):
    out = []
    for (a, b, _), n in zip(toks, pick):
        if n is None: continue
        if out and out[-1][2] == n and not re.search(r'[^\W_]|[.;:!?]', text[out[-1][1]:a]): out[-1] = (out[-1][0], b, n)
        else: out.append((a, b, n))
    return out

def came_to_pass(text, toks, pick, which, free=None, others=()):
    """"And it came to pass" is one Hebrew word. free: which words of the English may be given. others: what's known besides pick."""
    order = {n: i for i, n in enumerate(which)}
    for m in PASS.finditer(text):
        its = [j for j, (x, y, _) in enumerate(toks) if m.start() <= x and y <= m.end()]
        n = next((pick[j] for j in its if which.get(pick[j]) == 'H1961'), None)
        if n is None:
            want = about(its[0], [(j, order[o]) for j, o in [*enumerate(pick), *others] if o is not None], len(order) / len(toks))
            gone = {*pick, *(o for _, o in others)}
            n = min((k for k, s in which.items() if s == 'H1961' and k not in gone and abs(order[k] - want) <= NEAR), key=lambda k: abs(order[k] - want), default=None)
        for j in its:
            if free is None or free[j]: pick[j] = n

def about(i, sure, pace):
    """Which word of the original the ith of the English should be near, going by the ones around it.
    sure: [(where it is in English, where it is in the original)]"""
    near = sorted((abs(j - i), o) for j, o in sure if j != i)[:4]
    return sum(o / d for d, o in near) / sum(1 / d for d, _ in near) if near else i * pace

def tidy(text, toks, pick, order):
    """Lets go of small words that were matched a long way from the word they're part of. "The" is in every
    verse several times, so one that isn't beside its word belongs to another.
    order: {word number: which one it is in the verse}"""
    have = defaultdict(list)
    for i, n in enumerate(pick):
        if n is not None: have[n].append(i)
    joins = lambda i, j: not STOP.search(text[toks[i][1]:toks[j][0]])
    for n, idx in have.items():
        main = [i for i in idx if toks[i][2] not in SMALL]
        runs = []
        for i in idx:
            if runs and runs[-1][-1] == i - 1 and joins(i - 1, i): runs[-1].append(i)
            else: runs.append([i])
        if main:
            for r in runs:
                if set(r) & set(main): continue
                helps = all(toks[i][2] in HELPS for i in r) and any(0 < m - r[-1] <= 3 and joins(r[-1], m) for m in main)
                if not helps:
                    for i in r: pick[i] = None
        elif len(runs) > 1:
            sure = [(j, order[o]) for j, o in enumerate(pick) if o not in (None, n) and toks[j][2] not in SMALL]
            best = min(runs, key=lambda r: abs(about(r[0], sure, len(order) / len(toks)) - order[n]))
            for r in runs:
                if r is not best:
                    for i in r: pick[i] = None
        # "gave his", "of the": what comes last leads on to the word after it
        for r in runs:
            while len(r) > 1 and pick[r[-1]] == n and r[-1] + 1 < len(toks) and (toks[r[-1]][2] in ARTICLE or text[toks[r[-1]][0]:toks[r[-1]][1]].lower() in OWNS) and joins(r[-1], r[-1] + 1): pick[r.pop()] = None

def in_turn(text, toks, pick, cand, which, order):
    """A word that's in the verse twice, and twice in English, is the first one and then the second."""
    same, todo = defaultdict(list), []
    for n, s in which.items():
        if s: same[s].append(n)
    sure = [(j, order[n]) for j, n in enumerate(pick) if n is not None and len(same[which[n]]) < 2]
    for ns in same.values():
        idx = [i for i, n in enumerate(pick) if n in ns]
        if len(ns) < 2 or not idx: continue
        runs = []
        for i in [i for i in idx if toks[i][2] not in SMALL] or idx:
            if runs and runs[-1][-1] == i - 1 and pick[i - 1] == pick[i] and not STOP.search(text[toks[i - 1][1]:toks[i][0]]): runs[-1].append(i)
            else: runs.append([i])
        todo.append((len(runs) != len(ns), sorted(ns, key=order.get), idx, runs))
    # the ones that come out even say where the rest should be
    for uneven, ns, idx, runs in sorted(todo, key=lambda x: x[0]):
        if uneven:
            cost = []
            for r in runs:
                want = about(r[0], sure, len(order) / len(toks))
                cost.append([abs(order[n] - want) - max(cand[i].get(n, 0) for i in r) for n in ns])
            ns = [ns[k] for k in still_in_turn(cost)]
        for i in idx: pick[i] = min(zip(runs, ns), key=lambda x: min(abs(i - j) for j in x[0]))[1]
        if not uneven: sure += [(i, order[n]) for r, n in zip(runs, ns) for i in r]

def endings(words):
    """{Hebrew word: the last word of its meaning}, which is where an ending is: "they will pursue me". words: [(num, strongs, gloss)]"""
    return {n: (re.findall('[a-z]+', re.sub('<[^>]*>', '', g).lower()) or [''])[-1] for n, s, g in words if s.startswith('H')}

def lead(text, toks, pick, hebrew={}):
    """"The", "of the", "in the" go with the word they lead up to, when nothing else claims them. So does "his"
    in Hebrew, where it's an ending on the word. "Me" and "him" are one too, on the word before. hebrew: endings()"""
    said = [text[a:b].lower() for a, b, _ in toks]
    for i in range(1, len(toks)):
        n = pick[i - 1]
        if pick[i] is None and n in hebrew and said[i] in DONE_TO and hebrew[n] == DONE_TO[said[i]] and not STOP.search(text[toks[i - 1][1]:toks[i][0]]): pick[i] = n
    for i in range(len(toks) - 2, -1, -1):
        n = pick[i + 1]
        if said[i] in DONE_TO: continue
        if pick[i] is None and n is not None and not STOP.search(text[toks[i][1]:toks[i + 1][0]]) and (toks[i][2] in LEADS or n in hebrew and text[toks[i][0]:toks[i][1]].lower() in OWNS): pick[i] = n

def led(text, spans, hebrew):
    """The same for the KJV, whose tags are mostly on the main words alone: [(start, end, word number)]"""
    toks = tokens(text)
    pick = [next((n for a, b, n in spans if a <= x and y <= b), None) for x, y, _ in toks]
    lead(text, toks, pick, hebrew)
    return joined(text, toks, pick)

FITS = 4
def still_in_turn(cost):
    """More of a word in English than in the original, or fewer: which one each of them is, never going back, and none
    left out while there's English for it. cost[i][k]: how badly the ith in English suits the kth in the original."""
    n, m = len(cost), len(cost[0])
    best = {(-1, -1): (0, [])}
    for i in range(n):
        new = {}
        for (_, k), (c, path) in best.items():
            for to in (k, k + 1) if n > m else range(k + 1, m):
                if not 0 <= to < m or (n - i < m - to if n > m else m - to < n - i): continue
                if (i, to) not in new or c + cost[i][to] < new[i, to][0]: new[i, to] = c + cost[i][to], path + [to]
        best = new
    return min(best.values())[1]
def by_form(order, tagged, headword):
    """Strong's gave "to us" and "our" a number each, so a number can say which of a word's forms it means.
    order: [(num, how it's written)]. headword(strongs): the form that number is for. -> {which tag: which word of the verse}"""
    here, asks, out = defaultdict(list), defaultdict(list), {}
    for i, (_, w) in enumerate(order): here[w].append(i)
    for i, (_, _, ss) in enumerate(tagged):
        w = next((w for w in map(headword, ss) if w in here), None)
        if w: asks[w].append(i)
    for w, idx in asks.items():
        if len(idx) == len(here[w]): out.update(zip(idx, here[w]))
    return out

def place(order, tagged, text='', gloss={}, form={}):
    """KJV tags to words: the same number twice in a verse goes to the one standing nearest its neighbours.
    order: [(num, strongs)]. tagged: [(start, end, [strongs])] -> [(start, end, num or None, strongs)]
    gloss: {num: what the word means here}, so "and" goes to the one that has an "and" on it.
    form: what by_form() is sure of."""
    at, settled = defaultdict(list), set(form.values())
    for i, (n, s) in enumerate(order): at[s].append(i)
    first = [order[form[i]][1] if i in form else next((s for s in ss if s in at), None) for i, (_, _, ss) in enumerate(tagged)]
    for s in at:
        # what's left for the rest, unless that's nothing: then a word is put in two pieces
        at[s] = [i for i in at[s] if i not in settled] or at[s]
    sure = {**{i: at[s][0] for i, s in enumerate(first) if s and len(at[s]) == 1}, **form}
    runs = defaultdict(list)
    for i, s in enumerate(first):
        if s and i not in form and len(at[s]) > 1: runs[s].append(i)
    # as many of them in English as in the original: they go in turn
    for s, idx in runs.items():
        if len(idx) == len(at[s]): sure.update(zip(idx, at[s]))
    got = dict(sure)
    for s, idx in runs.items():
        if len(idx) == len(at[s]): continue
        cost = []
        for i in idx:
            want = about(i, sure.items(), len(order) / len(tagged))
            said = {st for _, _, st in tokens(text[tagged[i][0]:tagged[i][1]])}
            cost.append([abs(o - want) - FITS * bool(said & {st for _, _, st in tokens(gloss.get(order[o][0], ''))}) for o in at[s]])
        got.update((i, at[s][k]) for i, k in zip(idx, still_in_turn(cost)))
    return [(a, b, order[got[i]][0] if i in got else None, first[i] or (ss[0] if ss else None)) for i, (a, b, ss) in enumerate(tagged)]

def same_word(words, tagged, akin):
    """Strong's gave some forms of a word a number of their own (G5213 "to you", H3212 "went"), and our
    text files them under the word itself. {old number: the number our text uses}, learnt from the verses:
    where the old number is tagged but missing, the word that's always there with nothing said about it.
    akin(a, b): whether Strong's own entries tie the two together."""
    seen, free = Counter(), defaultdict(Counter)
    base, size = Counter(), Counter()
    for v, (_, spans) in tagged.items():
        here = {s for _, s, _ in words.get(v, []) if s}
        said = {s for _, _, ss in spans for s in ss}
        for s in here: base[s] += 1
        for s in {x[0] for x in here}: size[s] += 1
        for s in {ss[0] for _, _, ss in spans if ss and not any(x in here for x in ss)}:
            seen[s] += 1
            for t in here - said: free[s][t] += 1
    out = {}
    for s, n in seen.items():
        # "the" is in nearly every verse, so being there says nothing: count what's beyond chance
        over = {t: c / n - base[t] / size[t[0]] for t, c in free[s].items() if t[0] == s[0]}
        if n >= 3 and over:
            t = max(over, key=over.get)
            if over[t] >= 0.55 and (akin(s, t) or akin(s, t) is None and over[t] >= 0.8): out[s] = t
    return out

def score(L, known, sample=6000):
    """How often a word's match is right, for a translation whose matches we do know, worked out as if we didn't."""
    import random
    for name, trust in (('BSB', (1,)), ('KJV', (0,))):
        random.seed(7); c = Counter()
        for v in random.sample([v for v in known[name] if v in L.words], sample):
            text, spans = known[name][v]; which = {n: s for n, s, _ in L.words[v]}
            at = {x: n for a, b, n in L.verse(v, text, trust) for x in range(a, b)}
            for a, b, n in spans:
                for x, _, st in tokens(text[a:b]):
                    g = at.get(a + x); c[st in SMALL, 'none' if g is None else which.get(g) == which.get(n)] += 1
        for small in (False, True):
            r, w, n = c[small, True], c[small, False], c[small, 'none']
            print(f'{name}, {"small" if small else "main"} words: right {r / (r + w):.1%}, given {(r + w) / (r + w + n):.1%}')
