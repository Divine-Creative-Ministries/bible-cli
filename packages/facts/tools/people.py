"""
Everyone the Bible names, and their families, out of TIPNR (Tyndale House, Cambridge).

What's kept is what the scholars there sorted out by hand: who is who among people of one name,
every verse each is named in, and who was whose father, wife or brother. The file also has
descriptions, and those were written by an AI, so none of them are read here.

A family tie is only kept with a verse that has both of them and a word like "son" or "wife". That
leaves out what comes from tradition (Naamah as Noah's wife) or was worked out (the parents of Mary).
"""
import re
from collections import Counter, defaultdict

BOOKS = ('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam '
         'Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev').split()
NUMBER = {b: i + 1 for i, b in enumerate(BOOKS)}
REF = re.compile(r'\b([1-3]?[A-Z][A-Za-z]+)\.(\d+)\.(\d+)')

# What someone was. The file's own column is only believed about kings, and then only when a verse has the word close
# to the name: its other roles are missing for some (Amos, Pilate) and doubtful for others (Barak as a judge).
KINGS = {'King': 'King', 'Emperor': 'King', 'Pharaoh': 'Pharaoh'}
NOT_KINGS = {'Achbor@Gen.36.38', 'Hadad@1Ki.11.14'}    # a king's father, and one of a royal house
SAYS = {'King': r'king|reign(?:ed)?', 'Pharaoh': 'pharaoh'}
CLOSE = 7    # words
# The land each of these was king of, which `lands` looks up in the verses that are about him. Two kings were called Ahaziah,
# two Joash and two Jehoahaz, and it tells them apart.
KING_OF = {
    'Israel': 'Saul@1Sa.9.2 David@Rut.4.17 Solomon@2Sa.5.14 Jeroboam@1Ki.11.26 Nadab@1Ki.14.20 Baasha@1Ki.15.16 Elah@1Ki.16.6 Zimri@1Ki.16.9 Omri@1Ki.16.16 Ahab@1Ki.16.28 Ahaziah@1Ki.22.40 Joram@2Ki.1.17 Jehu@1Ki.19.16 '
              'Jehoahaz@2Ki.10.35 Joash@2Ki.13.9 Jeroboam@2Ki.13.13 Zechariah@2Ki.14.29 Shallum@2Ki.15.10 Menahem@2Ki.15.14 Pekahiah@2Ki.15.22 Pekah@2Ki.15.25 Hoshea@2Ki.15.30',
    'Judah': 'Rehoboam@1Ki.11.43 Abijah@1Ki.14.31 Asa@1Ki.15.8 Jehoshaphat@1Ki.15.24 Jehoram@1Ki.22.50 Ahaziah@2Ki.8.24 Joash@2Ki.11.2 Amaziah@2Ki.12.21 Uzziah@2Ki.14.21 Jotham@2Ki.15.5 Ahaz@2Ki.15.38 Hezekiah@2Ki.16.20 '
             'Manasseh@2Ki.20.21 Amon@2Ki.21.18 Josiah@1Ki.13.2 Jehoahaz@2Ki.23.30 Jehoiakim@2Ki.23.34 Jehoiachin@2Ki.24.6 Zedekiah@2Ki.24.17',
    'Judea': 'Herod@Mat.2.1',
    'Egypt': 'Shishak@1Ki.11.40',
    'Cush': 'Tirhakah@2Ki.19.9',
    'Moab': 'Mesha@2Ki.3.4',
    'Aram': 'Hazael@1Ki.19.15',
    'Assyria': 'Tiglath-pileser@2Ki.15.19 Shalmaneser@2Ki.17.3 Sargon@Isa.20.1 Sennacherib@2Ki.18.13 Esarhaddon@2Ki.19.37',
    'Babylon': 'Nebuchadnezzar@2Ki.24.1 Evil-merodach@2Ki.25.27 Belshazzar@Dan.5.1',
    'Persia': 'Cyrus@2Ch.36.22 Darius@Ezr.4.5 Ahasuerus@Ezr.4.6 Artaxerxes@Ezr.4.7',
}
# The others, each with the verse that says it. `role_of` checks that it does.
ROLE_IN = """
King: Herod@Act.12.1 Act.12.1, Agrippa@Act.25.13 Act.25.13
Tetrarch: Herod@Mat.14.1 Mat.14.1, Philip@Luk.3.1 Luk.3.1, Lysanias@Luk.3.1 Luk.3.1
High priest: Aaron@Exo.4.14 Ezr.7.5, Hilkiah@2Ki.22.4 2Ki.22.4, Joshua@Ezr.2.2 Hag.1.1, Seraiah@2Ki.25.18 2Ki.25.18, Caiaphas@Mat.26.3 Mat.26.3, Annas@Luk.3.2 Act.4.6,
  Ananias@Act.23.2 Act.23.2, Abiathar@1Sa.22.20 Mrk.2.26, Eliashib@Neh.12.10 Neh.3.1
Priest: Eleazar@Exo.6.23 Num.26.3, Ithamar@Exo.6.23 Num.4.28, Nadab@Exo.6.23 Exo.28.1, Abihu@Exo.6.23 Exo.28.1, Phinehas@Exo.6.25 Num.25.11, Eli@1Sa.1.3 1Sa.1.9, Hophni@1Sa.1.3 1Sa.1.3, Phinehas@1Sa.1.3 1Sa.1.3,
  Ahimelech@1Sa.14.3 1Sa.21.1, Zadok@2Sa.8.17 2Sa.15.27, Jehoiada@2Ki.11.4 2Ki.11.9, Uriah@2Ki.16.10 2Ki.16.11, Azariah@2Ch.26.17 2Ch.26.17, Pashhur@Jer.20.1 Jer.20.1,
  Melchizedek@Gen.14.18 Gen.14.18, Jethro@Exo.2.18 Exo.3.1, Zechariah@Luk.1.5 Luk.1.5
Priest and scribe: Ezra@Ezr.7.1 Neh.8.9
Scribe: Shebna@2Ki.18.18 2Ki.18.18
Diviner: Balaam@Num.22.5 Jos.13.22
The Christ: Jesus@Isa.7.14 Mat.1.16
Prophet and priest: Ezekiel@Ezk.1.3 Ezk.2.5
Prophet: Moses@Exo.2.10 Deu.34.10, Miriam@Exo.15.20 Exo.15.20, Nathan@2Sa.7.2 2Sa.7.2, Gad@1Sa.22.5 1Sa.22.5, Ahijah@1Ki.11.29 1Ki.11.29, Shemaiah@1Ki.12.22 2Ch.12.5, Iddo@2Ch.9.29 2Ch.13.22,
  Jehu@1Ki.16.1 1Ki.16.7, Elijah@1Ki.17.1 1Ki.18.36, Elisha@1Ki.19.16 2Ki.9.1, Micaiah@1Ki.22.8 1Ki.22.8, Huldah@2Ki.22.14 2Ki.22.14, Oded@2Ch.28.9 2Ch.28.9, Uriah@Jer.26.20 Jer.26.20, Isaiah@2Ki.19.2 2Ki.19.2,
  Jeremiah@2Ch.35.25 2Ch.36.12, Daniel@Ezk.14.14 Mat.24.15, Joel@Jol.1.1 Act.2.16, Amos@Amo.1.1 Amo.7.12, Jonah@2Ki.14.25 2Ki.14.25, Micah@Jer.26.18 Jer.26.18, Habakkuk@Hab.1.1 Hab.1.1, Haggai@Ezr.5.1 Hag.1.1,
  Zechariah@Ezr.5.1 Zec.1.1, Hosea@Hos.1.1 Hos.1.1, Obadiah@Oba.1.1 Oba.1.1, Nahum@Nam.1.1 Nam.1.1, Zephaniah@Zep.1.1 Zep.1.1, Malachi@Mal.1.1 Mal.1.1, Silas@Act.15.22 Act.15.32,
  John@Mat.3.1 Mrk.11.32, Anna@Luk.2.36 Luk.2.36, Agabus@Act.11.28 Act.21.10
Prophet and judge: Deborah@Jdg.4.4 Jdg.4.4, Samuel@1Sa.1.20 1Sa.3.20
Judge: Tola@Jdg.10.1 Jdg.10.2, Jair@Jdg.10.3 Jdg.10.3, Jephthah@Jdg.11.1 Jdg.12.7, Ibzan@Jdg.12.8 Jdg.12.8, Elon@Jdg.12.11 Jdg.12.11, Abdon@Jdg.12.13 Jdg.12.13, Samson@Jdg.13.24 Jdg.16.31, Othniel@Jos.15.17 Jdg.3.10
Apostle: Peter@Mat.4.18 Mat.10.2, Andrew@Mat.4.18 Mat.10.2, James@Mat.4.21 Mat.10.2, John@Mat.4.21 Mat.10.2, Philip@Mat.10.3 Mat.10.2, Bartholomew@Mat.10.3 Mat.10.2, Thomas@Mat.10.3 Mat.10.2, Matthew@Mat.9.9 Mat.10.2,
  James@Mat.10.3 Mat.10.2, Judas@Mat.10.3 Mat.10.2, Simon@Mat.10.4 Mat.10.2, Judas@Mat.10.4 Mat.10.2, Matthias@Act.1.23 Act.1.26, Paul@Act.7.58 Rom.1.1, Barnabas@Act.4.36 Act.14.14
Queen: Esther@Est.2.7 Est.5.3, Vashti@Est.1.9 Est.1.9, Athaliah@2Ki.8.26 2Ki.11.3
Emperor: Augustus@Luk.2.1 Luk.2.1, Claudius@Act.11.28 Act.11.28, Tiberius@Mat.22.17 Luk.3.1
Governor: Pilate@Mat.27.2 Mat.27.2, Felix@Act.23.24 Act.23.24, Festus@Act.24.27 Act.26.30, Quirinius@Luk.2.2 Luk.2.2, Sergius_Paulus@Act.13.7 Act.13.7, Gallio@Act.18.12 Act.18.12, Gedaliah@2Ki.25.22 2Ki.25.23, Zerubbabel@1Ch.3.19 Hag.1.1, Nehemiah@Neh.1.1 Neh.8.9
"""
# The word a verse has for it. Some of the twelve prophets are never called one: their books say that the word of the LORD
# came to them, or a vision.
WORD_IN = {'King': r'king|reigned', 'Tetrarch': 'tetrarch', 'High priest': r'high priest|chief priest', 'Priest': r'priests?', 'Priest and scribe': r'priest and scribe', 'Scribe': r'scribe', 'Diviner': r'diviner|soothsayer', 'The Christ': r'christ', 'Prophet and priest': r'prophet', 'Prophet': r'prophet(?:ess)?s?|prophes\w+|seer|vision|word of the LORD', 'Judge': r'judged?|judging', 'Prophet and judge': r'prophet(?:ess)?', 'Apostle': r'apostles?',
           'Queen': r'queen|reign(?:ed)?', 'Emperor': r'c(?:ae|æ|e)sar|emperor', 'Governor': r'governor|proconsul|deputy'}
