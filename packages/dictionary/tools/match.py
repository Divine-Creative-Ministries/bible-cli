"""
Which article, and which part of it, is about each person and place in packages/facts.

A name alone doesn't say: the dictionary has 30 men called Zechariah in one
article, one to a number. So the verses decide. An entry belongs to someone when
it gives verses that name them, and gives nobody else of the name more.
"""
import json
import os
import re
import unicodedata

# What the verses can't settle, each looked up by hand: the article, and the words its part begins with.
BY_HAND = {
    'Jesus@Isa.7.14': ('JesusChrist', ''),
    # one article for all of them, about what the title meant
    **{f'Pharaoh@{ref}': ('Pharaoh', '') for ref in ('Gen.12.15', 'Gen.37.36', 'Exo.1.11', 'Exo.3.10', '1Ki.3.1', '2Ki.18.21', '1Ch.4.18', 'Jer.25.19')},
    'Herod@Mat.2.1': ('HerodHerodianFamily', 'Herod the Great ('),
    'Herod@Mat.14.1': ('HerodHerodianFamily', 'Antipas ('),
    'Philip@Luk.3.1': ('HerodHerodianFamily', 'Philip the Tetrarch ('),
    'Herod@Act.12.1': ('HerodHerodianFamily', 'Agrippa I ('),
    'Agrippa@Act.25.13': ('HerodHerodianFamily', 'Agrippa II ('),
    'Augustus@Luk.2.1': ('Caesarsthe', 'Augustus ('),
    'Tiberius@Mat.22.17': ('Caesarsthe', 'Tiberius ('),
    'Nero@Php.4.22': ('Caesarsthe', 'Nero ('),
    'Cyrus@2Ch.36.22': ('CyrustheGreat', ''),
    'Micah@Jdg.17.1': ('MicahPerson', '1. '),
    # who held up Moses' hands. Some take him for Bezalel's grandfather, and the entry about him says so
    'Hur@Exo.17.10': ('Hur', '1. '),
    'Mary@Mat.27.56': ('Mary', '2. '),
    'Zebah@Jdg.8.5': ('ZebahandZalmunna', ''),
    'Zalmunna@Jdg.8.5': ('ZebahandZalmunna', ''),
    'a0aa664': ('SodomandGomorrah', ''),
    'a012705': ('NileRiver', ''),
    'ae41ab4': ('AntiochofSyria', ''),
    'ae067b5': ('RabbahoftheAmmonites', ''),
    'a4cc324': ('Arnon', ''),
    'a83fb1e': ('LaodiceaLaodiceans', ''),
    'abd9596': ('Zion', ''),
    'a9bb03e': ('SinaSinai', ''),
    'ae50cf1': ('SinaSinai', ''),
    'a296e06': ('MassahandMeribah', ''),
    'a094036': ('BethHoron', ''),
    'ab682e6': ('BethHoron', ''),
    'a3ba698': ('RedSea', ''),
    'ad64d75': ('RedSea', ''),
    'af58391': ('HananelTowerof', ''),
}
# Where they pick the wrong one.
NOT = set()


def plain(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c)).replace('æ', 'ae')
    return re.sub(r'[^a-z0-9]', '', re.sub(r'^the ', '', s))


def summed(steps):
    out, at = [], 0
    for n in steps:
        at += n
        out.append(at)
    return out


def ones(name):
    """A people the way one of them is called: "Perizzites", "Perizzite"."""
    return re.sub(r'ites$', 'ite', name)


def titles(title):
    """The names a title gives: "Jacan, Jachan", "Herod, Herodian Family", "Amos (Person)", "Horeb, Mount"."""
    bare = re.sub(r'\s*\([^)]*\)', '', title)
    turned = re.sub(r'^([^,]+), (.*)$', r'\2 \1', bare)
    return {ones(plain(t)) for t in [bare, turned, *re.split(r',\s*|\s+or\s+', bare)] if plain(t)}


NUMBERED = re.compile(r'(\d+)(?:[–-](\d+))?\.\s')


def parts(article):
    """The whole article, or each numbered entry of one that's a list of people or places. [first block, one past the last]"""
    what = article['blocks']
    starts, wanted = [], 1
    for i, (how, text) in enumerate(what):
        m = how == 'l' and NUMBERED.match(text)
        # a list inside an entry starts at 1 again
        if m and int(m[1]) == wanted:
            starts.append(i)
            wanted = int(m[2] or m[1]) + 1
    # a list further down is about something else: reasons, or stages of a journey
    if len(starts) < 2 or starts[0] > 3 or any(how in (1, 2, 3) for how, _ in what[:starts[0]]):
        return [(0, len(what))]
    last = next((j for j in range(starts[-1] + 1, len(what)) if what[j][0] in (1, 2, 3)), len(what))
    return list(zip(starts, [*starts[1:], last]))


# about a book of the Bible, and not about whoever it's named after
BOOK = re.compile(r',? (?:Books?|Letters?|Epistles?|Gospel|Revelation|Apocalypse|Prayer|Assumption|Testament|Song|Additions)\b')
# good for somebody only when nothing nearer is there
WIDER = re.compile(r', (?:Tribe|History) of|\(Tribe\)')


SEE = re.compile(r'\bSee (?!also)')


def sent_on(article, part):
    """An entry with nothing of its own to say, only where to look: "See Mary #3", "KJV spelling of Raphah. See Raphah"."""
    said = NUMBERED.sub('', ' '.join(text for _, text in article['blocks'][part[0]:part[1]]), count=1)
    m = SEE.search(said)
    before = re.sub(r'\([^)]*\)', '', said[:m.start()]) if m else said
    return bool(m) and len(said) < 300 and (len(before) < 45 or bool(re.search(r'\b(?:KJV|NLT|RSV|NIV|spelling|rendering|form of|[Nn]ame (?:for|of|used)|translation of)\b', before)))


