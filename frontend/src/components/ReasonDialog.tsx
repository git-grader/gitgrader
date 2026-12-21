// Copyright the GitGrader contributors.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';

interface ReasonDialogProps {
  readonly open: boolean;
  readonly title: string;
  /** What the action does, stated before the reason is collected. */
  readonly description: string;
  readonly defaultValue: string;
  readonly confirmLabel: string;
  readonly pending?: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: (reason: string) => void;
}

/**
 * Asks for the reason an action requires, in the application's own dialog.
 *
 * These answers used to come from `window.prompt`, which is not implemented in
 * every browser - iOS Safari among them - and where it is missing the click did
 * nothing at all, with no message: a suspension or a key revocation that silently
 * never happened. A dialog also keeps the flow inside the page, where focus,
 * styling and the pending state already behave like every other form here.
 */
export function ReasonDialog({ open, title, description, defaultValue, confirmLabel, pending = false, onCancel, onConfirm }: ReasonDialogProps) {
  const [reason, setReason] = useState(defaultValue);
  const reasonRef = useRef<HTMLInputElement | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  // Re-seeded each time the dialog opens, so one action's text never survives into
  // the next one. The state derives from a prop, so it is adjusted during render
  // rather than in an effect.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason(defaultValue);
    }
  }

  // The dialog puts the caret where the typing happens. The focus trap focuses the
  // dialog surface first and then defers to any focus already inside it; this runs
  // after that and lands on the field. Programmatic focus into a dialog the user
  // just opened is what assistive technology expects, and it is not the `autoFocus`
  // attribute, which this deliberately does not use.
  useEffect(() => {
    if (open) {
      reasonRef.current?.focus();
    }
  }, [open]);

  return (
    <Dialog open={open} onClose={() => { if (!pending) { onCancel(); } }} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {description}
        </Typography>
        <TextField
          inputRef={reasonRef}
          fullWidth
          label="Reason"
          required
          multiline
          minRows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={pending}
          helperText="Recorded with this action."
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} disabled={pending}>Cancel</Button>
        <Button variant="contained" disabled={pending || reason.trim() === ''} onClick={() => { onConfirm(reason.trim()); }}>
          {pending ? 'Working…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}