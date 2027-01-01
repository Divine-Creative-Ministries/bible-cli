/**
 * Who ruled and who spoke, and in which years. Claude wrote it one line
 * at a time from the sources, and no line is from memory: each has the place it was
 * read (`says`) and the words that are there, and test/time.test.ts opens the
 * source and looks for them, so a date can't drift from what the scholars wrote.
 * Somebody who knows the subject should still read it over.
 *
 * Nearly all of it is from the Tyndale Open Study Notes, which keep to one set of
 * dates. Tyndale's dictionary has several, and they don't agree with each other.
 *
 * Years are as people count them: -734 is 734 BC, and 30 is AD 30.
 */

/** Where a line was read, and the words to be found there. */
export type Says = readonly [
  /** the study note that starts at a verse, the first page of a book, or an article of the dictionary */
  where: number | `book ${number}` | `article ${string}`,
  words: string,
];

/** Whose column somebody stands in. The ones after the bar have none, and are only told about in words. */
export type Lane = 'one' | 'judah' | 'israel' | 'empire' | 'prophets' | 'judea' | 'rome' | 'church' | 'galilee' | 'priest' | 'abroad';

export interface Span {
  lane: Lane;
  /** in people.json. Null for a name no verse has, and for what isn't a person */
  id: string | null;
  name: string;
  from: number;
  to: number;
  /** when he had the throne to himself. Before it he shared it with his father */
  alone?: number;
  /** the years Kings counts for him, when they aren't all of these */
  counted?: readonly [number, number];
  /** what he was king of, for one who wasn't Israel's or Judah's */
  of?: string;
  /** it was somewhere in these years, and nobody can say it was all of them */
  loose?: true;
  /** what it is, for one that isn't a person: "In exile" */
  thing?: true;
  /** what to call it where there's little room */
  short?: string;
  says: readonly Says[];
  /** a verse that says it, where no note gives a year */
  verse?: number;
  /** what else there is to know, for a page of their own */
  more?: string;
}

const k = (lane: Lane, id: string | null, name: string, from: number, to: number, says: Says | readonly Says[], more: Partial<Span> = {}): Span => ({ lane, id, name, from, to, says: (Array.isArray(says[0]) ? says : [says]) as readonly Says[], ...more });

