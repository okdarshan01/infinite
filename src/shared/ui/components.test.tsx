import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button, IconButton, Input, Textarea } from './controls';
import { Dialog } from './dialog';
import { ErrorBoundary } from './error-boundary';
import { Icon } from './icons';
import { Menu } from './menu';
import { Card, EmptyState, Logo, Skeleton } from './surfaces';
import { Tabs } from './tabs';
import { ToastProvider, useToast } from './toast';
import { Tooltip } from './tooltip';

describe('controls and content states', () => {
  it('retains a loading button label and prevents reactivation', async () => {
    const user = userEvent.setup();
    const action = vi.fn();
    const { rerender } = render(<Button onClick={action}>Save</Button>);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(action).toHaveBeenCalledTimes(1);

    rerender(
      <Button loading onClick={action}>
        Save
      </Button>,
    );
    const busy = screen.getByRole('button', { name: 'Save', busy: true });
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('gives an icon button its own accessible name', () => {
    render(
      <IconButton label="Close settings">
        <Icon name="close" />
      </IconButton>,
    );
    expect(
      screen.getByRole('button', { name: 'Close settings' }),
    ).toBeEnabled();
  });

  it('associates both a field hint and error with the input', () => {
    render(
      <Input
        label="Name"
        hint="Optional on this device."
        error="Use a shorter name."
      />,
    );
    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(
      'Optional on this device. Use a shorter name.',
    );
  });

  it('supports a read-only textarea and preserves its label', () => {
    render(
      <Textarea label="Reflection" readOnly value="A synthetic reflection" />,
    );
    expect(screen.getByRole('textbox', { name: 'Reflection' })).toHaveAttribute(
      'readonly',
    );
  });

  it('presents card, skeleton, and empty states without exposing decorative content', () => {
    const { rerender } = render(
      <Card selected loading>
        <Skeleton label="Opening workspace" />
      </Card>,
    );
    expect(
      screen.getByRole('status', { name: 'Opening workspace' }),
    ).toBeVisible();
    rerender(
      <Card unavailable>
        <EmptyState
          title="No notes"
          description="Your notes will appear here."
          icon={<Icon name="notes" />}
          action={<Button>Back</Button>}
        />
      </Card>,
    );
    expect(screen.getByRole('heading', { name: 'No notes' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
  });

  it('keeps the mark decorative alongside the Infinite wordmark', () => {
    const { rerender } = render(
      <a href="/">
        <Logo />
      </a>,
    );
    expect(screen.getByRole('link', { name: 'Infinite' })).toBeVisible();
    rerender(
      <a href="/" aria-label="Infinite">
        <Logo markOnly />
      </a>,
    );
    expect(screen.getByRole('link', { name: 'Infinite' })).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('interactive overlays', () => {
  it('moves focus into the dialog and restores it after native Escape cancellation', async () => {
    function Example() {
      const [open, setOpen] = useState(false);
      const field = useRef<HTMLInputElement>(null);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open</Button>
          <Dialog
            open={open}
            title="Preferences"
            onClose={() => setOpen(false)}
            initialFocus={field}
          >
            <Input ref={field} label="Name" />
          </Dialog>
        </>
      );
    }

    const user = userEvent.setup();
    render(<Example />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    fireEvent(
      screen.getByRole('dialog', { name: 'Preferences' }),
      new Event('cancel', { cancelable: true }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('keeps an active non-dismissible operation open', () => {
    const close = vi.fn();
    render(
      <Dialog open title="Saving" dismissible={false} onClose={close}>
        Please wait.
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Saving' });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Close dialog' }),
    ).not.toBeInTheDocument();
  });

  it('moves between menu choices, skips disabled choices, and restores focus', async () => {
    const user = userEvent.setup();
    const setTheme = vi.fn();
    render(
      <Menu
        label="Theme"
        icon={<Icon name="system" />}
        items={[
          { id: 'system', label: 'System', checked: true, onSelect: setTheme },
          {
            id: 'light',
            label: 'Light',
            checked: false,
            disabled: true,
            onSelect: setTheme,
          },
          { id: 'dark', label: 'Dark', checked: false, onSelect: setTheme },
        ]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Theme' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('menuitemradio', { name: 'System', checked: true }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(setTheme).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowUp}{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('supports tab keys and identifies a loading panel', async () => {
    const user = userEvent.setup();
    render(
      <Tabs
        label="Example tabs"
        tabs={[
          { id: 'one', label: 'One', panel: 'First panel' },
          { id: 'two', label: 'Two', panel: 'Second panel', disabled: true },
          { id: 'three', label: 'Three', panel: 'Third panel', loading: true },
        ]}
      />,
    );
    await user.tab();
    expect(screen.getByRole('tab', { name: 'One' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(
      screen.getByRole('tab', { name: 'Three', selected: true }),
    ).toHaveFocus();
    expect(
      screen.getByRole('tabpanel', { name: 'Three', busy: true }),
    ).toBeVisible();
    await user.keyboard('{Home}');
    expect(screen.getByRole('tabpanel', { name: 'One' })).toBeVisible();
  });

  it('describes the tooltip trigger and allows Escape to dismiss it', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip text="Opens appearance settings">
        {(id) => (
          <IconButton label="Appearance" aria-describedby={id}>
            <Icon name="sun" />
          </IconButton>
        )}
      </Tooltip>,
    );
    await user.tab();
    expect(screen.getByRole('tooltip')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Appearance' }),
    ).toHaveAccessibleDescription('Opens appearance settings');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('announces a toast, lets its action run, and removes it after dismissal', async () => {
    const user = userEvent.setup();
    const undo = vi.fn();
    function Example() {
      const showToast = useToast();
      return (
        <Button
          onClick={() =>
            showToast({
              message: 'Saved.',
              kind: 'success',
              action: { label: 'Undo', run: undo },
            })
          }
        >
          Save
        </Button>
      );
    }
    render(
      <ToastProvider>
        <Example />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
    const notification = screen.getByRole('complementary', {
      name: 'Notifications',
    });
    await user.click(
      within(notification).getByRole('button', { name: 'Undo' }),
    );
    expect(undo).toHaveBeenCalledOnce();
    expect(notification).not.toBeInTheDocument();
  });

  it('renders a recovery view for a failed screen and allows retry', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const onError = vi.fn();
    let fail = true;
    function Example() {
      if (fail) throw new Error('Synthetic screen failure');
      return <p>Workspace ready</p>;
    }
    try {
      render(
        <ErrorBoundary
          onError={onError}
          fallback={(retry) => <Button onClick={retry}>Try again</Button>}
        >
          <Example />
        </ErrorBoundary>,
      );
      expect(onError).toHaveBeenCalled();
      fail = false;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(screen.getByText('Workspace ready')).toBeVisible();
    } finally {
      consoleError.mockRestore();
    }
  });
});
