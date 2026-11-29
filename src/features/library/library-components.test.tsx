import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { Highlight, LibraryItem, Note } from '../../db/models';
import {
  HighlightTools,
  HighlightsPanel,
  SendToNote,
} from './highlights-panel';
import { LibraryImport } from './library-import';
import { ItemDialog, LibraryCatalog } from './library-screen';

vi.mock('./pdf-engine', () => ({
  preparePdf: async (file: File) => {
    const { LibraryError } = await import('./library-domain');
    throw new LibraryError(
      file.name === 'broken.pdf'
        ? 'We couldn’t open this PDF.'
        : 'This file does not begin with a PDF header.',
    );
  },
}));

const sample: LibraryItem = {
  workspaceId: 'workspace',
  itemId: 'sample',
  blobId: 'blob',
  title: 'Sample PDF',
  author: 'Sample Press',
  originalFilename: 'sample.pdf',
  pageCount: 4,
  byteLength: 100,
  updatedAt: '',
  createdAt: '',
  addedAt: '',
  revision: 0,
  status: 'reading',
  lastPage: 2,
  lastZoom: 'width',
  progress: 50,
  tagIds: ['study'],
};

it('filters Library cards by author and tag and sorts by title', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <LibraryCatalog
        items={[
          sample,
          {
            ...sample,
            title: 'Another title',
            itemId: 'another',
            author: 'Other Press',
            tagIds: [],
          },
        ]}
        tags={[
          {
            workspaceId: 'workspace',
            name: 'Study',
            tagId: 'study',
            color: 'neutral',
            revision: 0,
            updatedAt: '',
            createdAt: '',
          },
        ]}
        view="grid"
        onView={vi.fn()}
        onAction={vi.fn()}
      />
    </MemoryRouter>,
  );
  const list = screen.getByRole('list', { name: 'Library PDFs' });
  await user.selectOptions(screen.getByLabelText('Sort by'), 'title');
  expect(
    within(list)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Another title', 'Sample PDF']);
  await user.selectOptions(screen.getByLabelText('Tag'), 'study');
  expect(within(list).getAllByRole('link')).toHaveLength(1);
  await user.type(screen.getByRole('searchbox'), 'Other');
  expect(screen.getByRole('heading', { name: 'No PDFs match' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('link', { name: 'Sample PDF' })).toBeVisible();
});

it('shows an error per selected PDF and processes the rest of the batch', async () => {
  render(
    <MemoryRouter>
      <LibraryImport workspaceId="workspace" requestKey="test" />
    </MemoryRouter>,
  );
  const input = screen.getByLabelText('Choose PDFs');
  fireEvent.change(input, {
    target: {
      files: [new File(['x'], 'broken.pdf'), new File(['y'], 'renamed.pdf')],
    },
  });
  expect(await screen.findByText('We couldn’t open this PDF.')).toHaveAttribute(
    'role',
    'alert',
  );
  expect(
    await screen.findByText('This file does not begin with a PDF header.'),
  ).toHaveAttribute('role', 'alert');
});

it('describes the highlight cascade before confirming deletion', async () => {
  const user = userEvent.setup();
  const remove = vi.fn(async () => undefined);
  const close = vi.fn();
  render(
    <ItemDialog
      action={{ type: 'delete', item: sample }}
      tags={[]}
      close={close}
      save={vi.fn()}
      remove={remove}
    />,
  );
  expect(screen.getByRole('dialog', { name: 'Delete PDF?' })).toBeVisible();
  expect(screen.getByText(/highlights will be removed/)).toBeVisible();
  expect(remove).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Delete PDF' }));
  expect(remove).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it('names each highlight color and lets readers select and edit a saved highlight', async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  const entry: Highlight = {
    workspaceId: 'workspace',
    highlightId: 'passage',
    itemId: 'sample',
    page: 2,
    quote: 'A passage',
    tone: 'mist',
    textRange: { start: 0, end: 9 },
    createdAt: '',
    updatedAt: '',
    revision: 0,
  };
  const send = vi.fn();
  const update = vi.fn(async () => true);
  render(
    <>
      <HighlightTools save={save} close={vi.fn()} />
      <HighlightsPanel
        highlights={[entry]}
        update={update}
        jump={vi.fn()}
        remove={vi.fn()}
        send={send}
        download={vi.fn()}
      />
    </>,
  );
  const toolbar = screen.getByRole('group', { name: 'Highlight selection' });
  expect(
    within(toolbar)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Sage', 'Mist', 'Stone', 'Sand', 'Cancel']);
  await user.click(within(toolbar).getByRole('button', { name: 'Sage' }));
  expect(save).toHaveBeenCalledWith('sage');
  expect(screen.getByRole('heading', { name: 'Page 2' })).toBeVisible();
  await user.click(screen.getByRole('checkbox', { name: /Select highlight/ }));
  await user.click(
    screen.getByRole('button', { name: 'Send selected to note' }),
  );
  expect(send).toHaveBeenCalledWith([entry]);
  await user.click(screen.getByRole('button', { name: 'Add comment' }));
  await user.type(screen.getByRole('textbox', { name: 'Comment' }), 'Revisit');
  await user.click(screen.getByRole('button', { name: 'Save comment' }));
  expect(update).toHaveBeenCalledWith('passage', { comment: 'Revisit' });
});

it('searches the note picker and sends to the selected existing note', async () => {
  const user = userEvent.setup();
  const send = vi.fn(async () => undefined);
  const notes = [
    { noteId: 'one', title: 'Example journal' },
    { noteId: 'two', title: 'Practice' },
  ] as Note[];
  render(
    <SendToNote
      notes={notes}
      count={2}
      defaultTitle="New reading notes"
      onClose={vi.fn()}
      send={send}
    />,
  );
  await user.type(
    screen.getByRole('searchbox', { name: 'Find an existing note' }),
    'Practice',
  );
  expect(
    screen.queryByRole('radio', { name: 'Example journal' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: 'Practice' }));
  await user.click(screen.getByRole('button', { name: 'Send highlights' }));
  expect(send).toHaveBeenCalledWith({ noteId: 'two' });
});
