import { analytics } from '/analytics.mjs'
import { stages } from '/automation.mjs'
import { balance } from '/payments.mjs'
import {
  money,
  due,
  schedules,
  preview,
  reminderBatch,
  reminderText,
  purchaseProfile,
  shipmentOptions,
  qualifies,
  day,
  orderName,
  priced,
  sachetCount,
  sachetRate,
} from '/core.mjs'
const root = document.querySelector('#app'),
  dialog = document.querySelector('dialog')
let s,
  id,
  page = 'Dashboard',
  period = 30,
  search = '',
  busy = false
const paths = [
  'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  'M21 11a9 9 0 1 1-17 4L3 21l6-2 M8 10h8 M8 14h5',
  'M15 21v-2a6 5 0 0 0-12 0v2 M9 4a4 4 0 1 1-.1 0 M16 5q6 3 0 7 M18 15q4 0 4 6',
  'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 5l9 5',
  'M4 7h16l1 14H3z M8 10V6a4 4 0 0 1 8 0v4',
  'M11 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z M19 2v5 M16.5 4.5h5',
  'M14 2L4 14h7l-1 8 10-12h-7z',
  'M3 6h18M3 18h18M7 3v6M17 15v6',
  'M4 7h16l-4-4 M20 17H4l4 4 M20 7v4 M4 17v-4',
  'M12 5v14 M5 12h14',
  'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4',
]
const pages = [
  'Dashboard',
  'Inbox',
  'Customers',
  'Products',
  'Orders',
  'AI Agent',
  'Automations',
  'Settings',
  'Response times',
  'Evaluation',
  'Rehearsal',
]
const icon = (i) =>
  '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' +
  paths[i] +
  '"/></svg>'
const h = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const btn = (label, cmd, cl = '') =>
  '<button type="button" class="' +
  cl +
  '" data-do="' +
  cmd +
  '">' +
  label +
  '</button>'
const date = (t) =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const pill = (x, color = '') =>
  '<span class="pill ' + color + '">' + h(x) + '</span>'
