// Copyright the GitGrader contributors.
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { AssignmentDetailPage } from '../src/pages/AssignmentDetailPage';
import { expectNoAxeViolations, problem, renderWithProviders, server } from './harness';

export const DRAFT = {
  id: 'a1',
  courseId: 'c1',
  assignmentKey: 'hw01',
  title: 'String utilities',
  description: null,
  displayOrder: 1,
  status: 'DRAFT',
  mandatory: true,
  opensAt: '2026-03-01T08:00:00Z',
  dueAt: '2026-03-15T23:00:00Z',
  timezone: 'Europe/Zurich',
  maxPoints: 100,
  testCount: 10,
  passThreshold: 60,
  allowLate: true,
  templateVersionId: 'tv1',
  testSuiteVersionId: 'sv1',
  runtimeId: 'rt1',
  timeoutSeconds: null,
  memoryLimitBytes: null,
  cpuLimit: null,
  pidLimit: null,
  networkEnabled: false
};

export const MATERIALS = {
  templateVersions: [{ id: 'tv1', templateName: 'Maven Java', versionLabel: 'v3' }],
  suiteVersions: [{ id: 'sv1', suiteName: 'Hidden suite', versionLabel: 'v2', hiddenTestCount: 4, publicTestCount: 6 }]
};

