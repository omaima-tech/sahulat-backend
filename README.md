# Sahulat Backend (Express + MongoDB + Vercel)

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill in values.
3. `npm run seed` (creates admin, customer and verified provider)
4. `npm run dev` (API at http://localhost:5000)

Seed password for all test users: `Password123!`

## Deploy on Vercel
1. Import this folder as a Vercel project.
2. Add all `.env.example` variables in Settings > Environment Variables.
3. MongoDB Atlas: Network Access must allow `0.0.0.0/0`.
4. Frontend `VITE_API_URL` should be `https://<backend>.vercel.app/api`.

## Architecture Diagram

```mermaid
flowchart LR
  User["Browser (React + Vite SPA)"] -->|JWT REST / Polling| API["Express REST API (Vercel Serverless / Node)"]
  User -->|AI Advisor SSE| Gateway["Frontend Express Gateway (/api/ai/*)"]
  Gateway -->|GEMINI_API_KEY| Gemini["Google Gemini API"]
  API -->|Mongoose Cached Pool| Mongo["MongoDB Atlas"]
  API -->|Multer MemoryStream| Cloud["Cloudinary Document Storage"]
```

## Main endpoints
| Method | Path | Role |
|---|---|---|
| POST | /api/auth/register | public (customer/provider) |
| POST | /api/auth/login | public |
| POST | /api/auth/admin/register | needs invite code |
| GET | /api/auth/me | any logged-in |
| GET | /api/providers/slots?date=YYYY-MM-DD | public (verified provider slot availability) |
| POST | /api/providers/apply | provider (multipart, field `documents`) |
| GET | /api/providers/me | provider |
| PATCH | /api/providers/availability | provider (working days, hours, blocked dates) |
| GET | /api/bookings/track/:trackingNumber | public (limited status/timeline, no PII) |
| POST | /api/bookings | customer (slot conflict protected) |
| GET | /api/bookings | all (scoped by role) |
| GET | /api/bookings/available | verified provider |
| GET | /api/bookings/:id | owner, assigned provider, admin |
| PATCH | /api/bookings/:id/status | rules per role + schedule conflict check |
| GET | /api/bookings/:id/receipt | owner, assigned provider, admin |
| GET | /api/wallet | customer |
| POST | /api/wallet/topup | customer (needs Idempotency-Key) |
| POST | /api/wallet/pay/:bookingId | customer (needs Idempotency-Key) |
| GET | /api/notifications | any logged-in |
| GET | /api/notifications/unread-count | any logged-in |
| PATCH | /api/notifications/:id/read | any logged-in |
| PATCH | /api/notifications/read-all | any logged-in |
| GET | /api/admin/dashboard | admin (KPIs + status/category/area breakdowns) |
| GET | /api/admin/providers?status= | admin |
| PATCH | /api/admin/providers/:id/verify | admin (`action`: verify or reject) |

## Postman Collection
Import `Sahulat-API.postman_collection.json` directly into Postman and set `baseUrl` (`http://localhost:5000/api` or your Vercel backend URL).

## Notes and known limits
- Socket.IO is not included. Vercel serverless cannot hold WebSocket connections, so the frontend polls `/api/bookings/:id` and `/api/notifications/unread-count`.
- Tracking numbers are generated from the booking count with duplicate-key retry.
- Uploads go to Cloudinary. Files are limited to 4MB each because of Vercel's request size limit.
