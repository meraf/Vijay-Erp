import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP_TOPICS, visibleTopics } from './topics';

describe('help topics', () => {
  it('shows only what the permissions allow', () => {
    expect(visibleTopics(() => false).map((t) => t.id)).toEqual(['start']);
    expect(visibleTopics((p) => p === 'inventory.view').map((t) => t.id)).toEqual(['start', 'stock']);
  });

  it.each(['en', 'hi', 'am', 'om'])('has text for every topic in %s', (locale) => {
    const { topics } = JSON.parse(readFileSync(`messages/${locale}/help.json`, 'utf8'));
    for (const { id } of HELP_TOPICS) expect(topics[id].title && topics[id].body).toBeTruthy();
  });
});