export const REIGNS: readonly Span[] = [
  // one kingdom
  k('one', 'Saul@1Sa.9.2', 'Saul', -1050, -1011, [['book 9', '1050–1011 BC'], ['book 7', 'anointed Saul as king of all Israel around 1050 BC']], { more: 'Acts 13:21 gives him forty years. The number in 1 Samuel 13:1 is damaged in the Hebrew.' }),
  k('one', 'David@Rut.4.17', 'David', -1011, -971, ['book 10', '1011–971 BC'], { more: 'For his first seven and a half years he was king of Judah only (2 Samuel 5:5).' }),
  k('one', 'Solomon@2Sa.5.14', 'Solomon', -971, -931, [11011041, 'Solomon reigned from 971 to 931 BC']),

  // Judah
  k('judah', 'Rehoboam@1Ki.11.43', 'Rehoboam', -931, -913, [11012001, 'Rehoboam reigned from 931 to 913 BC']),
  k('judah', 'Abijah@1Ki.14.31', 'Abijah', -913, -910, [14013001, 'Abijah reigned from 913 to 910 BC']),
  k('judah', 'Asa@1Ki.15.8', 'Asa', -910, -869, [11015009, 'Asa reigned from 910 to 869 BC']),
  k('judah', 'Jehoshaphat@1Ki.15.24', 'Jehoshaphat', -872, -848, [11022041, 'Including a two-year co-regency with his father, Asa, Jehoshaphat reigned from 872 to 848 BC'], { alone: -869 }),
  k('judah', 'Jehoram@1Ki.22.50', 'Jehoram', -853, -841, [12008017, 'Jehoram reigned from 853 to 841 BC, including a five-year co-regency'], { alone: -848, counted: [-848, -841] }),
  k('judah', 'Ahaziah@2Ki.8.24', 'Ahaziah', -841, -841, [14022002, 'reigned briefly over Judah in 841 BC']),
  k('judah', 'Athaliah@2Ki.8.26', 'Athaliah', -841, -835, [12011003, 'Athaliah ruled over the land from 841 to 835 BC']),
  k('judah', 'Joash@2Ki.11.2', 'Joash', -835, -796, [12012001, 'Joash reigned from 835 to 796 BC']),
  k('judah', 'Amaziah@2Ki.12.21', 'Amaziah', -796, -767, [12014001, 'Amaziah’s reign (796–767 BC)']),
  k('judah', 'Uzziah@2Ki.14.21', 'Uzziah', -792, -740, [14026003, 'Uzziah’s reign (792–740 BC) included a long co-regency with his father, Amaziah (from 792 to 767 BC)'], { alone: -767 }),
  k('judah', 'Jotham@2Ki.15.5', 'Jotham', -750, -735, [14027001, 'with his father, Uzziah (750–740 BC), Jotham became king in his own right and reigned five more years (740–735 BC)'], { alone: -740 }),
  // he was crowned again when his father died in 732, and Kings counts sixteen years from there
  k('judah', 'Ahaz@2Ki.15.38', 'Ahaz', -735, -715, [[12016001, 'to a position of reigning in his stead (735–732 BC)'], [12017001, 'co-reigned with Jotham from about 743 BC']], { more: 'Some think he ruled along with his father before that, from about 743 BC (2 Kings 17:1). Kings seems to count his sixteen years from 731.' }),
  k('judah', 'Hezekiah@2Ki.16.20', 'Hezekiah', -728, -686, [12018001, 'the start of his reign of twenty-nine years (715–686 BC)'], { alone: -715, counted: [-715, -686], more: 'He seems to have ruled along with his father from about 728 BC (2 Kings 18:1). Not every list has that.' }),
  k('judah', 'Manasseh@2Ki.20.21', 'Manasseh', -697, -642, [14033001, 'a co-regency with his father, Hezekiah, from 697 to 686 BC'], { alone: -686 }),
  k('judah', 'Amon@2Ki.21.18', 'Amon', -642, -640, [14033021, 'Amon’s short reign was from 642 to 640 BC']),
  k('judah', 'Josiah@1Ki.13.2', 'Josiah', -640, -609, [14034001, 'was from 640 to 609 BC']),
  k('judah', 'Jehoahaz@2Ki.23.30', 'Jehoahaz', -609, -609, [14036002, 'Jehoahaz’s reign of three months was in 609 BC']),
  k('judah', 'Jehoiakim@2Ki.23.34', 'Jehoiakim', -609, -598, [14036005, 'Jehoiakim reigned from 609 to 598 BC']),
  k('judah', 'Jehoiachin@2Ki.24.6', 'Jehoiachin', -597, -597, [12024008, 'Jehoiachin became king in 597 BC']),
  k('judah', 'Zedekiah@2Ki.24.17', 'Zedekiah', -597, -586, [14036011, 'Zedekiah reigned from 597 to 586 BC']),
  k('judah', null, 'In exile', -586, -538, [23007018, 'exile in Babylon (586–538 BC)'], { thing: true }),
  // he led the first of them home, and he's last named in the year of Haggai
  k('judah', 'Zerubbabel@1Ch.3.19', 'Zerubbabel', -538, -520, [[16012047, 'in the days of Zerubbabel in 538 BC'], ['book 37', '520 BC']], { more: 'The first governor was Sheshbazzar (Ezra 5:14). Zerubbabel is called governor by 520 BC.' }),
  // he read the Law to them once the wall was up
  k('judah', 'Ezra@Ezr.7.1', 'Ezra', -458, -445, [[15007001, 'Ezra arrived in Jerusalem in 458 BC'], [15004021, '445 BC']], { verse: 16008009 }),
  k('judah', 'Nehemiah@Neh.1.1', 'Nehemiah', -445, -430, [[16013006, 'twelve years of service in Jerusalem (445–433 BC)'], ['book 16', '445–430 BC']]),

  // Israel. Where no note has a king's own years, they're the ones between his neighbors'
  k('israel', 'Jeroboam@1Ki.11.26', 'Jeroboam', -931, -910, [28008005, 'Jeroboam I (931–910 BC)']),
  k('israel', 'Nadab@1Ki.14.20', 'Nadab', -910, -909, [[28008005, '931–910 BC'], [14016001, 'King Baasha (909–886 BC)']]),
  k('israel', 'Baasha@1Ki.15.16', 'Baasha', -909, -886, [14016001, 'King Baasha (909–886 BC)']),
  k('israel', 'Elah@1Ki.16.6', 'Elah', -886, -885, [[14016001, '909–886 BC'], [33001005, 'Omri (885–874 BC)']]),
  k('israel', 'Zimri@1Ki.16.9', 'Zimri', -885, -885, [33001005, 'Omri (885–874 BC)'], { verse: 11016015 }),
  k('israel', 'Omri@1Ki.16.16', 'Omri', -885, -874, [33001005, 'Omri (885–874 BC)'], { more: 'At first half of Israel wanted Tibni as their king (1 Kings 16:21–22).' }),
  k('israel', 'Ahab@1Ki.16.28', 'Ahab', -874, -853, [11017001, 'Ahab (874–853 BC)']),
  k('israel', 'Ahaziah@1Ki.22.40', 'Ahaziah', -853, -852, [11017001, 'Ahaziah (853–852 BC)']),
  k('israel', 'Joram@2Ki.1.17', 'Joram', -852, -841, [11017001, 'Joram (852–841 BC)']),
  k('israel', 'Jehu@1Ki.19.16', 'Jehu', -841, -814, [['book 12', '841 BC, when Jehu killed kings Joram and Ahaziah'], [12013001, 'Jehoahaz (814–798 BC)']]),
  k('israel', 'Jehoahaz@2Ki.10.35', 'Jehoahaz', -814, -798, [12013001, 'Jehoahaz (814–798 BC)']),
  k('israel', 'Joash@2Ki.13.9', 'Jehoash', -798, -782, [[12013001, 'Jehoahaz (814–798 BC)'], [12014023, 'the earlier co-regency with his father (793–782 BC)']]),
  k('israel', 'Jeroboam@2Ki.13.13', 'Jeroboam II', -793, -753, [[30001001, 'Jeroboam II (793–753 BC)'], [12014023, 'the beginning of Jeroboam II’s independent reign (782 BC)']], { alone: -782 }),
  k('israel', 'Zechariah@2Ki.14.29', 'Zechariah', -753, -753, [30001001, 'Jeroboam II (793–753 BC)'], { verse: 12015008 }),
  k('israel', 'Shallum@2Ki.15.10', 'Shallum', -752, -752, [12015019, 'during his reign (752–742 BC)'], { verse: 12015013 }),
  k('israel', 'Menahem@2Ki.15.14', 'Menahem', -752, -742, [12015019, 'during his reign (752–742 BC)']),
  k('israel', 'Pekahiah@2Ki.15.22', 'Pekahiah', -742, -740, [[12015019, '752–742 BC'], [12015027, 'to seize the throne of Israel in 740 BC']]),
  k('israel', 'Pekah@2Ki.15.25', 'Pekah', -740, -732, [[23007001, 'Pekah was king of Israel 740–732 BC'], [12015027, 'Pekah confined his influence to Gilead during Menahem’s reign (752–742 BC)']], { more: 'Kings gives him twenty years, which seem to count from 752 BC, when he had only Gilead.' }),
  k('israel', 'Hoshea@2Ki.15.30', 'Hoshea', -732, -722, [[12017001, 'began to rule over Israel in 732 BC'], [12017005, 'The ninth year of King Hoshea’s reign was 722 BC']]),

  // the powers over them. Israel's column is theirs once Israel is gone
  k('empire', 'Shishak@1Ki.11.40', 'Shishak', -945, -924, [14012002, 'Shoshenq I (945–924 BC)'], { of: 'Egypt' }),
  k('empire', 'Hazael@1Ki.19.15', 'Hazael', -843, -798, [[30001004, 'Hazael reigned as king of Damascus (about 843–802 BC)'], [12013001, 'Jehoahaz (814–798 BC)']], { of: 'Aram', verse: 12013022 }),
  k('empire', 'Tiglath-pileser@2Ki.15.19', 'Tiglath-pileser', -744, -727, [12015019, 'seized the throne of Assyria in 744 BC and provided able leadership until his death in 727 BC'], { of: 'Assyria' }),
  k('empire', 'Shalmaneser@2Ki.17.3', 'Shalmaneser', -726, -722, [12017005, 'Shalmaneser V of Assyria (726–722 BC)'], { of: 'Assyria' }),
  k('empire', 'Sargon@Isa.20.1', 'Sargon', -721, -705, [23020001, 'Sargon II (721–705 BC)'], { of: 'Assyria' }),
  k('empire', 'Sennacherib@2Ki.18.13', 'Sennacherib', -705, -681, [23036001, 'Sennacherib of Assyria ruled from 705–681 BC'], { of: 'Assyria' }),
  k('empire', 'Esarhaddon@2Ki.19.37', 'Esarhaddon', -680, -669, [23037038, 'Esarhaddon was king of Assyria from 680–669 BC'], { of: 'Assyria' }),
  k('empire', 'Osnappar@Ezr.4.10', 'Ashurbanipal', -668, -626, [12021001, 'Ashurbanipal (668–626 BC)'], { of: 'Assyria', more: 'Newer lists have him die about 631 BC.' }),
  k('empire', 'Nebuchadnezzar@2Ki.24.1', 'Nebuchadnezzar', -605, -562, [12024001, 'to assume the throne as Nebuchadnezzar II (605–562 BC)'], { of: 'Babylon' }),
  k('empire', 'Evil-merodach@2Ki.25.27', 'Evil-merodach', -561, -560, [24052031, 'Evil-merodach reigned in Babylon 561–560 BC'], { of: 'Babylon' }),
  k('empire', 'Belshazzar@Dan.5.1', 'Belshazzar', -553, -539, [27005001, 'placed his son Belshazzar on the Babylonian throne around 553 BC'], { of: 'Babylon', more: 'His father Nabonidus was king, and had left him in charge of Babylon.' }),
  k('empire', 'Cyrus@2Ch.36.22', 'Cyrus', -539, -530, [[27001021, 'and Babylon (from 539 BC)'], [15004005, 'King Cyrus reigned until 530 BC']], { of: 'Persia', more: 'He had been king of Persia since 559 BC, and took Babylon in 539.' }),
  k('empire', 'Darius@Ezr.4.5', 'Darius', -521, -486, [37001001, 'ruled Persia 521–486 BC'], { of: 'Persia' }),
  k('empire', 'Ahasuerus@Ezr.4.6', 'Xerxes', -486, -465, [15004006, 'the reign of Xerxes (486–465 BC)'], { of: 'Persia', more: 'The Xerxes of Daniel 9:1 is somebody else, the father of Darius the Mede.' }),
  k('empire', 'Artaxerxes@Ezr.4.7', 'Artaxerxes', -465, -424, [16001001, 'Artaxerxes I reigned over Persia from 465 to 424 BC'], { of: 'Persia' }),

  // the prophets. Where only a verse says whose days they were, they stand somewhere in that reign
  k('prophets', 'Samuel@1Sa.1.20', 'Samuel', -1050, -1011, ['book 7', 'until the prophet Samuel anointed Saul as king of all Israel around 1050 BC'], { loose: true, verse: 9025001, more: 'He led Israel before Saul was king too, and nobody can say from which year.' }),
  k('prophets', 'Nathan@2Sa.7.2', 'Nathan', -1011, -971, ['book 10', '1011–971 BC'], { loose: true, verse: 10007002 }),
  k('prophets', 'Gad@1Sa.22.5', 'Gad', -1011, -971, ['book 10', '1011–971 BC'], { loose: true, verse: 10024011, more: 'He was with David while Saul was still king (1 Samuel 22:5).' }),
  k('prophets', 'Ahijah@1Ki.11.29', 'Ahijah', -931, -910, [28008005, 'Jeroboam I (931–910 BC)'], { loose: true, verse: 11014002, more: 'He first spoke to Jeroboam while Solomon was still king (1 Kings 11:29).' }),
  k('prophets', 'Shemaiah@1Ki.12.22', 'Shemaiah', -931, -926, [11012001, '931'], { verse: 14012005 }),
  k('prophets', 'Elijah@1Ki.17.1', 'Elijah', -874, -852, [11017001, 'during the reigns of the third-dynasty kings Ahab (874–853 BC) and Ahaziah (853–852 BC)'], { more: '2 Chronicles 21:12 tells of a letter from him to King Jehoram of Judah, perhaps some years later.' }),
  k('prophets', 'Micaiah@1Ki.22.8', 'Micaiah', -853, -853, [11017001, 'Ahab (874–853 BC)'], { verse: 11022008 }),
  // from when Elijah was taken, under Joram, to his death under Jehoash
  k('prophets', 'Elisha@1Ki.19.16', 'Elisha', -852, -798, [[11017001, 'Joram (852–841 BC)'], [12013001, '814–798 BC']], { verse: 12013014 }),
  k('prophets', 'Jonah@2Ki.14.25', 'Jonah', -793, -753, [['book 32', 'reign of Jeroboam II (793–753 BC)'], ['book 32', 'probably around 755 BC']], { loose: true, verse: 12014025 }),
  k('prophets', 'Amos@Amo.1.1', 'Amos', -755, -755, ['book 30', 'Around 755 BC']),
  k('prophets', 'Hosea@Hos.1.1', 'Hosea', -760, -722, ['book 28', 'Around 760–722 BC']),
  k('prophets', 'Isaiah@2Ki.19.2', 'Isaiah', -740, -685, ['book 23', 'Around 740–685 BC']),
  k('prophets', 'Micah@Jer.26.18', 'Micah', -735, -686, ['book 33', 'Around 735–686 BC']),
  k('prophets', 'Nahum@Nam.1.1', 'Nahum', -663, -612, ['book 34', 'Sometime between 663 and 612 BC'], { loose: true }),
  k('prophets', 'Habakkuk@Hab.1.1', 'Habakkuk', -645, -605, ['book 35', 'Likely between 645 and 605 BC'], { loose: true }),
  k('prophets', 'Zephaniah@Zep.1.1', 'Zephaniah', -635, -622, ['book 36', 'Likely between 635 and 622 BC'], { loose: true }),
  k('prophets', 'Jeremiah@2Ch.35.25', 'Jeremiah', -627, -580, ['book 24', 'Around 627–580 BC']),
  k('prophets', 'Huldah@2Ki.22.14', 'Huldah', -622, -622, [14035020, 'Josiah’s eighteenth year (622 BC)'], { verse: 12022014 }),
  k('prophets', 'Daniel@Ezk.14.14', 'Daniel', -605, -535, ['book 27', 'Around 605–535 BC']),
  k('prophets', 'Ezekiel@Ezk.1.3', 'Ezekiel', -593, -571, ['book 26', 'Around 593–571 BC']),
  k('prophets', 'Obadiah@Oba.1.1', 'Obadiah', -586, -586, ['book 31', 'Around 586 BC'], { more: 'Some scholars put him much earlier, about 845 BC.' }),
  k('prophets', 'Haggai@Ezr.5.1', 'Haggai', -520, -520, ['book 37', '520 BC']),
  k('prophets', 'Zechariah@Ezr.5.1', 'Zechariah', -520, -518, [['book 38', 'in 520 BC'], ['book 38', 'last dated message was delivered in 518 BC']], { more: 'He may have gone on much longer, perhaps to about 470 BC.' }),
  k('prophets', 'Malachi@Mal.1.1', 'Malachi', -499, -400, ['book 39', 'Likely sometime in the 400s BC'], { loose: true }),

  // the days of the New Testament
  k('judea', 'Herod@Mat.2.1', 'Herod', -37, -4, [40002001, 'king of Galilee, Judea, and Samaria (37–4 BC)']),
  k('judea', 'Archelaus@Mat.2.22', 'Archelaus', -4, 6, ['article HerodHerodianFamily', 'Archelaus (4 BC–AD 6)']),
  k('judea', 'Pilate@Mat.27.2', 'Pilate', 26, 36, [42003001, 'Pontius Pilate was governor of Judea from AD 26–36']),
  // king of the lands to the north first, and of Judea too from the first year of Claudius
  k('judea', 'Herod@Act.12.1', 'Herod Agrippa', 41, 44, [['book 44', 'Herod Agrippa I died in AD 44'], ['article HerodHerodianFamily', 'Agrippa I (AD 37–44)'], ['article HerodHerodianFamily', 'AD 41']], { short: 'Agrippa I', more: 'From AD 37 he was king of lands to the north, and of Judea from 41.' }),
  k('judea', 'Felix@Act.23.24', 'Felix', 52, 59, [44023024, 'procurator (Governor) of Judea about AD 52–59']),
  k('judea', 'Festus@Act.24.27', 'Festus', 59, 62, [44024027, 'governor of Judea about AD 59']),
  k('rome', 'Augustus@Luk.2.1', 'Augustus', -27, 14, [42002001, 'ruled the Roman Empire from 27 BC to AD 14']),
  k('rome', 'Tiberius@Mat.22.17', 'Tiberius', 14, 37, [41012016, 'Tiberius Caesar, who reigned from AD 14–37']),
  k('rome', null, 'Caligula', 37, 41, ['article Caesarsthe', 'Caligula (AD 12–41, reigned AD 37–41)']),
  k('rome', 'Claudius@Act.11.28', 'Claudius', 41, 54, [44011028, 'was the Roman emperor in AD 41–54']),
  k('rome', null, 'Nero', 54, 68, [66013003, 'Nero (AD 54–68)']),
  k('rome', null, 'Vespasian', 69, 79, ['article Caesarsthe', 'Vespasian (AD 9–79, reigned AD 69–79)']),
  k('rome', null, 'Titus', 79, 81, ['article Caesarsthe', 'Titus (AD 39–81, reigned AD 79–81)']),
  k('rome', null, 'Domitian', 81, 96, [66013003, 'Domitian (AD 81–96)']),
  k('galilee', 'Herod@Mat.14.1', 'Herod Antipas', -4, 39, [40014001, 'Galilee and Perea (4 BC—AD 39']),
  k('galilee', 'Philip@Luk.3.1', 'Philip', -4, 34, [42003001, 'from 4 BC until his death in AD 34']),
  k('galilee', 'Agrippa@Act.25.13', 'Agrippa', 50, 100, [44025013, 'Herod Agrippa II (ruled AD 50–100)'], { more: 'He was king of Chalcis first, and later of more of the north.' }),
  k('priest', 'Annas@Luk.3.2', 'Annas', 6, 15, [42003002, 'Annas was high priest AD 6–15']),
  k('priest', 'Caiaphas@Mat.26.3', 'Caiaphas', 18, 36, [42003002, 'Caiaphas was the current high priest (AD 18–36)']),
  k('priest', 'Ananias@Act.23.2', 'Ananias', 47, 58, [44023002, 'Ananias was the Jewish high priest from AD 47 to 58']),
  k('abroad', 'Gallio@Act.18.12', 'Gallio', 51, 52, [44018012, 'he was governor around AD 51–52'], { of: 'Achaia' }),
  // the notes and the dictionary have him born between 6 and 4 BC. The cross is AD 30 in one place and 33 in another
  k('church', 'Jesus@Isa.7.14', 'Jesus', -5, 30.3, [[42002002, 'Jesus was born around 6–4 BC'], ['article SignificantNewTestamentEventsAndDates', '30 | Christ is crucified, resurrected, and enthroned']], { more: 'He was born between 6 and 4 BC. The cross was in AD 30 or in AD 33, and this picture has it in 30.' }),
  k('church', null, '1st journey', 47, 48.9, ['article TwoPossibleChronologies', '47–48 | First missionary journey'], { thing: true, short: '1st' }),
  k('church', null, '2nd journey', 49.4, 52.6, [['book 44', 'he probably arrived in early AD 50'], ['book 44', 'Paul then left Corinth not long afterward, probably in the summer or autumn of AD 52']], { thing: true, short: '2nd' }),
  k('church', null, '3rd journey', 53, 57.3, [44018023, 'Paul’s third missionary journey (about AD 53–57)'], { thing: true, short: '3rd' }),
  k('church', null, 'A prisoner', 57.4, 62, [['book 44', 'Paul’s arrest (21:33) was about two years beforehand (AD 57)'], ['book 44', 'Acts ends with Paul under house arrest (AD 60–62)']], { thing: true, short: 'Prison' }),
];