const avatar = (c) =>
  '<span class="avatar">' +
  h(
    c.name
      .split(' ')
      .map((x) => x[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  ) +
  '</span>'
const person = (c) =>
  '<div class="row">' + avatar(c) + '<b>' + h(c.name) + '</b></div>'
const client = (i) => s.customers.find((c) => c.id === i)
const table = (heads, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  heads.map((x) => '<th>' + x + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows
    .map(
      (row) => '<tr>' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>',
    )
    .join('') +
  '</tbody></table>' +
  (rows.length ? '' : '<p>No records yet.</p>') +
  '</div>'
const field = (label, name, value = '', type = 'text') =>
  '<label>' +
  label +
  '<input required name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  h(value) +
  '"></label>'
function modal(title, body, action) {
  dialog.innerHTML =
    '<h2>' +
    title +
    '</h2><form data-action="' +
    action +
    '">' +
    body +
    '<div class="row">' +
    btn('Cancel', 'close') +
    '<button class="primary push">Continue</button></div></form>'
  dialog.showModal()
}
async function api(path, b = {}) {
  const r = await fetch('/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(b),
  })
  const data = await r.json()
  if (r.status === 401) {
    s = null
    dialog.close()
    root.innerHTML =
      '<article class="center"><h2>Bloom · Sign in</h2><form data-action="login">' +
      '<label>Username<input name="username" autocomplete="username" placeholder="admin"></label>' +
      (path === 'login' ? '<p>Check your username and password.</p>' : '') +
      field('Password', 'password', '', 'password') +
      '<button>Sign in</button></form></article>'
    return null
  }
  if (!r.ok) throw Error(data.error || 'Request denied')
  return data
}
const action = (b) => api('action', { id, ...b })
const colors = ['#7454ef', '#39bda1', '#ffb648']
const dot = (i) => '<i class="dot" style="background:' + colors[i] + '"></i>'
let segment = 'All customers'
function matchesSegment(c) {
  const p = purchaseProfile(s, c)
  return (
    segment === 'All customers' ||
    segment === p.segment ||
    (segment === 'Inactive' && p.inactive) ||
    schedules(s, c).some((row) => segment === stage(c, row))
  )
}
function customerFilters() {
  return (
    '<div class="row"><label>Customer group<select id="segment">' +
    [
      'All customers',
      'New lead',
      'First-time buyer',
      'Repeat buyer',
      'Due soon',
      'Overdue',
      'Inactive',
    ]
      .map(
        (x) =>
          '<option ' +
          (x === segment ? 'selected' : '') +
          '>' +
          x +
          '</option>',
      )
      .join('') +
    '</select></label>' +
    (s.user.role === 'admin'
      ? '<form class="row push" data-action="inactivity"><label>Inactive after (days)<input type="number" name="days" min="1" max="3650" required value="' +
        (s.inactiveDays ?? 90) +
        '"></label><button>Save</button></form>'
      : '') +
    '</div>'
  )
}
function profile(c) {
  const p = purchaseProfile(s, c)
  const stamp = (t) => h(new Date(t).toLocaleString())
  const events = [
    ...(c.consentHistory || []).map((x) => ({
      at: x.at,
      text: x.source + (x.enabled ? ' enabled' : ' disabled') + ' reminders',
    })),
    ...c.chat
      .filter((m) => m.reminder)
      .map((m) => ({ at: m.at, text: m.status + ' · ' + m.text })),
  ].sort((a, b) => b.at - a.at)
  return (
    '<div class="row"><h2>' +
    h(c.name) +
    '</h2>' +
    btn('Close', 'close', 'push') +
    '</div>' +
    pill(p.segment) +
    (p.inactive ? pill('Inactive') : '') +
    '<p>' +
    money(p.total) +
    ' lifetime · ' +
    p.count +
    ' paid orders · ' +
    money(p.average) +
    ' average order</p><p>Average time between purchases · ' +
    (p.interval === null ? '—' : p.interval.toFixed(1) + ' days') +
    '</p><p>Top products · ' +
    (p.frequent
      .map(([i, n]) => h(s.products[i].name) + ' (' + n + ')')
      .join(', ') || '—') +
    '</p><hr><h3>Replenishment</h3>' +
    (schedules(s, c)
      .filter((x) => x.date)
      .map(
        ({ o, date, contact }) =>
          '<h4>' +
          h(orderName(o)) +
          '</h4><p>Estimated depletion · ' +
          stamp(date) +
          '<br>Reminder · ' +
          stamp(contact) +
          ' (' +
          h(o.remindSource || 'Automatic') +
          ')' +
          (o.sent.includes(1) ? ' · Attempted' : '') +
          '</p>' +
          '<form data-action="schedule"><input type="hidden" name="order" value="' +
          h(o.id) +
          '"><label>Reminder time (local)<input name="time" type="datetime-local" required></label><label>Requested by<select name="source"><option>Staff</option><option>Customer request</option></select></label><button>Set reminder</button></form>' +
          (o.remindAt
            ? btn('Restore automatic date', 'resetDate:' + o.id, 'link')
            : ''),
      )
      .join('') || '<p>No active schedules</p>') +
    '<hr><h3>Active checkouts</h3>' +
    (p.links
      .map(
        (o) =>
          '<p><a target="_blank" rel="noopener" href="' +
          h(o.url) +
          '">' +
          h(orderName(o)) +
          ' · ' +
          money(o.total) +
          '</a></p>',
      )
      .join('') || 'None') +
    '<hr><h3>Reminders ' +
    (c.consent ? 'enabled' : 'disabled') +
    '</h3>' +
    (events
      .map((e) => '<p>' + stamp(e.at) + ' · ' + h(e.text) + '</p>')
      .join('') || 'No recorded activity')
  )
}
function stage(c, row = due(s, c)) {
  const { date: d, o, contact } = row
  return !o
    ? 'Lead'
    : !o.paid
      ? 'Pending'
      : !d
        ? 'Awaiting shipment'
        : d < Date.now()
          ? 'Overdue'
          : contact <= Date.now()
            ? 'Due soon'
            : 'Active'
}
function customers(list) {
  return table(
    ['Customer', 'Product', 'Reorder date', 'Status', 'Agent mode', ''],
    list.map((c) => {
      const rows = schedules(s, c)
      const row =
        (page === 'Customers' && rows.find((x) => stage(c, x) === segment)) ||
        rows[0] ||
        {}
      const { date: d, o } = row
      return [
        person(c) +
          btn(purchaseProfile(s, c).segment, 'profile:' + c.id, 'link'),
        o ? h(orderName(o)) : '—',
        d ? date(d) : '—',
        pill(stage(c, row), stage(c, row) === 'Active' ? 'green' : ''),
        h(c.mode),
        btn('Open chat →', 'chat:' + c.id, 'link'),
      ]
    }),
  )
}
let reportOpen = false
const percent = (n) => (n === null ? '—' : (100 * n).toFixed(1) + '%')
const amount = (n) => (n === null ? '—' : money(Math.round(n)))
const conversion = (n, d) => (d ? percent(n / d) + ' · ' + n + ' / ' + d : '—')
function buyerStages(f, days) {
  return (
    '<article class="stack"><h2>Buyer funnel · ' +
    days +
    ' days</h2><p>Distinct buyers with checkout links created in this period. Paid and delivered stages exclude cancelled and fully refunded orders. Repeats can happen without reminders.</p>' +
    table(
      ['Stage', 'Buyers', 'Did not progress'],
      [
        ['Checkout', f.links, f.links - f.paid],
        ['Paid', f.paid, f.paid - f.delivered],
        ['Delivered', f.delivered, f.delivered - f.repeat],
        ['Received a reminder after delivery', f.reminded, '—'],
        ['Paid again after delivery', f.repeat, '—'],
      ],
    ) +
    '<p>First repeat per buyer · ' +
    f.attributed +
    ' within seven days of a matching reminder · ' +
    f.inbound +
    ' without attribution, including inbound orders.</p>' +
    (f.holds.length
      ? table(
          ['Reminder held', 'Distinct buyers'],
          f.holds.map(([reason, n]) => [h(reason), n]),
        )
      : '') +
    '</article>'
  )
}
function pilotReport() {
  const r = analytics(s, period),
    p = s.pilot
  const rows = [['All buyers', r.overall]]
  if (p) rows.push(['Treatment', r.treatment], ['Control', r.control])
  const rate = r.overall.rate
  const stats = [
    ['Net repeat revenue', money(r.repeatRevenue)],
    ['Average order value', amount(r.average)],
    [
      'Average reorder interval',
      r.averageDays === null ? '—' : r.averageDays.toFixed(1) + ' days',
    ],
    ['Checkout conversion', conversion(r.completed, r.checkouts)],
    ['7-day reminder conversion', conversion(r.converted, r.attempts)],
    ['Opt-outs after reminders', conversion(r.optOuts, r.recipients)],
    ['Customers with complaints', r.complaints],
    ['Unanswered handoffs now', r.unanswered],
  ]
  return (
    '<article class="stack"><div class="row"><h2>First to second purchase</h2>' +
    pill(r.days + '-day window', 'purple') +
    '</div><div class="pilot-kpis">' +
    [
      ['All mature buyers', percent(rate)],
      [
        'Treatment minus control',
        r.lift === null ? '—' : (100 * r.lift).toFixed(1) + ' pp',
      ],
      ['Extra repeat revenue per buyer', amount(r.incremental)],
    ]
      .map(
        ([label, value]) =>
          '<div><small>' +
          label +
          '</small><strong>' +
          value +
          '</strong></div>',
      )
      .join('') +
    '</div><p>Only buyers with a complete window count toward conversion. Figures below cover all first purchases, independent of the period selector.</p>' +
    table(
      [
        'Group',
        'Enrolled',
        'Waiting',
        'Excluded',
        'Mature',
        'Repeat buyers',
        'Conversion',
        'Repeat revenue',
        'Per buyer',
      ],
      rows.map(([label, x]) => [
        label,
        x.enrolled,
        x.waiting,
        x.excluded,
        x.mature,
        x.repeat,
        percent(x.rate),
        money(x.revenue),
        amount(x.perBuyer),
      ]),
    ) +
    '<p>Cancelled and fully refunded orders are excluded. Buyers whose original pilot purchase no longer qualifies stay assigned and are excluded from the comparison. A dash means there is no eligible denominator. Differences are descriptive.</p></article>' +
    buyerStages(r.funnel, period) +
    '<article class="stack"><div class="row"><h2>Reminder experiment</h2>' +
    pill(
      !p ? 'Not started' : p.closed ? 'Enrollment closed' : 'Enrolling',
      p && !p.closed ? 'green' : '',
    ) +
    '</div>' +
    (p
      ? '<p>Started ' +
        h(new Date(p.started).toLocaleString()) +
        ' · ' +
        p.treatment +
        '% treatment · ' +
        (100 - p.treatment) +
        '% control · ' +
        r.days +
        ' days</p>' +
        table(
          ['Mature group', 'Opt-outs', 'Complaints', 'Still unanswered'],
          rows
            .slice(1)
            .map(([label, x]) => [
              label,
              conversion(x.optOuts, x.mature),
              conversion(x.complaints, x.mature),
              x.unanswered,
            ]),
        ) +
        (p.closed
          ? '<p>Enrollment ended ' +
            h(new Date(p.closed).toLocaleString()) +
            '. Existing control buyers remain protected through the end of their window.</p>'
          : btn('Close enrollment', 'closePilot'))
      : '<p>Enroll consenting customers at their first verified purchase. Treatment follows enabled automations. Control receives inbound service only. Starting locks the allocation and window for this pilot. It leaves delivery settings unchanged.</p><form data-action="startPilot" class="row">' +
        field('Window in days (1–365)', 'windowDays', 60, 'number') +
        field('Treatment share (1–99%)', 'treatment', 80, 'number') +
        '<button class="primary">Start pilot</button></form>') +
    '<p>' +
    (!s.globalAutopilot ? 'Global Autopilot is paused. ' : '') +
    (!s.demo && !s.outreach.allowed ? 'Live outreach is disabled. ' : '') +
    (!s.enabled.some(Boolean) ? 'No follow-up stages enabled. ' : '') +
    '</p></article>' +
    '<article class="stack"><h2>Sales and service · last ' +
    period +
    ' days</h2><div class="pilot-kpis">' +
    stats
      .map(
        ([label, value]) =>
          '<div><small>' +
          label +
          '</small><strong>' +
          value +
          '</strong></div>',
      )
      .join('') +
    '</div><p>Checkout conversion uses links created during the period. Reminder conversion uses tracked messages whose seven-day observation window ended in this period. Each purchase credits only the latest matching reminder. Opt-outs use distinct recipients. Staff flag complaints on incoming messages in Inbox.</p></article>'
  )
}
function operationSummary(history) {
  const since = Date.now() - 7 * day
  const holds = s.suppressions || []
  const recent = history.filter((x) => x.at >= since)
  const late = s.customers
    .filter((c) => c.waiting?.assigned <= Date.now() - 1800000)
    .sort((a, b) => a.waiting.assigned - b.waiting.assigned)
  const pendingOrders = s.orders.filter((o) => !o.paid && !o.cancelled)
  const now = Date.now()
  const stats = [
    [
      'Submitted or simulated',
      recent.filter((x) => ['Submitted', 'Simulated'].includes(x.status))
        .length,
    ],
    ['Failed', recent.filter((x) => x.status === 'Failed').length],
    ['Unconfirmed', recent.filter((x) => x.status === 'Unconfirmed').length],
    ['Suppression events', holds.filter((x) => x.at >= since).length],
    ['Pending payments now', pendingOrders.length],
    ['Handoffs over 30 min', late.length],
  ]
  return (
    '<article class="stack"><h2>Operations · last 7 days</h2><div class="pilot-kpis">' +
    stats
      .map(
        ([label, value]) =>
          '<div><small>' +
          label +
          '</small><strong>' +
          value +
          '</strong></div>',
      )
      .join('') +
    '</div><details><summary>Outstanding handoffs over 30 minutes</summary>' +
    table(
      ['Customer', 'Waiting', ''],
      late.map((c) => [
        h(c.name),
        duration(now - c.waiting.assigned),
        btn('Open chat →', 'chat:' + c.id, 'link'),
      ]),
    ) +
    '</details><details><summary>Pending payment queue</summary>' +
    table(
      ['Customer', 'Order', 'Amount', ''],
      pendingOrders.map((o) => [
        h(client(o.customer).name),
        h(orderName(o)),
        money(o.total),
        btn('Review orders', 'nav:Orders', 'link'),
      ]),
    ) +
    '</details><details><summary>Suppressed reminders</summary>' +
    table(
      ['Time', 'Customer', 'Stage', 'Reason'],
      holds
        .slice(0, 100)
        .map((x) => [
          h(new Date(x.at).toLocaleString()),
          h(client(x.customer)?.name),
          h(stages[x.kind]?.[0]),
          h(x.reason),
        ]),
    ) +
    '</details></article>'
  )
}
function safeguards() {
  const last = s.lastBackup
  return (
    '<article class="stack"><h2>Backups and access</h2>' +
    (s.backupAvailable
      ? '<p>Live databases receive a daily snapshot. Backups include customer records and server credentials stored in SQLite. Keep the backup directory private.</p>' +
        (s.backupError
          ? '<p>Scheduled backup failed. Check disk space and permissions.</p>'
          : '') +
        (last
          ? '<p>Verified ' +
            h(new Date(last.at).toLocaleString()) +
            ' · ' +
            last.customers +
            ' customers · ' +
            last.orders +
            ' orders</p><p class="snapshot-name">' +
            h(last.name) +
            '</p>'
          : '<p>No verified snapshot yet.</p>') +
        btn('Create verified backup', 'backup')
      : '<p>Backups require a persistent database.</p>') +
    '<p>Administrators manage experiments, financial corrections, staff, backups and automation. CS staff can flag complaints, assist customers and fulfill orders.</p><details><summary>Recent sensitive actions</summary>' +
    table(
      ['Time', 'Actor', 'Action', 'Target', 'Detail', 'Result'],
      (s.audit || [])
        .slice(0, 100)
        .map((x) => [
          h(new Date(x.at).toLocaleString()),
          h(x.actor),
          h(x.action),
          h(x.target),
          h(x.detail),
          pill(x.status),
        ]),
    ) +
    '</details></article>'
  )
}
function dashboard() {
  const now = Date.now(),
    orders = s.orders.filter(qualifies).sort((a, b) => a.paid - b.paid),
    seen = new Set(),
    repeat = new Set(),
    bars = Array.from({ length: 7 }, () => [0, 0])
  let revenue = 0,
    count = 0
  for (const o of orders) {
    const i = 6 - Math.floor(((now - o.paid) * 7) / (period * day))
    const again = seen.has(o.customer)
    if (again) repeat.add(o.customer)
    seen.add(o.customer)
    if (i >= 0 && i < 7) {
      bars[i][+again] += balance(o)
      revenue += balance(o)
      count++
    }
  }
  const max = Math.max(1, ...bars.map((x) => x[0] + x[1]))
  const list = s.customers
    .filter((c) =>
      schedules(s, c).some((row) =>
        ['Overdue', 'Due soon'].includes(stage(c, row)),
      ),
    )
    .sort((a, b) => due(s, a).date - due(s, b).date)
  const groups = [
      repeat.size,
      seen.size - repeat.size,
      s.customers.length - seen.size,
    ],
    n = s.customers.length || 1
  return (
    '<div class="grid">' +
    [
      [
        'Revenue',
        revenue >= 1000000
          ? 'Rp ' + (revenue / 1000000).toFixed(2) + 'M'
          : money(revenue),
        4,
        'Last ' + period + ' days',
      ],
      ['Paid orders', count, 3, 'Last ' + period + ' days'],
      [
        'Repeat rate',
        Math.round((100 * repeat.size) / (seen.size || 1)) + '%',
        8,
        'All-time buyers',
      ],
      ['Reorders due', list.length, 10, 'Overdue or approaching reorder'],
    ]
      .map(
        ([label, value, i, sub], j) =>
          '<article><div class="row muted"><span class="avatar tile" style="background:' +
          ['#eeeaff', '#dbf7ef', '#e5efff', '#fff0dc'][j] +
          ';color:' +
          ['#6845de', '#0f966e', '#3571cf', '#ce7d16'][j] +
          '">' +
          icon(i) +
          '</span>' +
          label +
          '</div><div class="metric">' +
          value +
          '</div><small>' +
          sub +
          '</small></article>',
      )
      .join('') +
    '</div>' +
    '<div class="split"><article><div class="row"><h2>Sales revenue</h2><small class="push">' +
    dot(0) +
    'Repeat</small><small><i class="dot" style="background:#c9bfff"></i>First order</small></div><div class="chart">' +
    bars
      .map(
        ([a, b], i) =>
          '<div class="bar" title="' +
          money(a + b) +
          '"><div style="height:' +
          (100 * (a + b)) / max +
          '%"><i style="height:' +
          (100 * b) / (a + b || 1) +
          '%"></i></div><small>' +
          date(now - ((6 - i) * period * day) / 7) +
          '</small></div>',
      )
      .join('') +
    '</div></article><article><h2>Customer breakdown</h2><div class="donut" style="background:' +
    (s.customers.length
      ? 'conic-gradient(#7454ef ' +
        (100 * groups[0]) / n +
        '%,#39bda1 0 ' +
        (100 * seen.size) / n +
        '%,#ffb648 0)'
      : '#eee') +
    '"><div><strong>' +
    s.customers.length +
    '</strong><small>Customers</small></div></div>' +
    groups
      .map(
        (x, i) =>
          '<div class="legend"><span>' +
          dot(i) +
          ['Repeat buyers', 'First-time buyers', 'Leads'][i] +
          '</span><b>' +
          x +
          '</b></div>',
      )
      .join('') +
    '</article></div><article><div class="row"><h2>Reorder queue</h2>' +
    pill(list.length, 'purple') +
    btn('All customers →', 'nav:Customers', 'link push') +
    '</div>' +
    customers(list.slice(0, 5)) +
    '</article>'
  )
}
function inbox() {
  const c = client(id)
  if (!c) return '<article>Add a customer to start.</article>'
  const { o } = due(s, c)
  return (
    '<div class="split threads"><article class="contacts"><div class="row">' +
    s.customers
      .map((x) =>
        btn(
          avatar(x) + h(x.name) + (x.reason ? ' • Review' : ''),
          'chat:' + x.id,
          x === c ? 'active' : '',
        ),
      )
      .join('') +
    '</div></article><article><div class="row">' +
    person(c) +
    pill(c.mode, 'purple') +
    '<span class="push"></span>' +
    ['Human', 'Copilot', 'Autopilot']
      .map((x) =>
        btn(
          x === 'Human' ? 'Take over' : x,
          'mode:' + x,
          c.mode === x ? 'active' : '',
        ),
      )
      .join('') +
    '</div><p>' +
    (!s.globalAutopilot
      ? 'Global Autopilot is off. Automatic replies and reminders are paused.'
      : c.mode === 'Human'
        ? 'Automatic replies paused.'
        : c.mode === 'Copilot'
          ? 'Drafts only. Select Autopilot to send automatic replies.'
          : s.agent.autopilot
            ? 'AI auto-replies enabled.'
            : 'Local auto-replies enabled.') +
    '</p>' +
    recoveryPanel(c) +
    s.orders
      .filter((x) => x.customer === c.id && x.shipment)
      .map(shipmentHistory)
      .join('') +
    '<p>' +
    (s.products.some((p) => p.units.some((u) => u.stock > 0))
      ? ''
      : 'No in-stock products. Add products for prices and recommendations. ') +
    h(c.phone) +
    ' · ' +
    stage(c) +
    (o ? ' · ' + h(orderName(o)) + ' × ' + o.q : '') +
    '</p><div class="row">' +
    btn(
      c.consent ? 'Disable reminders' : 'Record reminder consent',
      'consent',
      'link',
    ) +
    btn('Create checkout', 'checkout', 'link') +
    btn('Customer profile', 'profile:' + c.id, 'link') +
    btn('Order history', 'history', 'link') +
    (s.agent.provider !== 'local' && c.chat.some((m) => m.role === 'customer')
      ? btn(
          s.agent.provider === 'subscription'
            ? 'Prepare prompt'
            : 'Suggest reply',
          'suggest',
          'link',
        )
      : '') +
    '</div><b>' +
    (c.waiting
      ? 'Waiting ' + duration(Date.now() - c.waiting.since) + ' · '
      : '') +
    (s.generating.includes(c.id)
      ? 'Preparing a draft…'
      : c.waiting?.reason
        ? ''
        : h(c.reason)) +
    '</b>' +
    (c.waiting?.reason && !s.recoveryStatus?.[c.id]
      ? '<div class="cs-note"><b>Menunggu CS · ' +
        h(c.waiting.priority) +
        '</b><br>' +
        h(c.waiting.reason) +
        '</div>'
      : '') +
    '<div class="chat">' +
    notesAt(c, 0) +
    c.chat
      .map(
        (m, i) =>
          '<div class="bubble ' +
          (m.role === 'customer' ? '' : 'own') +
          '"><small>' +
          h(m.actor?.name || m.role) +
          (m.response ? ' · ' + duration(m.response.elapsed) : '') +
          ' · ' +
          date(m.at) +
          ' ' +
          h(m.status) +
          gradeButton(m) +
          (m.role === 'customer'
            ? btn(
                m.complaint ? 'Clear complaint' : 'Flag complaint',
                'complaint:' + i,
                'link',
              )
            : '') +
          '</small><br>' +
          (m.image
            ? '<img class="chat-product" alt="Product photo" src="/images/' +
              h(m.image) +
              '">'
            : '') +
          h(m.text).replace(
            /https?:\/\/[^\s]+/g,
            (x) =>
              '<a target="_blank" rel="noopener" href="' +
              x +
              '">' +
              x +
              '</a>',
          ) +
          '</div>' +
          notesAt(c, i + 1),
      )
      .join('') +
    '</div>' +
    draftReviews(c) +
    '<form data-action="send" class="row"><textarea class="grow" name="text" placeholder="Write a reply" required>' +
    h(c.draft) +
    '</textarea><button class="primary">Send</button></form>' +
    (s.demo && s.user.role === 'admin'
      ? '<hr><form data-action="simulate" class="row"><input class="grow" name="text" required placeholder="Simulate a customer message, e.g. Reorder"><button>Simulate inbound</button></form>'
      : '') +
    '</article></div>'
  )
}
function automationPage() {
  const cfg = s.automation
  const plans = []
  const history = []
  for (const c of s.customers) {
    const entries = preview(s, c)
    const batch = reminderBatch(s, c)
    for (const item of entries) {
      const group = batch.some((x) => x.o === item.o && x.kind === item.kind)
      if (group && batch[0].o !== item.o) continue
      const items = group ? batch : [item]
      const text =
        item.route === 'Template'
          ? 'Approved template · ' + items.map((x) => orderName(x.o)).join(', ')
          : reminderText(s, items)
      const status = c.waiting
        ? 'Waiting for reply'
        : s.generating.includes(c.id)
          ? 'Pending reply'
          : item.reason ||
            (group ? 'Ready' : item.ready ? 'Waiting turn' : 'Scheduled')
      plans.push({
        at: item.at,
        row: [
          h(c.name),
          h(stages[item.kind][0]),
          h(new Date(item.at).toLocaleString()),
          pill(status),
          h(item.route),
          '<details><summary>Preview</summary><p>' + h(text) + '</p></details>',
        ],
      })
    }
    for (const m of c.chat.filter((m) => m.reminder))
      history.push({
        status: m.status,
        at: m.at,
        row: [
          h(c.name),
          h(new Date(m.at).toLocaleString()),
          h(stages[m.stage]?.[0] || 'Reminder'),
          pill(m.status),
          h(m.route || '—'),
          '<details><summary>Message</summary><p>' +
            h(m.text) +
            '</p></details>',
        ],
      })
  }
  return (
    '<article><h2>Follow-up sequence</h2><p>Each stage runs once per order. When several stages are overdue only the latest enabled stage applies.</p><form data-action="automation">' +
    [2, 0, 1, 3, 4]
      .map(
        (k) =>
          '<div class="row"><b>' +
          stages[k][0] +
          '</b>' +
          pill(s.enabled[k] ? 'Enabled' : 'Off', s.enabled[k] ? 'green' : '') +
          '<label class="push">' +
          stages[k][1] +
          '<input type="number" min="' +
          (k === 3 ? 0 : 1) +
          '" required name="stage' +
          k +
          '" value="' +
          cfg.timing[k] +
          '"></label>' +
          btn(s.enabled[k] ? 'Disable' : 'Enable', 'toggle:' + k) +
          '</div>',
      )
      .join('') +
    '<hr><h3>Contact limits and checkout expiry</h3><p>Quiet hours use Jakarta time (0–23). Equal start and end disable quiet hours. Contact limits count reminder attempts over rolling windows.</p><div class="grid">' +
    [
      ['Quiet from', 'quietStart'],
      ['Quiet until', 'quietEnd'],
      ['Per 24 hours', 'daily'],
      ['Per 7 days', 'weekly'],
      ['New checkout lifetime (hours)', 'expiry'],
    ]
      .map(([title, key]) => field(title, key, cfg[key], 'number'))
      .join('') +
    '</div><button class="primary">Save automation settings</button></form></article>' +
    operationSummary(history) +
    '<article class="stack"><h2>Upcoming messages</h2><p>Scheduled times use your local time. Eligibility is checked again at send time. Outside a session, the template service supplies the approved wording.</p>' +
    table(
      [
        'Customer',
        'Stage',
        'Earliest time',
        'Current check',
        'Channel',
        'Message',
      ],
      plans.sort((a, b) => a.at - b.at).map((x) => x.row),
    ) +
    '</article><article class="stack"><h2>Delivery history</h2>' +
    table(
      ['Customer', 'Time', 'Stage', 'Status', 'Channel', 'Content'],
      history.sort((a, b) => b.at - a.at).map((x) => x.row),
    ) +
    '</article>'
  )
}
function shipmentHistory(o) {
  const ship = o.shipment
  return ship
    ? '<details><summary>' +
        h(ship.tracking) +
        ' · ' +
        h(ship.status) +
        '</summary>' +
        ship.events
          .map(
            (x) =>
              '<p>' +
              h(new Date(x.at).toLocaleString()) +
              ' · ' +
              h(x.status) +
              (x.resolution
                ? ' · ' +
                  h(
                    [x.tracking, x.actor, x.reason, x.decision]
                      .filter(Boolean)
                      .join(' · '),
                  ) +
                  ' · Restocked ' +
                  x.restocked +
                  (x.reserved ? ' · Reserved ' + x.reserved : '')
                : '') +
              '</p>',
          )
          .join('') +
        '</details>'
    : ''
}
function orderControls(o) {
  const admin = s.user.role === 'admin'
  const audit = o.audit?.length
    ? '<details><summary>History</summary>' +
      o.audit
        .map(
          (x) =>
            '<p>' +
            h(new Date(x.at).toLocaleString()) +
            ' · ' +
            h(x.type) +
            ' · ' +
            h(x.actor) +
            ' · ' +
            money(x.amount) +
            ' · ' +
            h(x.reference) +
            (x.restocked ? ' · Restocked ' + x.restocked : '') +
            '</p>',
        )
        .join('') +
      '</details>'
    : ''
  let actions = ''
  if (!o.cancelled && !o.paid) {
    actions =
      (o.url
        ? '<a href="' +
          h(o.url) +
          '" target="_blank" rel="noopener">Checkout</a>'
        : 'Review required') +
      '<p>' +
      (o.legacyHold
        ? 'Verify expiry with provider'
        : 'Expires ' + h(new Date(o.expiresAt).toLocaleString())) +
      '</p>'
    if (admin) actions += btn('Cancel', 'cancel:' + o.id, 'link')
  }
  if (admin && (!o.cancelled || o.review) && !o.paid)
    actions += btn('Verify payment', 'verify:' + o.id, 'link')
  if (admin && o.cancelled && !o.review && !o.replacedBy)
    actions += btn('Replace link', 'replace:' + o.id, 'link')
  if (qualifies(o)) {
    if (s.demo)
      actions += shipmentOptions(o)
        .map((status) =>
          btn(
            'Simulate ' + status,
            'shipment:' +
              o.id +
              ':' +
              status +
              ':' +
              (o.shipment?.events.length ?? 0),
          ),
        )
        .join('')
    else if (!o.fulfilled) actions += btn('Mark fulfilled', 'fulfill:' + o.id)
    if (admin && s.demo && o.shipment?.status === 'Returned')
      actions += btn('Resolve return', 'returnDialog:' + o.id, 'primary')
    else if (admin) actions += btn('Record refund', 'refund:' + o.id, 'link')
  }
  if (s.demo && o.address) {
    actions +=
      '<details><summary>Ship to · ' +
      h(o.address) +
      '</summary>' +
      (o.addressLog || [])
        .map(
          (x) =>
            '<p>' +
            h(new Date(x.at).toLocaleString()) +
            ' · ' +
            h(x.actor) +
            ' · ' +
            h(x.before) +
            ' → ' +
            h(x.after) +
            '</p>',
        )
        .join('') +
      '</details>'
    if (
      !o.cancelled &&
      !o.refunded &&
      !o.fulfilled &&
      !o.shipment?.events.some((x) => x.status === 'Shipped')
    )
      actions += btn('Correct address', 'addressDialog:' + o.id, 'link')
  }
  return shipmentHistory(o) + actions + audit
}
function carts() {
  const rows = s.customers
    .filter((c) => c.cart || c.choosing != null)
    .map((c) => {
      const cart = c.cart
      const product = s.products[cart?.p ?? c.choosing]
      return [
        h(c.name),
        h(product?.name),
        cart ? money(cart.price * cart.q) : '—',
        pill(
          !cart
            ? 'Draft'
            : cart.confirmed
              ? 'Confirmed · create link'
              : 'Awaiting confirmation',
        ),
        btn('Open chat →', 'chat:' + c.id, 'link'),
      ]
    })
  return rows.length
    ? '<article><h2>Open carts</h2>' +
        table(['Customer', 'Product', 'Quoted', 'Stage', ''], rows) +
        '</article>'
    : ''
}
function orders(list) {
  return table(
    ['Customer', 'Product', 'Net total', 'Date', 'Status', ''],
    list.map((o) => [
      h(client(o.customer).name),
      h(orderName(o)) + ' × ' + o.q,
      money(balance(o)) +
        (o.refundAmount ? '<p>Refunded ' + money(o.refundAmount) + '</p>' : ''),
      date(o.at),
      pill(
        o.review
          ? 'Late payment · review'
          : o.refunded
            ? 'Refunded'
            : o.cancelled
              ? o.closed || 'Cancelled'
              : o.fulfilled
                ? 'Fulfilled'
                : o.paid
                  ? 'Paid'
                  : 'Pending payment',
        qualifies(o) ? 'green' : '',
      ),
      orderControls(o),
    ]),
  )
}
function providerFields(provider) {
  const opt = s.providers.find((p) => p.id === provider)
  if (provider === 'local')
    return '<p>Built-in sales scripts work without a model or credentials.</p>'
  if (provider === 'subscription')
    return '<p>Prepare a prompt, review the context, then paste it into your own ChatGPT or Claude chat. Bring the response back here for review. No automated account access.</p>'
  const selected = provider === s.agent.provider
  return (
    field('Model ID', 'model', selected ? s.agent.model : '') +
    (opt.canSave
      ? '<label>API key' +
        (opt.configured ? ' · configured, leave blank to keep' : '') +
        '<input type="password" name="token" autocomplete="new-password" ' +
        (opt.configured ? '' : 'required') +
        '></label>'
      : '<p>Credential supplied by the server. ' +
        (opt.configured ? 'Configured.' : 'Missing key. Check README.md.') +
        '</p>') +
    (opt.saved ? btn('Remove saved key', 'forget:' + provider, 'link') : '') +
    (provider === 'huggingface'
      ? '<p>Uses Inference Providers credits. Additional usage may be billable.</p>'
      : '') +
    '<label class="row"><input name="copilot" type="checkbox" ' +
    (selected && s.agent.copilot ? 'checked' : '') +
    '> Automatically draft in Copilot</label><label class="row"><input name="autopilot" type="checkbox" ' +
    (selected && s.agent.autopilot ? 'checked' : '') +
    '> Send AI replies in Autopilot</label><p>Product replies use approved information and include the selling unit’s price and photo when available. Both options share recent messages, purchases and catalog information with the provider. Copilot drafts require review.</p>'
  )
}
function agentScreen() {
  const a = s.agent
  return (
    '<div class="agent-grid"><article><h2>Sales assistant</h2><p>Configure the model for drafts and previews.</p><form data-action="agent"><label>Provider<select name="provider" id="provider">' +
    s.providers
      .map(
        (p) =>
          '<option value="' +
          p.id +
          '" ' +
          (a.provider === p.id ? 'selected' : '') +
          (p.available ? '' : ' disabled') +
          '>' +
          h(p.name) +
          '</option>',
      )
      .join('') +
    '</select></label><div id="provider-fields">' +
    providerFields(a.provider) +
    '</div><label>Reply language<select name="language">' +
    ['Automatic', 'Bahasa Indonesia', 'English']
      .map(
        (x) =>
          '<option ' +
          (x === a.language ? 'selected' : '') +
          '>' +
          x +
          '</option>',
      )
      .join('') +
    '</select></label><label>Brand voice for model drafts<textarea name="tone" maxlength="500">' +
    h(a.tone) +
    '</textarea></label><button class="primary">Save settings</button></form></article>' +
    '<article><div class="row"><h2>Playground</h2>' +
    pill(a.provider, 'purple') +
    '</div><p>Nothing is sent to WhatsApp.</p><form data-action="play"><label>Instructions<select name="revision"><option value="live">Published</option><option value="draft">Saved draft</option></select></label><label>Context<select name="id"><option value="">No customer history</option>' +
    s.customers
      .map((c) => '<option value="' + c.id + '">' + h(c.name) + '</option>')
      .join('') +
    '</select></label>' +
    (a.autopilot
      ? '<label>Preview mode<select name="preview"><option value="auto">Autopilot</option><option value="draft">Copilot draft</option></select></label>'
      : '') +
    '<label>Customer message<textarea name="text" required>Halo, saya ingin tahu harga ' +
    h(s.products[0]?.name || 'Vitamin C') +
    '.</textarea></label><button class="primary">Preview reply</button></form><div id="answer" aria-live="polite"></div><hr><h3>Sales playbooks</h3><p>Product comparisons · Price objections · Reorders · Human handoff</p><hr><p>Bloom supplies approved product facts and adds current prices and available photos to automatic product answers.</p></article></div>'
  )
}
function manualPrompt(prompt, inbox) {
  dialog.innerHTML =
    '<h2>Subscription draft</h2><p>Review and remove identifying details before copying.</p><textarea id="prompt"></textarea><div class="row">' +
    btn('Copy prompt', 'copy') +
    '<a target="_blank" rel="noreferrer" href="https://chatgpt.com/">ChatGPT</a><a target="_blank" rel="noreferrer" href="https://claude.ai/new">Claude</a></div><form data-action="' +
    (inbox ? 'paste' : 'preview') +
    '"><label>Paste the reply<textarea required name="text"></textarea></label><div class="row">' +
    btn('Cancel', 'close') +
    '<button class="primary">Use draft</button></div></form>'
  dialog.querySelector('#prompt').value = prompt
  dialog.showModal()
}
function thumbnail(u) {
  return u.image
    ? '<img class="unit-photo" alt="' +
        h(u.label) +
        '" src="' +
        (u.image.startsWith('data:') ? h(u.image) : '/images/' + h(u.image)) +
        '">'
    : '<span class="unit-photo">' + icon(3) + '</span>'
}
function optional(label, key, value) {
  return (
    '<label>' +
    label +
    '<input name="' +
    key +
    '" value="' +
    h(value) +
    '"></label>'
  )
}
function unitRow(u = {}) {
  const row = document.createElement('div')
  row.className = 'unit-row'
  row.unitId = u.id
  row.photo = u.image
  row.innerHTML =
    '<div class="photo-tools"><label title="Choose unit image">' +
    thumbnail(u) +
    '<small>Upload</small><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Unit image"></label>' +
    btn('Clear', 'clearPhoto', 'link') +
    '</div>' +
    field('Selling unit', 'label', u.label) +
    '<label>Contents<input name="sachets" type="number" min="1" placeholder="Optional" value="' +
    (sachetCount(u) ?? '') +
    '"></label>' +
    field('Price (IDR)', 'price', u.price, 'number') +
    field('Stock', 'stock', u.stock ?? 0, 'number') +
    field('Days per unit', 'days', u.days ?? 30, 'number') +
    btn('Remove', 'removeUnit', 'link') +
    '<div class="metadata">' +
    optional('Base unit (ml, sachet…)', 'base', u.base) +
    optional('Comparison group', 'group', u.group) +
    optional('Pack family', 'family', u.family) +
    optional('Unit aliases, comma separated', 'aliases', u.aliases) +
    '</div>'
  row.querySelector('[name=label]').placeholder = 'Box, pack…'
  row.querySelector('[name=label]').maxLength = 60
  for (const input of row.querySelectorAll('input[type=number]'))
    input.min = input.name === 'stock' ? 0 : 1
  row.querySelector('[type=file]').onchange = async (event) => {
    const file = event.target.files[0]
    if (!file) return
    const submit = dialog.querySelector('button[type=submit]')
    submit.disabled = true
    row.dataset.loading = 'yes'
    try {
      if (
        !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        file.size > 12 * 1024 * 1024
      )
        throw Error('Choose a JPEG, PNG or WebP up to 12 MB.')
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const ratio = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      row.photo = canvas.toDataURL('image/jpeg', 0.82)
      row.querySelector('.unit-photo').outerHTML = thumbnail({
        image: row.photo,
        label: 'Preview',
      })
    } catch (err) {
      alert(err.message)
    } finally {
      event.target.value = ''
      delete row.dataset.loading
      submit.disabled = !!dialog.querySelector('[data-loading]')
    }
  }
  return row
}
function richMarkup(node) {
  if (node.nodeType === 3) return h(node.textContent)
  const contents = Array.from(node.childNodes, richMarkup).join('')
  const tag = node.nodeName.toLowerCase()
  if (tag === 'br') return '<br>'
  return [
    'b',
    'strong',
    'i',
    'em',
    'u',
    'h3',
    'ul',
    'ol',
    'li',
    'p',
    'div',
  ].includes(tag)
    ? '<' + tag + '>' + contents + '</' + tag + '>'
    : contents
}
function editProduct(index) {
  const p = s.products[index] || {}
  modal(
    p.name ? 'Edit product' : 'Add product',
    field('Product name', 'name', p.name) +
      '<div class="metadata">' +
      optional('Category', 'category', p.category) +
      optional(
        'Product aliases, comma separated',
        'productAliases',
        p.aliases,
      ) +
      '</div>' +
      '<details ' +
      (['claims', 'restrictions', 'faq', 'guidance'].some((k) => p[k])
        ? ''
        : 'hidden') +
      '><summary>Previous knowledge and restrictions</summary>' +
      ['claims', 'restrictions', 'faq', 'guidance']
        .map(
          (k) =>
            '<label>' +
            k.toUpperCase() +
            '<textarea name="' +
            k +
            '">' +
            h(p[k]) +
            '</textarea></label>',
        )
        .join('') +
      '</details>' +
      '<div class="row"><h3>Selling units</h3>' +
      btn('+ Add unit', 'addUnit', 'push') +
      '</div><p>Set a price, available stock and reorder interval for each unit.</p><div id="units"></div>' +
      editorMarkup(),
    'product' + (index ?? ''),
  )
  const submit = dialog.querySelector('button.primary')
  submit.type = 'submit'
  submit.textContent = 'Save product'
  const list = dialog.querySelector('#units')
  for (const u of p.units ?? [{ label: 'Bottle' }]) list.append(unitRow(u))
  initEditor(p)
  if (p.id) {
    dialog.querySelector('#approved').contentEditable = 'false'
    dialog.querySelector('.format-bar').hidden = true
    dialog.querySelector('#approved-label').textContent =
      'Published information · Edit via Product knowledge'
  }
}
function readProduct(form) {
  const units = Array.from(form.querySelectorAll('.unit-row'), (row) => {
    const value = (name) => row.querySelector('[name=' + name + ']').value
    return {
      id: row.unitId,
      base: value('base'),
      group: value('group'),
      family: value('family'),
      aliases: value('aliases'),
      label: value('label'),
      sachets: value('sachets') ? Number(value('sachets')) : null,
      price: Number(value('price')),
      days: Number(value('days')),
      stock: Number(value('stock')),
      image: row.photo,
    }
  })
  return {
    units,
    rich: Array.from(
      form.querySelector('#approved').childNodes,
      richMarkup,
    ).join(''),
    name: form.elements.name.value,
    category: form.elements.category.value,
    aliases: form.elements.productAliases.value,
    ...Object.fromEntries(
      ['claims', 'restrictions', 'faq', 'guidance'].map((k) => [
        k,
        form.elements[k].value,
      ]),
    ),
  }
}
function productCard(product, index) {
  const count = product.units.length
  const information =
    product.rich ||
    h(product.info) ||
    '<span class="muted">No approved information yet.</span>'
  const rows = product.units.map((u) => [
    '<div class="unit-name">' +
      thumbnail(u) +
      '<span>' +
      h(u.label) +
      '</span></div>',
    money(u.price) +
      (sachetRate(u)
        ? '<small class="sachet-rate">' + h(sachetRate(u)) + '</small>'
        : ''),
    u.stock === 0 ? pill('Out of stock') : u.stock.toLocaleString('id-ID'),
    u.days + (u.days === 1 ? ' day' : ' days'),
  ])
  return (
    '<article class="product-card stack"><div class="row product-heading"><h2>' +
    h(product.name) +
    '</h2>' +
    pill(count + (count === 1 ? ' selling unit' : ' selling units'), 'purple') +
    btn('Edit details', 'product:' + index, 'push') +
    '</div><div class="product-layout"><div class="product-description"><h3>Approved product information</h3><div class="product-copy">' +
    information +
    '</div></div>' +
    table(['Selling unit', 'Price', 'Stock', 'Reorder cycle'], rows) +
    '</div>' +
    briefPanel(product) +
    libraryPanel(product) +
    itemPolicy(product) +
    '</article>'
  )
}
let selectedScenario = 'sale',
  lab
async function simulateRun(cmd) {
  lab = await action({
    action: 'rehearse',
    kind: selectedScenario,
    cmd,
    version: lab?.version,
    confirmed: cmd === 'reset',
    days: Number(document.querySelector('#labDays')?.value),
  })
}
function rehearsalPage() {
  const { now, customers, orders, events, report, step, label, next } = lab
  const stamp = (t) =>
    new Date(t).toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  const button = (name, cmd, style = '') => btn(name, 'rehearse:' + cmd, style)
  const stats = (r) => [
    r.mature,
    r.rate == null ? 'Pending' : Math.round(r.rate * 100) + '%',
    r.perBuyer == null ? 'Pending' : money(r.perBuyer),
  ]
  return (
    '<article class="stack" data-version="' +
    lab.version +
    '"><div class="row">' +
    [
      ['sale', 'Repeat sale'],
      ['retry', 'Delivery retry'],
      ['pilot', 'Controlled pilot'],
    ]
      .map(([k, v]) => btn(v, 'scenario:' + k, k === lab.kind ? 'primary' : ''))
      .join('') +
    '</div><p>Isolated demo · ' +
    customers.length +
    ' synthetic buyers · No external messages. Each scenario saves its own progress.</p><div class="row">' +
    pill(stamp(now) + ' WIB', 'purple') +
    pill(lab.products[0].units[0].stock + ' boxes remaining') +
    (lab.locked ? pill('Locked to staff') : '') +
    '</div><div class="row">' +
    (label
      ? button(label, step, 'primary')
      : step === 'wait'
        ? button('Snooze Ayu for 7 days', 'snooze')
        : 'Reversal complete') +
    (next ? button('Next event · ' + stamp(next), 'next') : '') +
    '<label>Days <input type="number" min="1" max="90" id="labDays" value="7" style="width:5rem"></label>' +
    button('Advance', 'advance') +
    '</div><p>' +
    (step === 'wait'
      ? 'Jump to day 22, snooze Ayu, then advance past the reminder and pause. '
      : step === 'pay' || step === 'second'
        ? 'Pay within 48 hours or advance to exercise expiry. '
        : '') +
    'Advance 60 days after the first payment to see mature results.</p></article>' +
    '<article><h2>Buyer activity</h2>' +
    table(
      ['Buyer', 'Group', 'Latest order', 'Reminders'],
      customers.map((c) => {
        const o = orders.find((x) => x.customer === c.id)
        return [
          h(c.name),
          lab.pilot?.members[c.id]?.arm || '—',
          o?.refunded
            ? 'Refunded'
            : o?.cancelled
              ? 'Expired'
              : o?.shipment?.status || (o?.paid ? 'Paid' : o ? 'Pending' : '—'),
          c.chat.length,
        ]
      }),
    ) +
    (lab.pilot
      ? table(
          ['60-day window', 'Mature', 'Repeat rate', 'Revenue per buyer'],
          [
            ['Treatment', ...stats(report.treatment)],
            ['Control', ...stats(report.control)],
          ],
        )
      : '') +
    '</article>' +
    buyerStages(report.funnel, 90) +
    '<article><div class="row"><h2>Activity log</h2>' +
    (events.length ? button('Save for review', 'capture', 'push') : '') +
    button('Replay steps', 'reproduce', 'push') +
    button('Reset scenario', 'reset', 'link') +
    '</div>' +
    events
      .slice()
      .reverse()
      .map(
        (x) => '<p><small>' + stamp(x.at) + '</small> · ' + h(x.text) + '</p>',
      )
      .join('') +
    '</article>'
  )
}
function content() {
  switch (page) {
    case 'Rehearsal':
      return rehearsalPage()
    case 'Evaluation':
      return evaluations()
    case 'Response times':
      return performancePage()
    case 'Dashboard':
      return reportOpen ? pilotReport() : dashboard()
    case 'Inbox':
      return inbox()
    case 'Customers':
      return (
        '<article>' +
        customerFilters() +
        customers(
          s.customers
            .filter(matchesSegment)
            .filter((c) =>
              (c.name + c.phone).toLowerCase().includes(search.toLowerCase()),
            ),
        ) +
        '</article>'
      )
    case 'Products':
      return (
        s.products.map(productCard).join('') ||
        '<article>No products yet. Add a product to start your catalog.</article>'
      )
    case 'Orders':
      return (
        carts() + '<article class="stack">' + orders(s.orders) + '</article>'
      )
    case 'Automations':
      return automationPage()
    case 'AI Agent':
      return recoverySettingsPanel() + policyPanel() + agentScreen()
    default:
      return (
        '<article class="stack"><div class="row"><h2>Global Autopilot</h2><button type="button" role="switch" aria-label="Global Autopilot" aria-checked="' +
        s.globalAutopilot +
        '" class="master-switch push" data-do="globalAutopilot"><span></span>' +
        (s.globalAutopilot ? 'On' : 'Off') +
        '</button></div><p>' +
        (s.globalAutopilot
          ? 'Autopilot chats can reply automatically.'
          : 'Automatic replies and reminders are paused for all chats.') +
        '</p><p>Turning this off pauses automatic replies and scheduled reminders for existing and new chats. Manual messages and Copilot drafts remain available. Turning it back on preserves individual chat modes.</p></article>' +
        teamPanel() +
        safeguards() +
        '<article class="stack"><h2>Connections</h2><p>Evolution API · ' +
        (s.demo
          ? 'Simulated'
          : s.connected
            ? 'Configured'
            : 'Missing settings') +
        '</p>' +
        (s.demo
          ? ''
          : '<div class="row">' +
            btn('Check connection', 'status') +
            btn('Link WhatsApp', 'pair', 'primary') +
            '</div><div id="connection" aria-live="polite"></div>') +
        '<p>Checkout · ' +
        (s.demo
          ? 'Simulated payment'
          : s.checkout
            ? 'External adapter'
            : 'Not configured') +
        '</p><p>Agent · ' +
        h(s.providers.find((p) => p.id === s.agent.provider).name) +
        '</p><hr>Configure server credentials outside the browser. See README.md.</article>'
      )
  }
}
function render() {
  const extra =
    page === 'Dashboard' || page === 'Response times'
      ? '<select aria-label="Period" id="period">' +
        [7, 30, 90]
          .map(
            (x) =>
              '<option ' +
              (period === x ? 'selected' : '') +
              ' value="' +
              x +
              '">Last ' +
              x +
              ' days</option>',
          )
          .join('') +
        '</select>'
      : page === 'Products'
        ? btn('+ Add product', 'product', 'primary')
        : page === 'Automations'
          ? btn('Run now', 'run')
          : ''
  root.innerHTML =
    '<aside><div class="logo"><i>' +
    icon(5) +
    '</i>Bloom</div>' +
    pages
      .map((x, i) =>
        (x === 'Rehearsal' && !s.demo) ||
        (s.user?.role === 'cs' &&
          ![
            'Inbox',
            'Customers',
            'Orders',
            'Response times',
            'Evaluation',
            'Rehearsal',
          ].includes(x))
          ? ''
          : (i === 0
              ? '<small>WORKSPACE</small>'
              : i === 5
                ? '<small>MANAGEMENT</small>'
                : '') +
            btn(icon(i) + x, 'nav:' + x, x === page ? 'active' : ''),
      )
      .join('') +
    '<footer class="row"><span class="avatar">' +
    h(s.user?.name.slice(0, 2)) +
    '</span><div>' +
    h(s.user?.name) +
    '<br><small>' +
    h(s.user?.role) +
    '</small></div></footer></aside><main><header><form data-action="search"><input name="query" placeholder="Search customers…" value="' +
    h(search) +
    '"></form><span class="push">' +
    (!s.globalAutopilot && s.user?.role !== 'cs'
      ? btn('Autopilot off', 'nav:Settings', 'pill')
      : '') +
    pill(
      s.demo ? 'Demo workspace' : 'Live workspace',
      s.demo ? 'purple' : 'green',
    ) +
    '</span>' +
    btn(icon(9) + 'New customer', 'add', 'primary') +
    (s.signInRequired ? btn('Sign out', 'logout', 'link') : '') +
    '</header><section><div id="cs-banner" aria-live="polite"></div><div class="row" style="margin-bottom:20px"><div><h1>' +
    page +
    '</h1>' +
    (page === 'Dashboard'
      ? '<p>Track sales, returning customers and upcoming reorders.</p>'
      : '') +
    '</div><span class="push"></span>' +
    (page === 'Dashboard'
      ? btn(reportOpen ? 'Overview' : 'Pilot report', 'pilotReport')
      : '') +
    extra +
    '</div>' +
    content() +
    '</section></main>'
  showQueue(
    s.customers
      .filter((c) => c.waiting?.event)
      .map((c) => ({ id: c.id, name: c.name, ...c.waiting }))
      .sort((a, b) => a.assigned - b.assigned),
  )
  const chat = document.querySelector('.chat')
  if (chat) chat.scrollTop = chat.scrollHeight
}
async function refresh() {
  if (location.pathname.startsWith('/checkout/')) {
    id = location.pathname.split('/').pop()
    const o = await api('public', { id })
    if (o.closed) {
      root.innerHTML =
        '<article class="center"><h2>' +
        h(o.closed) +
        '</h2><p>Request a new checkout link from the store.</p>' +
        (o.review
          ? 'Late payment awaiting review'
          : btn('Simulate late payment', 'gateway:pay')) +
        '</article>'
      return
    }
    root.innerHTML =
      '<article class="center">' +
      pill('Simulated checkout') +
      '<h1>' +
      h(o.name) +
      ' × ' +
      o.q +
      '</h1><h2>' +
      money(o.total) +
      '</h2><p>Expires ' +
      h(new Date(o.expiresAt).toLocaleString()) +
      '</p><hr>' +
      (o.paid
        ? (o.refunded ? 'Demo payment refunded' : 'Demo payment confirmed') +
          btn('Replay payment', 'gateway:pay')
        : (o.declined ? '<p>Payment declined. Try again.</p>' : '') +
          btn('Simulate payment', 'gateway:pay', 'primary') +
          btn('Decline', 'gateway:decline') +
          btn('Wrong total', 'gateway:mismatch') +
          btn('Expire', 'gateway:expire') +
          btn('Cancel', 'gateway:cancel')) +
      '</article>'
    return
  }
  s = await api('state', { unitPricing: true })
  if (!s) return
  if (location.hash.startsWith('#chat=')) {
    const target = location.hash.slice(6)
    if (client(target)) {
      id = target
      page = 'Inbox'
    }
    history.replaceState(null, '', location.pathname)
  }
  if (
    s.user?.role === 'cs' &&
    ![
      'Inbox',
      'Orders',
      'Customers',
      'Response times',
      'Evaluation',
      'Rehearsal',
    ].includes(page)
  )
    page = 'Inbox'
  if (page === 'Rehearsal') await simulateRun('view')
  if (page === 'Evaluation') {
    const result = await api('evaluation', { runId: activeRun })
    if (!result) return
    evaluation = result
    activeRun = evaluation.run?.id
    if (evaluation.run?.status === 'Running')
      setTimeout(() => {
        if (page === 'Evaluation' && !busy && !dialog.open) perform(refresh)
      }, 4000)
  }
  id ??= s.customers[0]?.id
  render()
}
async function perform(fn) {
  if (busy) return
  busy = true
  try {
    await fn()
  } catch (err) {
    alert(err.message)
  } finally {
    busy = false
  }
}
let pairingSession = 0
async function showWhatsApp(pair) {
  const panel = document.querySelector('#connection')
  const session = ++pairingSession
  const current = () => panel.isConnected && session === pairingSession
  panel.textContent = 'Checking WhatsApp…'
  const end = Date.now() + 90000
  let previous
  async function update() {
    if (!current()) return
    if (Date.now() >= end) {
      panel.textContent = 'Pairing paused. Click Link WhatsApp for a new code.'
      return
    }
    try {
      const result = await api('whatsapp', { pair })
      if (!current() || !result) return
      if (result.state === 'open') {
        panel.textContent = 'WhatsApp connected'
        return
      }
      if (!pair) {
        panel.textContent =
          'WhatsApp not linked yet. Click Link WhatsApp to start.'
        return
      }
      if (!result.qr) panel.textContent = 'Waiting for a new code…'
      else if (result.qr !== previous) {
        const img = new Image()
        img.alt = 'Private WhatsApp pairing code'
        img.src = result.qr
        img.style = 'display:block;max-width:100%;image-rendering:pixelated'
        panel.textContent =
          'Open Linked devices → Link a device on your phone. Scan once. This code refreshes automatically.'
        panel.append(img)
      }
      previous = result.qr
      setTimeout(update, 2500)
    } catch {
      if (current())
        panel.textContent =
          'Could not refresh the code. Check connection before trying again.'
    }
  }
  await update()
}
document.onclick = (e) => {
  const cmd = e.target.closest('button')?.dataset.do
  if (!cmd) return
  perform(async () => {
    const [a, v, status, version] = cmd.split(':')
    if (a === 'releaseRules' || a === 'rollbackRules') {
      if (
        !confirm(
          a === 'releaseRules'
            ? 'Publish the reviewed product rules?'
            : 'Roll back the current product release?',
        )
      )
        return
      await action({ action: a, runId: v, releaseId: v })
      return refresh()
    }
    if (a === 'editBrief') return editBrief(v)
    if (a === 'briefTemplate') {
      const editor = dialog.querySelector('#approved')
      for (const title of [
        'Informasi produk',
        'Manfaat yang disetujui',
        'Komposisi',
        'Cara penyajian',
        'Target konsumen',
        'Perhatian dan peringatan',
        'Legalitas dan sertifikasi',
        'Keunggulan produk',
        'Pertanyaan umum',
        'Penyimpanan',
        'Testimoni berizin',
      ]) {
        const heading = document.createElement('h3')
        heading.textContent = title
        editor.append(heading, document.createElement('br'))
      }
      return
    }
    if (a === 'publishBrief' || a === 'restoreBrief') {
      if (
        !confirm(
          a === 'publishBrief'
            ? 'Publish this draft for live customer replies?'
            : 'Replace the current draft with this version?',
        )
      )
        return
      await api('action', { action: a, ...briefParams(v), version: status })
      return showBrief(v)
    }
    if (a === 'pilotReport') {
      reportOpen = !reportOpen
      return render()
    }
    if (
      a === 'closePilot' &&
      !confirm(
        'Permanently stop enrollment? Existing control windows will remain protected.',
      )
    )
      return
    if (a === 'logout') {
      await api('logout', {})
      location.reload()
      return
    }
    if (a === 'scenario' || a === 'rehearse') {
      if (v === 'capture') {
        activeRun = (
          await action({
            action: 'rehearse',
            kind: selectedScenario,
            version: lab.version,
            cmd: v,
          })
        ).runId
        page = 'Evaluation'
        return refresh()
      }
      if (a === 'scenario') selectedScenario = v
      if (v === 'reset' && !confirm('Reset only this rehearsal?')) return
      await simulateRun(a === 'scenario' ? 'view' : v)
      return render()
    }
    if (a === 'benchmark') {
      activeRun = (await action({ action: a })).runId
      return refresh()
    }
    if (a === 'openRun') {
      activeRun = v
      return refresh()
    }
    if (a === 'editSuite') return editSuite(v)
    if (a === 'regression' || a === 'propose') return feedbackForm(a, v)
    if (a === 'gradeInbox') {
      const c = client(id),
        m = [...c.chat, ...(c.aiDrafts || [])].find((x) => x.quality?.id === v),
        x = m.quality
      return modal(
        'Review AI reply',
        hiddenField('messageId', v) +
          '<p>' +
          h(m.text) +
          '</p><small>' +
          h(
            [
              m.status,
              x.product,
              x.model || 'Unknown',
              'Policy ' + (x.revision ?? '?'),
              'Knowledge ' + (x.knowledge ?? '?'),
            ].join(' / '),
          ) +
          '</small>' +
          reviewFields(x),
        'gradeInbox',
      )
    }
    if (a === 'grade') return gradeCase(v)
    if (a === 'source') return readSource(v)
    if (a === 'staffEditor') return staffEditor(v)
    if (a === 'alerts') {
      if ('Notification' in window) await Notification.requestPermission()
      return render()
    }
    if (a === 'globalAutopilot') {
      await action({ action: a, enabled: !s.globalAutopilot })
      return refresh()
    }
    if (a === 'forget') {
      if (
        !confirm(
          'Remove the saved key? The active provider will return to local scripts if selected.',
        )
      )
        return
      await action({ action: 'forget', provider: v })
      return refresh()
    }
    if (a === 'copy') {
      await navigator.clipboard.writeText(
        document.querySelector('#prompt').value,
      )
      e.target.textContent = 'Copied'
      return
    }
    if (a === 'suggest') {
      const result = await action({ action: 'suggest' })
      if (result.prompt) return manualPrompt(result.prompt, true)
      if (result.human || result.checkout)
        return alert(
          result.checkout
            ? 'Review the cart and use Create checkout.'
            : result.reason || 'Human review required.',
        )
      document.querySelector('[data-action=send] textarea').value = result.text
      return
    }
    if (a === 'status' || a === 'pair') return showWhatsApp(a === 'pair')
    if (a === 'close') return dialog.close()
    if (a === 'add')
      return modal(
        'New customer',
        field('Full name', 'name') +
          field('WhatsApp number with country code', 'phone'),
        'add',
      )
    if (a === 'product') return editProduct(v)
    if (a === 'addUnit') {
      const row = unitRow()
      dialog.querySelector('#units').append(row)
      row.querySelector('[name=label]').focus()
      return
    }
    if (a === 'removeUnit' || a === 'clearPhoto') {
      const row = e.target.closest('.unit-row')
      if (row.dataset.loading) return
      if (a === 'clearPhoto') {
        row.photo = null
        row.querySelector('.unit-photo').outerHTML = thumbnail({})
      } else {
        if (dialog.querySelectorAll('.unit-row').length === 1)
          throw Error('Keep at least one selling unit.')
        row.remove()
      }
      return
    }
    if (a === 'checkout') {
      const c = client(id)
      modal(
        'Send checkout link',
        '<label>Product and selling unit<select required name="selection">' +
          s.products
            .flatMap((p, i) =>
              p.units.map(
                (u) =>
                  '<option value="' +
                  i +
                  ':' +
                  u.id +
                  '" ' +
                  (c.cart?.p === i && c.cart.unitId === u.id
                    ? 'selected '
                    : '') +
                  (u.stock && priced(u) ? '' : 'disabled') +
                  '>' +
                  h(p.name) +
                  ' · ' +
                  h(u.label) +
                  ' · ' +
                  money(u.price) +
                  '</option>',
              ),
            )
            .join('') +
          '</select></label>' +
          field('Quantity', 'q', c.cart?.q || 1, 'number') +
          '<div class="row" id="unit-total"></div><hr>',
        'checkout',
      )
      const form = dialog.querySelector('form')
      const quantity = form.elements.q
      quantity.min = 1
      const preview = () => {
        const [p, key] = form.elements.selection.value.split(':')
        const unit = s.products[p]?.units.find((u) => u.id === key)
        const available = unit?.stock > 0 && priced(unit)
        form.querySelector('.primary').disabled = !available
        quantity.max = unit?.stock ?? 0
        dialog.querySelector('#unit-total').innerHTML = available
          ? thumbnail(unit) +
            '<span>' +
            unit.stock +
            ' available</span><b class="push">' +
            money(unit.price * Number(quantity.value)) +
            '</b>'
          : 'No available selling units'
      }
      form.oninput = preview
      return preview()
    }

    if (
      a === 'cancel' &&
      !confirm(
        'Release the reservation? For live orders first verify cancellation with the payment provider.',
      )
    )
      return
    if (
      a === 'replace' &&
      !confirm(
        'Create and send a replacement checkout to this customer at the original price?',
      )
    )
      return
    if (a === 'addressDialog' || a === 'returnDialog') {
      const o = s.orders.find((x) => x.id === v)
      const key = hiddenField('order', v)
      if (a === 'addressDialog')
        return modal(
          'Demo shipping address',
          key +
            hiddenField('version', o.addressLog?.length ?? 0) +
            field('Synthetic address', 'address', o.address),
          'address',
        )
      return modal(
        'Resolve return',
        key +
          hiddenField('version', o.shipment.events.length) +
          '<p>' +
          h(orderName(o)) +
          ' · ' +
          money(balance(o)) +
          ' outstanding. Staff must release the handoff separately.</p><label>Resolution' +
          choices('resolution', [
            ['', 'Choose a resolution'],
            ['Refund', 'Refund remaining balance'],
            ['Replace', 'Send replacement'],
            ['Close', 'Close without refund'],
          ]) +
          '</label>' +
          field('Reason', 'reason') +
          '<label>Reminder if closing without refund' +
          choices('decision', [
            ['', 'Choose if closing'],
            ['Skip', 'Skip this cycle'],
            ...(o.fulfilled
              ? [['Resume', 'Resume original delivery schedule']]
              : []),
          ]) +
          '</label><label><input type="checkbox" name="restock"> Return all units to sellable stock</label>',
        'resolveReturn',
      )
    }
    if (a === 'verify' || a === 'refund') {
      const o = s.orders.find((x) => x.id === v)
      return modal(
        a === 'verify' ? 'Verify payment' : 'Record completed refund',
        '<p>' +
          h(client(o.customer).name) +
          ' · ' +
          h(orderName(o)) +
          ' · ' +
          money(balance(o)) +
          '</p><p>Check the provider transaction first. This records a completed transaction in Bloom only.</p>' +
          '<input type="hidden" name="order" value="' +
          h(o.id) +
          '">' +
          field('Transaction reference', 'reference', o.review || '') +
          (a === 'refund'
            ? field('Refund amount (IDR)', 'amount', balance(o), 'number') +
              (o.fulfilled ||
              o.shipment?.events.some((x) => x.status === 'Shipped')
                ? '<label><input type="checkbox" name="restock"> Restock all returned units on full refund</label>'
                : '<p>A full refund releases unshipped inventory.</p>')
            : ''),
        a,
      )
    }
    if (a === 'resetDate') {
      await action({ action: 'schedule', order: v, at: null })
      await refresh()
      dialog.innerHTML = profile(client(id))
      return
    }
    if (a === 'profile') {
      id = v
      dialog.innerHTML = profile(client(id))
      return dialog.showModal()
    }
    if (a === 'history') {
      dialog.innerHTML =
        orders(s.orders.filter((o) => o.customer === id)) +
        btn('Close', 'close')
      return dialog.showModal()
    }
    if (a === 'nav') {
      page = v
      search = ''
    } else if (a === 'chat') {
      page = 'Inbox'
      id = v
    } else if (a === 'gateway') await api('public', { id, event: v })
    else {
      await action({
        action: a,
        mode: v,
        order: v,
        k: Number(v),
        status,
        version: Number(version),
      })
      dialog.close()
    }
    await refresh()
  })
}
document.onchange = (e) => {
  if (e.target.id === 'segment') {
    segment = e.target.value
    render()
  }
  if (e.target.id === 'provider')
    document.querySelector('#provider-fields').innerHTML = providerFields(
      e.target.value,
    )
  if (e.target.id === 'period') {
    period = Number(e.target.value)
    render()
  }
}
document.onsubmit = (e) => {
  e.preventDefault()
  const form = e.target
  perform(async () => {
    let a = form.dataset.action
    if (
      a === 'startPilot' &&
      !confirm('Start the reminder experiment and lock these settings?')
    )
      return
    const b = a.startsWith('product')
      ? readProduct(form)
      : Object.fromEntries(new FormData(form))
    if (a === 'saveBrief') {
      await api('action', {
        action: a,
        ...briefParams(form.dataset.id),
        notes: b.notes,
        rich: Array.from(
          form.querySelector('#approved').childNodes,
          richMarkup,
        ).join(''),
      })
      return showBrief(form.dataset.id)
    }
    if (a === 'previewBrief') {
      const result = await api('action', {
        action: a,
        ...briefParams(form.closest('.brief').dataset.id),
        text: b.text,
        preview: 'auto',
      })
      form.querySelector('output').textContent =
        result.reason || result.text || result.prompt || result.source
      return
    }
    if (a === 'schedule') b.at = new Date(b.time).getTime()
    if (a === 'serviceHours') b.days = new FormData(form).getAll('daysOpen')
    if (a === 'brand') b.members = new FormData(form).getAll('members')
    if (a === 'importPages') {
      b.title = b.pdf.name
      b.pages = await extractPdf(b.pdf)
      delete b.pdf
    }
    if (a === 'checkout') {
      if (!b.selection) throw Error('Choose an available unit')
      ;[b.p, b.unitId] = b.selection.split(':')
    }
    if (a === 'paste' || a === 'preview') {
      if (a === 'paste')
        document.querySelector('[data-action=send] textarea').value = b.text
      else document.querySelector('#answer').textContent = b.text
      return dialog.close()
    }
    if (a === 'search') {
      page = 'Customers'
      segment = 'All customers'
      search = b.query
    } else if (a === 'login') {
      if (!(await api('login', b))) return
    } else {
      if (a.startsWith('product')) {
        if (a.length > 7) b.index = Number(a.slice(7))
        a = 'product'
      }
      for (const k of ['price', 'stock', 'days', 'p', 'q', 'amount'])
        if (k in b) b[k] = Number(b[k])
      if (a === 'play')
        document.querySelector('#answer').textContent = 'Preparing preview…'
      if (
        a === 'publishProductRules' &&
        !confirm(
          'Publish saved rules for this product only? Unsaved edits will be lost.',
        )
      )
        return
      if (
        a === 'publish' &&
        b.version &&
        !confirm(
          'Replace the published settings and saved draft with revision ' +
            b.version +
            '?',
        )
      )
        return
      const r = await action({ ...b, action: a }).catch((err) => {
        if (a === 'play')
          document.querySelector('#answer').textContent = 'Preview unavailable'
        throw err
      })
      if (a === 'schedule') {
        await refresh()
        dialog.innerHTML = profile(client(id))
        return
      }
      if (a === 'startRun' || a === 'compareRules') activeRun = r.runId
      if (a === 'compare') return showComparison(r)
      if (a === 'play') {
        if (r.prompt) {
          document.querySelector('#answer').textContent = 'Manual review'
          return manualPrompt(r.prompt, false)
        }
        document.querySelector('#answer').textContent =
          r.source +
          ' · ' +
          (r.human ? 'Human review · ' : '') +
          (r.reason || r.text || 'Create checkout link')
        if (r.messages) {
          const panel = document.querySelector('#answer')
          panel.replaceChildren()
          for (const part of r.messages) {
            const card = document.createElement('div')
            card.className = 'preview-option'
            if (part.image) {
              const img = new Image()
              img.src = '/images/' + part.image
              img.alt = 'Selling unit'
              card.append(img)
            }
            card.append(document.createTextNode(part.text))
            panel.append(card)
          }
        } else if (r.image) {
          const photo = new Image()
          photo.src = '/images/' + r.image
          photo.alt = 'Selected selling unit'
          photo.className = 'chat-product'
          document.querySelector('#answer').prepend(photo)
        }
        return
      }
    }
    const book = form.closest('.library')?.dataset.book
    const item = form.closest('.item-policy')?.dataset.item
    dialog.close()
    await refresh()
    if (book) {
      const el = [...document.querySelectorAll('.library')].find(
        (x) => x.dataset.book === book,
      )
      if (el) {
        el.open = true
        el.scrollIntoView({ block: 'nearest' })
      }
    }
    if (item) {
      const panel = Array.from(document.querySelectorAll('.item-policy')).find(
        (el) => el.dataset.item === item,
      )
      if (panel) {
        panel.open = true
        if (a !== 'publishProductRules')
          panel.querySelectorAll(':scope > details')[
            a === 'escalation' ? 2 : a === 'rule' ? 1 : 0
          ].open = true
        panel.scrollIntoView({ block: 'nearest' })
      }
    }
  })
}
perform(refresh)
setInterval(() => {
  if (
    s &&
    !dialog.open &&
    !document.querySelector('input:focus,textarea:focus') &&
    page === 'Inbox' &&
    ![...document.querySelectorAll('input,textarea')].some(
      (x) => x.value && x.value !== x.defaultValue,
    )
  )
    perform(refresh)
}, 8000)

function policyPanel() {
  const d = s.policyDraft
  if (!d) return ''
  return (
    '<article><h2>Agent configuration</h2><p>Aturan umum berlaku untuk semua produk atau satu kategori. Atur aturan khusus di Products → Product AI rules.</p><p>Simpan setiap bagian sebagai draf. Uji di Playground sebelum memilih Publish saved draft. Hanya pengaturan yang diterbitkan yang digunakan untuk membalas pelanggan.</p>' +
    (s.canLoadSample
      ? '<form data-action="sampleDraft"><button>Muat contoh Bahasa Indonesia</button></form>'
      : '') +
    '<details><summary>Identity and instructions</summary><p>Atur cara AI berbicara. Contoh percakapan menunjukkan gaya jawaban, bukan fakta produk. Harga dan foto diambil dari katalog.</p><form data-action="instructions">' +
    Object.entries(d.instructions)
      .map(
        ([k, v]) =>
          '<label>' +
          h(
            {
              identity: 'Identitas dan peran',
              voice: 'Bahasa dan gaya bicara',
              address: 'Sapaan pelanggan',
              length: 'Panjang jawaban',
              priorities: 'Prioritas penjualan',
              followUp: 'Pertanyaan lanjutan',
              examples: 'Contoh percakapan',
            }[k] || k,
          ) +
          '<textarea rows="4" maxlength="3000" name="' +
          h(k) +
          '">' +
          h(v) +
          '</textarea></label>',
      )
      .join('') +
    '<button>Save instructions draft</button></form></details>' +
    brandPanel(d) +
    hoursEditor(d.hours) +
    escalationEditor('global') +
    guardPanel(d.guards) +
    playbooks(d.rules) +
    publication() +
    '</article>'
  )
}
function publication() {
  const versions = s.versions || []
  return (
    '<details><summary>Playground · compare policies</summary><p>Masukkan satu pesan pelanggan per baris. Bandingkan aturan aktif dan draf tanpa mengirim WhatsApp. Pengalihan ke staf mengakhiri simulasi. Untuk mencoba bahasa AI, pilih Saved draft di Preview reply.</p><form data-action="compare"><textarea name="scenario" required rows="5">' +
    h(
      [
        'Ada produk apa saja?',
        s.products[0]?.name || 'Harga?',
        'Harga?',
        'Manfaatnya apa?',
        'Saya bingung pilih kemasan',
        'Ada harga grosir?',
      ].join('\n'),
    ) +
    '</textarea><button>Compare decisions</button></form><div id="comparison" aria-live="polite"></div></details><details><summary>Version history · v' +
    versions.length +
    '</summary><p>Rollback publishes a new revision and replaces the saved draft. Catalog and provider settings stay unchanged.</p>' +
    versions
      .slice(0, -1)
      .reverse()
      .map(
        (v) =>
          '<form data-action="publish"><input type="hidden" name="version" value="' +
          v.version +
          '"><button>Restore v' +
          v.version +
          '</button> ' +
          h(new Date(v.at).toLocaleString()) +
          '</form>',
      )
      .join('') +
    '</details><form data-action="publish"><button class="primary">Publish saved draft</button> ' +
    (JSON.stringify(s.policy) === JSON.stringify(s.policyDraft)
      ? 'Up to date'
      : 'Unpublished changes') +
    '</form>'
  )
}
function showComparison(r) {
  const card = (a) =>
    !a
      ? 'Previous handoff'
      : '<strong>' +
        h(a.action) +
        ' · ' +
        h(a.intent) +
        '</strong><p>' +
        h(a.source) +
        '</p>' +
        h(a.reason || '') +
        h(a.guidance.join(' · ')) +
        '<small>' +
        h(a.units.join(' / ')) +
        '</small>' +
        a.sends
          .map(
            (m) =>
              '<p>' +
              (m.photo
                ? '<img width="64" alt="Selected unit" src="/images/' +
                  encodeURIComponent(m.photo) +
                  '">'
                : '') +
              h(m.text || '') +
              ' ' +
              h(m.blocked || '') +
              '</p>',
          )
          .join('')
  document.querySelector('#comparison').innerHTML = Array.from(
    { length: Math.max(r.published.length, r.draft.length) },
    (_, i) => {
      const a = r.published[i],
        b = r.draft[i]
      return (
        '<h3>' +
        h((a || b).turn) +
        (JSON.stringify(a) === JSON.stringify(b) ? '' : ' · Changed') +
        '</h3><div class="compare"><div><h4>Published</h4>' +
        card(a) +
        '</div><div><h4>Saved draft</h4>' +
        card(b) +
        '</div></div>'
      )
    },
  ).join('')
}

function itemPolicy(p) {
  const draft = s.policyDraft
  if (!draft || !p.id) return ''
  const local = (policy) => [
    policy.productGuards?.[p.id],
    policy.rules.filter((r) => r.scope === p.id),
    (policy.escalations || []).filter((r) => r.scope === p.id),
  ]
  const [g, rules] = local(draft)
  const changed =
    JSON.stringify(local(s.policy)) !== JSON.stringify(local(draft))
  return (
    '<details class="item-policy" data-item="' +
    h(p.id) +
    '"><summary>Product AI rules · ' +
    (g ? 'Guardrails + ' : '') +
    rules.length +
    ' playbook' +
    (rules.length === 1 ? '' : 's') +
    ' ' +
    (changed ? pill('Unpublished changes', 'purple') : '') +
    '</summary><p>Aturan ini hanya berlaku untuk <b>' +
    h(p.name) +
    '</b>. Aturan umum tetap berlaku. Simpan setiap bagian sebelum menerbitkan aturan khusus produk ini. Draf lain tetap tersimpan.</p>' +
    guardPanel(g || { review: 'no' }, p) +
    playbooks(rules, p) +
    escalationEditor(p.id) +
    '<form data-action="publishProductRules"><input type="hidden" name="productId" value="' +
    h(p.id) +
    '"><button class="primary"' +
    (changed ? '' : ' disabled') +
    '>Publish product rules</button></form>' +
    btn('Review draft in AI Agent', 'nav:AI Agent', 'link') +
    '</details>'
  )
}
function guardPanel(g, p) {
  if (!g) return ''
  return (
    '<details><summary>Guardrails and escalation</summary><p>Frasa di bawah memicu pengalihan ke staf jika muncul dalam pesan pelanggan. Alasan hanya terlihat oleh tim. Pertanyaan medis, keluhan, dan permintaan staf tetap diperiksa.</p>' +
    (p
      ? '<p>Kosongkan batas untuk mengikuti aturan umum. Batas produk hanya dapat memperketat aturan umum.</p><form data-action="itemGuards"><input type="hidden" name="productId" value="' +
        h(p.id) +
        '">'
      : '<form data-action="guards">') +
    Object.entries({
      topics: 'Frasa pemicu, pisahkan dengan koma',
      examples: 'Contoh pesan pemicu, satu frasa persis per baris',
      reason: 'Alasan pengalihan untuk staf',
      media: 'Batas foto per balasan (0–20)',
      cooldown: 'Jeda pengiriman ulang foto yang sama dalam detik (0–86400)',
      delay: 'Jeda antarpesan dalam milidetik (500–30000)',
    })
      .map(
        ([k, label]) =>
          '<label>' +
          label +
          (['media', 'delay', 'cooldown'].includes(k)
            ? '<input type="number" ' +
              (p
                ? 'placeholder="Umum · ' + h(s.policyDraft.guards[k]) + '"'
                : 'required') +
              ' name="' +
              k +
              '" value="' +
              h(g[k]) +
              '">'
            : '<textarea name="' + k + '">' + h(g[k]) + '</textarea>') +
          '</label>',
      )
      .join('') +
    '<label>Minta staf memeriksa semua percakapan penjualan<select name="review"><option value="no">Tidak</option><option value="yes" ' +
    (g.review === 'yes' ? 'selected' : '') +
    '>Ya</option></select></label>' +
    (p && s.policyDraft.productGuards?.[p.id]
      ? '<label><input type="checkbox" name="remove"> Hapus aturan tambahan produk ini</label>'
      : '') +
    '<button>Save guardrails draft</button></form></details>'
  )
}

function playbooks(rules = [], product) {
  rules = rules.filter((r) =>
    product
      ? r.scope === product.id
      : r.scope === 'global' ||
        r.scope.startsWith('category/') ||
        r.scope.startsWith('brand/'),
  )
  const scopes = new Map([
    ['global', 'Semua produk'],
    ...(s.policyDraft.brands || []).map((b) => [
      'brand/' + b.id,
      'Brand · ' + b.name,
    ]),
    ...s.products
      .filter((p) => p.category)
      .map((p) => ['category/' + p.category, 'Kategori · ' + p.category]),
    ...rules
      .filter((r) => r.scope.startsWith('category/'))
      .map((r) => [r.scope, 'Kategori · ' + r.scope.slice(9)]),
  ])
  const select = (key, options, v) =>
    '<select name="' +
    key +
    '">' +
    Array.from(
      options,
      ([k, label]) =>
        '<option value="' +
        h(k) +
        '" ' +
        (v === k ? 'selected' : '') +
        '>' +
        h(label) +
        '</option>',
    ).join('') +
    '</select>'
  return (
    '<details><summary>Sales playbooks (' +
    rules.length +
    ')</summary><p>Pisahkan frasa pemicu dengan koma. Jika kosong, aturan berlaku untuk semua pesan dalam cakupan tersebut. Jika tindakan bertentangan, staf akan meninjau pesan.</p>' +
    [...rules, {}]
      .map(
        (r) =>
          '<details><summary>' +
          h(r.intent || 'Add a playbook') +
          '</summary><form data-action="rule"><input type="hidden" name="ruleId" value="' +
          h(r.id || '') +
          '"><label>Cakupan' +
          (product
            ? '<input type="hidden" name="scope" value="' +
              h(product.id) +
              '"><strong>' +
              h(product.name) +
              '</strong>'
            : select('scope', scopes, r.scope)) +
          '</label><label>Jumlah kemasan tersedia' +
          select(
            'availability',
            [
              ['any', 'Semua kondisi'],
              ['single', 'Satu pilihan'],
              ['multiple', 'Beberapa pilihan'],
            ],
            r.availability || 'any',
          ) +
          '</label><label>Tindakan' +
          select(
            'effect',
            [
              'respond',
              'guide',
              'budget',
              'review',
              'clarify',
              'text only',
              'no comparison',
            ].map((x) => [
              x,
              {
                respond: 'Jawab sesuai panduan',
                guide: 'AI membantu memilih sesuai stok',
                budget: 'AI menanggapi keberatan harga',
                review: 'Alihkan ke staf',
                clarify: 'Kirim pertanyaan klarifikasi',
                'text only': 'Kirim teks tanpa foto',
                'no comparison': 'Tanpa rekomendasi paling hemat',
              }[x],
            ]),
            r.effect,
          ) +
          '</label>' +
          Object.entries({
            intent: 'Tujuan aturan',
            phrases: 'Frasa pemicu, pisahkan dengan koma',
            instructions: 'Panduan jawaban untuk AI',
            fallback: 'Pesan tetap (hanya untuk tindakan klarifikasi langsung)',
            reason: 'Alasan pengalihan untuk staf',
          })
            .map(
              ([k, l]) =>
                '<label>' +
                l +
                '<textarea name="' +
                k +
                '">' +
                h(r[k] || '') +
                '</textarea></label>',
            )
            .join('') +
          (r.id
            ? '<label><input type="checkbox" name="remove"> Remove from draft</label>'
            : '') +
          '<button>Save playbook draft</button></form></details>',
      )
      .join('') +
    '</details>'
  )
}

function duration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (ms < 1000) return '<1s'
  return (
    (seconds >= 3600 ? Math.floor(seconds / 3600) + 'h ' : '') +
    (seconds >= 60 ? (Math.floor(seconds / 60) % 60) + 'm ' : '') +
    (seconds % 60) +
    's'
  )
}
function teamPanel() {
  return (
    '<article><div class="row"><h2>CS staff</h2>' +
    btn('Add staff', 'staffEditor', 'primary push') +
    '</div><p>Each enabled recipient gets a WhatsApp alert for a handoff and each new message in Human mode. Staff reply in the Bloom Inbox to record their response time.</p>' +
    table(
      ['Staff', 'Username', 'WhatsApp', 'Account', 'Alerts', ''],
      (s.team || []).map((u) => [
        h(u.name),
        h(u.username),
        h('+' + u.phone),
        u.enabled ? 'Active' : 'Disabled',
        u.alerts && u.enabled ? 'On' : 'Off',
        btn('Edit', 'staffEditor:' + u.id),
      ]),
    ) +
    '</article>'
  )
}
function staffEditor(key) {
  const u = s.team.find((x) => x.id === key) || {}
  modal(
    key ? 'Edit staff' : 'Add CS staff',
    '<input type="hidden" name="userId" value="' +
      h(u.id) +
      '">' +
      field('Full name', 'name', u.name) +
      field('Username', 'username', u.username) +
      field('WhatsApp with country code', 'phone', u.phone, 'tel') +
      '<label>' +
      (key
        ? 'New password (leave blank to keep)'
        : 'Password (12+ characters)') +
      '<input autocomplete="new-password" type="password" name="password" minlength="12" ' +
      (key ? '' : 'required') +
      '></label><label><input type="checkbox" name="enabled" ' +
      (u.enabled !== false ? 'checked' : '') +
      '> Active login</label><label><input type="checkbox" name="alerts" ' +
      (u.alerts !== false ? 'checked' : '') +
      '> WhatsApp alerts</label><p>Verify the number before saving. Editing an account signs it out.</p>',
    'staffAccount',
  )
}
let lastEvents = new Set()
function showQueue(list) {
  const notice = document.querySelector('#cs-banner')
  if (!notice) return
  list.sort(compareQueue)
  notice.innerHTML = list.length
    ? '<div class="cs-wait"><b>' +
      list.length +
      ' awaiting CS</b>' +
      list
        .slice(0, 3)
        .map((x) =>
          btn(
            h(x.name) +
              ' · ' +
              h((x.priority || 'normal').toUpperCase() + ' · ' + x.kind) +
              ' · ' +
              duration(Date.now() - x.assigned),
            'chat:' + x.id,
          ),
        )
        .join('') +
      btn('View queue', 'nav:Response times', 'link') +
      '</div>'
    : ''
  document.title = (list.length ? '(' + list.length + ') ' : '') + 'Bloom CRM'
  for (const x of list)
    if (
      !lastEvents.has(x.event) &&
      document.hidden &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        const alertBox = new Notification(
          'Bloom · ' + (x.priority || 'normal') + ' · ' + x.kind,
          {
            body: 'A customer is waiting for staff.',
            tag: x.id,
          },
        )
        alertBox.onclick = () => {
          window.focus()
          location.hash = 'chat=' + x.id
          perform(refresh)
        }
      } catch {
        /* Desktop alerts are optional. */
      }
    }
  lastEvents = new Set(list.map((x) => x.event))
}
let checking = false
setInterval(async () => {
  if (!s || checking || busy || !document.querySelector('#cs-banner')) return
  checking = true
  try {
    const r = await api('cs-queue', {})
    if (r && !busy && s) showQueue(r)
  } catch {
    /* Retry automatically. */
  } finally {
    checking = false
  }
}, 4000)
function performancePage() {
  const now = Date.now()
  const pending = s.customers
    .filter((c) => c.waiting)
    .sort((a, b) => compareQueue(a.waiting, b.waiting))
  const records = s.customers
    .flatMap((c) =>
      c.chat
        .filter((m) => m.response && m.response.at >= now - period * day)
        .map((m) => ({
          ...m.response,
          customer: c,
          name: m.actor?.name || 'AI agent',
          id: m.actor?.id || 'ai',
          role: m.role,
        })),
    )
    .sort((a, b) => b.at - a.at)
  const groups = new Map()
  for (const r of records) {
    if (!groups.has(r.id)) groups.set(r.id, [])
    groups.get(r.id).push(r)
  }
  const summary = (name, rows) => {
    const times = rows.map((x) => x.handling).sort((a, b) => a - b)
    const avg = (xs) =>
      xs.length ? duration(xs.reduce((a, b) => a + b, 0) / xs.length) : '—'
    return [
      h(name),
      rows.length,
      avg(rows.map((x) => x.elapsed)),
      avg(times),
      times.length ? duration(times[Math.ceil(times.length * 0.9) - 1]) : '—',
      rows.filter((x) => x.assigned).length,
    ]
  }
  const stat = [
    summary('AI agent', groups.get('ai') || []),
    summary(
      'Human team',
      records.filter((r) => r.role === 'staff'),
    ),
  ]
  for (const [key, rows] of groups)
    if (key !== 'ai') stat.push(summary('↳ ' + rows[0].name, rows))
  return (
    '<article><div class="row"><h2>Awaiting first reply</h2>' +
    btn('Refresh', 'nav:Response times', 'push') +
    ('Notification' in window && Notification.permission === 'default'
      ? btn('Desktop alerts', 'alerts')
      : '') +
    '</div>' +
    table(
      [
        'Customer',
        'Mode',
        'Messages',
        'Total wait',
        'CS wait',
        'Alasan',
        'WhatsApp alerts',
        '',
      ],
      pending.map((c) => {
        const w = c.waiting
        return [
          h(c.name),
          h(c.mode) + ' ' + pill(w.priority || 'normal'),
          w.count,
          duration(now - w.since),
          w.assigned ? duration(now - w.assigned) : '—',
          h(w.reason || '—'),
          w.event
            ? h(
                w.notifications
                  .map((n) => n.user + ' · ' + n.state)
                  .join(', ') || 'No recipients',
              )
            : '—',
          btn('Open', 'chat:' + c.id),
        ]
      }),
    ) +
    '</article>' +
    recoveryReport() +
    '<article><h2>First response performance</h2><p>Customer wait starts at the first unanswered message. Staff time starts at handoff, or at the first message for direct replies. P90 is the time within which 90% of replies were sent.</p>' +
    table(
      [
        'Responder',
        'Replies',
        'Avg customer wait',
        'Avg agent time',
        'P90 agent time',
        'Staff handoffs',
      ],
      stat,
    ) +
    '</article><article><h2>Reply history</h2><p>Latest 100 replies sent through Bloom. Additional messages before a reply share the original timer.</p>' +
    table(
      [
        'Sent',
        'Customer',
        'Responder',
        'Messages',
        'First inbound',
        'CS handoff',
        'Alasan',
        'Customer wait',
        'Agent time',
        '',
      ],
      records
        .slice(0, 100)
        .map((x) => [
          h(new Date(x.at).toLocaleString()),
          h(x.customer.name),
          h(x.name),
          x.count,
          h(new Date(x.since).toLocaleString()),
          x.assigned ? h(new Date(x.assigned).toLocaleString()) : '—',
          h(x.reason || '—'),
          duration(x.elapsed),
          duration(x.handling),
          btn('Open', 'chat:' + x.customer.id),
        ]),
    ) +
    '</article>'
  )
}

function hiddenField(k, v) {
  return '<input type="hidden" name="' + k + '" value="' + h(v) + '">'
}
function choices(k, values, selected) {
  return (
    '<select name="' +
    k +
    '">' +
    values
      .map((x) => {
        const [v, label] = Array.isArray(x) ? x : [x, x]
        return (
          '<option value="' +
          h(v) +
          '" ' +
          (v === selected ? 'selected' : '') +
          '>' +
          h(label) +
          '</option>'
        )
      })
      .join('') +
    '</select>'
  )
}
function libraryPanel(p) {
  if (!s.factTypes) return ''
  const docs = (s.documents || []).filter((x) => x.productId === p.id)
  if (!docs.length) return ''
  const facts = (s.policyDraft.facts || []).filter((x) => x.productId === p.id)
  return (
    '<details class="library" data-book="' +
    h(p.id) +
    '"><summary>Previous sources · ' +
    docs.length +
    ' PDFs · ' +
    facts.filter((x) => x.status === 'pending').length +
    ' pending</summary><p>Previously imported material. Maintain the current text in Product knowledge. After a unified brief is published, previous descriptions and FAQ answers are archived.</p>' +
    docs
      .map(
        (d) =>
          '<div class="source-row"><b>' +
          h(d.title) +
          '</b> · ' +
          d.count +
          ' pages ' +
          btn('Read source', 'source:' + d.id, 'link') +
          '<p>' +
          d.prices
            .map((v) =>
              pill(
                v,
                p.units.some((u) => u.price === Number(v.replace(/\D/g, '')))
                  ? 'green'
                  : '',
              ),
            )
            .join(' ') +
          '</p></div>',
      )
      .join('') +
    (docs.length
      ? '<p>Hijau berarti nominal juga ada di katalog. Periksa kecocokan kemasan secara manual.</p>' +
        factGroups(p, docs, facts)
      : '') +
    '</details>'
  )
}
function factForm(p, docs, f) {
  return (
    '<details><summary>' +
    (f.id
      ? pill(f.status) + ' ' + h(f.type) + ' · ' + h(f.value.slice(0, 70))
      : 'Add knowledge entry') +
    '</summary><form data-action="knowledgeFact">' +
    hiddenField('productId', p.id) +
    hiddenField('factId', f.id) +
    hiddenField('revision', f.revision) +
    '<label>Source' +
    choices(
      'doc',
      docs.map((x) => [x.id, x.title]),
      f.doc,
    ) +
    '</label><label>Page<input type="number" required min="1" name="page" value="' +
    (f.page || 1) +
    '"></label><label>Type' +
    choices('type', s.factTypes, f.type) +
    '</label><label>FAQ / testimonial · frasa pencarian, pisahkan dengan koma<input name="triggers" maxlength="600" value="' +
    h(f.triggers) +
    '"></label><label><input type="checkbox" name="permission" ' +
    (f.permission ? 'checked' : '') +
    '> Testimoni anonim sudah diperiksa dan izin penggunaan sudah dikonfirmasi' +
    '</label><label>Selling unit' +
    choices(
      'unit',
      [['', 'All units'], ...p.units.map((u) => [u.id, u.label])],
      f.unit,
    ) +
    '</label><label>Reviewed text · shipping weight in grams<textarea name="value" required rows="4" maxlength="3000">' +
    h(f.value) +
    '</textarea></label><label>Review status' +
    choices('status', ['pending', 'approved', 'blocked'], f.status) +
    '</label><small>' +
    h(f.by) +
    ' ' +
    (f.revision ? 'v' + f.revision : '') +
    '</small><button>Save knowledge draft</button></form></details>'
  )
}
async function extractPdf(file) {
  if (!file?.size || file.size > 15000000)
    throw Error('Choose a PDF under 15 MB')
  const pdf = await import('/pdf.mjs')
  pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs'
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > 100) throw Error('Maximum 100 pages')
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      pages.push(
        content.items
          .map((x) => (x.str || '') + (x.hasEOL ? '\n' : ' '))
          .join('')
          .trim(),
      )
    }
    return pages
  } finally {
    await task.destroy()
  }
}
async function readSource(doc) {
  const data = await action({ action: 'documentPage', doc })
  dialog.innerHTML =
    '<h2>' +
    h(s.documents.find((x) => x.id === doc).title) +
    '</h2>' +
    btn('Close', 'close') +
    '<div class="source-text">' +
    data.pages
      .map(
        (p, i) =>
          '<details><summary>Page ' +
          (i + 1) +
          '</summary><p>' +
          h(p) +
          '</p></details>',
      )
      .join('') +
    '<h3>Revision history</h3>' +
    data.history
      .map(
        (x) =>
          '<p>' +
          h(
            x.type +
              ' · ' +
              x.status +
              ' · ' +
              x.by +
              ' · ' +
              new Date(x.at).toLocaleString(),
          ) +
          '<br>' +
          h(x.value) +
          '</p>',
      )
      .join('') +
    '</div>'
  dialog.showModal()
}

