"""Makes photos/ and small/ from the photos as they are at Wikimedia Commons.

    python3 cut.py <a folder with <id>.img, each the file from the find's photo page>

Needs Pillow. After it, put the sizes it prints in src/list.ts if they changed.
"""
import os
import sys

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
W = (0, 0, 1000, 1000)
# What to keep of each photo: left, top, right and bottom. Then the middle of the small square one and its size, in what
# was kept, with the size a part of its shorter side. All in thousandths.
C={
'flood-tablet':(W,(520,450,800)),'beni-hasan':((132,0,390,1000),(640,560,820)),'hammurabi':(W,(560,360,900)),'balaam':((0,20,985,1000),(480,420,700)),
'merneptah':((150,15,865,985),(500,190,860)),'horned-altar':((140,60,850,970),(520,500,1000)),'tel-dan':(W,(760,470,640)),'dan-high-place':((130,150,960,860),(520,600,700)),
'shishak':(W,(500,430,900)),'samaria-ivories':((150,250,880,850),(340,500,900)),'kurkh':((130,0,870,900),(500,330,900)),'mesha':((90,10,960,990),(500,400,800)),
'black-obelisk':(W,(560,500,900)),'sargon':(W,(500,210,900)),'siloam-tunnel':(W,(500,500,1000)),'siloam-inscription':((95,80,880,420),(560,560,860)),
'lachish-reliefs':((0,60,1000,1000),(480,520,800)),'sennacherib-prism':((120,0,880,1000),(500,330,800)),'taharqa':((0,60,1000,1000),(500,250,800)),'shebna':((30,0,970,1000),(330,480,900)),
'ketef-hinnom':((90,50,935,935),(200,420,900)),'nebo-sarsekim':((110,130,920,840),(490,480,850)),'lachish-letters':((40,40,950,970),(520,230,620)),'babylonian-chronicle':(W,(500,560,800)),
'jehoiachin':(W,(470,400,760)),'ishtar-gate':(W,(500,560,1000)),'nabonidus':((0,60,1000,960),(480,480,1000)),'cyrus-cylinder':((0,0,1000,860),(560,450,900)),
'isaiah-scroll':((500,350,692,640),(560,450,800)),'pool-of-siloam':(W,(500,440,800)),'bethesda':((0,250,1000,980),(560,480,800)),'capernaum':(W,(560,470,900)),
'galilee-boat':((0,260,1000,1000),(520,520,900)),'magdala-stone':((80,30,920,1000),(480,520,900)),'denarius':(W,(500,500,1000)),'widows-coin':((90,60,1000,960),(500,500,1000)),
'temple-warning':((0,60,1000,980),(480,480,900)),'theodotos':((60,110,945,890),(400,500,900)),'pilate-stone':(W,(600,400,760)),'caiaphas-ossuary':((60,120,960,980),(480,480,900)),
'crucified-man':((150,110,870,900),(480,480,1000)),'fallen-stones':((0,90,1000,1000),(400,760,800)),'arch-of-titus':((130,260,910,960),(380,340,760)),'p52':((110,60,900,940),(480,480,900)),
'politarchs':(W,(400,450,800)),'gallio':(W,(530,370,700)),
}

for i in sys.argv[2:] or C:
    (a, b, c, d), (x, y, z) = C[i]
    im = Image.open(os.path.join(sys.argv[1], i + '.img')).convert('RGB')
    w, h = im.size
    im = im.crop((w * a // 1000, h * b // 1000, w * c // 1000, h * d // 1000))
    w, h = im.size
    k = min(1000 / w, 1200 / h, 1)
    big = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    big.save(os.path.join(HERE, 'photos', i + '.webp'), quality=62, method=6)
    s = min(w, h) * z / 1000
    left = min(max(w * x / 1000 - s / 2, 0), w - s)
    top = min(max(h * y / 1000 - s / 2, 0), h - s)
    im.crop((int(left), int(top), int(left + s), int(top + s))).resize((168, 168), Image.LANCZOS).save(os.path.join(HERE, 'small', i + '.webp'), quality=76, method=6)
    print(i, big.size)
