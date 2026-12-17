# DineFlow — REST API & Socket.IO Documentation

Base URL: `http://localhost:5000/api`

Protected endpoints require `Authorization: Bearer <JWT>`.

## Auth (`/api/auth`)
- `POST /auth/register` — Register a customer account (`name`, `email`, `password`, `phone`).
- `POST /auth/login` — Authenticate any role (`email`, `password`) and return `{ token, user }`.
- `POST /auth/logout` — Logout acknowledgment.
- `GET /auth/me` — Return authenticated user profile & assigned tables.

## Categories (`/api/categories`)
- `GET /categories` — List active categories (`?includeInactive=true` for admin).
- `POST /categories` — Admin: create category.
- `PUT /categories/:id` — Admin: update category.
- `DELETE /categories/:id` — Admin: delete category.

## Menu (`/api/menu`)
- `GET /menu` — Filterable menu (`?category=...&search=...&available=true&veg=true`).
- `GET /menu/:id` — Dish details.
- `POST /menu` — Admin: create menu item (`multipart/form-data` image upload or `imageUrl`).
- `PUT /menu/:id` — Admin: update menu item.
- `PATCH /menu/:id/availability` — Admin/Kitchen: toggle availability.
- `DELETE /menu/:id` — Admin: delete menu item.

## Tables & QR (`/api/tables`)
- `GET /tables` — List dining tables with assigned waiter.
- `GET /tables/by-number/:tableNumber` — Validate scanned QR table & optional `?token=...`.
- `POST /tables` — Admin: create table and auto-generate QR code Data URL.
- `PUT /tables/:id` — Admin: update table details & waiter assignment.
- `PATCH /tables/:id/status` — Waiter/Admin: update table status (`available|occupied|reserved`).
- `POST /tables/:id/regenerate-qr` — Admin: rotate table QR token and regenerate QR.
- `DELETE /tables/:id` — Admin: delete table.

## Reservations (`/api/reservations`)
- `GET /reservations` — Authenticated: Customer sees own; Waiter/Admin see all.
- `GET /reservations/lookup/:code` — Public lookup by `reservationCode`.
- `POST /reservations` — Guest/Customer/Staff: book table with conflict & capacity validation.
- `PATCH /reservations/:id/status` — Waiter/Admin update status; owner/verified guest can cancel.

## Orders & KOT (`/api/orders`, `/api/kots`)
- `GET /orders` — Authenticated: Customer sees own; Staff see all (`?status=&tableNumber=`).
- `GET /orders/track/:orderNumber` — Public live order + KOT + bill tracking.
- `POST /orders` — Guest/Customer/Waiter: validate table, menu availability, stock & totals; create Order + KOT; emit Socket.IO events. Supports `idempotencyKey`.
- `PATCH /orders/:id/items` — Waiter/Admin: update unbilled order items & sync KOT.
- `PATCH /orders/:id/status` — Role-enforced status transition (`kitchen`: Accepted/Preparing/Ready; `waiter`: Accepted/Served/Completed/Cancelled; `admin`: all).
- `GET /kots` — Kitchen/Waiter/Admin: list Kitchen Order Tickets.
- `PATCH /kots/:id/status` — Kitchen/Waiter/Admin: update KOT & synced Order status.

## Billing & Payments (`/api/bills`)
- `GET /bills` — Customer sees own; Waiter/Admin see all.
- `GET /bills/payments/history` — Waiter/Admin: payment transaction ledger.
- `GET /bills/order/:orderId` — Get bill & payments for an order.
- `POST /bills` — Waiter/Admin: generate official bill with backend-validated GST (5%), service charge (5%), and discount.
- `POST /bills/:id/pay` — Record payment (`Cash`, `Card`, `UPI`). `UPI`/`Card` run in clearly labelled `test` mode when live gateway keys are absent.

## Inventory (`/api/inventory`)
- `GET /inventory` — Admin/Kitchen: list items with `isLowStock` flag.
- `GET /inventory/reports/summary` — Admin: low-stock count & inventory valuation.
- `POST /inventory`, `PUT /inventory/:id`, `DELETE /inventory/:id` — Admin CRUD.
- `PATCH /inventory/:id/adjust` — Admin/Kitchen: adjust stock quantity (blocks negative totals) and record usage log.

## Admin Analytics & Users (`/api/admin`)
- `GET /admin/overview` — Admin: MongoDB aggregation KPIs & sales analytics (`?startDate=&endDate=`).
- `GET /admin/users`, `POST /admin/users`, `PUT /admin/users/:id`, `DELETE /admin/users/:id` — Admin user/staff management.

## Socket.IO Events
- `order:new`, `kot:new`, `new-kot` — Broadcast after new order + KOT are persisted.
- `order:updated`, `kot:updated` — Broadcast after kitchen/waiter status or item updates.
- `table:updated`, `reservation:new`, `reservation:updated`, `bill:generated`, `bill:paid`.
