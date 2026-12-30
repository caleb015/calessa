import React from 'react';
import { render, screen, within } from '@testing-library/react';
import PrivacyPage from '@/app/(public)/privacy/page';
import Footer from '@/components/public/Footer';

describe('Privacy page', () => {
  it('explains, in sections, what is kept, who sees it, where, what is not done, Google Drive, and removal', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy' })).toBeInTheDocument();
    const sections = ['What we keep', 'Who can see it', 'Where it is kept', "What we don't do", 'Google Drive', 'Changing or removing your details'];
    for (const name of sections) expect(screen.getByRole('region', { name })).toBeInTheDocument();
  });

  it('names where things are kept, and says there is no tracking', () => {
    render(<PrivacyPage />);
    const where = screen.getByRole('region', { name: 'Where it is kept' });
    for (const service of ['Heroku', 'Cloudinary', 'Google Drive', 'Resend']) expect(where).toHaveTextContent(service);
    expect(screen.getByRole('region', { name: "What we don't do" })).toHaveTextContent('There are no ads, analytics or tracking cookies');
  });

  it('says the Google Drive connection only reaches the site\'s own wedding folder', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('region', { name: 'Google Drive' })).toHaveTextContent('It can only see and add the files it creates');
  });

  it('points guests to the contact page to remove their details', () => {
    render(<PrivacyPage />);
    const removal = screen.getByRole('region', { name: 'Changing or removing your details' });
    expect(within(removal).getByRole('link', { name: 'get in touch' })).toHaveAttribute('href', '/contact');
  });
});

describe('Footer', () => {
  it('links to the Privacy page', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });
});