/** What changed everything, written over the columns it changed. */
export interface Turn {
  year: number;
  name: string;
  lanes: readonly Lane[];
  says: Says;
}
export const TURNS: readonly Turn[] = [
  { year: -931, name: 'The kingdom splits', lanes: ['judah', 'israel'], says: [23007017, 'Israel broke away from Judah in 931 BC'] },
  { year: -722, name: 'Samaria falls', lanes: ['israel'], says: [12017005, 'The ninth year of King Hoshea’s reign was 722 BC'] },
  { year: -586, name: 'Jerusalem falls', lanes: ['judah'], says: [14036019, 'The Temple was destroyed in August 586 BC'] },
  { year: -515, name: 'A new temple', lanes: ['judah'], says: [15004005, 'was finished in 515 BC'] },
  { year: 30.3, name: 'The cross', lanes: ['church'], says: ['article SignificantNewTestamentEventsAndDates', '30 | Christ is crucified'] },
  { year: 70, name: 'Jerusalem falls', lanes: ['judea'], says: ['book 44', 'The war ended in AD 70, when Jerusalem and the Temple were destroyed'] },
];

/** The letters, by when they were written. The ones written together share a dot. */
export interface Letter {
  year: number;
  name: string;
  short: string;
  books: readonly number[];
  says: Says;
}
const l = (year: number, name: string, short: string, books: readonly number[], words: string): Letter => ({ year, name, short, books, says: [`book ${books[0]!}`, words] });
export const LETTERS: readonly Letter[] = [
  l(46, 'James', 'James', [59], 'Around AD 46'),
  // it looks back on the first journey, so it stands after it
  l(49.15, 'Galatians', 'Gal.', [48], 'Likely AD 48 or 49'),
  l(50.35, '1 Thessalonians', '1 Thess.', [52], 'Around AD 50'),
  l(51.55, '2 Thessalonians', '2 Thess.', [53], 'Around AD 51'),
  l(54.5, '1 Corinthians', '1 Cor.', [46], 'AD 53–56'),
  l(56, '2 Corinthians', '2 Cor.', [47], 'Around AD 56'),
  l(57.3, 'Romans', 'Romans', [45], 'Likely around AD 57'),
  l(61, 'From prison', 'Prison', [49, 50, 51, 57], 'Traditionally, AD 60–62'),
  l(62.2, 'Hebrews, 1–2 Peter', 'Heb., 1–2 Pet.', [58, 60, 61], 'Most likely the early 60s AD'),
  l(63.4, '1 Timothy, Titus', '1 Tim., Tit.', [54, 56], 'Likely around AD 63'),
  l(64.6, '2 Timothy', '2 Tim.', [55], 'Likely around AD 64'),
  l(87.5, '1, 2 and 3 John', '1–3 Jn', [62, 63, 64], 'Around AD 85–90'),
  l(95, 'Revelation', 'Rev.', [66], 'Most likely the AD 90s'),
];