TRIBES = 'Reuben Simeon Levi Judah Dan Naphtali Gad Asher Issachar Zebulun Joseph Benjamin Ephraim Manasseh'.split()

KIN = {
    'parent': r'sons?|daughters?|fathers?|fathered|mothers?|begat|begot|begotten|bore|born|bare|children|child|descendants?|offspring|firstborn',
    'sibling': r'brothers?|sisters?|brethren|sons?|daughters?|children|firstborn|born|bore|bare',
    'partner': r'wife|wives|husband|married|marry|marriage|concubines?|pledged|betrothed|espoused',
}
KIN = {k: re.compile(r'\b(?:%s)\b' % v, re.I) for k, v in KIN.items()}
# how many verses away the other one can be named: "She also gave birth to Koz" stands a verse after Helah
NEAR = 4

# Ties that can be read more than one way, so they're not ours to settle.
LEFT_OUT = [
    ('Mary@Mat.1.16', ('James@Mat.13.55', 'Joses@Mat.13.55', 'Simon@Mat.13.55', 'Jude@Mat.13.55')),    # called Jesus' brothers. Whose sons they were, churches read differently
    ('Joseph@Mat.1.16', ('James@Mat.13.55', 'Joses@Mat.13.55', 'Simon@Mat.13.55', 'Jude@Mat.13.55')),
    ('Nahash@2Sa.17.25', ('David@Rut.4.17', 'Zeruiah@1Sa.26.6')),    # Abigail's father there, or Jesse's wife
    ('Sarah@Gen.11.29', ('Terah@Gen.11.24',)),    # Genesis 11:31 has her as his daughter-in-law, and 20:12 as his daughter
    ('Ahasuerus@Ezr.4.6', ('Darius@Dan.5.31',)),    # the father in Daniel 9:1 has the same name, and may be somebody else
    ('Mary@Mat.27.56', ('Alphaeus@Mat.10.3', 'James@Mat.10.3')),    # John 19:25 has her as the wife of Clopas, and which James was hers it doesn't say
    ('Caleb@Num.13.6', ('Kenaz@Num.32.12',)),    # whether Kenaz or Othniel is the brother in Joshua 15:17 can be read both ways
    ('Senaah@1Ch.9.7', ('Judah@Neh.11.9',)),    # one side has it as a father, and the other as a town
    ('Athaliah@2Ki.8.26', ('Jehosheba@2Ki.11.2',)),    # 2 Kings 11:2 has Jehosheba as Joram's daughter, and doesn't say by which wife
    ('Ezra@Ezr.7.1', ('Jehozadak@1Ch.6.14',)),    # Nehemiah 12:26 only has the two in one sentence, and they lived more than a century apart
    ('Judah@Gen.29.35', ('Tamar@Gen.38.6',)),    # she was the wife of his sons, and never his
    ('Caleb@1Ch.2.9', ('Regem@1Ch.2.47', 'Jotham@1Ch.2.47', 'Geshan@1Ch.2.47', 'Pelet@1Ch.2.47', 'Ephah@1Ch.2.47', 'Shaaph@1Ch.2.47')),    # the sons of Jahdai, and who that was isn't said
]
# Ties a verse does say, where "father" or "son" may well be further back in the family. They're kept as unsure.
UNSURE = [
    ('Belshazzar@Dan.5.1', 'Nebuchadnezzar@2Ki.24.1'),    # Babylon's own records have Nabonidus as his father
    ('Nathan@2Sa.7.2', 'Azariah@1Ki.4.5'), ('Nathan@2Sa.7.2', 'Zabud@1Ki.4.5'),    # David had a son called Nathan too, and 1 Kings 4:5 doesn't say which of the two it means
    ('Ezra@Ezr.7.1', 'Seraiah@2Ki.25.18'),    # the list in Ezra 7 leaves out names, and Seraiah was put to death 128 years before Ezra came
]
# Ties with a verse that says it better than the one `tie` finds, which can be about somebody else in it: 1 Samuel 25:14
# has David, and Abigail as "Nabal's wife". The verse has to name one of the two, and the other not far from it.
SAID_IN = """
Gen.4.2 Abel@Gen.4.2 Eve@Gen.3.20
Gen.10.16 Amorites@Gen.10.16 Jebusites@Gen.10.16
Gen.10.17 Hivites@Gen.10.17 Amorites@Gen.10.16 Jebusites@Gen.10.16
Gen.16.3 Abraham@Gen.11.26 Hagar@Gen.16.1
Gen.29.23 Israel@Gen.25.26 Leah@Gen.29.16
Gen.30.4 Israel@Gen.25.26 Bilhah@Gen.29.29
Exo.2.21 Moses@Exo.2.10 Zipporah@Exo.2.21
Exo.2.22 Gershom@Exo.2.22 Zipporah@Exo.2.21
Exo.18.4 Eliezer@Exo.18.4 Zipporah@Exo.2.21
Rut.4.13 Boaz@Rut.2.1 Ruth@Rut.1.4
1Sa.25.42 David@Rut.4.17 Abigail@1Sa.25.3
2Sa.3.3 David@Rut.4.17 Maacah@2Sa.3.3
2Sa.3.4 David@Rut.4.17 Haggith@2Sa.3.4 Abital@2Sa.3.4 Adonijah@2Sa.3.4
1Ki.2.22 Solomon@2Sa.5.14 Adonijah@2Sa.3.4
2Ki.8.18 Jehoram@1Ki.22.50 Athaliah@2Ki.8.26
1Ch.2.16 Jesse@Rut.4.17 Abigail@2Sa.17.25
1Ch.4.6 Ashhur@1Ch.2.24 Ahuzzam@1Ch.4.6
1Ch.4.25 Shaul@Gen.46.10 Shallum@1Ch.4.25
1Ch.7.36 Zophah@1Ch.7.35 Beera@1Ch.7.37 Bezer@1Ch.7.37 Hod@1Ch.7.37 Shamma@1Ch.7.37 Shilshah@1Ch.7.37 Ithran@1Ch.7.37
1Ch.8.16 Beriah@1Ch.8.13 Ahio@1Ch.8.14 Shashak@1Ch.8.14 Jeremoth@1Ch.8.14 Zebadiah@1Ch.8.15 Arad@1Ch.8.15 Eder@1Ch.8.15
1Ch.26.2 Meshelemiah@1Ch.9.21 Elam@1Ch.26.3 Jehohanan@1Ch.26.3 Eliehoenai@1Ch.26.3
2Ch.11.19 Jeush@2Ch.11.19 Rehoboam@1Ki.11.43 Mahalath@2Ch.11.18
2Ch.11.20 Rehoboam@1Ki.11.43 Attai@2Ch.11.20
Neh.1.2 Nehemiah@Neh.1.1 Hanani@Neh.1.2
Hos.1.4 Hosea@Hos.1.1 Jezreel@Hos.1.4
Mat.13.55 Jesus@Isa.7.14 James@Mat.13.55 Jude@Mat.13.55
"""
# Joseph is on Jesus' page as Mary's husband, which is how Matthew 1:16 puts it.
NOT_FATHER = ('Jesus@Isa.7.14', 'Joseph@Mat.1.16')
# Whose tribe a verse says outright, though their fathers aren't followed back to it here.
TRIBE_IN = {
    'Jesus@Isa.7.14': 'Judah',    # Hebrews 7:14
    **{f'{who}@1Ch.2.47': 'Judah' for who in ('Regem', 'Jotham', 'Geshan', 'Pelet', 'Ephah', 'Shaaph')},    # in the list 1 Chronicles 2:3 starts
}
# The man and his other name. TIPNR goes by the one that's there most, which is the nation's.
CALLED = {'Israel@Gen.25.26': 'Jacob'}
# What someone else was called, with the verse that says so or has them by it. TIPNR's own list also has slips of
# the pen (Manasseh for Moses in Judges 18:30) and guesses, so a name that isn't here is only for finding someone by.
ALSO = """
Abraham@Gen.11.26 Abram Gen.17.5, Sarah@Gen.11.29 Sarai Gen.17.15, Israel@Gen.25.26 Israel Gen.32.28, Esau@Gen.25.25 Edom Gen.25.30, Benjamin@Gen.35.18 Ben-oni Gen.35.18,
Joseph@Gen.30.24 Zaphenath-paneah Gen.41.45, Joshua@Exo.17.9 Hoshea Num.13.16, Jethro@Exo.2.18 Reuel Exo.2.18, Gideon@Jdg.6.11 Jerubbaal Jdg.7.1, Naomi@Rut.1.2 Mara Rut.1.20,
Ish-bosheth@2Sa.2.8 Esh-baal 1Ch.8.33, Mephibosheth@2Sa.4.4 Merib-baal 1Ch.8.34, Solomon@2Sa.5.14 Jedidiah 2Sa.12.25, Ornan@2Sa.24.16 Araunah 2Sa.24.16, Uzziah@2Ki.14.21 Azariah 2Ki.15.1,
Ahaziah@2Ki.8.24 Jehoahaz 2Ch.21.17, Tiglath-pileser@2Ki.15.19 Pul 1Ch.5.26, Jehoahaz@2Ki.23.30 Shallum Jer.22.11, Jehoiakim@2Ki.23.34 Eliakim 2Ki.23.34, Jehoiachin@2Ki.24.6 Jeconiah Jer.24.1,
Jehoiachin@2Ki.24.6 Coniah Jer.22.24, Zedekiah@2Ki.24.17 Mattaniah 2Ki.24.17, Pashhur@Jer.20.1 Magor-missabib Jer.20.3, Esther@Est.2.7 Hadassah Est.2.7, Daniel@Ezk.14.14 Belteshazzar Dan.1.7,
Hananiah@Dan.1.6 Shadrach Dan.1.7, Mishael@Dan.1.6 Meshach Dan.1.7, Azariah@Dan.1.6 Abednego Dan.1.7,
Jesus@Isa.7.14 Christ Mat.1.16, Jesus@Isa.7.14 Messiah Jhn.1.41, Jesus@Isa.7.14 Immanuel Mat.1.23, Peter@Mat.4.18 Simon Mat.4.18, Peter@Mat.4.18 Cephas Jhn.1.42, Matthew@Mat.9.9 Levi Mrk.2.14,
Thomas@Mat.10.3 Didymus Jhn.11.16, Barnabas@Act.4.36 Joseph Act.4.36, Joseph@Act.1.23 Barsabbas Act.1.23, Joseph@Act.1.23 Justus Act.1.23, Tabitha@Act.9.36 Dorcas Act.9.36,
Mark@Act.12.12 John Act.12.12, Simeon@Act.13.1 Niger Act.13.1, Bar-jesus@Act.13.6 Elymas Act.13.8, Paul@Act.7.58 Saul Act.13.9, Judas@Act.15.22 Barsabbas Act.15.22, Silas@Act.15.22 Silvanus 1Th.1.1, Priscilla@Act.18.2 Prisca Rom.16.3,
Justus@Col.4.11 Jesus Col.4.11
"""
# The ones of a much-used name that the Bible itself tells apart, and the verse that does.
IN_FULL = {
    'John@Mat.3.1': ('John the Baptist', 'Mat.3.1'), 'Judas@Mat.10.4': ('Judas Iscariot', 'Mat.10.4'), 'Simon@Mat.10.4': ('Simon the Zealot', 'Act.1.13'), 'Simon@Mat.27.32': ('Simon of Cyrene', 'Mrk.15.21'),
    'Simon@Mat.26.6': ('Simon the Leper', 'Mat.26.6'), 'Herod@Mat.14.1': ('Herod the Tetrarch', 'Mat.14.1'), 'Philip@Act.6.5': ('Philip the Evangelist', 'Act.21.8'), 'Joseph@Mat.27.57': ('Joseph of Arimathea', 'Jhn.19.38'),
}
# Names TIPNR gives to someone that not everybody would, so whoever has them stands on their own here.
APART = {
    'Alphaeus@Mat.10.3': {'Clopas': ('Clopas', 'Cleophas'), 'Cleopas': ('Cleopas',)}, 'Zerubbabel@1Ch.3.19': {'Sheshbazzar': ('Sheshbazzar',)}, 'Sennacherib@2Ki.18.13': {'Sargon': ('Sargon',)},
    'Barak@Jdg.4.6': {'Bedan': ('Bedan',)}, 'Jehoiada@2Ki.11.4': {'Berechiah': ('Barachiah', 'Berekiah', 'Barachias')}, 'Ahimelech@1Sa.14.3': {'Ahijah': ('Ahijah', 'Ahiah')},
    'Kedemah@Gen.25.15': {'Nodab': ('Nodab',)}, 'Caleb@1Ch.2.9': {'Carmi': ('Carmi', 'Karmi')}, 'Tiglath-pileser@2Ki.15.19': {'': ('Jareb',)}, 'Claudius@Act.11.28': {'': ('Caesar', 'Cesar')},
    'Nero@Php.4.22': {'': ('Caesar', 'Cesar')}, 'Jehoiachin@2Ki.24.6': {'': ('Shallum',)}, 'Zedekiah@2Ki.24.17': {'': ('Jehoiakim',)}, 'Jonadab@2Sa.13.3': {'': ('Jonathan',)}, 'Judah@Gen.29.35': {'': ('Jew', 'Jews', 'Jewish', 'David', 'Judea')}, 'Javan@Gen.10.2': {'': ('Greek', 'Greeks', 'Gentile', 'Gentiles', 'Greece')},
}
# TIPNR has Deborah's husband down as a woman.
MEN = {'Lappidoth@Jdg.4.4'}
# Verses TIPNR counts that are about somebody else: Luke 3:1 is about Tiberius, Acts 27:1 has only the name of a regiment, and
# the Xerxes of Daniel 9:1 is the father of Darius the Mede.
NOT_THEM = {'Augustus@Luk.2.1': 'Luk.3.1 Act.27.1', 'Ahasuerus@Ezr.4.6': 'Dan.9.1'}
# The words for the people, and titles. Nobody goes by them.
NOT_A_NAME = re.compile(r'(?:ites?|eans?|ians?|Jews?|Jewish|Greeks?|Lord|Pharaoh|Queen|Caesar|Cesar|Cæsar|Gentiles?)$')


