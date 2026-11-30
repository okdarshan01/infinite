import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../../app/settings-context';
import { ToastProvider } from '../../shared/ui/toast';
import { CoachPermissions, SupportDialog } from './coach-panels';
import { CoachPreview } from './coach-preview';
import CoachScreen from './coach-screen';
import { CoachSessionProvider } from './coach-session';
import CoachSettingsScreen from './coach-settings-screen';
import { CoachThread } from './coach-thread';
import type { ReactNode } from 'react';

function renderCoach(children: ReactNode) {
  return render(
    <MemoryRouter>
      <SettingsProvider>
        <ToastProvider>
          <CoachSessionProvider>{children}</CoachSessionProvider>
        </ToastProvider>
      </SettingsProvider>
    </MemoryRouter>,
  );
}

describe('Coach components', () => {
  it('explains provider availability and allows explicit context preference changes', async () => {
    const user = userEvent.setup();
    renderCoach(<CoachSettingsScreen />);
    expect(
      await screen.findByText(/Live provider setup is unavailable/),
    ).toBeVisible();
    const goals = screen.getByRole('checkbox', { name: 'Goals and progress' });
    expect(goals).not.toBeChecked();
    await user.click(goals);
    await waitFor(() => expect(goals).toBeChecked());
    await user.click(goals);
    await waitFor(() => expect(goals).not.toBeChecked());
    expect(screen.queryByLabelText('Session key')).not.toBeInTheDocument();
  });

  it('puts a starter prompt in a local draft and diverts detected crisis text to support', async () => {
    const user = userEvent.setup();
    renderCoach(<CoachScreen />);
    await user.click(
      await screen.findByRole('button', { name: 'Plan tomorrow' }),
    );
    const composer = screen.getByRole('textbox', { name: 'Your reflection' });
    expect(composer).toHaveValue(
      'Help me plan a manageable study session tomorrow.',
    );
    await user.click(screen.getByRole('button', { name: 'Review reflection' }));
    expect(await screen.findByText(/Reflection stays/)).toBeVisible();
    await user.clear(composer);
    await user.type(composer, 'I want to die');
    await user.click(screen.getByRole('button', { name: 'Review reflection' }));
    expect(
      await screen.findByRole('dialog', { name: 'Find support now' }),
    ).toBeVisible();
    expect(
      screen.getByText(/wasn’t sent or saved to chat history/),
    ).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Chat messages' }),
    ).not.toBeInTheDocument();
  });

  it('renders the exact preview and removes context only with a user action', async () => {
    const exclude = vi.fn();
    const send = vi.fn();
    render(
      <CoachPreview
        destination={{
          origin: 'https://example.invalid',
          path: '/chat/completions',
          model: 'test',
        }}
        request={{
          model: 'test',
          stream: true,
          messages: [
            { role: 'system', content: 'Synthetic rules' },
            { role: 'user', content: 'Goal progress\nSynthetic goal' },
            { role: 'user', content: 'Synthetic prompt' },
          ],
        }}
        included={[{ id: 'g1', category: 'goals', text: 'Synthetic goal' }]}
        trimmed={1}
        busy={false}
        close={() => undefined}
        exclude={exclude}
        send={send}
      />,
    );
    expect(screen.getByTestId('coach-preview-message')).toHaveTextContent(
      'Synthetic prompt',
    );
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'https://example.invalid/chat/completions',
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: 'Remove context item 1' }),
    );
    expect(exclude).toHaveBeenCalledWith('g1');
    expect(send).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirm and send' }));
    expect(send).toHaveBeenCalledOnce();
  });

  it('keeps support available without a detected message or a verified region', async () => {
    renderCoach(
      <>
        <CoachPermissions />
        <SupportDialog crisis={false} close={() => undefined} />
      </>,
    );
    const directory = await screen.findByRole('link', {
      name: /Find a Helpline/,
    });
    expect(directory).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/emergency services/)).toBeVisible();
    await userEvent
      .setup()
      .selectOptions(screen.getByLabelText('Country or region'), 'IN');
    expect(screen.getByRole('link', { name: /Call Tele MANAS/ })).toBeVisible();
  });

  it('shows interrupted replies and renders provider HTML as plain text', () => {
    const base = {
      workspaceId: 'example',
      createdAt: new Date().toISOString(),
      state: 'complete' as const,
    };
    const html = '<img src="https://example.invalid/x" onerror="alert(1)">';
    const { container } = render(
      <MemoryRouter>
        <ToastProvider>
          <CoachThread
            workspaceId="example"
            retry={vi.fn()}
            canRetry
            messages={[
              {
                ...base,
                turnId: 'first',
                messageId: 'first',
                role: 'user',
                text: 'Example prompt',
              },
              {
                ...base,
                turnId: 'first',
                messageId: 'reply',
                role: 'assistant',
                text: html,
              },
              {
                ...base,
                turnId: 'second',
                messageId: 'second',
                role: 'user',
                text: 'Another prompt',
              },
            ]}
          />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(html)).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('This reply was interrupted.')).toBeVisible();
  });
});
