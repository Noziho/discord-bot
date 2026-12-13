import type { Module } from '../../core/module.js';
import { statsEvents } from './events.js';

export const statsModule: Module = {
	name: 'stats',
	events: statsEvents,
};
