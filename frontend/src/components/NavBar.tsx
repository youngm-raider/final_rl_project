import { useState } from 'react'
import type { FormEvent } from 'react'
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined'
import AddRounded from '@mui/icons-material/AddRounded'
import AutoStoriesOutlined from '@mui/icons-material/AutoStoriesOutlined'
import CompareArrowsRounded from '@mui/icons-material/CompareArrowsRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import InsightsRounded from '@mui/icons-material/InsightsRounded'
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded'
import QuizOutlined from '@mui/icons-material/QuizOutlined'
import QueryStatsOutlined from '@mui/icons-material/QueryStatsOutlined'
import ScienceOutlined from '@mui/icons-material/ScienceOutlined'
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider,
  List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, TextField, Tooltip,
} from '@mui/material'

export type Page = 'practice' | 'map' | 'metrics' | 'simulator' | 'results' | 'comparison'

export type Learner = {
  learner_id: number
  learner_type: string
  name: string | null
}

const pages = [
  { id: 'practice', label: 'Practice', Icon: QuizOutlined },
  { id: 'map', label: 'Concept map', Icon: AccountTreeOutlined },
  { id: 'metrics', label: 'Concept metrics', Icon: InsightsRounded },
  { id: 'simulator', label: 'Simulator', Icon: ScienceOutlined },
  { id: 'results', label: 'Reports', Icon: QueryStatsOutlined },
  { id: 'comparison', label: 'Comparison Results', Icon: CompareArrowsRounded },
] as const

type NavBarProps = {
  activePage: Page
  open: boolean
  learners: Learner[]
  selectedLearner: number | null
  activeName: string
  learnersLoading: boolean
  learnerError: string | null
  onSelectLearner: (id: number | null) => void
  onAddLearner: (name: string) => Promise<void>
  onDeleteLearner: (id: number) => Promise<void>
  onNavigate: () => void
}

type LearnerDialog = { type: 'add' } | { type: 'delete', learner: Learner }

function learnerName(learner: Learner) {
  return learner.name ?? 'Learner ' + learner.learner_id
}

