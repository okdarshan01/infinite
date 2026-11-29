import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { SettingsProvider } from '../../app/settings-context';
import { database, settingsRepository } from '../../db/instance';
import { ToastProvider } from '../../shared/ui/toast';
import NotesScreen from './notes-screen';
import { notesRepository } from './notes-repository';

function renderNotes(path = '/notes') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SettingsProvider>
        <ToastProvider>
          <Routes>
            <Route path="/notes/:noteId?" element={<NotesScreen />} />
          </Routes>
        </ToastProvider>
      </SettingsProvider>
    </MemoryRouter>,
  );
}

describe('Notes views', () => {
  it('sorts and filters the list and exposes labeled folder and tag dialogs', async () => {
    const { workspace } = await settingsRepository.read();
    await database.notes.clear();
    const zebra = await notesRepository.create(workspace.workspaceId, {
      title: 'Zebra',
    });
    await notesRepository.create(workspace.workspaceId, { title: 'Alpha' });
    renderNotes();
    const user = userEvent.setup();
    const list = await screen.findByRole('list', { name: 'Notes results' });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Sort notes' }),
      'title',
    );
    expect(within(list).getAllByRole('link').at(0)).toHaveTextContent('Alpha');
    await user.click(screen.getByRole('button', { name: /^Pinned$/ }));
    expect(
      screen.getByRole('heading', { name: 'No pinned notes' }),
    ).toBeVisible();
    await notesRepository.pin(
      workspace.workspaceId,
      zebra.noteId,
      zebra.revision,
      true,
    );
    expect(
      await screen.findByRole('link', { name: /Zebra.*Pinned/ }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Add folder' }));
    const folderDialog = screen.getByRole('dialog', { name: 'New folder' });
    expect(
      within(folderDialog).getByRole('textbox', { name: 'Folder name' }),
    ).toHaveFocus();
    await user.click(
      within(folderDialog).getByRole('button', { name: 'Cancel' }),
    );
    await user.click(screen.getByRole('button', { name: 'Add tag' }));
    const tagDialog = screen.getByRole('dialog', { name: 'New tag' });
    expect(
      within(tagDialog).getByRole('combobox', { name: 'Tag color' }),
    ).toHaveValue('accent');
    await user.click(within(tagDialog).getByRole('button', { name: 'Cancel' }));
  });

  it('offers a separate confirmation before removing every note in Trash', async () => {
    const { workspace } = await settingsRepository.read();
    await database.notes.clear();
    const note = await notesRepository.create(workspace.workspaceId, {
      title: 'Synthetic archive',
    });
    await notesRepository.trash(
      workspace.workspaceId,
      note.noteId,
      note.revision,
    );
    renderNotes();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Trash$/ }));
    await user.click(screen.getByRole('button', { name: 'Empty Trash' }));
    const dialog = screen.getByRole('dialog', { name: 'Empty Trash?' });
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    expect(
      await notesRepository.getById(workspace.workspaceId, note.noteId),
    ).toBeDefined();
    await user.click(
      within(dialog).getByRole('button', { name: 'Empty Trash' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Trash is empty' }),
    ).toBeVisible();
    expect(
      await notesRepository.getById(workspace.workspaceId, note.noteId),
    ).toBeUndefined();
  });
});