def key(unique):
    """'Barnabas@Act.4.36-Col' without what's after the first place, which changes when another verse is found."""
    unique = re.sub(r'\([^)]*\)', '', unique).strip()
    return re.sub(r'(@[^-]+)-.*$', r'\1', unique)


def verses(cell):
    return {NUMBER[b] * 1_000_000 + int(c) * 1000 + int(v) for b, c, v in REF.findall(cell) if b in NUMBER}


def names_in(cell):
    """The English names in "Bethlehem =ESV,NIV; Beth-lehem =KJV"."""
    out = []
    for part in cell.split(';'):
        for name in part.split('=')[0].split(','):
            name = re.sub(r'\([^)]*\)|\[[^\]]*\]', '', name).strip()
            if name and name[0].isupper() and len(name) < 40:
                out.append(name)
    return out


def shown(name):
    return name.replace('_', ' ').strip()


def read(path):
    records = re.split(r'\n(?=\$=+ ?(?:PERSON|PLACE|OTHER))', open(path, encoding='utf-8-sig').read())
    people = {}
    for r in records[1:]:
        rows = [line.split('\t') for line in r.split('\n')]
        kind = rows[0][0]
        top = [c.strip() for c in rows[1]] + [''] * 9
        if '@' not in top[0] or 'PERSON' not in kind or 'PLACE' in kind:
            continue
        me = key(top[0].split('=')[0])
        people_too = top[8] == 'Group'
        found, english = set(), Counter()
        by_name = defaultdict(set)
        # the numbers of the Greek and Hebrew words that are them, and what those are in English. One James is G2385G, and another is G2385H
        words = defaultdict(set)
        for c in rows[2:]:
            how = c[0].strip('– ').strip()
            if not c[0].startswith('–') or how.startswith(('Total', 'LXX')) or 'alt. meaning' in how or len(c) < 5:
                continue
            # "Christians" and "Jews" are other people than Christ and Judah
            if how == 'Group' and not people_too:
                continue
            here = verses(c[4])
            found |= here
            words[c[2].split('«')[0].strip()].update(names_in(c[3]))
            for n in names_in(c[3]):
                english[n] += max(1, len(here))
                by_name[n] |= here
        if not found:
            continue
        name = shown(top[0].split('@')[0])
        people[me] = {
            'key': me, 'name': name, 'verses': found, 'english': english, 'by_name': by_name, 'words': words,
            'sex': 'g' if people_too else 'm' if me in MEN else {'Male': 'm', 'Female': 'f'}.get(top[8], 'm'),
            'role': re.split(r' (?:living|at the time)', top[1])[0],
            'of': top[6], 'unnamed': bool(re.match(r'(?:[a-z]|Unnamed|Jerusalem_wives|Canaanite_woman)', top[0])),
            'parents': [x for x in top[2].split('+') if x.strip()], 'siblings': top[3].split(','), 'partners': top[4].split(','), 'children': top[5].split(','),
        }
    for k, names in APART.items():
        p = people[k]
        for alone, said in names.items():
            of = {n: p['by_name'].pop(n) for n in said if n in p['by_name']}
            theirs = set().union(*of.values())
            for n in of:
                del p['english'][n]
            # a word that can be either stays with both, and the verse tells
            their_words = {w: ns for w, ns in p['words'].items() if ns & set(said)}
            for w, ns in their_words.items():
                if ns <= set(said):
                    del p['words'][w]
            if alone:
                first = min(theirs)
                where = f'{BOOKS[first // 1_000_000 - 1]}.{first // 1000 % 1000}.{first % 1000}'
                people[f'{alone}@{where}'] = {**p, 'key': f'{alone}@{where}', 'name': alone, 'verses': theirs, 'english': Counter({n: len(v) for n, v in of.items()}), 'by_name': of, 'words': their_words,
                                             'role': '', 'of': '', 'unnamed': False, 'parents': [], 'siblings': [], 'partners': [], 'children': []}
        p['verses'] = set().union(*p['by_name'].values())
    for me, where in NOT_THEM.items():
        if not verses(where) <= people[me]['verses']:
            raise SystemExit(f'{where} is not counted for {me} any more')
        people[me]['verses'] -= verses(where)
    jacob = people['Israel@Gen.25.26']
    # the man is Jacob everywhere, and Israel from Genesis 32 on. After Genesis that's the nation
    jacob['verses'] = jacob['by_name']['Jacob'] | {v for v in jacob['by_name']['Israel'] if v < 2_000_000}
    for k, called in CALLED.items():
        people[k]['name'] = called
    for k, (called, _) in IN_FULL.items():
        people[k]['name'] = called
    for p in people.values():
        # a spelling one Bible has in one verse of a hundred is a slip, or another reading
        p['finds'] = [n for n, c in p['english'].most_common() if n != p['name'] and '/' not in n and not NOT_A_NAME.search(n) and c * 100 >= len(p['verses'])]
        p['also'] = []
    for one in ALSO.replace('\n', ' ').split(','):
        me, called, where = one.split()
        people[me]['also'].append((called, *verses(where)))
    return people


