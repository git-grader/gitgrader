// Copyright the GitGrader contributors.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { InstructorLayout } from '../src/components/InstructorLayout';
import { RequireAdmin } from '../src/components/RequireAdmin';
import { MetaProvider } from '../src/components/MetaProvider';
import { createAppTheme } from '../src/theme';
import { meta, renderWithProviders, server } from './harness';

const INSTRUCTOR = { username: 't', displayName: 'Terry Teacher', actorType: 'HUMAN', roles: ['ROLE_INSTRUCTOR'] };
const ADMIN = { username: 'a', displayName: 'Ada Admin', actorType: 'HUMAN', roles: ['ROLE_INSTRUCTOR', 'ROLE_ADMIN'] };

describe('brand theme', () => {
  it('reserves verification mint for success rather than secondary actions', () => {
    const theme = createAppTheme('light');

    expect(theme.palette.success.main).toBe('#047654');
    expect(createAppTheme('dark').palette.success.main).toBe('#03EA9E');
    expect(theme.palette.secondary.main).not.toBe('#03EA9E');
  });
});

function problemResponse(status: number) {
  return new HttpResponse(JSON.stringify({ type: 'about:blank', title: 'Nope', status }), {
    status,
    headers: { 'content-type': 'application/problem+json' }
  });
}

describe('the instructor shell', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  /**
   * jsdom used to answer every matchMedia query with `matches: false`, which rendered the
   * shell below md and gave these tests their hamburger, their overlay drawer and their
   * two-part toolbar title. jsdom 31.3 actually evaluates the query, and its default
   * 1024px viewport is desktop. The shell tests exercise the phone experience, so pin the
   * viewport there instead of letting the jsdom version decide.
   */
  function renderShell(route = '/dashboard') {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false
    })));
    server.use(http.get('/api/v1/meta', () => HttpResponse.json(meta())));
    return renderWithProviders(
      <MetaProvider>
        <Routes>
          <Route path="/dashboard" element={<InstructorLayout />} />
          <Route path="/courses" element={<InstructorLayout />} />
          <Route path="/reports/course/:courseId" element={<InstructorLayout />} />
          <Route path="/login" element={<p>Sign-in page</p>} />
        </Routes>
      </MetaProvider>,
      { route }
    );
  }

  it('identifies course reports in the page context', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)));
    renderShell('/reports/course/c1');

    expect(await screen.findByText('Test Org - Course reports')).toBeInTheDocument();
  });

  it('opens mobile navigation and closes it after choosing a route', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)));
    const user = userEvent.setup();
    renderShell();

    await user.click(await screen.findByRole('button', { name: 'Open navigation' }));
    const dashboardLink = await screen.findByRole('link', { name: 'Dashboard' });
    expect(dashboardLink).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Audit Log' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Courses' }));
    await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  });

  it('groups administrator-only controls under an administration label', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(ADMIN)));
    const user = userEvent.setup();
    renderShell();

    await user.click(await screen.findByRole('button', { name: 'Open navigation' }));
    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audit Log' })).toBeInTheDocument();
  });

  /**
   * Every failure used to send the user to sign in again, so a dropped connection or a
   * 500 discarded whatever they had open. Only a refusal means the session is over.
   */
  it('sends an expired session back to sign in', async () => {
    server.use(http.get('/api/v1/me', () => problemResponse(401)));
    renderShell();
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument();
  });

  it.each([500, 503])('keeps the user where they are when the server answers %i', async (status) => {
    server.use(http.get('/api/v1/me', () => problemResponse(status)));
    renderShell();

    expect(await screen.findByText('GitGrader could not be reached.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in page')).not.toBeInTheDocument();
  });

  /**
   * The cache holds student records and audit entries. Signing out with a router push
   * left all of it in memory for whoever signed in next in the same document.
   */
  it('takes the previous user\'s data with it when signing out', async () => {
    const assign = vi.fn();
    const current = new URL(window.location.href);
    vi.stubGlobal('location', {
      assign, href: current.href, origin: current.origin, protocol: current.protocol,
      host: current.host, hostname: current.hostname, port: current.port,
      pathname: '/dashboard', search: '', hash: '', toString: () => current.href
    });
    server.use(
      http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)),
      http.post('/logout', () => new HttpResponse(null, { status: 204 }))
    );

    const { queryClient } = renderShell();
    await screen.findByRole('button', { name: 'Sign out' });
    expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => { expect(queryClient.getQueryCache().getAll()).toEqual([]); });
    expect(assign).toHaveBeenCalledWith('/login');
  });

  it('still signs out when the server refuses the request', async () => {
    const assign = vi.fn();
    const current = new URL(window.location.href);
    vi.stubGlobal('location', {
      assign, href: current.href, origin: current.origin, protocol: current.protocol,
      host: current.host, hostname: current.hostname, port: current.port,
      pathname: '/dashboard', search: '', hash: '', toString: () => current.href
    });
    server.use(
      http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)),
      http.post('/logout', () => problemResponse(403))
    );

    renderShell();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => { expect(assign).toHaveBeenCalledWith('/login'); });
  });

  it('offers a way past the navigation to the content', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)));
    renderShell();

    const skip = await screen.findByRole('link', { name: 'Skip to main content' });
    await userEvent.setup().click(skip);
    expect(document.getElementById('main-content')).toHaveFocus();
  });
});

/**
 * Hiding the navigation links was the whole of the check, so an instructor who typed the
 * address got the page, a 403 from the server, and a message saying the audit log could
 * not be loaded - which reads as an outage rather than a refusal.
 */
describe('the administrator pages', () => {

  function renderGuard() {
    return renderWithProviders(
      <Routes>
        <Route path="/admin" element={<RequireAdmin />}>
          <Route path="audit" element={<p>Audit log</p>} />
        </Route>
      </Routes>,
      { route: '/admin/audit' }
    );
  }

  it('refuses an instructor by name rather than by failure', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(INSTRUCTOR)));
    renderGuard();

    expect(await screen.findByText('Administrators only')).toBeInTheDocument();
    expect(screen.getByText(/Terry Teacher/)).toBeInTheDocument();
    expect(screen.queryByText('Audit log')).not.toBeInTheDocument();
  });

  it('lets an administrator through', async () => {
    server.use(http.get('/api/v1/me', () => HttpResponse.json(ADMIN)));
    renderGuard();

    expect(await screen.findByText('Audit log')).toBeInTheDocument();
  });
});