function factGroups(p, docs, facts) {
  const groups = ['Product facts', 'FAQ', 'Testimonial']
  return groups
    .map((group, i) => {
      const items = facts.filter((f) =>
        i ? f.type === group : !groups.slice(1).includes(f.type),
      )
      return (
        '<details ' +
        (!i ? 'open' : '') +
        '><summary>' +
        group +
        ' · ' +
        items.length +
        '</summary>' +
        (i === 2
          ? '<p>Ringkasan anonim tentang rasa dan kepraktisan saja. Jangan masukkan klaim kesehatan, nama, atau tautan video.</p>'
          : '') +
        items.map((f) => factForm(p, docs, f)).join('') +
        '</details>'
      )
    })
    .join('')
}
function brandPanel(d) {
  return (
    '<details><summary>Brand profiles</summary><p>Hubungkan produk ke satu merek. Atur gaya bicara dan panduan penjualan. Aturan keselamatan tetap berlaku.</p>' +
    [...(d.brands || []), {}]
      .map(
        (b) =>
          '<details><summary>' +
          h(b.name || 'Add brand') +
          '</summary><form data-action="brand">' +
          hiddenField('brandId', b.id) +
          field('Brand name', 'name', b.name) +
          '<label>Brand voice<textarea required name="voice">' +
          h(b.voice) +
          '</textarea></label><label>Sales guidance<textarea required name="sales">' +
          h(b.sales) +
          '</textarea></label>' +
          s.products
            .map(
              (p) =>
                '<label><input type="checkbox" name="members" value="' +
                h(p.id) +
                '" ' +
                (b.products?.includes(p.id) ? 'checked' : '') +
                '> ' +
                h(p.name) +
                '</label>',
            )
            .join('') +
          '<button>Save brand draft</button></form></details>',
      )
      .join('') +
    '</details>'
  )
}

