const CUSTOM_EMOJI = /^<a?:\w+:(\d+)>$/;

export function parseEmojiInput(
	input: string,
): { key: string; value: string } | null {
	const value = input.trim();
	const custom = CUSTOM_EMOJI.exec(value);
	if (custom?.[1]) return { key: custom[1], value };
	if (value.length < 1 || value.length > 64) return null;
	if (/\s/.test(value)) return null;
	if (/^[\x20-\x7e]+$/.test(value)) return null;
	return { key: value, value };
}

export function reactionKey(emoji: {
	id: string | null;
	name: string | null;
}): string | null {
	return emoji.id ?? emoji.name;
}
