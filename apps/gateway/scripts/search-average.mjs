/**
 * Measures the model that search_my_study uses (src/find.ts), and writes
 * src/find-average.ts.
 *
 *   node scripts/search-average.mjs          measure only
 *   node scripts/search-average.mjs --write  measure, and write the averages
 *
 * To the model, two notes about faith are always alike: they share a shape and
 * a subject whatever they say. What every note has in common is taken away
 * before comparing, and so is what every question has in common, which leaves
 * what a note says that others don't. The averages come from the first set of
 * texts below. How well it finds things is measured on the second set, which
 * has no part in them.
 *
 * Every text here was made up for this. Run it again with --write if the model
 * or the size in src/find.ts ever changes. It uses wrangler's own sign-in.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';

const here = (path) => new URL(path, import.meta.url);
const source = readFileSync(here('../src/find.ts'), 'utf8');
const MODEL = source.match(/^const MODEL = '(.+)';$/m)[1];
const SIZE = Number(source.match(/^export const SIZE = (\d+);$/m)[1]);
const CLOSE_ENOUGH = Number(source.match(/^export const CLOSE_ENOUGH = ([\d.]+);$/m)[1]);

/* ---------- for the averages: [title, text], and questions ---------- */

const NOTES = [
  ['','Slept badly but went to early service anyway. Glad I did.'],
  ['Colossians 1','Everything holds together in him. That includes this house.'],
  ['','Dentist at 9. Library books due. Ask Ruth about Friday.'],
  ['Small group','Six of us tonight. Read the chapter aloud and nobody spoke for a minute.'],
  ['Psalm 23','He makes me lie down. I would not have chosen it.'],
  ['','Why does Matthew list only fourteen generations each time?'],
  ['Sermon, Luke 15','The father runs. Dignified men did not run. The older son is lost too, he just never left home.'],
  ['','Repaint the back bedroom. Two coats. The blue one.'],
  ['Prayer list','Rosa’s visa. The Millers. Our new pastor. Rain.'],
  ['Exodus 14','Nobody got wet and nobody helped. They walked.'],
  ['','I read this in the garden before it got hot.'],
  ['Word study: chesed','248 times in the Hebrew text, half of them in the Psalms. Loyal love, kept promises.'],
  ['Ecclesiastes','Vapor, not meaningless. You cannot hold it, that is all.'],
  ['','She laughed at the communion bread again. Four years old.'],
  ['Leadership notes','Say it once clearly. Follow up in writing. Thank people by name.'],
  ['1 Corinthians 13','Read it with my own name in place of love and stopped at patient.'],
  ['','The choir practiced the new song and it was too high.'],
  ['Galatians 5','Fruit is singular. It all comes together or it is not that tree.'],
  ['Christmas Eve talk','No room, no crowd, no announcement to the palace. Shepherds got the news first.'],
  ['','Got the car back. More than they quoted.'],
  ['Ruth 1','She said your people will be my people before anything good had happened.'],
  ['','What did they do with the manna they kept too long? It bred worms.'],
  ['Church history class 4','Wittenberg, 1517. The printing press did as much as the hammer.'],
  ['Daniel 6','He had the habit already. The windows were open before the law was signed.'],
  ['','Walked home the long way and said thank you for about ten things.'],
  ['James 3','A small rudder. I sent that text too fast.'],
  ['Zechariah','A king on a donkey. Read it next to Matthew 21.'],
  ['','Coffee with my brother. He is not ready to come back yet.'],
  ['Romans 12','Do not be squeezed into the mold. List the molds.'],
  ['Missions night','Speaker from Lima. They meet on a roof. They need shoes, not books.'],
  ['','Lost my temper at the kids before breakfast. Said so at lunch.'],
  ['Ezekiel 37','Dry bones first get skin, and only later get breath.'],
  ["Sermon notes, John 13", "He knew the Father had put everything under his power, and the next thing he did was take off his coat and pick up a towel. The pastor stopped there for a while. Power comes first in the sentence and washing comes second. Peter says never, and Jesus says then you have no share with me. We like helping more than we like being helped. Application: let someone do something for you this week and only say thank you. Second application: the feet were still dirty from the road, so this was not a picture of a job, it was a job. We closed with the old hymn and I could not sing the last verse."],
  ["Why four gospels?", "Short version: four witnesses, four audiences, one Lord. Mark moves fast and explains Jewish customs. Matthew keeps saying that it might be fulfilled. Luke says he checked with eyewitnesses and wrote it in order. John tells you his reason near the end, that you may believe. Irenaeus argued for four and only four around 180. What I still want to look up: how early they circulated together, and whether the titles were on the first copies."],
  ["", "Long day. The meeting went two hours over and I came home short with everyone. Sat in the car for ten minutes before going in. I read the psalm for tonight and it was the one that says be still, which I have never liked, because I hear it as be quiet. But the note in the margin says it can mean let go, stop striving, drop your hands. So I sat there with my hands open on the steering wheel like an idiot, and it did help. Said sorry at dinner. Nina said it was fine and passed the potatoes."],
  ["OBSERVED: covenant in Genesis 15", "OBSERVED: The animals are cut in two and laid opposite each other (15:10). A deep sleep falls on Abram (15:12). Only the smoking firepot and the torch pass between the pieces (15:17). PATTERN: The verb for making a covenant here is literally to cut; it occurs with covenant more than eighty times in the Hebrew Bible. INFERENCE: Because Abram does not walk between the pieces, the weight of the promise rests on God alone."],
  ["Talk outline for the men’s breakfast", "Open with the story about the ladder. Then three points. One, you were not made to carry it alone: Elijah under the tree, and the angel brings bread before any advice. Two, say what is true out loud to one person. Three, small and regular beats big and once. Read the passage twice, the second time slowly. Leave ten minutes for tables. Questions for tables: who would notice if you were not fine, and when did you last tell them. Close with the blessing from Numbers."],
  ["Transcript, voice note", "okay so I am walking and I wanted to get this down before I lose it um the thing about the wilderness is that it is not a punishment to start with it is the way there and they were fed every single day and their shoes did not wear out and I think I have been reading my own last two years as if I did something wrong when it might just be the road so I want to go back and read the chapters where they complain and write down what they actually had"],
  ["Colossae background", "Small town in the Lycus valley, near Laodicea and Hierapolis. Past its best by the first century. Known for wool. Paul had not visited; Epaphras started the church. The letter answers a teaching that mixed food rules, special days and angels, though we only hear one side of it. Earthquake in the early sixties. Never properly excavated."],
  ["Verses I keep going back to", "Lamentations 3 on the mornings. The end of Habakkuk when there are no figs. Second Corinthians 4, struck down but not destroyed. Zephaniah where he sings over them. The bit in Mark where the father says I believe, help my unbelief, which may be the most honest thing anyone says to Jesus in that whole book."],
];
const QUESTIONS = ['learning to be patient','the prodigal son','what I read in Exodus','songs we sang','questions about genealogies','stories about my children','notes from Christmas','the meaning of loyal love','what my small group talked about','leading people well','being thankful','when I lost my temper','the Reformation','controlling what I say','Daniel praying','house repairs','missionaries we support','prophecies in Zechariah','friends who left the church','the shepherd psalm','things to do this week','bread and wine','how the law was given','kindness to strangers','what did the pastor say on Sunday','feeling far from God','raising kids','unity in the church','the resurrection','what does this Greek word mean','obedience','hope in hard times'];