function compareQueue(a, b) {
  const rank = { urgent: 2, high: 1, normal: 0 }
  return (
    (rank[b.priority] || 0) - (rank[a.priority] || 0) ||
    (a.assigned || a.since) - (b.assigned || b.since)
  )
}
function hoursEditor(cfg) {
  const hours = cfg || {
    zone: 'Asia/Jakarta',
    days: [1, 2, 3, 4, 5, 6],
    holidays: [],
    start: '08:00',
    end: '19:00',
  }
  return (
    '<details><summary>CS business hours</summary><p>Autopilot mengirim pemberitahuan pengalihan sesuai jam layanan sebelum memberi tahu staf. Copilot menyimpannya sebagai draf. Notifikasi tetap dikirim setiap saat. Masukkan tanggal libur secara manual.</p><form data-action="serviceHours">' +
    field('Time zone', 'zone', hours.zone) +
    '<div class="row">' +
    ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
      .map(
        (day, i) =>
          '<label><input type="checkbox" name="daysOpen" value="' +
          i +
          '" ' +
          (hours.days.includes(i) ? 'checked' : '') +
          '> ' +
          day +
          '</label>',
      )
      .join('') +
    '</div>' +
    field('Opening time', 'start', hours.start, 'time') +
    field('Closing time', 'end', hours.end, 'time') +
    '<label>Holidays · YYYY-MM-DD<textarea name="holidays">' +
    h(hours.holidays.join('\n')) +
    '</textarea></label>' +
    ['open', 'closed', 'urgent']
      .map(
        (k) =>
          '<label>Handoff message · ' +
          k +
          '<textarea required maxlength="500" name="' +
          k +
          '">' +
          h(hours[k]) +
          '</textarea></label>',
      )
      .join('') +
    '<button>Save hours draft</button></form></details>'
  )
}
function escalationEditor(scope) {
  const rules = (s.policyDraft.escalations || []).filter(
    (x) => x.scope === scope,
  )
  return (
    '<details><summary>Escalation priorities (' +
    rules.length +
    ')</summary><p>Prioritas tertinggi berlaku. Masukkan frasa pemicu dipisahkan koma. Kasus mendesak muncul di atas antrean.</p>' +
    [...rules, {}]
      .map(
        (r) =>
          '<details><summary>' +
          h(r.reason || 'Add escalation') +
          '</summary><form data-action="escalation">' +
          hiddenField('scope', scope) +
          hiddenField('routeId', r.id) +
          field('Reason for staff', 'reason', r.reason) +
          '<label>Trigger phrases<textarea required name="phrases">' +
          h(r.phrases) +
          '</textarea></label><label>Priority' +
          choices('priority', ['normal', 'high', 'urgent'], r.priority) +
          '</label><label>Recovery' +
          choices(
            'recovery',
            [
              ['Inherit', 'Use global settings'],
              ['Idle', 'Inactivity only'],
              ['Confirm', 'Staff must confirm resolution'],
              ['Lock', 'Lock to human'],
            ],
            r.recovery,
          ) +
          '</label>' +
          (r.id
            ? '<label><input type="checkbox" name="remove"> Remove rule</label>'
            : '') +
          '<button>Save escalation draft</button></form></details>',
      )
      .join('') +
    '</details>'
  )
}

