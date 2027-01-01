import { format } from 'date-fns'
import {
  AlertCircle,
  Bell,
  ChevronRight,
  Download,
  KeyRound,
  LifeBuoy,
  LogOut,
  MonitorSmartphone,
  Moon,
  Pencil,
  Shapes,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  UserX,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { motion, useReducedMotion, type Variants } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Badge } from '@/atoms/badge'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Select } from '@/atoms/select'
import { Switch } from '@/atoms/switch'
import { CurrencySelect } from '@/molecules/CurrencySelect'
import { ChangePasswordSheet } from '@/organisms/account/ChangePasswordSheet'
import { DeleteAccountSheet } from '@/organisms/account/DeleteAccountSheet'
import { DevicesSheet } from '@/organisms/account/DevicesSheet'
import { BudgetSheet } from '@/organisms/budget/BudgetSheet'
import { ImportExpensesSheet } from '@/organisms/expenses/ImportExpensesSheet'
import { parseExpenseCsv, type ImportRow } from '@/shared/lib/csvImport'
import { expensesToCsv, downloadFile } from '@/pages/profile/lib/csv'
import { monthKey, monthLabel } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { apiErrorMessage, isApiEnabled } from '@/shared/services/api/client'
import { authApi, exportApi, meApi } from '@/shared/services/api/endpoints'
import {
  getPendingCount,
  retryParkedOp,
  scheduleSync,
  syncWithServer,
  waitForSyncToSettle,
} from '@/shared/services/sync/outbox'
import { hasActivePushSubscription, pausePush, subscribeToPush, unsubscribeFromPush } from '@/pages/profile/services/subscribe'
import { displayName, useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore, type ExpenseInput } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import type { NotificationPrefs, OutboxOp, Theme } from '@/types'

const ENTITY_LABELS: Record<OutboxOp['entity'], string> = {
  expense: 'expense',
  category: 'category',
  budget: 'budget',
  recurringRule: 'recurring rule',
}

const OP_LABELS: Record<OutboxOp['op'], string> = {
  create: 'New',
  update: 'Edited',
  delete: 'Deleted',
}

const ROW = 'flex min-h-14 w-full items-center gap-3 border-b border-border py-2.5 last:border-b-0'

function expenseCount(n: number) {
  return `${n} expense${n === 1 ? '' : 's'}`
}

const STAGGER: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
}
const RISE: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', bounce: 0, duration: 0.4 },
  },
}
const FADE: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2 } },
}

function Row({
  icon: Icon,
  label,
  detail,
  onClick,
  href,
  right,
  danger,
}: {
  icon: LucideIcon
  label: string
  detail?: string
  onClick?: () => void
  /** A page outside the app, such as the privacy policy. */
  href?: string
  right?: ReactNode
  danger?: boolean
}) {
  const content = (
    <>
      <Icon className={`size-5 shrink-0 ${danger ? 'text-destructive' : 'text-muted-foreground'}`} />
      <span className="min-w-0 flex-1 text-left">
        <span className={`block text-[15px] font-medium ${danger ? 'text-destructive' : ''}`}>{label}</span>
        {detail && <span className="tnum block truncate text-[12px] text-muted-foreground">{detail}</span>}
      </span>
      {right ?? (!danger && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />)}
    </>
  )
  if (href)
    return (
      <a href={href} className={`${ROW} transition-opacity active:opacity-60`}>
        {content}
      </a>
    )
  return onClick ? (
    <button onClick={onClick} className={`${ROW} transition-opacity active:opacity-60`}>
      {content}
    </button>
  ) : (
    <div className={ROW}>{content}</div>
  )
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.section aria-label={title} variants={reduceMotion ? FADE : RISE}>
      {title && <h2 className="eyebrow mb-1">{title}</h2>}
      <div className="border-t border-border">{children}</div>
    </motion.section>
  )
}

