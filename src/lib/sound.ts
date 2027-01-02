/** Synthesized kid sound effects via the Web Audio API. No audio files. */

export type SoundName =
	'move' | 'capture' | 'check' | 'castle' | 'win' | 'draw' | 'select' | 'dice';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	if (!ctx) {
		const Ctor =
			window.AudioContext ??
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctor) return null;
		ctx = new Ctor();
	}
	return ctx;
}

/** Call from a pointer/keyboard gesture so Safari allows sound later. */
export function unlockAudio(): void {
	const a = audio();
	if (a && a.state === 'suspended') void a.resume().catch(() => {});
}

function tone(
	a: AudioContext,
	opts: {
		freq: number;
		end?: number;
		type?: OscillatorType;
		at?: number;
		dur: number;
		gain?: number;
	}
) {
	const t = a.currentTime + (opts.at ?? 0);
	const osc = a.createOscillator();
	const g = a.createGain();
	osc.type = opts.type ?? 'sine';
	osc.frequency.setValueAtTime(opts.freq, t);
	if (opts.end) osc.frequency.exponentialRampToValueAtTime(opts.end, t + opts.dur);
	g.gain.setValueAtTime(0.0001, t);
	g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.25, t + 0.008);
	g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
	osc.connect(g).connect(a.destination);
	osc.start(t);
	osc.stop(t + opts.dur + 0.02);
}

/** Short filtered noise burst: the "tock" of wood on wood. */
function clack(a: AudioContext, at = 0, gain = 0.5) {
	const t = a.currentTime + at;
	const len = Math.floor(a.sampleRate * 0.06);
	const buffer = a.createBuffer(1, len, a.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
	const src = a.createBufferSource();
	src.buffer = buffer;
	const filter = a.createBiquadFilter();
	filter.type = 'bandpass';
	filter.frequency.value = 1800;
	filter.Q.value = 1.2;
	const g = a.createGain();
	g.gain.value = gain;
	src.connect(filter).connect(g).connect(a.destination);
	src.start(t);
	tone(a, { freq: 220, end: 120, type: 'triangle', at, dur: 0.07, gain: gain * 0.5 });
}

export function playSound(name: SoundName, enabled = true): void {
	if (!enabled) return;
	const a = audio();
	if (!a) return;
	if (a.state === 'suspended') void a.resume().catch(() => {});
	try {
		switch (name) {
			case 'select':
				tone(a, { freq: 660, type: 'sine', dur: 0.06, gain: 0.08 });
				break;
			case 'move':
				clack(a);
				break;
			case 'castle':
				clack(a);
				clack(a, 0.12);
				break;
			case 'capture':
				clack(a, 0, 0.35);
				tone(a, { freq: 420, end: 980, type: 'sine', dur: 0.16, gain: 0.28 });
				break;
			case 'check':
				tone(a, { freq: 880, type: 'square', dur: 0.12, gain: 0.12 });
				tone(a, { freq: 660, type: 'square', at: 0.15, dur: 0.16, gain: 0.12 });
				break;
			case 'win':
				[523, 659, 784, 1047].forEach((f, i) =>
					tone(a, { freq: f, type: 'triangle', at: i * 0.11, dur: 0.22, gain: 0.22 })
				);
				break;
			case 'draw':
				tone(a, { freq: 523, type: 'triangle', dur: 0.2, gain: 0.18 });
				tone(a, { freq: 494, type: 'triangle', at: 0.22, dur: 0.3, gain: 0.18 });
				break;
			case 'dice':
				clack(a, 0.04, 0.3);
				clack(a, 0.14, 0.24);
				clack(a, 0.29, 0.36);
				clack(a, 0.44, 0.2);
				break;
		}
	} catch {
		// Audio is optional; never break play.
	}
}