export default function NavBar({
  activePage, open, learners, selectedLearner, activeName, learnersLoading, learnerError,
  onSelectLearner, onAddLearner, onDeleteLearner, onNavigate,
}: NavBarProps) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [dialog, setDialog] = useState<LearnerDialog | null>(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const activeLearner = learners.find((learner) => learner.learner_id === selectedLearner)
  const learnerToDelete = dialog?.type === 'delete' ? dialog.learner : null

  function selectLearner(id: number | null) {
    onSelectLearner(id)
    setMenuAnchor(null)
  }

  function openLearnerDialog(nextDialog: LearnerDialog) {
    setMenuAnchor(null)
    setName('')
    setDialogError(null)
    setDialog(nextDialog)
  }

  async function saveLearner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialog || saving) return
    const trimmedName = name.trim()
    if (dialog.type === 'add' && !trimmedName) return

    setSaving(true)
    setDialogError(null)
    try {
      if (dialog.type === 'add') {
        await onAddLearner(trimmedName)
      } else {
        await onDeleteLearner(dialog.learner.learner_id)
      }
      setDialog(null)
    } catch (error) {
      const fallback = dialog.type === 'add' ? 'Could not add learner. Try again.' : 'Could not delete learner. Try again.'
      setDialogError(error instanceof Error && !(error instanceof TypeError) ? error.message : fallback)
    } finally {
      setSaving(false)
    }
  }

  return (
    <aside id="learner-sidebar" className="sidebar" aria-label="Learner workspace">
      <a className="brand" href="#/practice" aria-label="Knowledge Power home" onClick={onNavigate}>
        <span className="brand-symbol"><AutoStoriesOutlined fontSize="small" /></span>
        {open && <span className="brand-name">Knowledge Power</span>}
      </a>
      <div className="learner-controls">
        <Tooltip title={open ? '' : 'Select learner'} placement="right">
          <Button
            color="inherit"
            variant="outlined"
            className="learner-switcher"
            aria-label="Select learner"
            aria-haspopup="menu"
            aria-expanded={Boolean(menuAnchor)}
            aria-controls={menuAnchor ? 'learner-menu' : undefined}
            onClick={(event) => setMenuAnchor(event.currentTarget)}
          >
            <PersonOutlineRounded fontSize="small" />
            {open && <><span title={activeName}>{activeName}</span><ExpandMoreRounded fontSize="small" /></>}
          </Button>
        </Tooltip>
        {open && learnerError && <div className="learner-error" role="alert">{learnerError}</div>}
        <Menu
          id="learner-menu"
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
        >
          <MenuItem selected={selectedLearner === null} onClick={() => selectLearner(null)}>Guest learner</MenuItem>
          {learners.map((learner) => (
            <MenuItem
              key={learner.learner_id}
              selected={selectedLearner === learner.learner_id}
              onClick={() => selectLearner(learner.learner_id)}
            >
              <span className="learner-menu-name" title={learnerName(learner)}>{learnerName(learner)}</span>
              {learner.name && <span className="learner-detail">{'#' + learner.learner_id}</span>}
              {learner.learner_type === 'synthetic' && <span className="learner-detail">Synthetic</span>}
            </MenuItem>
          ))}
          <Divider />
          <MenuItem disabled={learnersLoading} onClick={() => openLearnerDialog({ type: 'add' })}>
            <ListItemIcon><AddRounded fontSize="small" /></ListItemIcon>
            Add learner
          </MenuItem>
          {activeLearner && (
            <MenuItem onClick={() => openLearnerDialog({ type: 'delete', learner: activeLearner })} sx={{ color: 'error.main' }}>
              <ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineRounded fontSize="small" /></ListItemIcon>
              Delete selected learner
            </MenuItem>
          )}
        </Menu>
        {dialog && (
          <Dialog
            open
            fullWidth
            maxWidth="xs"
            aria-labelledby="learner-dialog-title"
            aria-describedby={learnerToDelete ? 'learner-delete-description' : undefined}
            onClose={() => { if (!saving) setDialog(null) }}
          >
            <form onSubmit={saveLearner}>
              <DialogTitle id="learner-dialog-title">{learnerToDelete ? 'Delete learner?' : 'Add learner'}</DialogTitle>
              <DialogContent>
                {learnerToDelete ? (
                  <DialogContentText id="learner-delete-description" sx={{ overflowWrap: 'anywhere' }}>
                    Permanently delete <strong>{learnerName(learnerToDelete)}</strong>
                    {learnerToDelete.name && ' (ID ' + learnerToDelete.learner_id + ')'} and all their saved learning data?
                  </DialogContentText>
                ) : (
                  <TextField
                    autoFocus
                    required
                    fullWidth
                    margin="dense"
                    label="Learner name"
                    value={name}
                    disabled={saving}
                    onChange={(event) => setName(event.target.value)}
                  />
                )}
                {dialogError && <Alert severity="error" sx={{ mt: 2 }}>{dialogError}</Alert>}
              </DialogContent>
              <DialogActions>
                <Button autoFocus={Boolean(learnerToDelete)} disabled={saving} onClick={() => setDialog(null)}>Cancel</Button>
                <Button
                  type="submit"
                  variant="contained"
                  color={learnerToDelete ? 'error' : 'primary'}
                  disabled={saving || (!learnerToDelete && !name.trim())}
                >
                  {learnerToDelete ? (saving ? 'Deleting…' : 'Delete learner') : (saving ? 'Adding…' : 'Add')}
                </Button>
              </DialogActions>
            </form>
          </Dialog>
        )}
      </div>
      <List component="nav" aria-label="Workspace pages" className="sidebar-links" disablePadding>
        {pages.map(({ id, label, Icon }) => (
          <Tooltip key={id} title={open ? '' : label} placement="right">
            <ListItemButton
              component="a"
              href={`#/${id}`}
              aria-label={label}
              aria-current={activePage === id ? 'page' : undefined}
              className="sidebar-link"
              selected={activePage === id}
              onClick={onNavigate}
            >
              <ListItemIcon><Icon fontSize="small" /></ListItemIcon>
              {open && <ListItemText primary={label} />}
            </ListItemButton>
          </Tooltip>
        ))}
      </List>
    </aside>
  )
}
