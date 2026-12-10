import { TextInputStyle } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import {
	buildEmbedModal,
	checkLinkTarget,
} from '../../../src/modules/embeds/index.js';

const G = '123456789012345678';
const C = '223456789012345678';
const M = '323456789012345678';

describe('checkLinkTarget', () => {
	it('returns the parsed link for this guild', () => {
		expect(
			checkLinkTarget(`https://discord.com/channels/${G}/${C}/${M}`, G),
		).toEqual({ guildId: G, channelId: C, messageId: M });
	});

	it('rejects an invalid link', () => {
		expect(() => checkLinkTarget('nope', G)).toThrow('Invalid message link.');
	});

	it('rejects a link from another server', () => {
		const fn = () =>
			checkLinkTarget(
				`https://discord.com/channels/999999999999999999/${C}/${M}`,
				G,
			);
		expect(fn).toThrow(UserError);
		expect(fn).toThrow('That message is not in this server.');
	});
});

describe('buildEmbedModal', () => {
	it('builds five optional inputs with the expected limits', () => {
		const json = buildEmbedModal('embed:create:1', 'Create an embed').toJSON();
		expect(json.custom_id).toBe('embed:create:1');
		const inputs = json.components.map(
			(r) =>
				r.components[0] as {
					custom_id: string;
					max_length?: number;
					style: number;
					required?: boolean;
					value?: string;
				},
		);
		expect(inputs.map((x) => x.custom_id)).toEqual([
			'title',
			'description',
			'color',
			'image',
			'footer',
		]);
		expect(inputs.map((x) => x.max_length)).toEqual([256, 4000, 7, 500, 2048]);
		expect(inputs[1]?.style).toBe(TextInputStyle.Paragraph);
		for (const x of inputs) {
			expect(x.required).toBe(false);
			expect(x.value).toBeUndefined();
		}
	});

	it('prefills only non-empty values, truncated to the max length', () => {
		const json = buildEmbedModal('embed:edit:1:2', 'Edit an embed', {
			title: 'x'.repeat(300),
			description: '',
			color: '#5865F2',
		}).toJSON();
		const inputs = json.components.map(
			(r) => r.components[0] as { value?: string },
		);
		expect(inputs[0]?.value).toHaveLength(256);
		expect(inputs[1]?.value).toBeUndefined();
		expect(inputs[2]?.value).toBe('#5865F2');
	});
});
