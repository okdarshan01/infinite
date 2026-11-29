import { describe, expect, it } from 'vitest';
import { applyTheme } from './theme';

describe('theme preference', () => {
  it('applies the saved theme and lets CSS follow the OS for System', () => {
    const root = document.createElement('html');
    applyTheme('dark', root);
    expect(root).toHaveAttribute('data-theme', 'dark');
    applyTheme('light', root);
    expect(root).toHaveAttribute('data-theme', 'light');
    applyTheme('system', root);
    expect(root).not.toHaveAttribute('data-theme');
  });
});
