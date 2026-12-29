# AySa AI: Your Intelligence. Your Imagination.
Needs Python 3.12, Node.js 20+, PostgreSQL.

## Run on Windows 11
1. Extract the ZIP and open the `AySa-AI` folder in VS Code.
2. Create the database (pgAdmin > Query Tool, quotes matter): `CREATE DATABASE "AySa";`
3. Open `backend/.env`. The database is set to user `postgres`, password `2005`. Change the user if yours differs. Paste your key after `AI_API_KEY=`.
4. Terminal 1:
       cd backend
       py -3.12 -m venv .venv
       .venv\Scripts\python -m pip install -r requirements.txt
       .venv\Scripts\python -m uvicorn main:app --reload
5. Terminal 2:
       cd frontend
       npm.cmd install
       npm.cmd run dev
6. Open http://localhost:5173

Tables are created automatically on first start. API docs: http://127.0.0.1:8000/docs

## Other providers
Set AI_BASE_URL, AI_API_KEY and AI_MODELS (comma separated) to any OpenAI-compatible service (one provider at a time).

## Before going public
Use a strong database password, HTTPS, rate limiting, shorter sessions in HttpOnly cookies and Alembic migrations.