def names(articles, facts):
    people = json.load(open(os.path.join(facts, 'people.json'), encoding='utf-8'))
    places = json.load(open(os.path.join(facts, 'places.json'), encoding='utf-8'))
    everyone = [{'id': r['id'], 'name': r['n'], 'what': what, 'verses': set(summed(r['v'])),
                 'names': {ones(plain(n)) for n in [r['n'], *r.get('as', []), *r.get('x', [])]} | ({plain(re.sub(r'^(?:Mount|Sea of|Valley of|Plains of|Wilderness of|Waters of|City of) ', '', r['n']))} if what == 'place' else set())}
                for what, rows in (('person', people), ('place', places)) for r in rows]
    of = {}
    for i, a in enumerate(articles):
        if a['kind'] != 'Article':
            continue
        for t in titles(a['title']):
            of.setdefault(t, []).append(i)

    def shared(verses, refs):
        return sum(1 for v in verses if any(first <= v <= last and last - first < 200 for first, last in refs))

    # how many verses each entry has in common with everybody of the name
    score = {}
    for x in everyone:
        for i in {i for n in x['names'] for i in of.get(n, [])}:
            if BOOK.search(articles[i]['title']):
                continue
            kind = re.search(r'\((Person|Place)\)', articles[i]['title'])
            if kind and kind[1].lower() != x['what']:
                continue
            for first, end in parts(articles[i]):
                refs = [r for block in articles[i]['refs'][first:end] for r in block]
                n = shared(x['verses'], refs)
                if n:
                    score[x['id'], (i, first, end)] = n
    most_of_entry, most_of_name = {}, {}
    for (who, entry), n in score.items():
        most_of_entry[entry] = max(most_of_entry.get(entry, 0), n)
        most_of_name[who] = max(most_of_name.get(who, 0), n)

    index = {a['id']: i for i, a in enumerate(articles)}
    out, unsure, alone = {}, [], []
    for x in everyone:
        who = x['id']
        if who in BY_HAND:
            at = index[BY_HAND[who][0]]
            what = articles[at]['blocks']
            first = next(i for i, (_, text) in enumerate(what) if text.startswith(BY_HAND[who][1])) if BY_HAND[who][1] else 0
            end = next((e for f, e in parts(articles[at]) if f == first), len(what))
            if what[first][0] in (1, 2, 3):
                end = next((j for j in range(first + 1, len(what)) if what[j][0] in (1, 2, 3) and what[j][0] <= what[first][0]), len(what))
            out[who] = (at, first, end)
            continue
        if who in NOT:
            continue
        mine = sorted(((n, entry) for (w, entry), n in score.items() if w == who and n == most_of_entry[entry]), key=lambda s: (bool(WIDER.search(articles[s[1][0]]['title'])), -s[0], s[1]))
        if mine:
            # the one with the most verses, and of two alike the one that has the fewest others
            near = bool(WIDER.search(articles[mine[0][1][0]]['title']))
            best = [entry for n, entry in mine if n == mine[0][0] and bool(WIDER.search(articles[entry[0]]['title'])) == near]
            refs = lambda e: sum(len(b) for b in articles[e[0]]['refs'][e[1]:e[2]])
            i, first, end = min(best, key=refs)
            out[who] = (i, first, end) if (first, end) != (0, len(articles[i]['blocks'])) else (i,)
            continue
        # nobody else has the name, and neither does another article
        whole = [i for i in {i for n in x['names'] for i in of.get(n, [])} if len(parts(articles[i])) == 1 and plain(re.sub(r'\s*\(.*', '', articles[i]['title'])) == plain(x['name'])]
        if len(whole) == 1 and not any(y is not x and plain(x['name']) in y['names'] for y in everyone):
            out[who] = (whole[0],)
            alone.append(f"ALONE {who} {articles[whole[0]]['blocks'][0][1][:150]}")
        elif len(x['verses']) > 2 or any(n in of for n in x['names']):
            unsure.append((len(x['verses']), f"{who} {x['name']} ({len(x['verses'])}): {[articles[i]['title'] for n in x['names'] for i in of.get(n, [])][:4]}"))
    # an entry that only sends its reader on is no use. Where it sends them is, when it has their verses
    lost = []
    for x in everyone:
        for _ in range(3):
            if x['id'] not in out:
                break
            i, *where = out[x['id']]
            where = where or [0, len(articles[i]['blocks'])]
            if x['id'] in BY_HAND or not sent_on(articles[i], where):
                break
            found = []
            for link in dict.fromkeys(n for links in articles[i]['links'][where[0]:where[1]] for n in links):
                to = index.get(link)
                if to is None or to == i and len(parts(articles[to])) < 2:
                    continue
                for first, end in parts(articles[to]):
                    if (to, first) != (i, where[0]):
                        n = shared(x['verses'], [r for block in articles[to]['refs'][first:end] for r in block])
                        if n:
                            found.append((n, to, first, end))
            if not found:
                lost.append(f"LOST {x['id']} {articles[i]['title']}: {articles[i]['blocks'][where[0]][1][:120]}")
                del out[x['id']]
                break
            n, to, first, end = max(found, key=lambda f: f[0])
            out[x['id']] = (to, first, end) if (first, end) != (0, len(articles[to]['blocks'])) else (to,)
    return out, [line for _, line in sorted(unsure, reverse=True)] + alone + lost
