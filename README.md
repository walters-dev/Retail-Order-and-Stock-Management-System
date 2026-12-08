# Retail Order & Stock Management System

A C# and React web application for managing customers, products, quotations, orders, stock, and sales reports. Built as a redAcademy team project against a formal Business Requirements Document (BRD).

> **Status:** In active development. The product and order workflows are implemented, and the merged frontend preserves catalogue browsing, product editing, quote review, and the saved order receipt. Shared logout and reporting have outstanding issues. See [Known Issues / Current Status](#known-issues--current-status).

---

## Overview

The Retail Order & Stock Management System lets store staff select a customer, choose products, and calculate a quote using current prices and stock levels. The customer’s order is saved as **Pending** after submission. An Admin can confirm the order when the customer and all products are active and sufficient stock is available.

Stock is deducted when the order is confirmed. Completing a Confirmed order makes it eligible for the sales report. Staff and Admin can cancel a Pending order before confirmation.

Pricing is calculated on the server. The pricing service rounds each line total to two decimal places, adds the rounded lines to calculate the subtotal, and applies the single highest eligible discount. The application supports database-backed large-order, first-time customer, and loyalty rules. Unit prices and monetary totals are stored with the order so later product price changes do not alter historical sales figures.

The backend is structured as a layered ASP.NET Core application. React communicates with the API, while Entity Framework Core and Npgsql handle PostgreSQL persistence.

---

## Tech Stack

- **Language / Framework:** C# and ASP.NET Core Web API targeting .NET 10.
- **Database:** PostgreSQL via Entity Framework Core and Npgsql.
- **Frontend:** React 19, React Router, and Vite 8.
- **Authentication:** JWT bearer tokens and role-based access for Staff, Admin, and Manager.
- **Password handling:** BCrypt password hashing.
- **API documentation:** Swagger UI and OpenAPI in the Development environment.
- **Version control:** Git and GitHub.

---

## Architecture

```text
RetailOrderStockManagementSystem.slnx
RetailOrderStockManagementSystem/
  Backend/
    Controllers/  → HTTP endpoints for customers, products, orders, reports, and authentication
    DTOs/         → Request validation and API response shapes
    Models/       → Customer, Product, Order, OrderLineItem, DiscountRule, and User
    Services/     → Application logic for orders, products, customers, reports, and authentication
                    PricingService and DiscountService calculate totals and select eligible discounts
    Repositories/ → Database queries, persistence, and transactional stock updates
    Data/         → RetailDbContext and PostgreSQL entity mappings
    Migrations/   → EF Core schema changes and model snapshot
    Mapper/       → AutoMapper profiles for API and report projections
    Middleware/   → Global exception handling
    Security/     → JWT creation and password hashing
    Program.cs    → Service registration, API setup, and request pipeline
  Frontend/
    src/
      auth/       → Authentication context and route protection
      components/ → Shared components and AssignedPageFlow
      pages/      → Login, customers, products, order workflow, reports, and registration
      api/        → Shared API client
      App.jsx     → Application layout, navigation, and route wiring
    vite.config.js → Development server and API proxy configuration
```

### Order processing

**Create Order → Quote Summary → Pending → Confirmed → Completed**

- A quote calculates prices and validates stock without saving an order.
- A Pending order stores the customer, order lines, prices, and totals. Stock remains available until confirmation.
- Confirmation rechecks customer activity, product activity, and stock inside a database transaction. If confirmation fails, both stock and order status stay unchanged.
- Completion requires an active customer and active products. Stock is only deducted on confirmation.
- Competing confirmations update product rows in `ProductId` order to reduce deadlocks when orders contain overlapping products.
- A Pending order can also move to **Cancelled** without deducting stock.

The original BRD specifies SQL Server and a fixed large-order discount. The team implementation uses PostgreSQL and database-backed discount rules, including first-time and loyalty eligibility.

---

## User Instructions

1. Open the application and sign in with your assigned account.
2. As **Staff** or **Admin**, open **Customers** to find the customer and **Products** to check catalogue prices and stock.
3. Open **Create Order**, find an active customer by name, mobile number, or email, then add products with positive whole-number quantities. Choose today or a future order date. The backend validates the date against UTC.
4. Request a quote. Review the line totals, subtotal, discount name and rate, and final total on **Quote Summary**.
5. Select **Back** to edit the draft or **Submit Order** to save it as Pending. The confirmation shows the receipt number, date, status, and totals returned by the API.
6. As **Admin**, open **Orders** to confirm or complete an order. Staff and Admin can cancel a Pending order where the order action is available.
7. As **Admin** or **Manager**, open **Reports** to review completed sales and low-stock products. **Manager** can also open **Register** to create application user accounts.

To reactivate a product as Admin, open **Product Management**, choose **Inactive Products**, and open the product in the editor. Check **Active**, then update and confirm.

If the app cannot verify a save, ask an Admin to check whether the order already exists before submitting again. Give them the receipt number if one is displayed.

---

## Developer Instructions

### Prerequisites

- .NET 10 SDK.
- Node.js 24 LTS with npm.
- PostgreSQL with the project schema and a development account.
- Git.
- An editor such as Visual Studio or Visual Studio Code.

Check the installed tools:

```bash
dotnet --version
node --version
npm --version
git --version
```

On Windows, reopen the terminal after installing Node.js if `npm` is unavailable.

### Setup

1. Clone the repository and open the project folder:

   ```bash
   git clone https://github.com/walters-dev/Retail-Order-and-Stock-Management-System.git
   cd Retail-Order-and-Stock-Management-System
   ```

2. Use the team’s PostgreSQL development database or request the approved schema setup. The backend expects the project tables and the `public.order_status` and `public.user_type` enum types. The repository contains EF Core migrations, but a complete setup from an empty database has yet to be verified. Ask the team for the database restore or migration procedure and an initial Manager account.

3. Configure the backend from the repository root using .NET User Secrets. Replace the database placeholders and use a random local signing secret of at least 32 bytes.

   ```bash
   dotnet user-secrets set --project RetailOrderStockManagementSystem "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=YOUR_DATABASE;Username=YOUR_USER;Password=YOUR_PASSWORD"
   dotnet user-secrets set --project RetailOrderStockManagementSystem "Jwt:Issuer" "RetailOrderStockManagementSystem"
   dotnet user-secrets set --project RetailOrderStockManagementSystem "Jwt:Audience" "RetailOrderStockManagementSystem"
   dotnet user-secrets set --project RetailOrderStockManagementSystem "Jwt:Secret" "REPLACE_WITH_A_RANDOM_LOCAL_SIGNING_SECRET"
   ```

4. Restore the .NET dependencies and start the API:

   ```bash
   dotnet restore RetailOrderStockManagementSystem.slnx
   dotnet run --project RetailOrderStockManagementSystem --launch-profile http
   ```

   The HTTP profile listens on `http://localhost:5162`. Swagger UI is available at `http://localhost:5162/swagger` in Development.

5. Open a second terminal from the repository root and start the frontend:

   ```bash
   cd RetailOrderStockManagementSystem/Frontend
   npm ci
   npm run dev
   ```

6. Open the URL printed by Vite, typically `http://localhost:5173`, and sign in. The Vite development server forwards `/api` requests to `http://localhost:5162`.

### Build and verify

From the repository root:

```bash
dotnet build RetailOrderStockManagementSystem.slnx
```

From `RetailOrderStockManagementSystem/Frontend`:

```bash
npm run build
npm run lint
```

Use the API and frontend together to verify the main workflows:

| Check | Expected result |
| --- | --- |
| Browse Products as Staff | The active catalogue shows product prices and stock. |
| Open Product Management as Staff | Access is denied. |
| Edit a product as Admin | The changes appear when the product is reopened. |
| Request a quote and select Back | The customer and order lines are restored. |
| Request more stock than is available | The app blocks the quote or displays the API’s stock error. |
| Submit a valid quote | The API creates a Pending order and the frontend displays the saved receipt. |
| Confirm a Pending order as Admin | Stock is deducted once. A repeated confirmation is rejected. |
| Cancel another Pending order | Stock is unaffected. |
| Complete a Confirmed order | The completed order contributes to sales totals. |
| Open Reports as Manager | The report screen is available. |

### Branching

- Work on a feature branch and open a pull request against the agreed target branch.
- Fetch the target branch before resolving integration conflicts.
- When resolving `App.jsx`, preserve product-editor callbacks and the quote, draft, submission, and receipt state. Recheck role guards and navigation after combining changes.
- Build and test the merged result before pushing it to the pull request.

---

## Team Workflow

- Keep changes focused on the affected screen, service, or API contract.
- Coordinate edits to shared files such as `App.jsx`, `authContext.jsx`, `Program.cs`, and shared DTOs.
- When changing a request or response, update the backend and frontend together. Check the request body, response fields, status codes, and roles against the current controller.
- Use a development database for confirmation, cancellation, and reporting checks. Confirming orders changes inventory.
- Before review, record the workflows tested and whether they ran against PostgreSQL or mocked API responses.

---

## Known Issues / Current Status

**Working**

- **Product catalogue and management.** Staff and Admin can browse products. Admin can load product details and edit catalogue records.
- **Create Order and Quote Summary.** The workflow validates quantities, restores the draft on Back, and displays the receipt returned by the API.
- **Order validation.** Request validation can return `400`. Order status actions return `404` for missing orders and `409` for blocked transitions.
- **Stock updates.** Confirmation rechecks quantities and uses conditional updates in a transaction. The PostgreSQL acceptance work covered competing confirmations and rollback.
- **Pricing.** Subtotal is the sum of rounded line totals. The backend selects one eligible discount and retains the historic unit price and stored totals.
- **Report access.** The merged report controller allows both Admin and Manager.

**Known bugs**

- **Quote and creation error handling.** Some expected failures can reach the global exception handler and return a generic `500`. The intended validation or conflict response varies by failure.

- **Logout needs to be wired through the shared auth provider.** The logout button clears browser storage while AuthProvider can still hold the previous session until reload.
- **Invalid saved role data can crash the app on reload.** The auth provider parses the stored role directly. Invalid JSON can stop React from rendering. Session restoration should handle malformed values and return the user to sign-in.
- **Expired sessions need a clearer path back to login.** Products can display a sign-in message after a `401` while the user remains on the protected page.
- **Low-stock reporting filters after pagination.** The service checks for quantities of 50 or fewer after fetching a product page. Qualifying products can be missed and inactive products can be included if requested. The Products screen separately highlights stock of 20 units or fewer.
- **Historical discount percentages need verification in sales reports.** Order details map the linked discount rate separately. The report projection can display a zero percentage alongside a stored discount amount.

**Planned**

- Add server-side order submission idempotency. The current frontend blocks repeat submission after an unverified save during the same app session. Reloading clears that block.
- Apply the low-stock threshold and activity filter before pagination.
- Verify that completed sales rows preserve the rate from the linked discount rule, including inactive rules.
- Document the supported PostgreSQL setup and how to provision the first Manager account.

---

## Acknowledgments

Built as a redAcademy team project against the [Retail Order & Stock Management System Business Requirements Document](../redAcademy_Retail_Order_Stock_Management_System_Full_BRD.pdf). The backend acceptance report, frontend acceptance report, and technical handover record the implementation decisions and test evidence.