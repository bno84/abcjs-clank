//    abc_common.js: Some common utility functions.

type Hash<T> = Record<string, T>;

function cloneArray<T extends object>(source: readonly T[]): T[] {
	const destination: T[] = [];
	for (let i = 0; i < source.length; i++) {
		destination.push(Object.assign({},source[i]));
	}
	return destination;
}

function cloneHashOfHash<T extends object>(source: Hash<T>): Hash<T> {
	const destination: Hash<T> = {};
	for (const property in source)
		if (Object.hasOwn(source, property))
			destination[property] = Object.assign({},source[property]);
	return destination;
}

function cloneHashOfArrayOfHash<T extends object>(source: Hash<T[]>): Hash<T[]> {
	const destination: Hash<T[]> = {};
	for (const property in source)
		if (Object.hasOwn(source, property))
			destination[property] = cloneArray(source[property] as T[]); // an own property
	return destination;
}

function strip(str: string): string {
	return str.replace(/^\s+/, '').replace(/\s+$/, '');
}

function startsWith(str: string, pattern: string): boolean {
	return str.indexOf(pattern) === 0;
}

function last<T>(arr: readonly T[]): T | null {
	if (arr.length === 0)
		return null;
	return arr[arr.length-1] as T; // the array is not empty
}

const parseCommon = { cloneArray, cloneHashOfHash, cloneHashOfArrayOfHash, strip, startsWith, last };

export default parseCommon;
