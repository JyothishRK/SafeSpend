/**
 * Creates the test account that the directory reviewers sign in to, with two months of made-up data.
 *
 *   API_URL=https://… REVIEWER_EMAIL=… REVIEWER_PASSWORD=… npm run seed:reviewer
 *
 * To start over, delete the account in the app and run this again.
 */
import { randomUUID } from 'node:crypto'

const { API_URL, REVIEWER_EMAIL: email, REVIEWER_PASSWORD: password } = process.env
if (!API_URL || !email || !password) {
  console.error('Set API_URL, REVIEWER_EMAIL and REVIEWER_PASSWORD')
  process.exit(1)
}

const USUAL = [
  ['Lunch', 'cat-food', 220], ['Metro', 'cat-transport', 60], ['Coffee', 'cat-food', 150], ['Vegetables', 'cat-groceries', 340],
  ['Cab home', 'cat-transport', 280], ['Dinner with friends', 'cat-food', 900], ['Movie tickets', 'cat-entertainment', 600],
  ['Pharmacy', 'cat-health', 430], ['T-shirt', 'cat-shopping', 799], ['Milk and bread', 'cat-groceries', 120],
]
const now = new Date()
const iso = now.toISOString()
const expense = (title, categoryId, rupees, at) => ({
  id: randomUUID(), title, categoryId, amount: rupees * 100, occurredAt: at.toISOString(),
  paymentMethod: 'upi', isRecurring: false, createdAt: iso, updatedAt: iso,
})
const daysAgo = (n, hour) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - n, hour))
const expenses = []
for (let day = 1; day <= 60; day++) {
  const [title, category, rupees] = USUAL[day % USUAL.length]
  expenses.push(expense(title, category, rupees + ((day * 7) % 40), daysAgo(day, 8)))
  if (day % 3 === 0) expenses.push(expense('Groceries', 'cat-groceries', 400 + ((day * 13) % 300), daysAgo(day, 14)))
}
expenses.push(expense('Breakfast', 'cat-food', 90, new Date(now.getTime() - 60_000)))

const month = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 7)
const nextFirst = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 4))
const rule = (title, categoryId, rupees) => ({
  id: randomUUID(), title, categoryId, amount: rupees * 100, paymentMethod: 'upi',
  frequency: 'monthly', interval: 1, dayOfMonth: 1, nextRunAt: nextFirst.toISOString(), active: true, createdAt: iso, updatedAt: iso,
})

const res = await fetch(`${API_URL.replace(/\/+$/, '')}/api/v1/auth/guest/upgrade`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    name: 'Directory Reviewer',
    email,
    password,
    snapshot: {
      expenses,
      categories: [],
      budgets: [-2, -1, 0].map((o) => ({ month: month(o), amount: 3_000_000 })),
      recurringRules: [rule('Rent', 'cat-bills', 12_000), rule('Music subscription', 'cat-entertainment', 119)],
    },
  }),
})
const body = await res.json().catch(() => ({}))
if (!res.ok) {
  console.error(`Not created (${res.status}): ${body.error?.message ?? 'no message'}`)
  process.exit(1)
}
console.log(`Created ${email} with ${expenses.length} expenses:`, body.data?.imported ?? '')
