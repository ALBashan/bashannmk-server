# Bashan Radiators — B2B self-service portal

Customers search by plate, part or OEM number, see their own prices and stock, order on account or by bank transfer,
request quotes and custom builds, book repairs, open returns, and follow their statement. Staff work in `#/admin`.
Arabic, Hebrew and English. Node 22.13+, SQLite, no build step.

    npm install
    npm run demo     # sample parts and accounts in a separate database; prints the logins
    npm test

## Production

    ADMIN_EMAIL=… ADMIN_PASSWORD=… DATA_DIR=/persistent/disk PUBLIC_URL=https://… npm start

| Variable | Purpose |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the first administrator, once. 10+ characters. |
| `DATA_DIR` | Folder for `portal.db`. **Must be a persistent disk**, or all data is lost on redeploy. Back it up. |
| `PUBLIC_URL` | Address used in links. |
| `SMTP_URL`, `MAIL_FROM` | Turns on email (password reset, notifications). |
| `TRUST_PROXY` | Number of proxies in front of the app, default 1. |

Then in Admin: import products (CSV), fill in Settings (VAT, delivery, returns, bank details), and approve customers.
Run a single process: rate limits are kept in memory and the database is a local file.

The original `GET /vehicle/:plate` endpoint is unchanged. The service JSON that used to be at `/` is now at `/status`.
