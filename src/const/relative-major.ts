/** The modes that share the accidentals of a major key, and the key's distance from C. */
interface KeyGroup {
	/** The relative modes, spelled as written in ABC, for example `"Amin"` or `"GMix"`. */
	modes: string[];
	/** Semitones from C. */
	stepsFromC: number;
}

// All these keys have the same number of accidentals
const keys: Record<string, KeyGroup> = {
	'C': { modes: ['CMaj', 'CIon', 'Amin', 'AAeo', 'Am', 'GMix', 'DDor', 'EPhr', 'FLyd', 'BLoc'], stepsFromC: 0 },
	'Db': { modes: ['DbMaj', 'DbIon', 'Bbmin', 'BbAeo', 'Bbm', 'AbMix', 'EbDor', 'FPhr', 'GbLyd', 'CLoc'], stepsFromC: 1 },
	'D': { modes: ['DMaj', 'DIon', 'Bmin', 'BAeo', 'Bm', 'AMix', 'EDor', 'F#Phr', 'GLyd', 'C#Loc'], stepsFromC: 2 },
	'Eb': { modes: ['EbMaj', 'EbIon', 'Cmin', 'CAeo', 'Cm', 'BbMix', 'FDor', 'GPhr', 'AbLyd', 'DLoc'], stepsFromC: 3 },
	'E': { modes: ['EMaj', 'EIon', 'C#min', 'C#Aeo', 'C#m', 'BMix', 'F#Dor', 'G#Phr', 'ALyd', 'D#Loc'], stepsFromC: 4 },
	'F': { modes: ['FMaj', 'FIon', 'Dmin', 'DAeo', 'Dm', 'CMix', 'GDor', 'APhr', 'BbLyd', 'ELoc'], stepsFromC: 5 },
	'Gb': { modes: ['GbMaj', 'GbIon', 'Ebmin', 'EbAeo', 'Ebm', 'DbMix', 'AbDor', 'BbPhr', 'CbLyd', 'FLoc'], stepsFromC: 6 },
	'G': { modes: ['GMaj', 'GIon', 'Emin', 'EAeo', 'Em', 'DMix', 'ADor', 'BPhr', 'CLyd', 'F#Loc'], stepsFromC: 7 },
	'Ab': { modes: ['AbMaj', 'AbIon', 'Fmin', 'FAeo', 'Fm', 'EbMix', 'BbDor', 'CPhr', 'DbLyd', 'GLoc'], stepsFromC: 8 },
	'A': { modes: ['AMaj', 'AIon', 'F#min', 'F#Aeo', 'F#m', 'EMix', 'BDor', 'C#Phr', 'DLyd', 'G#Loc'], stepsFromC: 9 },
	'Bb': { modes: ['BbMaj', 'BbIon', 'Gmin', 'GAeo', 'Gm', 'FMix', 'CDor', 'DPhr', 'EbLyd', 'ALoc'], stepsFromC: 10 },
	'B': { modes: ['BMaj', 'BIon', 'G#min', 'G#Aeo', 'G#m', 'F#Mix', 'C#Dor', 'D#Phr', 'ELyd', 'A#Loc'], stepsFromC: 11 },
	// Enharmonic keys
	'C#': { modes: ['C#Maj', 'C#Ion', 'A#min', 'A#Aeo', 'A#m', 'G#Mix', 'D#Dor', 'E#Phr', 'F#Lyd', 'B#Loc'], stepsFromC: 1 },
	'F#': { modes: ['F#Maj', 'F#Ion', 'D#min', 'D#Aeo', 'D#m', 'C#Mix', 'G#Dor', 'A#Phr', 'BLyd', 'E#Loc'], stepsFromC: 6 },
	'Cb': { modes: ['CbMaj', 'CbIon', 'Abmin', 'AbAeo', 'Abm', 'GbMix', 'DbDor', 'EbPhr', 'FbLyd', 'BbLoc'], stepsFromC: 11 },
}

const modeNames = ['maj', 'ion', 'min', 'aeo', 'm', 'mix', 'dor', 'phr', 'lyd', 'loc']
function isLegalMode(mode: string): boolean {
	return modeNames.indexOf(mode.toLowerCase()) >= 0
}

// Every key and mode name, lower case, mapped to its relative major key. Built on first use.
let keyReverse: Record<string, string> | null = null

function createKeyReverse(): Record<string, string> {
	const reverse: Record<string, string> = {}
	for (const [major, keyObj] of Object.entries(keys)) {
		reverse[major.toLowerCase()] = major;
		for (const mode of keyObj.modes)
			reverse[mode.toLowerCase()] = major;
	}
	return reverse
}

function relativeMajor(key: string): string {
	// Translate a key to its relative major. If it doesn't exist, do the best we can
	// by just returning the original key.
	// There are alternate spellings of these - so the search needs to be case insensitive.
	// To make this efficient, the first time this is called the "keys" object is reversed so this search is fast in the future
	keyReverse ??= createKeyReverse()
	// get the key portion itself - there might be other stuff, like extra sharps and flats, or the mode written out.
	const match = /([a-g][b#]?)(maj|ion|min|aeo|mix|dor|phr|lyd|loc|m)?/.exec(key.toLowerCase());
	if (!match?.[1] || !match[2])
		return key;
	const mode = match[1] + match[2]
	const maj = keyReverse[mode]
	if (maj)
		return maj;
	return key;
}

function relativeMode(majorKey: string, mode: string): string {
	// The reverse of the relativeMajor. Translate it back to the original mode.
	// If it isn't a recognized mode or it is already major, then just return the major key.
	const group = keys[majorKey]
	if (!group)
		return majorKey;
	if (mode === '')
		return majorKey;
	const match = /^(maj|ion|min|aeo|mix|dor|phr|lyd|loc|m)/.exec(mode.toLowerCase());
	const regMode = match?.[1]
	if (!regMode)
		return majorKey
	for (const thisMode of group.modes) {
		const ind = thisMode.toLowerCase().indexOf(regMode)
		if (ind !== -1 && ind === thisMode.length - regMode.length)
			return thisMode.substring(0, thisMode.length - regMode.length)
	}
	return majorKey;
}

function transposeKey(key: string, steps: number): string {
	// This takes a major key and adds the desired steps.
	// It assigns each key a number that is the number of steps from C so that there can just be arithmetic.
	const match = keys[key]
	if (!match)
		return key;
	while (steps < 0) steps += 12;
	const fromC = (match.stepsFromC + steps) % 12;
	for (const [k, group] of Object.entries(keys)) {
		if (group.stepsFromC === fromC)
			return k;
	}
	return key;
}

export { relativeMajor, relativeMode, transposeKey, isLegalMode };
