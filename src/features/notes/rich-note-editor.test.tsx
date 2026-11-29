import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { emptyDocument } from './note-document';
import { RichNoteEditor } from './rich-note-editor';

describe('note formatting controls', () => {
  it('names the toolbar controls and supports roving arrow focus', async () => {
    render(<RichNoteEditor body={emptyDocument()} onChange={vi.fn()} />);
    const toolbar = await screen.findByRole('toolbar', {
      name: 'Note formatting',
    });
    const bold = within(toolbar).getByRole('button', { name: 'Bold' });
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    const user = userEvent.setup();
    await user.tab();
    expect(bold).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(
      within(toolbar).getByRole('button', { name: 'Italic' }),
    ).toHaveFocus();
    expect(
      within(toolbar).getByRole('button', { name: 'Undo' }),
    ).toBeDisabled();
  });

  it('opens the slash menu from the text surface and closes it with restored focus', async () => {
    render(<RichNoteEditor body={emptyDocument()} onChange={vi.fn()} />);
    const editor = await screen.findByRole('textbox', { name: 'Note body' });
    editor.focus();
    fireEvent.keyDown(editor, { key: '/' });
    const menu = await screen.findByRole('dialog', { name: 'Insert a block' });
    expect(within(menu).getByRole('button', { name: 'Text' })).toHaveFocus();
    const user = userEvent.setup();
    await user.keyboard('{ArrowDown}');
    expect(
      within(menu).getByRole('button', { name: 'Heading 1' }),
    ).toHaveFocus();
    fireEvent(menu, new Event('cancel', { cancelable: true }));
    expect(editor).toHaveFocus();
    expect(menu).not.toBeInTheDocument();
  });
});
