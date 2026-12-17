# DineFlow — Database Design

DineFlow uses MongoDB with Mongoose ODM across 10 collections.

## Collections & Schemas

1. **User (`users`)**
   - `name` (String, required)
   - `email` (String, unique, lowercase, required)
   - `phone` (String)
   - `passwordHash` (String, bcrypt hashed, stripped from JSON output)
   - `role` (Enum: `customer`, `waiter`, `kitchen`, `admin`)
   - `isActive` (Boolean, default `true`)
   - `assignedTables` (`[ObjectId -> Table]`)

2. **Category (`categories`)**
   - `name` (String, unique)
   - `slug` (String, unique, lowercase)
   - `description` (String)
   - `displayOrder` (Number)
   - `isActive` (Boolean)

3. **MenuItem (`menuitems`)**
   - `name`, `description`, `category`, `categoryId` (`ObjectId -> Category`)
   - `price` (Number >= 0), `isAvailable` (Boolean), `isVeg` (Boolean)
   - `prepTimeMinutes`, `spiceLevel` (`None|Mild|Medium|Hot`)
   - `imageUrl` (local `/uploads/...` or external URL)
   - `stockTracking` (`[{ inventoryItemId -> Inventory, quantityRequired }]`)
   - `popularityCount` (Number)

4. **Table (`tables`)**
   - `tableNumber` (Number, unique)
   - `capacity` (Number >= 1)
   - `location` (Enum: `Indoor`, `Patio`, `Window`, `VIP Lounge`)
   - `status` (Enum: `available`, `occupied`, `reserved`)
   - `assignedWaiterId` (`ObjectId -> User`)
   - `qrToken` (String), `qrCodeDataUrl` (Base64 PNG Data URL)

5. **Reservation (`reservations`)**
   - `customerId` (`ObjectId -> User`, optional), `customerName`, `phone`
   - `tableId` (`ObjectId -> Table`, required)
   - `date` (`YYYY-MM-DD`), `timeSlot`, `partySize` (>= 1)
   - `specialRequests`, `reservationCode` (unique `RES-...`)
   - `status` (Enum: `booked`, `seated`, `cancelled`, `completed`)

6. **Order (`orders`)**
   - `orderNumber` (unique `ORD-...`), `idempotencyKey` (sparse unique)
   - `tableId` (`ObjectId -> Table`), `tableNumber`, `customerId`, `customerName`, `waiterId`
   - `orderType` (`qr-order|dine-in|takeaway`)
   - `items` (`[{ menuItemId, name, qty, price, note }]`), `specialInstructions`
   - `status` / `kotStatus` (Enum: `Pending`, `Accepted`, `Preparing`, `Ready`, `Served`, `Completed`, `Cancelled`)
   - Backend-calculated totals: `subtotal`, `taxRate`, `taxAmount`, `serviceChargeRate`, `serviceCharge`, `discountAmount`, `totalAmount`
   - `isBilled` (Boolean), `billId` (`ObjectId -> Bill`)

7. **KOT (`kots`)**
   - `kotNumber` (unique `KOT-...`), `orderId` (`ObjectId -> Order`, unique), `orderNumber`, `tableId`, `tableNumber`
   - `items`, `specialInstructions`, `status`
   - `acceptedBy`, `acceptedAt`, `readyAt`, `servedAt`, `completedAt`

8. **Bill (`bills`)**
   - `billNumber` (unique `BILL-...`), `orderId` (`ObjectId -> Order`, unique), `orderNumber`, `tableNumber`, `customerName`
   - `items` snapshot, `subtotal`, `taxRate`, `taxAmount`, `serviceChargeRate`, `serviceCharge`, `discountAmount`, `totalAmount`
   - `paymentMethod` (`Cash|Card|UPI|Unpaid`), `paymentStatus` (`pending|paid`), `generatedBy`, `paidAt`

9. **Payment (`payments`)**
   - `transactionId` (unique), `billId` (`ObjectId -> Bill`), `orderId` (`ObjectId -> Order`)
   - `amount`, `method` (`Cash|Card|UPI`), `mode` (`live|test`), `status` (`pending|completed|failed`), `referenceNote`, `recordedBy`

10. **Inventory (`inventories`)**
    - `itemName` (unique), `category`, `quantity` (>= 0), `unit`, `reorderLevel`, `costPerUnit`, `supplier`, `lastRestockedAt`
    - `usageLogs` (`[{ change, reason, updatedBy, createdAt }]`)
