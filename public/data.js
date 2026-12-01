// Sambhota Tutor - Tibetan alphabet, vowel and number data
// Named after Thonmi Sambhota, the 7th-century scholar credited with creating the Tibetan script.
//
// Conventions
// - wylie:    Extended Wylie transliteration (how the word is spelled).
// - phonetic: Approximate Central (Lhasa) Tibetan pronunciation (how the word is said).
// - tone:     'high' or 'low', the traditional tone class of each consonant in Central Tibetan.
// - Every example word contains its letter as the root letter. If another letter is written
//   in front of it (a prefix), the example carries a note saying so.
// Native speakers: corrections are welcome. Please open an issue on GitHub.

const LETTERS_PER_ROW = 4;

const TIBETAN_ALPHABET = [
    { order: 1, letter: 'ཀ', wylie: 'ka', tone: 'high', sound: 'k as in "skin" (no puff of air)',
        example: { tibetan: 'ཀ་བ', wylie: 'ka ba', phonetic: 'kawa', meaning: 'pillar' } },
    { order: 2, letter: 'ཁ', wylie: 'kha', tone: 'high', sound: 'k as in "kite", with a puff of air',
        example: { tibetan: 'ཁང་པ', wylie: 'khang pa', phonetic: 'khangpa', meaning: 'house' } },
    { order: 3, letter: 'ག', wylie: 'ga', tone: 'low', sound: 'g as in "go"; in Lhasa speech closer to a soft k, said with a low tone',
        example: { tibetan: 'གངས་རི', wylie: 'gangs ri', phonetic: 'gangri', meaning: 'snow mountain' } },
    { order: 4, letter: 'ང', wylie: 'nga', tone: 'low', sound: 'ng as in "sing", but at the start of the syllable',
        example: { tibetan: 'ང', wylie: 'nga', phonetic: 'nga', meaning: 'I, me' } },
    { order: 5, letter: 'ཅ', wylie: 'ca', tone: 'high', sound: 'ch as in "church", but with no puff of air',
        example: { tibetan: 'ཅ་ལག', wylie: 'ca lag', phonetic: 'chalak', meaning: 'things, belongings' } },
    { order: 6, letter: 'ཆ', wylie: 'cha', tone: 'high', sound: 'ch as in "church", with a puff of air',
        example: { tibetan: 'ཆུ', wylie: 'chu', phonetic: 'chu', meaning: 'water' } },
    { order: 7, letter: 'ཇ', wylie: 'ja', tone: 'low', sound: 'j as in "jam"; in Lhasa speech closer to a soft ch, said with a low tone',
        example: { tibetan: 'ཇ', wylie: 'ja', phonetic: 'ja', meaning: 'tea' } },
    { order: 8, letter: 'ཉ', wylie: 'nya', tone: 'low', sound: 'ny as in "canyon"',
        example: { tibetan: 'ཉི་མ', wylie: 'nyi ma', phonetic: 'nyima', meaning: 'sun' } },
    { order: 9, letter: 'ཏ', wylie: 'ta', tone: 'high', sound: 't as in "stop" (no puff of air)',
        example: { tibetan: 'ཏིལ', wylie: 'til', phonetic: 'til', meaning: 'sesame' } },
    { order: 10, letter: 'ཐ', wylie: 'tha', tone: 'high', sound: 't as in "top", with a puff of air',
        example: { tibetan: 'ཐག་པ', wylie: 'thag pa', phonetic: 'thakpa', meaning: 'rope' } },
    { order: 11, letter: 'ད', wylie: 'da', tone: 'low', sound: 'd as in "dog"; in Lhasa speech closer to a soft t, said with a low tone',
        example: { tibetan: 'དུང', wylie: 'dung', phonetic: 'dung', meaning: 'conch shell' } },
    { order: 12, letter: 'ན', wylie: 'na', tone: 'low', sound: 'n as in "no"',
        example: { tibetan: 'ནམ་མཁའ', wylie: "nam mkha'", phonetic: 'namkha', meaning: 'sky' } },
    { order: 13, letter: 'པ', wylie: 'pa', tone: 'high', sound: 'p as in "spin" (no puff of air)',
        example: { tibetan: 'པད་མ', wylie: 'pad ma', phonetic: 'pema', meaning: 'lotus' } },
    { order: 14, letter: 'ཕ', wylie: 'pha', tone: 'high', sound: 'p as in "pin", with a puff of air',
        example: { tibetan: 'ཕ་མ', wylie: 'pha ma', phonetic: 'phama', meaning: 'parents' } },
    { order: 15, letter: 'བ', wylie: 'ba', tone: 'low', sound: 'b as in "ball"; in Lhasa speech closer to a soft p, said with a low tone',
        example: { tibetan: 'བོད', wylie: 'bod', phonetic: 'pö', meaning: 'Tibet' } },
    { order: 16, letter: 'མ', wylie: 'ma', tone: 'low', sound: 'm as in "mother"',
        example: { tibetan: 'མི', wylie: 'mi', phonetic: 'mi', meaning: 'person' } },
    { order: 17, letter: 'ཙ', wylie: 'tsa', tone: 'high', sound: 'ts as in "cats" (no puff of air)',
        example: { tibetan: 'ཙོང', wylie: 'tsong', phonetic: 'tsong', meaning: 'onion' } },
    { order: 18, letter: 'ཚ', wylie: 'tsha', tone: 'high', sound: 'ts as in "cats", with a puff of air',
        example: { tibetan: 'ཚིག', wylie: 'tshig', phonetic: 'tsik', meaning: 'word' } },
    { order: 19, letter: 'ཛ', wylie: 'dza', tone: 'low', sound: 'dz as in "adze"; in Lhasa speech closer to a soft ts, said with a low tone',
        example: { tibetan: 'མཛེས་པ', wylie: 'mdzes pa', phonetic: 'dzepa', meaning: 'beautiful',
            note: 'The མ in front is a prefix letter. ཛ is the root letter that carries the sound.' } },
    { order: 20, letter: 'ཝ', wylie: 'wa', tone: 'low', sound: 'w as in "water"',
        example: { tibetan: 'ཝ་མོ', wylie: 'wa mo', phonetic: 'wamo', meaning: 'fox' } },
    { order: 21, letter: 'ཞ', wylie: 'zha', tone: 'low', sound: 'zh as in "measure"; in Lhasa speech closer to sh, said with a low tone',
        example: { tibetan: 'ཞི་བདེ', wylie: 'zhi bde', phonetic: 'shidé', meaning: 'peace' } },
    { order: 22, letter: 'ཟ', wylie: 'za', tone: 'low', sound: 'z as in "zoo"; in Lhasa speech closer to s, said with a low tone',
        example: { tibetan: 'ཟ་མ', wylie: 'za ma', phonetic: 'sama', meaning: 'food' } },
    { order: 23, letter: 'འ', wylie: "'a", tone: 'low', sound: 'a soft "a" vowel said with a low tone (called a-chung, "small a")',
        example: { tibetan: 'འོད', wylie: "'od", phonetic: 'ö', meaning: 'light' } },
    { order: 24, letter: 'ཡ', wylie: 'ya', tone: 'low', sound: 'y as in "yes"',
        example: { tibetan: 'ཡག་པོ', wylie: 'yag po', phonetic: 'yakpo', meaning: 'good' } },
    { order: 25, letter: 'ར', wylie: 'ra', tone: 'low', sound: 'r, lightly tapped or rolled',
        example: { tibetan: 'རི', wylie: 'ri', phonetic: 'ri', meaning: 'mountain' } },
    { order: 26, letter: 'ལ', wylie: 'la', tone: 'low', sound: 'l as in "love"',
        example: { tibetan: 'ལམ', wylie: 'lam', phonetic: 'lam', meaning: 'path, road' } },
    { order: 27, letter: 'ཤ', wylie: 'sha', tone: 'high', sound: 'sh as in "ship"',
        example: { tibetan: 'ཤིང', wylie: 'shing', phonetic: 'shing', meaning: 'tree, wood' } },
    { order: 28, letter: 'ས', wylie: 'sa', tone: 'high', sound: 's as in "sun"',
        example: { tibetan: 'ས', wylie: 'sa', phonetic: 'sa', meaning: 'earth, ground' } },
    { order: 29, letter: 'ཧ', wylie: 'ha', tone: 'high', sound: 'h as in "hat"',
        example: { tibetan: 'ཧ་གོ', wylie: 'ha go', phonetic: 'hako', meaning: 'to understand' } },
    { order: 30, letter: 'ཨ', wylie: 'a', tone: 'high', sound: 'a as in "father", with a clean start (called a-chen, "big a")',
        example: { tibetan: 'ཨ་མ', wylie: 'a ma', phonetic: 'ama', meaning: 'mother' } }
];

