// Copyright the GitGrader contributors.
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { Outlet, Navigate, Link, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { queryKeys } from '../api/queryKeys';
import { ApiProblem } from '../api/client';
import { QueryErrorNotice } from './QueryErrorNotice';
import {
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  AppBar,
  Toolbar,
  Typography,
  CircularProgress,
  IconButton,
  Button,
  Tooltip,
  useTheme,
  useMediaQuery
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import LogoutIcon from '@mui/icons-material/Logout';
import { PreferenceUserContext } from './tablePreferences';
import { useMeta } from './MetaProvider';
import PrimaryMark from '../assets/brand/gitgrader-mark-primary.svg';
import ReversedMark from '../assets/brand/gitgrader-mark-reversed.svg';

const DRAWER_WIDTH = 240;

interface NavItem {
  readonly label: string;
  readonly to: string;
}

const MAIN_NAV: readonly NavItem[] = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Students', to: '/students' },
  { label: 'Courses', to: '/courses' },
  { label: 'Assignments', to: '/assignments' },
  { label: 'Deadlines', to: '/deadlines' },
  { label: 'Materials', to: '/materials' },
  { label: 'Submissions', to: '/submissions' }
];

const ADMIN_NAV: readonly NavItem[] = [
  { label: 'Audit Log', to: '/admin/audit' },
  { label: 'Settings', to: '/admin/settings' },
  { label: 'Runtimes', to: '/admin/runtimes' }
];

/**
 * Whether the failure means the session is over rather than the server is unwell.
 *
 * Treating every error as an expired session signed an instructor out on a dropped
 * connection or a 500, discarding whatever they had typed. Only the two answers that
 * actually say "not you" send them back to sign in.
 */
function isSessionRefusal(error: unknown): boolean {
  return error instanceof ApiProblem && (error.status === 401 || error.status === 403);
}

export function InstructorLayout() {
  const meta = useMeta();
  const location = useLocation();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: me, isPending, error, refetch } = useQuery({
    queryKey: queryKeys.me,
    queryFn: api.getMe,
    retry: false
  });

  if (isPending) {
    return (
      <Box sx={{ p: 4 }}>
        <CircularProgress aria-label="Signing you in" />
      </Box>
    );
  }
  if (error) {
    if (isSessionRefusal(error)) {
      return <Navigate to="/login" state={{ from: location }} replace />;
    }
    return <QueryErrorNotice message="GitGrader could not be reached." onRetry={() => void refetch()} />;
  }

  const isAdmin = me.roles.includes('ROLE_ADMIN');

  /**
   * Ends the session and takes the previous user's data with it.
   *
   * The navigation replaces the document rather than pushing a route, because that is
   * what discards the cache: a router push left every student record, submission and
   * audit entry the previous user had loaded sitting in the query cache, readable by
   * whoever signed in next. Clearing it explicitly as well means the gap between the two
   * is not a window either.
   */
  async function signOut() {
    try {
      await api.logout();
    }
    catch {
      // A session that is already gone answers with an error, and stranding the user on
      // a page they can no longer load would be worse than sending them to sign in.
    }
    finally {
      queryClient.clear();
      window.location.assign('/login');
    }
  }

  function isCurrent(to: string): boolean {
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  }

  const navItems = MAIN_NAV.concat(isAdmin ? ADMIN_NAV : []);
  const pageLabel = navItems.find((item) => isCurrent(item.to))?.label
    ?? (location.pathname.startsWith('/reports/course/') ? 'Course reports' : 'Dashboard');

  const navigation = (
    <Box component="nav" aria-label="Primary navigation" sx={{ overflow: 'auto' }}>
      <List>
        {MAIN_NAV.map((item) => (
          <ListItem key={item.to} disablePadding>
            <ListItemButton
              component={Link}
              to={item.to}
              selected={isCurrent(item.to)}
              aria-current={isCurrent(item.to) ? 'page' : undefined}
              onClick={() => { setMobileOpen(false); }}
              sx={{
                mx: 1.25,
                mb: 0.25,
                width: 'calc(100% - 20px)',
                borderLeft: '3px solid transparent',
                borderRadius: 1,
                '&.Mui-selected': {
                  borderLeftColor: 'primary.main',
                  color: theme.palette.mode === 'dark' ? 'primary.light' : 'primary.dark',
                  backgroundColor: 'action.selected',
                  '&:hover': { backgroundColor: 'action.hover' }
                },
                '&.Mui-selected .MuiListItemText-primary': { fontWeight: 600 }
              }}
            >
              <ListItemText primary={item.label} />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
      {isAdmin && (
        <>
          <Typography id="administration-navigation-heading" variant="overline" component="h2" sx={{ display: 'block', px: 3, pt: 2, pb: 0.5, color: 'text.secondary' }}>
            Administration
          </Typography>
          <List aria-labelledby="administration-navigation-heading">
            {ADMIN_NAV.map((item) => (
              <ListItem key={item.to} disablePadding>
                <ListItemButton
                  component={Link}
                  to={item.to}
                  selected={isCurrent(item.to)}
                  aria-current={isCurrent(item.to) ? 'page' : undefined}
                  onClick={() => { setMobileOpen(false); }}
                  sx={{
                    mx: 1.25,
                    mb: 0.25,
                    width: 'calc(100% - 20px)',
                    borderLeft: '3px solid transparent',
                    borderRadius: 1,
                    '&.Mui-selected': {
                      borderLeftColor: 'primary.main',
                      color: theme.palette.mode === 'dark' ? 'primary.light' : 'primary.dark',
                      backgroundColor: 'action.selected',
                      '&:hover': { backgroundColor: 'action.hover' }
                    },
                    '&.Mui-selected .MuiListItemText-primary': { fontWeight: 600 }
                  }}
                >
                  <ListItemText primary={item.label} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>
      {/* The drawer repeats every link on every page, so a keyboard or screen-reader
          user met the whole navigation again before reaching the content each time. */}
      <Box
        component="a"
        href="#main-content"
        onClick={(event: React.MouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        sx={{
          position: 'absolute',
          // Numeric width/height are treated as percentages by the MUI sx sizing
          // transform, so `1` became a full-viewport box that pushed the page 32px
          // wider than the screen. Pin the hidden link to the origin and size it in
          // explicit pixels; it only grows when focused.
          left: 0,
          top: 0,
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clipPath: 'inset(50%)',
          whiteSpace: 'nowrap',
          zIndex: (t) => t.zIndex.tooltip + 1,
          '&:focus': {
            clipPath: 'none',
            width: 'auto',
            height: 'auto',
            overflow: 'visible',
            top: 8,
            left: 8,
            px: 2,
            py: 1,
            borderRadius: 1,
            bgcolor: 'background.paper',
            color: 'text.primary',
            border: 1,
            borderColor: 'divider'
          }
        }}
      >
        Skip to main content
      </Box>
      <AppBar
        position="fixed"
        sx={{
          zIndex: (t) => t.zIndex.drawer + 1,
          backgroundColor: 'background.default',
          borderBottom: 1,
          borderColor: 'divider',
          color: 'text.primary',
          boxShadow: 'none'
        }}
      >
        <Toolbar>
          {!isDesktop && (
            <IconButton
              edge="start"
              onClick={() => { setMobileOpen((open) => !open); }}
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              aria-controls="instructor-navigation-drawer"
              sx={{ mr: 1 }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Box
            component={Link}
            to="/dashboard"
            aria-label="Go to dashboard"
            sx={{ display: 'inline-flex', mr: { xs: 1.5, md: 3 } }}
          >
            <Box component="img" src={theme.palette.mode === 'dark' ? ReversedMark : PrimaryMark} alt="GitGrader" sx={{ height: 24 }} />
          </Box>
          <Typography variant="h6" noWrap component="div" sx={{ flexGrow: 1, minWidth: 0 }}>
            {isDesktop
              ? `${meta.organizationName} - ${meta.name} - ${pageLabel}`
              : `${meta.organizationName} - ${pageLabel}`}
          </Typography>
          {isDesktop ? (
            <Button
              color="inherit"
              startIcon={<LogoutIcon />}
              onClick={() => { void signOut(); }}
            >
              Sign out
            </Button>
          ) : (
            <Tooltip title="Sign out">
              <IconButton color="inherit" aria-label="Sign out" onClick={() => { void signOut(); }}>
                <LogoutIcon />
              </IconButton>
            </Tooltip>
          )}
        </Toolbar>
      </AppBar>

      {/* A permanent drawer would take 240 of the 390 pixels a phone has, which left
          every page overflowing sideways. Below md it becomes an overlay opened from
          the toolbar instead. */}
      <Drawer
        variant={isDesktop ? 'permanent' : 'temporary'}
        open={isDesktop || mobileOpen}
        onClose={() => { setMobileOpen(false); }}
        id="instructor-navigation-drawer"
        ModalProps={{ keepMounted: true }}
        sx={{
          width: { md: DRAWER_WIDTH },
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            backgroundColor: 'background.paper',
            borderRightColor: 'divider'
          }
        }}
      >
        <Toolbar />
        {navigation}
      </Drawer>

      <Box
        component="main"
        id="main-content"
        tabIndex={0}
        sx={{
          flexGrow: 1,
          // Without this a flex child refuses to shrink below the intrinsic width of
          // its content, so a wide table pushed the whole page sideways rather than
          // scrolling within itself.
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          height: '100dvh',
          overflow: 'auto',
          boxSizing: 'border-box',
          p: { xs: 2, md: 3 },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 }
        }}
      >
        <Toolbar sx={{ flexShrink: 0 }} />
        <Box sx={{ display: 'flex', flexDirection: 'column', flex: '1 0 auto', minHeight: 0, minWidth: 0, width: '100%', maxWidth: 1600, mx: 'auto' }}>
          <PreferenceUserContext.Provider value={me.username}><Outlet /></PreferenceUserContext.Provider>
        </Box>
      </Box>
    </Box>
  );
}
