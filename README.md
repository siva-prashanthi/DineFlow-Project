# DineFlow — Smart Restaurant Management System

A full-stack MERN (MongoDB, Express.js, React, Node.js) + Socket.IO restaurant management platform covering QR table ordering, table reservations, real-time Kitchen Display System (KOT), waiter POS & billing, inventory tracking, and an admin analytics suite.

## Tech Stack

- **Frontend:** React 19, Vite, React Router, Axios, Socket.IO Client, Lucide React, React Toastify
- **Backend:** Node.js, Express 5, MongoDB, Mongoose, Socket.IO, JWT Authentication, bcryptjs, Multer, Helmet, QRCode

## Project Structure

```
DineFlow/
├── client/                  # React + Vite frontend
│   ├── src/
│   │   ├── components/      # Navbar, ConfirmDialog, ReceiptModal, ProtectedRoute
│   │   ├── context/         # AuthContext, CartContext
│   │   ├── pages/           # Home, Menu/QR, Reservations, Tracking, Auth, Dashboards
│   │   ├── services/        # Axios API client & Socket.IO client
│   │   └── utils/           # Formatting helpers
│   └── .env.example
├── server/                  # Express + MongoDB + Socket.IO backend
│   ├── config/              # MongoDB connection
│   ├── middleware/          # JWT auth, RBAC, Multer image upload, error handler
│   ├── models/              # User, Category, MenuItem, Table, Reservation, Order, KOT, Bill, Payment, Inventory
│   ├── routes/              # REST API routes
│   ├── seed/                # Idempotent database seed script
│   ├── tests/               # Node integration tests
│   ├── utils/               # Pricing calculator & order/KOT service
│   └── .env.example
└── docs/                    # Architecture, API, DB, Testing, and Progress docs
```

## Prerequisites

- **Node.js** v18+ (tested on v26.14.0)
- **MongoDB** running locally on `127.0.0.1:27017` (or a MongoDB Atlas connection string)

## Setup & Installation

1. **Configure Environment Variables**
   - Copy `server/.env.example` to `server/.env` and set `PORT`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, and optional `SEED_DEMO_PASSWORD`.
   - Copy `client/.env.example` to `client/.env` (optional when using Vite's built-in proxy to port `5000`).

2. **Install Dependencies**
   ```powershell
   cd server
   npm install
   cd ..\client
   npm install
   ```

3. **Seed Demo Data & Accounts**
   ```powershell
   cd server
   # Optionally set SEED_DEMO_PASSWORD in server/.env before running
   npm run seed
   ```
   Seeded account emails:
   - Admin: `admin@dineflow.local`
   - Waiter: `waiter@dineflow.local`
   - Kitchen: `kitchen@dineflow.local`
   - Customer: `customer@dineflow.local`

   Password: Value of `SEED_DEMO_PASSWORD` in `server/.env` (or the local development fallback configured in `server/seed/seedData.js`).

## Running Locally

Start the backend (port `5000`):
```powershell
cd server
npm run dev
```

Start the frontend (port `5173`):
```powershell
cd client
npm run dev
```

Open **http://localhost:5173** in your browser.

## Core Workflow

1. **QR & Digital Menu (`/menu`):** Scan a table QR code (`/menu?table=1&token=...`) or select a table manually. Guests can browse categories, search dishes, inspect details, add items to cart, and submit orders without mandatory registration.
2. **Order & KOT Creation:** Backend validates table, menu availability, linked ingredient inventory, and calculates subtotal, 5% GST, and 5% service charge. It persists `Order` and `KOT`, marks the table `occupied`, and broadcasts `order:new` / `kot:new` via Socket.IO.
3. **Kitchen Display (`/kitchen`):** Kitchen staff receive KOTs in real time and move them through `Pending -> Accepted -> Preparing -> Ready`.
4. **Waiter POS & Billing (`/waiter`):** Waiters manage assigned tables, create/modify dine-in orders, mark orders `Served`, generate bills with optional discounts, record `Cash` payments or simulated **Test Mode** `UPI`/`Card` payments, and print receipts.
5. **Admin Suite (`/admin`):** Manage menu items (with image upload), categories, tables & QR codes, reservations, inventory stock & low-stock alerts, staff accounts, and date-filtered MongoDB aggregation sales reports.

## Testing

```powershell
# Backend API & Socket.IO integration tests
cd server
npm test

# Frontend lint & production build
cd client
npm run lint
npm run build
```

## Known Limitations

- **Payment Gateway:** Without live Razorpay/Stripe credentials, `UPI` and `Card` payments operate in a clearly labelled **Test Payment Mode** (`mode: 'test'`) that simulates settlement for demonstration without charging real funds.
- **Image Storage:** Uploaded dish images are saved locally under `server/uploads/`; for multi-instance cloud hosting, swap Multer storage to S3/Cloudinary.