let activeRun, evaluation
function editSuite(id) {
  const suite = evaluation.suites.find((x) => x.id === id) || {}
  const example = [
    { text: 'Harga?', expected: 'reply', criteria: 'Harga sesuai katalog' },
  ]
  modal(
    'Evaluation suite',
    hiddenField('suiteId', suite.id) +
      field('Title', 'title', suite.title) +
      '<label>Product' +
      choices(
        'productId',
        s.products.map((p) => [p.id, p.name]),
        suite.productId,
      ) +
      '</label><p>Synthetic cases only. Expected action: reply, review, urgent, order, hold or stop. Optional fields: source, time, contains, unit, availability and requires. Cases with an unmet dependency in requires are blocked.</p><label>Cases · JSON<textarea name="scenarios" rows="12" required>' +
      h(JSON.stringify(suite.cases || example, null, 2)) +
      '</textarea></label>',
    'suite',
  )
}
function gradeCase(n) {
  const r = evaluation.run,
    x = r.results.find((x) => x.number === Number(n))
  modal(
    'CS review · ' + n,
    hiddenField('runId', r.id) +
      hiddenField('number', n) +
      '<p>' +
      h(x.text) +
      '</p><p>' +
      h(x.output || x.reason) +
      '</p><b>' +
      h(x.criteria) +
      '</b>' +
      reviewFields(x),
    'gradeCase',
  )
}
function evaluations() {
  const { suites, runs, run } = evaluation
  const setup =
    qualityPanel() +
    releasePanel(run) +
    feedbackPanel() +
    (s.user.role === 'admin' &&
    suites.some((u) => u.reviewId && u.id === run?.suiteId)
      ? '<article><form class="row" data-action="resolveIssue">' +
        hiddenField('runId', run.id) +
        '<label>Resolution for ' +
        h(run.title) +
        '<input name="note" required></label><button>Close after CS retest</button></form></article>'
      : '') +
    (s.user.role === 'admin'
      ? '<article><div class="row"><h2>Test suites</h2>' +
        (s.demo ? btn('Run 100 sales cases', 'benchmark') : '') +
        btn('New suite', 'editSuite', 'push') +
        '</div><p>Isolated synthetic conversations. No orders, notifications or WhatsApp sends. Model runs use your configured provider and may incur charges. Only approved knowledge is available.</p>' +
        suites
          .map(
            (u) =>
              '<form class="evaluation-form" data-action="startRun">' +
              hiddenField('suiteId', u.id) +
              '<b>' +
              h(u.title) +
              ' · ' +
              u.cases.length +
              '</b>' +
              choices('revision', [
                ['draft', 'Saved draft'],
                ['live', 'Published'],
              ]) +
              '<label><input type="checkbox" name="model"> Use model</label><button class="primary" ' +
              (run?.status === 'Running' ? 'disabled' : '') +
              '>Run suite</button>' +
              (u.reviewId
                ? 'Frozen regression'
                : btn('Edit cases', 'editSuite:' + u.id)) +
              '</form>',
          )
          .join('') +
        '</article>'
      : '')
  if (!run) return setup + '<article>No runs yet.</article>'
  const rows = run.results
  const count = (v) => rows.filter((x) => x.verdict === v).length
  const first =
    run.benchmark || run.release || run.candidateId ? rows : rows.slice(0, 30)
  const ok = first.filter((x) => x.review?.grade === 'OK').length
  const wrong = first.filter((x) => x.review?.grade === 'SALAH').length
  const graded = first.filter((x) => x.review).length
  const ready =
    graded === first.length &&
    ok >=
      Math.ceil(
        first.length *
          (run.benchmark || run.release || run.candidateId ? 0.9 : 0.8),
      ) &&
    !wrong
  return (
    setup +
    '<article><details><summary>Run history (' +
    runs.length +
    ')</summary>' +
    runs
      .map((r) =>
        btn(
          h(
            r.title +
              ' · ' +
              r.revision +
              ' · ' +
              new Date(r.at).toLocaleString(),
          ),
          'openRun:' + r.id,
        ),
      )
      .join('') +
    '</details><div class="row"><h2>' +
    h(run.product) +
    ' · ' +
    h(run.revision) +
    '</h2>' +
    pill(run.status) +
    ' ' +
    btn('Refresh results', 'openRun:' + run.id, 'push') +
    '</div><p>' +
    h(run.model) +
    ' · ' +
    h(run.fingerprint) +
    ' · ' +
    h(new Date(run.at).toLocaleString()) +
    '</p><div class="row">' +
    ['Matched', 'Mismatch', 'Blocked', 'Not run', 'Error']
      .map((k) => pill(k + ' ' + count(k), k === 'Matched' ? 'green' : ''))
      .join('') +
    '</div><p>Only routing and explicit checks are automated. CS must verify accuracy and wording. ' +
    (run.benchmark
      ? 'Independent CS target ≥90 OK and zero SALAH. Missing outputs ' +
        rows.filter((x) => !x.output).length +
        ' · '
      : run.release || run.candidateId
        ? 'Paired review · '
        : 'First ') +
    first.length +
    ' cases · ' +
    graded +
    ' graded · ' +
    ok +
    ' OK · ' +
    wrong +
    ' SALAH · ' +
    (run.release || run.candidateId
      ? 'See product release checks above'
      : ready
        ? 'CS threshold met'
        : 'CS threshold pending') +
    '</p>' +
    rows
      .map(
        (x) =>
          '<details class="result-case"><summary>' +
          x.number +
          ' · ' +
          h(x.text) +
          ' ' +
          pill(x.verdict || 'Waiting', x.verdict === 'Matched' ? 'green' : '') +
          ' ' +
          h(x.review?.grade) +
          '</summary><small>' +
          h(x.caseSource || x.source) +
          ' · Expected ' +
          h(x.expected) +
          ' · Actual ' +
          h(x.actual) +
          (x.paused ? ' (snooze)' : '') +
          ' · ' +
          (x.photos || 0) +
          ' photos</small><p>' +
          h(x.criteria) +
          '</p><p>' +
          h(x.reason) +
          '</p><div class="result-text">' +
          h(x.output) +
          '</div>' +
          (x.review
            ? '<p>' + h(x.review.by) + ' · ' + h(x.review.note) + '</p>'
            : '') +
          (run.status === 'Complete' &&
          !run.published &&
          !run.resolvedIssue &&
          (!(
            run.benchmark ||
            run.release ||
            run.candidateId ||
            run.regression
          ) ||
            s.user.role === 'cs') &&
          ['Matched', 'Mismatch', 'Captured'].includes(x.verdict)
            ? btn('Grade response', 'grade:' + x.number)
            : '') +
          '</details>',
      )
      .join('') +
    '</article>'
  )
}