const NOTIFICATION_ROWS: {
  key: Exclude<keyof NotificationPrefs, 'pushSubscription'>
  label: string
  detail: string
}[] = [
  {
    key: 'morningDigest',
    label: 'Morning safe-spend message',
    detail: "Today's allowance, every morning",
  },
  {
    key: 'dailyReminder',
    label: 'Daily logging reminder',
    detail: 'If nothing is logged by evening',
  },
  { key: 'threshold80', label: '80% budget alert', detail: 'Early heads-up' },
  {
    key: 'threshold90',
    label: '90% budget alert',
    detail: 'Time to slow down',
  },
  {
    key: 'threshold100',
    label: '100% budget alert',
    detail: 'Budget fully used',
  },
]

export default function ProfilePage() {
  const auth = useAuthStore()
  const name = displayName(auth)
  const currency = useSettingsStore((s) => s.currency)
  const theme = useSettingsStore((s) => s.theme)
  const notifications = useSettingsStore((s) => s.notifications)
  const { setCurrency, setTheme, setNotifications } = useSettingsStore.getState()
  const budget = useDataStore((s) => s.budgets[monthKey(new Date())])
  const expenses = useDataStore((s) => s.expenses)
  const categories = useDataStore((s) => s.categories)
  const outbox = useDataStore((s) => s.outbox)
  const parkedOps = outbox.filter((o) => o.status === 'parked')

  const [budgetOpen, setBudgetOpen] = useState(false)
  const [accountSheet, setAccountSheet] = useState<'password' | 'devices' | 'delete' | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(name)
  const [nameError, setNameError] = useState('')
  const [importState, setImportState] = useState<{
    fileName: string
    rows: ImportRow[]
  } | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [pushActive, setPushActive] = useState(false)

  useEffect(() => {
    if (auth.mode !== 'authenticated') {
      setPushActive(false)
      return
    }
    let cancelled = false
    hasActivePushSubscription().then((active) => {
      if (!cancelled) setPushActive(active)
    })
    return () => {
      cancelled = true
    }
  }, [auth.mode])

  const onFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const { rows, headerError } = parseExpenseCsv(await file.text(), categories, currency)
    if (headerError) toast(headerError, 'error')
    else if (rows.length === 0) toast('No rows found', 'error')
    else {
      setImportState({ fileName: file.name, rows })
      setImportOpen(true)
    }
  }

  const onImport = (inputs: ExpenseInput[]) => {
    const total = importState?.rows.length ?? inputs.length
    const n = useDataStore.getState().addExpenses(inputs).length
    const skipped = total - n
    setImportState(null)
    toast(`Imported ${expenseCount(n)}${skipped ? `, skipped ${skipped}` : ''}`, 'success')
    setImportOpen(false)
  }

  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const exportCsv = () => {
    if (expenses.length === 0) {
      toast('Nothing to export yet', 'default')
      return
    }
    const sorted = expenses.slice().sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    downloadFile(expensesToCsv(sorted, categories, currency), `safespend-${format(new Date(), 'yyyy-MM-dd')}.csv`)
    toast(`Exported ${expenseCount(expenses.length)}`, 'success')
  }

  const exportRemote = async (fileFormat: 'xlsx' | 'pdf') => {
    try {
      const blob = await exportApi.download(fileFormat)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `safespend-${format(new Date(), 'yyyy-MM-dd')}.${fileFormat}`
      a.click()
      URL.revokeObjectURL(url)
      toast(`Exported as ${fileFormat.toUpperCase()}`, 'success')
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    }
  }

  const onNotificationsToggle = async (enabled: boolean) => {
    if (auth.mode !== 'authenticated') return
    if (enabled) {
      const result = await subscribeToPush()
      if (result.ok) {
        setNotifications({ enabled: true })
        setPushActive(true)
      } else {
        const message = {
          unsupported: "This browser doesn't support push notifications",
          denied: 'Allow notifications in your browser to get budget alerts',
          'server-error': "Couldn't set up notifications — try again in a bit",
          'local-only': "Saved on this device but couldn't sync to your account — try again",
        }[result.reason]
        toast(message, 'default')
      }
    } else {
      const result = await unsubscribeFromPush()
      setNotifications({ enabled: false })
      setPushActive(false)
      if (!result.ok) toast("Turned off here, but couldn't sync that to your account", 'default')
    }
  }

  const onNotificationPrefToggle = async (key: Exclude<keyof NotificationPrefs, 'pushSubscription'>, value: boolean) => {
    const prev = notifications[key]
    setNotifications({ [key]: value })
    if (!isApiEnabled || auth.mode !== 'authenticated') return
    try {
      await meApi.updateNotifications(useSettingsStore.getState().notifications)
    } catch (err) {
      setNotifications({ [key]: prev })
      toast(apiErrorMessage(err), 'error')
    }
  }

  const sendTestNotification = async () => {
    try {
      await meApi.sendTestNotification()
      toast('Test notification sent — check your device', 'success')
    } catch {
      toast('Could not send test notification', 'error')
    }
  }

  // Logging out leaves the ledger on the device (still bound to this account),
  // so the only thing at risk is undrained work — push it while we still can.
  const logOut = async () => {
    if (isApiEnabled && navigator.onLine && getPendingCount() > 0) {
      await syncWithServer()
    }
    // A sync triggered elsewhere (e.g. a debounced auto-sync) can still be in
    // flight here — clearing the store out from under it would let its
    // response land under the account we're about to sign out of.
    await waitForSyncToSettle()
    // Budget alerts must not go on for whoever uses this device next.
    if (isApiEnabled) {
      await Promise.race([pausePush(auth.user?.id), new Promise((done) => setTimeout(done, 2000))])
    }
    void authApi.logout()
    auth.logout()
    navigate('/welcome', { replace: true })
  }

  const saveName = () => {
    const trimmed = nameDraft.trim()
    if (!trimmed) {
      setNameError("Name can't be empty")
      return
    }
    auth.setGuestName(trimmed)
    setNameError('')
    setEditingName(false)
  }

  return (
    <motion.div className="space-y-8" variants={STAGGER} initial="hidden" animate="show">
      <h1 className="sr-only">Profile</h1>
      <motion.header variants={reduceMotion ? FADE : RISE} className="flex items-center gap-4 pt-2">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-[18px] font-semibold tracking-[-0.01em] text-foreground">
          {initials || '?'}
        </span>
        <div className="min-w-0 flex-1">
          {editingName ? (
            <div>
              <div className="flex gap-2">
                <Input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value)
                    if (nameError) setNameError('')
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && saveName()}
                  aria-label="Your name"
                  aria-invalid={Boolean(nameError)}
                  className="h-11"
                />
                <Button onClick={saveName}>Save</Button>
              </div>
              {nameError && <p className="mt-1 text-[12px] text-destructive">{nameError}</p>}
            </div>
          ) : (
            <button
              className="flex min-h-11 max-w-full items-center gap-2 text-left text-[24px] leading-tight font-semibold tracking-[-0.02em]"
              onClick={() => {
                if (auth.mode !== 'guest') return
                setNameDraft(name)
                setNameError('')
                setEditingName(true)
              }}
            >
              <span className="truncate">{name}</span>
              {auth.mode === 'guest' && <Pencil className="size-3.5 shrink-0 text-muted-foreground" />}
            </button>
          )}
          <p className="truncate text-[13px] text-muted-foreground">
            {auth.mode === 'authenticated' ? auth.user?.email : 'Guest — data lives on this device'}
          </p>
        </div>
        {auth.mode === 'guest' && <Badge variant="muted">Guest</Badge>}
      </motion.header>

      <Group title="Budget">
        <Row
          icon={Wallet}
          label={`Budget for ${monthLabel(monthKey(new Date()))}`}
          detail={budget ? formatMoney(budget.amount, currency) : 'Not set'}
          onClick={() => setBudgetOpen(true)}
        />
        <Row icon={Shapes} label="Categories" detail="Add, edit or recolor" onClick={() => navigate('/categories')} />
      </Group>

      <Group title="Preferences">
        <Row
          icon={Wallet}
          label="Currency"
          detail="Switching won't convert amounts already recorded"
          right={
            <CurrencySelect
              value={currency}
              onChange={(code) => {
                setCurrency(code)
                scheduleSync()
              }}
              className="h-11 w-40 bg-transparent"
            />
          }
        />
        <Row
          icon={Moon}
          label="Theme"
          right={
            <Select
              value={theme}
              onChange={(e) => setTheme(e.target.value as Theme)}
              aria-label="Theme"
              className="h-11 w-40 bg-transparent"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          }
        />
      </Group>

      <Group title="Notifications">
        {auth.mode === 'guest' ? (
          <Row
            icon={Bell}
            label="Enable notifications"
            detail="Create an account for reminders"
            onClick={() => navigate('/register')}
          />
        ) : (
          <Row
            icon={Bell}
            label="Enable notifications"
            detail="Master switch for all alerts"
            right={
              <Switch
                checked={pushActive}
                onCheckedChange={(v) => {
                  void onNotificationsToggle(v)
                }}
                aria-label="Enable notifications"
              />
            }
          />
        )}
        {pushActive &&
          NOTIFICATION_ROWS.map((r) => (
            <Row
              key={r.key}
              icon={Bell}
              label={r.label}
              detail={r.detail}
              right={
                <Switch
                  checked={notifications[r.key]}
                  onCheckedChange={(v) => void onNotificationPrefToggle(r.key, v)}
                  aria-label={r.label}
                />
              }
            />
          ))}
        {pushActive && isApiEnabled && (
          <Row
            icon={Bell}
            label="Send test notification"
            detail="Confirms your device is receiving push"
            onClick={() => void sendTestNotification()}
          />
        )}
      </Group>

      <Group title="Data">
        <Row
          icon={Download}
          label="Export as CSV"
          detail={`${expenseCount(expenses.length)} — opens in Excel/Sheets`}
          onClick={exportCsv}
        />
        <Row
          icon={Upload}
          label="Import from CSV"
          detail="date, amount, title (+ category, note, paymentMethod)"
          onClick={() => fileRef.current?.click()}
        />
        {isApiEnabled && auth.mode === 'authenticated' && (
          <>
            <Row
              icon={Download}
              label="Export as Excel"
              detail="Download .xlsx from your account"
              onClick={() => void exportRemote('xlsx')}
            />
            <Row
              icon={Download}
              label="Export as PDF"
              detail="Printable expense report"
              onClick={() => void exportRemote('pdf')}
            />
          </>
        )}
      </Group>

      {parkedOps.length > 0 && (
        <Group title="Sync issues">
          {parkedOps.map((o) => (
            <div key={o.opId} className={ROW}>
              <AlertCircle className="size-5 shrink-0 text-warning" />
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[15px] font-medium">
                  {OP_LABELS[o.op]} {ENTITY_LABELS[o.entity]}
                </span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {o.error ?? "The server wouldn't accept this change"}
                </span>
              </span>
              <span className="flex shrink-0 gap-2">
                <Button variant="secondary" className="px-3.5 text-[13px]" onClick={() => retryParkedOp(o.opId)}>
                  Retry
                </Button>
                <Button
                  variant="ghost"
                  className="px-3.5 text-[13px]"
                  onClick={() => useDataStore.getState().dismissParked(o.opId)}
                >
                  Dismiss
                </Button>
              </span>
            </div>
          ))}
        </Group>
      )}

      <Group title="Account">
        {auth.mode === 'guest' ? (
          <>
            <Row
              icon={UserPlus}
              label="Create an account"
              detail="Back up and sync your data across devices"
              onClick={() => navigate('/register')}
            />
            <Row icon={LogOut} label="Log in" detail="Already have an account?" onClick={() => navigate('/login')} />
          </>
        ) : (
          <>
            <Row icon={KeyRound} label="Change password" onClick={() => setAccountSheet('password')} />
            <Row
              icon={MonitorSmartphone}
              label="Devices and connected apps"
              detail="See where you're signed in, and sign out"
              onClick={() => setAccountSheet('devices')}
            />
          </>
        )}
      </Group>

      <Group title="More">
        <Row icon={Sparkles} label="Use with Claude" detail="Add expenses by telling Claude" href="/connect.html" />
        <Row icon={LifeBuoy} label="Support" href="/support.html" />
        <Row icon={ShieldCheck} label="Privacy policy" href="/privacy.html" />
      </Group>

      <Group>
        {auth.mode !== 'guest' && <Row icon={LogOut} label="Log out" danger onClick={() => void logOut()} />}
        <Row
          icon={Trash2}
          label={auth.mode === 'authenticated' ? 'Clear this device' : 'Reset all data'}
          detail={
            auth.mode === 'authenticated'
              ? "Clears SafeSpend's data on this device only — it comes back from your account on next sync"
              : 'Deletes every expense, category and budget on this device'
          }
          danger
          onClick={() => setResetOpen(true)}
        />
        {auth.mode === 'authenticated' && isApiEnabled && (
          <Row
            icon={UserX}
            label="Delete account"
            detail="Removes your account and data everywhere"
            danger
            onClick={() => setAccountSheet('delete')}
          />
        )}
      </Group>

      <p className="tnum pb-2 text-center text-[11px] tracking-[0.01em] text-muted-foreground">
        SafeSpend · offline-first PWA · v0.1.0
      </p>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label="CSV file"
        onChange={(e) => void onFileChosen(e)}
      />
      <ChangePasswordSheet open={accountSheet === 'password'} onOpenChange={(o) => setAccountSheet(o ? 'password' : null)} />
      <DevicesSheet open={accountSheet === 'devices'} onOpenChange={(o) => setAccountSheet(o ? 'devices' : null)} />
      <DeleteAccountSheet open={accountSheet === 'delete'} onOpenChange={(o) => setAccountSheet(o ? 'delete' : null)} />
      <BudgetSheet open={budgetOpen} onOpenChange={setBudgetOpen} />
      <ImportExpensesSheet
        open={importOpen}
        onOpenChange={setImportOpen}
        fileName={importState?.fileName ?? ''}
        rows={importState?.rows ?? []}
        currency={currency}
        onImport={onImport}
      />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={(o) => {
          setResetOpen(o)
          if (!o) setResetConfirmText('')
        }}
        title={auth.mode === 'authenticated' ? 'Clear this device?' : 'Reset all data?'}
        description={
          <>
            {auth.mode === 'authenticated' ? (
              <>
                This clears SafeSpend's data on this device only. It will come back from your account on next sync.
              </>
            ) : (
              <>Every expense, custom category and budget on this device will be permanently deleted. This can't be undone.</>
            )}{' '}
            Type <span className="font-semibold text-foreground">DELETE</span> to confirm.
            <Input
              autoFocus
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              aria-label="Type DELETE to confirm"
              className="mt-3 h-11"
            />
          </>
        }
        confirmLabel={auth.mode === 'authenticated' ? 'Clear this device' : 'Reset everything'}
        confirmDisabled={resetConfirmText !== 'DELETE'}
        onConfirm={() => {
          const isAccount = auth.mode === 'authenticated'
          useDataStore.getState().resetAll()
          useSettingsStore.getState().forgetAccount()
          setResetConfirmText('')
          if (isAccount) {
            toast('Cleared this device — your data will come back from your account', 'success')
            navigate('/', { replace: true })
            if (isApiEnabled) scheduleSync()
          } else {
            toast('All data cleared', 'success')
            navigate('/setup', { replace: true })
          }
        }}
      />
    </motion.div>
  )
}
