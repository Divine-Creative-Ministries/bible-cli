# Making the data

`data/*.json` is made here from four sources, by scripts that need nothing but Python, or Node for the lines of journeys. It's checked in, so nobody has to run this to use it.

```
python3 -I packages/facts/tools/make.py <folder with the downloads> <bible-core.db>
```

The lines between the stops of a journey come after that, because they lead from place to place:

```
node packages/facts/tools/routes.ts <the GeoJsonRoutes folder>
```

The first takes about half a minute. `bible-core.db` is the one the terminal app downloads (`~/.bible-cli/bible-core.db`), and is only read.

## What it's made from

| Folder | What | From | License |
|---|---|---|---|
| `ancient.jsonl`, `geometry.jsonl`, `modern.jsonl`, `shapes/` | Where places were, how sure that is, and the outlines of regions | [Bible-Geocoding-Data](https://github.com/openbibleinfo/Bible-Geocoding-Data), OpenBible.info, commit `7eb18a5` | CC BY 4.0 |
| `tipnr/tipnr.txt` | Who people were and their families | TIPNR in [STEPBible-Data](https://github.com/STEPBible/STEPBible-Data), Tyndale House Cambridge, commit `be4191f` | CC BY 4.0 |
| `GeoJsonRoutes/` | The lines of the Exodus and Paul's journeys | "Bible Routes" by Leen Ritmeyer, `ubs-bible-routes/GeoJsonRoutes` in [ubs-open-license](https://github.com/ubsicap/ubs-open-license), © United Bible Societies 2023, commit `cead258` | CC BY-SA 4.0 |
| `ne_10m_*.geojson` | Coasts, lakes, rivers, today's borders and cities | [Natural Earth](https://github.com/nvkelso/natural-earth-vector), commit `ca96624` | Public domain |

The first letters of each file's sha256, to know you have the same one:

```
b8187aa4737e  ancient.jsonl
e44b10ae46f9  geometry.jsonl
da731f6e110b  modern.jsonl
d595b9163d32  tipnr/tipnr.txt
1ac90796408b  ne_10m_land.geojson
2d036f53dede  ne_10m_lakes.geojson
bb854a900ecb  ne_10m_rivers_lake_centerlines.geojson
74d9c16229c0  ne_10m_admin_0_boundary_lines_land.geojson
69f19da764e6  ne_10m_admin_0_boundary_lines_disputed_areas.geojson
239eec57ac17  ne_10m_admin_0_countries.geojson
9cafef8b7dfb  ne_10m_admin_0_disputed_areas.geojson
fd3fa867a320  ne_10m_populated_places_simple.geojson
d68d124ffbe2  042. Exodus Route1.geojson
9cb4b6bb4993  043. Exodus Route2.geojson
7677719df70c  047. Transjordan.geojson
11de300da53d  054. Crossing the Jordan.geojson
77c916ed9b26  202. First Missionary Journey.geojson
5fc66feea1ae  203. Second Missionary Journey.geojson
846e23c8d679  204. Third Missionary Journey.geojson
8638311bfdac  205. Paul's Voyage to Rome.geojson
```

`shapes/` holds only outlines OpenBible.info made itself. The ones it took from OpenStreetMap have another license (ODbL), so they aren't used: download the files that `geometry.jsonl` lists with `format: "kml"`.

`data/routes.json` is made from work with a share-alike license, so it has that license too, says so at its top, and stays a file of its own.

## Journeys

The stops aren't from anyone's data. `src/journeys.ts` lists them, one by one: a place is a stop when the text says they came to it, with the verse that does. `test/journeys.test.ts` checks every one of them against the verses that name the place.

A line is only a drawing, with nothing on it that says which town is where. `routes.ts` joins the ones of a journey where they meet and takes the shortest way along them from each stop to the next, and it stops when a line doesn't come near a place that's known. Nobody can say which way Israel went, so that line is always drawn broken.

## What we leave out, and why

- **The lines for the 38 years in the wilderness** (`046`). It's a loop that stands for them, and no way anybody went.

- **TIPNR's descriptions.** The `@Brief`, `@Short` and `@Article` texts were written by an AI (the file says so at the top). We take only the columns people sorted by hand: names, verses, families, tribes, and the numbers of the Greek and Hebrew words that are them (`w`), which tell one James from another.
- **Anything no verse says.** Every tie and every role ("King", "Prophet") has a verse where it's said, and `make.py` stops when a role on our own lists isn't in the verse beside it. `LEFT_OUT`, `APART`, `ALSO` and `SAID_IN` in `people.py` are what we changed by hand, each with its reason.
- **Places no Bible of ours names**, and things on OpenBible.info's list that aren't places.
- **Which country a spot is in, right by a line that's argued over.** The map isn't fine enough to say.
- **Dams, their lakes and canals**, which weren't there.

How sure a place is comes from OpenBible.info's score, 0 to 1000, out of what atlases, dictionaries and other scholars' books say. From 900 we say it's known, from 600 likely, from 200 not sure, and below that nobody knows.
