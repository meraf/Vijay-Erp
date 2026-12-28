# User guide

For the people who use the system every day. Installation and server care are in the `DEPLOY_*` and `BACKUPS.md` documents.

## Everyone

### Signing in and finding things
- Sign in with your own username. A temporary password must be changed at the first sign-in. Never share an account.
- Choose your language (English, हिन्दी, አማርኛ, Afaan Oromoo) in the top bar. It is remembered.
- The menu shows only what your role allows. On a phone, use the bottom bar or **More**.
- **Search** (magnifier, or Ctrl/⌘+K) opens pages, records and actions.
- **?** in the top bar explains the screen you are on and has a search box. **Help** in the menu has all guides for your work and can show the first-login tour again.
- The theme button (light, dark, device) is in the top bar, or in your account menu on a phone.

### Is my work saved?
| Label | Meaning | What to do |
|---|---|---|
| Saved on device | Kept on this device, not sent yet | Do not clear the browser; it is sent when the connection returns |
| Saved on plant server | The plant has the record | Nothing |
| Synced to head office | Head office has it too | Nothing |
| Needs attention | The server refused it or it could not be sent | Open the outbox, read the reason, retry or discard |
| Pending number | No document number yet | The server gives the number when the record arrives |

Without network, keep working in forms: they are saved on the device and sent in order later. Sign in while online first. Some pages and reports need the server. Do not sign out while items are waiting.

### Printing
Where a print window offers copies, **1 copy** is the driver or customer copy; **2 copies** adds the office file copy. A document printed again is marked as a reprint. On a phone with an empty preview, use **Open in new tab**.

### Notifications
The bell lists alerts for you and your roles. **Notification preferences** (in the bell, the notifications page or your account menu) lets you:
- switch alert types off (they then leave your bell and list; others still receive them),
- show desktop pop-ups while the app is open (each browser must also allow it),
- set quiet hours, in plant time, when no pop-ups appear.

**Use plant defaults** removes your own choices. An administrator sets the defaults in Settings › Notifications.

### Keyboard
| Keys | Does |
|---|---|
| Ctrl/⌘ + K | Search |
| ? | List of shortcuts |
| H | Help for this screen |
| G then H / N / R | Home / Notifications / Reports |
| F2, Ctrl+Enter | Gate console: capture, confirm the reading |

Single letters do nothing while you type or a window is open, and can be switched off in the shortcut list.

## Administrator (starts at Dashboard)
1. Set up the company profile, numbering, units, items, suppliers and customers (the setup assistant lists what is missing).
2. Create one account per person with the smallest role that fits; deactivate people who leave.
3. Each week: check **System health**, confirm a recent backup, and look at head-office sync for waiting records or conflicts.

## Manager (starts at Dashboard)
1. Read the dashboard; download the management summary when needed.
2. Handle approvals (attendance, quality, payroll where you are permitted).
3. Use **Reports** for daily and monthly figures, and the audit trail to see who did what.

## Supervisor (starts at Dashboard)
1. Watch trucks on site, stock alerts and production.
2. Approve attendance for your shift. You cannot approve an entry you typed yourself.
3. Cancel or override weighbridge visits only with a true reason; it is recorded.

## Store keeper (starts at Stock)
1. **Receive goods** and **Dispatch**: check item, unit, quantity and party before saving. A booked movement is reversed, not edited.
2. **Stock counts**: count what is physically there, then submit.
3. Check stock alerts every day.

## Gate operator (starts at the Gate console)
1. Choose this workstation once. Check that the camera pictures are live.
2. Choose buying or selling, the party and the material.
3. **Capture** at arrival. Compare each reading with its photo; confirm or correct it.
4. After loading or unloading, capture the departure. Choose the vehicle if the plate is not matched.
5. Check weights and warnings, **Close visit**, print 1 or 2 copies.

**Full screen:** use the button at the top of the gate screens. An administrator can make the first tap enter it (Settings, Weighbridge).

**Camera lost:** check cable and power, then **Reconnect** on the Cameras screen. You may continue without that picture by giving the reason. A typed weight also needs a reason.

## Production (starts at Batches)
Create the batch, issue material, record output and bundles, print labels. Correct a mistake with **Reverse** and a reason.

## Quality technician (starts at Inspections)
Open a batch waiting for inspection, enter the measured values and sample references, submit.

## Quality manager (starts at Approvals)
Compare results with limits; approve, reject, send for rework or release with deviation. Issue and, if necessary, revoke certificates. Customers verify a certificate by its QR code.

## HR and payroll (starts at Attendance)
1. Keep employees, shifts, weekly offs and holidays up to date.
2. Add missing punches with a reason; another person approves them. Link unmatched terminal numbers.
3. Keep pay rules and pay profiles current. Record advances.
4. Create the pay period, check attendance, calculate, review the change since the previous run, approve, lock, then print payslips and export the register and bank file.

## Auditor (starts at Audit trail)
Read records and reports, export them, and verify the audit chain. No changes are possible.
