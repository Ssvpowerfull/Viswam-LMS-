# Viswam-LMS-Backend

Node.js / Express API for **VISWAM LMS** (schools, students, OTT, exams, calendar).

## Setup

```bash
npm install
cp .env.example .env   # configure MongoDB, JWT, etc.
npm start
```

## Environment

Copy `.env.example` to `.env` and set `MONGO_URI`, `JWT_SECRET`, and other secrets. **Never commit `.env`.**

## Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Run API (`index.js`) |
| `npm run seed:all` | Seed demo data (see `scripts/`) |