// The four vowel signs. A sign never stands alone: it is written on a consonant.
// `withA` shows it on ཨ, the usual carrier letter for teaching vowels.
const TIBETAN_VOWELS = [
    { sign: 'ི', wylie: 'i', name: 'gigu', nameTibetan: 'གི་གུ', position: 'above',
        sound: 'i as in "machine"', withA: 'ཨི' },
    { sign: 'ུ', wylie: 'u', name: 'zhabkyu', nameTibetan: 'ཞབས་ཀྱུ', position: 'below',
        sound: 'u as in "rule"', withA: 'ཨུ' },
    { sign: 'ེ', wylie: 'e', name: 'drengbu', nameTibetan: 'འགྲེང་བུ', position: 'above',
        sound: 'e as in "café"', withA: 'ཨེ' },
    { sign: 'ོ', wylie: 'o', name: 'naro', nameTibetan: 'ན་རོ', position: 'above',
        sound: 'o as in "go", without the w glide', withA: 'ཨོ' }
];

const TIBETAN_NUMBERS = [
    { numeral: '༠', value: 0, english: 'zero', word: 'ཀླད་ཀོར', wylie: 'klad kor', phonetic: 'lekor' },
    { numeral: '༡', value: 1, english: 'one', word: 'གཅིག', wylie: 'gcig', phonetic: 'chik' },
    { numeral: '༢', value: 2, english: 'two', word: 'གཉིས', wylie: 'gnyis', phonetic: 'nyi' },
    { numeral: '༣', value: 3, english: 'three', word: 'གསུམ', wylie: 'gsum', phonetic: 'sum' },
    { numeral: '༤', value: 4, english: 'four', word: 'བཞི', wylie: 'bzhi', phonetic: 'shi' },
    { numeral: '༥', value: 5, english: 'five', word: 'ལྔ', wylie: 'lnga', phonetic: 'nga' },
    { numeral: '༦', value: 6, english: 'six', word: 'དྲུག', wylie: 'drug', phonetic: 'druk' },
    { numeral: '༧', value: 7, english: 'seven', word: 'བདུན', wylie: 'bdun', phonetic: 'dün' },
    { numeral: '༨', value: 8, english: 'eight', word: 'བརྒྱད', wylie: 'brgyad', phonetic: 'gyé' },
    { numeral: '༩', value: 9, english: 'nine', word: 'དགུ', wylie: 'dgu', phonetic: 'gu' },
    { numeral: '༡༠', value: 10, english: 'ten', word: 'བཅུ', wylie: 'bcu', phonetic: 'chu' }
];

function getLetterByOrder(order) {
    return TIBETAN_ALPHABET.find(item => item.order === order) || null;
}

/** The consonants grouped in rows of four, as in the traditional ka-kha chart. */
function getAlphabetRows() {
    const rows = [];
    for (let i = 0; i < TIBETAN_ALPHABET.length; i += LETTERS_PER_ROW) {
        rows.push(TIBETAN_ALPHABET.slice(i, i + LETTERS_PER_ROW));
    }
    return rows;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TIBETAN_ALPHABET, TIBETAN_VOWELS, TIBETAN_NUMBERS, getLetterByOrder, getAlphabetRows };
}
