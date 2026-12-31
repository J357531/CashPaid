# CashPlay

CashPlay is a mobile-friendly entertainment and rewards platform built with HTML, CSS, JavaScript, Node.js, Express and Supabase.

## Features

- User registration and login
- Secure user authentication
- Personal dashboard
- Daily check-ins
- Games, challenges and sponsored offers
- Virtual points and leaderboard
- Cash reward tracking
- Mobile Money withdrawal requests
- Transaction history
- Admin dashboard
- Account deletion
- Installable Progressive Web App

## Technology

- HTML, CSS and JavaScript
- Node.js and Express
- Supabase Authentication
- Supabase PostgreSQL
- Render hosting

## Local setup

1. Install Node.js 20 or later.
2. Clone this repository.
3. Install dependencies:

   npm install

4. Create a `.env` file using `.env.example` as a guide.
5. Add your Supabase project URL and server-side secret key.
6. Configure your administrator email.
7. Run the database SQL in `schema.sql` using the Supabase SQL Editor.
8. Start the server:

   npm start

9. Open http://localhost:3000

## Render deployment

Connect this GitHub repository to Render as a Web Service.

Build command:

npm install

Start command:

npm start

Add the required environment variables in Render's Environment settings.

## Important security notes

- Never publish your Supabase secret key.
- Never place server-side secrets in frontend JavaScript.
- Cash rewards must be legitimately funded and verified.
- Withdrawal requests are subject to manual administrator review.
- Virtual points are separate from withdrawable cash.

## Legal

Read the Privacy Policy and Terms and Conditions before using the platform.

## Support

Add your official CashPlay support contact before public launch.
