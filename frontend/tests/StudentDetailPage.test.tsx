// Copyright the GitGrader contributors.
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { StudentDetailPage } from '../src/pages/StudentDetailPage';
import { page, renderWithProviders, server } from './harness';


const STUDENT = {
  id: 's1',
  studentUsername: 'alice',
  firstName: 'Alice',
  lastName: 'Lee',
  email: 'alice@example.org',
  status: 'ACTIVE'
};

const COURSE = {
  id: 'c1', courseKey: 'cs101', name: 'Course One', description: null, semester: null,
  startsOn: null, endsOn: null, timezone: 'Europe/Zurich', status: 'ACTIVE',
  registrationOpensAt: null, registrationClosesAt: null, registrationEnabled: true
};

const ASSIGNMENT = {
  id: 'a1', courseId: 'c1', assignmentKey: 'hw1', title: 'Homework 1', description: null,
  displayOrder: 10, status: 'OPEN', mandatory: true, opensAt: null, dueAt: null,
  timezone: 'Europe/Zurich', maxPoints: 10, testCount: 0, passThreshold: 0, allowLate: false,
  templateVersionId: null, testSuiteVersionId: null, runtimeId: null, timeoutSeconds: null,
  memoryLimitBytes: null, cpuLimit: null, pidLimit: null, networkEnabled: false
};

function renderDetail(
  routes = [<Route key="d" path="/students/:id" element={<StudentDetailPage />} />],
  route = '/students/s1'
) {
  renderWithProviders(<Routes>{routes}</Routes>, { route });
}

function stubStudent() {
  server.use(
    http.get('/api/v1/students/s1', () => HttpResponse.json({ student: STUDENT, sshKeys: [] })),
    // The page lists one clone command per assignment, so it loads every assignment
    // and every course key alongside the student.
    http.get('/api/v1/assignments', () => HttpResponse.json(page([ASSIGNMENT]))),
    http.get('/api/v1/courses', () => HttpResponse.json(page([COURSE])))
  );
}

