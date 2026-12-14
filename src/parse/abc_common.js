//    abc_common.js: Some common utility functions.

function cloneArray(source) {
	const destination = [];
	for (let i = 0; i < source.length; i++) {
		destination.push(Object.assign({},source[i]));
	}
	return destination;
}

function cloneHashOfHash(source) {
	const destination = {};
	for (const property in source)
		if (Object.hasOwn(source, property))
			destination[property] = Object.assign({},source[property]);
	return destination;
}

function cloneHashOfArrayOfHash(source) {
	const destination = {};
	for (const property in source)
		if (Object.hasOwn(source, property))
			destination[property] = cloneArray(source[property]);
	return destination;
}

function strip(str) {
	return str.replace(/^\s+/, '').replace(/\s+$/, '');
}

function startsWith(str, pattern) {
	return str.indexOf(pattern) === 0;
}

function last(arr) {
	if (arr.length === 0)
		return null;
	return arr[arr.length-1];
}

const parseCommon = { cloneArray, cloneHashOfHash, cloneHashOfArrayOfHash, strip, startsWith, last };

export default parseCommon;
