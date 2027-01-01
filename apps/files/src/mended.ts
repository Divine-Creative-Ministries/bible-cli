/**
 * Chapters of the Barry Hays recording with parts that came muffled from the publisher: nothing above
 * 5 or 7 kHz, like a voice on a phone. We put the top back (tools/mend) and keep those copies beside
 * the originals. Where each part is: tools/mend/mended.json.
 */
export const MENDED = new Set(
  `
  04_Num_025 16_Neh_005 19_Psa_142 20_Pro_031 21_Ecc_001 21_Ecc_005 21_Ecc_006 21_Ecc_007 22_Sng_003 22_Sng_005 23_Isa_001 23_Isa_005 23_Isa_007
  23_Isa_008 23_Isa_019 23_Isa_021 23_Isa_025 23_Isa_026 23_Isa_030 23_Isa_035 23_Isa_038 23_Isa_041 23_Isa_043 23_Isa_044 23_Isa_045 23_Isa_047
  23_Isa_053 23_Isa_055 23_Isa_057 24_Jer_001 24_Jer_002 24_Jer_003 24_Jer_007 24_Jer_009 24_Jer_010 24_Jer_012 24_Jer_013 24_Jer_014 24_Jer_016
  24_Jer_017 24_Jer_018 24_Jer_022 24_Jer_031 24_Jer_032 24_Jer_042 24_Jer_052 25_Lam_001 25_Lam_002 25_Lam_003 26_Ezk_038 26_Ezk_043 26_Ezk_047
  27_Dan_002 27_Dan_003 27_Dan_004 27_Dan_007 27_Dan_009 27_Dan_012 28_Hos_002 28_Hos_003 28_Hos_004 28_Hos_010 28_Hos_011 28_Hos_012 28_Hos_013
  30_Amo_001 30_Amo_005 32_Jon_001 33_Mic_004 33_Mic_007 34_Nam_002 35_Hab_001 38_Zec_002 38_Zec_014 40_Mat_004 40_Mat_008 40_Mat_009 40_Mat_012
  40_Mat_013 40_Mat_014 40_Mat_015 40_Mat_017 40_Mat_018 40_Mat_019 40_Mat_021 40_Mat_023 40_Mat_024 40_Mat_025 40_Mat_026 40_Mat_027 41_Mrk_001
  41_Mrk_008 41_Mrk_012 41_Mrk_013 42_Luk_001 42_Luk_002 42_Luk_006 42_Luk_007 42_Luk_009 42_Luk_010 42_Luk_011 42_Luk_013 42_Luk_014 42_Luk_015
  42_Luk_018 42_Luk_020 42_Luk_022 42_Luk_023 42_Luk_024 43_Jhn_001 43_Jhn_002 43_Jhn_008 43_Jhn_012 44_Act_001 44_Act_002 44_Act_003 44_Act_006
  44_Act_008 44_Act_009 44_Act_011 44_Act_013 44_Act_018 44_Act_019 44_Act_021 44_Act_022 44_Act_023 44_Act_024 44_Act_025 44_Act_026 44_Act_027
  45_Rom_003 45_Rom_004 45_Rom_005 45_Rom_007 45_Rom_008 45_Rom_012 46_1Co_010 47_2Co_001 47_2Co_002 47_2Co_004 47_2Co_005 47_2Co_006 47_2Co_007
  47_2Co_008 47_2Co_009 47_2Co_010 47_2Co_011 47_2Co_012 47_2Co_013 48_Gal_001 48_Gal_002 48_Gal_005 49_Eph_002 50_Php_001 50_Php_004 51_Col_003
  52_1Th_002 52_1Th_003 52_1Th_005 53_2Th_002 53_2Th_003 54_1Ti_005 54_1Ti_006 56_Tts_001 58_Heb_011 60_1Pe_005 66_Rev_001 66_Rev_002 66_Rev_003
  66_Rev_004 66_Rev_005 66_Rev_006 66_Rev_007 66_Rev_008 66_Rev_009 66_Rev_010 66_Rev_011 66_Rev_012 66_Rev_013 66_Rev_016 66_Rev_017 66_Rev_018
  66_Rev_020 66_Rev_022
`
    .trim()
    .split(/\s+/)
    .map((c) => `/hays/BSB_${c}_H.mp3`),
);
