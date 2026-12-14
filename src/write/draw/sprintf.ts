/**
 * sprintf() for JavaScript v.0.4
 *
 Copyright (c) 2007-present, Alexandru Mărășteanu <hello@alexei.ro>
 All rights reserved.

 Redistribution and use in source and binary forms, with or without
 modification, are permitted provided that the following conditions are met:
 * Redistributions of source code must retain the above copyright
 notice, this list of conditions and the following disclaimer.
 * Redistributions in binary form must reproduce the above copyright
 notice, this list of conditions and the following disclaimer in the
 documentation and/or other materials provided with the distribution.
 * Neither the name of this software nor the names of its contributors may be
 used to endorse or promote products derived from this software without
 specific prior written permission.

 THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 DISCLAIMED. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR
 ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
 (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
 LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
 ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
 (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
 SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

function strRepeat(s: string, count: number): string {
	const o: string[] = [];
	while (count > 0)
		o[--count] = s;
	return o.join('');
}

function sprintf(format: string, ...args: unknown[]): string {
	// The arguments are numbered from the format, as `%1$s` counts them.
	const argv: unknown[] = [format, ...args];
	let i = 1;
	let f = format;
	const o: string[] = [];
	while (f) {
		let m: RegExpExecArray | null;
		if ((m = /^[^\x25]+/.exec(f))) o.push(m[0]);
		else if ((m = /^\x25{2}/.exec(f))) o.push('%');
		else if ((m = /^\x25(?:(\d+)\$)?(\+)?(0|'[^$])?(-)?(\d+)?(?:\.(\d+))?([b-fosuxX])/.exec(f))) {
			// The position is a property name, as an array has it: "01" is no index.
			const arg = (argv as unknown as Record<string, unknown>)[m[1] || i++];
			// eslint-disable-next-line @typescript-eslint/only-throw-error -- sprintf has always thrown strings.
			if (arg == null) throw ("Too few arguments.");
			const conversion = m[7] ?? "";
			let a: string | number;
			if (conversion === 's') {
				// eslint-disable-next-line @typescript-eslint/no-base-to-string -- %s formats any value, objects as "[object Object]".
				a = String(arg);
				if (a && m[6]) a = a.substring(0, Number(m[6]));
			} else {
				// eslint-disable-next-line @typescript-eslint/only-throw-error -- sprintf has always thrown strings.
				if (typeof arg !== 'number') throw ("Expecting number but found " + typeof arg);
				a = arg;
				switch (conversion) {
					case 'b': a = arg.toString(2); break;
					case 'c': a = String.fromCharCode(arg); break;
					case 'd': a = parseInt(String(arg)); break;
					case 'e': a = m[6] ? arg.toExponential(Number(m[6])) : arg.toExponential(); break;
					case 'f': a = m[6] ? parseFloat(String(arg)).toFixed(Number(m[6])) : parseFloat(String(arg)); break;
					case 'o': a = arg.toString(8); break;
					case 'u': a = Math.abs(arg); break;
					case 'x': a = arg.toString(16); break;
					case 'X': a = arg.toString(16).toUpperCase(); break;
				}
			}
			a = (/[def]/.test(conversion) && m[2] && Number(a) > 0 ? '+' + a : a);
			const c = m[3] ? m[3] == '0' ? '0' : m[3].charAt(1) : ' ';
			const x = Number(m[5]) - String(a).length;
			const p = m[5] ? strRepeat(c, x) : '';
			o.push(m[4] ? a + p : p + a);
		}
		// eslint-disable-next-line @typescript-eslint/only-throw-error -- sprintf has always thrown strings.
		else throw ("Huh ?!");
		f = f.substring(m[0].length);
	}
	return o.join('');
}

export default sprintf;