it('edits the loaded student', async () => {
  stubStudent();
  renderDetail();

  expect(await screen.findByRole('heading', { name: 'Edit Student' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Student ID / Username' })).toHaveValue('alice');
  expect(screen.getByRole('textbox', { name: 'First Name' })).toHaveValue('Alice');
  expect(screen.getByRole('textbox', { name: 'Last Name' })).toHaveValue('Lee');
  expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('alice@example.org');
  expect(screen.getByRole('region', { name: 'Student status' })).toBeInTheDocument();
});

it('saves the changes and returns to the list', async () => {
  stubStudent();
  let body: unknown;
  server.use(http.put('/api/v1/students/s1', async ({ request }) => {
    body = await request.json();
    return HttpResponse.json({ ...STUDENT, firstName: 'Alicia' });
  }));
  renderDetail([<Route key="l" path="/students" element={<div>Students list</div>} />,
    <Route key="d" path="/students/:id" element={<StudentDetailPage />} />]);

  await screen.findByRole('heading', { name: 'Edit Student' });
  fireEvent.change(screen.getByRole('textbox', { name: 'First Name' }), { target: { value: 'Alicia' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => { expect(body).toMatchObject({ firstName: 'Alicia', studentUsername: 'alice', email: 'alice@example.org' }); });
  expect(await screen.findByText('Students list')).toBeInTheDocument();
});

it('shows the field the server rejected the update on', async () => {
  stubStudent();
  server.use(http.put('/api/v1/students/s1', () => new HttpResponse(
    JSON.stringify({
      type: 'about:blank',
      title: 'Unprocessable Entity',
      status: 422,
      detail: 'The update was rejected.',
      errors: [{ field: 'studentUsername', message: 'That student username is already registered' }]
    }),
    { status: 422, headers: { 'content-type': 'application/problem+json' } }
  )));
  renderDetail();

  await screen.findByRole('heading', { name: 'Edit Student' });
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('The update was rejected.')).toBeInTheDocument();
  expect(screen.getByText('That student username is already registered')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
});

it('resets the results-overview link after confirmation', async () => {
  stubStudent();
  let reset = false;
  server.use(http.post('/api/v1/students/s1/results-overview/revoke', () => {
    reset = true;
    return new HttpResponse(null, { status: 204 });
  }));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  renderDetail();

  await screen.findByRole('heading', { name: 'Edit Student' });
  await userEvent.click(screen.getByRole('button', { name: 'Reset results link' }));

  await waitFor(() => { expect(reset).toBe(true); });
  expect(await screen.findByText(/results link was reset/i)).toBeInTheDocument();
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('stops working'));
  confirm.mockRestore();
});

/**
 * Suspending used to ask for the reason through `window.prompt`, which is not
 * implemented in every browser - on those the button did nothing at all. The
 * dialog must arrive pre-filled, refuse an empty reason, and send what was typed.
 */
it('collects a suspension reason in a dialog and sends it with the status change', async () => {
  stubStudent();
  let body: unknown;
  server.use(http.patch('/api/v1/students/s1/status', async ({ request }) => {
    body = await request.json();
    return HttpResponse.json({
      id: 's1', studentUsername: 'alice', fullName: 'Alice Lee', email: 'alice@example.org',
      status: 'SUSPENDED', registeredAt: '2026-01-01T00:00:00Z'
    });
  }));
  renderDetail();

  await screen.findByRole('heading', { name: 'Edit Student' });
  await userEvent.click(screen.getByRole('button', { name: 'Suspend' }));

  const dialog = await screen.findByRole('dialog');
  const reasonField = within(dialog).getByRole('textbox', { name: 'Reason' });
  expect(reasonField).toHaveValue('Suspended by instructor');

  await userEvent.clear(reasonField);
  expect(within(dialog).getByRole('button', { name: 'Suspend' })).toBeDisabled();

  await userEvent.type(reasonField, 'Academic integrity review');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));

  await waitFor(() => {
    expect(body).toMatchObject({ status: 'SUSPENDED', reason: 'Academic integrity review' });
  });
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
});

it('shows read-only latest coursework while preserving best score and hiding hidden-test internals', async () => {
  stubStudent();
  server.use(http.get('/api/v1/reports/courses/course-1/classes/class-1/students/s1', () => HttpResponse.json({
    courseId: 'course-1', classId: 'class-1', studentId: 's1', studentUsername: 'alice',
    fullName: 'Alice Lee', status: 'VERIFIED_BY_INSTRUCTOR',
    assignments: [{
      assignmentId: 'a1', assignmentKey: 'strings', title: 'String utilities', bestPercent: 90, bestPoints: 9,
      latestSubmission: {
        id: 'submission-1', commitSha: 'abc123', gitRef: 'refs/heads/main', commitMessage: 'Latest attempt',
        receivedAt: '2026-09-20T12:00:00Z', status: 'FAILED', late: true
      },
      latestGrading: {
        attempt: 2, status: 'COMPLETED', testsPassed: 2, testsTotal: 4, scorePercent: 45,
        pointsAwarded: 4.5, passed: false, finishedAt: '2026-09-20T12:01:00Z',
        tests: [
          { visibility: 'PUBLIC', category: 'correctness', publicName: 'Handles empty input', outcome: 'PASSED', durationMs: 8, studentMessage: 'Passed' },
          { visibility: 'HIDDEN', category: 'security', publicName: null, outcome: 'FAILED', durationMs: 11, studentMessage: null }
        ]
      }
    }]
  })));
  renderDetail(undefined, '/students/s1?courseId=course-1&classId=class-1');

  expect(await screen.findByRole('heading', { name: 'Coursework' })).toBeInTheDocument();
  expect(screen.getByText(/Best result: 90%/)).toBeInTheDocument();
  expect(screen.getByText(/Latest attempt: 45%/)).toBeInTheDocument();
  expect(screen.getByText(/2 of 4 tests passed/)).toBeInTheDocument();
  expect(screen.getByText(/Hidden test · security · FAILED · 11 ms/)).toBeInTheDocument();
  expect(screen.getByText('Latest attempt')).toBeInTheDocument();
  expect(screen.getByText('Late')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to class' })).toHaveAttribute('href', '/courses/course-1/classes/class-1');
  expect(document.body.textContent).not.toMatch(/secret assertion|secret hint|internal message/i);
  expect(screen.queryByRole('textbox', { name: /grade/i })).not.toBeInTheDocument();
});

/**
 * The per-student clone command is built from the course key, the assignment key, the
 * student's username and the SSH endpoint from the meta endpoint. The advertised port is
 * not the default, so the command spells it out in a one-off SSH command because
 * SCP-style URLs cannot carry a port.
 */
it('lists the full clone command for each assignment repository', async () => {
  stubStudent();
  renderDetail();

  expect(await screen.findByRole('heading', { name: 'Repositories' })).toBeInTheDocument();
  expect(await screen.findByText('git -c core.sshCommand="ssh -p 2222" clone git@ssh.example.org:cs101/hw1/alice.git')).toBeInTheDocument();
});

it('distinguishes ungraded and infrastructure-error attempts from failed student tests', async () => {
  stubStudent();
  server.use(http.get('/api/v1/reports/courses/course-1/classes/class-1/students/s1', () => HttpResponse.json({
    courseId: 'course-1', classId: 'class-1', studentId: 's1', studentUsername: 'alice',
    fullName: 'Alice Lee', status: 'VERIFIED_BY_INSTRUCTOR',
    assignments: [
      {
        assignmentId: 'a1', assignmentKey: 'ungraded', title: 'Not graded', bestPercent: 0, bestPoints: 0,
        latestSubmission: {
          id: 'submission-1', commitSha: 'abc123', gitRef: 'refs/heads/main', commitMessage: null,
          receivedAt: '2026-09-20T12:00:00Z', status: 'RECEIVED', late: false
        }, latestGrading: null
      },
      {
        assignmentId: 'a2', assignmentKey: 'infra', title: 'Runner unavailable', bestPercent: 0, bestPoints: 0,
        latestSubmission: {
          id: 'submission-2', commitSha: 'def456', gitRef: 'refs/heads/main', commitMessage: null,
          receivedAt: '2026-09-20T13:00:00Z', status: 'INFRASTRUCTURE_ERROR', late: false
        }, latestGrading: null
      }
    ]
  })));
  renderDetail(undefined, '/students/s1?courseId=course-1&classId=class-1');

  expect(await screen.findByText('Not graded yet')).toBeInTheDocument();
  expect(screen.getByText('Infrastructure error; no student test results are available.')).toBeInTheDocument();
  expect(screen.queryByText(/0 of 0 tests passed/)).not.toBeInTheDocument();
});