function runtime(id: string, key: string, name: string, enabled: boolean) {
  return {
    id,
    runtimeKey: key,
    displayName: name,
    image: `ghcr.io/gitgrader/${key}`,
    tag: '1',
    imageDigest: `sha256:${id}`,
    installCommand: null,
    testCommand: 'npm ci',
    reportFormat: 'TAP',
    enabled,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export const RUNTIMES = [
  runtime('rt1', 'node24', 'Node 24', true),
  runtime('rt2', 'python313', 'Python 3.13', false)
];

export const COURSE = {
  id: 'c1', courseKey: 'cs101', name: 'Course One', description: null, semester: null,
  startsOn: null, endsOn: null, timezone: 'Europe/Zurich', status: 'ACTIVE',
  registrationOpensAt: null, registrationClosesAt: null, registrationEnabled: true
};

function stubCommon(assignment: Record<string, unknown> = DRAFT) {
  server.use(
    http.get('/api/v1/assignments/:id', () => HttpResponse.json(assignment)),
    http.get('/api/v1/courses/:id', () => HttpResponse.json(COURSE)),
    http.get('/api/v1/materials/published', () => HttpResponse.json(MATERIALS)),
    http.get('/api/v1/runtimes', () => HttpResponse.json(RUNTIMES))
  );
}

function renderPage(route = '/assignments/a1') {
  return renderWithProviders(
    <Routes><Route path="/assignments/:id" element={<AssignmentDetailPage />} /></Routes>,
    { route }
  );
}

it('reports a complete draft as ready to publish', async () => {
  stubCommon();
  renderPage();

  expect(await screen.findByRole('heading', { name: 'Publication readiness' })).toBeInTheDocument();
  expect(await screen.findByText('All checklist items are ready.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled());
});

/**
 * The publish button is disabled for a draft missing materials, and the reason lives in a
 * tooltip. A disabled button cannot be focused, so the tooltip hangs off the wrapping
 * span: without that the explanation is unreachable by keyboard entirely.
 */
it('names every missing prerequisite in the publish tooltip', async () => {
  stubCommon({
    ...DRAFT,
    templateVersionId: null,
    testSuiteVersionId: 'sv1',
    runtimeId: null,
    dueAt: null
  });
  const user = userEvent.setup();
  renderPage();

  const publish = await screen.findByRole('button', { name: 'Publish' });
  await waitFor(() => expect(publish).toBeDisabled());
  const wrapper = publish.closest('span') as HTMLElement;
  await user.hover(wrapper);

  const tooltip = await screen.findByRole('tooltip');
  expect(tooltip).toHaveTextContent('a template version');
  expect(tooltip).toHaveTextContent('a runtime');
  expect(tooltip).toHaveTextContent('a due date after the opening date');
  expect(tooltip).not.toHaveTextContent('a test suite version');
});

/**
 * A failed request is not a missing assignment. The two were reported identically, which
 * sent an instructor looking for something they had deleted rather than reloading.
 */
it('offers a retry rather than claiming the assignment is gone', async () => {
  const user = userEvent.setup();
  let attempts = 0;
  server.use(
    http.get('/api/v1/assignments/:id', () => {
      attempts++;
      return attempts === 1
        ? problem(500, { title: 'Internal Server Error', detail: 'Database unavailable' })
        : HttpResponse.json(DRAFT);
    }),
    http.get('/api/v1/assignments/:id/extensions', () => HttpResponse.json([])),
    http.get('/api/v1/courses/:id', () => HttpResponse.json(COURSE)),
    http.get('/api/v1/materials/published', () => HttpResponse.json(MATERIALS)),
    http.get('/api/v1/runtimes', () => HttpResponse.json(RUNTIMES))
  );
  renderPage();

  expect(await screen.findByText('The assignment could not be loaded.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /retry/i }));
  expect(await screen.findByRole('heading', { name: 'Publication readiness' })).toBeInTheDocument();
});

it('reports that the material choices could not be loaded at all', async () => {
  server.use(
    http.get('/api/v1/assignments/:id', () => HttpResponse.json(DRAFT)),
    http.get('/api/v1/assignments/:id/extensions', () => HttpResponse.json([])),
    http.get('/api/v1/courses/:id', () => HttpResponse.json(COURSE)),
    http.get('/api/v1/materials/published', () => problem(503, { title: 'Unavailable', detail: 'down' })),
    http.get('/api/v1/runtimes', () => HttpResponse.json(RUNTIMES))
  );
  renderPage();

  expect(
    await screen.findByText(/templates, test suites and runtimes could not be loaded/)
  ).toBeInTheDocument();
});

/**
 * Dates on this form mean wall-clock time in the assignment's own zone. The save request
 * is where that distinction is observable, so the assertion is on the request body rather
 * than on the rendered input.
 */
it('saves the deadlines as instants in the assignment timezone', async () => {
  let body: Record<string, unknown> | undefined;
  stubCommon();
  server.use(
    http.put('/api/v1/assignments/:id', async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ ...DRAFT, ...body });
    })
  );
  const user = userEvent.setup();
  renderPage();

  await screen.findByRole('heading', { name: 'Configuration' });
  const dueAt = screen.getByLabelText('Due At');
  await user.clear(dueAt);
  await user.type(dueAt, '2026-03-20T18:00');
  await user.click(screen.getByRole('button', { name: 'Save Configuration' }));

  expect(await screen.findByText('Assignment updated successfully.')).toBeInTheDocument();
  // 18:00 in Zurich is 17:00 UTC in March, before the zone moves.
  expect(body?.dueAt).toBe('2026-03-20T17:00:00.000Z');
  expect(body?.opensAt).toBe('2026-03-01T08:00:00.000Z');
});

it('refuses a pass threshold outside 0 to 100 without calling the server', async () => {
  let updates = 0;
  stubCommon();
  server.use(
    http.put('/api/v1/assignments/:id', () => {
      updates++;
      return HttpResponse.json(DRAFT);
    })
  );
  const user = userEvent.setup();
  renderPage();

  await screen.findByRole('heading', { name: 'Configuration' });
  const threshold = screen.getByRole('spinbutton', { name: 'Pass Threshold' });
  await user.clear(threshold);
  await user.type(threshold, '140');
  await user.click(screen.getByRole('button', { name: 'Save Configuration' }));

  expect(
    await screen.findByText('Enter non-negative points and test count, and a pass threshold from 0 to 100.')
  ).toBeInTheDocument();
  expect(updates).toBe(0);
});

it('publishes a draft and reflects the published status in the form', async () => {
  stubCommon();
  server.use(
    http.post('/api/v1/assignments/:id/publish', () =>
      HttpResponse.json({ ...DRAFT, status: 'PUBLISHED' })
    )
  );
  const user = userEvent.setup();
  renderPage();

  await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Publish' }));

  expect(
    await screen.findByText('Published assignments are immutable. Configuration cannot be changed.')
  ).toBeInTheDocument();
  expect(screen.getByRole('spinbutton', { name: 'Max Points' })).toBeDisabled();
  // The response is the authority for the new status. React Query matches keys by prefix
  // and `["assignments"]` is the bare prefix the detail key sits under, so an invalidation
  // scoped to that prefix discarded this write and refetched - leaving the page showing a
  // draft after a successful publish, with no error and nothing to retry.
  expect(screen.getByRole('button', { name: 'Published' })).toBeInTheDocument();
});

it('locks the configuration of an already published assignment', async () => {
  stubCommon({ ...DRAFT, status: 'PUBLISHED' });
  renderPage();

  expect(await screen.findByRole('spinbutton', { name: 'Max Points' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Published' })).toBeDisabled();
});

/**
 * The clone URL is built from the course key and the deployment's SSH endpoint, both
 * of which come from the server: the page must show the pattern with the student
 * username as the only variable segment, not a hardcoded host or user.
 */
it('shows the student repository clone URL pattern', async () => {
  stubCommon();
  renderPage();

  expect(await screen.findByRole('heading', { name: 'Student repositories' })).toBeInTheDocument();
  expect(await screen.findByText('git@ssh.example.org:cs101/hw01/<student>.git')).toBeInTheDocument();
});

it('has no a11y violations', async () => {
  stubCommon(DRAFT);
  const { container } = renderPage();
  await screen.findByRole('heading', { name: 'Student repositories' });
  await expectNoAxeViolations(container);
});
