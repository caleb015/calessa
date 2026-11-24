import React from 'react';
import { render, screen } from '@testing-library/react';
import RsvpEntryPage from '@/components/public/RsvpEntryPage';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));
// eslint-disable-next-line @next/next/no-img-element
jest.mock('next/image', () => ({ __esModule: true, default: ({ alt }: { alt: string }) => <img alt={alt} /> }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), publicApi: { getRsvpByCode: jest.fn(), getSettings: jest.fn() } }));

// jsdom doesn't lay pages out, so these pin down the classes that keep the code card on screen
// (checked by eye at phone and laptop sizes): the page fills the visible screen, and Odie shrinks
// to the space left over instead of pushing the card and its "Boop" line off the bottom.
describe('RSVP entry page fits the screen', () => {
  it('fills exactly the visible screen, allowing for phone browser bars', () => {
    render(<RsvpEntryPage />);
    const page = screen.getByRole('heading', { name: 'RSVP' }).parentElement!;
    expect(page.className).toMatch(/\bh-\[100dvh\]/);
    expect(page.className).toMatch(/\bflex-col\b/);
    expect(page.className).toContain('env(safe-area-inset-bottom)');
  });

  it("sizes Odie to the space left between the heading and the code card", () => {
    render(<RsvpEntryPage />);
    const odie = screen.getByAltText('Odie').parentElement!;
    expect(odie.className).toContain('w-[100cqmin]');
    const space = odie.parentElement!;
    expect(space.className).toMatch(/\bflex-1\b/);
    expect(space.className).toContain('[container-type:size]');
    expect(screen.getByText("Boop Odie's nose to open your invitation").parentElement!.className).toMatch(/\bshrink-0\b/);
  });

  it("scales the nose to Odie's size, so it stays on his nose when he shrinks", () => {
    render(<RsvpEntryPage />);
    const nose = screen.getByRole('button', { name: "Boop Odie's nose to open your invitation" });
    expect(nose.className).toMatch(/\bw-\[\d+%\]/);
    expect(nose.className).toMatch(/\bh-\[\d+%\]/);
  });

  it('makes the "Boop" note stand out, with an arrow pointing up at Odie that moves only when motion is allowed', () => {
    render(<RsvpEntryPage />);
    const note = screen.getByText("Boop Odie's nose to open your invitation");
    expect(note.className).toContain('text-[var(--accent)]');
    expect(note.className).toContain('bg-[var(--accent)]/10');
    expect(note.className).toMatch(/\bfont-semibold\b/);
    const arrow = note.querySelector('svg')!;
    expect(arrow).toHaveAttribute('aria-hidden');
    expect(arrow.getAttribute('class')).toContain('motion-safe:animate-[pointUp');
  });
});