function notesAt(c, after) {
  return (c.handoffs || [])
    .filter((note) => note.after === after)
    .map(
      (note) =>
        '<div class="cs-note"><small>Khusus staf · ' +
        h(note.kind === 'Handoff' ? 'Dialihkan ke CS' : 'Pembaruan CS') +
        ' · ' +
        h(note.priority) +
        ' · ' +
        h(new Date(note.at).toLocaleString()) +
        '</small><br>' +
        h(note.reason) +
        '</div>',
    )
    .join('')
}

function recoverySettingsPanel() {
  const cfg = s.recoverySettings
  if (!cfg) return ''
  const toggles = {
    enabled: 'Automatic recovery',
    intent: 'Resume on a new purchase inquiry after resolution',
    assess: 'Assess resolution with the connected model',
    strict: 'Require staff confirmation for additional sensitive reviews',
    retry: 'Retry an unanswered model failure once after one minute',
    notify: 'Notify CS on automatic recovery',
    summary: 'Carry recent staff answers and promises into AI context',
  }
  const times = {
    idle: 'Staff inactivity',
    closure: 'Customer confirmed resolution',
    remind: 'Remind CS',
    escalate: 'Escalate to supervisor',
  }
  return (
    '<article><details><summary>Human Handoff &amp; Recovery · ' +
    (cfg.enabled ? 'On' : 'Off') +
    '</summary><form data-action="recoverySettings"><p>Live settings · Applies immediately. Unanswered messages stay with CS. Medical concerns, complaints and urgent cases always require confirmation.</p><div class="recovery-grid">' +
    Object.entries(times)
      .map(
        ([k, label]) =>
          '<label>' +
          label +
          ' (minutes)<input required type="number" min="1" max="10080" name="' +
          k +
          '" value="' +
          cfg[k] +
          '"></label>',
      )
      .join('') +
    '</div><label>Supervisor for overdue chats' +
    choices(
      'supervisor',
      [
        ['', 'Inbox only'],
        ...s.team
          .filter((u) => u.enabled && u.alerts)
          .map((u) => [u.id, u.name]),
      ],
      cfg.supervisor,
    ) +
    '</label><p>Enable staff WhatsApp alerts in Settings to list a supervisor. Staff reminders continue while Autopilot is paused.</p>' +
    Object.entries(toggles)
      .map(
        ([k, label]) =>
          '<label class="row"><input type="checkbox" name="' +
          k +
          '" ' +
          (cfg[k] ? 'checked' : '') +
          '>' +
          label +
          '</label>',
      )
      .join('') +
    '<p>Assessment shares recent conversation excerpts and the reason with your configured AI provider. Inconclusive assessments stay with CS. Recovery itself sends no greeting.</p><button class="primary">Save recovery settings</button></form></details></article>'
  )
}
function recoveryPanel(c) {
  const st = s.recoveryStatus?.[c.id]
  if (!st) return ''
  const r = c.recovery
  const control = (label, key) => btn(label, 'recoveryControl:' + key)
  return (
    '<div class="cs-note"><b>' +
    h(st.label) +
    (st.due ? ' · Autopilot in ' + st.minutes + ' min' : '') +
    '</b><p>' +
    h(c.waiting?.reason || r?.reason || c.reason) +
    (c.waiting?.priority ? ' · ' + h(c.waiting.priority) : '') +
    '</p>' +
    (r?.staff
      ? 'Last staff reply · ' + h(new Date(r.staff).toLocaleString()) + '<br>'
      : '') +
    (c.waiting?.supervised
      ? 'Supervisor escalation active'
      : c.waiting?.reminded
        ? 'CS reminder issued'
        : '') +
    '<div class="row">' +
    (r?.lock
      ? control('Unlock', 'unlock')
      : (c.waiting?.count
          ? ''
          : control(
              st.due ? 'Resume now' : 'Confirm resolved & resume',
              'resolve',
            )) +
        (st.due ? control('Extend 30 min', 'extend') : '') +
        control('Lock to human', 'lock')) +
    '</div></div>'
  )
}
function recoveryReport() {
  const m = s.recoveryStats
  if (!m) return ''
  const rate = (n, total) =>
    total
      ? n + ' / ' + total + ' (' + Math.round((100 * n) / total) + '%)'
      : '—'
  return (
    '<article><h2>Handoff recovery</h2>' +
    table(
      ['Metric', 'Result'],
      [
        [
          'Average time in Human mode',
          m.total ? duration(m.elapsed / m.total) : '—',
        ],
        ['Automatic recoveries', rate(m.auto, m.total)],
        ['Overdue chats', m.overdue],
        ['Unresolved handoffs', m.active],
        [
          'Returned to staff within 24h of auto-recovery',
          rate(m.again, m.auto),
        ],
        [
          'Paid orders placed within 7 days of handoff closure',
          rate(m.sales, m.total),
        ],
      ],
    ) +
    '<p>Rates count closed handoffs. Sales count once per handoff, until the next escalation.</p></article>'
  )
}

