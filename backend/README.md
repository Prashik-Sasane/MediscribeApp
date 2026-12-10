# Mediscribe Backend

Node.js API server for auth and user data.

## Setup

1. Copy `.env.example` to `.env`
2. Update `MONGO_URI`, `JWT_SECRET`, and the Razorpay test keys
3. Install dependencies, seed the pharmacy catalog, and run:

```bash
npm install
npm run seed:pharmacy
npm run dev
```

The pharmacy seed is non-destructive: it inserts missing products and updates their
category, image, tags, and prescription flag while preserving existing database
prices and stock. New products use the clearly marked demo defaults in
`src/data/pharmacyCatalog.js`; configure their price and stock in MongoDB before
using the catalog for sales.

Pharmacy orders use Razorpay in INR. Set `RAZORPAY_KEY_ID` and
`RAZORPAY_KEY_SECRET` to Razorpay **test** credentials. `PHARMACY_TAX_RATE`,
`PHARMACY_DELIVERY_FEE`, and `PHARMACY_FREE_DELIVERY_AT` configure the server
calculation; all default to zero so no tax or delivery amount is assumed.

Authenticated pharmacy APIs include `GET /api/cart`, cart item `POST`/`PUT`/
`DELETE` routes, `POST /api/payment/razorpay/order`, `/verify`, and `/failure`,
`GET /api/orders/mine`, and `GET /api/orders/:id/tracking`. Prescription uploads
are private, limited to 5 MB, and require manual clinician or administrator
approval before a prescription item can be checked out.

## Endpoints

- `GET /health`
- `POST /api/auth/signup`
- `POST /api/auth/login`

Example signup body:

```json
{
  "name": "Aman Verma",
  "email": "aman@gmail.com",
  "password": "secret123"
}
```