/* ---------- for measuring: [id, title, text], what should be found, and what isn't there ---------- */

const KEPT = [
 ['f1','', 'Pastor said to let it go even before he says sorry. Holding on only hurts me.'],
 ['f2','Joseph', 'Joseph wept on his brothers and gave them grain. He did not pay them back for the pit.'],
 ['r1','Sabbath sermon', 'God rested on the seventh day. We rest because he finished, not because we finished. Put the phone away on Sunday.'],
 ['r2','', 'So tired this week. Could not get up for prayer. Lord, help me sleep.'],
 ['m1','', 'We are going to give ten percent this year, before the bills.'],
 ['m2','Generosity series wk 2', 'The widow put in two coins. It is about what is left over in your hand, not what leaves it.'],
 ['a1','', 'Felt sick with worry before the scan. Read Philippians 4 in the car park.'],
 ['v1','Vine and branches', 'Menō occurs ten times in John 15:1-11. The fruit comes from staying, not from trying.'],
 ['p1','Prayers', 'For Sam and his new job. For Mum’s knee. For the school board.'],
 ['p2','', 'He heard us! Sam got the job. Thank you Lord.'],
 ['g1','', 'Bought tomatoes, basil and two loaves for Saturday supper.'],
 ['b1','', 'The boat trip was cancelled because of the wind.'],
 ['l1','Membership class', 'Elders serve three years. Budget vote in May. Bring a dish to share.'],
 ['h1','Hebrews 11', 'Abraham left without a map. Faith is acting on what you have been promised.'],
 ['t1','', 'One what, three who. Father, Son and Spirit. Do not use the egg.'],
 ['k1','', 'What does it mean that David was a man after God’s own heart when he did what he did to Uriah?'],
 ['c1','Romans 8', 'No condemnation. The verdict is already in, so I can stop putting myself on trial every night.'],
 ['c2','', 'I keep thinking about what I did in college. Does he really not remember it?'],
 ['d1','Grandpa', 'Funeral today. "Absent from the body, present with the Lord." Dad cried for the first time I can remember.'],
 ['d2','1 Thess 4', 'Paul does not say do not grieve. He says do not grieve like people with no hope.'],
 ['w1','', 'Dan and I argued about money again. Ephesians 5 is about both of us giving way.'],
 ['w2','Pre-marriage class notes', 'Leave, cleave, one flesh. Agree on a budget. Pray out loud together even when it feels strange.'],
 ['e1','Creation talk', 'Genesis 1 answers who and why more than how. Speaker holds to an old earth. Not everyone agreed.'],
 ['s1','Job', 'God never tells Job why. He shows up. That is the answer.'],
 ['s2','', 'Why would a good God let the baby die? I do not have words for them.'],
 ['x1','Philippians 2', 'He emptied himself. The way up is down. Wash the dishes without telling anyone.'],
 ['x2','Humility sermon - Mark 10', 'James and John wanted the best seats. Greatness is measured by who you serve.'],
 ['i1','Acts 1', 'You will be my witnesses. Start with the street you live on. Invite the Parkers for dinner.'],
 ['i2','', 'Talked with Lena at work about church. She asked good questions about whether Jesus was a real person.'],
 ['j1','Youth night', 'Phones in the basket. Talked about screens and porn and being honest with one friend.'],
 ['n1','Nehemiah', 'He prayed four months before he asked the king. Then he had a list ready.'],
 ['o1','Baptism', 'Buried with him, raised with him. Maddie went under grinning.'],
 ['q1','', 'Is it wrong to be angry with God? David seems to shout at him all the time in the Psalms.'],
 ['u1','Isaiah 53', 'The servant is silent like a lamb. Written about 700 years before the cross. The Ethiopian in Acts 8 was reading this.'],
 ['y1','Bible reading', 'Got behind in Leviticus. Starting again in Mark instead. No guilt.'],
 ['z1','', 'Oil change Thursday. Pick up the kids at four. Call the plumber.'],
];
const WANTED = {
 'forgiving someone who wronged me': ['f1','f2'], 'what I heard about resting': ['r1','r2'], 'tithing': ['m1','m2'], 'times I was anxious': ['a1'], 'abiding in Christ': ['v1'],
 'who am I praying for': ['p1'], 'answered prayer': ['p2'], 'trusting God without knowing where it leads': ['h1'], 'how can God be three in one': ['t1'], 'why did God love David after he sinned': ['k1'],
 'baptism': ['o1'], 'guilt over my past': ['c2','c1'], 'grief when someone dies': ['d1','d2'], 'marriage advice': ['w1','w2'], 'how old is the earth': ['e1'], 'why does God allow suffering': ['s1','s2'],
 'being humble and serving': ['x1','x2'], 'sharing my faith with other people': ['i1','i2'], 'temptation and lust': ['j1'], 'planning and patience before acting': ['n1'], 'Old Testament prophecies about Jesus': ['u1'],
 'am I allowed to be mad at God': ['q1'], 'falling behind on my reading plan': ['y1'], 'giving money away': ['m1','m2'], 'evangelism': ['i1','i2'], 'the trinity': ['t1'], 'losing my grandfather': ['d1'], 'staying connected to Jesus to grow': ['v1'],
};
const ABSENT = ['speaking in tongues', 'what does Revelation say about the beast', 'women in ministry', 'Nebuchadnezzar’s dream', 'fasting', 'circumcision in Galatians', 'my trip to Israel', 'spiritual gifts'];