class Text:
    """What the BSB and the King James say, to look a family tie up in."""

    def __init__(self, db):
        self.of = [dict(db.execute('select verse_id, text from verse_texts where translation_id = ?', (t,))) for t in ('BSB', 'KJV')]

    def score(self, verse, kin, names):
        """How closely a word like "son" stands to one of the names, in the version that has it best. 0 when it isn't there."""
        best = 0
        for text in self.of:
            words = re.findall(r"[\w’'-]+", text.get(verse, ''))
            at = [i for i, w in enumerate(words) if KIN[kin].fullmatch(re.sub(r"[’']s?$", '', w))]
            if not at:
                continue
            near = [min(abs(i - j) for j in at) for i, w in enumerate(words) if any(re.sub(r"[’']s?$", '', w) == n.split()[0] for n in names)]
            best = max(best, 100 - min(near) if near else 1)
        return best


def said_outright(people, text):
    """The roles in ROLE_IN, by person, each looked up in its verse."""
    out = {}
    for line in re.sub(r'\n  ', ' ', ROLE_IN.strip()).split('\n'):
        role, who = line.split(': ', 1)
        for one in who.split(','):
            me, where = one.split()
            verse, = verses(where)
            if me not in people:
                raise SystemExit(f'nobody goes by {me}: {[k for k in people if k.split("@")[0] == me.split("@")[0]]}')
            if not any(re.search(r'\b(?:%s)\b' % WORD_IN[role], t.get(verse, ''), re.I) for t in text.of):
                raise SystemExit(f'{where} does not say {role} about {me}')
            out[me] = role
    return out


