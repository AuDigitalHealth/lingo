import { render, screen, fireEvent } from '@testing-library/react';
import { SnackbarProvider } from 'notistack';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChangelogModal from './ChangelogModal';

const FILES: Record<string, string> = {
  '/WHATS_NEW.md': `# What's new in Snomio

<!-- authoring guidance that must not reach the reader -->

- Fixed the plain-language thing.
`,
  '/CHANGELOG.md': '# Changelog\n\n- Fixed `SomeService` returning a 500.\n',
};

function renderModal() {
  return render(
    <SnackbarProvider>
      <ChangelogModal open={true} onClose={vi.fn()} setOpen={vi.fn()} />
    </SnackbarProvider>,
  );
}

describe('ChangelogModal', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(new Response(FILES[url], { status: 200 })),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the plain-language What's new changelog", async () => {
    renderModal();

    expect(
      await screen.findByText('Fixed the plain-language thing.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/SomeService/)).not.toBeInTheDocument();
    expect(screen.queryByText(/authoring guidance/)).not.toBeInTheDocument();
    expect(screen.getByTestId('changelog-tab-user')).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('shows the technical changelog on Technical details', async () => {
    renderModal();
    await screen.findByText('Fixed the plain-language thing.');

    fireEvent.click(screen.getByTestId('changelog-tab-technical'));

    expect(await screen.findByText('SomeService')).toBeInTheDocument();
    expect(
      screen.queryByText('Fixed the plain-language thing.'),
    ).not.toBeInTheDocument();
  });
});