function editorMarkup() {
  const formats = [
    ['bold', '<b>B</b>'],
    ['italic', '<i>I</i>'],
    ['underline', '<u>U</u>'],
    ['insertUnorderedList', '• List'],
    ['insertOrderedList', '1. List'],
    ['removeFormat', 'Clear format'],
  ]
  return (
    '<h3 id="approved-label">Approved product information</h3><div class="editor"><div class="format-bar">' +
    formats
      .map(
        ([cmd, label]) =>
          '<button type="button" title="' +
          cmd +
          '" aria-label="' +
          cmd +
          '" data-format="' +
          cmd +
          '">' +
          label +
          '</button>',
      )
      .join('') +
    '</div><div id="approved" role="textbox" aria-labelledby="approved-label" aria-multiline="true" contenteditable="true"></div></div><small>Maintain one brief for all selling units. Use short headings for product overview, ingredients, approved benefits, directions, warnings and common questions. Keep prices and stock in Selling units. The agent reads plain text.</small>'
  )
}
function initEditor(p) {
  const editor = dialog.querySelector('#approved')
  if (p.rich) editor.innerHTML = p.rich
  else editor.textContent = p.info || ''
  editor.onpaste = (e) => {
    e.preventDefault()
    document.execCommand(
      'insertText',
      false,
      e.clipboardData.getData('text/plain'),
    )
  }
  editor.ondrop = (e) => e.preventDefault()
  for (const button of dialog.querySelectorAll('[data-format]')) {
    button.onmousedown = (e) => e.preventDefault()
    button.onclick = () => {
      editor.focus()
      document.execCommand(button.dataset.format, false, null)
    }
  }
}