def lands(people, text):
    """The land each king in KING_OF was king of, once a verse about him says so."""
    out = {}
    for land, them in KING_OF.items():
        # Shallum had a month, and all that's said is that he reigned in Samaria
        says = re.compile(r'\b(?:king|reign(?:ed)?)\b[^.;]*\b%s\b' % ('(?:Israel|Samaria)' if land == 'Israel' else land), re.I)
        for me in them.split():
            if not any(says.search(t.get(v, '')) for v in people[me]['verses'] for t in text.of):
                raise SystemExit(f'no verse has {me} as king of {land}')
            out[me] = f'King of {land}'
    return out


def check_also(people, text):
    for me, (called, where) in IN_FULL.items():
        verse, = verses(where)
        if not any(called.lower() in t.get(verse, '').lower() for t in text.of):
            raise SystemExit(f'{where} does not have {called}: {[t.get(verse) for t in text.of]}')
    for me, p in people.items():
        for called, verse in p['also']:
            if not any(called.lower() in t.get(verse, '').lower().replace('æ', 'ae') for t in text.of):
                raise SystemExit(f'{verse} does not have {called} for {me}')


def role_of(me, p, text, outright):
    if me in outright:
        return outright[me]
    role = KINGS.get(p['role'])
    if not role or me in NOT_KINGS:
        return None
    word = re.compile(r'\b(?:%s)\b' % SAYS[role], re.I)
    names = {n.split()[0] for n in p['english']}
    for v in p['verses']:
        for t in text.of:
            said = t.get(v, '')
            for m in word.finditer(said):
                near = re.findall(r"[\w-]+", said[:m.start()])[-CLOSE:] + re.findall(r"[\w-]+", said[m.end():])[:CLOSE]
                if names & set(near):
                    return role
    return None