/* ---------- */

const asKept = ([title, body]) => `title: ${title || 'none'} | text: ${body}`;
const asAsked = (query) => `task: search result | query: ${query}`;
const long = (v) => Math.hypot(...v);
const unit = (v) => v.map((x) => x / long(v));
const average = (list) => list[0].map((_, i) => list.reduce((sum, v) => sum + v[i], 0) / list.length);
const less = (v, a) => unit(v.map((x, i) => x - a[i]));
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const at = (list, part) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)].toFixed(2);

const { env, dispose } = await getPlatformProxy({ configPath: here('../wrangler.jsonc').pathname, persist: false });
const read = async (input) => (await env.AI.run(MODEL, { input, dimensions: SIZE })).data.map((d) => unit(d.embedding));

const questions = [...Object.keys(WANTED), ...ABSENT];
const [notesRead, questionsRead, kept, asked] = [await read(NOTES.map(asKept)), await read(QUESTIONS.map(asAsked)), await read(KEPT.map(([, title, body]) => asKept([title, body]))), await read(questions.map(asAsked))];
await dispose();
const OF_NOTES = average(notesRead);
const OF_QUESTIONS = average(questionsRead);

function measure(name, k, a) {
  let first = 0;
  let three = 0;
  let sum = 0;
  let tooFar = 0;
  const right = [];
  const wrong = [];
  const absent = [];
  questions.forEach((q, i) => {
    const list = KEPT.map(([id], j) => ({ id, close: dot(a[i], k[j]) })).sort((x, y) => y.close - x.close);
    if (!WANTED[q]) return void absent.push(list[0].close);
    const place = list.findIndex((r) => WANTED[q].includes(r.id));
    first += place === 0;
    three += place < 3;
    sum += 1 / (place + 1);
    tooFar += list[place].close < CLOSE_ENOUGH;
    for (const r of list) (WANTED[q].includes(r.id) ? right : wrong).push(r.close);
  });
  const n = Object.keys(WANTED).length;
  console.log(`${name.padEnd(12)} right first ${first}/${n}, in the first three ${three}/${n}, on average ${(sum / n).toFixed(3)}, none close enough ${tooFar}/${n}`);
  console.log(`${''.padEnd(12)} what fits (10%, 25%, 50%): ${[0.1, 0.25, 0.5].map((p) => at(right, p)).join(' ')}   what doesn't (50%, 90%, 95%): ${[0.5, 0.9, 0.95].map((p) => at(wrong, p)).join(' ')}   nearest to what isn't there (50%, most): ${at(absent, 0.5)} ${at(absent, 1)}`);
}
console.log(`${MODEL}, ${SIZE} numbers, close enough at ${CLOSE_ENOUGH}`);
measure('as it comes', kept, asked);
measure('less average', kept.map((v) => less(v, OF_NOTES)), asked.map((v) => less(v, OF_QUESTIONS)));

if (process.argv.includes('--write')) {
  const packed = (v) => Buffer.from(Int16Array.from(v, (x) => Math.round(x * 32767)).buffer).toString('base64');
  writeFileSync(here('../src/find-average.ts'), `/**
 * What every note, and every question, has in common to the search model.
 * Written by scripts/search-average.mjs, for ${MODEL} at ${SIZE} numbers. Don't edit it.
 */
export const NOTES_AVERAGE = '${packed(OF_NOTES)}';
export const QUESTIONS_AVERAGE = '${packed(OF_QUESTIONS)}';
`);
  console.log('wrote src/find-average.ts');
}
