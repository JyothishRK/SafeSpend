# Publishing in Claude's directory

Submit at [claude.ai/directory/manage](https://claude.ai/directory/manage) (Submit new → MCP connector). The steps
below follow the portal. Rules: [submission](https://claude.com/docs/connectors/building/submission.md),
[review criteria](https://claude.com/docs/connectors/building/review-criteria.md).

## Before submitting

- [x] `server/pages/owner.json` holds the public name and support address.
- [ ] Decide on a domain. Everyone must reconnect if the connector's address changes later. With one, set `API_PUBLIC_URL`, `APP_URL`, `CORS_ORIGIN` and `VITE_API_URL`.
- [ ] Use a server that does not sleep. A free Render instance takes up to a minute to wake, and a connection may fail meanwhile. Until then an UptimeRobot monitor asks for `/health` every 5 minutes.
- [ ] Set up [reset mail](07-RESET-MAIL.md), so that people can reset a password.
- [ ] Go through "To check outside the code" in [05-SECURITY.md](05-SECURITY.md).
- [ ] Create the reviewer account (below).
- [ ] Add the connector in Claude and run each of the 13 tools once. The portal asks you to confirm it.
- [ ] Have a paid Claude plan.

## 1. Connection

`https://<api-host>/mcp`. All users share one address.

## 2. Tools

They sync from the server: 5 read-only, 3 that add, 5 that change or delete. Each has a title and its hints.

## 3. Listing

| Field | Text |
| --- | --- |
| Name | SafeSpend |
| One-liner | Track your spending by telling Claude, and see what is safe to spend today. |
| Categories | Finance, Productivity (choose the nearest that the portal offers) |
| Documentation | `https://<api-host>/connect.html` |
| Privacy policy | `https://<api-host>/privacy.html` |
| Support | `https://<api-host>/support.html` |
| Icon | `https://<api-host>/icon.png` |
| Slug | `safespend` (permanent) |

Description:

> SafeSpend turns a monthly budget into one number: what you can safely spend today.
>
> Connect it to log expenses in plain words, such as "add 240 for lunch", and to ask how much is left, where the
> money went, or how this month compares with the last. Claude can set your budget, add recurring bills such as
> rent, create categories, and correct or delete an entry.
>
> New to SafeSpend? Create a free account while connecting, and Claude can help you set a budget. The SafeSpend web
> app shows the same data on your phone and computer.
>
> SafeSpend records spending that you tell it about. It does not connect to your bank and cannot move money.

## 4. Use cases

- Log spending as it happens: "Add 240 for lunch and 90 for the metro."
- Check before buying: "How much can I spend today?"
- Review a month: "Where did my money go this month, compared with last month?"
- Set up: "My budget is 30,000 a month and rent of 15,000 goes out on the 1st."

Needed first: a free SafeSpend account, which can be created while connecting. Reads and writes data.

## 5. Company

Name and a contact for review updates: the owner's. Website: `https://<api-host>`.

Use the API's address for every link. The automatic check may take a second address for someone else's.

## 6. Authentication

Sign-in required. OAuth 2.0 with dynamic client registration and PKCE. No client id or secret to enter.

## 7. Data handling

The API is our own. No personal health data. No sponsored content.

## 8. Test account

```sh
cd server
API_URL=https://<api-host> REVIEWER_EMAIL=<address you control> REVIEWER_PASSWORD=<new password> npm run seed:reviewer
```

It fills the account with 60 days of expenses, three monthly budgets and two recurring bills. Enter the email and password only in the portal.
Run it shortly before submitting, so that the recent days are not empty.

Instructions for the reviewer:

> 1. Add the connector and press Connect. A SafeSpend sign-in page opens.
> 2. Sign in with the email and password given here. There is no second step or code.
> 3. Ask "How much can I spend today with SafeSpend?" (`get_overview`)
> 4. "List my expenses from the last week" (`list_expenses`) and "Compare this month with last month" (`get_spending_summary`)
> 5. "Which categories and recurring expenses do I have?" (`list_categories`, `list_recurring_expenses`)
> 6. "Add 250 for lunch today" (`add_expense`), "make that 260" (`update_expense`), "delete it" (`delete_expense`)
> 7. "Create a category called Pets" (`create_category`)
> 8. "Add gym, 1500 on the 5th of each month" (`add_recurring_expense`), then "stop it" (`stop_recurring_expense`)
> 9. "Set my budget to 35,000" (`set_budget`)
>
> Amounts are in rupees. To see the same data in the app, sign in at `https://<web-host>/`.

## 9. Compliance

Read and accept each of the seven yourself. What the code does, for reference:

- Tools call only SafeSpend's own API and database.
- No tool moves money or makes a payment.
- It generates no images, audio or video.
- Tool descriptions say what a tool does, and hold no hidden instructions.
- It receives only tool inputs, and does not ask for or store the conversation.
- The documentation page is public.

## After publishing

The listing is at [claude.ai/directory/safespend](https://claude.ai/directory/safespend). The README, the setup page
(`server/pages/connect.html`) and [04-MCP-CONNECTOR.md](04-MCP-CONNECTOR.md) link to it.

A change to tools goes live with the next deploy. Keep names stable, and run `npm run test:e2e:mcp` first.
