# The dictionary

The [Tyndale Open Bible Dictionary](https://tyndaleopenresources.com): 6,010
articles by scholars on the people, places, things, customs and ideas of the
Bible, with 107 sidebars and 21 charts. Copyright Tyndale House Publishers,
under [CC BY-SA 4.0](LICENSE).

Whoever shows any of it has to say, in these words (`CREDIT` in `src/index.ts`):

> Adapted from Tyndale Open Bible Dictionary. The original work by Tyndale
> House Publishers is available for free at http://www.tyndaleopenresources.com.

`data/` is an adaptation, so it's under the same license, and so is anything
made from it. Keep it a work of its own: don't mix its words into other data or
into articles of ours. The rest of this repository isn't part of it.

The dictionary is written from an evangelical point of view. Where scholars
disagree, about a date or who wrote a book, it often takes a side.

## What we changed

`tools/make.py` makes `data/` out of the XML, and changes no sentence:

- References are written out: "Mt 4:13" is "Matthew 4:13".
- Left out: pictures, maps and what only points to one, the short outlines that
  repeat an article's headings, the asterisks that mark other articles, and
  three sidebars that quote a whole passage of a modern translation.
- An article is a list of paragraphs, list items, quotations, table rows and
  headings.

The opening of an article, for a card or a list, leaves out references in
parentheses and whatever only makes sense on the whole page ("the same as #2 above").

## Which article is about whom

`data/names.json` ties the people and places of `packages/facts` to the
articles, or to the part of one: thirty men called Zechariah share an article,
one to a number. `tools/match.py` decides by the verses, not by the name. An
entry is somebody's when it gives verses that name them and nobody else of the
name has more of them. What the verses can't settle is looked up by hand, and
listed there. 4,056 of the 4,304 have one.

## Making it again

    curl -O https://tyndaleopenresources.com/wp-content/themes/tyndale-openresources/files/TyndaleOpenBibleDictionary.zip
    # sha256 10758ea00dbea7540f9337e43e59c8e4000295c1261e3426bab6f31c31dcff5b
    # unzip it into an empty directory of its own
    python3 -I packages/dictionary/tools/make.py <that directory> -v

`-v` lists the names that found nothing.