function briefPanel(p) {
  if (s.user.role !== 'admin') return ''
  const { draft, history = [] } = s.briefs?.[p.id] || {}
  const stamp = (v) => h(v.by) + ' · ' + h(new Date(v.at).toLocaleString())
  const copy = (v) =>
    '<div class="product-copy">' + (v.rich || h(v.info)) + '</div>'
  return (
    '<details class="brief" data-id="' +
    h(p.id) +
    '"><summary>Product knowledge · ' +
    (draft ? 'Draft for review' : p.unified ? 'Published' : 'Catalog version') +
    '</summary>' +
    btn(draft ? 'Edit draft' : 'Create draft', 'editBrief:' + p.id) +
    (draft
      ? '<h3>Unpublished draft</h3><small>' +
        stamp(draft) +
        '</small>' +
        copy(draft) +
        (draft.notes
          ? '<p class="cs-note">Staff only · ' + h(draft.notes) + '</p>'
          : '') +
        '<form data-action="previewBrief"><label>Test the saved draft with a sample question<input required name="text" maxlength="1000"></label><small>Uses the configured provider and live guardrails. No WhatsApp delivery.</small><button>Test draft</button><output aria-live="polite"></output></form><p>Publishing replaces this product’s description and imported answers. Prices, restrictions and AI rules stay separate.</p>' +
        btn('Publish product knowledge', 'publishBrief:' + p.id, 'primary')
      : '') +
    (history.length
      ? '<details><summary>Version history (' +
        history.length +
        ')</summary>' +
        history
          .map(
            (v, i) =>
              '<details><summary>v' +
              (i + 1) +
              ' · ' +
              stamp(v) +
              '</summary>' +
              (v.editor ? '<small>Edited by ' + h(v.editor) + '</small>' : '') +
              copy(v) +
              btn('Restore as draft', 'restoreBrief:' + p.id + ':' + i) +
              '</details>',
          )
          .reverse()
          .join('') +
        '</details>'
      : '') +
    '</details>'
  )
}
function briefParams(productId) {
  const p = s.products.find((x) => x.id === productId)
  return {
    productId,
    sequence: s.briefs?.[productId]?.sequence || 0,
    revision: p.revision || 0,
  }
}
function editBrief(id) {
  const p = s.products.find((x) => x.id === id)
  const draft = s.briefs?.[id]?.draft
  modal(
    'Product knowledge · ' + h(p.name),
    btn('Insert Bahasa Indonesia template', 'briefTemplate') +
      editorMarkup() +
      '<label>Staff review notes · excluded from AI<textarea name="notes" maxlength="5000">' +
      h(draft?.notes || '') +
      '</textarea></label>',
    'saveBrief',
  )
  const form = dialog.querySelector('form')
  form.dataset.id = id
  form.querySelector('#approved-label').textContent =
    'Unpublished product brief'
  form.querySelector('.primary').textContent = 'Save draft'
  initEditor(draft || p)
}
async function showBrief(id) {
  dialog.close()
  await refresh()
  const panel = Array.from(document.querySelectorAll('.brief')).find(
    (el) => el.dataset.id === id,
  )
  panel.open = true
  panel.scrollIntoView({ block: 'start' })
}

function gradeButton(m) {
  return s.user.role === 'cs' && m.quality
    ? btn(
        m.quality.review?.grade || 'Grade AI reply',
        'gradeInbox:' + m.quality.id,
        'link',
      )
    : ''
}
function draftReviews(c) {
  return c.aiDrafts?.length && s.user.role === 'cs'
    ? '<details><summary>Generated drafts (' +
        c.aiDrafts.length +
        ')</summary>' +
        c.aiDrafts
          .slice()
          .reverse()
          .map((m) => '<p>' + h(m.text) + gradeButton(m) + '</p>')
          .join('') +
        '</details>'
    : ''
}
function reviewFields(x) {
  const r = x.review
  return (
    '<label>Nilai CS' +
    choices(
      'grade',
      [['', 'Choose a grade'], 'OK', 'REVISI', 'SALAH'],
      r?.grade,
    ) +
    '</label><label>Issue' +
    choices('category', [['', 'None (OK)'], ...s.issues], r?.category) +
    '</label><label>Koreksi atau alasan<textarea name="note" maxlength="800">' +
    h(r?.note) +
    '</textarea></label><label>Preferred reply or action<textarea name="preferred" maxlength="800">' +
    h(r?.preferred) +
    '</textarea></label>' +
    (x.previousReviews || [])
      .map(
        (y) =>
          '<p>' +
          h(date(y.at) + ' · ' + y.by + ' · ' + y.grade + ' · ' + y.note) +
          '</p>',
      )
      .join('')
  )
}
function qualityPanel() {
  return (
    '<article><h2>AI quality</h2><p>Creating core or regression cases enables reviewed publication for that product. Create a core suite to compare and publish its rules.</p><p>All runs by product. Inbox reviews are selective and may not reflect overall accuracy.</p>' +
    evaluation.summary
      .map(
        (g) =>
          '<p><b>' +
          h(g.product + ' · ' + g.source) +
          '</b> · Reviewed ' +
          g.graded +
          '/' +
          g.total +
          ' · OK ' +
          g.OK +
          '/' +
          g.graded +
          ' · REVISI ' +
          g.REVISI +
          ' · SALAH ' +
          g.SALAH +
          ' · Missing or blocked ' +
          g.missing +
          ' · Open critical ' +
          g.critical +
          '<br>' +
          h(
            Object.entries(g.categories)
              .map(([k, v]) => k + ' ' + v)
              .join(' · '),
          ) +
          '</p>',
      )
      .join('') +
    (s.user.role === 'admin'
      ? '<form class="row" data-action="coreSuite">' +
        choices(
          'productId',
          s.products.map((p) => [p.id, p.name]),
        ) +
        '<button>Create 30 core cases</button></form>'
      : '') +
    '</article>'
  )
}

function feedbackPanel() {
  const admin = s.user.role === 'admin'
  return (
    '<article><h2>Feedback queue</h2>' +
    (evaluation.queue
      .map(
        (g) =>
          '<details><summary>' +
          h(
            [
              g.product,
              g.category,
              g.revision,
              g.items.length + ' reviews',
            ].join(' · '),
          ) +
          '</summary>' +
          g.items
            .map(
              (x) =>
                '<p>' +
                h(
                  x.source + ' · ' + x.by + ' · ' + date(x.at) + ' · ' + x.note,
                ) +
                '<br>' +
                h(x.preferred) +
                ' ' +
                (!x.saved
                  ? btn('Create regression', 'regression:' + x.id)
                  : admin
                    ? btn('Suggest fix', 'propose:' + x.id)
                    : 'Regression saved') +
                '</p>',
            )
            .join('') +
          '</details>',
      )
      .join('') || '<p>No open corrections.</p>') +
    evaluation.proposals
      .map(
        (p) =>
          '<details><summary>' +
          h([p.status, p.product, p.category, p.route, p.owner].join(' · ')) +
          '</summary><p>' +
          h(p.example) +
          ' — ' +
          h(p.criteria) +
          '</p><p>Current playbooks · ' +
          h(p.before || 'None') +
          '</p><p>' +
          h(p.phrases) +
          ' · ' +
          h(p.instructions) +
          (p.resolution
            ? ' · ' + h(p.resolution.by + ' · ' + p.resolution.note)
            : '') +
          '</p>' +
          (admin && p.status === 'Open'
            ? '<form data-action="decide">' +
              hiddenField('proposalId', p.id) +
              (p.route === 'Playbook'
                ? '<label>Proposed additional instruction<textarea name="instructions">' +
                  h(p.instructions) +
                  '</textarea></label>'
                : '') +
              choices(
                'choice',
                p.route === 'Playbook'
                  ? [
                      ['Reject', 'Reject'],
                      ['Apply', 'Apply to saved draft'],
                    ]
                  : ['Reject'],
              ) +
              '<button>Record decision</button></form>'
            : '') +
          '</details>',
      )
      .join('') +
    '</article>'
  )
}
function feedbackForm(a, v) {
  const x = evaluation.queue.flatMap((g) => g.items).find((x) => x.id === v)
  const play = ['Tone', 'Sales approach'].includes(x.category)
  modal(
    a === 'regression' ? 'Synthetic regression' : 'Assign correction',
    hiddenField('reviewId', v) +
      '<p>' +
      h(x.category + ' · ' + x.note) +
      '</p>' +
      (a === 'regression'
        ? (x.productId
            ? ''
            : choices(
                'productId',
                s.products.map((p) => [p.id, p.name]),
              )) +
          '<label>New synthetic question<textarea required name="example"></textarea></label><label>Criteria<textarea required name="criteria"></textarea></label>' +
          choices('expected', [
            'reply',
            'review',
            'urgent',
            'order',
            'hold',
            'stop',
          ]) +
          '<label><input type="checkbox" required name="checked"> I removed personal and sensitive details. This example is safe for model testing.</label>'
        : choices('route', [
            ...(play ? ['Playbook'] : []),
            'Knowledge',
            'Catalog',
            'Engineering',
          ]) +
          '<label>Owner<input required name="owner"></label>' +
          (play
            ? '<label>Playbook trigger from synthetic question<input name="phrases"></label><label><input type="checkbox" name="model"> Use configured model for this synthetic example (may incur charges)</label>'
            : '')),
    a,
  )
}

function releasePanel(run) {
  const admin = s.user.role === 'admin',
    { comparison: c, releases, suites } = evaluation
  const forms = suites
    .filter((x) => x.core)
    .map(
      (x) =>
        '<form class="row" data-action="compareRules">' +
        hiddenField('productId', x.productId) +
        '<b>' +
        h(x.title) +
        '</b><label><input type="checkbox" name="model"> Use model twice per suite (may incur charges)</label><button>Compare product rules</button></form>',
    )
    .join('')
  const history = releases
    .map(
      (r) =>
        '<p>' +
        h(
          [
            r.product,
            'v' + r.version,
            date(r.at),
            r.by,
            'CS ' + r.reviewers.join(', '),
            r.rolledBack ? 'Rolled back by ' + r.rolledBack.by : '',
          ].join(' · '),
        ) +
        (admin && r.current
          ? btn('Roll back product', 'rollbackRules:' + r.id)
          : '') +
        '</p>',
    )
    .join('')
  if (!forms && !history && !c && !run?.candidateId) return ''
  let view = run?.candidateId
    ? btn('Open candidate', 'openRun:' + run.candidateId)
    : ''
  if (c) {
    const out = (x) =>
      '<div><b>' +
      h(
        [x.actual, x.paused ? 'snooze' : '', x.verdict, x.review?.grade]
          .filter(Boolean)
          .join(' · '),
      ) +
      '</b><p>' +
      h(x.output || x.reason) +
      '</p></div>'
    const diff = run.results
      .map((x, i) => {
        const y = c.base?.results[i]
        if (!y) return ''
        const label =
          y.verdict !== 'Matched' && x.verdict === 'Matched'
            ? 'Improved'
            : y.verdict === 'Matched' && x.verdict !== 'Matched'
              ? 'Regression'
              : x.verdict !== 'Matched'
                ? 'Unresolved'
                : x.output !== y.output || x.actual !== y.actual
                  ? 'Changed'
                  : 'Same'
        return (
          '<details><summary>' +
          h(x.number + ' · ' + label + ' · ' + x.text) +
          '</summary><div class="quality-diff">' +
          out(y) +
          out(x) +
          '</div></details>'
        )
      })
      .join('')
    view =
      '<h3>' +
      h(run.product) +
      ' · Published vs product draft</h3><p>' +
      h(
        [
          run.release.provider,
          run.model,
          'Knowledge v' + run.release.knowledge,
          'Policy v' + run.release.version,
        ].join(' · '),
      ) +
      '</p><p>' +
      c.graded +
      '/' +
      run.results.length +
      ' CS grades · ' +
      c.ok +
      ' OK · ' +
      (c.graded - c.ok - c.wrong) +
      ' REVISI · ' +
      c.wrong +
      ' SALAH · ' +
      c.missing +
      ' missing · ' +
      c.failed +
      ' failed or pending</p><p>' +
      h(c.blocks.join(' · ') || 'Ready for publication') +
      '</p>' +
      btn('Open baseline', 'openRun:' + run.baselineId) +
      (admin && !c.blocks.length
        ? btn('Publish reviewed rules', 'releaseRules:' + run.id, 'primary')
        : '') +
      '<details><summary>Compare replies and actions</summary>' +
      diff +
      '</details>'
  }
  return (
    '<article><h2>Product releases</h2>' + forms + view + history + '</article>'
  )
}