/**
 * Lives counted by the Bible's own numbers. Each has the year it began, from the
 * first of them, how long it was, and the verses that say so.
 */
export interface Life {
  id: string;
  name: string;
  born: number;
  lived: number;
  verses: readonly number[];
}
/** From Adam, by the ages of Genesis 5 at which each was a father. */
export const FIRST: readonly Life[] = [
  { id: 'Adam@Gen.2.19', name: 'Adam', born: 0, lived: 930, verses: [1005005] },
  { id: 'Seth@Gen.4.25', name: 'Seth', born: 130, lived: 912, verses: [1005003, 1005008] },
  { id: 'Enosh@Gen.4.26', name: 'Enosh', born: 235, lived: 905, verses: [1005006, 1005011] },
  { id: 'Kenan@Gen.5.9', name: 'Kenan', born: 325, lived: 910, verses: [1005009, 1005014] },
  { id: 'Mahalalel@Gen.5.12', name: 'Mahalalel', born: 395, lived: 895, verses: [1005012, 1005017] },
  { id: 'Jared@Gen.5.15', name: 'Jared', born: 460, lived: 962, verses: [1005015, 1005020] },
  { id: 'Enoch@Gen.5.18', name: 'Enoch', born: 622, lived: 365, verses: [1005018, 1005023] },
  { id: 'Methuselah@Gen.5.21', name: 'Methuselah', born: 687, lived: 969, verses: [1005021, 1005027] },
  { id: 'Lamech@Gen.5.25', name: 'Lamech', born: 874, lived: 777, verses: [1005025, 1005031] },
  { id: 'Noah@Gen.5.29', name: 'Noah', born: 1056, lived: 950, verses: [1005028, 1009029] },
];
/** Noah was 600 (Genesis 7:6). */
export const FLOOD = 1656;
/** From Abraham. Jacob was 130 when Joseph was 39: thirty when Pharaoh raised him, seven full years, and two of famine. */
export const FATHERS: readonly Life[] = [
  { id: 'Abraham@Gen.11.26', name: 'Abraham', born: 0, lived: 175, verses: [1025007] },
  { id: 'Sarah@Gen.11.29', name: 'Sarah', born: 10, lived: 127, verses: [1017017, 1023001] },
  { id: 'Ishmael@Gen.16.11', name: 'Ishmael', born: 86, lived: 137, verses: [1016016, 1025017] },
  { id: 'Isaac@Gen.17.19', name: 'Isaac', born: 100, lived: 180, verses: [1021005, 1035028] },
  { id: 'Israel@Gen.25.26', name: 'Jacob', born: 160, lived: 147, verses: [1025026, 1047028] },
  { id: 'Joseph@Gen.30.24', name: 'Joseph', born: 251, lived: 110, verses: [1041046, 1045006, 1047009, 1050026] },
];

/** From Egypt to the first king, for each of the two years scholars give for the Exodus. */
export interface Stretch {
  name: string;
  /** on the picture, where there's less room */
  short?: string;
  early: readonly [number, number];
  late: readonly [number, number];
  says: Says;
}
export const STRETCHES: readonly Stretch[] = [
  { name: 'Egypt, from Moses’ birth', short: 'Egypt', early: [-1526, -1446], late: [-1350, -1270], says: ['book 2', 'either 1526–1446 BC or 1350–1270 BC'] },
  { name: 'The wilderness', early: [-1446, -1406], late: [-1270, -1230], says: ['book 4', 'either 1445–1406 BC or 1269–1230 BC'] },
  { name: 'Joshua', early: [-1406, -1376], late: [-1230, -1200], says: ['book 6', 'either 1406–1376 BC or 1230–1200 BC'] },
  { name: 'The judges', early: [-1376, -1050], late: [-1200, -1050], says: ['book 7', 'either 1376–1050 BC or 1200–1050 BC'] },
];