def tie(a, b, kin, text):
    """The verse that says how two people belong together: one that names both of them, or that names one just after the other."""
    A, B = a['verses'], b['verses']
    names = [*a['english'], *b['english']]
    best = max(((text.score(v, kin, names), -v) for v in A & B), default=(0, 0))
    if best[0]:
        return -best[1]
    for one, other in ((B, A), (A, B)):
        for v in sorted(one):
            if text.score(v, kin, names) > 90 and any(v + d in other for d in range(-NEAR, NEAR + 1)):
                return v
    return 0


def better(people):
    """SAID_IN by pair, each looked up: the first of a line with each of the others."""
    out = {}
    for line in SAID_IN.strip().split('\n'):
        where, me, *others = line.split()
        verse, = verses(where)
        for other in others:
            far = [min(abs(v - verse) for v in people[k]['verses']) for k in (me, other)]
            # 2 Kings 8:18 has "he" and "a daughter of Ahab", and their names stand in the verses around it
            if (min(far) or max(far) > NEAR) and (max(far) > 2 * NEAR or other != 'Athaliah@2Ki.8.26'):
                raise SystemExit(f'{where} is not about {me} and {other}')
            out[frozenset((me, other))] = verse
    return out


def families(people, text):
    """Ties by person: what the other one is to them, who, the verse, and whether the scholars put a question mark there."""
    out = defaultdict(dict)
    lost = Counter()
    left = {frozenset((a, b)) for a, all_b in LEFT_OUT for b in all_b}
    unsure = {frozenset(pair) for pair in UNSURE}
    said = better(people)
    word = {'parent': {'m': 'father', 'f': 'mother', 'g': 'father'}, 'child': {'m': 'son', 'f': 'daughter', 'g': 'child'}, 'partner': {'m': 'husband', 'f': 'wife', 'g': 'wife'}, 'sibling': {'m': 'brother', 'f': 'sister', 'g': 'brother'}}

    def add(me, other, what, verse, maybe):
        out[me][other] = (word[what][people[other]['sex']], verse, maybe)

    for me, p in people.items():
        for what, column in (('parent', 'parents'), ('partner', 'partners'), ('child', 'children'), ('sibling', 'siblings')):
            for x in p[column]:
                flags = ''.join(re.findall(r'\(([adf?])\)', x))
                other = key(x)
                # an ancestor further back ("a"), and the forefather of a nation ("d") or a town ("f"), aren't family in the same way
                if other not in people or other == me or any(f in flags for f in 'adf') or frozenset((me, other)) in left:
                    continue
                if other in out[me]:
                    continue
                o = people[other]
                verse = said.get(frozenset((me, other))) or tie(p, o, 'parent' if what in ('parent', 'child') else what, text)
                if not verse:
                    lost[what] += 1
                    continue
                add(me, other, what, verse, '?' in flags or frozenset((me, other)) in unsure)
    # a question mark on one side is a question for both
    for me, theirs in out.items():
        for other, (kin, verse, maybe) in theirs.items():
            if maybe and me in out.get(other, {}):
                out[other][me] = (*out[other][me][:2], True)
    # brothers and sisters who share a father or a mother, whoever else the verses name them with
    for me in list(out):
        for parent, (what, _, maybe) in list(out[me].items()):
            if what not in ('father', 'mother') or maybe:
                continue
            for other, (kin, verse, unsure) in out.get(parent, {}).items():
                if kin in ('son', 'daughter', 'child') and not unsure and other != me and other not in out[me]:
                    add(me, other, 'sibling', verse, False)
    jesus, joseph = NOT_FATHER
    out[jesus][joseph] = ('stepfather', out[jesus][joseph][1], False)
    out[joseph][jesus] = ('stepson', out[joseph][jesus][1], False)
    return out, lost


def tribe_of(me, people, ties, text, seen=()):
    """The tribe someone is from, when their fathers lead back to it or a verse about them names it."""
    for name in TRIBES:
        if me in (f'{name}@Gen.{x}' for x in ('29.32', '29.33', '29.34', '29.35', '30.6', '30.8', '30.11', '30.13', '30.18', '30.20', '30.24', '35.18', '41.51', '41.52')):
            return name
    if me in TRIBE_IN:
        return TRIBE_IN[me]
    p = people[me]
    says = re.match(r'Tribe of (\w+)$', p['of'])
    if says and len(seen) == 0:
        name = says[1]
        pattern = re.compile(r'\b(?:tribe of %s|%s)\b' % (name, 'Levites?|sons of Levi|house of Levi' if name == 'Levi' else 'Benjamites?|Benjaminite' if name == 'Benjamin' else 'sons of %s|descendants? of %s' % (name, name)))
        if any(pattern.search(t.get(v, '')) for v in p['verses'] for t in text.of):
            return name
    for other, (what, _, maybe) in ties.get(me, {}).items():
        if what == 'father' and not maybe and other not in seen and len(seen) < 60:
            return tribe_of(other, people, ties, text, (*seen, me))
    return None
