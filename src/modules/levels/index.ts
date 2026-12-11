import type { Module } from '../../core/module.js';
import { levelsEvents } from './events.js';

export const levelsModule: Module = {
	name: 'levels',
	events: levelsEvents,
};
